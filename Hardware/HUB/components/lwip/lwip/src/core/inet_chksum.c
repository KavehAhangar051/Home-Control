/**
 * @file
 * Internet checksum functions.
 *
 * These are some reference implementations of the checksum algorithm, with the
 * aim of being simple, correct and fully portable. Checksumming is the
 * first thing you would want to optimize for your platform. If you create
 * your own version, link it in and in your cc.h put:
 *
 * \#define LWIP_CHKSUM your_checksum_routine
 *
 * Or you can select from the implementations below by defining
 * LWIP_CHKSUM_ALGORITHM to 1, 2 or 3.
 */

/*
 * Copyright (c) 2001-2004 Swedish Institute of Computer Science.
 * All rights reserved.
 *
 * Redistribution and use in source and binary forms, with or without modification,
 * are permitted provided that the following conditions are met:
 *
 * 1. Redistributions of source code must retain the above copyright notice,
 *    this list of conditions and the following disclaimer.
 * 2. Redistributions in binary form must reproduce the above copyright notice,
 *    this list of conditions and the following disclaimer in the documentation
 *    and/or other materials provided with the distribution.
 * 3. The name of the author may not be used to endorse or promote products
 *    derived from this software without specific prior written permission.
 *
 * THIS SOFTWARE IS PROVIDED BY THE AUTHOR ``AS IS'' AND ANY EXPRESS OR IMPLIED
 * WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE IMPLIED WARRANTIES OF
 * MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE DISCLAIMED. IN NO EVENT
 * SHALL THE AUTHOR BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL,
 * EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT
 * OF SUBSTITUTE GOODS OR SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS
 * INTERRUPTION) HOWEVER CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN
 * CONTRACT, STRICT LIABILITY, OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING
 * IN ANY WAY OUT OF THE USE OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY
 * OF SUCH DAMAGE.
 *
 * This file is part of the lwIP TCP/IP stack.
 *
 * Author: Adam Dunkels <adam@sics.se>
 *
 */

#include "lwip/opt.h"

#include "lwip/inet_chksum.h"
#include "lwip/def.h"
#include "lwip/ip_addr.h"

#include <string.h>

#ifndef LWIP_CHKSUM
# define LWIP_CHKSUM lwip_standard_chksum
# ifndef LWIP_CHKSUM_ALGORITHM
#  define LWIP_CHKSUM_ALGORITHM 2
# endif
u16_t lwip_standard_chksum(const void *dataptr, int len);
#endif
/* If none set: */
#ifndef LWIP_CHKSUM_ALGORITHM
# define LWIP_CHKSUM_ALGORITHM 0
#endif

#if (LWIP_CHKSUM_ALGORITHM == 1) /* Version #1 */
/**
 * lwip checksum
 *
 * @param dataptr points to start of data to be summed at any boundary
 * @param len length of data to be summed
 * @return host order (!) lwip checksum (non-inverted Internet sum)
 *
 * @note accumulator size limits summable length to 64k
 * @note host endianness is irrelevant (p3 RFC1071)
 */
u16_t
lwip_standard_chksum(const void *dataptr, int len)
{
  u32_t acc;
  u16_t src;
  const u8_t *octetptr;

  acc = 0;
  /* dataptr may be at odd or even addresses */
  octetptr = (const u8_t *)dataptr;
  while (len > 1) {
    /* declare first octet as most significant
       thus assume network order, ignoring host order */
    src = (*octetptr) << 8;
    octetptr++;
    /* declare second octet as least significant */
    src |= (*octetptr);
    octetptr++;
    acc += src;
    len -= 2;
  }
  if (len > 0) {
    /* accumulate remaining octet */
    src = (*octetptr) << 8;
    acc += src;
  }
  /* add deferred carry bits */
  acc = (acc >> 16) + (acc & 0x0000ffffUL);
  if ((acc & 0xffff0000UL) != 0) {
    acc = (acc >> 16) + (acc & 0x0000ffffUL);
  }
  /* This maybe a little confusing: reorder sum using lwip_htons()
     instead of lwip_ntohs() since it has a little less call overhead.
     The caller must invert bits for Internet sum ! */
  return lwip_htons((u16_t)acc);
}
#endif

#if (LWIP_CHKSUM_ALGORITHM == 2) /* Alternative version #2 */
/*
 * Curt McDowell
 * Broadcom Corp.
 * csm@broadcom.com
 *
 * IP checksum two bytes at a time with support for
 * unaligned buffer.
 * Works for len up to and including 0x20000.
 * by Curt McDowell, Broadcom Corp. 12/08/2005
 *
 * @param dataptr points to start of data to be summed at any boundary
 * @param len length of data to be summed
 * @return host order (!) lwip checksum (non-inverted Internet sum)
 */
u16_t
lwip_standard_chksum(const void *dataptr, int len)
{
  const u8_t *pb = (const u8_t *)dataptr;
  const u16_t *ps;
  u16_t t = 0;
  u32_t sum = 0;
  int odd = ((mem_ptr_t)pb & 1);

  /* Get aligned to u16_t */
  if (odd && len > 0) {
    ((u8_t *)&t)[1] = *pb++;
    len--;
  }

  /* Add the bulk of the data */
  ps = (const u16_t *)(const void *)pb;
  while (len > 1) {
    sum += *ps++;
    len -= 2;
  }

  /* Consume left-over byte, if any */
  if (len > 0) {
    ((u8_t *)&t)[0] = *(const u8_t *)ps;
  }

  /* Add end bytes */
  sum += t;

  /* Fold 32-bit sum to 16 bits
     calling this twice is probably faster than if statements... */
  sum = FOLD_U32T(sum);
  sum = FOLD_U32T(sum);

  /* Swap if alignment was odd */
  if (odd) {
    sum = SWAP_BYTES_IN_WORD(sum);
  }

  return (u16_t)sum;
}
#endif

