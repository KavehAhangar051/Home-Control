/*
 * SPDX-FileCopyrightText: 2026 Home-Control Project
 *
 * SPDX-License-Identifier: Apache-2.0
 */

#pragma once

/**
 * @file xtensa_rtos_fastpath.h
 * @brief Modular low-level C/ASM fast-path primitives for ESP-IDF FreeRTOS (Xtensa LX7/LX6).
 *
 * Mirrors the design philosophy of `include/Optimization/XtensaCoreAsm.h` and
 * `XtensaMemAsm.h` in pure C (usable from FreeRTOS kernel `.c` files and portable
 * across any ESP32 / ESP32-S3 project with clean fallbacks for non-Xtensa targets).
 */

#include <stddef.h>
#include <stdint.h>
#include <stdbool.h>
#include <string.h>

#ifndef RTOS_LIKELY
#if defined(__GNUC__) || defined(__clang__)
#define RTOS_LIKELY(x)   __builtin_expect(!!(x), 1)
#define RTOS_UNLIKELY(x) __builtin_expect(!!(x), 0)
#else
#define RTOS_LIKELY(x)   (x)
#define RTOS_UNLIKELY(x) (x)
#endif
#endif

#ifndef RTOS_FORCE_INLINE
#if defined(__GNUC__) || defined(__clang__)
#define RTOS_FORCE_INLINE static inline __attribute__((always_inline))
#else
#define RTOS_FORCE_INLINE static inline
#endif
#endif

#ifndef RTOS_COMPILER_BARRIER
#define RTOS_COMPILER_BARRIER() __asm__ __volatile__("" ::: "memory")
#endif

#if defined(__XTENSA__) && !defined(__ASSEMBLER__)

#include "xt_utils.h"
#include "xtensa/xtruntime.h"
#include "spinlock.h"

/**
 * @brief Safe inline replacement for XTOS_RESTORE_JUST_INTLEVEL() (avoids callx8 _xtos_set_intlevel).
 *
 * Replaces ONLY PS.INTLEVEL (bits 3..0) while preserving PS.OWB, PS.WOE, PS.EXCM,
 * PS.CALLINC, PS.RING, and PS.UM. Safe even when `prev_ps` was captured before a
 * register-window overflow/underflow or inside a different stack frame.
 */
RTOS_FORCE_INLINE void rtos_restore_intlevel_safe(uint32_t prev_ps)
{
    uint32_t cur_ps;
    uint32_t diff;
    __asm__ __volatile__(
        "rsr.ps  %0           \n"
        "xor     %1, %0, %2   \n"
        "extui   %1, %1, 0, 4 \n"
        "xor     %0, %0, %1   \n"
        "wsr.ps  %0           \n"
        "rsync                \n"
        : "=&a"(cur_ps), "=&a"(diff)
        : "a"(prev_ps)
        : "memory");
}

/**
 * @brief Ultra-fast PS restore for leaf critical regions with NO function calls between rsil and restore.
 */
RTOS_FORCE_INLINE void rtos_restore_ps_local(uint32_t prev_ps)
{
    __asm__ __volatile__(
        "wsr.ps %0 \n"
        "rsync     \n"
        :
        : "a"(prev_ps)
        : "memory");
}

/**
 * @brief Acquire an IDF spinlock when caller has ALREADY masked interrupts (level >= XCHAL_EXCM_LEVEL).
 *
 * Eliminates the redundant second `rsil`, intermediate `wsr.ps; rsync`, duplicate `rsr.prid`,
 * and non-inlined `esp_cpu_compare_and_set` call present in `spinlock_acquire()`.
 * Uses Xtensa hardware `S32C1I` via `xt_utils_compare_and_set()`.
 *
 * @param lock          Pointer to initialized spinlock.
 * @param timeout       Cycle budget (`SPINLOCK_WAIT_FOREVER`, `SPINLOCK_NO_WAIT`, or cycles).
 * @param core_owner_id Raw PRID value from `xt_utils_get_raw_core_id()`.
 * @return true if acquired, false on timeout.
 */
RTOS_FORCE_INLINE bool rtos_spinlock_acquire_masked(spinlock_t *lock, int32_t timeout, uint32_t core_owner_id)
{
#if !CONFIG_ESP_SYSTEM_SINGLE_CORE_MODE && !BOOTLOADER_BUILD
    /* Fast path 1: recursive acquire by current core (already masked). */
    if (RTOS_UNLIKELY(lock->owner == core_owner_id)) {
        lock->count++;
        RTOS_COMPILER_BARRIER();
        return true;
    }

    /* Fast path 2: uncontended acquire using inline Xtensa S32C1I (avoids CCOUNT read). */
    if (RTOS_LIKELY(xt_utils_compare_and_set(&lock->owner, SPINLOCK_FREE, core_owner_id))) {
        lock->count++;
        RTOS_COMPILER_BARRIER();
        return true;
    }

    if (timeout == SPINLOCK_NO_WAIT) {
        return false;
    }

    const uint32_t start_count = xt_utils_get_cycle_count();
    do {
        if (xt_utils_compare_and_set(&lock->owner, SPINLOCK_FREE, core_owner_id)) {
            lock->count++;
            RTOS_COMPILER_BARRIER();
            return true;
        }
    } while ((timeout == SPINLOCK_WAIT_FOREVER) ||
             ((uint32_t)(xt_utils_get_cycle_count() - start_count) <= (uint32_t)timeout));

    return false;
#else
    (void)lock;
    (void)timeout;
    (void)core_owner_id;
    return true;
#endif
}

