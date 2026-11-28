import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";

type Actor = { id: number; username: string; password: string };
const fixturePath = process.env.MJ_E2E_CREDENTIALS;
const fixtures: Record<string, Actor> = fixturePath
  ? JSON.parse(readFileSync(fixturePath, "utf8"))
  : {};

test.beforeEach(async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  (page as unknown as { runtimeErrors: string[] }).runtimeErrors = errors;
});
test.afterEach(async ({ page }) => {
  expect(
    (page as unknown as { runtimeErrors: string[] }).runtimeErrors,
  ).toEqual([]);
});

async function signIn(page: import("@playwright/test").Page, actor: Actor) {
  await page.goto("/app/login");
  await page.getByLabel("用户名", { exact: true }).fill(actor.username);
  await page.getByLabel("密码", { exact: true }).fill(actor.password);
  await page.getByRole("button", { name: "登录", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "家庭资金总览" }),
  ).toBeVisible();
}

test("游客总览、图表与手机导航可用", async ({ page }) => {
  await page.goto("/app/");
  await expect(page).toHaveURL(/\/app\/$/);
  await expect(page.locator(".app-layout.glass-shell")).toBeVisible();
  await expect(page.getByRole("heading", { name: "资金罗盘" })).toBeVisible();
  await expect(page.locator(".dashboard-hero-side")).toContainText(
    "最近到期月",
  );
  await expect(page.getByLabel("筛选状态")).toHaveValue("ACTIVE");
  const navigation = page.getByRole("navigation", { name: "主要导航" });
  expect(await navigation.getByRole("link").allTextContents()).toEqual([
    "资金计算器",
    "资金总览",
  ]);
  await expect(page.locator(".dashboard .page-title")).toContainText(
    "演示数据",
  );
  await expect(
    page.getByRole("link", { name: "登录查看真实资产" }),
  ).toHaveAttribute("href", "/app/login");
  await page.getByRole("link", { name: "登录查看真实资产" }).click();
  await expect(
    page.getByRole("heading", { name: "登录家庭资金空间" }),
  ).toBeVisible();
  await page.goBack();
  await expect(
    page.getByRole("heading", { name: "家庭资金总览" }),
  ).toBeVisible();
  await expect(page.getByText("¥1,280,000.00", { exact: true })).toBeVisible();
  const halo = page.getByRole("region", { name: "资金光环" });
  await expect(halo.getByText("¥1,280,000.00", { exact: true })).toBeVisible();
  await expect(halo.getByRole("group", { name: "类别选项" })).toBeVisible();
  await expect(page.getByRole("img", { name: "银行资金分布" })).toBeVisible();
  await expect(page.getByRole("img", { name: "成员资产结构" })).toBeVisible();
  await page.locator(".dashboard-charts").scrollIntoViewIfNeeded();
  await expect(page.locator(".dashboard-chart-card").first()).toHaveCSS(
    "opacity",
    "1",
  );
  await expect(page.locator(".dashboard-chart-card .chart").first()).toHaveCSS(
    "opacity",
    "1",
  );
  await expect(
    page.getByRole("img", { name: "未来半年到期金额" }),
  ).toBeVisible();
  await expect(
    page.getByRole("table", { name: "未来半年到期明细" }),
  ).toBeVisible();
  const maturityTop = (await page.locator("#dashboard-maturity").boundingBox())!
    .y;
  expect(maturityTop).toBeLessThan(
    (await page.locator(".dashboard-charts").boundingBox())!.y,
  );
  await expect(
    page.getByRole("heading", { name: "资金快照历史趋势" }),
  ).toHaveCount(0);
  await page.screenshot({
    path: test.info().outputPath("dashboard-desktop.png"),
    fullPage: true,
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator(".dashboard-maturity-details")).not.toHaveAttribute(
    "open",
    "",
  );
  await page.locator(".dashboard-maturity").scrollIntoViewIfNeeded();
  await expect(page.locator(".dashboard-maturity")).toHaveClass(/is-visible/);
  await expect
    .poll(() =>
      page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
    )
    .toBeTruthy();
  await expect
    .poll(() =>
      page
        .locator(".dashboard canvas")
        .evaluateAll((canvases) =>
          Math.max(
            ...canvases.map((canvas) =>
              Math.abs(
                (canvas as HTMLCanvasElement).width / devicePixelRatio -
                  canvas.getBoundingClientRect().width,
              ),
            ),
          ),
        ),
    )
    .toBeLessThan(2);
  await page.screenshot({
    path: test.info().outputPath("dashboard-mobile.png"),
    fullPage: true,
  });
  await page.getByRole("button", { name: "切换导航" }).click();
  await page.getByRole("link", { name: "资金计算器", exact: true }).click();
  await expect(page.getByRole("heading", { name: "资金计算器" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "基本参数" })).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
  ).toBeTruthy();
  await page.screenshot({
    path: test.info().outputPath("calculator-mobile.png"),
    fullPage: true,
  });
});

test("资金光环分类可筛选并恢复全量资产", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/app/");
  const halo = page.getByRole("region", { name: "资金光环" });
  const core = halo.locator(".dashboard-orbit-core");
  const savings = halo.getByRole("button", { name: /聚焦储蓄存款/ });
  await savings.click();
  await expect(page).toHaveURL(/category=SAVINGS/);
  await expect(savings).toHaveAttribute("aria-pressed", "true");
  await expect(core.getByText("储蓄存款总额", { exact: true })).toBeVisible();
  await expect(
    core.getByText("占家庭资产 53.13%", { exact: true }),
  ).toBeVisible();
  await expect(halo.getByText("¥680,000.00", { exact: true })).toBeVisible();
  await expect(page.locator(".dashboard .page-title")).toContainText(
    "演示数据 · 储蓄存款",
  );
  await expect(page.locator(".dashboard-structure")).not.toContainText(
    "¥600,000.00",
  );
  await expect(page.getByRole("button", { name: "清除筛选" })).toBeVisible();
  await expect(page.getByText("当前演示筛选下无可用到期数据")).toBeVisible();
  await expect(halo.getByRole("group", { name: "类别选项" })).toBeVisible();
  await expect(halo.getByRole("button", { name: /聚焦基金/ })).toBeVisible();
  await savings.click();
  await expect(page).not.toHaveURL(/category=/);
  await expect(core.getByText("家庭资产总额", { exact: true })).toBeVisible();
  await expect(halo.getByText("¥1,280,000.00", { exact: true })).toBeVisible();
  await savings.click();
  await page.getByRole("button", { name: "清除筛选" }).click();
  await expect(page).not.toHaveURL(/category=/);
  await expect(core.getByText("¥1,280,000.00", { exact: true })).toBeVisible();
});

