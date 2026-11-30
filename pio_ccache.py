import os
import shutil

Import("env", "projenv")


def find_ccache():
    exe = shutil.which("ccache")
    if exe:
        return exe
    local_app_data = os.environ.get("LOCALAPPDATA", "")
    if local_app_data:
        winget_link = os.path.join(local_app_data, "Microsoft", "WinGet", "Links", "ccache.exe")
        if os.path.isfile(winget_link):
            return winget_link
    return None


ccache_exe = find_ccache()
if ccache_exe:
    # Use ccache masquerade symlinks/copies so SCons @file.rsp response files work on Windows
    masq_dir = os.path.join(env.subst("$PROJECT_BUILD_DIR"), "ccache-bin")
    os.makedirs(masq_dir, exist_ok=True)
    ext = ".exe" if os.name == "nt" else ""

    for tool_var in ("CC", "CXX"):
        compiler = os.path.basename(env.get(tool_var, ""))
        if not compiler:
            continue
        if ext and not compiler.lower().endswith(ext):
            compiler += ext
        masq_path = os.path.join(masq_dir, compiler)
        if not os.path.exists(masq_path):
            try:
                os.link(ccache_exe, masq_path)
            except OSError:
                shutil.copy2(ccache_exe, masq_path)

    for target_env in (env, projenv):
        target_env.PrependENVPath("PATH", masq_dir)