#if (LWIP_CHKSUM_ALGORITHM == 3) /* Alternative version #3 */
/**
 * An optimized checksum routine. Basically, it uses loop-unrolling on
 * the checksum loop, treating the head and tail bytes specially, whereas
 * the inner loop acts on 8 bytes at a time.
 *
 * @arg start of buffer to be checksummed. May be an odd byte address.
 * @len number of bytes in the buffer to be checksummed.
 * @return host order (!) lwip checksum (non-inverted Internet sum)
 *
 * by Curt McDowell, Broadcom Corp. December 8th, 2005
 */
u16_t
lwip_standard_chksum(const void *dataptr, int len)
{
  const u8_t *pb = (const u8_t *)dataptr;
  const u16_t *ps;
  u16_t t = 0;
  const u32_t *pl;
  u32_t sum = 0, tmp;
  /* starts at odd byte address? */
  int odd = ((mem_ptr_t)pb & 1);

  if (odd && len > 0) {
    ((u8_t *)&t)[1] = *pb++;
    len--;
  }

  ps = (const u16_t *)(const void *)pb;

  if (((mem_ptr_t)ps & 3) && len > 1) {
    sum += *ps++;
    len -= 2;
  }

  pl = (const u32_t *)(const void *)ps;

  while (len > 7)  {
    tmp = sum + *pl++;          /* ping */
    if (tmp < sum) {
      tmp++;                    /* add back carry */
    }

    sum = tmp + *pl++;          /* pong */
    if (sum < tmp) {
      sum++;                    /* add back carry */
    }

    len -= 8;
  }

  /* make room in upper bits */
  sum = FOLD_U32T(sum);

  ps = (const u16_t *)pl;

  /* 16-bit aligned word remaining? */
  while (len > 1) {
    sum += *ps++;
    len -= 2;
  }

  /* dangling tail byte remaining? */
  if (len > 0) {                /* include odd byte */
    ((u8_t *)&t)[0] = *(const u8_t *)ps;
  }

  sum += t;                     /* add end bytes */

  /* Fold 32-bit sum to 16 bits
     calling this twice is probably faster than if statements... */
  sum = FOLD_U32T(sum);
  sum = FOLD_U32T(sum);

  if (odd) {
    sum = SWAP_BYTES_IN_WORD(sum);
  }

  return (u16_t)sum;
}
#endif

#if (LWIP_CHKSUM_ALGORITHM == 4) /* Xtensa / 32-bit unrolled fast checksum */
#if defined(__GNUC__)
typedef u16_t __attribute__((may_alias)) lwip_u16_alias_t;
typedef u32_t __attribute__((may_alias)) lwip_u32_alias_t;
#define LWIP_CHKSUM_LIKELY(x)   __builtin_expect(!!(x), 1)
#define LWIP_CHKSUM_UNLIKELY(x) __builtin_expect(!!(x), 0)
#else
typedef u16_t lwip_u16_alias_t;
typedef u32_t lwip_u32_alias_t;
#define LWIP_CHKSUM_LIKELY(x)   (x)
#define LWIP_CHKSUM_UNLIKELY(x) (x)
#endif

/**
 * High-throughput Internet checksum optimized for ESP32 / ESP32-S3 (Xtensa)
 * with a portable 32-bit branchless fallback for RISC-V / host builds.
 *
 * Works for any alignment and any len up to 0x20000 (131072 bytes).
 * Returns the exact non-inverted host-order 1's-complement sum matching
 * LWIP_CHKSUM_ALGORITHM == 2.
 */