test("罗盘三圈连续，小金鱼沿外圈游动，默认显示类别虚线标签", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/app/");
  const dial = page.locator(".dashboard-compass-stage");
  const labels = page.getByRole("group", { name: "类别选项" });
  const rotor = dial.locator(".dashboard-orbit-spark");
  await expect(rotor).toHaveCSS("animation-name", "cockpit-turn");
  await expect(rotor).toHaveCSS("animation-duration", "14s");
  const fish = rotor.locator(".dashboard-compass-goldfish");
  const fin = fish.locator(".dashboard-compass-fish-fin");
  const sheen = fish.locator(".dashboard-compass-fish-sheen");
  await expect(fin).toHaveCSS("animation-name", "compass-fin-drift");
  await expect(sheen).toHaveCSS("animation-name", "compass-scale-shimmer");
  const bubbles = rotor.locator(".dashboard-compass-fish-bubble");
  await expect(bubbles).toHaveCount(0);
  const fishScale = await fish.evaluate((element: SVGGElement) => {
    const matrix = element.getScreenCTM()!;
    return (
      (Math.hypot(matrix.a, matrix.b) * 360) /
      element.ownerSVGElement!.getBoundingClientRect().width
    );
  });
  expect(fishScale).toBeGreaterThan(1.15);
  await expect(fish).toBeVisible();
  await expect(fish.locator(".dashboard-compass-fish-tail")).toHaveCSS(
    "animation-name",
    "compass-tail-swim",
  );
  await expect(dial.locator(".dashboard-compass-segment").first()).toHaveCSS(
    "stroke",
    "rgba(0, 0, 0, 0)",
  );
  await expect(page.locator(".dashboard-compass-leader")).toHaveCount(4);
  await expect(page.locator("line.dashboard-compass-leader")).toHaveCount(4);
  await expect(page.getByRole("group", { name: "罗盘维度" })).toHaveCount(0);
  const desktopWidth = (await dial.boundingBox())!.width;
  await page.setViewportSize({ width: 390, height: 700 });
  await expect
    .poll(async () => (await dial.boundingBox())!.width)
    .toBeLessThan(desktopWidth);
  const dialBox = (await dial.boundingBox())!;
  const balanceFit = await dial
    .locator(".dashboard-orbit-core strong")
    .evaluate((balance) => {
      const text = document.createRange();
      text.selectNodeContents(balance);
      return {
        font: parseFloat(getComputedStyle(balance).fontSize),
        fits:
          text.getBoundingClientRect().width <=
          balance.parentElement!.clientWidth,
      };
    });
  expect(balanceFit.font).toBeGreaterThanOrEqual(12.5);
  expect(balanceFit.fits).toBe(true);
  for (const label of await labels.getByRole("button").all()) {
    const box = (await label.boundingBox())!;
    expect(
      box.x + box.width <= dialBox.x || box.x >= dialBox.x + dialBox.width,
    ).toBeTruthy();
  }
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(rotor).toHaveCSS("animation-name", "none");
  await expect(fin).toHaveCSS("animation-name", "none");
  await expect(sheen).toHaveCSS("animation-name", "none");
  await expect(fish.locator(".dashboard-compass-fish-tail")).toHaveCSS(
    "animation-name",
    "none",
  );
});

async function firstCompassSector(
  page: import("@playwright/test").Page,
  ring: string,
  radius: number,
) {
  const dial = page.locator(".dashboard-compass-stage svg");
  await dial.scrollIntoViewIfNeeded();
  const box = (await dial.boundingBox())!;
  const segments = await dial
    .locator(`[data-compass-ring="${ring}"] .dashboard-compass-segment`)
    .count();
  const angle = Math.PI * (1 / segments - 0.5);
  return {
    x: box.x + ((180 + radius * Math.cos(angle)) / 360) * box.width,
    y: box.y + ((180 + radius * Math.sin(angle)) / 360) * box.height,
  };
}

test("悬停预览罗盘圈层，点击后常驻，取消筛选后保留该圈标签", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/app/");
  const halo = page.getByRole("region", { name: "资金光环" });
  const showRing = async (name: string, ring: string, radius: number) => {
    const { x, y } = await firstCompassSector(page, ring, radius);
    await page.mouse.move(x, y);
    await expect(
      halo.getByRole("group", { name: `${name}选项` }),
    ).toBeVisible();
  };
  await expect(halo.getByRole("group", { name: "类别选项" })).toBeVisible();
  await showRing("银行", "bank", 136);
  await expect(halo.locator('[data-compass-ring="bank"]')).toHaveAttribute(
    "data-preview",
    "true",
  );
  await expect(halo.locator(".dashboard-orbit-core strong")).toHaveText(
    "¥1,280,000.00",
  );
  await page.mouse.move(0, 0);
  await expect(halo.getByRole("group", { name: "类别选项" })).toBeVisible();
  await showRing("银行", "bank", 136);
  const bank = halo.getByRole("button", { name: /聚焦工商银行/ });
  await bank.hover();
  await bank.click();
  await expect(page).toHaveURL(/bank=/);
  await expect(bank).toHaveCSS("background-color", "rgb(34, 59, 104)");
  await expect(halo.locator(".dashboard-compass-leader.is-selected")).toHaveCSS(
    "stroke-width",
    "2px",
  );
  await showRing("成员", "member", 163);
  await expect(halo.locator(".dashboard-orbit-core strong")).toHaveText(
    "¥420,000.00",
  );
  await page.mouse.move(0, 0);
  await expect(bank).toBeVisible();
  await bank.click();
  await expect(page).not.toHaveURL(/bank=/);
  await page.mouse.move(0, 0);
  await expect(bank).toBeVisible();
});

test.describe("触屏罗盘", () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 700 } });

  test("轻点扇区筛选并显示该圈标签，再点取消并保留标签", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/app/");
    const { x, y } = await firstCompassSector(page, "bank", 136);
    await page.touchscreen.tap(x, y);
    await expect(page).toHaveURL(/bank=/);
    await expect(page.getByRole("group", { name: "银行选项" })).toBeVisible();
    await page.touchscreen.tap(x, y);
    await expect(page).not.toHaveURL(/bank=/);
    await expect(page.getByRole("group", { name: "银行选项" })).toBeVisible();
  });
});

