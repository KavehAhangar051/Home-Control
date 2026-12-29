import { useState } from "react";
import type {
  Automation,
  AutomationAction,
  ConditionLogic,
  RuleGuardCondition,
} from "@/features/iot/hooks/store/types";
import {
  normalizeRuleGuardCondition,
  validateConditionEntry,
} from "@/features/iot/utils/macroEngine";
import { useIoTStore } from "@/features/iot/hooks/useIoTStore";
import { isPendingTimerTimestamp } from "@/features/iot/utils/automationSchedule";

interface AutomationFormDraftInput {
  editingId: string | null;
  title: string;
  autoType: "schedule" | "timer" | "weather";
  time: string;
  days: number[];
  repeatCount: number | "";
  delayHours: number | "";
  delayMinutes: number | "";
  delaySeconds: number | "";
  city: string;
  temperatureThreshold: number | "";
  temperatureCondition: "greater" | "less";
  intervalMinutes: number | "";
  hasWeatherCondition: boolean;
  segmentConditions?: RuleGuardCondition[];
  segmentConditionLogic?: ConditionLogic;
  actions: AutomationAction[];
}

type ValidationResult = { ok: true; automation: Automation } | { ok: false; errorMessage: string };

interface ComputedTimerSchedule {
  time: string;
  days: number[];
  repeatCount: number;
}

export function computeTimerSchedule(
  delayHours: number,
  delayMinutes: number,
  delaySeconds = 0,
  now: Date = new Date(),
): ComputedTimerSchedule {
  const totalDelayMs =
    ((Math.max(0, delayHours) * 60 + Math.max(0, delayMinutes)) * 60 + Math.max(0, delaySeconds)) *
    1000;

  const targetDate = new Date(now.getTime() + totalDelayMs);

  const formattedHours = targetDate.getHours().toString().padStart(2, "0");
  const formattedMinutes = targetDate.getMinutes().toString().padStart(2, "0");
  const formattedSeconds = targetDate.getSeconds().toString().padStart(2, "0");

  return {
    time: `${formattedHours}:${formattedMinutes}:${formattedSeconds}`,
    days: [targetDate.getDay()],
    repeatCount: 1,
  };
}

function resolvePositiveNumber(value: number | ""): number | undefined {
  return value !== "" && value > 0 ? value : undefined;
}

interface ResolvedDraftTiming {
  time: string;
  days: number[];
  repeatCount: number | undefined;
  conditionType: "time" | "weather";
}

function resolveDraftTimingAndCondition(
  input: AutomationFormDraftInput,
  finalTempThresh: number | undefined,
  finalIntervalMinutes: number | undefined,
  now: Date,
): { ok: true; value: ResolvedDraftTiming } | { ok: false; errorMessage: string } {
  let time = input.time;
  let days = [...input.days];
  let repeatCount = resolvePositiveNumber(input.repeatCount);
  let conditionType: "time" | "weather" = "time";

  if (input.autoType === "timer") {
    const dHours = Math.max(0, Math.floor(Number(input.delayHours) || 0));
    const dMins = Math.max(0, Math.floor(Number(input.delayMinutes) || 0));
    const dSecs = Math.max(0, Math.floor(Number(input.delaySeconds) || 0));

    if (dHours === 0 && dMins === 0 && dSecs === 0) {
      return { ok: false, errorMessage: "زمان تاخیر را مشخص کن." };
    }

    const timerSchedule = computeTimerSchedule(dHours, dMins, dSecs, now);
    time = timerSchedule.time;
    days = timerSchedule.days;
    repeatCount = timerSchedule.repeatCount;
  } else if (input.autoType === "weather") {
    if (!input.city || finalTempThresh === undefined || !finalIntervalMinutes) {
      return { ok: false, errorMessage: "شهر، شرط دما و دوره بررسی را مشخص کن." };
    }

    conditionType = "weather";
    time = "";
    days = [];
  } else if (!input.time || input.days.length === 0) {
    return { ok: false, errorMessage: "زمان و روزهای هفته را مشخص کن." };
  }

  if ((input.autoType === "timer" || input.autoType === "schedule") && input.hasWeatherCondition) {
    if (!input.city || finalTempThresh === undefined) {
      return { ok: false, errorMessage: "شهر و شرط دما را مشخص کن." };
    }

    conditionType = "weather";
  }

  return {
    ok: true,
    value: { time, days, repeatCount, conditionType },
  };
}

export function inferAutomationEditType(auto: Automation): "schedule" | "timer" | "weather" {
  if (auto.intervalMinutes) return "weather";

  return isPendingTimerTimestamp(auto.targetTimestamp) ? "timer" : "schedule";
}

