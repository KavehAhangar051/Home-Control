"use client";
import { createElement, useEffect, useState } from "react";
import type { ReactNode } from "react";
import { DASHBOARD_EVENTS } from "@/lib/contracts/dashboardEvents";
import { readKvSync, writeKvSync } from "@/lib/localDb/indexedKv";
import { STORAGE_KEYS } from "@/lib/contracts/storageContracts";
import { useIoTStore } from "./hooks/useIoTStore";

export * from "./hooks/store/types";
export { useIoTStore };
export { usePreferencesStore } from "./hooks/usePreferencesStore";
export * from "./utils/analogInput";
export * from "./utils/automationSchedule";
export * from "./utils/iconCatalog";
export * from "./utils/icons";
export * from "./utils/macroEngine";
export { ExecutionBoundaryNotice } from "./components/ExecutionBoundaryNotice";

export const DASHBOARD_PRESENTATION_RESTORED_EVENT = DASHBOARD_EVENTS.PRESENTATION_RESTORED;
export const REFRESH_CLOUDFLARE_CONFIG_EVENT = DASHBOARD_EVENTS.REFRESH_CONFIG;
export const WORKFLOWS_UPDATED_EVENT = DASHBOARD_EVENTS.WORKFLOWS_UPDATED;

export function readSavedDisplayMode(): string {
  return readKvSync(STORAGE_KEYS.DISPLAY_MODE) || "grid";
}
export function readSharedPersonalizationSnapshot(): Record<string, unknown> {
  return {};
}
export function buildEspConfig(input?: Record<string, unknown>): Record<string, unknown> {
  return { version: 1, ...input };
}
export function isDecodedJson(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null;
}

// Cloudflare sync stubs (optional remote sync not configured in sandbox)
let cfUrl = "";
const cfListeners = new Set<(url: string) => void>();
export function getCloudflareWorkerUrl(): string {
  return cfUrl;
}
export function setCloudflareWorkerUrl(url: string): void {
  cfUrl = url;
  writeKvSync(STORAGE_KEYS.CLOUDFLARE_URL, url);
  for (const l of cfListeners) l(url);
}
export function subscribeCloudflareWorkerUrl(cb: (url: string) => void): () => void {
  cfListeners.add(cb);
  return () => cfListeners.delete(cb);
}
export function syncCloudflareWorkerUrlFromStorage(): string {
  cfUrl = readKvSync(STORAGE_KEYS.CLOUDFLARE_URL) || "";
  return cfUrl;
}
export function isCloudflareEnabled(): boolean {
  return Boolean(cfUrl);
}
export function isValidCloudflareWorkerUrl(url: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === "https:" || u.protocol === "http:";
  } catch {
    return false;
  }
}
export function isMixedContentWorkerUrl(url: string): boolean {
  if (typeof window === "undefined") return false;
  return window.location.protocol === "https:" && url.startsWith("http://");
}
export async function persistStoreConfigToCloudflare(): Promise<boolean> {
  return false;
}
export async function publishDeleteAuxNodeCommand(_id: string): Promise<boolean> {
  return false;
}
export async function publishDeleteSegmentCommand(_id: string): Promise<boolean> {
  return false;
}

// Voice helper stubs
export function normalizeStrictVoicePhrase(phrase: string): string {
  return phrase.trim().toLowerCase().replace(/\s+/g, " ");
}
export function normalizeSemanticVoicePhrase(phrase: string): string {
  return normalizeStrictVoicePhrase(phrase);
}
export function buildConsonantSkeleton(word: string): string {
  return word.toLowerCase();
}
export function buildVoskGrammarHints(_words?: string[]): string[] {
  return [];
}
export function areVoiceWordsEquivalent(a: string, b: string): boolean {
  return normalizeStrictVoicePhrase(a) === normalizeStrictVoicePhrase(b);
}
export function extractConversationalStateClauses(phrase: string): string[] {
  return phrase.trim() ? [phrase.trim()] : [];
}
export function extractOrderedSemanticTokens(phrase: string): string[] {
  return normalizeSemanticVoicePhrase(phrase).split(" ").filter(Boolean);
}
export function extractVoiceStateIntent(phrase: string): "on" | "off" | "toggle" | null {
  if (/روشن|بزن/.test(phrase)) return "on";
  if (/خاموش|ببند/.test(phrase)) return "off";
  return null;
}
export function foldPersianPhoneticFallback(text: string): string {
  return text;
}
export function isVoicePhraseNegated(phrase: string): boolean {
  return /نکن|نرو|نه/.test(phrase);
}
export function isVoiceStatusQuestion(phrase: string): boolean {
  return /آیا|چنده|باز است|روشن است/.test(phrase);
}
export function shouldIgnoreConversationalSpeech(_phrase: string): boolean {
  return false;
}
export function splitGluedPersianTokens(text: string): string[] {
  return text.split(/\s+/).filter(Boolean);
}