test("三圈罗盘按成员、银行和类别单独筛选", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/app/");
  const halo = page.getByRole("region", { name: "资金光环" });
  const total = halo.locator(".dashboard-orbit-core strong");
  await expect(halo.locator("[data-compass-ring]")).toHaveCount(3);
  for (const ring of await halo.locator("[data-compass-ring]").all()) {
    const lengths = await ring
      .locator(".dashboard-compass-segment")
      .evaluateAll((segments) =>
        segments.map((segment) => segment.getAttribute("stroke-dasharray")),
      );
    expect(lengths.length).toBeGreaterThan(1);
    expect(new Set(lengths).size).toBe(1);
  }
  await expect(
    halo.getByRole("button", { name: "聚焦储蓄存款，占比53%" }),
  ).toBeVisible();
  await expect(
    halo.getByRole("button", { name: "聚焦基金，占比8%" }),
  ).toBeVisible();
  await halo.getByRole("button", { name: "显示成员标签" }).press("Enter");
  await halo.getByRole("button", { name: /聚焦张三/ }).click();
  await expect(total).toHaveText("¥580,000.00");
  await page.getByText("筛选资产视图", { exact: true }).click();
  const ownerFilter = page.getByLabel("筛选所有者");
  await expect(ownerFilter).toHaveValue("legacy:zhangsan");
  await ownerFilter.selectOption("");
  await expect(total).toHaveText("¥1,280,000.00");
  await halo.getByRole("button", { name: /聚焦张三/ }).click();
  await halo.getByRole("button", { name: "显示银行标签" }).press("Enter");
  const bank = halo.getByRole("button", { name: /聚焦工商银行/ });
  await bank.click();
  await expect(total).toHaveText("¥420,000.00");
  await expect(page).not.toHaveURL(/legacy_owner=/);
  await bank.click();
  await expect(total).toHaveText("¥1,280,000.00");
  await halo.getByRole("button", { name: "显示类别标签" }).press("Enter");
  await halo.getByRole("button", { name: /聚焦基金/ }).click();
  await expect(total).toHaveText("¥100,000.00");
});

test("罗盘中心金额随光点飞行变化", async ({ page }) => {
  await page.goto("/app/");
  const total = page.locator(".dashboard-orbit-core strong");
  const savings = page
    .getByRole("region", { name: "资金光环" })
    .getByRole("button", { name: /聚焦储蓄存款/ });
  await savings.click();
  await page.waitForFunction(() => {
    const coin = document.querySelector(".dashboard-filter-coin.is-morphing");
    const value = Number(
      document
        .querySelector(".dashboard-orbit-core strong")
        ?.textContent?.replace(/[^\d.]/g, ""),
    );
    return coin && value > 680000 && value < 1280000;
  });
  await expect(
    page.locator(".dashboard-filter-coin.is-descending"),
  ).toBeVisible();
  await expect(total).toHaveText("¥680,000.00");
  await expect(page.locator(".dashboard-filter-coin")).toHaveCount(0);
  await savings.click();
  await page.waitForFunction(() => {
    const coin = document.querySelector(".dashboard-filter-coin.is-morphing");
    const value = Number(
      document
        .querySelector(".dashboard-orbit-core strong")
        ?.textContent?.replace(/[^\d.]/g, ""),
    );
    return coin && value > 680000 && value < 1280000;
  });
  await expect(
    page.locator(".dashboard-filter-coin.is-descending"),
  ).toBeVisible();
  await expect(total).toHaveText("¥1,280,000.00");
});

test("点击外圈扇区，光线从成员圈出发，返回时取消动效", async ({ page }) => {
  await page.goto("/app/");
  const { x, y } = await firstCompassSector(page, "member", 163);
  await page.mouse.click(x, y);
  const beam = page.locator(".dashboard-inbound-beam .dashboard-beam-path");
  const miss = await beam.evaluate(
    (element, start) => {
      const path = element as SVGPathElement;
      const actual = path.getPointAtLength(0);
      return Math.hypot(actual.x - start.x, actual.y - start.y);
    },
    { x, y },
  );
  expect(miss).toBeLessThan(3);
  await expect(page.locator('[data-compass-ring="member"]')).toHaveCSS(
    "outline-style",
    "none",
  );
  await expect(page).toHaveURL(/legacy_owner=zhangsan/);
  await expect(page.locator(".dashboard-orbit-core strong")).toHaveText(
    "¥580,000.00",
  );
  await page.goBack();
  await expect(
    page.locator(
      ".dashboard-filter-coin, .dashboard-beam, .dashboard-fish-flight",
    ),
  ).toHaveCount(0);
  await expect(page.locator(".dashboard-orbit-core strong")).toHaveText(
    "¥1,280,000.00",
  );
  await page.goForward();
  await expect(page.getByRole("group", { name: "成员选项" })).toBeVisible();
});

