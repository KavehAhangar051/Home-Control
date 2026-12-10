#ifndef HW_MODULE_MANAGER_H
#define HW_MODULE_MANAGER_H

#include <Arduino.h>
#include <ConfigTypes.h>

/**
 * @brief Lightweight driver registry for multi-pin ready-made hardware modules
 * (e.g. 74HC595 shift registers, and future I2C/SPI expanders).
 *
 * Keeps RAM footprint minimal (~128 bytes total static BSS across MAX_HW_MODULES).
 */
class HwModuleManager {
public:
  struct ModuleSlot {
    HwModuleConfig config;
    uint32_t outputStateMask; // Bit i holds output state of channel i (0..31)
    bool hardwareReady;
    bool dirty;
  };

  HwModuleManager();

  bool upsertModule(const HwModuleConfig& config);
  bool removeModule(uint8_t moduleId);
  void clearAllModules();

  bool hasModuleId(uint8_t moduleId) const;
  const HwModuleConfig* getModuleById(uint8_t moduleId) const;
  const HwModuleConfig* getModuleBySlot(int slot) const;
  int getActiveCount() const;

  bool isChannelValid(uint8_t moduleId, uint8_t channel) const;
  bool writeChannel(uint8_t moduleId, uint8_t channel, bool state);
  bool getChannelState(uint8_t moduleId, uint8_t channel) const;

  // Coalesces shift/latch cycles when applying multiple initial states in one pass.
  void beginBatch();
  void endBatch();
  void flushAll();

  void printStatus() const;

private:
  ModuleSlot _slots[MAX_HW_MODULES];
  bool _batching;

  static bool isOutputGpioAllowed(int8_t pin);
  static bool validateConfig(const HwModuleConfig& config);
  static void initSlotHardware(ModuleSlot& slot);
  static void flushSlotHardware(ModuleSlot& slot);
};

#endif // HW_MODULE_MANAGER_H