export function buildValidatedAutomationDraft(
  input: AutomationFormDraftInput,
  now: Date = new Date(),
): ValidationResult {
  const finalTempThresh =
    input.temperatureThreshold !== "" ? input.temperatureThreshold : undefined;

  const finalIntervalMinutes = resolvePositiveNumber(input.intervalMinutes);

  const timingResult = resolveDraftTimingAndCondition(
    input,
    finalTempThresh,
    finalIntervalMinutes,
    now,
  );

  if ("errorMessage" in timingResult) {
    return timingResult;
  }

  if (!input.title) {
    return { ok: false, errorMessage: "عنوان را وارد کن." };
  }

  if (input.actions.length === 0) {
    return { ok: false, errorMessage: "حداقل یک عملیات مشخص کن." };
  }

  for (let index = 0; index < input.actions.length; index += 1) {
    const action = input.actions[index];
    if (!action || action.actionKind !== "notify") continue;

    const message = typeof action.notifyMessage === "string" ? action.notifyMessage.trim() : "";
    if (!message) {
      return { ok: false, errorMessage: `عملیات ${index + 1}: متن اعلان را وارد کن.` };
    }
    if (message.length > 200) {
      return { ok: false, errorMessage: `عملیات ${index + 1}: متن اعلان حداکثر 200 کاراکتر باشد.` };
    }
  }

  const { time, days, repeatCount, conditionType } = timingResult.value;

  const normalizedSegmentConditions = Array.isArray(input.segmentConditions)
    ? input.segmentConditions
        .map((c) => normalizeRuleGuardCondition(c))
        .filter((c): c is RuleGuardCondition => Boolean(c))
    : [];

  const targetTimestamp =
    input.autoType === "timer"
      ? now.getTime() +
        ((Math.max(0, Math.floor(Number(input.delayHours) || 0)) * 60 +
          Math.max(0, Math.floor(Number(input.delayMinutes) || 0))) *
          60 +
          Math.max(0, Math.floor(Number(input.delaySeconds) || 0))) *
          1000
      : undefined;

  const automation: Automation = {
    id: input.editingId || `auto_${now.getTime()}`,
    title: input.title,
    time,
    days,
    ...(repeatCount !== undefined ? { repeatCount } : {}),
    ...(targetTimestamp !== undefined ? { targetTimestamp } : {}),
    ...(finalIntervalMinutes !== undefined ? { intervalMinutes: finalIntervalMinutes } : {}),
    conditionType,
    city: input.city,
    ...(finalTempThresh !== undefined ? { temperatureThreshold: finalTempThresh } : {}),
    temperatureCondition: input.temperatureCondition,
    actions: input.actions,
    enabled: true,
  };

  if (normalizedSegmentConditions.length > 0) {
    automation.segmentConditions = normalizedSegmentConditions;

    if (input.segmentConditionLogic === "or" && normalizedSegmentConditions.length > 1) {
      automation.segmentConditionLogic = "or";
    }
  }

  return { ok: true, automation };
}