test("金币内容随类别筛选与恢复全量切换", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 2000 });
  await page.goto("/app/");
  const savings = page
    .getByRole("region", { name: "资金光环" })
    .getByRole("button", { name: /聚焦储蓄存款/ });
  const coin = page.locator(".dashboard-filter-coin");
  await savings.scrollIntoViewIfNeeded();
  const source = (await savings.boundingBox())!;
  await savings.click();
  const incomingBeam = page.locator(".dashboard-inbound-beam");
  await expect(incomingBeam).toBeVisible();
  await expect(coin).toHaveCount(0);
  const beamMiss = await page.evaluate((label) => {
    const path = document.querySelector<SVGPathElement>(
      ".dashboard-inbound-beam .dashboard-beam-path",
    )!;
    const fish = document.querySelector(".dashboard-compass-goldfish")!;
    const start = path.getPointAtLength(0);
    const end = path.getPointAtLength(path.getTotalLength());
    const target = fish.getBoundingClientRect();
    return {
      curve: path.getAttribute("d"),
      sourceDistance: Math.hypot(
        start.x - label.x - label.width / 2,
        start.y - label.y - label.height / 2,
      ),
      distance: Math.hypot(
        end.x - target.left - target.width / 2,
        end.y - target.top - target.height / 2,
      ),
    };
  }, source);
  expect(beamMiss.curve).toContain(" C ");
  expect(beamMiss.sourceDistance).toBeLessThan(3);
  expect(beamMiss.distance).toBeLessThan(8);
  await page.screenshot({
    path: test.info().outputPath("capture-arc-desktop.png"),
  });
  await expect(
    page.locator('.dashboard-fish-flight[data-phase="swim"]'),
  ).toBeVisible();
  const gestures = await page
    .locator(".dashboard-fish-flight")
    .evaluate((element) => {
      const timing = (selector: string) =>
        element
          .querySelector(selector)
          ?.getAnimations()[0]
          ?.effect?.getTiming();
      return {
        swim: element.getAnimations()[0]?.effect?.getTiming().duration,
        hit: timing(".dashboard-compass-goldfish")?.duration,
        tail: timing(".dashboard-compass-fish-tail")?.iterations,
        delay: timing(".dashboard-compass-fish-tail")?.delay,
      };
    });
  expect(gestures).toEqual({ swim: 1100, hit: 170, tail: 1, delay: 780 });
  await expect(coin).toHaveCount(0);
  const landingHandle = await page.waitForFunction(() => {
    const sprite = document.querySelector<SVGSVGElement>(
      '.dashboard-fish-flight[data-phase="leap"]',
    );
    const effect = sprite?.getAnimations().at(-1)?.effect;
    if (!sprite || !(effect instanceof KeyframeEffect)) return null;
    const tailEffect = sprite
      .querySelector(".dashboard-compass-fish-tail")
      ?.getAnimations()
      .at(-1)?.effect;
    const core = document
      .querySelector(".dashboard-orbit-core")!
      .getBoundingClientRect();
    const frames = effect.getKeyframes();
    const point = (frame: ComputedKeyframe) => {
      const transform = new DOMMatrix(String(frame.transform));
      return {
        x:
          parseFloat(sprite.style.left) +
          parseFloat(sprite.style.width) / 2 +
          transform.m41,
        y:
          parseFloat(sprite.style.top) +
          parseFloat(sprite.style.height) / 2 +
          transform.m42,
      };
    };
    const start = point(frames[0]);
    const end = point(frames.at(-1)!);
    return {
      duration: effect.getTiming().duration,
      headY: new DOMMatrix(String(frames[0].transform)).m12,
      bottomMiss: Math.hypot(
        start.x - core.left - core.width / 2,
        start.y - core.bottom,
      ),
      centerMiss: Math.hypot(
        end.x - core.left - core.width / 2,
        end.y - core.top - core.height / 2,
      ),
      tailSpread:
        tailEffect instanceof KeyframeEffect
          ? Math.max(
              ...tailEffect
                .getKeyframes()
                .map((frame) => new DOMMatrix(String(frame.transform)).m22),
            )
          : 0,
    };
  });
  const landing = await landingHandle.jsonValue();
  if (!landing) throw new Error("未捕获到鱼跃关键帧");
  expect(landing.duration).toBe(720);
  expect(landing.headY).toBeLessThan(-0.99);
  expect(landing.bottomMiss).toBeLessThan(3);
  expect(landing.centerMiss).toBeLessThan(3);
  expect(landing.tailSpread).toBeGreaterThan(1.4);
  await expect(coin).toContainText("储蓄存款");
  await expect(coin).toContainText("53%");
  await expect(coin).toHaveClass(/is-morphing/);
  const compassMiss = await coin.evaluate((element) => {
    const core = document.querySelector<HTMLElement>(".dashboard-orbit-core")!;
    const frames =
      (
        element.getAnimations()[0]?.effect as KeyframeEffect | null
      )?.getKeyframes() ?? [];
    const transform = String(frames.at(-1)?.transform ?? "");
    const match = /translate\((-?[\d.]+)px, (-?[\d.]+)px\)/.exec(transform);
    if (!match) return Infinity;
    const target = core.getBoundingClientRect();
    return Math.hypot(
      parseFloat(element.style.left) +
        22 +
        Number(match[1]) -
        target.left -
        target.width / 2,
      parseFloat(element.style.top) +
        22 +
        Number(match[2]) -
        target.top -
        target.height / 2,
    );
  });
  expect(compassMiss).toBeLessThan(3);
  await page.waitForFunction(() =>
    document.querySelector(".dashboard-filter-coin.is-descending"),
  );
  const descent = await coin.evaluate((element) => {
    const animations = element.getAnimations();
    const frames =
      (animations.at(-1)?.effect as KeyframeEffect | null)?.getKeyframes() ??
      [];
    return frames.map((frame) => {
      const match = /translate\((-?[\d.]+)px, (-?[\d.]+)px\)/.exec(
        String(frame.transform),
      );
      return match ? { x: Number(match[1]), y: Number(match[2]) } : null;
    });
  });
  expect(descent).toHaveLength(2);
  expect(Math.abs(descent[0]!.x - descent[1]!.x)).toBeLessThan(2);
  expect(descent[1]!.y).toBeGreaterThan(descent[0]!.y);
  const ray = page.locator(".dashboard-gold-ray").first();
  await expect(ray).toBeVisible();
  const flight = await ray.locator(".dashboard-beam-path").evaluate((path) => {
    const beam = path as SVGPathElement;
    return {
      curve: beam.getAttribute("d"),
      length: beam.getTotalLength(),
      tail: parseFloat(getComputedStyle(beam).strokeDasharray),
    };
  });
  expect(flight.curve).toContain(" C ");
  expect(flight.tail).toBeLessThan(flight.length);
  const distances = await page.evaluate(() => {
    const ends = [
      ...document.querySelectorAll<SVGPathElement>(
        ".dashboard-gold-ray .dashboard-beam-path",
      ),
    ].map((path) => path.getPointAtLength(path.getTotalLength()));
    return [
      ...document.querySelectorAll<HTMLElement>(
        ".dashboard .card .chart:not(.chart-empty), .dashboard-maturity-table",
      ),
    ].map((target) => {
      const box = target.getBoundingClientRect();
      return Math.min(
        ...ends.map((end) =>
          Math.hypot(
            end.x - box.left - box.width / 2,
            end.y - box.top - box.height / 2,
          ),
        ),
      );
    });
  });
  expect(Math.max(...distances)).toBeLessThan(3);
  await expect(
    page.locator(
      ".dashboard .chart[data-chart-revealed], .dashboard-maturity-table[data-chart-revealed]",
    ),
  ).toHaveCount(4);
  await expect(coin).toHaveCount(0);
  await savings.click();
  await expect(coin).toContainText("全部资产");
  await expect(coin).toContainText("100%");
  await expect(page).not.toHaveURL(/category=/);
});

