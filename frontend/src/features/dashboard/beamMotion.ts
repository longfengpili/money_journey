// 视口坐标驱动光束、落点与面板反馈；所有临时效果属于同一次筛选。
type Point = { x: number; y: number };
type BeamKind = "capture" | "chart";
const namespace = "http://www.w3.org/2000/svg";
let beamId = 0;

function svgElement<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attributes: Record<string, string | number> = {},
) {
  const element = document.createElementNS(namespace, tag);
  Object.entries(attributes).forEach(([key, value]) =>
    element.setAttribute(key, String(value)),
  );
  return element;
}

export function elementCenter(element: Element): Point {
  const bounds = element.getBoundingClientRect();
  return {
    x: bounds.left + bounds.width / 2,
    y: bounds.top + bounds.height / 2,
  };
}

function curve(from: Point, to: Point, kind: BeamKind) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const distance = Math.hypot(dx, dy) || 1;
  const bend = Math.min(kind === "capture" ? 68 : 110, distance * 0.22);
  const nx = (-dy / distance) * bend;
  const ny = (dx / distance) * bend;
  return `M ${from.x} ${from.y} C ${from.x + dx * 0.28 + nx} ${from.y + dy * 0.28 + ny}, ${from.x + dx * 0.72 + nx} ${from.y + dy * 0.72 + ny}, ${to.x} ${to.y}`;
}

