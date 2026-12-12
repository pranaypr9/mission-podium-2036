import json
import os
from pathlib import Path
import shutil
import socket
import sqlite3
import subprocess
import sys
import time
from urllib.error import URLError
from urllib.request import urlopen
from uuid import uuid4

import cv2
import numpy as np
import pytest

pytest.importorskip("playwright.sync_api")
from playwright.sync_api import expect, sync_playwright


ROOT = Path(__file__).resolve().parents[1]
HEADERS = {"X-Podium-Request": "1"}


def make_video(path):
    writer = cv2.VideoWriter(str(path), cv2.VideoWriter_fourcc(*"mp4v"), 24, (320, 240))
    assert writer.isOpened()
    for offset in range(144):
        frame = np.zeros((240, 320, 3), dtype=np.uint8)
        cv2.rectangle(frame, (offset, 80), (offset + 30, 160), (255, 255, 255), -1)
        writer.write(frame)
    writer.release()
    return path


def test_coaching_report_from_workspace(tmp_path):
    sample = os.getenv("PODIUM_E2E_RECORDING")
    source = Path(sample) if sample else make_video(tmp_path / "practice.mp4")
    legacy_db = os.getenv("PODIUM_E2E_LEGACY_DB")
    with socket.socket() as listener:
        listener.bind(("127.0.0.1", 0))
        port = listener.getsockname()[1]
    base = f"http://127.0.0.1:{port}"
    child_env = {**os.environ, "DATA_DIR": str(tmp_path), "EMBEDDED_WORKER": "1",
                 "POSE_MODEL": str(ROOT / "models" / "pose_landmarker_lite.task")}
    child_env.pop("DATABASE_URL", None)
    with (tmp_path / "server.log").open("w+", encoding="utf-8") as log:
        server = subprocess.Popen(
            [sys.executable, "-m", "uvicorn", "app.main:app", "--host", "127.0.0.1", "--port", str(port)],
            cwd=ROOT, env=child_env, stdout=log, stderr=log,
        )
        try:
            for _ in range(100):
                try:
                    with urlopen(base + "/api/health", timeout=1):
                        break
                except (URLError, TimeoutError):
                    if server.poll() is not None:
                        break
                    time.sleep(.2)
            else:
                raise AssertionError("Test server timed out")
            assert server.poll() is None, (tmp_path / "server.log").read_text(encoding="utf-8", errors="replace")
            with sync_playwright() as playwright:
                channel = os.getenv("PODIUM_E2E_BROWSER")
                browser = playwright.chromium.launch(channel=channel)
                page = browser.new_page(viewport={"width": 390, "height": 844})
                errors = []
                page.on("pageerror", lambda error: errors.append(str(error)))
                account = page.request.post(base + "/api/register", headers=HEADERS, data={
                    "name": "Technique Test", "email": "test@example.test", "password": "test-password-123",
                    "role": "athlete", "sport": "Football", "region": "Test Region", "adult": True, "consent": True,
                })
                assert account.ok, account.text()
                if legacy_db:
                    with sqlite3.connect(Path(legacy_db).resolve().as_uri() + "?mode=ro", uri=True) as original:
                        saved = original.execute("SELECT result FROM videos WHERE path=?", (source.name,)).fetchone()
                    assert saved, "The requested sample has no saved analysis"
                    variant = json.loads(saved[0]).get("analysis_variant", "source")
                    legacy_id = str(uuid4())
                    dest = tmp_path / "videos" / (legacy_id + source.suffix)
                    shutil.copyfile(source, dest)
                    if variant == "normalized":
                        shutil.copyfile(source.with_suffix(".playback.mp4"), dest.with_suffix(".playback.mp4"))
                    with sqlite3.connect(tmp_path / "podium.db") as isolated:
                        isolated.execute(
                            "INSERT INTO videos (id, owner, sport, title, path, status, result, created, shared) "
                            "VALUES (?, ?, 'Football', 'Previously analysed', ?, 'complete', ?, ?, 0)",
                            (legacy_id, account.json()["id"], dest.name, saved[0], time.time()),
                        )

                page.goto(base + "/")
                expect(page.locator("#upload")).to_be_visible()
                page.locator('[name="title"]').fill("New technique test")
                page.locator('[name="file"]').set_input_files(source)
                page.locator('[name="consent"]').check()
                page.get_by_role("button", name="Upload and analyse").click()
                expect(page.get_by_role("heading", name="Watch and improve")).to_be_visible(timeout=120000)
                expect(page.locator("#pose-overlay,#play-green-example")).to_have_count(0)
                expect(page.get_by_role("button", name="Use this moment")).to_be_enabled()
                page.get_by_role("button", name="Use this moment").click()
                expect(page.get_by_role("heading", name="Try this next")).to_be_visible()
                page.wait_for_function("""() => {
                    const video = document.querySelector('#report-recording');
                    return video.paused && video.currentTime >= 3.9 && video.currentTime <= 4.35;
                }""", timeout=12000)
                with page.expect_download() as download:
                    page.get_by_role("button", name="Save clip").click()
                clip = cv2.VideoCapture(download.value.path())
                try:
                    assert clip.isOpened()
                    duration = clip.get(cv2.CAP_PROP_FRAME_COUNT) / clip.get(cv2.CAP_PROP_FPS)
                    assert 3.8 <= duration <= 4.1
                finally:
                    clip.release()
                page.get_by_role("button", name="Play slowly").click()
                page.wait_for_function("() => document.querySelector('#report-recording').playbackRate === .5")
                page.get_by_role("button", name="Pause at the moment").click()
                page.get_by_role("button", name="Full screen review").click()
                expect(page.get_by_role("button", name="Exit full screen")).to_be_visible()
                page.keyboard.press("Escape")
                expect(page.get_by_role("button", name="Full screen review")).to_be_visible()
                with page.expect_response(lambda response: "/football/en/plant.mp3" in response.url) as audio:
                    page.get_by_role("button", name="Listen to cue").click()
                assert audio.value.ok or audio.value.status == 404
                page.locator("#language").select_option("hi")
                expect(page.get_by_role("heading", name="देखें और सुधारें")).to_be_visible()
                expect(page.get_by_role("heading", name="अगली बार यह आज़माएँ")).to_be_visible()
                page.locator("#language").select_option("en")
                expect(page.get_by_role("heading", name="Watch and improve")).to_be_visible()
                if legacy_db:
                    page.get_by_text("Compare another recording", exact=True).click()
                    page.get_by_label("Second recording").select_option(label="Previously analysed")
                    expect(page.locator(".comparison-recording video")).to_be_visible()
                    page.wait_for_function("() => document.querySelector('.comparison-recording video').readyState >= 1")
                    page.get_by_role("button", name="Back to workspace").click()
                    page.locator("#video-list .card", has_text="Previously analysed").get_by_role("button", name="Open report").click()
                    expect(page.get_by_role("heading", name="Watch and improve")).to_be_visible()
                    expect(page.locator("#pose-overlay,#play-green-example")).to_have_count(0)
                    moment = page.locator("[data-clip]").last
                    expect(moment).to_be_visible()
                    moment.click()
                    page.get_by_role("button", name="Pause at the moment").click()
                    page.wait_for_function("""() => {
                        const video = document.querySelector('#report-recording');
                        return video.paused && !video.seeking && video.currentTime > 14;
                    }""")
                    assert page.locator("#clip-focus").evaluate("""canvas =>
                        canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height)
                            .data.some((value, index) => index % 4 === 3 && value > 0)
                    """)
                    assert page.request.put(base + "/api/me", headers=HEADERS, data={
                        "name": "Technique Test", "sport": "Football", "region": "Test Region",
                        "bio": "", "visible": True,
                    }).ok
                    ids = [item["id"] for item in page.request.get(base + "/api/videos").json()]
                    for recording_id in ids:
                        assert page.request.put(base + f"/api/videos/{recording_id}/share", headers=HEADERS,
                                                data={"shared": True}).ok
                    page.reload()
                    page.locator("#video-list .card", has_text="Previously analysed").get_by_role("button", name="Open report").click()
                    page.get_by_text("Compare another recording", exact=True).click()
                    page.get_by_label("Second recording").select_option(label="New technique test")
                    link = page.get_by_label("Coach review link").input_value()
                    assert link.startswith(base + "/?compare=")
                    viewer = browser.new_page()
                    viewer.goto(link)
                    expect(viewer.locator("#auth")).to_be_visible()
                    scout = viewer.request.post(base + "/api/register", headers=HEADERS, data={
                        "name": "Technique Coach", "email": "coach@example.test", "password": "test-password-123",
                        "role": "scout", "sport": "Football", "region": "Test Region", "adult": True, "consent": True,
                    })
                    assert scout.ok
                    viewer.reload()
                    expect(viewer.get_by_role("heading", name="Unable to load")).to_be_visible()
                    with sqlite3.connect(tmp_path / "podium.db") as isolated:
                        isolated.execute("UPDATE users SET verified=1 WHERE id=?", (scout.json()["id"],))
                    viewer.reload()
                    expect(viewer.locator(".recording-comparison video")).to_have_count(2)
                    assert page.request.put(base + f"/api/videos/{legacy_id}/share", headers=HEADERS,
                                            data={"shared": False}).ok
                    viewer.reload()
                    expect(viewer.get_by_role("heading", name="Unable to load")).to_be_visible()
                assert not errors
                browser.close()
        finally:
            server.terminate()
            server.wait(timeout=20)