test("趋势图和后来新增的图表都接收金光并展开", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 2000 });
  await page.route("**/api/v1/analytics/trend/**", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        results: [
          { snapshot_date: "2026-11-20", total_amount: "1200000.00" },
          { snapshot_date: "2026-11-21", total_amount: "1280000.00" },
        ],
      }),
    }),
  );
  await page.goto("/app/");
  await expect(
    page.getByRole("heading", { name: "资金快照历史趋势" }),
  ).toBeVisible();
  await page.evaluate(() => {
    const section = document.createElement("section");
    section.className = "card dashboard-extra-chart";
    const chart = document.createElement("div");
    chart.className = "chart";
    const canvas = document.createElement("canvas");
    canvas.setAttribute("role", "img");
    canvas.setAttribute("aria-label", "新增图表");
    chart.append(canvas);
    section.append(chart);
    document.querySelector(".dashboard-members")?.before(section);
  });
  await page
    .getByRole("region", { name: "资金光环" })
    .getByRole("button", { name: /聚焦储蓄存款/ })
    .click();
  await expect(page.locator(".dashboard-gold-ray").first()).toBeVisible();
  for (const selector of [
    ".dashboard-trend .chart",
    ".dashboard-extra-chart .chart",
  ]) {
    const position = await page.locator(selector).evaluate((element) => {
      const box = element.getBoundingClientRect();
      return { top: box.top, bottom: box.bottom, height: innerHeight };
    });
    expect(position.top).toBeGreaterThanOrEqual(0);
    expect(position.bottom).toBeLessThanOrEqual(position.height);
  }
  for (const selector of [
    ".dashboard-trend .chart",
    ".dashboard-extra-chart .chart",
  ]) {
    const miss = await page.evaluate((selector) => {
      const target = document.querySelector(selector)!.getBoundingClientRect();
      return Math.min(
        ...[
          ...document.querySelectorAll<SVGPathElement>(
            ".dashboard-gold-ray .dashboard-beam-path",
          ),
        ].map((path) => {
          const end = path.getPointAtLength(path.getTotalLength());
          return Math.hypot(
            end.x - target.left - target.width / 2,
            end.y - target.top - target.height / 2,
          );
        }),
      );
    }, selector);
    expect(miss).toBeLessThan(3);
  }
  await expect(
    page.locator(".dashboard-trend .chart[data-chart-revealed]"),
  ).toHaveCount(1);
  await expect(
    page.locator(".dashboard-extra-chart .chart[data-chart-revealed]"),
  ).toHaveCount(1);
});

test("窄屏只在首次下滑后向当前屏幕的图表发射弧线", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 700 });
  await page.addInitScript(() => {
    const scroll = window.scrollTo.bind(window);
    let downwardScrolls = 0;
    window.scrollTo = (options: ScrollToOptions | number = {}, y?: number) => {
      const top = typeof options === "number" ? y : options.top;
      if (top !== undefined && top > window.scrollY + 2) {
        document.documentElement.dataset.downwardScrolls = String(
          ++downwardScrolls,
        );
      }
      if (typeof options === "number") scroll(options, y ?? 0);
      else scroll(options);
    };
  });
  await page.goto("/app/");
  await expect(
    page.locator(".dashboard-chart-card .chart").first(),
  ).toBeAttached();
  await page.evaluate(() => {
    // 模拟该图表在本轮筛选中没有数据。
    const chart = document.querySelector(".dashboard-chart-card .chart")!;
    chart.classList.add("chart-empty");
    chart.replaceChildren(document.createTextNode("暂无数据"));
    const targets = [
      ...document.querySelectorAll(
        ".dashboard .chart, .dashboard-maturity-table",
      ),
    ];
    const observer = new MutationObserver((records) => {
      for (const record of records) {
        for (const node of record.addedNodes) {
          if (
            !(node instanceof HTMLElement) ||
            !node.matches('.dashboard-impact-ripple[data-kind="chart"]')
          )
            continue;
          const x = parseFloat(node.style.left);
          const y = parseFloat(node.style.top);
          if (x <= 0 || x >= innerWidth || y <= 0 || y >= innerHeight) continue;
          for (const target of targets) {
            const box = target.getBoundingClientRect();
            if (
              Math.hypot(
                x - box.left - box.width / 2,
                y - box.top - box.height / 2,
              ) < 3
            ) {
              target.setAttribute(
                "data-visible-hits",
                String(Number(target.getAttribute("data-visible-hits")) + 1),
              );
            }
          }
        }
      }
    });
    observer.observe(document.body, { childList: true });
  });
  await page.getByRole("button", { name: /聚焦储蓄存款/ }).click();
  await expect(page.locator(".dashboard-charts")).toHaveAttribute(
    "aria-busy",
    "false",
    { timeout: 15000 },
  );
  const hits = await page
    .locator(".dashboard .chart, .dashboard-maturity-table")
    .evaluateAll((targets) =>
      targets.map((target) => target.getAttribute("data-visible-hits")),
    );
  await expect(page.locator("html")).toHaveAttribute(
    "data-downward-scrolls",
    "1",
  );
  expect(hits[0]).toBe("1");
  expect(hits.at(-1)).toBeNull();
  expect(hits.every((hit) => hit === "1" || hit === null)).toBe(true);
  const maturity = page.locator(".dashboard-maturity");
  await maturity.scrollIntoViewIfNeeded();
  await expect(maturity).toBeVisible();
  await expect(page.locator(".dashboard-gold-ray")).toHaveCount(0);
});

test("弧线抵达后出现涟漪与一次面板描边，结束后不残留", async ({ page }) => {
  await page.goto("/app/");
  await page.getByRole("button", { name: /聚焦储蓄存款/ }).click();
  await page.waitForFunction(() =>
    document.querySelector('.dashboard-impact-ripple[data-kind="capture"]'),
  );
  await expect(
    page.locator('.dashboard-impact-ripple[data-kind="capture"]').first(),
  ).toBeVisible();
  await page.waitForFunction(() =>
    document.querySelector(".dashboard-panel-outline"),
  );
  await expect(page.locator(".dashboard-panel-outline").first()).toBeVisible();
  const trailRatio = await page
    .locator(".dashboard-gold-ray .dashboard-beam-path")
    .first()
    .evaluate((element) => {
      const path = element as SVGPathElement;
      return (
        parseFloat(getComputedStyle(path).strokeDasharray) /
        path.getTotalLength()
      );
    });
  expect(trailRatio).toBeGreaterThanOrEqual(0.75);
  const border = page.locator(".dashboard-panel-outline rect").first();
  expect(
    await border.evaluate((rect) =>
      parseFloat(getComputedStyle(rect).strokeDasharray),
    ),
  ).toBeGreaterThan(0);
  await page.screenshot({
    path: test.info().outputPath("chart-impact-desktop.png"),
    fullPage: false,
  });
  await expect(page.locator(".dashboard-filter-coin")).toHaveCount(0);
  await expect(
    page.locator(
      ".dashboard-beam, .dashboard-impact-ripple, .dashboard-panel-outline",
    ),
  ).toHaveCount(0);
});

