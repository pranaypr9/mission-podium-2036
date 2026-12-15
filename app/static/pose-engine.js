/**
 * PoseEngine class for pose detection and key moment analysis.
 * Takes a sportId, loads sport config from /api/sport/{sport}/config + MoveNet model.
 * analyze(videoElement) runs detection on frames, buffers pose sequence, detects key moments using sport rules.
 * detectKeyMoments(poseSequence, sportRules) matches configured angle bands.
 */
import { MoveNet } from './movenet.js';

export class PoseEngine {
  constructor(sportId, detector = null) {
    this.sportId = sportId.toLowerCase();
    this.movenet = new MoveNet('thunder', detector);
    this.poseSequence = [];
    this.frameCount = 0;
    this.initPromise = null;
    this.disposed = false;
  }

  async init() {
    if (this.initPromise) return this.initPromise;

    // Load sport config
    const configResponse = await fetch(`/api/sport/${this.sportId}/config`);
    if (!configResponse.ok) {
      throw new Error(`Failed to load sport config for ${this.sportId}: ${configResponse.statusText}`);
    }
    this.sportConfig = await configResponse.json();

    // Load MoveNet model
    await this.movenet.load();

    this.initPromise = true;
    return true;
  }

  async analyze(videoElement) {
    if (this.disposed) throw new Error('PoseEngine is disposed');

    const { keypoints, timestamp } = await this.movenet.detect(videoElement);

    // Buffer the pose data with timestamp
    this.poseSequence.push({
      timestamp,
      keypoints,
      aspect: videoElement.videoWidth / videoElement.videoHeight,
      frame: this.frameCount
    });

    this.frameCount++;

    // Keep sequence bounded (last 100 frames ~ 10 seconds at 10fps)
    const maxSequence = 100;
    if (this.poseSequence.length > maxSequence) {
      this.poseSequence = this.poseSequence.slice(-maxSequence);
    }

    return { keypoints, timestamp, sportId: this.sportId };
  }

  /**
   * Detect key moments from the pose sequence using sport rules.
   * @param {Array} poseSequence - Array of {keypoints, timestamp, frame} objects
   * @param {Object} sportRules - Sport rules from /api/sport/{sport}/config key_moments
   * @returns {Array} - Detected key moments with type, timestamp, score, and details
   */
  detectKeyMoments(poseSequence = this.poseSequence, sportRules = this.sportConfig?.key_moments) {
    if (!sportRules || Object.keys(sportRules).length === 0) {
      return [];
    }

    const detectedMoments = [];

    // For each key moment defined in sport rules
    for (const [momentKey, momentRule] of Object.entries(sportRules)) {
      const momentResult = this._detectMomentType(poseSequence, momentKey, momentRule);
      if (momentResult) {
        detectedMoments.push({
          type: momentKey,
          name: momentRule.name,
          description: momentRule.description,
          timestamp: momentResult.timestamp,
          score: momentResult.score,
          landmarkIndices: momentRule.landmark_indices,
          angleThresholds: momentRule.angle_thresholds,
          detectionLogic: momentRule.detection_logic,
          details: momentResult.details
        });
      }
    }

    return detectedMoments;
  }

  /**
   * Internal method to detect a specific moment type from the pose sequence.
   * Implements angle/velocity/position logic per moment based on detection_logic.
   */
  _detectMomentType(poseSequence, momentKey, momentRule) {
    // Landmark presence alone cannot establish a movement or an event.
    const bands = Object.entries(momentRule.angle_thresholds || {});
    if (momentRule.detection_logic !== 'angle' || !bands.length) return null;
    const joints = {
      left_knee: [11,13,15], right_knee: [12,14,16],
      left_elbow: [5,7,9], right_elbow: [6,8,10],
      left_hip: [5,11,13], right_hip: [6,12,14],
      left_shoulder: [7,5,11], right_shoulder: [8,6,12]
    };
    if (bands.some(([name]) => !Object.hasOwn(joints, name))) return null;
    const required = [...(momentRule.landmark_indices || []), ...bands.flatMap(([name]) => joints[name])];
    let best = null;
    for (const {timestamp, keypoints, aspect = 1} of poseSequence) {
      if (!Number.isFinite(timestamp) || !keypoints) continue;
      const visible = required.every(i => {
        const p = keypoints[i];
        return p && [p.x, p.y, p.score].every(Number.isFinite) && p.score >= .5 && p.score <= 1;
      });
      if (!visible) continue;
      const details = {};
      const matches = bands.every(([name, [min, max]]) => {
        const [a,b,c] = joints[name].map(i => keypoints[i]);
        const x = (a.x-b.x)*aspect, y = a.y-b.y;
        const u = (c.x-b.x)*aspect, v = c.y-b.y;
        if (!Math.hypot(x,y) || !Math.hypot(u,v)) return false;
        const angle = Math.atan2(Math.abs(x*v-y*u), x*u+y*v)*180/Math.PI;
        details[name] = angle;
        return angle >= min && angle <= max;
      });
      const score = Math.min(...required.map(i => keypoints[i].score));
      if (matches && (!best || score > best.score)) best = {timestamp, score, details};
    }
    return best;
  }

  getPoseSequence() {
    return this.poseSequence;
  }

  /**
   * Dispose of resources.
   */
  dispose() {
    this.disposed = true;
    this.movenet.dispose();
    this.poseSequence = [];
    this.frameCount = 0;
    this.sportConfig = null;
    this.initPromise = null;
  }
}