u16_t
lwip_standard_chksum(const void *dataptr, int len)
{
#if BYTE_ORDER == LITTLE_ENDIAN
  const u8_t *pb = (const u8_t *)dataptr;
  const lwip_u16_alias_t *ps;
  u32_t sum = 0;
  int odd;

  if (LWIP_CHKSUM_UNLIKELY(len <= 0)) {
    return 0;
  }

  /* Fast path for standard 20-byte IPv4 / TCP headers (4-byte aligned):
   * hit on virtually every TCP TX packet when TCP_CHECKSUM_ON_COPY==1. */
  if (len == 20 && (((mem_ptr_t)pb & 3) == 0)) {
    const lwip_u32_alias_t *p32 = (const lwip_u32_alias_t *)(const void *)pb;
    u32_t w0 = p32[0];
    u32_t w1 = p32[1];
    u32_t w2 = p32[2];
    u32_t w3 = p32[3];
    u32_t w4 = p32[4];
    sum = (w0 & 0xFFFFUL) + (w0 >> 16)
        + (w1 & 0xFFFFUL) + (w1 >> 16)
        + (w2 & 0xFFFFUL) + (w2 >> 16)
        + (w3 & 0xFFFFUL) + (w3 >> 16)
        + (w4 & 0xFFFFUL) + (w4 >> 16);
    sum = FOLD_U32T(sum);
    sum = FOLD_U32T(sum);
    return (u16_t)sum;
  }

  odd = (int)((mem_ptr_t)pb & 1);
  if (LWIP_CHKSUM_UNLIKELY(odd)) {
    sum = ((u32_t)(*pb++)) << 8;
    len--;
  }

  ps = (const lwip_u16_alias_t *)(const void *)pb;

#if defined(__XTENSA__) && defined(__GNUC__)
  /* 32-byte unrolled Xtensa loop (interleaved l16ui/add eliminates load-use
   * stalls and avoids hardware LBEG/LEND/LCOUNT register hazards). */
  if (len >= 32) {
    u32_t blocks = (u32_t)len >> 5;
    u32_t t0, t1;
    __asm__ __volatile__(
      "1:\n\t"
      "l16ui %[t0], %[ps], 0\n\t"
      "l16ui %[t1], %[ps], 2\n\t"
      "add   %[sum], %[sum], %[t0]\n\t"
      "l16ui %[t0], %[ps], 4\n\t"
      "add   %[sum], %[sum], %[t1]\n\t"
      "l16ui %[t1], %[ps], 6\n\t"
      "add   %[sum], %[sum], %[t0]\n\t"
      "l16ui %[t0], %[ps], 8\n\t"
      "add   %[sum], %[sum], %[t1]\n\t"
      "l16ui %[t1], %[ps], 10\n\t"
      "add   %[sum], %[sum], %[t0]\n\t"
      "l16ui %[t0], %[ps], 12\n\t"
      "add   %[sum], %[sum], %[t1]\n\t"
      "l16ui %[t1], %[ps], 14\n\t"
      "add   %[sum], %[sum], %[t0]\n\t"
      "l16ui %[t0], %[ps], 16\n\t"
      "add   %[sum], %[sum], %[t1]\n\t"
      "l16ui %[t1], %[ps], 18\n\t"
      "add   %[sum], %[sum], %[t0]\n\t"
      "l16ui %[t0], %[ps], 20\n\t"
      "add   %[sum], %[sum], %[t1]\n\t"
      "l16ui %[t1], %[ps], 22\n\t"
      "add   %[sum], %[sum], %[t0]\n\t"
      "l16ui %[t0], %[ps], 24\n\t"
      "add   %[sum], %[sum], %[t1]\n\t"
      "l16ui %[t1], %[ps], 26\n\t"
      "add   %[sum], %[sum], %[t0]\n\t"
      "l16ui %[t0], %[ps], 28\n\t"
      "add   %[sum], %[sum], %[t1]\n\t"
      "l16ui %[t1], %[ps], 30\n\t"
      "add   %[sum], %[sum], %[t0]\n\t"
      "addi  %[ps], %[ps], 32\n\t"
      "add   %[sum], %[sum], %[t1]\n\t"
      "addi  %[cnt], %[cnt], -1\n\t"
      "bnez  %[cnt], 1b\n\t"
      : [ps] "+r"(ps), [sum] "+r"(sum), [cnt] "+r"(blocks),
        [t0] "=&r"(t0), [t1] "=&r"(t1)
      :
      : "memory"
    );
    len &= 31;
  }

  while (len >= 8) {
    sum += ps[0];
    sum += ps[1];
    sum += ps[2];
    sum += ps[3];
    ps += 4;
    len -= 8;
  }
#else /* Portable 32-bit branchless fallback (e.g. RISC-V / host) */
  if ((((mem_ptr_t)ps & 3) != 0) && (len >= 2)) {
    sum += *ps++;
    len -= 2;
  }
  {
    const lwip_u32_alias_t *pl = (const lwip_u32_alias_t *)(const void *)ps;
    while (len >= 16) {
      u32_t w0 = pl[0];
      u32_t w1 = pl[1];
      u32_t w2 = pl[2];
      u32_t w3 = pl[3];
      sum += (w0 & 0xFFFFUL) + (w0 >> 16);
      sum += (w1 & 0xFFFFUL) + (w1 >> 16);
      sum += (w2 & 0xFFFFUL) + (w2 >> 16);
      sum += (w3 & 0xFFFFUL) + (w3 >> 16);
      pl += 4;
      len -= 16;
    }
    while (len >= 4) {
      u32_t w = *pl++;
      sum += (w & 0xFFFFUL) + (w >> 16);
      len -= 4;
    }
    ps = (const lwip_u16_alias_t *)(const void *)pl;
  }
#endif

  while (len >= 2) {
    sum += *ps++;
    len -= 2;
  }

  if (len > 0) {
    sum += *(const u8_t *)ps;
  }

  sum = FOLD_U32T(sum);
  sum = FOLD_U32T(sum);

  if (LWIP_CHKSUM_UNLIKELY(odd)) {
    sum = SWAP_BYTES_IN_WORD(sum);
  }

  return (u16_t)sum;
#else /* Big-endian fallback */
  const u8_t *pb = (const u8_t *)dataptr;
  const u16_t *ps;
  u16_t t = 0;
  u32_t sum = 0;
  int odd = ((mem_ptr_t)pb & 1);

  if (odd && len > 0) {
    ((u8_t *)&t)[1] = *pb++;
    len--;
  }
  ps = (const u16_t *)(const void *)pb;
  while (len > 1) {
    sum += *ps++;
    len -= 2;
  }
  if (len > 0) {
    ((u8_t *)&t)[0] = *(const u8_t *)ps;
  }
  sum += t;
  sum = FOLD_U32T(sum);
  sum = FOLD_U32T(sum);
  if (odd) {
    sum = SWAP_BYTES_IN_WORD(sum);
  }
  return (u16_t)sum;
#endif
}
#endif /* (LWIP_CHKSUM_ALGORITHM == 4) */

