/* شیم JNI روی C API موتور tinyasr (فایل tinyasr.h موقع بیلد کنار این فایل کپی می‌شود). */
#define _GNU_SOURCE
#include <jni.h>
#include <sched.h>
#include <stdint.h>
#include <stdio.h>
#include <string.h>

#include "tinyasr.h"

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

JNIEXPORT jint JNICALL Java_com_homecontrol_dashboard_TinyAsrJni_nativeChunkMs(
    JNIEnv *env, jclass clazz, jlong models) {
  (void)env;
  (void)clazz;
  return (jint)tinyasr_chunk_ms((const tinyasr_models *)(intptr_t)models);
}

/* برگرفته از توصیهٔ هدر خود موتور: چفت‌کردن به هسته‌هایی که cpu_capacity نزدیک بیشینه دارند. */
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

JNIEXPORT jlong JNICALL Java_com_homecontrol_dashboard_TinyAsrJni_nativeNewSession(
    JNIEnv *env, jclass clazz, jlong models) {
  (void)env;
  (void)clazz;
  tinyasr_session *session = tinyasr_session_new(
      (const tinyasr_models *)(intptr_t)models, "fa", NULL, NULL, 1, 0);
  set_err(session == NULL ? "tinyasr_session_new returned NULL" : "");
  return (jlong)(intptr_t)session;
}

JNIEXPORT jstring JNICALL Java_com_homecontrol_dashboard_TinyAsrJni_nativePush(
    JNIEnv *env, jclass clazz, jlong session, jfloatArray pcm) {
  (void)clazz;
  jsize len = (*env)->GetArrayLength(env, pcm);
  jfloat *data = (*env)->GetFloatArrayElements(env, pcm, NULL);
  const char *json = "[]";
  if (data != NULL) {
    const char *result = tinyasr_session_push(
        (tinyasr_session *)(intptr_t)session, data, (size_t)len);
    if (result != NULL) json = result;
    (*env)->ReleaseFloatArrayElements(env, pcm, data, JNI_ABORT);
  }
  return to_jstring(env, json);
}

JNIEXPORT jstring JNICALL Java_com_homecontrol_dashboard_TinyAsrJni_nativeFinish(
    JNIEnv *env, jclass clazz, jlong session) {
  (void)clazz;
  const char *json = tinyasr_session_finish((tinyasr_session *)(intptr_t)session);
  return to_jstring(env, json != NULL ? json : "[]");
}

JNIEXPORT void JNICALL Java_com_homecontrol_dashboard_TinyAsrJni_nativeFreeSession(
    JNIEnv *env, jclass clazz, jlong session) {
  (void)env;
  (void)clazz;
  tinyasr_session_free((tinyasr_session *)(intptr_t)session);
}

JNIEXPORT void JNICALL Java_com_homecontrol_dashboard_TinyAsrJni_nativeFreeModels(
    JNIEnv *env, jclass clazz, jlong models) {
  (void)env;
  (void)clazz;
  tinyasr_free((tinyasr_models *)(intptr_t)models);
}
