/**
 * @file features/iot/services/mqtt/messageParser/messageParserBusSync.ts
 * @description Normalizes JSON `bus_sync` snapshots (buses, codes and rules).
 */

import { isJsonNumber, isJsonString } from "@/lib/json";
import { isParsedJsonObject } from "./messageParserPrimitives";
import type { MqttStateSyncPayload, ParsedBusSyncSnapshot } from "./messageParserTypes";

/** Normalizes a JSON `bus_sync` payload into a validated snapshot. */
export function parseBusSyncSnapshot(data: MqttStateSyncPayload): ParsedBusSyncSnapshot {
  const rawBuses = Array.isArray(data.buses) ? data.buses : [];
  const rawCodes = Array.isArray(data.codes) ? data.codes : [];
  const rawRules = Array.isArray(data.rules) ? data.rules : [];

  const buses: ParsedBusSyncSnapshot["buses"] = [];

  for (const item of rawBuses) {
    if (!isParsedJsonObject(item)) continue;

    if (
      !isJsonNumber(item["id"]) ||
      !isJsonNumber(item["k"]) ||
      !isJsonNumber(item["f"]) ||
      !isJsonNumber(item["v"])
    ) {
      continue;
    }

    const pins = Array.isArray(item["p"])
      ? item["p"].slice(0, 4).map((val) => (isJsonNumber(val) ? val : -1))
      : [-1, -1, -1, -1];

    buses.push({ id: item["id"], k: item["k"], f: item["f"], p: pins, v: item["v"] });
  }

  const codes: ParsedBusSyncSnapshot["codes"] = [];

  for (const item of rawCodes) {
    if (!isParsedJsonObject(item)) continue;

    if (
      !isJsonNumber(item["id"]) ||
      !isJsonNumber(item["b"]) ||
      !isJsonNumber(item["d"]) ||
      !isJsonNumber(item["e"])
    ) {
      continue;
    }

    codes.push({
      id: item["id"],
      b: item["b"],
      d: item["d"],
      e: item["e"],
      f: isJsonNumber(item["f"]) ? item["f"] : 1,
      a: isJsonNumber(item["a"]) ? item["a"] : 0,
      r: isJsonNumber(item["r"]) ? item["r"] : 0,
      l: isJsonNumber(item["l"]) ? item["l"] : 0,
      m: isJsonNumber(item["m"]) ? item["m"] : 0,
      h: isJsonString(item["h"]) ? item["h"] : "",
    });
  }

  const rules: ParsedBusSyncSnapshot["rules"] = [];

  for (const item of rawRules) {
    if (!isParsedJsonObject(item)) continue;

    if (!isJsonNumber(item["id"]) || !isJsonNumber(item["b"]) || !isJsonNumber(item["c"])) continue;

    const cd: Array<[number, number, number, number]> = [];

    if (Array.isArray(item["cd"])) {
      for (const rawCond of item["cd"]) {
        if (
          Array.isArray(rawCond) &&
          rawCond.length >= 4 &&
          isJsonNumber(rawCond[0]) &&
          isJsonNumber(rawCond[1]) &&
          isJsonNumber(rawCond[2]) &&
          isJsonNumber(rawCond[3])
        ) {
          cd.push([rawCond[0], rawCond[1], rawCond[2], rawCond[3]]);
        }
      }
    }

    const ruleEntry: ParsedBusSyncSnapshot["rules"][number] = {
      id: item["id"],
      b: item["b"],
      c: item["c"],
      f: isJsonNumber(item["f"]) ? item["f"] : 1,
      k: isJsonNumber(item["k"]) ? item["k"] : 0,
      t: isJsonNumber(item["t"]) ? item["t"] : 0,
      v: isJsonNumber(item["v"]) ? item["v"] : 0,
      d: isJsonNumber(item["d"]) ? item["d"] : 0,
      cl: isJsonNumber(item["cl"]) ? item["cl"] : 0,
      cc: isJsonNumber(item["cc"]) ? item["cc"] : cd.length,
    };

    if (cd.length > 0) {
      ruleEntry.cd = cd;
    }

    rules.push(ruleEntry);
  }

  return { buses, codes, rules };
}
