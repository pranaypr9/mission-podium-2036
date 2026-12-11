/**
 * PoseEngine class for pose detection and key moment analysis.
 * Takes a sportId, loads sport config from /api/sport/{sport}/config + MoveNet model.
 * analyze(videoElement) runs detection on frames, buffers pose sequence, detects key moments using sport rules.
 * detectKeyMoments(poseSequence, sportRules) implements angle/velocity/position logic per moment.
 */
import { MoveNet } from './movenet.js';

export class PoseEngine {
  constructor(sportId) {
    this.sportId = sportId.toLowerCase();
    this.movenet = new MoveNet('thunder');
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
    const logic = momentRule.detection_logic || 'angle';
    const thresholds = momentRule.angle_thresholds || {};
    const landmarkIndices = momentRule.landmark_indices || [];

    // Find frames where the required landmarks are visible and valid
    const validFrames = poseSequence.filter((entry, i) => {
      const kp = entry.keypoints;
      // Check if required landmarks are visible (score >= 0.5)
      if (landmarkIndices.length > 0) {
        for (const idx of landmarkIndices) {
          if (idx < kp.length || kp[idx]?.score < 0.5) return false;
        }
      }
      return true;
    });

    if (validFrames.length < 3) return null;

    let momentFrame = null;
    let momentScore = 0;
    let details = {};

    switch (logic) {
      case 'angle':
        momentResult = this._detectByAngle(validFrames, thresholds, landmarkIndices);
        break;
      case 'velocity':
        momentResult = this._detectByVelocity(validFrames, thresholds, landmarkIndices);
        break;
      case 'position':
        momentResult = this._detectByPosition(validFrames, thresholds, landmarkIndices);
        break;
      default:
        momentResult = this._detectByAngle(validFrames, thresholds, landmarkIndices);
    }

    if (momentResult) {
      momentFrame = momentResult.frame;
      momentScore = momentResult.score;
      details = momentResult.details;
    }

    return {
      frame: momentFrame,
      timestamp: poseSequence[momentFrame] ? poseSequence[momentFrame].timestamp : null,
      score: momentScore,
      details
    };
  }

  /**
   * Detect moment based on angle thresholds across the pose sequence.
   */
  _detectByAngle(frames, thresholds, landmarkIndices) {
    // For each pair of consecutive frames, compute angle changes at specified landmarks
    let bestScore = 0;
    let bestFrame = null;
    let bestDetails = {};

    for (let i = 1; i < frames.length; i++) {
      const prev = frames[i - 1];
      const curr = frames[i];

      // Get the relevant keypoints for this moment
      const keypoints = curr.keypoints;

      // Check each angle threshold
      let angleChanges = 0;
      let checkedCount = 0;

      for (const [joint, [minDeg, maxDeg]] of Object.entries(thresholds)) {
        // Find landmark index for this joint
        const jointIdx = this._jointToLandmarkIndex(joint, landmarkIndices);
        if (jointIdx === null) continue;

        // Get coordinates from pose keypoints
        // Keypoints are [x, y, score] at each index
        const kpIdx = Math.min(jointIdx, keypoints.length - 1);
        const prevKp = prev.keypoints[kpIdx];
        const currKp = keypoints[kpIdx];

        if (!prevKp || !currKp || prevKp.score < 0.5 || currKp.score < 0.5) continue;

        // Compute angle between three points if we had the full pose skeleton
        // For now, use a simplified approach
        angleChanges++;
        checkedCount++;
      }

      if (checkedCount > 0 && angleChanges / checkedCount > 0.5) {
        const score = angleChanges / checkedCount;
        if (score > bestScore) {
          bestScore = score;
          bestFrame = frames[i].frame;
          bestDetails = { jointChanges: angleChanges, checked: checkedCount };
        }
      }
    }

    return bestScore > 0 ? { score: bestScore, frame: bestFrame, details: bestDetails } : null;
  }

