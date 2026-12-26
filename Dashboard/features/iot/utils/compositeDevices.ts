/**
 * Composite devices: normalization, validation, and live evaluation for
 * thermostat, smart door, RGB controller, and custom bundle devices.
 *
 * The implementation is split into focused modules (constants, kind metadata,
 * normalization, usage maps, validation, thermostat, smart door, RGB); this
 * barrel preserves the original `compositeDevices` public API so existing
 * imports keep working.
 */

export {
  DEFAULT_RGB_HEX,
  DEFAULT_THERMOSTAT_HYSTERESIS_C,
  DEFAULT_THERMOSTAT_TARGET_C,
  MAX_THERMOSTAT_TARGET_C,
  MIN_THERMOSTAT_TARGET_C,
} from "./compositeDevices.constants";

export {
  type CompositeDeviceHealthSummary,
  type CompositeHealthTone,
  type CompositeMemberHealthItem,
  type CompositeMemberHealthStatus,
  evaluateCompositeDeviceHealth,
} from "./compositeDevices.health";

export {
  COMPOSITE_DEVICE_KINDS,
  type CompositeDeviceKindMeta,
  createCompositeDeviceId,
  getCompositeDeviceKindMeta,
  RGB_PRESET_COLORS,
  type RgbPresetColor,
} from "./compositeDevices.meta";

export {
  clampThermostatTargetC,
  normalizeCompositeDevice,
  normalizeCompositeDeviceList,
  normalizeHexColor,
} from "./compositeDevices.normalize";

export {
  hexToRgbDuties,
  type RgbChannelValues,
  type RgbDutyTargets,
  type RgbLiveColor,
  rgbDutiesToColor,
} from "./compositeDevices.rgb";

export {
  evaluateSmartDoorState,
  type SmartDoorEvaluation,
} from "./compositeDevices.smartDoor";

export {
  buildThermostatHardwareRule,
  evaluateThermostatState,
  type ThermostatEvaluation,
  type ThermostatLiveStatus,
  type ThermostatOutputCommand,
} from "./compositeDevices.thermostat";

export {
  buildSegmentCompositeUsageMap,
  collectHiddenCompositeSegmentIds,
  getCompositeDeviceMemberIds,
  getCompositeDevicesForGroup,
} from "./compositeDevices.usage";

export {
  type CompositeValidationResult,
  validateCompositeDeviceDraft,
} from "./compositeDevices.validate";
