// Optional browser adapter. Uploaded recordings use the server's MediaPipe pipeline.
export class MoveNet {
  constructor(variant = 'thunder', detector = null) {
    this.variant = variant;
    this.model = detector;
    this.disposed = false;
  }

  async load() {
    if (this.disposed) throw new Error('MoveNet is disposed');
    if (!this.model?.estimatePoses) throw new Error('No browser MoveNet detector configured');
    return this.model;
  }

  async detect(video) {
    const detector = await this.load();
    const {videoWidth: width, videoHeight: height, currentTime: timestamp} = video;
    if (!width || !height || !Number.isFinite(timestamp)) throw new Error('Video frame unavailable');
    const poses = await detector.estimatePoses(video);
    if (this.disposed) throw new Error('MoveNet is disposed');
    const points = poses?.length === 1 ? poses[0]?.keypoints : null;
    if (!Array.isArray(points) || points.length !== 17) return {keypoints: [], timestamp};
    const keypoints = points.map(point => {
      if (!point || ![point.x, point.y, point.score].every(Number.isFinite)) return null;
      return {x: point.x / width, y: point.y / height, score: point.score};
    });
    return {keypoints, timestamp};
  }

  dispose() {
    this.disposed = true;
    this.model?.dispose?.();
    this.model = null;
  }
}
