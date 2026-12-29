/* شیم JNI روی C API موتور tinyasr و مسیر مجزای Silero VAD (ترد ضبط) + ContextGraph (ترد دیکد). */
#define _GNU_SOURCE
#include <jni.h>
#include <sched.h>
#include <stdint.h>
#include <stdio.h>
#include <string.h>

#include "tinyasr.h"
#include "tinyasr_fast.h"

static _Thread_local char g_err[1024];

static void set_err(const char *src) {
  if (src != NULL) {
    snprintf(g_err, sizeof(g_err), "%s", src);
  } else {
    g_err[0] = '\0';
  }
}

static jstring to_jstring(JNIEnv *env, const char *text) {
  return (*env)->NewStringUTF(env, text != NULL ? text : "");
}

JNIEXPORT jlong JNICALL Java_com_homecontrol_dashboard_TinyAsrJni_nativeLoad(
    JNIEnv *env, jclass clazz, jstring asrPath, jstring vadPath) {
  (void)clazz;
  const char *asr = (*env)->GetStringUTFChars(env, asrPath, NULL);
  const char *vad = (*env)->GetStringUTFChars(env, vadPath, NULL);
  char err[1024] = {0};
  tinyasr_models *models = NULL;
  if (asr != NULL && vad != NULL) {
    models = tinyasr_load_file(asr, vad, err, sizeof(err));
  }
  set_err(err);
  if (asr != NULL) (*env)->ReleaseStringUTFChars(env, asrPath, asr);
  if (vad != NULL) (*env)->ReleaseStringUTFChars(env, vadPath, vad);
  return (jlong)(intptr_t)models;
}

JNIEXPORT jstring JNICALL Java_com_homecontrol_dashboard_TinyAsrJni_nativeLastError(
    JNIEnv *env, jclass clazz) {
  (void)clazz;
  return to_jstring(env, g_err);
}

JNIEXPORT jint JNICALL Java_com_homecontrol_dashboard_TinyAsrJni_nativeVersion(
    JNIEnv *env, jclass clazz) {
  (void)env;
  (void)clazz;
  return (jint)tinyasr_version();
}

/* توصیهٔ رسمی هدر tinyasr: چفت‌کردن تردِ دیکد به هسته‌های بزرگ/اصلی (با یک کلاک مشترک). */
JNIEXPORT jint JNICALL Java_com_homecontrol_dashboard_TinyAsrJni_nativePinBigCores(
    JNIEnv *env, jclass clazz) {
  (void)env;
  (void)clazz;
  int cap[CPU_SETSIZE];
  int n = 0;
  int max = 0;
  int big = 0;
  for (; n < CPU_SETSIZE; n++) {
    char path[64];
    snprintf(path, sizeof path, "/sys/devices/system/cpu/cpu%d/cpu_capacity", n);
    FILE *f = fopen(path, "r");
    if (f == NULL) break;
    if (fscanf(f, "%d", &cap[n]) != 1) cap[n] = 0;
    fclose(f);
    if (cap[n] > max) max = cap[n];
  }
  cpu_set_t set;
  CPU_ZERO(&set);
  for (int i = 0; i < n; i++) {
    if (max > 0 && cap[i] * 10 >= max * 9) {
      CPU_SET(i, &set);
      big++;
    }
  }
  if (big > 0) sched_setaffinity(0, sizeof set, &set);
  return big;
}

JNIEXPORT void JNICALL Java_com_homecontrol_dashboard_TinyAsrJni_nativeSetThreads(
    JNIEnv *env, jclass clazz, jlong models, jint threads) {
  (void)env;
  (void)clazz;
  tinyasr_set_threads((tinyasr_models *)(intptr_t)models, (uint32_t)threads);
}

JNIEXPORT void JNICALL Java_com_homecontrol_dashboard_TinyAsrJni_nativeFreeModels(
    JNIEnv *env, jclass clazz, jlong models) {
  (void)env;
  (void)clazz;
  tinyasr_free((tinyasr_models *)(intptr_t)models);
}

