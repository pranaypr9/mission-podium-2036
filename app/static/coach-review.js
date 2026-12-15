export class CoachReviewUI {
    constructor(token) {
        this.token = token;
        this.originalVideo = null;
        this.newVideo = null;
        this.originalClips = [];
        this.newClips = [];
        this.showCues = true;
        this.currentAttempt = 'original'; // 'original' or 'new'
    }

    async init() {
        const response = await fetch(`/api/coach-review/${this.token}`);
        if (!response.ok) throw new Error('Review unavailable');
        const data = await response.json();
        this.originalClips = data.originalClips || [];
        this.newClips = data.newClips || [];

        this.renderComparisonWithComparisonFeatures();
    }

    /**
     * Set attempts for dual comparison - old vs new
     * @param {Array} oldClips - Original/previous clips
     * @param {Array} newClips - New/current clips
     */
    setAttempts(oldClips, newClips) {
        this.originalClips = oldClips;
        this.newClips = newClips;
        this.renderComparisonWithComparisonFeatures();
    }

    renderComparisonWithComparisonFeatures() {
        const container = document.getElementById('comparisonContainer');
        container.innerHTML = `
            <div class="comparison-controls">
                <button id="toggleCues" class="control-button">Show Cues</button>
                <button id="switchAttempt" class="control-button">Switch Attempt</button>
            </div>
            <div class="video-container">
                <video id="originalVideo" controls></video>
                <div class="overlays" id="originalOverlays"></div>
            </div>
            <div class="video-container">
                <video id="newVideo" controls></video>
                <div class="overlays" id="newOverlays"></div>
            </div>
            <div class="metric-panel" id="metricPanel">
                <h3>Metric Comparison</h3>
                <div id="metricContent">Select a clip to compare</div>
            </div>
        `;

        this.originalVideo = document.getElementById('originalVideo');
        this.newVideo = document.getElementById('newVideo');
        this.originalOverlays = document.getElementById('originalOverlays');
        this.newOverlays = document.getElementById('newOverlays');
        this.metricPanel = document.getElementById('metricPanel');
        this.toggleCuesBtn = document.getElementById('toggleCues');
        this.switchAttemptBtn = document.getElementById('switchAttempt');

        this.loadClips(this.originalVideo, this.originalClips, this.originalOverlays);
        this.loadClips(this.newVideo, this.newClips, this.newOverlays);

        this.setupSync();
        this.setupEventListeners();
    }

    loadClips(videoElement, clips, overlaysContainer) {
        if (clips.length === 0) return;

        // Clear existing overlays
        if (overlaysContainer) {
            overlaysContainer.innerHTML = '';
        }

        // Add video source
        const source = document.createElement('source');
        source.src = clips[0].url;
        source.type = 'video/mp4';
        videoElement.appendChild(source);
        videoElement.load();

        // Render cue overlays if enabled
        if (this.showCues && overlaysContainer && clips.length > 0) {
            this.renderCueOverlays(overlaysContainer, clips);
        }
    }

    renderCueOverlays(container, clips) {
        clips.forEach((clip, index) => {
            const overlay = document.createElement('div');
            overlay.className = 'cue-overlay';
            overlay.dataset.clipIndex = index;
            overlay.innerHTML = `
                <div class="cue-info">
                    <span class="cue-moment"></span>
                    <button type="button" class="toggle-cue-btn tiny-btn">View</button>
                </div>
            `;
            overlay.querySelector('.cue-moment').textContent = clip.moment || 'Clip ' + (index + 1);
            overlay.addEventListener('click', () => this.showClipDetails(clip, index));
            container.appendChild(overlay);
        });
    }

    showClipDetails(clip, index) {
        const metrics = this.computeMetrics(clip);
        const grid = document.createElement('div');
        grid.className = 'metric-grid';
        for (const [label, value, unit] of [
            ['Angle Diff', metrics.angleDiff, ' degrees'],
            ['Velocity Diff', metrics.velocityDiff, ' px/s'],
            ['Frame Diff', metrics.frameDiff, ' frames'],
        ]) {
            const card = document.createElement('div');
            card.className = 'metric-card';
            const heading = document.createElement('h4');
            heading.textContent = label;
            const detail = document.createElement('p');
            detail.textContent = value === null ? 'Unavailable' : value + unit;
            card.append(heading, detail);
            grid.append(card);
        }
        this.metricPanel.replaceChildren(grid);
    }

    computeMetrics(clip) {
        // Only display measured differences supplied for this clip.
        const {angleDiff, velocityDiff, frameDiff} = clip.metrics || {};
        return {
            angleDiff: Number.isFinite(angleDiff) ? Number(angleDiff.toFixed(2)) : null,
            velocityDiff: Number.isFinite(velocityDiff) ? Number(velocityDiff.toFixed(2)) : null,
            frameDiff: Number.isInteger(frameDiff) ? frameDiff : null,
        };
    }

    setupSync() {
        if (!this.originalVideo || !this.newVideo) return;

        for (const source of [this.originalVideo, this.newVideo]) {
            for (const event of ['play', 'pause', 'seeked']) {
                source.addEventListener(event, () => this.syncVideos(source, event));
            }
        }
    }

    syncVideos(source = this.originalVideo, event = 'play') {
        const target = source === this.originalVideo ? this.newVideo : this.originalVideo;
        if (!source || !target) return;
        const time = Math.min(source.currentTime, target.duration || Infinity);
        if (Math.abs(target.currentTime - time) > .05) target.currentTime = time;
        if (event === 'seeked') return;
        if (source.paused) target.pause();
        else if (target.paused && time < target.duration) target.play().catch(() => {});
    }

    setupEventListeners() {
        // Toggle cues show/hide
        if (this.toggleCuesBtn) {
            this.toggleCuesBtn.addEventListener('click', () => {
                this.showCues = !this.showCues;
                this.toggleCuesBtn.textContent = this.showCues ? 'Hide Cues' : 'Show Cues';
                this.renderComparisonWithComparisonFeatures();
            });
        }

        // Switch between original and new attempt
        if (this.switchAttemptBtn) {
            this.switchAttemptBtn.addEventListener('click', () => {
                this.currentAttempt = this.currentAttempt === 'original' ? 'new' : 'original';
                this.switchAttemptBtn.textContent = `Switch to ${this.currentAttempt === 'original' ? 'Original' : 'New'} Attempt`;
                this.renderComparisonWithComparisonFeatures();
            });
        }
    }
}