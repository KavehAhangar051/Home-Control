/**
 * ساخت موتور tinyasr برای اندروید و استیج‌کردن خروجی کنار سورس‌های نیتیو.
 *
 * خروجی‌ها در third_party/tinyasr-artifacts/ قرار می‌گیرند (gitignore شده و بازتولیدپذیرند):
 * - prebuilt/<abi>/libtinyasr.a برای arm64-v8a و armeabi-v7a
 * - include/tinyasr.h
 * - silero_vad.onnx (از حالت فشرده خارج‌شده)، که ژنراتور prepare-android داخل APK می‌گذارد.
 *
 * پیش‌نیاز: Rust (cargo) و NDK اندروید (ANDROID_HOME یا ANDROID_NDK_HOME).
 * روی ویندوز نصب cargo-ndk توصیه می‌شود: cargo install cargo-ndk
 */

import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
  copyFileSync,
  cpSync,
} from "node:fs";
import path from "node:path";
import { gunzipSync } from "node:zlib";

const PINNED_COMMIT = "c2e03f26442ab2e4b9e14c3919a85eede2f86d84";
const REPO_URL = "https://github.com/dkaraush/tinyasr";
const ROOT = path.resolve(import.meta.dirname, "..");
const CLONE_DIR = path.join(ROOT, "third_party", "tinyasr");
const ARTIFACTS = path.join(ROOT, "third_party", "tinyasr-artifacts");
const ANDROID_CPP = path.join(ROOT, "android", "app", "src", "main", "cpp");

const TARGETS = [
  { abi: "arm64-v8a", triple: "aarch64-linux-android", api: 24 },
  { abi: "armeabi-v7a", triple: "armv7-linux-androideabi", api: 24 },
];

/** اجرای دستور و پرتاب خطای خوانا در صورت شکست. */
function run(command, args, options = {}) {
  const result = spawnSync(command, args, {
    stdio: "inherit",
    shell: process.platform === "win32",
    ...options,
  });
  if (result.error) {
    throw new Error(
      `Command not found: ${command} ${args.join(" ")} (${result.error.message}). ` +
        "Install Rust (https://rustup.rs) and the Android NDK, then re-run.",
    );
  }
  if (result.status !== 0) {
    throw new Error(`Command failed (${result.status}): ${command} ${args.join(" ")}`);
  }
}

/** آیا دستور در PATH هست؟ */
function hasCommand(command, args = ["--version"]) {
  const result = spawnSync(command, args, { shell: process.platform === "win32" });
  return !result.error && result.status === 0;
}

/** یافتن ریشهٔ محلی tinyasr اگر از قبل موجود باشد (بدون نیاز به شبکه/کلون). */
function resolveLocalEngineDir() {
  const fromArg = process.argv.find((arg) => arg.startsWith("--source="))?.slice("--source=".length);
  const candidates = [fromArg, process.env.TINYASR_SRC_DIR].filter(Boolean);
  if (existsSync(path.join(CLONE_DIR, "Cargo.toml"))) {
    candidates.push(CLONE_DIR);
  }
  const cargoHome = process.env.CARGO_HOME;
  if (cargoHome) {
    const checkoutsDir = path.join(cargoHome, "git", "checkouts");
    if (existsSync(checkoutsDir)) {
      for (const repoDir of readdirSync(checkoutsDir)) {
        if (!repoDir.startsWith("tinyasr-")) continue;
        const fullRepo = path.join(checkoutsDir, repoDir);
        const revs = readdirSync(fullRepo).sort((a, b) => (a === "b96f6cd" ? -1 : b === "b96f6cd" ? 1 : b.localeCompare(a)));
        for (const rev of revs) {
          const candidate = path.join(fullRepo, rev);
          if (existsSync(path.join(candidate, "Cargo.toml"))) {
            candidates.push(candidate);
          }
        }
      }
    }
  }
  return candidates.find((dir) => existsSync(path.join(dir, "Cargo.toml")));
}