test("旧图表同步淡出，新图形与到期明细逐项点亮一秒", async ({ page }) => {
  await page.route("**/api/v1/analytics/summary/**", async (route) => {
    if (!new URL(route.request().url()).searchParams.has("category")) {
      return route.continue();
    }
    const response = await route.fetch();
    const summary = await response.json();
    await route.fulfill({
      response,
      json: {
        ...summary,
        bank_summary: [],
        maturity_summary: Array.from({ length: 6 }, (_, index) => ({
          month: `2027-0${index + 1}`,
          record_count: 1,
          total_amount: "100.00",
        })),
      },
    });
  });
  await page.goto("/app/");
  await page.setViewportSize({ width: 1440, height: 2000 });
  const chart = page.locator(".dashboard-chart-card .chart").first();
  await expect(chart.locator("canvas")).toBeAttached();
  await page.getByRole("button", { name: /聚焦储蓄存款/ }).click();
  await expect(page.locator(".dashboard-inbound-beam")).toBeAttached();
  expect(
    await chart.evaluate((element) =>
      element
        .getAnimations()
        .some((animation) => animation.effect?.getTiming().duration === 420),
    ),
  ).toBe(true);
  await expect(chart).toBeHidden();
  await expect(chart).toHaveClass(/chart-empty/);
  await expect(chart).toHaveAttribute("data-chart-revealed", "");
  const doughnut = page.locator(".dashboard-chart-card .chart").nth(1);
  await expect(doughnut).toHaveAttribute("data-chart-revealed", "");
  const paintedPixels = () =>
    doughnut.locator("canvas").evaluate((element) => {
      const canvas = element as HTMLCanvasElement;
      const { data } = canvas
        .getContext("2d")!
        .getImageData(0, 0, canvas.width, canvas.height);
      let count = 0;
      for (let index = 3; index < data.length; index += 4) {
        if (data[index] > 200) count++;
      }
      return count;
    });
  const pixelsAtImpact = await paintedPixels();
  const maturity = page.locator(".dashboard-maturity-table");
  await expect(maturity).toHaveAttribute("data-chart-revealed", "");
  const timings = await maturity
    .locator("tbody tr")
    .evaluateAll((rows) =>
      rows.map(
        (row) =>
          row
            .getAnimations()
            .map((animation) =>
              Number(animation.effect?.getComputedTiming().endTime),
            )[0],
      ),
    );
  expect(timings).toHaveLength(6);
  expect(Math.max(...timings)).toBe(1000);
  expect(timings[2]).toBeLessThan(timings[0]);
  await expect(page.locator(".dashboard-charts")).toHaveAttribute(
    "aria-busy",
    "false",
    { timeout: 20000 },
  );
  await expect(chart).toBeVisible();
  expect(await paintedPixels()).toBeGreaterThan(pixelsAtImpact);
});

test("手机弧线仍命中类别，连续点击及窗口变化不会残留旧光效", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/app/");
  await page.getByRole("button", { name: /聚焦储蓄存款/ }).click();
  await expect(
    page.locator(".dashboard-inbound-beam .dashboard-beam-path"),
  ).toBeVisible();
  await page.getByRole("button", { name: /聚焦基金/ }).click();
  await expect(page.locator(".dashboard-inbound-beam")).toHaveCount(1);
  await expect(page.locator(".dashboard-filter-coin")).toContainText("基金");
  await page.setViewportSize({ width: 430, height: 900 });
  await expect(
    page.locator(
      ".dashboard-beam, .dashboard-impact-ripple, .dashboard-panel-outline, .dashboard-filter-coin",
    ),
  ).toHaveCount(0);
  await expect(page.locator(".dashboard-charts")).toHaveAttribute(
    "aria-busy",
    "false",
  );
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
  ).toBeTruthy();
});

test("减少动态效果时直接筛选且不生成光效", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/app/");
  await page.getByRole("button", { name: /聚焦储蓄存款/ }).click();
  await expect(page).toHaveURL(/category=SAVINGS/);
  await expect(page.locator(".dashboard-orbit-core strong")).toHaveText(
    "¥680,000.00",
  );
  await expect(
    page.locator(
      ".dashboard-beam, .dashboard-impact-ripple, .dashboard-panel-outline, .dashboard-filter-coin",
    ),
  ).toHaveCount(0);
});

test("金鱼离圈后开启减少动效会回到外圈并保留筛选", async ({ page }) => {
  await page.goto("/app/");
  await page.getByRole("button", { name: /聚焦储蓄存款/ }).click();
  await expect(
    page.locator('.dashboard-fish-flight[data-phase="swim"]'),
  ).toBeVisible();
  await expect(page.locator(".dashboard-orbit-spark")).toHaveClass(/is-caught/);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(
    page.locator(
      ".dashboard-fish-flight, .dashboard-beam, .dashboard-filter-coin",
    ),
  ).toHaveCount(0);
  await expect(
    page.locator(".dashboard-compass-stage .dashboard-compass-goldfish"),
  ).toBeVisible();
  await expect(page.locator(".dashboard-orbit-core strong")).toHaveText(
    "¥680,000.00",
  );
  await expect(page.locator(".dashboard-charts")).toHaveAttribute(
    "aria-busy",
    "false",
  );
});

test("图表传导中开启减少动态效果后不再平滑回顶", async ({ page }) => {
  await page.goto("/app/");
  await page.getByRole("button", { name: /聚焦储蓄存款/ }).click();
  await page.waitForFunction(() =>
    document.querySelector(".dashboard-gold-ray"),
  );
  await page.evaluate(() => {
    const calls: string[] = [];
    const original = window.scrollTo.bind(window);
    (window as Window & { motionScrollCalls?: string[] }).motionScrollCalls =
      calls;
    window.scrollTo = (options: ScrollToOptions | number = {}, y?: number) => {
      if (typeof options === "number") original(options, y ?? 0);
      else {
        calls.push(options.behavior ?? "auto");
        original(options);
      }
    };
  });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(
    page.locator(
      ".dashboard-beam, .dashboard-impact-ripple, .dashboard-panel-outline, .dashboard-filter-coin",
    ),
  ).toHaveCount(0);
  await expect(page.locator(".dashboard-charts")).toHaveAttribute(
    "aria-busy",
    "false",
  );
  // 覆盖原有500ms回顶定时器，确保偏好变化后不会再次自动平滑滚动。
  await page.waitForTimeout(700);
  expect(
    await page.evaluate(
      () =>
        (window as Window & { motionScrollCalls?: string[] }).motionScrollCalls,
    ),
  ).not.toContain("smooth");
});

