#ifndef CONFIG_APPLIER_H
#define CONFIG_APPLIER_H

#include <AchaemenidConfigProtocol.h>
#include <PinManager.h>

class AuxNodeManager;
class HwModuleManager;

/**
 * @namespace ConfigApplier
 * @brief Applies parsed configuration results to PinManager, AuxNodeManager, and HwModuleManager.
 *
 * Separates the configuration logic from the hardware GPIO logic.
 */
namespace ConfigApplier {
/**
 * @brief Applies a parsed configuration to PinManager and optional AuxNodeManager / HwModuleManager.
 */
int apply(const ParseResult& config, PinManager* pinManager, AuxNodeManager* auxNodeManager = nullptr,
          HwModuleManager* hwModuleManager = nullptr);
/**
 * @brief Validates and incrementally reconciles a streamed ESP_CFG_V2 snapshot.
 * Unchanged segments and output states are left untouched.
 */
int applyStream(const char* payload, PinManager* pinManager, AuxNodeManager* auxNodeManager = nullptr,
                HwModuleManager* hwModuleManager = nullptr);

/**
 * @brief Applies a single parsed segment configuration to PinManager and optional managers.
 */
bool applySegment(const SegmentConfig& seg, PinManager* pinManager, AuxNodeManager* auxNodeManager = nullptr,
                  HwModuleManager* hwModuleManager = nullptr);
} // namespace ConfigApplier

#endif // CONFIG_APPLIER_H
