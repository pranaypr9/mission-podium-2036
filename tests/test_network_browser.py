import os
import socket
import sqlite3
import subprocess
import sys
import time
from pathlib import Path
from urllib.error import URLError
from urllib.request import urlopen

import pytest

playwright = pytest.importorskip("playwright.sync_api")


@pytest.fixture
def network_server(tmp_path):
    with socket.socket() as listener:
        listener.bind(("127.0.0.1", 0))
        port = listener.getsockname()[1]
    base = f"http://127.0.0.1:{port}"
    env = {**os.environ, "DATA_DIR": str(tmp_path), "EMBEDDED_WORKER": "0"}
    env.pop("DATABASE_URL", None)
    server = subprocess.Popen(
        [sys.executable, "-m", "uvicorn", "app.main:app", "--host", "127.0.0.1", "--port", str(port)],
        cwd=Path(__file__).resolve().parents[1], env=env,
    )
    try:
        for _ in range(100):
            try:
                with urlopen(base + "/api/health", timeout=1):
                    break
            except URLError:
                assert server.poll() is None
                time.sleep(.2)
        else:
            pytest.fail("Test server did not start")
        yield base
    finally:
        server.terminate()
        server.wait(timeout=20)


def test_social_flow(network_server, tmp_path):
    errors = []
    with playwright.sync_playwright() as pw:
        browser = pw.chromium.launch(channel=os.getenv("PODIUM_E2E_BROWSER"))

        def new(name, role='athlete'):
            page = browser.new_page(viewport={'width': 1360, 'height': 920})
            page.on('pageerror', lambda error: errors.append(str(error)))
            result = page.request.post(network_server + '/api/register',
                headers={'X-Podium-Request': '1'},
                data=dict(name=name, email=name.split()[0]+'@example.test', password='test-password-123',
                          role=role, sport='Football', region='Bengaluru', adult=True, consent=True))
            assert result.ok
            if role != 'athlete':
                with sqlite3.connect(tmp_path / 'podium.db') as db:
                    db.execute('UPDATE users SET verified=1 WHERE id=?', (result.json()['id'],))
            page.goto(network_server)
            page.locator('[data-action="social:feed"]').click()
            page.locator('#join-network').click()
            page.wait_for_selector('.composer')
            return page

        def button(page, label):
            page.get_by_role('button', name=label, exact=True).first.click()

        def post(page, text):
            page.locator('.composer summary').click()
            page.locator('#post-form textarea').fill(text)
            page.locator('#post-form [name=consent]').check()
            button(page, 'Publish to network')
            page.get_by_text(text, exact=True).first.wait_for()

        athlete=new('Asha Rao')
        button(athlete, 'Achievements')
        athlete.locator('#post-demo-0').wait_for()
        assert athlete.locator('#filtered .story-art').count() == 5
        athlete.locator('#post-demo-0 [data-more]').click()
        button(athlete, 'Celebrate')
        athlete.get_by_text('Celebrate 1', exact=True).wait_for()
        button(athlete, 'Hide demos')
        athlete.get_by_text('Show demos').wait_for()
        assert not athlete.locator('.story-art').count()
        teammate=new('Dev Singh')
        post(teammate, 'First game back on the pitch. Working on my passing and first touch this week.')
        button(athlete, 'Home')
        athlete.get_by_text('First game back', exact=False).first.wait_for()
        assert not athlete.locator('.story-art').count()
        button(teammate, 'My network')
        button(teammate, 'Connect')
        teammate.get_by_text('Cancel request').wait_for()
        button(athlete, 'My network')
        button(athlete, 'Accept')
        athlete.get_by_text('Disconnect').wait_for()
        button(athlete, 'Home')
        athlete.wait_for_selector('.post')
        button(athlete, 'Like 0')
        athlete.get_by_text('Liked 1').wait_for()
        button(athlete, 'Trending')
        athlete.get_by_text('First game back', exact=False).first.wait_for()
        button(athlete, 'Comment 0')
        athlete.locator('.comments input').fill('Nice work!')
        button(athlete, 'Send')
        athlete.get_by_text('Nice work!', exact=False).first.wait_for()
        button(athlete, 'Repost')
        athlete.get_by_text('Undo repost').wait_for()
        button(athlete, 'Messages')
        button(athlete, 'Dev Singh')
        athlete.locator('[data-kind=message] input').fill('See you at practice')
        button(athlete, 'Send')
        athlete.get_by_text('See you at practice').wait_for()
        button(teammate, 'Notifications')
        button(teammate, 'Open chat')
        teammate.get_by_text('See you at practice').wait_for()
        coach=new('Kiran Das', 'coach')
        button(coach, 'Opportunities')
        coach.get_by_text('Publish an opportunity').wait_for()
        post(coach, 'Weekend football trials')
        button(athlete, 'Opportunities')
        button(athlete, 'Apply with network profile')
        athlete.get_by_text('Withdraw application').wait_for()
        button(coach, 'Refresh')
        coach.get_by_text('Applicants (1)').wait_for()
        button(athlete, 'Home')
        athlete.wait_for_selector('.post')
        for width in [1360, 390, 320]:
            athlete.set_viewport_size({'width':width, 'height':960})
            assert athlete.evaluate('document.documentElement.scrollWidth') == width
        athlete.reload()
        athlete.wait_for_selector('.composer')
        button(athlete, 'Performance Centre')
        athlete.wait_for_selector('#upload')
        button(athlete, 'Home')
        athlete.wait_for_selector('.composer')
        button(athlete, 'Profile')
        athlete.wait_for_selector('.progress-three')
        button(athlete, 'Home')
        athlete.wait_for_selector('.composer')
        athlete.set_viewport_size({'width':1360,'height':920})
        athlete.set_default_timeout(7000)
        coach.set_default_timeout(7000)
        teammate.set_default_timeout(7000)
        button(athlete, 'Talent map')
        athlete.locator('[data-activity=map] select').select_option('Karnataka')
        button(athlete, 'Show me on the map')
        athlete.get_by_text('Leave map and rankings').wait_for()
        button(athlete, 'Challenges')
        button(athlete, 'Join rankings')
        athlete.get_by_text('Leave rankings').wait_for()
        button(athlete, 'Road to 2036')
        athlete.locator('[data-activity=goal] input').fill('First regional meet')
        button(athlete, 'Add milestone')
        button(athlete, 'Complete')
        athlete.get_by_text('✓ Complete',exact=False).first.wait_for()
        button(athlete, 'Communities')
        button(athlete, 'Join')
        athlete.get_by_text('Leave',exact=True).wait_for()
        button(athlete, 'Home')
        button(athlete, 'Save')
        athlete.get_by_text('Unsave',exact=True).first.wait_for()
        button(athlete, 'Saved')
        athlete.locator('.post').first.wait_for()
        button(athlete, 'Passport')
        athlete.get_by_text('Customise passport and share').click()
        button(athlete, 'Create sports CV')
        athlete.locator('.cv').wait_for()
        button(athlete, 'Home')
        athlete.locator('.composer summary').click()
        athlete.locator('#post-form [name=kind]').select_option('Story')
        athlete.locator('#post-form textarea').fill('Today at practice #football')
        athlete.locator('#post-form [name=consent]').check()
        button(athlete, 'Publish to network')
        athlete.locator('.composer:not([open])').wait_for()
        button(teammate, 'Stories')
        teammate.get_by_text('Today at practice',exact=False).first.wait_for()
        button(teammate, '#football')
        teammate.locator('.post').first.wait_for()
        button(coach, 'Opportunities')
        coach.locator('.composer summary').click()
        coach.locator('#post-form [name=kind]').select_option('Tournament')
        coach.locator('#post-form textarea').fill('Interclub Cup')
        coach.locator('#post-form [name=consent]').check()
        button(coach, 'Publish to network')
        coach.locator('[data-activity=schedule] [name=when]').fill('2028-12-01T15:00')
        coach.locator('[data-activity=schedule] [name=body]').fill('Final at main ground')
        button(coach, 'Add match')
        coach.get_by_text('Final at main ground',exact=False).first.wait_for()
        button(athlete, 'Tournaments')
        button(athlete, 'Register for tournament')
        athlete.get_by_text('Cancel registration').wait_for()
        assert not errors
        browser.close()