/** کپی سورس محلی به third_party/tinyasr و تزریق ماژول fast-decoder بدون دست‌زدن به کش Cargo. */
function preparePatchedWorkspace(sourceDir) {
  const dest = CLONE_DIR;
  if (path.resolve(sourceDir) !== path.resolve(dest)) {
    mkdirSync(dest, { recursive: true });
    for (const entry of ["src", "include", "models", "Cargo.toml", "LICENSE", "README.md"]) {
      const srcPath = path.join(sourceDir, entry);
      if (existsSync(srcPath)) {
        cpSync(srcPath, path.join(dest, entry), { recursive: true, force: true });
      }
    }
  }
  copyFileSync(
    path.join(ROOT, "native", "voice", "voice_fast.rs"),
    path.join(dest, "src", "voice_fast.rs"),
  );
  const libPath = path.join(dest, "src", "lib.rs");
  let libRs = readFileSync(libPath, "utf8");
  if (!libRs.includes("mod voice_fast;")) {
    libRs = libRs.replace(
      "#[cfg(feature = \"c-api\")]\nmod ffi;",
      "#[cfg(feature = \"c-api\")]\nmod ffi;\n#[cfg(feature = \"c-api\")]\nmod voice_fast;",
    );
    writeFileSync(libPath, libRs, "utf8");
  }
  return dest;
}

/** کلون sparse ریپوی موتور در کامیت پین‌شده یا استفاده از سورس محلی. */
function ensureEngineSource() {
  const offline = process.argv.includes("--offline");
  const localDir = resolveLocalEngineDir();
  if (localDir) {
    console.info(`[voice-engine] Using local tinyasr source: ${localDir}`);
    return preparePatchedWorkspace(localDir);
  }
  if (offline) {
    throw new Error(
      "Offline mode requested and no local tinyasr checkout was found. Pass --source=<dir> or set TINYASR_SRC_DIR.",
    );
  }
  if (!hasCommand("git")) {
    throw new Error("git not found. Install Git first.");
  }
  if (!existsSync(path.join(CLONE_DIR, ".git"))) {
    mkdirSync(path.dirname(CLONE_DIR), { recursive: true });
    run("git", [
      "clone",
      "--depth",
      "1",
      "--filter=blob:none",
      "--no-checkout",
      "--sparse",
      REPO_URL,
      CLONE_DIR,
    ]);
    run("git", ["-C", CLONE_DIR, "sparse-checkout", "set", "src", "include", "models"]);
  }
  run("git", ["-C", CLONE_DIR, "fetch", "--depth", "1", "origin", PINNED_COMMIT]);
  run("git", ["-C", CLONE_DIR, "checkout", PINNED_COMMIT]);
  console.info(`[voice-engine] tinyasr pinned at ${PINNED_COMMIT.slice(0, 8)}.`);
  return preparePatchedWorkspace(CLONE_DIR);
}

/** یافتن NDK نصب‌شده (برای مسیر لینکر دستی وقتی cargo-ndk نیست). */
function findNdk() {
  const candidates = [];
  if (process.env.ANDROID_NDK_HOME) candidates.push(process.env.ANDROID_NDK_HOME);
  if (process.env.ANDROID_NDK_ROOT) candidates.push(process.env.ANDROID_NDK_ROOT);
  const sdkRoots = [process.env.ANDROID_HOME, process.env.ANDROID_SDK_ROOT].filter(Boolean);
  if (process.platform === "win32" && process.env.LOCALAPPDATA) {
    sdkRoots.push(path.join(process.env.LOCALAPPDATA, "Android", "Sdk"));
  }
  for (const sdk of sdkRoots) {
    const ndkDir = path.join(sdk, "ndk");
    if (existsSync(ndkDir)) {
      for (const name of readdirSync(ndkDir).sort().reverse()) {
        candidates.push(path.join(ndkDir, name));
      }
    }
    candidates.push(sdk);
  }
  return candidates.find(
    (candidate) => candidate && existsSync(path.join(candidate, "toolchains")),
  );
}