/** Parts of the pseudo checksum which are common to IPv4 and IPv6 */
static u16_t
inet_cksum_pseudo_base(struct pbuf *p, u8_t proto, u16_t proto_len, u32_t acc)
{
  struct pbuf *q;
  int swapped = 0;

  /* Fast path: single-pbuf packet (standard on ESP-IDF Wi-Fi RX and
   * LWIP_NETIF_TX_SINGLE_PBUF TX). Avoids chain loop and redundant swaps. */
  if ((p != NULL) && (p->next == NULL)) {
    acc += LWIP_CHKSUM(p->payload, p->len);
    acc += (u32_t)lwip_htons((u16_t)proto);
    acc += (u32_t)lwip_htons(proto_len);
    acc = FOLD_U32T(acc);
    acc = FOLD_U32T(acc);
    LWIP_DEBUGF(INET_DEBUG, ("inet_chksum_pseudo(): single pbuf lwip_chksum()=%"X32_F"\n", acc));
    return (u16_t)~(acc & 0xffffUL);
  }

  /* iterate through all pbuf in chain */
  for (q = p; q != NULL; q = q->next) {
    LWIP_DEBUGF(INET_DEBUG, ("inet_chksum_pseudo(): checksumming pbuf %p (has next %p) \n",
                             (void *)q, (void *)q->next));
    acc += LWIP_CHKSUM(q->payload, q->len);
    /*LWIP_DEBUGF(INET_DEBUG, ("inet_chksum_pseudo(): unwrapped lwip_chksum()=%"X32_F" \n", acc));*/
    /* just executing this next line is probably faster that the if statement needed
       to check whether we really need to execute it, and does no harm */
    acc = FOLD_U32T(acc);
    if (q->len % 2 != 0) {
      swapped = !swapped;
      acc = SWAP_BYTES_IN_WORD(acc);
    }
    /*LWIP_DEBUGF(INET_DEBUG, ("inet_chksum_pseudo(): wrapped lwip_chksum()=%"X32_F" \n", acc));*/
  }

  if (swapped) {
    acc = SWAP_BYTES_IN_WORD(acc);
  }

  acc += (u32_t)lwip_htons((u16_t)proto);
  acc += (u32_t)lwip_htons(proto_len);

  /* Fold 32-bit sum to 16 bits
     calling this twice is probably faster than if statements... */
  acc = FOLD_U32T(acc);
  acc = FOLD_U32T(acc);
  LWIP_DEBUGF(INET_DEBUG, ("inet_chksum_pseudo(): pbuf chain lwip_chksum()=%"X32_F"\n", acc));
  return (u16_t)~(acc & 0xffffUL);
}

#if LWIP_IPV4
/* inet_chksum_pseudo:
 *
 * Calculates the IPv4 pseudo Internet checksum used by TCP and UDP for a pbuf chain.
 * IP addresses are expected to be in network byte order.
 *
 * @param p chain of pbufs over that a checksum should be calculated (ip data part)
 * @param src source ip address (used for checksum of pseudo header)
 * @param dst destination ip address (used for checksum of pseudo header)
 * @param proto ip protocol (used for checksum of pseudo header)
 * @param proto_len length of the ip data part (used for checksum of pseudo header)
 * @return checksum (as u16_t) to be saved directly in the protocol header
 */
u16_t
inet_chksum_pseudo(struct pbuf *p, u8_t proto, u16_t proto_len,
                   const ip4_addr_t *src, const ip4_addr_t *dest)
{
  u32_t acc;
  u32_t addr;

  addr = ip4_addr_get_u32(src);
  acc = (addr & 0xffffUL);
  acc = (u32_t)(acc + ((addr >> 16) & 0xffffUL));
  addr = ip4_addr_get_u32(dest);
  acc = (u32_t)(acc + (addr & 0xffffUL));
  acc = (u32_t)(acc + ((addr >> 16) & 0xffffUL));
  /* fold down to 16 bits */
  acc = FOLD_U32T(acc);
  acc = FOLD_U32T(acc);

  return inet_cksum_pseudo_base(p, proto, proto_len, acc);
}
#endif /* LWIP_IPV4 */

#if LWIP_IPV6
/**
 * Calculates the checksum with IPv6 pseudo header used by TCP and UDP for a pbuf chain.
 * IPv6 addresses are expected to be in network byte order.
 *
 * @param p chain of pbufs over that a checksum should be calculated (ip data part)
 * @param proto ipv6 protocol/next header (used for checksum of pseudo header)
 * @param proto_len length of the ipv6 payload (used for checksum of pseudo header)
 * @param src source ipv6 address (used for checksum of pseudo header)
 * @param dest destination ipv6 address (used for checksum of pseudo header)
 * @return checksum (as u16_t) to be saved directly in the protocol header
 */
u16_t
ip6_chksum_pseudo(struct pbuf *p, u8_t proto, u16_t proto_len,
                  const ip6_addr_t *src, const ip6_addr_t *dest)
{
  u32_t acc = 0;
  u32_t addr;
  u8_t addr_part;

  for (addr_part = 0; addr_part < 4; addr_part++) {
    addr = src->addr[addr_part];
    acc = (u32_t)(acc + (addr & 0xffffUL));
    acc = (u32_t)(acc + ((addr >> 16) & 0xffffUL));
    addr = dest->addr[addr_part];
    acc = (u32_t)(acc + (addr & 0xffffUL));
    acc = (u32_t)(acc + ((addr >> 16) & 0xffffUL));
  }
  /* fold down to 16 bits */
  acc = FOLD_U32T(acc);
  acc = FOLD_U32T(acc);

  return inet_cksum_pseudo_base(p, proto, proto_len, acc);
}
#endif /* LWIP_IPV6 */

/* ip_chksum_pseudo:
 *
 * Calculates the IPv4 or IPv6 pseudo Internet checksum used by TCP and UDP for a pbuf chain.
 * IP addresses are expected to be in network byte order.
 *
 * @param p chain of pbufs over that a checksum should be calculated (ip data part)
 * @param src source ip address (used for checksum of pseudo header)
 * @param dst destination ip address (used for checksum of pseudo header)
 * @param proto ip protocol (used for checksum of pseudo header)
 * @param proto_len length of the ip data part (used for checksum of pseudo header)
 * @return checksum (as u16_t) to be saved directly in the protocol header
 */