test("游客各页面使用统一极光玻璃主题", async ({ page }) => {
  for (const path of [
    "/app/",
    "/app/calculator",
    "/app/login",
    "/app/register",
  ]) {
    await page.goto(path);
    await expect(page.locator(".app-layout.glass-shell")).toBeVisible();
    const card = page.locator(".card").filter({ visible: true }).first();
    await expect(card).toBeVisible();
    await expect(card).toHaveCSS("color", "rgb(23, 37, 65)");
  }
});

test("游客计算、结果恢复、半年筛选与 CSV 导出", async ({ page }) => {
  await page.goto("/app/calculator");
  await page.getByLabel("活期保留金额（元）").fill("10000");
  await page.getByLabel("年度支出（元）", { exact: true }).fill("1200");
  await page.getByLabel("计算月数").fill("40");
  await page.getByRole("button", { name: "开始计算" }).click();
  await expect(page.getByText("¥217,840.00", { exact: true })).toBeVisible();
  await expect(
    page.getByRole("columnheader", { name: "月支出", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("columnheader", { name: "年度支出月", exact: true }),
  ).toBeVisible();
  await page.reload();
  await expect(page.getByText("¥217,840.00", { exact: true })).toBeVisible();
  await page.getByLabel("明细月份范围").selectOption("half");
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "导出 CSV" }).click();
  expect((await download).suggestedFilename()).toContain(".csv");
  await page.getByLabel("计算月数").fill("41");
  await expect(
    page.getByRole("status").filter({ hasText: "参数已修改" }),
  ).toBeVisible();
});

test("成员新增编辑本人资产，其他人资产只读，手机没有页面溢出", async ({
  page,
}) => {
  test.skip(!fixtures.member, "需指定隔离测试库的 MJ_E2E_CREDENTIALS");
  await signIn(page, fixtures.member);
  await page.goto(`/app/funds?owner_id=${fixtures.other.id}`);
  await expect(page.getByText("仅查看", { exact: true }).first()).toBeVisible();
  const otherAssets = page.getByRole("region", { name: "非储蓄类资产" });
  const savingsAssets = page.getByRole("region", { name: "储蓄存款" });
  await expect(
    otherAssets.getByRole("columnheader", { name: "类别" }),
  ).toHaveCount(1);
  await expect(
    otherAssets.getByRole("columnheader", { name: "银行" }),
  ).toHaveCount(1);
  await expect(
    savingsAssets.getByRole("columnheader", { name: "类别" }),
  ).toHaveCount(0);
  await expect(
    savingsAssets.getByRole("columnheader", { name: "银行" }),
  ).toHaveCount(1);
  await expect(
    otherAssets.getByRole("columnheader", { name: "到期日" }),
  ).toHaveCount(0);
  await expect(
    savingsAssets.getByRole("columnheader", { name: "到期日" }),
  ).toHaveCount(1);
  const tableWidths = await page
    .locator(".asset-group .desktop-assets table")
    .evaluateAll((tables) =>
      tables.map((table) => table.getBoundingClientRect().width),
    );
  expect(tableWidths).toHaveLength(2);
  expect(tableWidths[0]).toBeCloseTo(tableWidths[1], 0);
  await expect(
    page.getByRole("button", { name: "编辑", exact: true }),
  ).toHaveCount(0);
  await page.getByRole("button", { name: "新增资产", exact: true }).click();
  await page.getByLabel("金额（元）", { exact: true }).fill("0");
  await page.getByRole("button", { name: "保存资产" }).click();
  await expect(
    page.getByRole("status").filter({ hasText: "资产已保存" }),
  ).toBeVisible();
  await page.goto(`/app/funds?owner_id=${fixtures.member.id}`);
  await page.getByRole("button", { name: "编辑", exact: true }).first().click();
  await page.getByLabel("金额（元）", { exact: true }).fill("25.26");
  await page.getByRole("button", { name: "保存资产" }).click();
  await expect(
    page.getByRole("status").filter({ hasText: "资产已保存" }),
  ).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(otherAssets.locator(".card-list")).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
  ).toBeTruthy();
  await page.screenshot({
    path: test.info().outputPath("funds-mobile.png"),
    fullPage: true,
  });
});

test("管理员导入 CSV、刷新快照并创建不登录的成员", async ({ page }) => {
  test.skip(!fixtures.manager, "需指定隔离测试库的 MJ_E2E_CREDENTIALS");
  await signIn(page, fixtures.manager);
  await page.goto("/app/operations");
  await page.getByLabel("CSV 文件").setInputFiles({
    name: "browser.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(
      "bank,category,amount\nICBC,CURRENT,0.01\nICBC,CURRENT,-1\n",
    ),
  });
  await page.getByRole("button", { name: "上传并导入" }).click();
  await expect(
    page.getByRole("status").filter({ hasText: "成功导入 1 条" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "刷新当天快照" }).click();
  await expect(page.getByText(/快照已刷新/)).toBeVisible();
  await page.goto("/app/members");
  const username = "e2e_family_" + Date.now();
  await page.getByLabel("用户名", { exact: true }).fill(username);
  await page.getByLabel("姓名", { exact: true }).fill("浏览器家庭成员");
  await page.getByRole("button", { name: "创建家庭成员", exact: true }).click();
  await expect(
    page.getByRole("status").filter({ hasText: "家庭成员已创建" }),
  ).toBeVisible();
  await expect(
    page.getByRole("row").filter({ hasText: username }),
  ).toContainText("不登录的成员");
});

