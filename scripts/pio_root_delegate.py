import os
import subprocess
import sys

Import("env")
from SCons.Script import COMMAND_LINE_TARGETS

if env.IsIntegrationDump():
    Return()

project_dir = env.subst("$PROJECT_DIR")
hw_dir = os.path.join(project_dir, "Hardware")
if not os.path.isfile(os.path.join(hw_dir, "platformio.ini")):
    sys.stderr.write("[Root->Hardware] Missing Hardware/platformio.ini\n")
    env.Exit(1)

target_env = "esp32s3_core3" if env.get("PIOENV", "") in ("", "esp32s3", "esp32s3_core3") else env.get("PIOENV")
cmd = [sys.executable, "-m", "platformio", "run", "-d", hw_dir, "-e", target_env]

for target in COMMAND_LINE_TARGETS:
    if target:
        cmd.extend(["-t", str(target)])

upload_port = env.subst("$UPLOAD_PORT").strip()
if upload_port:
    cmd.extend(["--upload-port", upload_port])

print(f"[Root->Hardware] Forwarding build/upload to {hw_dir} (-e {target_env})...")
sys.stdout.flush()
result = subprocess.run(cmd)
env.Exit(result.returncode)
