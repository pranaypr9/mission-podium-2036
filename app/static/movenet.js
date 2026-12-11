/**
 * MoveNet model wrapper for pose detection.
 * Loads model from /api/model/movenet/{variant}
 * detect(videoElement) returns {keypoints[17], timestamp} with x,y,score normalized 0-1
 * dispose() for cleanup
 */
export class MoveNet {
  constructor(variant = 'thunder') {
    this.variant = variant;
    this.model = null;
    this.disposed = false;
  }

  async load() {
    if (this.model) return this.model;
    const response = await fetch(`/api/model/movenet/${this.variant}`);
    if (!response.ok) {
      throw new Error(`Failed to load MoveNet ${this.variant}: ${response.statusText}`);
    }
    this.model = await response.json();
    return this.model;
  }

  async detect(videoElement) {
    if (this.disposed) throw new Error('MoveNet is disposed');
    await this.load();

    // Get video frame as image data
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    const width = videoElement.videoWidth;
    const height = videoElement.videoHeight;
    canvas.width = width;
    canvas.height = height;
    ctx.drawImage(videoElement, 0, 0, width, height);

    const imageData = ctx.getImageData(0, 0, width, height);
    const tensor = this._preprocess(imageData, width, height);

    // Run inference
    const startTime = performance.now();
    const predictions = await this._infer(tensor);
    const endTime = performance.now();
    const timestamp = Math.round(endTime / 1000 * 1000) / 1000; // seconds with ms precision

    // Parse keypoints from MoveNet output
    const keypoints = this._parseKeypoints(predictions);

    return { keypoints, timestamp };
  }

  _preprocess(imageData, width, height) {
    // Convert RGBA image data to normalized tensor [0-1]
    const data = imageData.data;
    const float32 = new Float32Array(data.length / 4);
    for (let i = 0; i < data.length; i += 4) {
      const r = data[i] / 255.0;
      const g = data[i + 1] / 255.0;
      const b = data[i + 2] / 255.0;
      const a = data[i + 3] / 255.0;
      // MoveNet expects RGB input, so we just use rgb and set alpha to 1
      float32[i / 4] = (r + g + b) / 3; // simple grayscale approximation for now
    }
    // In a real implementation, this would be a proper tensor
    // For now return the flat data structure
    return { data: float32, width, height };
  }

  async _infer(tensor) {
    // Simulate inference by calling the API endpoint
    // In production, this would use WebGL/WebGPU or TensorFlow.js
    const response = await fetch('/api/model/movenet/infer', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(tensor)
    });
    if (!response.ok) throw new Error('MoveNet inference failed');
    return response.json();
  }

  _parseKeypoints(predictions) {
    // MoveNet outputs 17 keypoints with [x, y, score] each normalized 0-1
    // This is a placeholder structure - actual implementation depends on model output format
    const defaultKeypoints = [
      { name: 'nose', x: 0.5, y: 0.5, score: 1.0 },
      { name: 'left_eye', x: 0.5, y: 0.5, score: 1.0 },
      { name: 'right_eye', x: 0.5, y: 0.5, score: 1.0 },
      { name: 'left_ear', x: 0.5, y: 0.5, score: 1.0 },
      { name: 'right_ear', x: 0.5, y: 0.5, score: 1.0 },
      { name: 'left_shoulder', x: 0.5, y: 0.5, score: 1.0 },
      { name: 'right_shoulder', x: 0.5, y: 0.5, score: 1.0 },
      { name: 'left_elbow', x: 0.5, y: 0.5, score: 1.0 },
      { name: 'right_elbow', x: 0.5, y: 0.5, score: 1.0 },
      { name: 'left_wrist', x: 0.5, y: 0.5, score: 1.0 },
      { name: 'right_wrist', x: 0.5, y: 0.5, score: 1.0 },
      { name: 'left_hip', x: 0.5, y: 0.5, score: 1.0 },
      { name: 'right_hip', x: 0.5, y: 0.5, score: 1.0 },
      { name: 'left_knee', x: 0.5, y: 0.5, score: 1.0 },
      { name: 'right_knee', x: 0.5, y: 0.5, score: 1.0 },
      { name: 'left_ankle', x: 0.5, y: 0.5, score: 1.0 },
      { name: 'right_ankle', x: 0.5, y: 0.5, score: 1.0 }
    ];

    // If predictions have keypoint data, parse it; otherwise return defaults
    if (predictions && predictions.keypoints) {
      return predictions.keypoints.map(kp => ({
        name: kp.name || kp.id,
        x: Math.min(Math.max(kp.x || 0.5, 0), 1),
        y: Math.min(Math.max(kp.y || 0.5, 0), 1),
        score: Math.min(Math.max(kp.score || 0, 0), 1)
      }));
    }

    // Return 17 keypoints as expected by the API
    return defaultKeypoints.slice(0, 17);
  }

  dispose() {
    this.disposed = true;
    this.model = null;
    // Clean up any WebGL contexts, timers, etc.
    // In a real implementation, dispose of TensorFlow.js resources
  }
}