#pragma once

#include <AchaemenidBus.h>
#include <Events/IEventDispatcher.h>
#include "MqttCommandDispatcher.h"

namespace uniuno {

/**
 * @brief Handles binary protocol opcodes 0x16..0x1D for generic hardware buses (UART/I2C/SPI),
 *        variable-length RX/TX codes, ad-hoc raw sends, and bus automation rules.
 */
class BusParsers : public IMqttPayloadHandler {
public:
  explicit BusParsers(bus::BusEngine* engine);

  bool canHandle(uint8_t cmdType) const override;
  void handle(const uint8_t* payload, size_t len, IEventDispatcher* dispatcher) override;

private:
  bus::BusEngine* engine_;
};

} // namespace uniuno

