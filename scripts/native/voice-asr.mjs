import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const VOICE_PLUGIN_CLASS = "VoiceAsrPlugin";
const EXPECTED_PACKAGE = "com.homecontrol.dashboard";
const NATIVE_VOICE_DIR = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../native/voice",
);
const ARTIFACTS_DIR = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../third_party/tinyasr-artifacts",
);

const JAVA_FILES = [
  "TinyAsrJni.java",
  "VoiceTextParser.java",
  "VoiceListenService.java",
  "VoiceAsrPlugin.java",
];
const CPP_FILES = ["voice_asr_jni.c", "CMakeLists.txt"];

/** نوشتن فایل فقط وقتی محتوایش عوض شده باشد. */
async function writeIfChanged(filePath, content, label) {
  let existing = null;
  try {
    existing = await readFile(filePath, "utf8");
  } catch {
    // فایل هنوز ساخته نشده است.
  }
  if (existing !== content) {
    await mkdir(path.dirname(filePath), { recursive: true });
    await writeFile(filePath, content);
    console.info(`[Android] ${label}`);
  }
}

/** کپی سورس‌های نیتیو صوتی (Java و C/Cmake) به پروژهٔ تولیدشدهٔ اندروید. */
async function copyNativeVoiceSources({ sourceDirectory, androidRoot }) {
  for (const file of JAVA_FILES) {
    const content = await readFile(path.join(NATIVE_VOICE_DIR, file), "utf8");
    await writeIfChanged(
      path.join(sourceDirectory, file),
      content,
      `Generated native voice source ${file}.`,
    );
  }
  const cppDir = path.join(androidRoot, "app", "src", "main", "cpp");
  for (const file of CPP_FILES) {
    const content = await readFile(path.join(NATIVE_VOICE_DIR, file), "utf8");
    await writeIfChanged(path.join(cppDir, file), content, `Generated native voice file ${file}.`);
  }
  return cppDir;
}

/** کپی خروجی بیلد موتور (.so آماده یا .a، هدر و VAD) به پروژهٔ اندروید، اگر موجود باشد. */
async function copyStagedArtifacts({ androidRoot, cppDir }) {
  let hasPrebuiltSo = false;
  const jniLibsRoot = path.join(androidRoot, "app", "src", "main", "jniLibs");
  for (const abi of ["arm64-v8a", "armeabi-v7a"]) {
    const stagedSo = path.join(ARTIFACTS_DIR, "jniLibs", abi, "libvoiceasr.so");
    try {
      await mkdir(path.join(jniLibsRoot, abi), { recursive: true });
      await copyFile(stagedSo, path.join(jniLibsRoot, abi, "libvoiceasr.so"));
      hasPrebuiltSo = true;
      console.info(`[Android] Staged prebuilt libvoiceasr.so for ${abi}.`);
    } catch {
      // fallback to static libtinyasr.a + CMake
    }
  }

  if (!hasPrebuiltSo) {
    const prebuiltRoot = path.join(cppDir, "prebuilt");
    for (const abi of ["arm64-v8a", "armeabi-v7a"]) {
      const staged = path.join(ARTIFACTS_DIR, "prebuilt", abi, "libtinyasr.a");
      try {
        await mkdir(path.join(prebuiltRoot, abi), { recursive: true });
        await copyFile(staged, path.join(prebuiltRoot, abi, "libtinyasr.a"));
        console.info(`[Android] Staged libtinyasr.a for ${abi}.`);
      } catch {
        console.info(
          `[Android] libtinyasr.a for ${abi} is not staged yet; run: node scripts/build-voice-engine.mjs`,
        );
      }
    }

    const stagedHeader = path.join(ARTIFACTS_DIR, "include", "tinyasr.h");
    try {
      await mkdir(path.join(cppDir, "include"), { recursive: true });
      await copyFile(stagedHeader, path.join(cppDir, "include", "tinyasr.h"));
    } catch {
      console.info("[Android] tinyasr.h is not staged yet; the CMake build will fail until it is.");
    }
  }

  const assetsDir = path.join(androidRoot, "app", "src", "main", "assets", "voice");
  try {
    await mkdir(assetsDir, { recursive: true });
    await copyFile(
      path.join(ARTIFACTS_DIR, "silero_vad.onnx"),
      path.join(assetsDir, "silero_vad.onnx"),
    );
    console.info("[Android] Staged silero_vad.onnx asset for voice VAD.");
  } catch {
    console.info("[Android] silero_vad.onnx is not staged yet; voice will report it missing.");
  }

  return hasPrebuiltSo;
}

