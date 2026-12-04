"""Release checks run from mobile/ on each Android build runner."""

import json
import os
import re
import shutil
import sys
import time
import urllib.request
import zipfile
from pathlib import Path


def configure(url, offline):
    if offline:
        with open(os.environ["GITHUB_ENV"], "a") as out:
            print("EXPO_PUBLIC_HELP_URL=", file=out)
        print(
            "::warning::Offline APKs only. Set EXPO_PUBLIC_HELP_URL for hosted AskKina. Automatic distribution is disabled unless offline was explicitly selected."
        )
        return
    if not re.fullmatch(
        r"https://[A-Za-z0-9.-]+(?::[0-9]+)?(?:/[A-Za-z0-9._~-]+)*/api/chat", url
    ):
        raise SystemExit(
            "::error::Set repository variable EXPO_PUBLIC_HELP_URL to the hosted HTTPS /api/chat URL, or manually select offline."
        )
    for attempt in range(3):
        try:
            with urllib.request.urlopen(url[:-4] + "health", timeout=35) as response:
                health = json.load(response)
            if (
                health.get("status") == "ok"
                and health.get("components", {}).get("ai_configured") is True
            ):
                print(
                    "AskKina reachable and AI configured. No paid inference requested."
                )
                return
        except (OSError, ValueError):
            pass
        if attempt < 2:
            time.sleep(5)
    raise SystemExit(
        "::error::Check public /api/health, database and server-side ILMU_API_KEY."
    )


def package(url, offline):
    abi = os.environ["ABI"]
    label = {"arm64-v8a": "arm64", "x86_64": "x86_64"}[abi]
    apk = Path("android/app/build/outputs/apk/release/app-release.apk")
    with zipfile.ZipFile(apk) as archive:
        libs = {
            n.split("/")[1]
            for n in archive.namelist()
            if n.endswith("/libreactnative.so")
        }
        if libs != {abi}:
            raise SystemExit(f"Expected React Native for {abi}, found {libs}")
        bundle = archive.read("assets/index.android.bundle")
        if not offline and (not url or url.encode() not in bundle):
            raise SystemExit("AskKina endpoint missing from packaged JS")
    version = json.loads(Path("app.json").read_text())["expo"]["version"]
    name = f"IKAN-Feeder-v{version}-{os.environ['GITHUB_SHA'][:7]}" + (
        "-offline" if offline else ""
    )
    target = f"{name}-{label}.apk"
    shutil.copyfile(apk, target)
    with open(os.environ["GITHUB_OUTPUT"], "a") as out:
        print(f"name={name}\nversion={version}", file=out)
    with open(os.environ["GITHUB_STEP_SUMMARY"], "a") as out:
        print(f"Verified {target}. AskKina endpoint embedded: {not offline}.", file=out)


if __name__ == "__main__":
    {"configure": configure, "package": package}[sys.argv[1]](
        os.getenv("EXPO_PUBLIC_HELP_URL", ""), os.getenv("OFFLINE") == "true"
    )
