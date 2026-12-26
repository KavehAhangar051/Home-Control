import os
import subprocess
import sys

Import("env")
from SCons.Script import COMMAND_LINE_TARGETS

if env.IsIntegrationDump():
    Return()

project_dir = env.subst("$PROJECT_DIR")
hw_dir = (
    project_dir
    if os.path.isdir(os.path.join(project_dir, "HUB"))
    else os.path.join(project_dir, "Hardware")
)

raw_env = env.get("PIOENV", "")
if raw_env == "esp8266_01":
    target_project = os.path.join(hw_dir, "AuxNodes", "esp8266_01")
    target_env = "esp8266_01"
else:
    target_project = os.path.join(hw_dir, "HUB")
    is_root = hw_dir != project_dir
    target_env = "esp32s3_core3" if (raw_env == "" or (is_root and raw_env in ("esp32s3", "esp32s3_core3"))) else raw_env

if not os.path.isfile(os.path.join(target_project, "platformio.ini")):
    sys.stderr.write(f"[PIO Delegate] Missing {target_project}/platformio.ini\n")
    env.Exit(1)

cmd = [sys.executable, "-m", "platformio", "run", "-d", target_project, "-e", target_env]

for target in COMMAND_LINE_TARGETS:
    if target:
        cmd.extend(["-t", str(target)])

upload_port = env.subst("$UPLOAD_PORT").strip()
if upload_port:
    cmd.extend(["--upload-port", upload_port])

print(f"[PIO Delegate] Forwarding {COMMAND_LINE_TARGETS or ['build']} -> {target_project} (-e {target_env})...")
sys.stdout.flush()
result = subprocess.run(cmd)
env.Exit(result.returncode)
