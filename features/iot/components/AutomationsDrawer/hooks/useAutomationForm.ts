"use client";
import { useState } from "react";
import type { Automation, AutomationAction } from "../../../hooks/store/types";
import { useIoTStore } from "../../../hooks/useIoTStore";

export function useAutomationForm() {
  const addAutomation = useIoTStore((s) => s.addAutomation);
  const updateAutomation = useIoTStore((s) => s.updateAutomation);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [time, setTime] = useState("19:00");
  const [days, setDays] = useState<number[]>([0, 1, 2, 3, 4, 5, 6]);
  const [repeatCount, setRepeatCount] = useState(1);
  const [autoType, setAutoType] = useState<string>("schedule");
  const [delayHours, setDelayHours] = useState(0);
  const [delayMinutes, setDelayMinutes] = useState(15);
  const [delaySeconds, setDelaySeconds] = useState(0);
  const [city, setCity] = useState("Tehran");
  const [temperatureThreshold, setTemperatureThreshold] = useState(25);
  const [temperatureCondition, setTemperatureCondition] = useState<"above" | "below">("above");
  const [intervalMinutes, setIntervalMinutes] = useState(30);
  const [hasWeatherCondition, setHasWeatherCondition] = useState(false);
  const [actions, setActions] = useState<AutomationAction[]>([]);

  const resetForm = () => {
    setEditingId(null);
    setTitle("");
    setTime("19:00");
    setDays([0, 1, 2, 3, 4, 5, 6]);
    setRepeatCount(1);
    setAutoType("schedule");
    setDelayHours(0);
    setDelayMinutes(15);
    setDelaySeconds(0);
    setCity("Tehran");
    setTemperatureThreshold(25);
    setTemperatureCondition("above");
    setIntervalMinutes(30);
    setHasWeatherCondition(false);
    setActions([]);
  };

  const handleEdit = (automation: Automation) => {
    setEditingId(automation.id);
    setTitle(automation.title);
    setTime(automation.time ?? "19:00");
    setDays(automation.days ?? [0, 1, 2, 3, 4, 5, 6]);
    setRepeatCount(automation.repeatCount ?? 1);
    setAutoType(automation.type);
    setDelayHours(automation.delayHours ?? 0);
    setDelayMinutes(automation.delayMinutes ?? 0);
    setDelaySeconds(automation.delaySeconds ?? 0);
    setCity(automation.city ?? "Tehran");
    setTemperatureThreshold(automation.temperatureThreshold ?? 25);
    setTemperatureCondition((automation.temperatureCondition as "above" | "below") ?? "above");
    setIntervalMinutes(automation.intervalMinutes ?? 30);
    setHasWeatherCondition(Boolean(automation.hasWeatherCondition));
    setActions(automation.actions ?? []);
  };

  const handleGetLocation = () => {
    setCity("Tehran");
  };

  const handleSubmit = (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!title.trim()) return;
    const payload: Automation = {
      id: editingId ?? `auto-${Date.now()}`,
      title: title.trim(),
      enabled: true,
      type: autoType,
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
      actions,
      updatedAt: Date.now(),
    };
    if (editingId) updateAutomation(editingId, payload);
    else addAutomation({ ...payload, createdAt: Date.now() });
    resetForm();
  };

  return {
    editingId,
    title,
    time,
    days,
    repeatCount,
    autoType,
    delayHours,
    delayMinutes,
    delaySeconds,
    city,
    temperatureThreshold,
    temperatureCondition,
    intervalMinutes,
    hasWeatherCondition,
    actions,
    setTitle,
    setTime,
    setDays,
    setRepeatCount,
    setAutoType,
    setDelayHours,
    setDelayMinutes,
    setDelaySeconds,
    setCity,
    setTemperatureThreshold,
    setTemperatureCondition,
    setIntervalMinutes,
    setHasWeatherCondition,
    setActions,
    handleGetLocation,
    resetForm,
    handleEdit,
    handleSubmit,
  };
}
