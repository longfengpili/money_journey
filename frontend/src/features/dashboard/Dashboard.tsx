import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { CSSProperties } from "react";
import {
  Link,
  useLocation,
  useNavigationType,
  useSearchParams,
} from "react-router-dom";
import { useResource } from "../../lib/resource";
import type { Summary } from "../../lib/types";
import { interpolateMoney, money, sumMoney } from "../../lib/money";
import { Button, ErrorNotice, Loading, PageTitle } from "../../components/ui";
import Filters from "../../components/Filters";
import Chart from "../../components/Chart";
import StackedChart from "../../components/StackedChart";
import { lightChartMarks } from "../../components/chartMarkReveal";
import { createBeamMotion, elementCenter } from "./beamMotion";
import { createFishFlight } from "./fishMotion";
import FundsCompass, {
  compassFilterKeys,
  getCompassRings,
} from "./FundsCompass";
import type { CompassOption } from "./FundsCompass";

const captureDuration = 420;
const fishSwimDuration = 1100;
const fishLeapDuration = 720;
const fishTailFlickDuration = 320;
const revealDuration = 1000;

function flyCoin(
  source: { x: number; y: number },
  dashboard: HTMLDivElement | null,
  label: string,
  percent: number,
  onMorphProgress: (progress: number) => void,
  onComplete: () => void,
  onFadeOut: () => void,
  waitForChartData: (signal: AbortSignal) => Promise<void>,
) {
  const charts = dashboard?.querySelector<HTMLElement>(".dashboard-charts");
  const core = dashboard?.querySelector<HTMLElement>(".dashboard-orbit-core");
  const fish = dashboard?.querySelector<SVGGElement>(
    ".dashboard-compass-goldfish",
  );
  if (!dashboard || !charts || !core) {
    onComplete();
    return () => {};
  }
  let coreBounds = core.getBoundingClientRect();
  const animations = new Set<Animation>();
  const controller = new AbortController();
  const revealedTargets = new Set<HTMLElement>();
  const beams = createBeamMotion();
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  let cancelScroll: (() => void) | null = null;
  let progressFrame: number | null = null;
  let stopped = false;
  let flight: ReturnType<typeof createFishFlight>;
  const coin = document.createElement("span");
  coin.className = "dashboard-filter-coin";
  coin.setAttribute("aria-hidden", "true");
  const coinLabel = document.createElement("span");
  coinLabel.className = "dashboard-filter-coin-label";
  coinLabel.textContent = label;
  const coinPercent = document.createElement("strong");
  coinPercent.className = "dashboard-filter-coin-percent";
  coinPercent.textContent = `${percent}%`;
  coin.append(coinLabel, coinPercent);
  const getLightTargets = () => {
    const elements =
      dashboard?.querySelectorAll<HTMLElement>(
        '.chart, canvas[role="img"], .dashboard-maturity-table',
      ) ?? [];
    const targets = new Set<HTMLElement>();
    for (const element of elements) {
      if (element.getClientRects().length)
        targets.add(element.closest<HTMLElement>(".chart") ?? element);
    }
    return [...targets].map((impact) => ({
      impact,
      card: impact.closest<HTMLElement>(".card") ?? impact,
    }));
  };
  const scrollToTargets = (bounds: DOMRect[]) => {
    if (!bounds.length) return Promise.resolve();
    const top = Math.min(...bounds.map((box) => box.top));
    const bottom = Math.max(...bounds.map((box) => box.bottom));
    const targetScroll = Math.max(
      0,
      window.scrollY + (top + bottom - window.innerHeight) / 2,
    );
    if (Math.abs(window.scrollY - targetScroll) <= 2) return Promise.resolve();
    return new Promise<void>((resolve) => {
      const finish = () => {
        window.clearTimeout(timeout);
        window.removeEventListener("scrollend", finish);
        cancelScroll = null;
        resolve();
      };
      const timeout = window.setTimeout(finish, 700);
      cancelScroll = finish;
      window.addEventListener("scrollend", finish, { once: true });
      window.scrollTo({ top: targetScroll, behavior: "smooth" });
    });
  };
  const play = (
    element: Element,
    frames: Keyframe[],
    duration: number,
    delay = 0,
    onProgress?: (progress: number) => void,
  ) => {
    const animation = element.animate(frames, {
      duration,
      delay,
      easing: "ease-in-out",
      fill: "both",
    });
    animations.add(animation);
    if (onProgress) {
      const track = () => {
        if (stopped) return;
        const elapsed = Number(animation.currentTime ?? 0) - delay;
        onProgress(Math.max(0, Math.min(1, elapsed / duration)));
        if (animation.playState !== "finished")
          progressFrame = window.requestAnimationFrame(track);
      };
      progressFrame = window.requestAnimationFrame(track);
    }
    return animation.finished;
  };
  const cleanup = () => {
    if (stopped) return;
    stopped = true;
    controller.abort();
    delete dashboard.dataset.chartTransition;
    revealedTargets.forEach((target) => delete target.dataset.chartRevealed);
    animations.forEach((animation) => animation.cancel());
    if (progressFrame !== null) window.cancelAnimationFrame(progressFrame);
    beams.dispose();
    if (cancelScroll) {
      cancelScroll();
      window.scrollTo({ top: window.scrollY, behavior: "instant" });
    }
    window.removeEventListener("resize", finishImmediately);
    reducedMotion.removeEventListener("change", finishImmediately);
    flight?.element.remove();
    flight?.restore();
    coin.remove();
  };
  const lightTarget = (target: HTMLElement, from: { x: number; y: number }) => {
    const canvas =
      target instanceof HTMLCanvasElement
        ? target
        : target.querySelector("canvas");
    const drawing =
      canvas &&
      lightChartMarks(canvas, from, revealDuration, controller.signal);
    if (drawing) return drawing;

    const rows = [...target.querySelectorAll<HTMLElement>("tbody tr")];
    const distance = (element: HTMLElement) => {
      const { x, y } = elementCenter(element);
      return Math.hypot(x - from.x, y - from.y);
    };
    const items = rows.length
      ? rows.sort((a, b) => distance(a) - distance(b))
      : [target];
    const fade = items.length === 1 ? revealDuration : 350;
    return Promise.all(
      items.map((item, index) =>
        play(
          item,
          [{ opacity: 0 }, { opacity: 1 }],
          fade,
          ((revealDuration - fade) * index) / Math.max(1, items.length - 1),
        ),
      ),
    );
  };
  const finishImmediately = () => {
    if (stopped) return;
    cleanup();
    onMorphProgress(1);
    onComplete();
  };
  window.addEventListener("resize", finishImmediately);
  reducedMotion.addEventListener("change", finishImmediately);
  void (async () => {
    try {
      const fades = getLightTargets().map(({ impact }) => {
        const animation = impact.animate(
          [{ opacity: getComputedStyle(impact).opacity }, { opacity: 0 }],
          { duration: captureDuration, easing: "ease-out", fill: "forwards" },
        );
        animations.add(animation);
        return animation;
      });
      let journey: Promise<void> | undefined;
      const capture = beams.travel(source, fish ?? core, {
        kind: "capture",
        duration: captureDuration,
        onImpact: () => {
          coreBounds = core.getBoundingClientRect();
          if (!fish) return;
          const caught = createFishFlight(fish, coreBounds);
          if (!caught) return;
          flight = caught;
          const { element, swim, leap } = caught;
          const sprite = element.querySelector(".dashboard-compass-goldfish")!;
          const tail = sprite.querySelector(".dashboard-compass-fish-tail")!;
          const sheen = sprite.querySelector(".dashboard-compass-fish-sheen")!;
          element.dataset.phase = "swim";
          document.body.append(element);
          const restingGlow = "brightness(1) drop-shadow(0 0 4px #ec9b4570)";
          journey = Promise.all([
            play(element, swim, fishSwimDuration),
            play(
              sprite,
              [
                { filter: restingGlow },
                {
                  filter: "brightness(1.26) drop-shadow(0 0 7px #ffcc70)",
                  offset: 0.26,
                },
                { filter: restingGlow },
              ],
              170,
            ),
            play(
              tail,
              [
                { transform: "rotate(0deg)" },
                { transform: "rotate(-12deg)", offset: 0.32 },
                { transform: "rotate(10deg)", offset: 0.66 },
                { transform: "rotate(0deg)" },
              ],
              fishTailFlickDuration,
              fishSwimDuration - fishTailFlickDuration,
            ),
          ]).then(async () => {
            element.dataset.phase = "leap";
            await Promise.all([
              play(element, leap, fishLeapDuration),
              play(
                tail,
                [
                  { transform: "scale(1)" },
                  { transform: "scale(1.12, 1.6)", offset: 0.52 },
                  { transform: "scale(1.12, 1.6)" },
                ],
                fishLeapDuration,
              ),
              play(
                sheen,
                [
                  { strokeDashoffset: 34, opacity: 0.3 },
                  { strokeDashoffset: -30, opacity: 1, offset: 0.5 },
                  { strokeDashoffset: -75, opacity: 0.82 },
                ],
                fishLeapDuration,
              ),
            ]);
          });
          void journey.catch(() => {});
        },
      });
      await Promise.all([
        capture,
        Promise.all(fades.map((fade) => fade.finished)).then(() => {
          if (stopped) return;
          dashboard.dataset.chartTransition = "";
          fades.forEach((fade) => {
            fade.cancel();
            animations.delete(fade);
          });
          onFadeOut();
        }),
      ]);
      await journey;
      if (stopped) return;
      flight?.element.remove();
      const centerX = coreBounds.left + coreBounds.width / 2;
      const compassY = coreBounds.top + coreBounds.height / 2;
      const centerY = Math.max(compassY + 180, window.innerHeight * 0.72);
      const offsetY = centerY - compassY;
      coin.style.left = `${centerX - 22}px`;
      coin.style.top = `${compassY - 22}px`;
      coin.classList.add("is-morphing");
      document.body.append(coin);
      await play(
        coin,
        [
          { transform: "translate(0, 0) scale(.14)", opacity: 0.9 },
          {
            transform: `translate(0px, 0px) scale(.5)`,
            opacity: 1,
            offset: 0.5,
          },
          {
            transform: `translate(0px, 0px) scale(1)`,
            opacity: 1,
          },
        ],
        600,
        0,
        onMorphProgress,
      );
      onMorphProgress(1);
      coin.classList.remove("is-morphing");
      coin.classList.add("is-descending");
      await play(
        coin,
        [
          {
            transform: `translate(0px, 0px) scale(1)`,
            opacity: 1,
          },
          {
            transform: `translate(0px, ${offsetY}px) scale(1)`,
            opacity: 1,
          },
        ],
        430,
      );
      coin.classList.remove("is-descending");
      await waitForChartData(controller.signal);
      if (stopped) return;
      if (!charts.isConnected) {
        onComplete();
        return;
      }
      const firstScreen = (targets: ReturnType<typeof getLightTargets>) => {
        const bounds: DOMRect[] = [];
        let first = Infinity;
        let last = -Infinity;
        // 只取开头能放在同一屏的落点，用于定位这一次下滑。
        for (const { impact } of targets) {
          const box = impact.getBoundingClientRect();
          const y = box.top + box.height / 2;
          first = Math.min(first, y);
          last = Math.max(last, y);
          if (bounds.length && last - first > innerHeight - 128) break;
          bounds.push(box);
        }
        const top = Math.min(...bounds.map((box) => box.top));
        const bottom = Math.max(...bounds.map((box) => box.bottom));
        return bottom - top <= innerHeight - 128
          ? bounds
          : bounds.map((box) => new DOMRect(0, box.top + box.height / 2, 0, 0));
      };
      const launchY = Math.min(centerY, innerHeight - 32);
      const launchOffsetY = offsetY + launchY - centerY;
      await Promise.all([
        scrollToTargets(firstScreen(getLightTargets())),
        play(
          coin,
          [
            {
              transform: `translate(0px, ${offsetY}px) scale(1) rotate(0)`,
            },
            {
              transform: `translate(0px, ${launchOffsetY}px) scale(2.5) rotate(720deg)`,
            },
          ],
          520,
        ),
      ]);
      if (stopped) return;
      const visibleTargets = getLightTargets().filter(({ impact }) => {
        const { x, y } = elementCenter(impact);
        return x > 0 && x < innerWidth && y > 0 && y < innerHeight;
      });
      const highlighted = new Set<HTMLElement>();
      const launch = () =>
        Promise.all(
          visibleTargets.map(async ({ impact, card }, index) => {
            const outline = highlighted.has(card) ? undefined : card;
            highlighted.add(card);
            let reveal: Promise<unknown> | undefined;
            await beams.travel({ x: centerX, y: launchY }, impact, {
              kind: "chart",
              duration: 650 + Math.min(index, 5) * 25,
              delay: index * 40,
              card: outline,
              onImpact: (point) => {
                reveal = lightTarget(impact, point);
                impact.dataset.chartRevealed = "";
                revealedTargets.add(impact);
                // 点亮可能在光束结束前因切换筛选被取消。
                void reveal.catch(() => {});
              },
            });
            await reveal;
          }),
        );
      await Promise.all([
        play(
          coin,
          [
            {
              transform: `translate(0px, ${launchOffsetY}px) scale(2.5)`,
              opacity: 1,
            },
            {
              transform: `translate(0px, ${launchOffsetY}px) scale(3.3)`,
              opacity: 0,
            },
          ],
          220,
        ),
        launch(),
      ]);
      onComplete();
    } catch {
      // 连续点击或离开页面时取消当前动效。
      if (!stopped) {
        onMorphProgress(1);
        onComplete();
      }
    } finally {
      cleanup();
    }
  })();
  return cleanup;
}

