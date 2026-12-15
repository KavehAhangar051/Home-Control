/*
 * SPDX-FileCopyrightText: 2022-2023 Espressif Systems (Shanghai) CO LTD
 *
 * SPDX-License-Identifier: Apache-2.0
 */
#pragma once
#include <stdbool.h>
#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

#define IPV6_MULTICAST_IF    0x300
#define IPV6_MULTICAST_HOPS  0x301
#define IPV6_MULTICAST_LOOP  0x302

struct lwip_sock;

bool lwip_setsockopt_impl_ext(struct lwip_sock* sock, int level, int optname, const void *optval, uint32_t optlen, int *err);
bool lwip_getsockopt_impl_ext(struct lwip_sock* sock, int level, int optname, void *optval, uint32_t *optlen, int *err);

/**
 * Zero-latency socket RX/error wakeup hook (invoked from tcpip_thread on
 * NETCONN_EVT_RCVPLUS / NETCONN_EVT_ERROR so event-driven tasks such as
 * local WebSocket servers wake in microseconds without polling).
 */
#define ESP_LWIP_HAS_SOCK_RX_HOOK 1
typedef void (*lwip_sock_rx_hook_t)(int s, void *ctx);
void lwip_register_sock_rx_hook(int s, lwip_sock_rx_hook_t fn, void *ctx);
void lwip_unregister_sock_rx_hook(int s);

#ifdef __cplusplus
}
#endif
