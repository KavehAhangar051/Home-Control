Import("env")
import os
import re
import shutil

project_dir = env.subst("$PROJECT_DIR")
include_dir = os.path.join(project_dir, "include")


def _neutralize_vendored_libdeps(target_env):
    """Strip sources from transitive libdeps that collide with vendored include/ libs.

    Keep library.json/.piopm intact so PlatformIO does not re-download them on
    the next build, while ensuring LDF and the linker only see include/AsyncTCP.
    """
    libdeps_root = target_env.subst("$PROJECT_LIBDEPS_DIR")
    pio_env = target_env.get("PIOENV", "")
    if not libdeps_root or not pio_env:
        return
    env_libdeps = os.path.join(libdeps_root, pio_env)
    if not os.path.isdir(env_libdeps):
        return
    for lib_name in ("AsyncTCP", "AsyncTCP-esphome"):
        src_dir = os.path.join(env_libdeps, lib_name, "src")
        if os.path.isdir(src_dir):
            shutil.rmtree(src_dir, ignore_errors=True)


_neutralize_vendored_libdeps(env)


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


if not _is_ble_enabled(env, os.path.join(include_dir, "ProjectConfig.h")):
    section = "env:" + env["PIOENV"]
    ignores = list(env.GetProjectOption("lib_ignore", []))
    for lib_name in ("NimBLE-Arduino", "AchaemenidBLE"):
        if lib_name not in ignores:
            ignores.append(lib_name)
    env.GetProjectConfig().set(section, "lib_ignore", ignores)
framework_dir = env.PioPlatform().get_package_dir("framework-arduinoespressif32")
pio_frameworks = [str(fw).lower() for fw in env.get("PIOFRAMEWORK", [])]
is_hybrid_espidf = "espidf" in pio_frameworks
is_core3 = ("core3" in env.get("PIOENV", "")) or (
    bool(framework_dir) and os.path.isdir(os.path.join(framework_dir, "libraries", "Network"))
)

local_includes = [
    include_dir,
    os.path.join(include_dir, "Core"),
    os.path.join(include_dir, "Core", "Async"),
    os.path.join(include_dir, "Core", "Error"),
    os.path.join(include_dir, "Network"),
    os.path.join(include_dir, "Network", "WiFi"),
    os.path.join(include_dir, "Network", "HTTP"),
    os.path.join(include_dir, "Timer"),
    os.path.join(include_dir, "Utilities"),
    os.path.join(include_dir, "Events"),
    os.path.join(include_dir, "Optimization"),
    os.path.join(include_dir, "AsyncTCP"),
    os.path.join(include_dir, "AsyncMqttClient"),
    os.path.join(include_dir, "ArduinoWebsockets"),
    os.path.join(include_dir, "ESP_NOW"),
]
# In hybrid `arduino, espidf` mode, ESP-IDF's arduino component compiles WiFi/Network/NetworkClientSecure
# directly into libarduino.a; only inject vendored Core v3 overrides on pure-Arduino builds.
if is_core3 and not is_hybrid_espidf:
    local_includes.extend([
        os.path.join(include_dir, "WiFi"),
        os.path.join(include_dir, "NetworkCore"),
        os.path.join(include_dir, "NetworkClientSecure"),
    ])

env.AppendUnique(CPPPATH=[p for p in local_includes if os.path.isdir(p)])

if framework_dir:
    libs_dir = os.path.join(framework_dir, "libraries")
    for lib_name in ("Network", "WiFi", "WiFiClientSecure", "NetworkClientSecure", "HTTPClient", "WebServer", "DNSServer", "ESPmDNS"):
        src_dir = os.path.join(libs_dir, lib_name, "src")
        if os.path.isdir(src_dir):
            env.Append(CPPPATH=[src_dir])

# Apply C++-only flags before lib_deps environments are cloned (never pollute ESP-IDF .c units).
# Core v2 (IDF v4.4 / GCC 8.4) uses -std=gnu++14; Core v3 (IDF v5.5 / GCC 14.2) keeps its native C++ standard.
cxx_flags = ["-fno-exceptions", "-fno-rtti", "-include", os.path.join(include_dir, "AlgorithmCompat.h")]
if not is_core3:
    cxx_flags.insert(0, "-std=gnu++14")
env.AppendUnique(CXXFLAGS=cxx_flags)

