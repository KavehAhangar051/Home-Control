/**
 * Public contract for pin operations, re-exported from the feature's hook module.
 *
 * Other features (lighting, dashboard) need to name the options they pass to
 * `setPinAnalogValue`, so the owner type is published from here instead of importing the hook
 * module across the feature boundary.
 */
export type { SetPinAnalogOptions } from "../hooks/achaemenidState/usePinOperations";