/** تگ میزبان برای پوشهٔ toolchainهای NDK. */
function ndkHostTag() {
  if (process.platform === "win32") return "windows-x86_64";
  if (process.platform === "darwin") {
    return process.arch === "arm64" ? "darwin-arm64" : "darwin-x86_64";
  }
  return "linux-x86_64";
}

/** مسیر کامپایلر clang در NDK برای یک target. */
function ndkClangPath(ndk, target) {
  const binDir = path.join(ndk, "toolchains", "llvm", "prebuilt", ndkHostTag(), "bin");
  const exe = (name) => path.join(binDir, process.platform === "win32" ? `${name}.cmd` : name);
  const ccName =
    target.triple === "aarch64-linux-android"
      ? `aarch64-linux-android${target.api}-clang`
      : `armv7a-linux-androideabi${target.api}-clang`;
  return { binDir, exe, ccName };
}

/** بیلد یک ABI با cargo-ndk اگر موجود باشد، وگرنه با لینکر دستی NDK. */
function buildTarget(engineDir, target, useCargoNdk, offline) {
  const cargoTargetDir = path.join(ROOT, "third_party", "tinyasr-target");
  const targetDir = path.join(cargoTargetDir, target.triple, "release");
  const cargoFlags = ["--features", "c-api"];
  if (offline) cargoFlags.push("--offline");
  const extraRustFlags = target.abi === "armeabi-v7a" ? "-C target-feature=+neon" : "";
  const mergedRustFlags = [process.env.RUSTFLAGS, extraRustFlags].filter(Boolean).join(" ");

  if (useCargoNdk) {
    run(
      "cargo",
      ["ndk", "-t", target.abi, "build", "--release", "--lib", ...cargoFlags],
      {
        cwd: engineDir,
        env: {
          ...process.env,
          CARGO_TARGET_DIR: cargoTargetDir,
          ...(mergedRustFlags ? { RUSTFLAGS: mergedRustFlags } : {}),
        },
      },
    );
  } else {
    const ndk = findNdk();
    if (!ndk) {
      throw new Error(
        "Android NDK not found. Set ANDROID_HOME (with ndk/<version>) or ANDROID_NDK_HOME, " +
          "or install cargo-ndk: cargo install cargo-ndk",
      );
    }
    if (!offline) {
      run("rustup", ["target", "add", target.triple]);
    }
    const { exe, ccName } = ndkClangPath(ndk, target);
    const cxxName = ccName.replace("-clang", "-clang++");
    const envKey = target.triple.toUpperCase().replaceAll("-", "_");
    const env = {
      ...process.env,
      CARGO_TARGET_DIR: cargoTargetDir,
      ...(mergedRustFlags ? { RUSTFLAGS: mergedRustFlags } : {}),
      [`CC_${envKey}`]: exe(ccName),
      [`CXX_${envKey}`]: exe(cxxName),
      [`AR_${envKey}`]: exe("llvm-ar"),
      [`CARGO_TARGET_${envKey}_LINKER`]: exe(ccName),
    };
    run("cargo", ["build", "--release", "--lib", "--target", target.triple, ...cargoFlags], {
      cwd: engineDir,
      env,
    });
  }
  return path.join(targetDir, "libtinyasr.a");
}