u16_t
ip_chksum_pseudo(struct pbuf *p, u8_t proto, u16_t proto_len,
                 const ip_addr_t *src, const ip_addr_t *dest)
{
#if LWIP_IPV6
  if (IP_IS_V6(dest)) {
    return ip6_chksum_pseudo(p, proto, proto_len, ip_2_ip6(src), ip_2_ip6(dest));
  }
#endif /* LWIP_IPV6 */
#if LWIP_IPV4 && LWIP_IPV6
  else
#endif /* LWIP_IPV4 && LWIP_IPV6 */
#if LWIP_IPV4
  {
    return inet_chksum_pseudo(p, proto, proto_len, ip_2_ip4(src), ip_2_ip4(dest));
  }
#endif /* LWIP_IPV4 */
}

/** Parts of the pseudo checksum which are common to IPv4 and IPv6 */
static u16_t
inet_cksum_pseudo_partial_base(struct pbuf *p, u8_t proto, u16_t proto_len,
                               u16_t chksum_len, u32_t acc)
{
  struct pbuf *q;
  int swapped = 0;
  u16_t chklen;

  /* Fast path: requested partial length lies within the first pbuf (always
   * true for TCP header checksum in tcp_output_segment with TCP_CHECKSUM_ON_COPY). */
  if ((p != NULL) && (chksum_len <= p->len)) {
    if (chksum_len > 0) {
      acc += LWIP_CHKSUM(p->payload, chksum_len);
    }
    acc += (u32_t)lwip_htons((u16_t)proto);
    acc += (u32_t)lwip_htons(proto_len);
    acc = FOLD_U32T(acc);
    acc = FOLD_U32T(acc);
    LWIP_DEBUGF(INET_DEBUG, ("inet_chksum_pseudo(): partial single pbuf lwip_chksum()=%"X32_F"\n", acc));
    return (u16_t)~(acc & 0xffffUL);
  }

  /* iterate through all pbuf in chain */
  for (q = p; (q != NULL) && (chksum_len > 0); q = q->next) {
    LWIP_DEBUGF(INET_DEBUG, ("inet_chksum_pseudo(): checksumming pbuf %p (has next %p) \n",
                             (void *)q, (void *)q->next));
    chklen = q->len;
    if (chklen > chksum_len) {
      chklen = chksum_len;
    }
    acc += LWIP_CHKSUM(q->payload, chklen);
    chksum_len = (u16_t)(chksum_len - chklen);
    LWIP_ASSERT("delete me", chksum_len < 0x7fff);
    /*LWIP_DEBUGF(INET_DEBUG, ("inet_chksum_pseudo(): unwrapped lwip_chksum()=%"X32_F" \n", acc));*/
    /* fold the upper bit down */
    acc = FOLD_U32T(acc);
    if (q->len % 2 != 0) {
      swapped = !swapped;
      acc = SWAP_BYTES_IN_WORD(acc);
    }
    /*LWIP_DEBUGF(INET_DEBUG, ("inet_chksum_pseudo(): wrapped lwip_chksum()=%"X32_F" \n", acc));*/
  }

  if (swapped) {
    acc = SWAP_BYTES_IN_WORD(acc);
  }

  acc += (u32_t)lwip_htons((u16_t)proto);
  acc += (u32_t)lwip_htons(proto_len);

  /* Fold 32-bit sum to 16 bits
     calling this twice is probably faster than if statements... */
  acc = FOLD_U32T(acc);
  acc = FOLD_U32T(acc);
  LWIP_DEBUGF(INET_DEBUG, ("inet_chksum_pseudo(): pbuf chain lwip_chksum()=%"X32_F"\n", acc));
  return (u16_t)~(acc & 0xffffUL);
}

#if LWIP_IPV4
/* inet_chksum_pseudo_partial:
 *
 * Calculates the IPv4 pseudo Internet checksum used by TCP and UDP for a pbuf chain.
 * IP addresses are expected to be in network byte order.
 *
 * @param p chain of pbufs over that a checksum should be calculated (ip data part)
 * @param src source ip address (used for checksum of pseudo header)
 * @param dst destination ip address (used for checksum of pseudo header)
 * @param proto ip protocol (used for checksum of pseudo header)
 * @param proto_len length of the ip data part (used for checksum of pseudo header)
 * @return checksum (as u16_t) to be saved directly in the protocol header
 */
u16_t
inet_chksum_pseudo_partial(struct pbuf *p, u8_t proto, u16_t proto_len,
                           u16_t chksum_len, const ip4_addr_t *src, const ip4_addr_t *dest)
{
  u32_t acc;
  u32_t addr;

  addr = ip4_addr_get_u32(src);
  acc = (addr & 0xffffUL);
  acc = (u32_t)(acc + ((addr >> 16) & 0xffffUL));
  addr = ip4_addr_get_u32(dest);
  acc = (u32_t)(acc + (addr & 0xffffUL));
  acc = (u32_t)(acc + ((addr >> 16) & 0xffffUL));
  /* fold down to 16 bits */
  acc = FOLD_U32T(acc);
  acc = FOLD_U32T(acc);

  return inet_cksum_pseudo_partial_base(p, proto, proto_len, chksum_len, acc);
}
#endif /* LWIP_IPV4 */

#if LWIP_IPV6
/**
 * Calculates the checksum with IPv6 pseudo header used by TCP and UDP for a pbuf chain.
 * IPv6 addresses are expected to be in network byte order. Will only compute for a
 * portion of the payload.
 *
 * @param p chain of pbufs over that a checksum should be calculated (ip data part)
 * @param proto ipv6 protocol/next header (used for checksum of pseudo header)
 * @param proto_len length of the ipv6 payload (used for checksum of pseudo header)
 * @param chksum_len number of payload bytes used to compute chksum
 * @param src source ipv6 address (used for checksum of pseudo header)
 * @param dest destination ipv6 address (used for checksum of pseudo header)
 * @return checksum (as u16_t) to be saved directly in the protocol header
 */
