#ifndef TINYASR_FAST_H
#define TINYASR_FAST_H

#include <stddef.h>
#include <stdint.h>
#include "tinyasr.h"

#ifdef __cplusplus
extern "C" {
#endif

typedef struct tinyasr_vad tinyasr_vad;
typedef struct tinyasr_fast tinyasr_fast;

tinyasr_vad *tinyasr_vad_new(const tinyasr_models *m);
int tinyasr_vad_push(tinyasr_vad *v, const float *pcm, size_t n);
void tinyasr_vad_reset(tinyasr_vad *v);
void tinyasr_vad_free(tinyasr_vad *v);

tinyasr_fast *tinyasr_fast_new(const tinyasr_models *m, const char *lang, uint32_t beam);
void tinyasr_fast_set_context(tinyasr_fast *f, const char *phrases_newline, float score);
const char *tinyasr_fast_decode(tinyasr_fast *f, const float *pcm, size_t n);
void tinyasr_fast_free(tinyasr_fast *f);

#ifdef __cplusplus
}
#endif

#endif