/** لینک مستقیم libvoiceasr.so با NDK clang (بدون نیاز به CMake). */
function buildSharedJni(engineDir, target, staticLibPath) {
  const ndk = findNdk();
  if (!ndk) return null;
  const { exe, ccName } = ndkClangPath(ndk, target);
  const clang = exe(ccName);
  if (!existsSync(clang)) return null;

  const outSo = path.join(ARTIFACTS, "jniLibs", target.abi, "libvoiceasr.so");
  mkdirSync(path.dirname(outSo), { recursive: true });
  const jniSource = path.join(ROOT, "native", "voice", "voice_asr_jni.c");
  const nativeVoiceDir = path.join(ROOT, "native", "voice");
  const includeDir = path.join(engineDir, "include");
  const args = [
    "-shared",
    "-fPIC",
    "-O2",
    "-Wall",
    `-I${includeDir}`,
    `-I${nativeVoiceDir}`,
    "-Wl,-z,max-page-size=16384",
    jniSource,
    "-Wl,--whole-archive",
    staticLibPath,
    "-Wl,--no-whole-archive",
    "-llog",
    "-ldl",
    "-lm",
    "-pthread",
    "-o",
    outSo,
  ];
  run(clang, args, { cwd: ROOT });
  console.info(`[voice-engine] libvoiceasr.so built for ${target.abi}.`);
  return outSo;
}

/** کپی خروجی یک ABI به محل‌های استیج و (اگر پروژهٔ اندروید هست) داخل آن. */
function stageLibrary(builtFile, abi, sharedLibPath) {
  const destinations = [path.join(ARTIFACTS, "prebuilt", abi, "libtinyasr.a")];
  if (existsSync(path.join(ROOT, "android"))) {
    destinations.push(path.join(ANDROID_CPP, "prebuilt", abi, "libtinyasr.a"));
  }
  for (const destination of destinations) {
    mkdirSync(path.dirname(destination), { recursive: true });
    copyFileSync(builtFile, destination);
  }
  if (sharedLibPath && existsSync(path.join(ROOT, "android"))) {
    const androidSo = path.join(ROOT, "android", "app", "src", "main", "jniLibs", abi, "libvoiceasr.so");
    mkdirSync(path.dirname(androidSo), { recursive: true });
    copyFileSync(sharedLibPath, androidSo);
  }
  console.info(`[voice-engine] libtinyasr.a staged for ${abi}.`);
}

function main() {
  const abiArg = process.argv.find((arg) => arg.startsWith("--abi="))?.slice("--abi=".length);
  const offline = process.argv.includes("--offline");
  const targets = abiArg ? TARGETS.filter((target) => target.abi === abiArg) : TARGETS;
  if (targets.length === 0) {
    throw new Error(`Unknown ABI: ${abiArg}. Use arm64-v8a or armeabi-v7a.`);
  }
  if (!hasCommand("cargo")) {
    throw new Error("cargo not found. Install Rust from https://rustup.rs first.");
  }

  const engineDir = ensureEngineSource();
  const useCargoNdk = hasCommand("cargo", ["ndk", "--version"]);
  console.info(
    useCargoNdk
      ? "[voice-engine] Building with cargo-ndk."
      : "[voice-engine] cargo-ndk not found; building with the NDK linker directly.",
  );
  for (const target of targets) {
    const staticLib = buildTarget(engineDir, target, useCargoNdk, offline);
    const sharedLib = buildSharedJni(engineDir, target, staticLib);
    stageLibrary(staticLib, target.abi, sharedLib);
  }

  // هدر C API و VAD سیلرو (موتور VAD را اجباری می‌داند).
  mkdirSync(path.join(ARTIFACTS, "include"), { recursive: true });
  copyFileSync(
    path.join(engineDir, "include", "tinyasr.h"),
    path.join(ARTIFACTS, "include", "tinyasr.h"),
  );
  const sileroGz = path.join(engineDir, "models", "silero_vad.onnx.gz");
  writeFileSync(path.join(ARTIFACTS, "silero_vad.onnx"), gunzipSync(readFileSync(sileroGz)));
  console.info("[voice-engine] tinyasr.h and silero_vad.onnx staged.");
  console.info(
    "[voice-engine] Done. Next: generate/sync the Android project, then run node scripts/prepare-android.mjs.",
  );
}

try {
  main();
} catch (error) {
  console.error("[voice-engine] Failed:", error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