u16_t
ip6_chksum_pseudo_partial(struct pbuf *p, u8_t proto, u16_t proto_len,
                          u16_t chksum_len, const ip6_addr_t *src, const ip6_addr_t *dest)
{
  u32_t acc = 0;
  u32_t addr;
  u8_t addr_part;

  for (addr_part = 0; addr_part < 4; addr_part++) {
    addr = src->addr[addr_part];
    acc = (u32_t)(acc + (addr & 0xffffUL));
    acc = (u32_t)(acc + ((addr >> 16) & 0xffffUL));
    addr = dest->addr[addr_part];
    acc = (u32_t)(acc + (addr & 0xffffUL));
    acc = (u32_t)(acc + ((addr >> 16) & 0xffffUL));
  }
  /* fold down to 16 bits */
  acc = FOLD_U32T(acc);
  acc = FOLD_U32T(acc);

  return inet_cksum_pseudo_partial_base(p, proto, proto_len, chksum_len, acc);
}
#endif /* LWIP_IPV6 */

/* ip_chksum_pseudo_partial:
 *
 * Calculates the IPv4 or IPv6 pseudo Internet checksum used by TCP and UDP for a pbuf chain.
 *
 * @param p chain of pbufs over that a checksum should be calculated (ip data part)
 * @param src source ip address (used for checksum of pseudo header)
 * @param dst destination ip address (used for checksum of pseudo header)
 * @param proto ip protocol (used for checksum of pseudo header)
 * @param proto_len length of the ip data part (used for checksum of pseudo header)
 * @return checksum (as u16_t) to be saved directly in the protocol header
 */
u16_t
ip_chksum_pseudo_partial(struct pbuf *p, u8_t proto, u16_t proto_len,
                         u16_t chksum_len, const ip_addr_t *src, const ip_addr_t *dest)
{
#if LWIP_IPV6
  if (IP_IS_V6(dest)) {
    return ip6_chksum_pseudo_partial(p, proto, proto_len, chksum_len, ip_2_ip6(src), ip_2_ip6(dest));
  }
#endif /* LWIP_IPV6 */
#if LWIP_IPV4 && LWIP_IPV6
  else
#endif /* LWIP_IPV4 && LWIP_IPV6 */
#if LWIP_IPV4
  {
    return inet_chksum_pseudo_partial(p, proto, proto_len, chksum_len, ip_2_ip4(src), ip_2_ip4(dest));
  }
#endif /* LWIP_IPV4 */
}

/* inet_chksum:
 *
 * Calculates the Internet checksum over a portion of memory. Used primarily for IP
 * and ICMP.
 *
 * @param dataptr start of the buffer to calculate the checksum (no alignment needed)
 * @param len length of the buffer to calculate the checksum
 * @return checksum (as u16_t) to be saved directly in the protocol header
 */

u16_t
inet_chksum(const void *dataptr, u16_t len)
{
  return (u16_t)~(unsigned int)LWIP_CHKSUM(dataptr, len);
}

/**
 * Calculate a checksum over a chain of pbufs (without pseudo-header, much like
 * inet_chksum only pbufs are used).
 *
 * @param p pbuf chain over that the checksum should be calculated
 * @return checksum (as u16_t) to be saved directly in the protocol header
 */
u16_t
inet_chksum_pbuf(struct pbuf *p)
{
  u32_t acc;
  struct pbuf *q;
  int swapped = 0;

  acc = 0;
  for (q = p; q != NULL; q = q->next) {
    acc += LWIP_CHKSUM(q->payload, q->len);
    acc = FOLD_U32T(acc);
    if (q->len % 2 != 0) {
      swapped = !swapped;
      acc = SWAP_BYTES_IN_WORD(acc);
    }
  }

  if (swapped) {
    acc = SWAP_BYTES_IN_WORD(acc);
  }
  return (u16_t)~(acc & 0xffffUL);
}

/* These are some implementations for LWIP_CHKSUM_COPY, which copies data
 * like MEMCPY but generates a checksum at the same time. Since this is a
 * performance-sensitive function, you might want to create your own version
 * in assembly targeted at your hardware by defining it in lwipopts.h:
 *   #define LWIP_CHKSUM_COPY(dst, src, len) your_chksum_copy(dst, src, len)
 */

#if (LWIP_CHKSUM_COPY_ALGORITHM == 1) /* Version #1 */
/** Safe but slow: first call MEMCPY, then call LWIP_CHKSUM.
 * For architectures with big caches, data might still be in cache when
 * generating the checksum after copying.
 */
u16_t
lwip_chksum_copy(void *dst, const void *src, u16_t len)
{
  MEMCPY(dst, src, len);
  return LWIP_CHKSUM(dst, len);
}
#elif (LWIP_CHKSUM_COPY_ALGORITHM == 2) /* Single-pass fused copy + checksum */
#if !defined(LWIP_CHKSUM_ALGORITHM) || (LWIP_CHKSUM_ALGORITHM != 4)
#if defined(__GNUC__)
typedef u16_t __attribute__((may_alias)) lwip_u16_alias_t;
typedef u32_t __attribute__((may_alias)) lwip_u32_alias_t;
#else
typedef u16_t lwip_u16_alias_t;
typedef u32_t lwip_u32_alias_t;
#endif
#endif

