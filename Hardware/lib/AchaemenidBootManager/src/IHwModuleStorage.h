#ifndef I_HW_MODULE_STORAGE_H
#define I_HW_MODULE_STORAGE_H

#include <AchaemenidConfigProtocol.h>

class HwModuleManager;

namespace uniuno {

/**
 * @brief Persistence interface for registered multi-pin hardware modules (e.g. 74HC595).
 */
class IHwModuleStorage {
public:
  virtual ~IHwModuleStorage() = default;
  virtual void saveHwModules(const ParseResult& parsed) = 0;
  virtual void saveHwModules(const HwModuleManager& hwModules) = 0;
  virtual bool loadHwModules(ParseResult& out) = 0;
  /** Lightweight load into ConfigHeaderResult without allocating a 124KB ParseResult. */
  virtual bool loadHwModules(ConfigHeaderResult& out) = 0;
};

} // namespace uniuno

#endif // I_HW_MODULE_STORAGE_H

