import io
import zipfile
from pathlib import Path

import check_apk
import pytest


def test_health(monkeypatch):
    def healthy(url, timeout):
        assert url == "https://example.org/api/health"
        return io.BytesIO(b'{"status":"ok","components":{"ai_configured":true}}')

    monkeypatch.setattr(check_apk.urllib.request, "urlopen", healthy)
    check_apk.configure("https://example.org/api/chat", False)
    with pytest.raises(SystemExit):
        check_apk.configure("http://localhost/api/chat", False)


@pytest.mark.parametrize("abi", ["arm64-v8a", "x86_64"])
def test_package(tmp_path, monkeypatch, abi):
    monkeypatch.chdir(tmp_path)
    for key in ("GITHUB_OUTPUT", "GITHUB_STEP_SUMMARY", "GITHUB_ENV"):
        monkeypatch.setenv(key, key)
    monkeypatch.setenv("GITHUB_SHA", "abcdef1234")
    monkeypatch.setenv("ABI", abi)
    Path("app.json").write_text('{"expo":{"version":"1.2.0"}}')
    apk = Path("android/app/build/outputs/apk/release/app-release.apk")
    apk.parent.mkdir(parents=True)
    url = "https://example.org/api/chat"
    with zipfile.ZipFile(apk, "w") as archive:
        archive.writestr(f"lib/{abi}/libreactnative.so", b"fixture")
        archive.writestr("assets/index.android.bundle", url.encode())
    check_apk.package(url, False)
    assert len(list(tmp_path.glob("*.apk"))) == 1
    with pytest.raises(SystemExit, match="endpoint missing"):
        check_apk.package(url + "/wrong", False)
    check_apk.configure("", True)
    check_apk.package("", True)
    assert len(list(tmp_path.glob("*-offline-*.apk"))) == 1
    monkeypatch.setenv("ABI", "x86_64" if abi == "arm64-v8a" else "arm64-v8a")
    with pytest.raises(SystemExit, match="Expected React Native"):
        check_apk.package(url, False)