/**
 * Single-pass fused copy + Internet checksum optimized for ESP32 / ESP32-S3.
 * Eliminates the 2nd DRAM/PSRAM memory pass during tcp_write() and udp_send().
 * Returns the exact non-inverted host-order 1's-complement sum matching LWIP_CHKSUM().
 */
u16_t
lwip_chksum_copy(void *dst, const void *src, u16_t len)
{
#if BYTE_ORDER == LITTLE_ENDIAN
  const u8_t *s = (const u8_t *)src;
  u8_t *d = (u8_t *)dst;
  u32_t sum = 0;
  mem_ptr_t xor_align;
  int odd;

  if (len == 0) {
    return 0;
  }

  xor_align = ((mem_ptr_t)s ^ (mem_ptr_t)d);

  /* Fast Path A: src and dst share the same 4-byte alignment phase.
   * Uses 32-bit loads/stores (halving PSRAM/DRAM store pressure). */
  if ((xor_align & 3) == 0) {
    odd = (int)((mem_ptr_t)s & 1);
    if (odd) {
      u8_t b = *s++;
      *d++ = b;
      sum = ((u32_t)b) << 8;
      len--;
    }

    if ((((mem_ptr_t)s & 3) != 0) && (len >= 2)) {
      u16_t h = *(const lwip_u16_alias_t *)(const void *)s;
      *(lwip_u16_alias_t *)(void *)d = h;
      sum += h;
      s += 2;
      d += 2;
      len = (u16_t)(len - 2);
    }

#if defined(__XTENSA__) && defined(__GNUC__)
    if (len >= 16) {
      u32_t blocks = (u32_t)len >> 4;
      u32_t w0, w1, lo, hi;
      __asm__ __volatile__(
        "1:\n\t"
        "l32i  %[w0], %[s], 0\n\t"
        "l32i  %[w1], %[s], 4\n\t"
        "s32i  %[w0], %[d], 0\n\t"
        "extui %[lo], %[w0], 0, 16\n\t"
        "extui %[hi], %[w0], 16, 16\n\t"
        "s32i  %[w1], %[d], 4\n\t"
        "add   %[sum], %[sum], %[lo]\n\t"
        "add   %[sum], %[sum], %[hi]\n\t"
        "extui %[lo], %[w1], 0, 16\n\t"
        "extui %[hi], %[w1], 16, 16\n\t"
        "l32i  %[w0], %[s], 8\n\t"
        "add   %[sum], %[sum], %[lo]\n\t"
        "l32i  %[w1], %[s], 12\n\t"
        "add   %[sum], %[sum], %[hi]\n\t"
        "s32i  %[w0], %[d], 8\n\t"
        "extui %[lo], %[w0], 0, 16\n\t"
        "extui %[hi], %[w0], 16, 16\n\t"
        "s32i  %[w1], %[d], 12\n\t"
        "add   %[sum], %[sum], %[lo]\n\t"
        "add   %[sum], %[sum], %[hi]\n\t"
        "extui %[lo], %[w1], 0, 16\n\t"
        "extui %[hi], %[w1], 16, 16\n\t"
        "addi  %[s], %[s], 16\n\t"
        "addi  %[d], %[d], 16\n\t"
        "add   %[sum], %[sum], %[lo]\n\t"
        "add   %[sum], %[sum], %[hi]\n\t"
        "addi  %[cnt], %[cnt], -1\n\t"
        "bnez  %[cnt], 1b\n\t"
        : [s] "+r"(s), [d] "+r"(d), [sum] "+r"(sum), [cnt] "+r"(blocks),
          [w0] "=&r"(w0), [w1] "=&r"(w1), [lo] "=&r"(lo), [hi] "=&r"(hi)
        :
        : "memory"
      );
      len = (u16_t)(len & 15);
    }
#else
    while (len >= 16) {
      const lwip_u32_alias_t *s32 = (const lwip_u32_alias_t *)(const void *)s;
      lwip_u32_alias_t *d32 = (lwip_u32_alias_t *)(void *)d;
      u32_t w0 = s32[0];
      u32_t w1 = s32[1];
      u32_t w2 = s32[2];
      u32_t w3 = s32[3];
      d32[0] = w0;
      d32[1] = w1;
      d32[2] = w2;
      d32[3] = w3;
      sum += (w0 & 0xFFFFUL) + (w0 >> 16);
      sum += (w1 & 0xFFFFUL) + (w1 >> 16);
      sum += (w2 & 0xFFFFUL) + (w2 >> 16);
      sum += (w3 & 0xFFFFUL) + (w3 >> 16);
      s += 16;
      d += 16;
      len = (u16_t)(len - 16);
    }
#endif

    while (len >= 4) {
      u32_t w = *(const lwip_u32_alias_t *)(const void *)s;
      *(lwip_u32_alias_t *)(void *)d = w;
      sum += (w & 0xFFFFUL) + (w >> 16);
      s += 4;
      d += 4;
      len = (u16_t)(len - 4);
    }

    if (len >= 2) {
      u16_t h = *(const lwip_u16_alias_t *)(const void *)s;
      *(lwip_u16_alias_t *)(void *)d = h;
      sum += h;
      s += 2;
      d += 2;
      len = (u16_t)(len - 2);
    }

    if (len > 0) {
      u8_t b = *s;
      *d = b;
      sum += b;
    }

    sum = FOLD_U32T(sum);
    sum = FOLD_U32T(sum);
    if (odd) {
      sum = SWAP_BYTES_IN_WORD(sum);
    }
    return (u16_t)sum;
  }

  /* Fast Path B: same 2-byte parity (e.g. 0 mod 4 vs 2 mod 4).
   * Single memory pass via 16-bit half-word loads/stores. */
  if ((xor_align & 1) == 0) {
    const lwip_u16_alias_t *s16;
    lwip_u16_alias_t *d16;

    odd = (int)((mem_ptr_t)s & 1);
    if (odd) {
      u8_t b = *s++;
      *d++ = b;
      sum = ((u32_t)b) << 8;
      len--;
    }

    s16 = (const lwip_u16_alias_t *)(const void *)s;
    d16 = (lwip_u16_alias_t *)(void *)d;

#if defined(__XTENSA__) && defined(__GNUC__)
    /* Align dst to 4 bytes while keeping (s - 2) strictly in-bounds so every
     * load/store in the main loop is 32-bit aligned (Xtensa SRC funnel shift). */
    if ((((mem_ptr_t)d16 & 3) != 0) && (len >= 2)) {
      u16_t h = *s16++;
      *d16++ = h;
      sum += h;
      len = (u16_t)(len - 2);
    } else if (len >= 20) {
      u16_t h0 = s16[0];
      u16_t h1 = s16[1];
      d16[0] = h0;
      d16[1] = h1;
      sum += (u32_t)h0 + (u32_t)h1;
      s16 += 2;
      d16 += 2;
      len = (u16_t)(len - 4);
    }

    if ((((mem_ptr_t)d16 & 3) == 0) && (len >= 18)) {
      /* blocks * 16 <= len - 2, so max read at sa[4] is s + 16*blocks + 1 <= s + len - 1. */
      u32_t blocks = (u32_t)(len - 2) >> 4;
      const u32_t *sa = (const u32_t *)(const void *)((const u8_t *)s16 - 2);
      u32_t *da = (u32_t *)(void *)d16;
      u32_t r0, r1, r2, w, lo, hi;
      __asm__ __volatile__(
        "l32i    %[r0], %[sa], 0        \n\t"
        "ssai    16                     \n\t"
        "loopnez %[cnt], 1f             \n\t"
        "l32i    %[r1], %[sa], 4        \n\t"
        "l32i    %[r2], %[sa], 8        \n\t"
        "src     %[w],  %[r1], %[r0]    \n\t"
        "s32i    %[w],  %[da], 0        \n\t"
        "extui   %[lo], %[w],  0, 16    \n\t"
        "extui   %[hi], %[w],  16, 16   \n\t"
        "add     %[sum], %[sum], %[lo]  \n\t"
        "add     %[sum], %[sum], %[hi]  \n\t"
        "src     %[w],  %[r2], %[r1]    \n\t"
        "s32i    %[w],  %[da], 4        \n\t"
        "extui   %[lo], %[w],  0, 16    \n\t"
        "extui   %[hi], %[w],  16, 16   \n\t"
        "l32i    %[r1], %[sa], 12       \n\t"
        "add     %[sum], %[sum], %[lo]  \n\t"
        "l32i    %[r0], %[sa], 16       \n\t"
        "add     %[sum], %[sum], %[hi]  \n\t"
        "src     %[w],  %[r1], %[r2]    \n\t"
        "s32i    %[w],  %[da], 8        \n\t"
        "extui   %[lo], %[w],  0, 16    \n\t"
        "extui   %[hi], %[w],  16, 16   \n\t"
        "add     %[sum], %[sum], %[lo]  \n\t"
        "add     %[sum], %[sum], %[hi]  \n\t"
        "src     %[w],  %[r0], %[r1]    \n\t"
        "s32i    %[w],  %[da], 12       \n\t"
        "extui   %[lo], %[w],  0, 16    \n\t"
        "extui   %[hi], %[w],  16, 16   \n\t"
        "addi    %[sa], %[sa], 16       \n\t"
        "addi    %[da], %[da], 16       \n\t"
        "add     %[sum], %[sum], %[lo]  \n\t"
        "add     %[sum], %[sum], %[hi]  \n\t"
        "1:                             \n\t"
        : [sa] "+&a"(sa), [da] "+&a"(da), [sum] "+&a"(sum),
          [r0] "=&a"(r0), [r1] "=&a"(r1), [r2] "=&a"(r2),
          [w] "=&a"(w), [lo] "=&a"(lo), [hi] "=&a"(hi)
        : [cnt] "a"(blocks)
        : "memory"
      );
      s16 += (blocks << 3);
      d16 = (lwip_u16_alias_t *)(void *)da;
      len = (u16_t)(len - (blocks << 4));
    }
#endif

    while (len >= 8) {
      u16_t h0 = s16[0];
      u16_t h1 = s16[1];
      u16_t h2 = s16[2];
      u16_t h3 = s16[3];
      d16[0] = h0;
      d16[1] = h1;
      d16[2] = h2;
      d16[3] = h3;
      sum += (u32_t)h0 + (u32_t)h1 + (u32_t)h2 + (u32_t)h3;
      s16 += 4;
      d16 += 4;
      len = (u16_t)(len - 8);
    }

    while (len >= 2) {
      u16_t h = *s16++;
      *d16++ = h;
      sum += h;
      len = (u16_t)(len - 2);
    }

    if (len > 0) {
      u8_t b = *(const u8_t *)s16;
      *(u8_t *)d16 = b;
      sum += b;
    }

    sum = FOLD_U32T(sum);
    sum = FOLD_U32T(sum);
    if (odd) {
      sum = SWAP_BYTES_IN_WORD(sum);
    }
    return (u16_t)sum;
  }

  /* Fallback C: opposite byte parity (src odd, dst even or vice versa).
   * Copy via platform MEMCPY then run fast LWIP_CHKSUM on cache-hot dst. */
  MEMCPY(dst, src, len);
  return LWIP_CHKSUM(dst, len);
#else
  MEMCPY(dst, src, len);
  return LWIP_CHKSUM(dst, len);
#endif
}
#endif /* LWIP_CHKSUM_COPY_ALGORITHM */