// Hooks
export function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(false);
  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia(query);
    setMatches(mq.matches);
    const handler = (e: MediaQueryListEvent) => setMatches(e.matches);
    mq.addEventListener("change", handler);
    return () => mq.removeEventListener("change", handler);
  }, [query]);
  return matches;
}

export function usePageVisibility(): boolean {
  const [visible, setVisible] = useState(true);
  useEffect(() => {
    if (typeof document === "undefined") return;
    setVisible(!document.hidden);
    const handler = () => setVisible(!document.hidden);
    document.addEventListener("visibilitychange", handler);
    return () => document.removeEventListener("visibilitychange", handler);
  }, []);
  return visible;
}

export function useBridgeAuthUser() {
  return null;
}
export function useDashboardState() {
  const isDark = useIoTStore((s) => s.isDark);
  const toggleSegment = useIoTStore((s) => s.toggleSegment);
  const setSegmentState = useIoTStore((s) => s.setSegmentState);
  const setSegmentValue = useIoTStore((s) => s.setSegmentValue);
  const addSegment = useIoTStore((s) => s.addSegment);
  const deleteSegment = useIoTStore((s) => s.deleteSegment);
  const executeMacro = useIoTStore((s) => s.executeMacro);
  const setGroupsCols = useIoTStore((s) => s.setGroupsCols);
  const noop = () => {};
  const asyncNoop = async () => true;
  return {
    ready: true,
    mounted: true,
    isDark,
    isLoadingIoT: false,
    isFullyReady: true,
    isCheckingCloudConfig: false,
    targetPlaceholderId: null as string | null,
    workerUrl: "",
    setWorkerUrl: noop,
    refetchIot: asyncNoop,
    setIsFullyReady: noop,
    clearTargetPlaceholder: noop,
    handleApplyEspConfig: asyncNoop,
    handleAddSegment: (seg: unknown) => {
      if (seg && typeof seg === "object") addSegment(seg as never);
    },
    handleCreateAuxNode: asyncNoop,
    handleUpdateAuxNode: asyncNoop,
    handleAddPlaceholder: noop,
    handleSetupPlaceholder: noop,
    handleRemoveSegment: (id: string) => deleteSegment(id),
    handleRemoveGroup: noop,
    handleGroupColsChange: (cols: number) => setGroupsCols(cols),
    handleTogglePin: (pin: string | number) => {
      const seg = useIoTStore.getState().segments.find((s) => String(s.pin) === String(pin));
      if (seg) toggleSegment(seg.id);
    },
    handleSetPinState: (pin: string | number, state: boolean) => {
      const seg = useIoTStore.getState().segments.find((s) => String(s.pin) === String(pin));
      if (seg) setSegmentState(seg.id, state);
      return true;
    },
    handleBatchPinState: (actions: { targetPin: string | number; actionOn: boolean }[]) => {
      for (const a of actions ?? []) {
        const seg = useIoTStore.getState().segments.find((s) => String(s.pin) === String(a.targetPin));
        if (seg) setSegmentState(seg.id, a.actionOn);
      }
      return true;
    },
    handleSetPinAnalogValue: (pin: string | number, value: number) => {
      const seg = useIoTStore.getState().segments.find((s) => String(s.pin) === String(pin));
      if (seg) setSegmentValue(seg.id, value);
    },
    handleReadAnalogInput: async () => 0,
    handleUpdateAnalogInputConfig: noop,
    handleUpdateOutputCategory: noop,
    handleUpdateOutputPolarity: noop,
    handleUpdateSegmentAutoOff: noop,
    handleUpdateSegmentMode: noop,
    handleUpdateSegmentRule: noop,
    handleUpsertCompositeDevice: noop,
    handleRemoveCompositeDevice: noop,
    handleExecuteMacro: async (macro: { id?: string } | string) => {
      const id = typeof macro === "string" ? macro : macro?.id;
      if (id) executeMacro(id);
      return { delivered: true };
    },
    handleBypassSync: noop,
    handleRetrySync: asyncNoop,
    triggerCloudflarePush: asyncNoop,
  };
}

export function DashboardStyles(_props: Record<string, unknown>) {
  return null;
}

export function useSheetViewportGestures(_opts?: unknown) {
  return {};
}
export function useVoiceCommand() {
  return {
    listening: false,
    supported: false,
    transcript: "",
    start: () => {},
    stop: () => {},
    toggle: () => {},
  };
}

// Lightweight placeholder UI components re-exported from @/features/iot
export function WorkspaceSkeleton(_props: Record<string, unknown>) {
  return createElement("div", { className: "min-h-64 animate-pulse rounded-2xl bg-secondary/40" });
}
export function NodePerimeterSpark(_props: Record<string, unknown>) {
  return null;
}
export function ActionConditionsEditor(_props: {
  conditions?: unknown[];
  onChange?: (next: unknown[]) => void;
  children?: ReactNode;
  [key: string]: unknown;
}) {
  return null;
}
