import os
import re

Import("env")

platform = env.PioPlatform()
project_dir = env.subst("$PROJECT_DIR")
libs_dir = platform.get_package_dir("framework-arduinoespressif32-libs")
framework_dir = platform.get_package_dir("framework-arduinoespressif32")
mcu = env.BoardConfig().get("build.mcu", "esp32")


def _is_ble_enabled(target_env, config_path):
    for item in target_env.get("CPPDEFINES", []):
        if isinstance(item, (tuple, list)) and len(item) >= 2 and item[0] == "ACHAEMENID_ENABLE_BLE":
            return str(item[1]).strip() not in ("0", "false", "FALSE", "")
        if item == "ACHAEMENID_ENABLE_BLE":
            return True
    for raw_flag in target_env.GetProjectOption("build_flags", []):
        match = re.search(r"-D\s*ACHAEMENID_ENABLE_BLE(?:=(\S+))?", str(raw_flag))
        if match:
            val = match.group(1)
            return True if val is None else val.strip() not in ("0", "false", "FALSE", "")
    if os.path.isfile(config_path):
        with open(config_path, "r", encoding="utf-8") as fh:
            for line in fh:
                match = re.match(r"^\s*#\s*define\s+ACHAEMENID_ENABLE_BLE\s+(\S+)", line)
                if match:
                    return match.group(1).strip() not in ("0", "false", "FALSE")
    return True


if not _is_ble_enabled(env, os.path.join(project_dir, "Hardware", "HUB", "include", "ProjectConfig.h")):
    section = "env:" + env["PIOENV"]
    ignores = list(env.GetProjectOption("lib_ignore", []))
    for lib_name in ("NimBLE-Arduino", "AchaemenidBLE"):
        if lib_name not in ignores:
            ignores.append(lib_name)
    env.GetProjectConfig().set(section, "lib_ignore", ignores)

# Keep local vendored overrides ahead of framework library headers
local_overrides = [
    os.path.join(project_dir, "Hardware", "HUB", "include", name)
    for name in ("WiFi", "NetworkCore", "NetworkClientSecure", "ESP_NOW")
]
local_overrides = [p for p in local_overrides if os.path.isdir(p)]
if local_overrides:
    env.Prepend(CPPPATH=local_overrides)

framework_paths = []
if libs_dir:
    for subpath in (
        ("include", "esp_wifi", "include"),
        ("include", "esp_wifi", "include", "local"),
    ):
        inc_dir = os.path.join(libs_dir, mcu, *subpath)
        if os.path.isdir(inc_dir):
            framework_paths.append(inc_dir)

if framework_dir:
    for lib_name in ("Network", "WiFi", "NetworkClientSecure", "HTTPClient"):
        lib_src = os.path.join(framework_dir, "libraries", lib_name, "src")
        if os.path.isdir(lib_src):
            framework_paths.append(lib_src)

if framework_paths:
    env.Append(CPPPATH=framework_paths)

alg_compat = os.path.join(project_dir, "Hardware", "include", "AlgorithmCompat.h")
if os.path.isfile(alg_compat):
    env.AppendUnique(CXXFLAGS=["-include", alg_compat])
