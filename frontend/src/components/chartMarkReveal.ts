import ChartJS, { LineElement } from "chart.js/auto";
import type { Plugin, VisualElement } from "chart.js/auto";

type Position = { x: number; y: number };
type Mark = Position & { draw: () => void };
const activeDraws = new WeakMap<ChartJS, () => void>();

export const chartMarkReveal: Plugin = {
  id: "chart-mark-reveal",
  beforeDatasetsDraw(chart) {
    const draw = activeDraws.get(chart);
    if (draw) {
      draw();
      return false;
    }
  },
};

function getMarks(chart: ChartJS): Mark[] {
  const marks: Mark[] = [];
  const { ctx, chartArea } = chart;
  for (const meta of chart.getSortedVisibleDatasetMetas().reverse()) {
    const line = meta.dataset;
    if (line instanceof LineElement) {
      const baseline = meta.vScale?.getBasePixel() ?? chartArea.bottom;
      for (const segment of line.segments) {
        for (let index = segment.start; index < segment.end; index++) {
          const { x: startX, y: startY } = line.points[index];
          const { x: endX, y: endY } = line.points[index + 1];
          if (
            startX === null ||
            startY === null ||
            endX === null ||
            endY === null
          )
            continue;
          const range = { start: index, end: index + 1, loop: false };
          marks.push({
            x: (startX + endX) / 2,
            y: (startY + endY) / 2,
            draw: () => {
              ctx.beginPath();
              line.pathSegment(ctx, range, {});
              ctx.strokeStyle = line.options.borderColor;
              ctx.lineWidth = line.options.borderWidth;
              ctx.lineCap = "round";
              ctx.stroke();
              if (line.options.fill) {
                ctx.lineTo(endX, baseline);
                ctx.lineTo(startX, baseline);
                ctx.closePath();
                ctx.fillStyle = line.options.backgroundColor;
                ctx.fill();
              }
            },
          });
        }
      }
    }
    for (const element of meta.data) {
      const mark = element as unknown as VisualElement;
      const { x, y } = mark.getCenterPoint();
      if (x === null || y === null) continue;
      marks.push({
        x,
        y,
        draw: () => mark.draw(ctx, chartArea),
      });
    }
  }
  return marks.filter(({ x, y }) => Number.isFinite(x) && Number.isFinite(y));
}

export function lightChartMarks(
  canvas: HTMLCanvasElement,
  point: Position,
  duration: number,
  signal: AbortSignal,
): Promise<void> | undefined {
  const chart = ChartJS.getChart(canvas);
  if (!chart || signal.aborted) return;
  chart.stop();
  const marks = getMarks(chart);
  if (!marks.length) return;
  const box = canvas.getBoundingClientRect();
  const origin = {
    x: ((point.x - box.left) / box.width) * chart.width,
    y: ((point.y - box.top) / box.height) * chart.height,
  };
  const distance = (mark: Mark) =>
    Math.hypot(mark.x - origin.x, mark.y - origin.y);
  const order = [...marks].sort((a, b) => distance(a) - distance(b));
  const fade = marks.length === 1 ? duration : duration * 0.35;
  const delays = new Map(
    order.map((mark, index) => [
      mark,
      ((duration - fade) * index) / Math.max(1, order.length - 1),
    ]),
  );

  return new Promise<void>((resolve, reject) => {
    const start = performance.now();
    let frame = 0;
    let elapsed = 0;
    const { ctx, chartArea } = chart;
    const finish = () => {
      cancelAnimationFrame(frame);
      signal.removeEventListener("abort", finish);
      activeDraws.delete(chart);
      if (chart.canvas) chart.draw();
      resolve();
    };
    activeDraws.set(chart, () => {
      ctx.save();
      try {
        ctx.beginPath();
        ctx.rect(
          chartArea.left,
          chartArea.top,
          chartArea.width,
          chartArea.height,
        );
        ctx.clip();
        for (const mark of marks) {
          const opacity = Math.min(1, (elapsed - delays.get(mark)!) / fade);
          if (opacity <= 0) continue;
          ctx.save();
          try {
            ctx.globalAlpha = opacity;
            mark.draw();
          } finally {
            ctx.restore();
          }
        }
      } finally {
        ctx.restore();
      }
    });
    const tick = (now: number) => {
      try {
        elapsed = now - start;
        if (elapsed >= duration || !chart.canvas) {
          finish();
          return;
        }
        chart.draw();
        frame = requestAnimationFrame(tick);
      } catch (error) {
        // 让页面的统一清理流程恢复图表，避免筛选停在中间状态。
        activeDraws.delete(chart);
        signal.removeEventListener("abort", finish);
        reject(error);
      }
    };
    signal.addEventListener("abort", finish, { once: true });
    tick(start);
  });
}
