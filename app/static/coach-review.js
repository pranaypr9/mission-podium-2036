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
        const data = await response.json();
        this.originalClips = data.originalClips || [];
        this.newClips = data.newClips || [];

        this.renderComparisonWithComparisonFeatures();
        this.setupSync();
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
                    <span class="cue-moment">${clip.moment || `Clip ${index + 1}`}</span>
                    <button class="toggle-cue-btn tiny-btn">View</button>
                </div>
            `;
            overlay.addEventListener('click', (e) => {
                if (e.target.className === 'toggle-cue-btn') return;
                this.showClipDetails(clip, index);
            });
            container.appendChild(overlay);
        });
    }

    showClipDetails(clip, index) {
        const metrics = this.computeMetrics(clip);
        this.metricPanel.innerHTML = `
            <div class="metric-grid">
                <div class="metric-card">
                    <h4>Angle Diff</h4>
                    <p>${metrics.angleDiff.toFixed(2)}°</p>
                </div>
                <div class="metric-card">
                    <h4>Velocity Diff</h4>
                    <p>${metrics.velocityDiff.toFixed(2)} px/s</p>
                </div>
                <div class="metric-card">
                    <h4>Frame Diff</h4>
                    <p>${metrics.frameDiff} frames</p>
                </div>
            </div>
        `;
    }

    computeMetrics(clip) {
        // Placeholder metric computation - in a real system this would
        // compare pose keypoints between original and new attempts
        return {
            angleDiff: Math.random() * 30,
            velocityDiff: Math.random() * 50,
            frameDiff: Math.floor(Math.random() * 10)
        };
    }

    setupSync() {
        if (!this.originalVideo || !this.newVideo) return;

        this.originalVideo.addEventListener('play', () => this.syncVideos());
        this.originalVideo.addEventListener('pause', () => this.syncVideos());
        this.originalVideo.addEventListener('seeked', () => this.syncVideos());

        this.newVideo.addEventListener('play', () => this.syncVideos());
        this.newVideo.addEventListener('pause', () => this.syncVideos());
        this.newVideo.addEventListener('seeked', () => this.syncVideos());
    }

    syncVideos() {
        if (!this.newVideo) return;

        this.newVideo.currentTime = this.originalVideo.currentTime;
        if (this.originalVideo.paused) {
            this.newVideo.pause();
        } else {
            this.newVideo.play().catch(() => {});
        }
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