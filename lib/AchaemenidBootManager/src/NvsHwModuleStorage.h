#ifndef NVS_HW_MODULE_STORAGE_H
#define NVS_HW_MODULE_STORAGE_H

#include "IHwModuleStorage.h"
#include <Preferences.h>

namespace uniuno {

/**
 * @brief Atomic dual-bank NVS storage for hardware modules (e.g. 74HC595 shift registers).
 */
class NvsHwModuleStorage : public IHwModuleStorage {
public:
  void saveHwModules(const ParseResult& parsed) override;
  void saveHwModules(const HwModuleManager& hwModules) override;
  bool loadHwModules(ParseResult& out) override;
  bool loadHwModules(ConfigHeaderResult& out) override;
};

} // namespace uniuno

#endif // NVS_HW_MODULE_STORAGE_H

