/*
 * SPDX-FileCopyrightText: 2021-2022 Espressif Systems (Shanghai) CO LTD
 *
 * SPDX-License-Identifier: Apache-2.0
 */
/**
 * @file esp_pbuf reference
 * This file handles lwip custom pbufs interfacing with esp_netif
 * and the L2 free function esp_netif_free_rx_buffer()
 */

#include <stdint.h>
#include "freertos/FreeRTOS.h"
#if defined(__XTENSA__) && !defined(__ASSEMBLER__)
#include "freertos/xtensa_rtos_fastpath.h"
#endif
#include "esp_attr.h"
#include "lwip/mem.h"
#include "lwip/esp_pbuf_ref.h"
#include "esp_netif_net_stack.h"
#include "esp_netif_lwip_internal.h"

/**
 * @brief Specific pbuf structure for pbufs allocated by ESP netif
 * of PBUF_REF type
 */
typedef struct esp_custom_pbuf
{
    struct pbuf_custom p;
    esp_netif_t *esp_netif;
    void* l2_buf;
} esp_custom_pbuf_t;

/*
 * O(1) internal-SRAM slab pool for Wi-Fi RX custom pbuf wrappers (28B each).
 * Eliminates FreeRTOS heap lock + PSRAM cache-miss stalls on 100% of RX packets,
 * with transparent fallback to mem_malloc/mem_free during extreme RX bursts.
 */
#if defined(CONFIG_IDF_TARGET_ESP32S3) && CONFIG_IDF_TARGET_ESP32S3
#define ESP_PBUF_SLAB_COUNT 64U
#else
#define ESP_PBUF_SLAB_COUNT 32U
#endif

typedef union esp_pbuf_slab_slot {
    esp_custom_pbuf_t item;
    union esp_pbuf_slab_slot *next;
} esp_pbuf_slab_slot_t;

static DRAM_ATTR esp_pbuf_slab_slot_t s_esp_pbuf_slab[ESP_PBUF_SLAB_COUNT];
static DRAM_ATTR esp_pbuf_slab_slot_t *s_esp_pbuf_free_head = NULL;
static DRAM_ATTR portMUX_TYPE s_esp_pbuf_slab_mux = portMUX_INITIALIZER_UNLOCKED;

__attribute__((constructor)) static void esp_pbuf_slab_init(void)
{
    for (uint32_t i = 0; i < (ESP_PBUF_SLAB_COUNT - 1U); i++) {
        s_esp_pbuf_slab[i].next = &s_esp_pbuf_slab[i + 1U];
    }
    s_esp_pbuf_slab[ESP_PBUF_SLAB_COUNT - 1U].next = NULL;
    s_esp_pbuf_free_head = &s_esp_pbuf_slab[0];
}

static inline IRAM_ATTR esp_custom_pbuf_t *esp_pbuf_slab_alloc(void)
{
    esp_pbuf_slab_slot_t *slot;
#if defined(__XTENSA__)
    uint32_t prev_ps = XTOS_SET_INTLEVEL(XCHAL_EXCM_LEVEL);
    rtos_spinlock_acquire_masked(&s_esp_pbuf_slab_mux, SPINLOCK_WAIT_FOREVER, xt_utils_get_raw_core_id());
    slot = s_esp_pbuf_free_head;
    if (__builtin_expect(slot != NULL, 1)) {
        s_esp_pbuf_free_head = slot->next;
    }
    rtos_spinlock_release_masked(&s_esp_pbuf_slab_mux);
    rtos_restore_intlevel_safe(prev_ps);
#else
    portENTER_CRITICAL(&s_esp_pbuf_slab_mux);
    slot = s_esp_pbuf_free_head;
    if (__builtin_expect(slot != NULL, 1)) {
        s_esp_pbuf_free_head = slot->next;
    }
    portEXIT_CRITICAL(&s_esp_pbuf_slab_mux);
#endif
    return (slot != NULL) ? &slot->item : NULL;
}

