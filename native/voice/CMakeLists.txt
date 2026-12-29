cmake_minimum_required(VERSION 3.22)
project(voiceasr C)

# کتابخانهٔ استاتیک tinyasr را scripts/build-voice-engine.mjs برای هر ABI در prebuilt/ می‌گذارد.
set(TINYASR_A "${CMAKE_CURRENT_SOURCE_DIR}/prebuilt/${ANDROID_ABI}/libtinyasr.a")
if(NOT EXISTS "${TINYASR_A}")
    message(FATAL_ERROR
        "Home Control voice: libtinyasr.a for ABI '${ANDROID_ABI}' is missing. "
        "Run: node scripts/build-voice-engine.mjs")
endif()

add_library(voiceasr SHARED voice_asr_jni.c)
target_include_directories(voiceasr PRIVATE "${CMAKE_CURRENT_SOURCE_DIR}/include")

add_library(tinyasr_prebuilt STATIC IMPORTED)
set_target_properties(tinyasr_prebuilt PROPERTIES IMPORTED_LOCATION "${TINYASR_A}")

target_link_libraries(
    voiceasr
    PRIVATE
    -Wl,--whole-archive
    tinyasr_prebuilt
    -Wl,--no-whole-archive
    log
    dl
    m
    pthread
)
