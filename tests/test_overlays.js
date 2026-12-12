const CanvasContextMock = () => {
  const calls = [];
  return {
    beginPath: () => calls.push('beginPath'),
    arc: (...args) => calls.push(['arc', args]),
    stroke: () => calls.push('stroke'),
    moveTo: (...args) => calls.push(['moveTo', args]),
    lineTo: (...args) => calls.push(['lineTo', args]),
    strokeStyle: null,
    lineWidth: null,
    setLineDash: (...args) => calls.push(['setLineDash', args]),
    fill: () => calls.push('fill'),
    fillStyle: null,
    font: null,
    fillText: (...args) => calls.push(['fillText', args]),
    clearRect: (...args) => calls.push(['clearRect', args]),
    get calls() { return [...calls]; },
    reset: () => calls.length = 0,
  };
};

describe('OverlayRenderer', () => {
  let ctxMock;
  let renderer;

  beforeEach(() => {
    ctxMock = CanvasContextMock();
    renderer = new OverlayRenderer(ctxMock);
  });

  test('drawCircle calls arc with correct parameters', () => {
    const keypoint = { x: 10, y: 20 };
    renderer.drawCircle(keypoint, { radius: 7, color: 'blue' });
    expect(ctxMock.calls).toContainEqual(['arc', [10, 20, 7, 0, Math.PI * 2]]);
    expect(ctxMock.calls).toContain('stroke');
  });

  test('drawArrow draws line and arrowhead', () => {
    const from = { x: 0, y: 0 };
    const to = { x: 50, y: 50 };
    renderer.drawArrow(from, to);
    expect(ctxMock.calls).toContainEqual(['moveTo', [0, 0]]);
    expect(ctxMock.calls).toContainEqual(['lineTo', [50, 50]]);
    expect(ctxMock.calls).toContain('stroke');
    expect(ctxMock.calls).toContain('fill');
  });

  test('drawAngleArc calculates and draws arc', () => {
    const kpA = { x: 20, y: 0 };
    const kpB = { x: 0, y: 0 };
    const kpC = { x: 0, y: 20 };
    renderer.drawAngleArc(kpA, kpB, kpC);
    const angle = renderer.calculateAngle(kpA, kpB, kpC);
    expect(ctxMock.calls).toContainEqual(['arc', [0, 0, 30, Math.PI - angle/2, Math.PI + angle/2]]);
  });

  test('drawTrajectory connects keypoints', () => {
    const keypoints = [{x:1,y:1}, {x:2,y:2}, {x:3,y:3}];
    renderer.drawTrajectory(keypoints);
    expect(ctxMock.calls).toContainEqual(['moveTo', [1, 1]]);
    expect(ctxMock.calls).toContainEqual(['lineTo', [2, 2]]);
    expect(ctxMock.calls).toContainEqual(['lineTo', [3, 3]]);
  });

  test('drawLabel sets font and fills text', () => {
    const position = { x: 10, y: 20 };
    renderer.drawLabel(position, 'Test', { font: '14px Times' });
    expect(ctxMock.calls).toContainEqual(['fillText', ['Test', 10, 20]]);
  });

  test('clear calls clearRect', () => {
    renderer.clear();
    expect(ctxMock.calls).toContainEqual(['clearRect', [0, 0, undefined, undefined]]);
  });
});