// Custom compilation bridge for optimized Networking core (Arduino-ESP32 Core v3+)
// Under hybrid `framework = arduino, espidf`, the Arduino ESP-IDF component already compiles Network into libarduino.a.
#if !defined(ACHAEMENID_HYBRID_ESPIDF)
#include <Arduino.h> // IWYU pragma: keep
#if (defined(ESP_ARDUINO_VERSION_MAJOR) && (ESP_ARDUINO_VERSION_MAJOR >= 3)) || __has_include(<NetworkClient.h>)
#include <NetworkEvents.cpp>
#include <NetworkInterface.cpp>
#include <NetworkManager.cpp>
#include <NetworkClient.cpp>
#include <NetworkUdp.cpp>
#include <NetworkServer.cpp>
#endif
#endif // !ACHAEMENID_HYBRID_ESPIDF
