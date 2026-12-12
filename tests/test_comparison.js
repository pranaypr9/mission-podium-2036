import { CoachReviewUI } from '../app/static/coach-review.js';
import { AttemptStorage } from '../app/static/storage.js';

describe('CoachReviewUI - Comparison Features', () => {
    let container;
    let coachReview;
    let mockClips = [
        { url: 'clip1.mp4', moment: 'kickoff' },
        { url: 'clip2.mp4', moment: 'tackle' }
    ];

    beforeEach(() => {
        container = document.createElement('div');
        container.id = 'comparisonContainer';
        document.body.appendChild(container);

        coachReview = new CoachReviewUI('test-token');
        coachReview.setAttempts(mockClips, mockClips);
    });

    afterEach(() => {
        document.body.removeChild(container);
    });

    test('Videos play/pause/seek in sync', async () => {
        await coachReview.init();
        const originalVideo = document.getElementById('originalVideo');
        const newVideo = document.getElementById('newVideo');

        // Wait for videos to load
        await new Promise(resolve => originalVideo.addEventListener('loadedmetadata', resolve));
        await new Promise(resolve => newVideo.addEventListener('loadedmetadata', resolve));

        // Play both videos
        originalVideo.play();
        await new Promise(resolve => setTimeout(resolve, 100));

        expect(originalVideo.paused).toBe(false);
        expect(newVideo.paused).toBe(false);

        // Pause original
        originalVideo.pause();
        await new Promise(resolve => setTimeout(resolve, 100));

        expect(originalVideo.paused).toBe(true);
        expect(newVideo.paused).toBe(true);

        // Seek to 1 second
        originalVideo.currentTime = 1;
        await new Promise(resolve => setTimeout(resolve, 100));

        expect(Math.abs(originalVideo.currentTime - newVideo.currentTime) < 0.5)
            .toBe(true);
    });

    test('Overlay toggle works', async () => {
        await coachReview.init();
        const toggleBtn = document.getElementById('toggleCues');
        const overlays = document.querySelectorAll('.cue-overlay');

        expect(overlays.length).toBeGreaterThan(0);
        toggleBtn.click();
        expect(overlays.length).toBe(0);
        toggleBtn.click();
        expect(document.querySelectorAll('.cue-overlay').length).toBeGreaterThan(0);
    });

    test('Metric panel updates on attempt switch', async () => {
        await coachReview.init();
        const switchBtn = document.getElementById('switchAttempt');
        const metricPanel = document.getElementById('metricPanel');

        // Initial state (original)
        expect(metricPanel.textContent).toContain('Select a clip');

        // Switch to new attempt
        switchBtn.click();
        // Click first overlay
        const overlay = document.querySelector('.cue-overlay');
        overlay.click();
        expect(metricPanel.textContent).toContain('Metric Comparison');
    });
});

describe('AttemptStorage', () => {
    let storage;
    const athleteId = 'athlete-1';
    const sport = 'football';
    const clips = [{ url: 'test.mp4' }];

    beforeEach(() => {
        storage = new AttemptStorage();
    });

    test('Store and retrieve attempts', () => {
        storage.storeAttempt({ athleteId, sport, clips });
        const attempts = storage.getAttempts(athleteId, sport);
        expect(attempts.length).toBe(1);
        expect(attempts[0].clips).toEqual(clips);
    });

    test('Get latest attempt', () => {
        storage.storeAttempt({ athleteId, sport, clips });
        storage.storeAttempt({ athleteId, sport, clips: [{ url: 'new.mp4' }] });
        const latest = storage.getLatestAttempt(athleteId, sport);
        expect(latest.clips[0].url).toBe('new.mp4');
    });

    test('Remove attempt', () => {
        storage.storeAttempt({ athleteId, sport, clips });
        storage.storeAttempt({ athleteId, sport, clips });
        const removed = storage.removeAttempt(athleteId, sport, 0);
        expect(removed.clips).toEqual(clips);
        expect(storage.getAttempts(athleteId, sport).length).toBe(1);
    });
});