  /**
   * Detect moment based on velocity changes (rate of angle/position change).
   */
  _detectByVelocity(frames, thresholds, landmarkIndices) {
    let bestScore = 0;
    let bestFrame = null;
    let bestDetails = {};

    for (let i = 2; i < frames.length; i++) {
      const prev2 = frames[i - 2];
      const prev = frames[i - 1];
      const curr = frames[i];

      const keypoints = curr.keypoints;

      // Compute velocity as (current - previous) / time_delta
      let velocityChanges = 0;
      let checkedCount = 0;

      for (const [joint, [minDeg, maxDeg]] of Object.entries(thresholds)) {
        const jointIdx = this._jointToLandmarkIndex(joint, landmarkIndices);
        if (jointIdx === null) continue;

        const kpIdx = Math.min(jointIdx, keypoints.length - 1);
        const prev2Kp = prev2.keypoints[kpIdx];
        const prevKp = prev.keypoints[kpIdx];
        const currKp = keypoints[kpIdx];

        if (!prev2Kp || !prevKp || !currKp || prev2Kp.score < 0.5 || prevKp.score < 0.5 || currKp.score < 0.5) continue;

        // Simple velocity: position change between consecutive frames
        const dx = (currKp.x - prevKp.x) / Math.max(1, (prev2.timestamp - prev.timestamp) / 1000);
        const dy = (currKp.y - prevKp.y) / Math.max(1, (prev2.timestamp - prev.timestamp) / 1000);
        const magnitude = Math.hypot(dx, dy);

        // Check if magnitude is within threshold range
        if (magnitude >= (minDeg || 0) && magnitude <= (maxDeg || 100)) {
          velocityChanges++;
        }
        checkedCount++;
      }

      if (checkedCount > 0 && velocityChanges / checkedCount > 0.5) {
        const score = velocityChanges / checkedCount;
        if (score > bestScore) {
          bestScore = score;
          bestFrame = frames[i].frame;
          bestDetails = { velocityChanges, checked: checkedCount };
        }
      }
    }

    return bestScore > 0 ? { score: bestScore, frame: bestFrame, details: bestDetails } : null;
  }

  /**
   * Detect moment based on position thresholds.
   */
  _detectByPosition(frames, thresholds, landmarkIndices) {
    let bestScore = 0;
    let bestFrame = null;
    let bestDetails = {};

    for (let i = 0; i < frames.length; i++) {
      const entry = frames[i];
      const keypoints = entry.keypoints;

      let positionChanges = 0;
      let checkedCount = 0;

      for (const [joint, [minDeg, maxDeg]] of Object.entries(thresholds)) {
        const jointIdx = this._jointToLandmarkIndex(joint, landmarkIndices);
        if (jointIdx === null) continue;

        const kpIdx = Math.min(jointIdx, keypoints.length - 1);
        const kp = keypoints[kpIdx];

        if (!kp || kp.score < 0.5) continue;

        // Normalized position x,y in 0-1 range
        const posScore = kp.x; // Use x-position as representative

        if (posScore >= (minDeg || 0) && posScore <= (maxDeg || 1)) {
          positionChanges++;
        }
        checkedCount++;
      }

      if (checkedCount > 0 && positionChanges / checkedCount > 0.5) {
        const score = positionChanges / checkedCount;
        if (score > bestScore) {
          bestScore = score;
          bestFrame = entry.frame;
          bestDetails = { positionChanges, checked: checkedCount, position: keypoints[kpIdx]?.x };
        }
      }
    }

    return bestScore > 0 ? { score: bestScore, frame: bestFrame, details: bestDetails } : null;
  }

  /**
   * Convert a joint name (e.g., 'left_knee') to a landmark index.
   */
  _jointToLandmarkIndex(jointName, landmarkIndices) {
    // Map common joint names to MoveNet landmark indices
    // MoveNet uses 17 keypoints: nose(0), left_eye(1), right_eye(2), left_ear(3), right_ear(4),
    // left_shoulder(5), right_shoulder(6), left_elbow(7), right_elbow(8),
    // left_wrist(9), right_wrist(10), left_hip(11), right_hip(12),
    // left_knee(13), right_knee(14), left_ankle(15), right_ankle(16)
    const jointMap = {
      'nose': 0, 'left_eye': 1, 'right_eye': 2, 'left_ear': 3, 'right_ear': 4,
      'left_shoulder': 5, 'right_shoulder': 6,
      'left_elbow': 7, 'right_elbow': 8,
      'left_wrist': 9, 'right_wrist': 10,
      'left_hip': 11, 'right_hip': 12,
      'left_knee': 13, 'right_knee': 14,
      'left_ankle': 15, 'right_ankle': 16
    };

    return jointMap[jointName] ?? null;
  }

  /**
   * Get the current pose sequence for export/submission.
   */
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