from playwright.sync_api import sync_playwright
import os


def test_full_flow():
    with sync_playwright() as p:
        browser = p.chromium.launch()
        page = browser.new_page()
        page.goto("http://localhost:8000/cue-review.html")

        # Upload test football kick video
        upload_input = page.query_selector("input[type='file']")
        test_video = os.path.join(os.path.dirname(__file__), "..", "test-data", "football-kick.mp4")
        upload_input.set_input_files(test_video)

        # Wait for analysis to complete and clip cards appear
        page.wait_for_selector(".cue-card", timeout=30000)

        # Verify 3-4 clip cards appear with overlays
        cards = page.query_selector_all(".cue-card")
        assert 3 <= len(cards) <= 4, f"Expected 3-4 cue cards, got {len(cards)}"

        # Click voice cue - verify audio plays
        page.click(".btn-voice")
        # Verify audio element exists and has duration
        audio = page.query_selector("audio")
        assert audio is not None, "Audio element not found after voice cue click"
        assert audio.get_attribute("duration") != "", "Audio has no duration"

        # Switch language - verify cues change language
        page.click(".lang-selector .hi")  # Switch to Hindi
        moment_label = page.inner_text(".moment-label")
        assert "पाद स्थल" in moment_label or "plant" in moment_label.lower(), \
            f"Expected Hindi label, got: {moment_label}"

        # Generate coach review link - verify opens comparison page
        page.click("#generateLink")
        coach_link = page.inner_text("#coachLink")
        assert coach_link.startswith("http") or coach_link.startswith("/"), \
            f"Expected valid coach link, got: {coach_link}"

        # Open coach review in new page
        new_page = browser.new_page()
        new_page.goto(coach_link)
        new_page.wait_for_selector("#comparisonContainer")
        assert new_page.query_selector("#originalVideo"), "Original video not found in coach review"
        assert new_page.query_selector("#newVideo"), "New video not found in coach review"

        # Test offline mode (network throttling)
        browser.close()

        # Re-launch with offline throttling
        browser = p.chromium.launch()
        context = browser.new_context(
            viewport={"width": 375, "height": 667},
            offline=True
        )
        page = context.new_page()
        page.goto("http://localhost:8000/cue-review.html")

        # Upload test video in offline mode
        upload_input = page.query_selector("input[type='file']")
        upload_input.set_input_files(test_video)

        # Should still be able to upload and start analysis
        page.wait_for_selector(".cue-card", timeout=30000)

        # Verify clip cards appear even in offline mode
        cards = page.query_selector_all(".cue-card")
        assert len(cards) >= 3, f"Expected at least 3 cue cards in offline mode, got {len(cards)}"

        # Click voice cue - should still work
        page.click(".btn-voice")
        audio = page.query_selector("audio")
        assert audio is not None, "Audio element not found in offline mode"

        # Switch language in offline mode
        page.click(".lang-selector .ta")  # Switch to Tamil
        moment_label = page.inner_text(".moment-label")
        assert moment_label, "No moment label found in offline mode"

        context.close()
        browser.close()