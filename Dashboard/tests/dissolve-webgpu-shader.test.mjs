import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { parseWgsl, validate } from "naga-wasm";

const source = readFileSync(
  new URL("../components/dissolve/webgpu-stage.ts", import.meta.url),
  "utf8",
);

function readShader(name) {
  const code = source.match(
    new RegExp(`const ${name} = /\\* wgsl \\*/ \\x60([\\s\\S]*?)\\x60;`),
  )?.[1];
  assert.ok(code, `${name} must be present in the WebGPU stage`);
  return code;
}

test("Dissolve WebGPU compute and render shaders pass WGSL validation", () => {
  for (const name of ["COMPUTE_WGSL", "RENDER_WGSL"]) {
    let module;
    let validation;

    try {
      module = parseWgsl(readShader(name));
      validation = validate(module);
      assert.ok(validation, `${name} must pass Naga semantic validation`);
    } finally {
      validation?.free?.();
      module?.free?.();
    }
  }
});

test("WebGPU fragment texture reads use explicit LOD inside divergent branches", () => {
  const renderShader = readShader("RENDER_WGSL");

  assert.match(
    renderShader,
    /textureSampleLevel\(sourceTexture,\s*imageSampler,\s*input\.uv,\s*0\.0\)/,
  );
  assert.match(
    renderShader,
    /textureSampleLevel\(tintedTexture,\s*imageSampler,\s*input\.uv,\s*0\.0\)/,
  );
  assert.doesNotMatch(renderShader, /textureSample\(/);
});
