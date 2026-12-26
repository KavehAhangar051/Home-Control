#!/usr/bin/env node
/**
 * Deterministic Single Source of Truth binary protocol code generator.
 * Reads `protocol/binary-protocol.schema.json` and generates synchronized contracts for:
 *   1. Dashboard TypeScript (`Dashboard/features/iot/services/mqtt/protocol.generated.ts`)
 *   2. Hardware C++14 Firmware (`Hardware/include/AchaemenidBinaryProtocol.generated.h`)
 *   3. Database Worker TypeScript (`Database/src/utils/binaryProtocol.generated.ts`)
 *
 * Usage:
 *   node scripts/generate-binary-protocol.mjs          # write generated files
 *   node scripts/generate-binary-protocol.mjs --check  # fail if any target is out of sync
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, "..");
const SCHEMA_PATH = path.join(ROOT_DIR, "protocol", "binary-protocol.schema.json");

function formatHexByte(value) {
  return `0x${value.toString(16).padStart(2, "0")}`;
}

function formatCppHexByte(value) {
  return `0x${value.toString(16).toUpperCase().padStart(2, "0")}`;
}

function validateSchema(schema) {
  if (!schema || typeof schema !== "object") {
    throw new Error("Invalid binary-protocol schema object.");
  }

  const seenCodes = new Set();
  for (const [name, entry] of Object.entries(schema.opcodes ?? {})) {
    if (!Number.isInteger(entry.code) || entry.code < 0 || entry.code > 255) {
      throw new Error(`Invalid opcode value for ${name}: ${String(entry?.code)}`);
    }
    if (seenCodes.has(entry.code)) {
      throw new Error(`Duplicate opcode byte ${entry.code} at ${name}`);
    }
    seenCodes.add(entry.code);
  }

  for (const [name, val] of Object.entries(schema.sizes ?? {})) {
    if (!Number.isInteger(val) || val <= 0 || val > 65535) {
      throw new Error(`Invalid frame/record size ${name}: ${String(val)}`);
    }
  }

  for (const [name, val] of Object.entries(schema.bounds ?? {})) {
    if (!Number.isInteger(val)) {
      throw new Error(`Invalid bound ${name}: ${String(val)}`);
    }
  }
}

function renderDashboardTs(schema) {
  const opcodeLines = Object.entries(schema.opcodes).map(
    ([key, entry]) => `  /** ${entry.summary} */\n  ${key}: ${formatHexByte(entry.code)},`,
  );

  const sizeEntries = Object.entries(schema.sizes).map(
    ([key, val]) => `  ${key}: ${val},`,
  );

  const flagEntries = Object.entries(schema.flags).map(
    ([key, val]) => `  ${key}: ${formatHexByte(val)},`,
  );

  const sentinelEntries = Object.entries(schema.sentinels).map(
    ([key, val]) => `  ${key}: ${val},`,
  );

  const boundEntries = Object.entries(schema.bounds).map(
    ([key, val]) => `  ${key}: ${val},`,
  );

  const auxChipEntries = Object.entries(schema.enums.auxChipCodes).map(
    ([key, val]) => `  ${key}: ${val},`,
  );

  const condOpEntries = Object.entries(schema.enums.ruleConditionOps).map(
    ([key, val]) => `  ${key}: ${val},`,
  );

  const actionTypeEntries = Object.entries(schema.enums.ruleActionTypes).map(
    ([key, val]) => `  ${key}: ${val},`,
  );

  const analogModeEntries = Object.entries(schema.enums.ruleAnalogModes).map(
    ([key, val]) => `  ${key}: ${val},`,
  );

  const stepUnitEntries = Object.entries(schema.enums.ruleAnalogStepUnits).map(
    ([key, val]) => `  ${key}: ${val},`,
  );

  const fxTypeEntries = Object.entries(schema.enums.lightingEffectTypes).map(
    ([key, val]) => `  ${key}: ${val},`,
  );

  const fxEndEntries = Object.entries(schema.enums.lightingEffectEndBehaviors).map(
    ([key, val]) => `  ${key}: ${val},`,
  );

  return [
    "/**",
    " * AUTO-GENERATED FILE — DO NOT EDIT MANUALLY.",
    " * Source: protocol/binary-protocol.schema.json",
    " * Generator: node scripts/generate-binary-protocol.mjs",
    " */",
    "",
    "export const GENERATED_MQTT_OPCODES = {",
    ...opcodeLines,
    "} as const;",
    "",
    "export const GENERATED_PROTOCOL_FLAGS = {",
    ...flagEntries,
    "} as const;",
    "",
    "export const GENERATED_PROTOCOL_SIZES = {",
    ...sizeEntries,
    "} as const;",
    "",
    "export const GENERATED_PROTOCOL_SENTINELS = {",
    ...sentinelEntries,
    "} as const;",
    "",
    "export const GENERATED_PROTOCOL_BOUNDS = {",
    ...boundEntries,
    "} as const;",
    "",
    "export const GENERATED_AUX_CHIP_CODES = {",
    ...auxChipEntries,
    "} as const;",
    "",
    "export const GENERATED_RULE_CONDITION_OPS = {",
    ...condOpEntries,
    "} as const;",
    "",
    "export const GENERATED_RULE_ACTION_TYPES = {",
    ...actionTypeEntries,
    "} as const;",
    "",
    "export const GENERATED_RULE_ANALOG_MODES = {",
    ...analogModeEntries,
    "} as const;",
    "",
    "export const GENERATED_RULE_ANALOG_STEP_UNITS = {",
    ...stepUnitEntries,
    "} as const;",
    "",
    "export const GENERATED_LIGHTING_EFFECT_TYPES = {",
    ...fxTypeEntries,
    "} as const;",
    "",
    "export const GENERATED_LIGHTING_EFFECT_END_BEHAVIORS = {",
    ...fxEndEntries,
    "} as const;",
    "",
  ].join("\n");
}

function chooseCppType(name, val) {
  if (val < 0 || name.includes("GPIO") || name.includes("PIN_MIN") || name.includes("PIN_MAX") || name.includes("PIN_SLOTS") || name === "MAX_SEGMENTS" || name === "MAX_AUX_NODES" || name === "MAX_HW_MODULES" || name === "RULE_TRIGGER_DOUBLE_CLICK") {
    if (name === "RULE_TARGET_VALUE_BOOLEAN") return "int16_t";
    if (name === "DEFAULT_TIMER_DISABLED") return "int32_t";
    return "int";
  }
  if (val <= 255) return "uint8_t";
  if (val <= 65535) return "uint16_t";
  return "int32_t";
}

function renderCppHeader(schema) {
  const opcodeLines = Object.entries(schema.opcodes).map(
    ([, entry]) => `constexpr uint8_t ${entry.cppName} = ${formatCppHexByte(entry.code)};`,
  );

  const flagLines = Object.entries(schema.flags).map(
    ([key, val]) => `constexpr uint8_t ${key} = ${formatCppHexByte(val)};`,
  );

  const sizeLines = Object.entries(schema.sizes).map(
    ([key, val]) => `constexpr size_t ${key} = ${val};`,
  );

  const sentinelLines = Object.entries(schema.sentinels).map(([key, val]) => {
    const cppType = chooseCppType(key, val);
    return `constexpr ${cppType} ${key} = ${val};`;
  });

  const boundLines = Object.entries(schema.bounds).map(([key, val]) => {
    const cppType = chooseCppType(key, val);
    return `constexpr ${cppType} ${key} = ${val};`;
  });

  return [
    "// AUTO-GENERATED FILE — DO NOT EDIT MANUALLY.",
    "// Source: protocol/binary-protocol.schema.json",
    "// Generator: node scripts/generate-binary-protocol.mjs",
    "",
    "#ifndef ACHAEMENID_BINARY_PROTOCOL_GENERATED_H",
    "#define ACHAEMENID_BINARY_PROTOCOL_GENERATED_H",
    "",
    "#include <cstddef>",
    "#include <cstdint>",
    "",
    "namespace uniuno {",
    "namespace binary_protocol {",
    "",
    `constexpr uint16_t SCHEMA_VERSION = ${schema.schemaVersion};`,
    "",
    "// Binary Frame Opcodes",
    ...opcodeLines,
    "",
    "// State & Bitmask Flags",
    ...flagLines,
    "",
    "// Frame, Record, Header & Trailer Sizes (bytes)",
    ...sizeLines,
    "",
    "// Sentinels",
    ...sentinelLines,
    "",
    "// Hardware & Protocol Bounds",
    ...boundLines,
    "",
    "} // namespace binary_protocol",
    "} // namespace uniuno",
    "",
    "#endif // ACHAEMENID_BINARY_PROTOCOL_GENERATED_H",
    "",
  ].join("\n");
}

function renderDatabaseTs(schema) {
  const indent = "\t";
  const opcodeLines = Object.entries(schema.opcodes).map(
    ([key, entry]) => `${indent}${key}: ${formatHexByte(entry.code)},`,
  );
  const flagLines = Object.entries(schema.flags).map(
    ([key, val]) => `${indent}${key}: ${formatHexByte(val)},`,
  );
  const boundLines = Object.entries(schema.bounds).map(
    ([key, val]) => `${indent}${key}: ${val},`,
  );
  const auxChipLines = Object.entries(schema.enums.auxChipCodes).map(
    ([key, val]) => `${indent}${key}: ${val},`,
  );
  const condOpLines = Object.entries(schema.enums.ruleConditionOps).map(
    ([key, val]) => `${indent}${key}: ${val},`,
  );

  return [
    "/**",
    " * AUTO-GENERATED FILE — DO NOT EDIT MANUALLY.",
    " * Source: protocol/binary-protocol.schema.json",
    " * Generator: node scripts/generate-binary-protocol.mjs",
    " */",
    "",
    "export const BINARY_PROTOCOL_OPCODES = {",
    ...opcodeLines,
    "} as const;",
    "",
    "export const BINARY_PROTOCOL_FLAGS = {",
    ...flagLines,
    "} as const;",
    "",
    "export const BINARY_PROTOCOL_BOUNDS = {",
    ...boundLines,
    "} as const;",
    "",
    "export const GENERATED_AUX_CHIP_CODES = {",
    ...auxChipLines,
    "} as const;",
    "",
    "export const GENERATED_RULE_CONDITION_OPS = {",
    ...condOpLines,
    "} as const;",
    "",
  ].join("\n");
}

function main() {
  const checkOnly = process.argv.includes("--check");
  const rawSchema = fs.readFileSync(SCHEMA_PATH, "utf8");
  const schema = JSON.parse(rawSchema);
  validateSchema(schema);

  const targets = [
    {
      relPath: "Dashboard/features/iot/services/mqtt/protocol.generated.ts",
      content: renderDashboardTs(schema),
    },
    {
      relPath: "Hardware/HUB/include/AchaemenidBinaryProtocol.generated.h",
      content: renderCppHeader(schema),
    },
    {
      relPath: "Database/src/utils/binaryProtocol.generated.ts",
      content: renderDatabaseTs(schema),
    },
  ];

  const drifted = [];
  for (const target of targets) {
    const absPath = path.join(ROOT_DIR, target.relPath);
    const existing = fs.existsSync(absPath) ? fs.readFileSync(absPath, "utf8") : null;

    if (existing !== target.content) {
      if (checkOnly) {
        drifted.push(target.relPath);
      } else {
        fs.mkdirSync(path.dirname(absPath), { recursive: true });
        fs.writeFileSync(absPath, target.content, "utf8");
        console.log(`[protocol:codegen] wrote ${target.relPath}`);
      }
    } else {
      console.log(`[protocol:codegen] up-to-date ${target.relPath}`);
    }
  }

  if (checkOnly && drifted.length > 0) {
    console.error("[protocol:codegen] Protocol drift detected in:");
    for (const rel of drifted) {
      console.error(`  - ${rel}`);
    }
    console.error("Run: node scripts/generate-binary-protocol.mjs");
    process.exit(1);
  }
}

main();
