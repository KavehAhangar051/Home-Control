#pragma once

#ifdef __cplusplus
extern "C" {
#endif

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

