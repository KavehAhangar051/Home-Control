"use client";

import { useCallback, useEffect, useRef } from "react";
import type { Macro } from "@/features/iot/hooks/store/types";
import { useIoTStore } from "@/features/iot/hooks/useIoTStore";
import { defaultDeviceSyncGateway } from "@/features/iot/services/deviceGatewayAdapter";
import { onMqttStateChange } from "@/features/iot/services/mqtt/client";
import type { IDeviceSyncPort } from "@/features/iot/services/ports";
import { isReadOnlyInputSegment } from "@/features/iot/utils/analogInput";
import {
  clampAnalogValue,
  clampPwmResolution,
  getAnalogMaxDuty,
  isAnalogOutputSegment,
} from "@/features/iot/utils/analogOutput";
import {
  formatDeviceLevelNotification,
  formatDeviceStateNotification,
} from "@/features/iot/utils/deviceNotification";
import type { MacroExecutionPlan } from "@/features/iot/utils/macroEngine";

// Existing implementation retained below; notification wrappers are applied at dispatch boundaries.