export function useAutomationForm() {
  const automations = useIoTStore((state) => state.automations);
  const setAutomations = useIoTStore((state) => state.setAutomations);
  const showToast = useIoTStore((state) => state.showToast);

  const [editingId, setEditingId] = useState<string | null>(null);

  const [title, setTitle] = useState("");
  const [time, setTime] = useState("");
  const [days, setDays] = useState<number[]>([]);
  const [repeatCount, setRepeatCount] = useState<number | "">("");

  const [autoType, setAutoType] = useState<"schedule" | "timer" | "weather">("schedule");
  const [delayHours, setDelayHours] = useState<number | "">("");
  const [delayMinutes, setDelayMinutes] = useState<number | "">("");
  const [delaySeconds, setDelaySeconds] = useState<number | "">("");

  const [city, setCity] = useState("");
  const [temperatureThreshold, setTemperatureThreshold] = useState<number | "">("");
  const [temperatureCondition, setTemperatureCondition] = useState<"greater" | "less">("greater");

  const [intervalMinutes, setIntervalMinutes] = useState<number | "">("");
  const [hasWeatherCondition, setHasWeatherCondition] = useState<boolean>(false);
  const [segmentConditions, setSegmentConditions] = useState<RuleGuardCondition[]>([]);
  const [segmentConditionLogic, setSegmentConditionLogic] = useState<ConditionLogic>("and");
  const [isGettingLocation, setIsGettingLocation] = useState(false);

  const [actions, setActions] = useState<AutomationAction[]>([]);

  const handleGetLocation = () => {
    if (!navigator.geolocation) {
      showToast("مرورگرت از مکان‌یابی پشتیبانی نمی‌کند.", "error");

      return;
    }

    setIsGettingLocation(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const lat = position.coords.latitude.toFixed(4);
        const lon = position.coords.longitude.toFixed(4);
        setCity(`${lat},${lon}`);
        setIsGettingLocation(false);
        showToast("موقعیت مکانی ثبت شد.", "success");
      },
      (_error) => {
        setIsGettingLocation(false);
        showToast("خطا در دریافت مکان. دسترسی دستگاه را بررسی کن.", "error");
      },
    );
  };

  const resetForm = () => {
    setTitle("");
    setTime("");
    setDays([]);
    setRepeatCount("");
    setAutoType("schedule");
    setDelayHours("");
    setDelayMinutes("");
    setDelaySeconds("");
    setCity("");
    setTemperatureThreshold("");
    setTemperatureCondition("greater");
    setIntervalMinutes("");
    setHasWeatherCondition(false);
    setSegmentConditions([]);
    setSegmentConditionLogic("and");
    setActions([]);
    setEditingId(null);
  };

  const handleEdit = (auto: Automation) => {
    setEditingId(auto.id);
    setTitle(auto.title);
    setTime(auto.time || "");
    setDays(auto.days ? [...auto.days] : []);
    setRepeatCount(auto.repeatCount || "");
    setIntervalMinutes(auto.intervalMinutes || "");

    if (auto.city && auto.temperatureThreshold !== undefined) {
      setHasWeatherCondition(true);
      setCity(auto.city);
      setTemperatureThreshold(auto.temperatureThreshold);
      setTemperatureCondition(auto.temperatureCondition || "greater");
    } else {
      setHasWeatherCondition(false);
      setSegmentConditions([]);
      setSegmentConditionLogic("and");
      setCity("");
      setTemperatureThreshold("");
    }

    setSegmentConditions(
      Array.isArray(auto.segmentConditions)
        ? auto.segmentConditions
            .map((c) => normalizeRuleGuardCondition(c))
            .filter((c): c is RuleGuardCondition => Boolean(c))
        : [],
    );
    setSegmentConditionLogic(auto.segmentConditionLogic === "or" ? "or" : "and");
    const inferredType = inferAutomationEditType(auto);
    setAutoType(inferredType);

    const timerTimestamp = auto.targetTimestamp;

    if (inferredType === "timer" && isPendingTimerTimestamp(timerTimestamp)) {
      const remainingSec = Math.max(0, Math.round((timerTimestamp - Date.now()) / 1000));
      const h = Math.floor(remainingSec / 3600);
      const m = Math.floor((remainingSec % 3600) / 60);
      const s = remainingSec % 60;
      setDelayHours(h > 0 ? h : "");
      setDelayMinutes(m > 0 ? m : "");
      setDelaySeconds(s > 0 ? s : "");
    } else {
      setDelayHours("");
      setDelayMinutes("");
      setDelaySeconds("");
    }

    setActions(auto.actions ? [...auto.actions] : []);
    useIoTStore.getState().setActiveAutomationsTab("create");
  };

  const handleSave = () => {
    const currentSegments = useIoTStore.getState().segments;

    for (let i = 0; i < segmentConditions.length; i++) {
      const cond = segmentConditions[i];
      if (!cond) continue;
      const condErr = validateConditionEntry(
        cond,
        segmentConditions.length > 1 ? `شرط سگمنت ${i + 1}` : "شرط سگمنت",
        currentSegments,
      );

      if (condErr) {
        showToast(condErr, "error");

        return false;
      }
    }

    const validation = buildValidatedAutomationDraft({
      editingId,
      title,
      autoType,
      time,
      days,
      repeatCount,

      delayHours,
      delayMinutes,
      delaySeconds,
      city,
      temperatureThreshold,
      temperatureCondition,
      intervalMinutes,
      hasWeatherCondition,
      segmentConditions,
      segmentConditionLogic,
      actions,
    });

    if ("errorMessage" in validation) {
      showToast(validation.errorMessage, "error");

      return false;
    }

    const newAuto = validation.automation;

    if (editingId) {
      setAutomations(
        automations.map((a) => (a.id === editingId ? { ...newAuto, enabled: a.enabled } : a)),
      );
    } else {
      setAutomations([...automations, newAuto]);
    }

    resetForm();
    showToast("اتوماسیون با موفقیت ثبت شد.", "success");

    return true;
  };

  const handleDelete = (id: string) => {
    setAutomations(automations.filter((a) => a.id !== id));
    showToast("اتوماسیون حذف شد.", "success");
  };

  const handleToggle = (id: string, enabled: boolean) => {
    setAutomations(automations.map((a) => (a.id === id ? { ...a, enabled } : a)));
  };

  return {
    // states
    editingId,
    title,
    setTitle,
    time,
    setTime,
    days,
    setDays,
    repeatCount,
    setRepeatCount,
    autoType,
    setAutoType,
    delayHours,
    setDelayHours,
    delayMinutes,
    setDelayMinutes,
    delaySeconds,
    setDelaySeconds,
    city,
    setCity,
    temperatureThreshold,
    setTemperatureThreshold,
    temperatureCondition,
    setTemperatureCondition,
    intervalMinutes,
    setIntervalMinutes,
    hasWeatherCondition,
    setHasWeatherCondition,
    isGettingLocation,
    actions,
    setActions,
    segmentConditions,
    setSegmentConditions,
    segmentConditionLogic,
    setSegmentConditionLogic,

    // actions
    handleGetLocation,
    resetForm,
    handleEdit,
    handleSave,
    handleDelete,
    handleToggle,
  };
}
