Import("env")
import os

project_dir = env.subst("$PROJECT_DIR")
include_dir = os.path.join(project_dir, "include")
framework_dir = env.PioPlatform().get_package_dir("framework-arduinoespressif32")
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
if is_core3:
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

# Apply -fno-rtti strictly to C++ units before lib_deps environments are cloned
env.AppendUnique(CXXFLAGS=["-fno-rtti"])


def _patch_espmqttclient_algorithm_include(source, target, build_env):
    # espMqttClient 1.7.3's unused Async transport TU calls std::min without
    # including <algorithm>; PlatformIO compiles every TU in the library.
    libdeps_dir = build_env.subst("$PROJECT_LIBDEPS_DIR")
    env_name = build_env.subst("$PIOENV")
    client_async = os.path.join(
        libdeps_dir, env_name, "espMqttClient", "src", "Transport", "ClientAsync.cpp"
    )
    if not os.path.isfile(client_async):
        raise RuntimeError("espMqttClient ClientAsync.cpp was not found: " + client_async)

    with open(client_async, "r", encoding="utf-8") as file:
        contents = file.read()

    if "#include <algorithm>" not in contents:
        include_anchor = '#include "ClientAsync.h"'
        if include_anchor not in contents:
            raise RuntimeError("Unexpected espMqttClient ClientAsync.cpp layout")
        contents = contents.replace(
            include_anchor, include_anchor + "\\n\\n#include <algorithm>", 1
        )
        with open(client_async, "w", encoding="utf-8") as file:
            file.write(contents)


env.AddPreAction("buildprog", _patch_espmqttclient_algorithm_include)



