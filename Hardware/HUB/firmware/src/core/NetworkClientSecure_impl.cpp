// Custom compilation bridge for optimized NetworkClientSecure (Arduino-ESP32 Core v3+)
// Under hybrid `framework = arduino, espidf`, the Arduino ESP-IDF component already compiles NetworkClientSecure into libarduino.a.
#if !defined(ACHAEMENID_HYBRID_ESPIDF)
#include <Arduino.h> // IWYU pragma: keep
#if (defined(ESP_ARDUINO_VERSION_MAJOR) && (ESP_ARDUINO_VERSION_MAJOR >= 3)) || __has_include(<NetworkClientSecure.h>)
#include <NetworkClientSecure.cpp>
#include <ssl_client.cpp>
#endif
#endif // !ACHAEMENID_HYBRID_ESPIDF