export default function Dashboard() {
  const [params, setParams] = useSearchParams();
  const { key: locationKey } = useLocation();
  const navigationType = useNavigationType();
  const [version, setVersion] = useState(0);
  const [showMaturityDetails, setShowMaturityDetails] = useState(
    () => window.matchMedia("(min-width: 761px)").matches,
  );
  useEffect(() => {
    const layout = window.matchMedia("(min-width: 761px)");
    const update = () => setShowMaturityDetails(layout.matches);
    layout.addEventListener("change", update);
    return () => layout.removeEventListener("change", update);
  }, []);
  const [animatedTotal, setAnimatedTotal] = useState<string | null>(null);
  const [transitioning, setTransitioning] = useState(false);
  const [animationDone, setAnimationDone] = useState(false);
  const dashboardRef = useRef<HTMLDivElement>(null);
  const coinCleanupRef = useRef<(() => void) | null>(null);
  const [heldData, setHeldData] = useState<Summary | null>(null);
  const chartDataReady = useRef(false);
  const resolveChartData = useRef<(() => void) | null>(null);
  const returnTopTimerRef = useRef<number | null>(null);
  useEffect(
    () => () => {
      coinCleanupRef.current?.();
      if (returnTopTimerRef.current !== null)
        window.clearTimeout(returnTopTimerRef.current);
    },
    [],
  );
  useEffect(() => {
    if (navigationType !== "POP") return;
    coinCleanupRef.current?.();
    if (returnTopTimerRef.current !== null)
      window.clearTimeout(returnTopTimerRef.current);
    setHeldData(null);
    setTransitioning(false);
    setAnimationDone(false);
    setAnimatedTotal(null);
  }, [locationKey, navigationType]);
  const filters = new URLSearchParams(params);
  if (!filters.has("savings_status")) filters.set("savings_status", "ACTIVE");
  const query = "?" + filters.toString();
  const compassParams = new URLSearchParams(filters);
  compassFilterKeys.forEach((key) => compassParams.delete(key));
  const compassQuery = "?" + compassParams.toString();
  const state = useResource<Summary>(
    "/analytics/summary/" + query,
    version,
    true,
  );
  const compass = useResource<Summary>(
    "/analytics/summary/" + compassQuery,
    version,
    true,
  );
  const trend = useResource<{
    results: { snapshot_date: string; total_amount: string }[];
  }>("/analytics/trend/" + query, version, true);
  useLayoutEffect(() => {
    chartDataReady.current = heldData === null && !state.loading;
    if (chartDataReady.current) resolveChartData.current?.();
  }, [heldData, state.loading]);
  const waitForChartData = (signal: AbortSignal) => {
    if (chartDataReady.current || signal.aborted) return Promise.resolve();
    return new Promise<void>((resolve) => {
      const finish = () => {
        signal.removeEventListener("abort", finish);
        resolveChartData.current = null;
        resolve();
      };
      resolveChartData.current = finish;
      signal.addEventListener("abort", finish, { once: true });
    });
  };
  useEffect(() => {
    if (!transitioning || !animationDone || state.loading) return;
    setTransitioning(false);
    setAnimationDone(false);
    setAnimatedTotal(null);
    setHeldData(null);
    if (state.error) return;
    returnTopTimerRef.current = window.setTimeout(() => {
      if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches)
        window.scrollTo({ top: 0, behavior: "smooth" });
      returnTopTimerRef.current = null;
    }, 500);
  }, [transitioning, animationDone, state.loading, state.error]);
  useEffect(() => {
    const sections =
      dashboardRef.current?.querySelectorAll(".dashboard-motion");
    if (!sections) return;
    if (!("IntersectionObserver" in window)) {
      sections.forEach((section) => section.classList.add("is-visible"));
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-visible");
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.12 },
    );
    sections.forEach((section) => observer.observe(section));
    return () => observer.disconnect();
  }, [state.data, compass.data, trend.data]);
  if ((state.loading && !state.data) || (compass.loading && !compass.data))
    return <Loading />;
  if (state.error || compass.error || !state.data || !compass.data)
    return (
      <>
        <ErrorNotice error={state.error || compass.error} />
        <Button onClick={() => setVersion(version + 1)}>重新读取</Button>
      </>
    );
  const data = heldData ?? state.data;
  const compassData = compass.data;
  const rings = getCompassRings(compassData);
  const filterKeys = compassFilterKeys.filter((key) =>
    key === "legacy_owner" ? filters.has(key) : Boolean(filters.get(key)),
  );
  const hasCompassFilter = filterKeys.length > 0;
  const selected =
    filterKeys.length === 1
      ? rings
          .flatMap((ring) => ring.options)
          .find((option) => filters.get(option.key) === option.value)
      : undefined;
  const selectCompassOption = (
    option: CompassOption,
    source: { x: number; y: number },
  ) => {
    const clearing =
      selected?.key === option.key && selected.value === option.value;
    const start = animatedTotal ?? data.total_amount;
    const end = clearing ? compassData.total_amount : option.amount;
    coinCleanupRef.current?.();
    if (returnTopTimerRef.current !== null)
      window.clearTimeout(returnTopTimerRef.current);
    const motion = !window.matchMedia("(prefers-reduced-motion: reduce)")
      .matches;
    setHeldData(motion ? data : null);
    setTransitioning(motion);
    setAnimationDone(false);
    setAnimatedTotal(motion ? start : null);
    if (motion) {
      coinCleanupRef.current = flyCoin(
        source,
        dashboardRef.current,
        clearing ? "全部资产" : option.label,
        clearing ? 100 : option.percent,
        (progress) => setAnimatedTotal(interpolateMoney(start, end, progress)),
        () => setAnimationDone(true),
        () => setHeldData(null),
        waitForChartData,
      );
    }
    const next = new URLSearchParams(filters);
    compassFilterKeys.forEach((key) => next.delete(key));
    if (!clearing) next.set(option.key, option.value);
    next.delete("page");
    setParams(next);
  };
  const trendRows = trend.data?.results ?? [];
  const maturityRows = data.maturity_summary ?? [];
  const maturityTotal = sumMoney(maturityRows.map((row) => row.total_amount));
  const nearestMaturity = maturityRows.find((row) => row.record_count > 0);
  const savingsTotal = sumMoney(
    data.category_summary
      .filter((row) => row.category === "SAVINGS")
      .map((row) => row.total_amount),
  );
  const otherTotal = sumMoney(
    data.category_summary
      .filter((row) => row.category !== "SAVINGS")
      .map((row) => row.total_amount),
  );
  const categoryColors: Record<string, string> = {
    SAVINGS: "#6966c8",
    CURRENT: "#298d89",
    WEALTH_MANAGEMENT: "#9875b9",
    FUND: "#4e8abd",
    STOCK: "#9a668d",
    BOND: "#566dae",
    INSURANCE: "#4b8873",
  };
  const categoryColor = (code?: string) =>
    categoryColors[code ?? ""] ?? "#78849b";
  const memberCategories = data.category_summary.map((category) => ({
    label: category.category_display || category.category || "其他",
    color: categoryColor(category.category),
    values: data.owner_summary.map(
      (owner) =>
        data.owner_category_summary?.find(
          (row) =>
            row.user_id === owner.user_id &&
            row.owner === owner.owner &&
            row.category === category.category,
        )?.total_amount ?? "0",
    ),
  }));
  const activeScope = data.demo
    ? "演示数据"
    : filters.get("savings_status") === ""
      ? "全部状态"
      : data.status_choices.find(
          ([code]) => code === filters.get("savings_status"),
        )?.[1] || "筛选状态";
  const includesHistoricalRecords =
    !data.demo && filters.get("savings_status") !== "ACTIVE";
  const baseline = Number(compassData.total_amount);
  const scopeShare = new Intl.NumberFormat("zh-CN", {
    style: "percent",
    maximumFractionDigits: 2,
  }).format(
    baseline ? Number(selected?.amount ?? data.total_amount) / baseline : 0,
  );
  const totalLabel = selected
    ? `${selected.label}总额`
    : hasCompassFilter
      ? "所选资产总额"
      : includesHistoricalRecords
        ? "资产记录金额合计"
        : "家庭资产总额";
  const compassAmount = `¥${money(animatedTotal ?? data.total_amount)}`;
  // 用字形宽度估算字号上限，保留手机端金额的分位和小数。
  const amountPunctuation = compassAmount.replace(/[^,.]/g, "").length;
  const amountWidth =
    (compassAmount.length - amountPunctuation) * 0.6 + amountPunctuation * 0.25;
  const filterLabels = rings
    .flatMap((ring) => ring.options)
    .filter((option) => filters.get(option.key) === option.value)
    .map((option) => option.label);
  const scopeLabel = [
    activeScope,
    ...filterLabels,
    filters.get("owner"),
    hasCompassFilter && !filterLabels.length && !filters.get("owner")
      ? "已筛选"
      : "",
  ]
    .filter(Boolean)
    .join(" · ");
  const noDemoMaturity = data.demo && hasCompassFilter;
  const applyFilters = (next: URLSearchParams) => {
    coinCleanupRef.current?.();
    if (returnTopTimerRef.current !== null)
      window.clearTimeout(returnTopTimerRef.current);
    setTransitioning(false);
    setAnimationDone(false);
    setHeldData(null);
    setAnimatedTotal(null);
    setParams(next);
  };
  return (
    <div
      className={`dashboard${state.loading && !transitioning ? " dashboard-filtering" : ""}`}
      ref={dashboardRef}
    >
      <PageTitle
        title="家庭资金总览"
        detail={scopeLabel}
        actions={
          <>
            {data.demo && (
              <Link to="/login" className="button primary">
                登录查看真实资产
              </Link>
            )}
            {(hasCompassFilter ||
              filters.get("savings_status") !== "ACTIVE") && (
              <Button onClick={() => applyFilters(new URLSearchParams())}>
                清除筛选
              </Button>
            )}
            <Button onClick={() => setVersion(version + 1)}>刷新数据</Button>
          </>
        }
      />
      <div className="dashboard-hero dashboard-cockpit">
        <div className="dashboard-hero-main">
          <h2 className="dashboard-halo-heading">资金罗盘</h2>
          <div className="dashboard-hero-foot">
            {includesHistoricalRecords
              ? "包含历史状态记录，续存资金可能与当前资产重复"
              : "外圈成员 · 中圈银行 · 内圈类别"}
          </div>
          <div className="dashboard-structure" aria-label="资产结构金额">
            <div>
              <span>非储蓄类资产</span>
              <strong>¥{money(otherTotal)}</strong>
            </div>
            <div>
              <span>储蓄存款</span>
              <strong>¥{money(savingsTotal)}</strong>
            </div>
          </div>
          <div className="dashboard-cockpit-signal">
            <span className="dashboard-cockpit-dot" aria-hidden="true" />
            {hasCompassFilter ? "下方已按所选项目筛选" : "点选外围标签筛选资产"}
          </div>
        </div>
        <FundsCompass
          rings={rings}
          selected={selected}
          onSelect={selectCompassOption}
        >
          <span title={totalLabel}>{totalLabel}</span>
          <strong
            style={{ "--compass-amount-em": amountWidth } as CSSProperties}
          >
            {compassAmount}
          </strong>
          <small>
            {hasCompassFilter
              ? `占${includesHistoricalRecords ? "资产记录金额" : "家庭资产"} ${scopeShare}`
              : activeScope}
          </small>
        </FundsCompass>
        <div className="dashboard-hero-side">
          <div>
            <span className="dashboard-metric-icon" aria-hidden="true">
              ▤
            </span>
            <span>资金记录</span>
            <strong>{data.total_records}</strong>
            <small>笔</small>
          </div>
          <div>
            <span className="dashboard-metric-icon" aria-hidden="true">
              ◉
            </span>
            <span>涉及成员</span>
            <strong>{data.owner_count}</strong>
            <small>位</small>
          </div>
          <div>
            <span className="dashboard-metric-icon" aria-hidden="true">
              ↗
            </span>
            <span>
              最近到期月{nearestMaturity && ` · ${nearestMaturity.month}`}
            </span>
            <strong>
              {nearestMaturity
                ? `¥${money(nearestMaturity.total_amount)}`
                : "—"}
            </strong>
            <a href="#dashboard-maturity">查看到期计划</a>
          </div>
        </div>
      </div>
      <details className="dashboard-filter-panel">
        <summary>筛选资产视图</summary>
        <Filters
          params={filters}
          onChange={applyFilters}
          owners={data.owner_choices}
          legacyOwners={rings[0].options
            .filter((option) => option.key === "legacy_owner")
            .map((option) => [option.value, option.label])}
          banks={data.bank_choices}
          categories={data.category_choices}
          statuses={data.status_choices}
        />
      </details>
      <section
        id="dashboard-maturity"
        className="card dashboard-maturity dashboard-motion"
        aria-busy={state.loading || transitioning}
      >
        <div className="dashboard-maturity-title">
          <div>
            <h2>未来半年到期计划</h2>
            <p>
              {noDemoMaturity
                ? "演示数据暂未提供筛选后的到期时间明细。"
                : `存续中 · ${maturityRows.length ? `${maturityRows[0].month} 至 ${maturityRows.at(-1)?.month}` : "未来六个自然月"}`}
            </p>
          </div>
          {!noDemoMaturity && (
            <span className="dashboard-maturity-badge">
              合计 ¥{money(maturityTotal)}
            </span>
          )}
        </div>
        <div className="dashboard-maturity-content">
          <div className="dashboard-maturity-chart">
            <Chart
              aurora
              title="未来半年到期金额"
              compactAxis
              labels={maturityRows.map((row) => row.month.slice(5) + "月")}
              values={maturityRows.map((row) => row.total_amount)}
              colors={maturityRows.map((row) =>
                row === nearestMaturity ? "#b46b33" : "#879ec6",
              )}
              emptyText={
                noDemoMaturity ? "当前演示筛选下无可用到期数据" : "暂无到期计划"
              }
            />
          </div>
          {maturityRows.length > 0 && (
            <details
              className="dashboard-maturity-details"
              open={showMaturityDetails}
              onToggle={(event) =>
                setShowMaturityDetails(event.currentTarget.open)
              }
            >
              <summary>到期明细</summary>
              <div className="dashboard-maturity-table table-wrap">
                <table aria-label="未来半年到期明细">
                  <thead>
                    <tr>
                      <th>月份</th>
                      <th>笔数</th>
                      <th className="money">到期金额</th>
                    </tr>
                  </thead>
                  <tbody>
                    {maturityRows.map((row) => (
                      <tr
                        key={row.month}
                        className={
                          row === nearestMaturity ? "is-nearest" : undefined
                        }
                      >
                        <td>
                          {row.month}
                          {row === nearestMaturity && <small>最近</small>}
                        </td>
                        <td>{row.record_count}</td>
                        <td className="money">¥{money(row.total_amount)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {!maturityRows.length && (
                  <div className="empty">暂无到期计划数据</div>
                )}
              </div>
            </details>
          )}
        </div>
      </section>
      <div className="dashboard-section-heading dashboard-motion">
        <div>
          <h2>资产透视</h2>
        </div>
        <span>{scopeLabel}</span>
      </div>
      <div
        className="dashboard-charts"
        aria-busy={state.loading || transitioning}
      >
        <section className="card dashboard-chart-card dashboard-motion">
          <div className="dashboard-chart-heading">
            <h3>银行分布</h3>
            <span>按金额排序</span>
          </div>
          <Chart
            aurora
            title="银行资金分布"
            type="horizontalBar"
            labels={data.bank_summary.map(
              (row) => row.bank_display || row.bank || "未填写银行",
            )}
            values={data.bank_summary.map((row) => row.total_amount)}
            colors="#6966c8"
            shareOf={data.total_amount}
          />
        </section>
        <section className="card dashboard-chart-card dashboard-motion">
          <div className="dashboard-chart-heading">
            <h3>资产类别</h3>
            <span>资金结构</span>
          </div>
          <Chart
            aurora
            type="horizontalBar"
            title="资产类别分布"
            labels={data.category_summary.map(
              (row) => row.category_display || row.category || "未填写类别",
            )}
            values={data.category_summary.map((row) => row.total_amount)}
            colors={data.category_summary.map((row) =>
              categoryColor(row.category),
            )}
            shareOf={data.total_amount}
          />
        </section>
        <section className="card dashboard-chart-card dashboard-motion">
          <div className="dashboard-chart-heading">
            <h3>成员资产结构</h3>
            <span>按类别分层</span>
          </div>
          <StackedChart
            aurora
            labels={data.owner_summary.map(
              (row) => row.first_name || row.owner || "待核对所有者",
            )}
            series={memberCategories}
            totals={data.owner_summary.map((row) => row.total_amount)}
          />
        </section>
      </div>
      <ErrorNotice error={trend.error} />
      {trendRows.length > 0 && (
        <section className="card dashboard-trend dashboard-motion">
          <div className="dashboard-chart-heading">
            <h3>资金快照历史趋势</h3>
            <span>存续资产 · 仅按成员筛选</span>
          </div>
          <Chart
            aurora
            title="资金快照趋势"
            compactAxis
            type="line"
            labels={trendRows.map((row) => row.snapshot_date)}
            values={trendRows.map((row) => row.total_amount)}
          />
        </section>
      )}
      <details className="card dashboard-members dashboard-motion">
        <summary>成员明细</summary>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>成员</th>
                <th>记录数量</th>
                <th className="money">金额</th>
              </tr>
            </thead>
            <tbody>
              {data.owner_summary.map((row, index) => (
                <tr key={index}>
                  <td className="break">
                    {row.first_name || row.owner || "待核对所有者"}
                    <span className="dashboard-member-track" aria-hidden="true">
                      <span
                        style={{
                          width: `${Number(data.total_amount) ? (Number(row.total_amount) / Number(data.total_amount)) * 100 : 0}%`,
                        }}
                      />
                    </span>
                  </td>
                  <td>{row.record_count}</td>
                  <td className="money">¥{money(row.total_amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {!data.owner_summary.length && (
            <div className="empty">暂无符合筛选的资产</div>
          )}
        </div>
      </details>
    </div>
  );
}
