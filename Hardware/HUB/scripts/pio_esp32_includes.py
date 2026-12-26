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


def _is_feature_enabled(target_env, config_path, flag_name, default_val=True):
    for item in target_env.get("CPPDEFINES", []):
        if isinstance(item, (tuple, list)) and len(item) >= 2 and item[0] == flag_name:
            return str(item[1]).strip() not in ("0", "false", "FALSE", "")
        if item == flag_name:
            return True
    for raw_flag in target_env.GetProjectOption("build_flags", []):
        match = re.search(rf"-D\s*{re.escape(flag_name)}(?:=(\S+))?", str(raw_flag))
        if match:
            val = match.group(1)
            return True if val is None else val.strip() not in ("0", "false", "FALSE", "")
    if os.path.isfile(config_path):
        with open(config_path, "r", encoding="utf-8") as fh:
            for line in fh:
                match = re.match(rf"^\s*#\s*define\s+{re.escape(flag_name)}\s+(\S+)", line)
                if match:
                    return match.group(1).strip() not in ("0", "false", "FALSE")
    return default_val


_proj_cfg_h = os.path.join(include_dir, "ProjectConfig.h")
_ignore_extra = []
if not _is_feature_enabled(env, _proj_cfg_h, "ACHAEMENID_ENABLE_BLE", True):
    _ignore_extra.extend(["NimBLE-Arduino", "AchaemenidBLE"])
if not _is_feature_enabled(env, _proj_cfg_h, "ACHAEMENID_ENABLE_ESP_NOW", True):
    _ignore_extra.append("AchaemenidEspNow")

if _ignore_extra:
    section = "env:" + env["PIOENV"]
    ignores = list(env.GetProjectOption("lib_ignore", []))
    for lib_name in _ignore_extra:
        if lib_name not in ignores:
            ignores.append(lib_name)
    env.GetProjectConfig().set(section, "lib_ignore", ignores)
    env.Replace(LIB_IGNORE=ignores)
framework_dir = env.PioPlatform().get_package_dir("framework-arduinoespressif32")
pio_frameworks = [str(fw).lower() for fw in env.get("PIOFRAMEWORK", [])]
is_hybrid_espidf = "espidf" in pio_frameworks
is_core3 = ("core3" in env.get("PIOENV", "")) or (
    bool(framework_dir) and os.path.isdir(os.path.join(framework_dir, "libraries", "Network"))
)


def _iter_git_trigger_files(repo_root):
    for candidate in (repo_root, os.path.dirname(repo_root)):
        head_path = os.path.join(candidate, ".git", "HEAD")
        if os.path.isfile(head_path):
            repo_root = candidate
            break
    else:
        return
    head_path = os.path.join(repo_root, ".git", "HEAD")
    yield head_path
    try:
        with open(head_path, "r", encoding="utf-8") as fh:
            head_ref = fh.read().strip()
        if head_ref.startswith("ref:"):
            ref_rel = head_ref.split(":", 1)[1].strip()
            ref_path = os.path.join(repo_root, ".git", ref_rel.replace("/", os.sep))
            if os.path.isfile(ref_path):
                yield ref_path
    except OSError:
        pass


def _is_cmake_state_fresh(target_env, proj_dir, fw_dir):
    """Return True when build.ninja and managed_components are already valid."""
    pio_env = target_env.get("PIOENV", "")
    build_dir = target_env.subst("$BUILD_DIR")
    build_ninja = os.path.join(build_dir, "build.ninja")
    cmake_cache = os.path.join(build_dir, "CMakeCache.txt")
    sdkconfig_h = os.path.join(build_dir, "config", "sdkconfig.h")
    deps_lock = os.path.join(proj_dir, "dependencies.lock")
    idf_yml = os.path.join(fw_dir, "idf_component.yml")
    idf_yml_orig = os.path.join(fw_dir, "idf_component.yml.orig")

    required = (build_ninja, cmake_cache, sdkconfig_h, deps_lock, idf_yml, idf_yml_orig)
    if not all(os.path.isfile(p) for p in required):
        return False
    # Only skip ComponentManager when idf_component.yml matches the restored .orig backup.
    if os.path.getsize(idf_yml) != os.path.getsize(idf_yml_orig):
        return False

    ref_mtime = min(os.path.getmtime(build_ninja), os.path.getmtime(cmake_cache))
    watch_files = [
        os.path.join(proj_dir, "CMakeLists.txt"),
        os.path.join(proj_dir, "firmware", "src", "CMakeLists.txt"),
        deps_lock,
        os.path.join(proj_dir, "sdkconfig.defaults"),
        os.path.join(proj_dir, f"sdkconfig.{pio_env}"),
    ]
    chip_target = "esp32s3" if "esp32s3" in pio_env else "esp32dev"
    watch_files.append(os.path.join(proj_dir, f"sdkconfig.defaults.{chip_target}"))

    for folder in ("components", "managed_components", "partitions"):
        root_dir = os.path.join(proj_dir, folder)
        if not os.path.isdir(root_dir):
            continue
        for root, _, files in os.walk(root_dir):
            for name in files:
                if name in ("CMakeLists.txt", "idf_component.yml") or name.startswith("Kconfig") or name.endswith(".csv"):
                    watch_files.append(os.path.join(root, name))

    watch_files.extend(_iter_git_trigger_files(os.path.dirname(proj_dir)))
    return not any(os.path.isfile(p) and os.path.getmtime(p) > ref_mtime for p in watch_files)


def _skip_redundant_component_manager(target_env, proj_dir, fw_dir):
    """Avoid rewriting idf_component.yml (and forcing Ninja RERUN_CMAKE) on incremental builds."""
    section = "env:" + target_env.get("PIOENV", "")
    cfg = target_env.GetProjectConfig()
    if not (cfg.has_option(section, "custom_component_remove") and hasattr(cfg, "_parser")):
        return
    if not _is_cmake_state_fresh(target_env, proj_dir, fw_dir):
        return

    cfg._parser.remove_option(section, "custom_component_remove")
    idf_yml = os.path.join(fw_dir, "idf_component.yml")
    build_dir = target_env.subst("$BUILD_DIR")
    ref_mtime = min(
        os.path.getmtime(os.path.join(build_dir, "build.ninja")),
        os.path.getmtime(os.path.join(build_dir, "CMakeCache.txt")),
    )
    st = os.stat(idf_yml)
    if st.st_mtime >= ref_mtime:
        # Align restored .orig mtime so Ninja does not mistake post-build restore for an edit.
        os.utime(idf_yml, (st.st_atime, ref_mtime - 1.0))


if is_hybrid_espidf and is_core3 and framework_dir:
    _skip_redundant_component_manager(env, project_dir, framework_dir)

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
    os.path.normpath(os.path.join(project_dir, "..", "Shared")),
]
# Always prepend vendored Core v3/v4 overrides so both pure-Arduino and hybrid ESP-IDF builds
# see the exact same headers as the vendored sources substituted in CMakeLists.txt.
if is_core3:
    override_includes = [
        os.path.join(include_dir, "WiFi"),
        os.path.join(include_dir, "NetworkCore"),
        os.path.join(include_dir, "NetworkClientSecure"),
    ]
    env.PrependUnique(CPPPATH=[p for p in override_includes if os.path.isdir(p)])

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

