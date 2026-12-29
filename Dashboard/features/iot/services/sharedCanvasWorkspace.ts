import type { SharedCanvasWorkspace } from "@/features/auth/public/AuthTypes";
import { clampCanvasNodeSize } from "@/features/iot/components/canvas/canvasGeometry";
import {
  isJsonBoolean,
  isJsonFiniteNumber,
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
    const [id, candidate] = entries[index];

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
      !isJsonFiniteNumber(x) ||
      Math.abs(x) > MAX_CANVAS_COORDINATE ||
      !isJsonFiniteNumber(y) ||
      Math.abs(y) > MAX_CANVAS_COORDINATE ||
      !isJsonFiniteNumber(width) ||
      width <= 0 ||
      !isJsonFiniteNumber(height) ||
      height <= 0 ||
      !isJsonFiniteNumber(zIndex)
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
  if (!isJsonRecord(value) || !isJsonRecord(value["settings"])) return null;

  const settings: JsonRecord = value["settings"];
  const subMode = settings["subMode"];

  if (subMode !== "groups" && subMode !== "segments") return null;

  const nodes: JsonRecord = isJsonRecord(value["nodes"]) ? value["nodes"] : {};

  return {
    settings: {
      subMode,
      snapToGrid: isJsonBoolean(settings["snapToGrid"]) ? settings["snapToGrid"] : true,
      cascadeGroupDrag: isJsonBoolean(settings["cascadeGroupDrag"]) ? settings["cascadeGroupDrag"] : true,
      compactView: isJsonBoolean(settings["compactView"]) ? settings["compactView"] : false,
    },
    nodes: {
      groups: parseCanvasNodes(nodes["groups"], subMode),
      segments: parseCanvasNodes(nodes["segments"], subMode),
    },
  };
}