static __attribute__((noinline)) esp_custom_pbuf_t *esp_pbuf_alloc_fallback(void)
{
    return (esp_custom_pbuf_t *)mem_malloc(sizeof(esp_custom_pbuf_t));
}

static __attribute__((noinline)) void esp_pbuf_free_fallback(esp_custom_pbuf_t *ptr)
{
    mem_free(ptr);
}

static inline IRAM_ATTR void esp_pbuf_slab_free(esp_custom_pbuf_t *ptr)
{
    uintptr_t addr = (uintptr_t)ptr;
    uintptr_t base = (uintptr_t)s_esp_pbuf_slab;
    if (__builtin_expect((addr - base) < sizeof(s_esp_pbuf_slab), 1)) {
        esp_pbuf_slab_slot_t *slot = (esp_pbuf_slab_slot_t *)(void *)ptr;
#if defined(__XTENSA__)
        uint32_t prev_ps = XTOS_SET_INTLEVEL(XCHAL_EXCM_LEVEL);
        rtos_spinlock_acquire_masked(&s_esp_pbuf_slab_mux, SPINLOCK_WAIT_FOREVER, xt_utils_get_raw_core_id());
        slot->next = s_esp_pbuf_free_head;
        s_esp_pbuf_free_head = slot;
        rtos_spinlock_release_masked(&s_esp_pbuf_slab_mux);
        rtos_restore_intlevel_safe(prev_ps);
#else
        portENTER_CRITICAL(&s_esp_pbuf_slab_mux);
        slot->next = s_esp_pbuf_free_head;
        s_esp_pbuf_free_head = slot;
        portEXIT_CRITICAL(&s_esp_pbuf_slab_mux);
#endif
        return;
    }
    esp_pbuf_free_fallback(ptr);
}

/**
 * @brief Free custom pbuf containing the L2 layer buffer allocated in the driver
 *
 * @param pbuf Custom pbuf holding the packet passed to lwip input
 * @note This function called as a custom_free_function() upon pbuf_free()
 */
static void IRAM_ATTR esp_pbuf_free(struct pbuf *pbuf)
{
    esp_custom_pbuf_t* esp_pbuf = (esp_custom_pbuf_t*)pbuf;
    esp_netif_t *esp_netif = esp_pbuf->esp_netif;
    esp_netif->driver_free_rx_buffer(esp_netif->driver_handle, esp_pbuf->l2_buf);
    esp_pbuf_slab_free(esp_pbuf);
}

/**
 * @brief Allocate custom pbuf for supplied esp_netif
 * @param esp_netif esp-netif handle
 * @param buffer Buffer to allocate
 * @param len Size of the buffer
 * @param l2_buff External l2 buffer
 * @return Custom pbuf pointer on success; NULL if no free heap
 */
struct pbuf* IRAM_ATTR esp_pbuf_allocate(esp_netif_t *esp_netif, void *buffer, size_t len, void *l2_buff)
{
    struct pbuf *p;

    esp_custom_pbuf_t* esp_pbuf = esp_pbuf_slab_alloc();
    if (__builtin_expect(esp_pbuf == NULL, 0)) {
        esp_pbuf = esp_pbuf_alloc_fallback();
        if (esp_pbuf == NULL) {
            return NULL;
        }
    }
    esp_pbuf->p.custom_free_function = esp_pbuf_free;
    esp_pbuf->esp_netif = esp_netif;
    esp_pbuf->l2_buf = l2_buff;
    /* Inline equivalent of pbuf_alloced_custom(PBUF_RAW, len, PBUF_REF, ...). */
    p = &esp_pbuf->p.pbuf;
    p->next = NULL;
    p->payload = buffer;
    p->tot_len = (u16_t)len;
    p->len = (u16_t)len;
    p->type_internal = (u8_t)PBUF_REF;
    p->flags = PBUF_FLAG_IS_CUSTOM;
    p->ref = 1;
    p->if_idx = NETIF_NO_INDEX;
    return p;
}
