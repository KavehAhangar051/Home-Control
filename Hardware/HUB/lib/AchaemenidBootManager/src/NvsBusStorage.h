#ifndef NVS_BUS_STORAGE_H
#define NVS_BUS_STORAGE_H

#include <AchaemenidBus.h>
#include <Preferences.h>

namespace uniuno {

/**
 * @brief Atomic dual-bank NVS storage for generic hardware buses, variable-length codes, and bus rules.
 */
class NvsBusStorage {
public:
  bool saveAll(const bus::BusEngine& engine);
  bool loadAll(bus::BusEngine& engine);
};

} // namespace uniuno

#endif // NVS_BUS_STORAGE_H

