// Custom compilation bridge for optimized WiFi library located in include/WiFi (Arduino-ESP32 Core v3+)
// Under hybrid `framework = arduino, espidf`, the Arduino ESP-IDF component already compiles WiFi into libarduino.a.
#if !defined(ACHAEMENID_HYBRID_ESPIDF)
#include <Arduino.h> // IWYU pragma: keep
#if defined(ESP_ARDUINO_VERSION_MAJOR) && ESP_ARDUINO_VERSION_MAJOR >= 3
#define ACHAEMENID_WIFI_IMPL_ENABLED
#elif __has_include(<WiFi.h>) && __has_include(<NetworkClient.h>)
#define ACHAEMENID_WIFI_IMPL_ENABLED
#endif

#ifdef ACHAEMENID_WIFI_IMPL_ENABLED
#include <WiFi.cpp>
#include <WiFiAP.cpp>
#include <WiFiGeneric.cpp>
#include <WiFiMulti.cpp>
#include <WiFiScan.cpp>
#include <WiFiSTA.cpp>
#include <AP.cpp>
#include <STA.cpp>
#endif
#endif // !ACHAEMENID_HYBRID_ESPIDF