test("管理员可查看成员编辑与删除确认，资产按类别分区", async ({ page }) => {
  test.skip(!fixtures.manager || !fixtures.member, "需要隔离测试账号");
  await signIn(page, fixtures.manager);
  await page.goto("/app/members");
  const row = page
    .getByRole("row")
    .filter({ hasText: fixtures.member.username });
  await row.getByRole("button", { name: "编辑" }).click();
  const dialog = page.getByRole("dialog", { name: "编辑家庭成员" });
  const isCentered = () =>
    dialog.evaluate((element) => {
      const box = element.getBoundingClientRect();
      return (
        Math.abs(box.left - (innerWidth - box.width) / 2) < 2 &&
        Math.abs(box.top - (innerHeight - box.height) / 2) < 2
      );
    });
  expect(await isCentered()).toBeTruthy();
  await expect(dialog.getByLabel("启用账号")).toBeVisible();
  await expect(dialog.getByLabel("已批准")).toBeVisible();
  await expect(dialog.getByLabel("家庭管理员")).toBeVisible();
  await dialog.getByRole("button", { name: "删除成员" }).click();
  await expect(dialog.getByLabel("资产接收成员")).toBeVisible();
  await expect(dialog.getByRole("button", { name: "确认删除" })).toBeDisabled();
  await dialog
    .getByLabel("资产接收成员")
    .selectOption(String(fixtures.manager.id));
  await expect(dialog.getByRole("button", { name: "确认删除" })).toBeEnabled();
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await isCentered()).toBeTruthy();
  await dialog.getByRole("button", { name: "取消" }).last().click();
  await dialog.getByRole("button", { name: "关闭" }).click();
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/app/funds");
  await expect(page.getByRole("region", { name: "储蓄存款" })).toBeVisible();
  await expect(
    page.getByRole("region", { name: "非储蓄类资产" }),
  ).toBeVisible();
  await expect(
    page
      .getByRole("region", { name: "非储蓄类资产" })
      .getByRole("columnheader", { name: "更新时间" }),
  ).toBeVisible();
  await expect(
    page
      .getByRole("region", { name: "储蓄存款" })
      .getByRole("columnheader", { name: "年利率" }),
  ).toBeVisible();
});

test("注册账号等待批准，管理员批准后可登录", async ({ page }) => {
  test.skip(!fixtures.manager, "需指定隔离测试库的 MJ_E2E_CREDENTIALS");
  const username = "e2e_register_" + Date.now();
  const password = "Safe-long-password-963!";
  await page.goto("/app/register");
  await page.getByLabel("用户名", { exact: true }).fill(username);
  await page.getByLabel("姓名", { exact: true }).fill("待批准成员");
  await page.getByLabel("密码", { exact: true }).fill(password);
  await page.getByLabel("确认密码", { exact: true }).fill(password);
  await page.getByRole("button", { name: "提交注册" }).click();
  await expect(
    page.getByRole("status").filter({ hasText: "注册成功" }),
  ).toBeVisible();
  await page.goto("/app/login");
  await page.getByLabel("用户名", { exact: true }).fill(username);
  await page.getByLabel("密码", { exact: true }).fill(password);
  await page.getByRole("button", { name: "登录", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("尚未批准");
  await signIn(page, fixtures.manager);
  await page.goto("/app/members");
  await page
    .getByRole("row")
    .filter({ hasText: username })
    .getByRole("button", { name: "批准加入" })
    .click();
  await expect(
    page.getByRole("status").filter({ hasText: "账号已批准" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "退出", exact: true }).click();
  await signIn(page, { id: 0, username, password });
});

test("跨标签切换账号后旧草稿不能在新身份下重试", async ({ page }) => {
  test.skip(!fixtures.member, "需要隔离测试账号");
  await signIn(page, fixtures.member);
  await page.goto("/app/funds");
  await page.getByRole("button", { name: "新增资产", exact: true }).click();
  await page.getByLabel("金额（元）", { exact: true }).fill("7.77");
  const other = await page.context().newPage();
  await other.goto("/app/login");
  await other.getByRole("button", { name: "退出", exact: true }).click();
  await signIn(other, fixtures.manager);
  const before = (
    await (
      await other.request.get(`/api/v1/funds/?owner_id=${fixtures.manager.id}`)
    ).json()
  ).count;
  await page.getByRole("button", { name: "保存资产" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.locator(".topbar")).toContainText("验收管理员");
  const after = (
    await (
      await page.request.get(`/api/v1/funds/?owner_id=${fixtures.manager.id}`)
    ).json()
  ).count;
  expect(after).toBe(before);
  await other.close();
});

test("计算提交期间禁用参数，避免结果与显示参数不一致", async ({ page }) => {
  await page.goto("/app/calculator");
  await page.getByLabel("计算月数").fill("40");
  await page.route("**/api/v1/calculator/calculate/", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 800));
    await route.continue();
  });
  await page.getByRole("button", { name: "开始计算" }).click();
  await expect(page.getByLabel("计算月数")).toBeDisabled();
  await expect(page.getByRole("heading", { name: "月度明细" })).toBeVisible();
});

test("无归属历史资产必须由管理员明确选择所有者", async ({ page }) => {
  test.skip(!fixtures.unassigned, "需要隔离历史资产样例");
  await signIn(page, fixtures.manager);
  await page.goto(
    `/app/funds?owner=${fixtures.unassigned.username}&savings_status=WITHDRAWN`,
  );
  await page.getByRole("button", { name: "编辑", exact: true }).first().click();
  await expect(
    page.getByRole("combobox", { name: "所有者", exact: true }),
  ).toHaveValue("");
  await page.getByRole("button", { name: "保存资产" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.getByRole("button", { name: "关闭编辑" }).click();
});

test("旧书签跳转新页面，旧表单不再执行", async ({ page }) => {
  await page.goto("/legacy/");
  await expect(page).toHaveURL(/\/app\/$/);
  await expect(page.getByText("返回原版页面 ↗")).toHaveCount(0);
  await page.goto("/savings-calculator/results/");
  await expect(page).toHaveURL(/\/app\/calculator$/);
  const context = await (
    await page.request.get("/api/v1/auth/context/")
  ).json();
  const response = await page.request.post("/savings-calculator/calculate/", {
    form: { csrfmiddlewaretoken: context.csrf_token },
  });
  expect(response.status()).toBe(410);
  expect((await response.json()).code).toBe("LEGACY_ENDPOINT_RETIRED");
  const bookmark = await page.request.get("/funds/?bank=ICBC", {
    maxRedirects: 0,
  });
  expect(bookmark.status()).toBe(302);
  expect(bookmark.headers().location).toBe("/app/funds?bank=ICBC");
});

test("成员特殊名称只作为文字展示", async ({ page }) => {
  const name = '</script><script>alert("name")</script>&家人';
  let dialogs = 0;
  page.on("dialog", async (dialog) => {
    dialogs += 1;
    await dialog.dismiss();
  });
  await page.route("**/api/v1/analytics/summary/*", async (route) => {
    const response = await route.fetch();
    const payload = await response.json();
    payload.owner_summary[0].first_name = name;
    await route.fulfill({ response, json: payload });
  });
  await page.goto("/app/");
  await page.locator(".dashboard-members summary").click();
  await expect(page.getByRole("cell", { name, exact: true })).toBeVisible();
  expect(dialogs).toBe(0);
});
