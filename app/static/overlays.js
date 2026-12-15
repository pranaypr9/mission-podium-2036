class OverlayRenderer {
  constructor(canvasContext) {
    this.ctx = canvasContext;
  }

  drawCircle(keypoint, options = {}) {
    const { x, y } = keypoint;
    const radius = options.radius || 5;
    const color = options.color || 'red';
    this.ctx.beginPath();
    this.ctx.arc(x, y, radius, 0, Math.PI * 2);
    this.ctx.strokeStyle = color;
    this.ctx.lineWidth = 2;
    this.ctx.stroke();
  }

  drawArrow(from, to, options = {}) {
    const { color = 'blue', width = 2 } = options;
    this.ctx.beginPath();
    this.ctx.moveTo(from.x, from.y);
    this.ctx.lineTo(to.x, to.y);
    this.ctx.strokeStyle = color;
    this.ctx.lineWidth = width;
    this.ctx.stroke();

    // Draw arrowhead
    const angle = Math.atan2(to.y - from.y, to.x - from.x);
    const length = 10;
    this.ctx.beginPath();
    this.ctx.moveTo(to.x, to.y);
    this.ctx.lineTo(
      to.x - length * Math.cos(angle - Math.PI / 6),
      to.y - length * Math.sin(angle - Math.PI / 6)
    );
    this.ctx.lineTo(
      to.x - length * Math.cos(angle + Math.PI / 6),
      to.y - length * Math.sin(angle + Math.PI / 6)
    );
    this.ctx.closePath();
    this.ctx.fillStyle = color;
    this.ctx.fill();
  }

  drawAngleArc(kpA, kpB, kpC, options = {}) {
    const { color = 'green', radius = 30 } = options;
    if (this.calculateAngle(kpA, kpB, kpC) === null) return;
    const start = Math.atan2(kpA.y - kpB.y, kpA.x - kpB.x);
    const end = Math.atan2(kpC.y - kpB.y, kpC.x - kpB.x);

    this.ctx.beginPath();
    this.ctx.arc(
      kpB.x, kpB.y, radius, start, end, Math.sin(end - start) < 0
    );
    this.ctx.strokeStyle = color;
    this.ctx.lineWidth = 2;
    this.ctx.setLineDash([5, 5]); // Dashed line
    this.ctx.stroke();
    this.ctx.setLineDash([]); // Reset line dash
  }

  calculateAngle(kpA, kpB, kpC) {
    const vectorBA = { x: kpA.x - kpB.x, y: kpA.y - kpB.y };
    const vectorBC = { x: kpC.x - kpB.x, y: kpC.y - kpB.y };
    const dotProduct = vectorBA.x * vectorBC.x + vectorBA.y * vectorBC.y;
    const magnitudeBA = Math.sqrt(vectorBA.x ** 2 + vectorBA.y ** 2);
    const magnitudeBC = Math.sqrt(vectorBC.x ** 2 + vectorBC.y ** 2);
    if (!magnitudeBA || !magnitudeBC) return null;
    const cosTheta = dotProduct / (magnitudeBA * magnitudeBC);
    const angle = Math.acos(Math.min(Math.max(cosTheta, -1), 1));
    return angle;
  }

  drawTrajectory(keypoints, options = {}) {
    const { color = 'purple', width = 1 } = options;
    if (keypoints.length < 2) return;

    this.ctx.beginPath();
    this.ctx.moveTo(keypoints[0].x, keypoints[0].y);
    for (let i = 1; i < keypoints.length; i++) {
      this.ctx.lineTo(keypoints[i].x, keypoints[i].y);
    }
    this.ctx.strokeStyle = color;
    this.ctx.lineWidth = width;
    this.ctx.stroke();
  }

  drawLabel(position, text, options = {}) {
    const { color = 'black', font = '12px Arial' } = options;
    this.ctx.font = font;
    this.ctx.fillStyle = color;
    this.ctx.fillText(text, position.x, position.y);
  }

  clear() {
    this.ctx.clearRect(0, 0, this.ctx.canvas.width, this.ctx.canvas.height);
  }
}