/** ثبت پلاگین صوتی در MainActivity تولیدشده. */
async function registerVoicePlugin(activityPath) {
  let source = await readFile(activityPath, "utf8");
  const registration = `registerPlugin(${VOICE_PLUGIN_CLASS}.class);`;
  if (source.includes(registration)) return;

  const anchor = "registerPlugin(AppIconPlugin.class);";
  if (!source.includes(anchor)) {
    throw new Error("MainActivity is missing the AppIcon plugin registration anchor for VoiceAsr.");
  }
  source = source.replace(anchor, `${anchor}\n        ${registration}`);
  await writeFile(activityPath, source);
  console.info("[Android] Registered VoiceAsrPlugin in MainActivity.");
}

/** افزودن مجوزها و اعلان سرویس شنود به AndroidManifest تولیدشده. */
async function prepareVoiceManifest(androidRoot) {
  const manifestPath = path.join(androidRoot, "app", "src", "main", "AndroidManifest.xml");
  let manifest = await readFile(manifestPath, "utf8");
  let changed = false;

  const permissions = [
    "android.permission.RECORD_AUDIO",
    "android.permission.FOREGROUND_SERVICE_MICROPHONE",
  ];
  const missing = permissions.filter(
    (permission) => !manifest.includes(`android:name="${permission}"`),
  );
  if (missing.length > 0) {
    const applicationIndex = manifest.indexOf("<application");
    const additions = missing
      .map((permission) => `    <uses-permission android:name="${permission}" />`)
      .join("\n");
    manifest =
      manifest.slice(0, applicationIndex) + additions + "\n    " + manifest.slice(applicationIndex);
    changed = true;
    console.info("[Android] Declared microphone and microphone foreground-service permissions.");
  }

  const legacyServicePattern =
    /\s*<service\b[^>]*android:name="\.TinyAsrForegroundService"[^>]*\/>/gu;
  if (legacyServicePattern.test(manifest)) {
    manifest = manifest.replace(legacyServicePattern, "");
    changed = true;
    console.info("[Android] Removed obsolete TinyAsrForegroundService declaration.");
  }

  if (manifest.includes('android:name=".VoiceListenService"') && manifest.includes('android:stopWithTask="false"')) {
    manifest = manifest.replace('android:stopWithTask="false"', 'android:stopWithTask="true"');
    changed = true;
  }

  if (!manifest.includes('android:name=".VoiceListenService"')) {
    const closeIndex = manifest.lastIndexOf("</application>");
    if (closeIndex < 0) {
      throw new Error("Generated AndroidManifest.xml has no closing application element.");
    }
    const service = [
      "        <service",
      '            android:name=".VoiceListenService"',
      '            android:exported="false"',
      '            android:foregroundServiceType="microphone"',
      '            android:stopWithTask="true" />',
      "",
    ].join("\n");
    manifest = manifest.slice(0, closeIndex) + service + manifest.slice(closeIndex);
    changed = true;
    console.info("[Android] Registered VoiceListenService as a microphone foreground service.");
  }

  if (changed) await writeFile(manifestPath, manifest);
}

/** افزودن externalNativeBuild (CMake) به app/build.gradle تولیدشده. */
async function prepareVoiceGradle(androidRoot) {
  const gradlePath = path.join(androidRoot, "app", "build.gradle");
  let gradle = await readFile(gradlePath, "utf8");
  const marker = "// Home Control: offline voice (tinyasr JNI via CMake).";
  if (gradle.includes(marker)) return;

  gradle +=
    "\n\n" +
    marker +
    "\nandroid {\n" +
    "    defaultConfig {\n" +
    "        externalNativeBuild {\n" +
    "            cmake {\n" +
    '                arguments "-DANDROID_STL=c++_static"\n' +
    "            }\n" +
    "        }\n" +
    "    }\n" +
    "    externalNativeBuild {\n" +
    "        cmake {\n" +
    '            path file("src/main/cpp/CMakeLists.txt")\n' +
    "        }\n" +
    "    }\n" +
    "}\n";
  await writeFile(gradlePath, gradle);
  console.info("[Android] Configured CMake externalNativeBuild for libvoiceasr.");
}

/**
 * آماده‌سازی کامل کنترل صوتی نیتیو روی پروژهٔ تولیدشدهٔ اندروید.
 * ورودی: مسیر MainActivity، پوشهٔ سورس پکیج، نام پکیج و ریشهٔ اندروید.
 */
export async function prepareVoiceAsrAndroid({
  activityPath,
  sourceDirectory,
  packageName,
  androidRoot,
}) {
  if (packageName !== EXPECTED_PACKAGE) {
    throw new Error(
      `Voice JNI symbols are bound to package ${EXPECTED_PACKAGE}, found ${packageName}.`,
    );
  }
  const cppDir = await copyNativeVoiceSources({ sourceDirectory, androidRoot });
  const hasPrebuiltSo = await copyStagedArtifacts({ androidRoot, cppDir });
  await registerVoicePlugin(activityPath);
  await prepareVoiceManifest(androidRoot);
  if (!hasPrebuiltSo) {
    await prepareVoiceGradle(androidRoot);
  }
  console.info("[Android] Native offline voice control is ready.");
}