export function createBeamMotion() {
  const nodes = new Set<Element>();
  const animations = new Set<Animation>();
  const running = new Set<() => void>();
  let disposed = false;
  const add = <T extends Element>(node: T): T => {
    node.setAttribute("aria-hidden", "true");
    document.body.append(node);
    nodes.add(node);
    return node;
  };
  const remove = (node: Element) => {
    node.remove();
    nodes.delete(node);
  };
  const animate = (element: Element, frames: Keyframe[], duration: number) => {
    const animation = element.animate(frames, {
      duration,
      easing: "cubic-bezier(.2,.7,.2,1)",
      fill: "forwards",
    });
    animations.add(animation);
    return animation.finished.finally(() => animations.delete(animation));
  };
  const run = (
    duration: number,
    delay: number,
    draw: (elapsed: number) => void,
  ) =>
    new Promise<void>((resolve, reject) => {
      let frame = 0;
      const start = performance.now() + delay;
      const cancel = () => {
        cancelAnimationFrame(frame);
        reject(new DOMException("筛选动效已取消", "AbortError"));
      };
      const tick = (now: number) => {
        if (disposed) return;
        const elapsed = Math.min(duration, Math.max(0, now - start));
        try {
          if (now >= start) draw(elapsed);
        } catch (error) {
          running.delete(cancel);
          reject(error);
          return;
        }
        if (now - start < duration) frame = requestAnimationFrame(tick);
        else {
          running.delete(cancel);
          resolve();
        }
      };
      running.add(cancel);
      frame = requestAnimationFrame(tick);
    });

  const impact = async (
    target: Element,
    kind: BeamKind,
    card?: HTMLElement,
  ) => {
    const point = elementCenter(target);
    const duration = kind === "capture" ? 260 : 340;
    const ring = add(document.createElement("span"));
    ring.className = "dashboard-impact-ripple";
    ring.dataset.kind = kind;
    ring.style.left = `${point.x}px`;
    ring.style.top = `${point.y}px`;
    const effects: Promise<unknown>[] = [
      animate(
        ring,
        [
          { transform: "translate(-50%, -50%) scale(.15)", opacity: 0.95 },
          { transform: "translate(-50%, -50%) scale(1)", opacity: 0 },
        ],
        duration,
      ).finally(() => remove(ring)),
      run(duration, 0, () => {
        const current = elementCenter(target);
        ring.style.left = `${current.x}px`;
        ring.style.top = `${current.y}px`;
      }),
    ];
    if (card) {
      const bounds = card.getBoundingClientRect();
      const border = add(
        svgElement("svg", { class: "dashboard-panel-outline" }),
      );
      border.style.left = `${bounds.left}px`;
      border.style.top = `${bounds.top}px`;
      border.setAttribute("width", String(bounds.width));
      border.setAttribute("height", String(bounds.height));
      const rect = svgElement("rect", {
        x: 1.5,
        y: 1.5,
        width: Math.max(0, bounds.width - 3),
        height: Math.max(0, bounds.height - 3),
        rx: 18,
      });
      border.append(rect);
      const length = rect.getTotalLength();
      rect.style.strokeDasharray = `${length * 0.28} ${length * 0.72}`;
      effects.push(
        animate(
          rect,
          [
            { strokeDashoffset: length, opacity: 0 },
            { opacity: 1, offset: 0.2 },
            { strokeDashoffset: 0, opacity: 0 },
          ],
          340,
        ).finally(() => remove(border)),
      );
      effects.push(
        run(340, 0, () => {
          const current = card.getBoundingClientRect();
          border.style.left = `${current.left}px`;
          border.style.top = `${current.top}px`;
        }),
      );
    }
    await Promise.all(effects);
  };

  return {
    async travel(
      from: Point,
      target: Element,
      options: {
        kind: BeamKind;
        duration: number;
        delay?: number;
        card?: HTMLElement;
        onImpact?: (point: Point) => void;
      },
    ) {
      const { kind, duration, delay = 0, card, onImpact } = options;
      const tailDuration = kind === "chart" ? 320 : 150;
      const layer = add(
        svgElement("svg", {
          class: `dashboard-beam ${kind === "capture" ? "dashboard-inbound-beam" : "dashboard-gold-ray"}`,
          width: innerWidth,
          height: innerHeight,
          viewBox: `0 0 ${innerWidth} ${innerHeight}`,
        }),
      );
      const id = `dashboard-beam-${++beamId}`;
      const defs = svgElement("defs");
      const gradient = svgElement("linearGradient", {
        id,
        gradientUnits: "userSpaceOnUse",
      });
      for (const [offset, color, opacity] of [
        ["0%", "#e9a949", 0],
        ["55%", "#f2bd68", 0.65],
        ["100%", "#fff9e4", 1],
      ] as const)
        gradient.append(
          svgElement("stop", {
            offset,
            "stop-color": color,
            "stop-opacity": opacity,
          }),
        );
      defs.append(gradient);
      const path = svgElement("path", {
        class: "dashboard-beam-path",
        d: curve(from, elementCenter(target), kind),
        fill: "none",
        stroke: `url(#${id})`,
        "stroke-dasharray": "0 100000",
      });
      const head = svgElement("circle", {
        class: "dashboard-beam-head",
        r: kind === "capture" ? 3.5 : 2.5,
        opacity: 0,
      });
      layer.append(defs, path, head);
      let landing: Promise<void> | undefined;
      // 图表拖尾按路径长度保留85%，抵达后整体渐隐，避免减速时尾迹变短。
      const ease = (value: number) =>
        1 - (1 - Math.min(1, Math.max(0, value))) ** 2;
      try {
        await run(duration + tailDuration, delay, (elapsed) => {
          const to = elementCenter(target);
          const d = curve(from, to, kind);
          if (path.getAttribute("d") !== d) path.setAttribute("d", d);
          const length = path.getTotalLength();
          const end = ease(elapsed / duration) * length;
          const start =
            kind === "chart"
              ? Math.max(0, end - length * 0.85)
              : ease((elapsed - tailDuration) / duration) * length;
          const tip = path.getPointAtLength(end);
          const tail = path.getPointAtLength(start);
          path.style.strokeDasharray = `${Math.max(0, end - start)} ${length}`;
          path.style.strokeDashoffset = String(-start);
          gradient.setAttribute("x1", String(tail.x));
          gradient.setAttribute("y1", String(tail.y));
          gradient.setAttribute("x2", String(tip.x));
          gradient.setAttribute("y2", String(tip.y));
          head.setAttribute("cx", String(tip.x));
          head.setAttribute("cy", String(tip.y));
          const fade =
            elapsed <= duration
              ? 1
              : Math.max(0, 1 - (elapsed - duration) / tailDuration);
          if (kind === "chart") layer.style.opacity = String(fade);
          head.setAttribute("opacity", String(kind === "chart" ? 1 : fade));
          if (elapsed >= duration && !landing) {
            onImpact?.(to);
            landing = impact(target, kind, card);
            // 取消时落点反馈可能早于尾迹Promise被拒绝，立即注册处理。
            void landing.catch(() => {});
          }
        });
        await landing;
      } finally {
        remove(layer);
      }
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      running.forEach((cancel) => cancel());
      running.clear();
      animations.forEach((animation) => animation.cancel());
      animations.clear();
      nodes.forEach((node) => node.remove());
      nodes.clear();
    },
  };
}
