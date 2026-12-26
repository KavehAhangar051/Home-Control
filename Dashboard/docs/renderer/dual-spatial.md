# Spatial status renderer

The spatial workspace keeps its interactive Three.js scene and CSS3D cards. A small,
read-only top-down status overview uses permitted visible nodes and their dashboard
state; it is not a temperature measurement or confirmation of device actuation.
The Rust canvas engine and AssemblyScript sensor exports remain independent.

The shared eight-float instance buffer feeds a WebGPU ambient pass and one instanced
node draw, or Canvas 2D on unsupported devices and device loss. The overview has its
own fixed top-down framing, not the Three.js perspective camera. Dashboard motion and
theme preferences are applied to both backends. A hidden document pauses rendering.

`bun run fire:wasm` optionally checks the Fire contract and generates the embedded
Wasm module in `lib/fire-wasm/`, copying the browser wrapper to `public/wasm/` for
Next static export and Capacitor. These generated files are local, ignored artifacts;
run the command before building when Fire is desired. Without Fire and Z3 the script
exits successfully and the checked TypeScript mirror is used. Add `--strict` to make
missing tools an error. The Fire compiler is experimental; the module has not been
independently verified on machines without that toolchain.

WebGPU auto-layout bind groups are pipeline-specific; each pipeline creates its own
bind group. A fresh canvas is used on fallback because a canvas cannot change context
kind after WebGPU is acquired. See [Chrome's large-scene guidance](https://github.com/GoogleChrome/modern-web-guidance/blob/main/skills/modern-web-guidance/guides/performance/large-scene-rendering.md)
and [Fire's renderer notes](https://firelang.si/#renderer).
