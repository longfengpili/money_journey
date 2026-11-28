type Point = { x: number; y: number };

function swimFrames(
  points: [Point, Point, Point, Point],
  origin: Point,
  facing: number,
  leaping = false,
): Keyframe[] {
  const [from, first, second, to] = points;
  let angle = facing;
  return Array.from({ length: 21 }, (_, index) => {
    const t = index / 20;
    const u = 1 - t;
    const sample = (axis: keyof Point) =>
      u ** 3 * from[axis] +
      3 * u ** 2 * t * first[axis] +
      3 * u * t ** 2 * second[axis] +
      t ** 3 * to[axis];
    const direction = (axis: keyof Point) =>
      u ** 2 * (first[axis] - from[axis]) +
      2 * u * t * (second[axis] - first[axis]) +
      t ** 2 * (to[axis] - second[axis]);
    const tangent =
      (Math.atan2(direction("y"), direction("x")) * 180) / Math.PI;
    angle += ((tangent - angle + 540) % 360) - 180;
    const scale = leaping
      ? 1 + Math.sin(Math.PI * t) * 0.28 - t ** 5 * 0.22
      : 1;
    return {
      transform: `translate(${sample("x") - origin.x}px, ${sample("y") - origin.y}px) rotate(${angle}deg) scale(${scale})`,
      opacity: leaping ? 1 - t ** 6 * 0.65 : 1,
    };
  });
}

export function createFishFlight(fish: SVGGElement, core: DOMRect) {
  const matrix = fish.getScreenCTM();
  const orbit = fish.closest(".dashboard-orbit-spark");
  if (!matrix || !orbit) return;

  const origin = { x: matrix.e, y: matrix.f };
  const center = {
    x: core.left + core.width / 2,
    y: core.top + core.height / 2,
  };
  const bottom = { x: center.x, y: core.bottom };
  const radius = core.height / 2;
  const side = origin.x < center.x ? -1 : 1;
  const angle = (Math.atan2(matrix.b, matrix.a) * 180) / Math.PI;
  const scale = Math.hypot(matrix.a, matrix.b);
  const push = Math.min(
    70,
    Math.hypot(origin.x - bottom.x, origin.y - bottom.y) / 2,
  );
  const departure = {
    x: origin.x + (matrix.a / scale) * push,
    y: origin.y + (matrix.b / scale) * push,
  };
  const approach = {
    x: bottom.x,
    y: bottom.y + radius * 0.45,
  };
  const takeoff = {
    x: bottom.x,
    y: 2 * bottom.y - approach.y,
  };
  const apex = {
    x: center.x - side * radius * 0.5,
    y: center.y + radius * 0.1,
  };
  const swim = swimFrames([origin, departure, approach, bottom], origin, angle);
  const leap = swimFrames([bottom, takeoff, apex, center], origin, -90, true);

  const element = document.createElementNS(fish.namespaceURI, "svg");
  element.setAttribute("class", "dashboard-fish-flight");
  element.setAttribute("viewBox", "-38 -19 76 38");
  element.setAttribute("aria-hidden", "true");
  const sprite = fish.cloneNode(true) as SVGGElement;
  sprite.removeAttribute("transform");
  element.append(sprite);
  const overlay = element as SVGSVGElement;
  overlay.style.width = `${76 * scale}px`;
  overlay.style.height = `${38 * scale}px`;
  overlay.style.left = `${origin.x - 38 * scale}px`;
  overlay.style.top = `${origin.y - 19 * scale}px`;
  orbit.classList.add("is-caught");
  return {
    element: overlay,
    swim,
    leap,
    restore: () => orbit.classList.remove("is-caught"),
  };
}
