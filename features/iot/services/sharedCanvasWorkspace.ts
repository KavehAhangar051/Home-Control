import type { SharedCanvasWorkspace } from "@/features/auth/public/AuthTypes";
import { clampCanvasNodeSize } from "@/features/iot/components/canvas/canvasGeometry";
import {
  isJsonBoolean,
  isJsonRecord,
  type DecodedJson,
  type JsonRecord,
} from "./jsonBoundary";

const MAX_CANVAS_NODES = 500;
const MAX_CANVAS_COORDINATE = 1_000_000;
const MAX_CANVAS_Z_INDEX = 100_000;
const SAFE_RECORD_KEYS = new Set(["__proto__", "prototype", "constructor"]);

function parseCanvasNodes(
  value: DecodedJson | undefined,
  subMode: SharedCanvasWorkspace["settings"]["subMode"],
): NonNullable<SharedCanvasWorkspace["nodes"]["groups"]> {
  if (value === undefined || !isJsonRecord(value)) return {};

  const entries = Object.entries(value);
  const output: NonNullable<SharedCanvasWorkspace["nodes"]["groups"]> = {};

  for (let index = 0; index < entries.length && index < MAX_CANVAS_NODES; index++) {
    const [id, candidate] = entries[index]!;

    if (
      id.length > 128 ||
      SAFE_RECORD_KEYS.has(id) ||
      (!id.startsWith("group:") && !id.startsWith("segment:")) ||
      !isJsonRecord(candidate)
    ) {
      continue;
    }

    const { x, y, width, height, zIndex } = candidate;

    if (
      typeof x !== "number" ||
      !Number.isFinite(x) ||
      Math.abs(x) > MAX_CANVAS_COORDINATE ||
      typeof y !== "number" ||
      !Number.isFinite(y) ||
      Math.abs(y) > MAX_CANVAS_COORDINATE ||
      typeof width !== "number" ||
      !Number.isFinite(width) ||
      width <= 0 ||
      typeof height !== "number" ||
      !Number.isFinite(height) ||
      height <= 0 ||
      typeof zIndex !== "number" ||
      !Number.isFinite(zIndex)
    ) {
      continue;
    }

    const kind = id.startsWith("group:") ? "group" : "segment";
    const size = clampCanvasNodeSize(kind, subMode, width, height);

    output[id] = {
      x: Math.round(x),
      y: Math.round(y),
      width: size.width,
      height: size.height,
      zIndex: Math.min(MAX_CANVAS_Z_INDEX, Math.max(1, Math.round(zIndex))),
    };
  }

  return output;
}

/** Validates the portable, presentation-only portion of a shared free-canvas layout. */
export function normalizeSharedCanvasWorkspace(value: DecodedJson): SharedCanvasWorkspace | null {
  const settingsVal = isJsonRecord(value) ? value["settings"] : undefined;
  if (!isJsonRecord(value) || !isJsonRecord(settingsVal ?? null)) return null;

  const settings = settingsVal as JsonRecord;
  const subMode = settings["subMode"];

  if (subMode !== "groups" && subMode !== "segments") return null;

  const nodesVal = value["nodes"];
  const nodes: JsonRecord = isJsonRecord(nodesVal ?? null) ? (nodesVal as JsonRecord) : {};

  return {
    settings: {
      subMode,
      snapToGrid: isJsonBoolean(settings["snapToGrid"] ?? null) ? Boolean(settings["snapToGrid"]) : true,
      cascadeGroupDrag: isJsonBoolean(settings["cascadeGroupDrag"] ?? null) ? Boolean(settings["cascadeGroupDrag"]) : true,
      compactView: isJsonBoolean(settings["compactView"] ?? null) ? Boolean(settings["compactView"]) : false,
    },
    nodes: {
      groups: parseCanvasNodes(nodes["groups"] ?? null, subMode),
      segments: parseCanvasNodes(nodes["segments"] ?? null, subMode),
    },
  };
}
