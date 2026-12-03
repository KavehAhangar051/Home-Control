import os

Import("env")

platform = env.PioPlatform()
project_dir = env.subst("$PROJECT_DIR")
libs_dir = platform.get_package_dir("framework-arduinoespressif32-libs")
framework_dir = platform.get_package_dir("framework-arduinoespressif32")
mcu = env.BoardConfig().get("build.mcu", "esp32")

# Keep local vendored overrides ahead of framework library headers
local_overrides = [
    os.path.join(project_dir, "Hardware", "include", name)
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