/**
 * @brief Release an IDF spinlock when caller has ALREADY masked interrupts (level >= XCHAL_EXCM_LEVEL).
 */
RTOS_FORCE_INLINE void rtos_spinlock_release_masked(spinlock_t *lock)
{
#if !CONFIG_ESP_SYSTEM_SINGLE_CORE_MODE && !BOOTLOADER_BUILD
    RTOS_COMPILER_BARRIER();
    uint32_t c = lock->count - 1U;
    lock->count = c;
    if (RTOS_LIKELY(c == 0U)) {
        lock->owner = SPINLOCK_FREE;
    }
#else
    (void)lock;
#endif
}

/**
 * @brief Convert raw Xtensa PRID (`CORE_ID_REGVAL_PRO` / `CORE_ID_REGVAL_APP`) to core index (0 or 1).
 */
RTOS_FORCE_INLINE uint32_t rtos_raw_core_id_to_index(uint32_t raw_prid)
{
    return (raw_prid >> 13U) & 1U;
}

/**
 * @brief Fast word-aligned memory copy for FreeRTOS queues using Xtensa `loopnez` (no `callx8 memcpy`).
 *
 * Preconditions:
 *  - `dst` and `src` are 4-byte aligned.
 *  - `words` is the number of 32-bit words (`item_size >> 2`), non-zero.
 */
RTOS_FORCE_INLINE void rtos_copy_words(uint32_t * __restrict dst,
                                       const uint32_t * __restrict src,
                                       uint32_t words)
{
    const uint32_t pairs = words >> 1U;
    if (pairs > 0U) {
        uint32_t t0;
        uint32_t t1;
        __asm__ __volatile__(
            "loopnez %[cnt], 1f     \n"
            "l32i    %[t0], %[s], 0 \n"
            "l32i    %[t1], %[s], 4 \n"
            "s32i    %[t0], %[d], 0 \n"
            "s32i    %[t1], %[d], 4 \n"
            "addi    %[s],  %[s], 8 \n"
            "addi    %[d],  %[d], 8 \n"
            "1:                     \n"
            : [s] "+&a"(src), [d] "+&a"(dst), [t0] "=&a"(t0), [t1] "=&a"(t1)
            : [cnt] "a"(pairs)
            : "memory");
    }
    if ((words & 1U) != 0U) {
        *dst = *src;
    }
}

/**
 * @brief Out-of-line word/byte copier for queue items > 4 bytes (keeps IRAM fast paths compact).
 */
RTOS_FORCE_INLINE void rtos_queue_copy_large_inline(void * __restrict dst,
                                                    const void * __restrict src,
                                                    size_t size)
{
    if (RTOS_LIKELY((((uintptr_t)dst | (uintptr_t)src) & 3U) == 0U)) {
        uint32_t *d = (uint32_t *)dst;
        const uint32_t *s = (const uint32_t *)src;
        if (size == 8U) {
            uint32_t w0 = s[0];
            uint32_t w1 = s[1];
            d[0] = w0;
            d[1] = w1;
            return;
        }
        if (size == 12U) {
            uint32_t w0 = s[0];
            uint32_t w1 = s[1];
            uint32_t w2 = s[2];
            d[0] = w0;
            d[1] = w1;
            d[2] = w2;
            return;
        }
        if (size == 16U) {
            uint32_t w0 = s[0];
            uint32_t w1 = s[1];
            uint32_t w2 = s[2];
            uint32_t w3 = s[3];
            d[0] = w0;
            d[1] = w1;
            d[2] = w2;
            d[3] = w3;
            return;
        }
        if ((size & 3U) == 0U && size != 0U) {
            rtos_copy_words(d, s, (uint32_t)(size >> 2U));
            return;
        }
    }
    (void)memcpy(dst, src, size);
}

/**
 * @brief Fast queue item copy: inline 4-byte word transfer (dominant LwIP/RTOS case).
 * Larger items are handled by a cold out-of-line helper inside `queue.c` to keep IRAM small.
 */
RTOS_FORCE_INLINE void rtos_queue_copy_item(void * __restrict dst,
                                            const void * __restrict src,
                                            size_t size)
{
    if (RTOS_LIKELY((size == 4U) && ((((uintptr_t)dst | (uintptr_t)src) & 3U) == 0U))) {
        *((uint32_t *)dst) = *((const uint32_t *)src);
        return;
    }
    rtos_queue_copy_large_inline(dst, src, size);
}

#elif !defined(__ASSEMBLER__)

RTOS_FORCE_INLINE void rtos_queue_copy_item(void *dst, const void *src, size_t size)
{
    (void)memcpy(dst, src, size);
}

#endif /* defined(__XTENSA__) && !defined(__ASSEMBLER__) */