JNIEXPORT jlong JNICALL Java_com_homecontrol_dashboard_TinyAsrJni_nativeVadNew(
    JNIEnv *env, jclass clazz, jlong models) {
  (void)env;
  (void)clazz;
  tinyasr_vad *vad = tinyasr_vad_new((const tinyasr_models *)(intptr_t)models);
  return (jlong)(intptr_t)vad;
}

JNIEXPORT jint JNICALL Java_com_homecontrol_dashboard_TinyAsrJni_nativeVadPush(
    JNIEnv *env, jclass clazz, jlong vad, jfloatArray pcm) {
  (void)clazz;
  jsize len = (*env)->GetArrayLength(env, pcm);
  jfloat *data = (*env)->GetFloatArrayElements(env, pcm, NULL);
  int voiced = 0;
  if (data != NULL) {
    voiced = tinyasr_vad_push((tinyasr_vad *)(intptr_t)vad, data, (size_t)len);
    (*env)->ReleaseFloatArrayElements(env, pcm, data, JNI_ABORT);
  }
  return (jint)voiced;
}

JNIEXPORT void JNICALL Java_com_homecontrol_dashboard_TinyAsrJni_nativeVadReset(
    JNIEnv *env, jclass clazz, jlong vad) {
  (void)env;
  (void)clazz;
  tinyasr_vad_reset((tinyasr_vad *)(intptr_t)vad);
}

JNIEXPORT void JNICALL Java_com_homecontrol_dashboard_TinyAsrJni_nativeVadFree(
    JNIEnv *env, jclass clazz, jlong vad) {
  (void)env;
  (void)clazz;
  tinyasr_vad_free((tinyasr_vad *)(intptr_t)vad);
}

JNIEXPORT jlong JNICALL Java_com_homecontrol_dashboard_TinyAsrJni_nativeFastNew(
    JNIEnv *env, jclass clazz, jlong models, jint beam) {
  (void)env;
  (void)clazz;
  tinyasr_fast *fast = tinyasr_fast_new(
      (const tinyasr_models *)(intptr_t)models, "fa", (uint32_t)beam);
  set_err(fast == NULL ? "tinyasr_fast_new returned NULL" : "");
  return (jlong)(intptr_t)fast;
}

JNIEXPORT void JNICALL Java_com_homecontrol_dashboard_TinyAsrJni_nativeFastSetContext(
    JNIEnv *env, jclass clazz, jlong fast, jstring phrasesNewline, jfloat score) {
  (void)clazz;
  const char *phrases = phrasesNewline != NULL
      ? (*env)->GetStringUTFChars(env, phrasesNewline, NULL)
      : NULL;
  tinyasr_fast_set_context((tinyasr_fast *)(intptr_t)fast, phrases, (float)score);
  if (phrases != NULL) {
    (*env)->ReleaseStringUTFChars(env, phrasesNewline, phrases);
  }
}

JNIEXPORT jstring JNICALL Java_com_homecontrol_dashboard_TinyAsrJni_nativeFastDecode(
    JNIEnv *env, jclass clazz, jlong fast, jfloatArray pcm) {
  (void)clazz;
  jsize len = (*env)->GetArrayLength(env, pcm);
  jfloat *data = (*env)->GetFloatArrayElements(env, pcm, NULL);
  const char *text = "";
  if (data != NULL) {
    const char *result = tinyasr_fast_decode(
        (tinyasr_fast *)(intptr_t)fast, data, (size_t)len);
    if (result != NULL) text = result;
    (*env)->ReleaseFloatArrayElements(env, pcm, data, JNI_ABORT);
  }
  return to_jstring(env, text);
}

JNIEXPORT void JNICALL Java_com_homecontrol_dashboard_TinyAsrJni_nativeFastFree(
    JNIEnv *env, jclass clazz, jlong fast) {
  (void)env;
  (void)clazz;
  tinyasr_fast_free((tinyasr_fast *)(intptr_t)fast);
}
