// Interpolate two sets of curves to draw the fine lines of each ribbon.
export function drawWave(canvas) {
  const { width, height } = canvas.getBoundingClientRect();
  const ratio = Math.min(2, window.devicePixelRatio);
  canvas.width = width * ratio;
  canvas.height = height * ratio;
  const ctx = canvas.getContext("2d");
  ctx.scale(ratio, ratio);
  const span = Math.max(200, width * 0.38);
  for (const right of [false, true]) {
    ctx.save();
    if (right) {
      ctx.translate(width, 0);
      ctx.scale(-1, 1);
    }
    const tint = ctx.createRadialGradient(0, 300, 0, 0, 300, span * 0.85);
    tint.addColorStop(0, "rgba(255,132,74,.12)");
    tint.addColorStop(1, "rgba(255,146,84,0)");
    ctx.fillStyle = tint;
    ctx.fillRect(0, 0, span, height);
    const gradient = ctx.createLinearGradient(0, 0, span, 0);
    gradient.addColorStop(0, "#ff6746a8");
    gradient.addColorStop(0.38, "#ff765886");
    gradient.addColorStop(0.77, "#ff916727");
    gradient.addColorStop(1, "#ff916700");
    ctx.strokeStyle = gradient;
    ctx.lineWidth = 0.85;
    for (let i = 0; i <= 42; i++) {
      const t = i / 42;
      ctx.beginPath();
      if (right) {
        ctx.moveTo(-1, 147 + 230 * t);
        ctx.bezierCurveTo(span * .28, 38 + t * 270, span * .28, 420 - t * 330, span, 218);
      } else {
        ctx.moveTo(-1, 195 + 245 * t);
        ctx.bezierCurveTo(span * .24, 445 - t * 215, span * .44, 28 + t * 170, span, 265);
      }
      ctx.stroke();
    }
    ctx.restore();
  }
}
