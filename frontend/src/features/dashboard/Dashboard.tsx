import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useResource } from "../../lib/resource";
import type { Summary } from "../../lib/types";
import { interpolateMoney, money, sumMoney } from "../../lib/money";
import { Button, ErrorNotice, Loading, PageTitle } from "../../components/ui";
import Filters from "../../components/Filters";
import Chart from "../../components/Chart";
import StackedChart from "../../components/StackedChart";
import { lightChartMarks } from "../../components/chartMarkReveal";
import { createBeamMotion, elementCenter } from "./beamMotion";

const orbitColors = ["#6966e8", "#2ccbbb", "#ffad6f", "#7ab6ff", "#b79eea"];
const captureDuration = 420;
const revealDuration = 1000;

function percentages(amounts: number[]): number[] {
  const total = amounts.reduce((sum, amount) => sum + amount, 0);
  if (!total) return amounts.map(() => 0);
  const exact = amounts.map((amount) => (amount / total) * 100);
  const result = exact.map(Math.floor);
  const remainder = 100 - result.reduce((sum, value) => sum + value, 0);
  exact
    .map((value, index) => ({ index, fraction: value - result[index] }))
    .sort((left, right) => right.fraction - left.fraction)
    .slice(0, remainder)
    .forEach(({ index }) => result[index]++);
  return result;
}

function flyCoin(
  source: HTMLElement,
  dashboard: HTMLDivElement | null,
  label: string,
  percent: number,
  onMorphProgress: (progress: number) => void,
  onComplete: () => void,
  onFadeOut: () => void,
  waitForChartData: (signal: AbortSignal) => Promise<void>,
) {
  const charts = dashboard?.querySelector<HTMLElement>(".dashboard-charts");
  if (!dashboard || !charts) {
    onComplete();
    return () => {};
  }
  const spark = dashboard?.querySelector<HTMLElement>(".dashboard-orbit-spark");
  const point = spark?.querySelector<HTMLElement>(
    ".dashboard-orbit-spark-point",
  );
  spark?.classList.add("is-transmuting");
  const sourceBounds = source.getBoundingClientRect();
  const start = (point ?? source).getBoundingClientRect();
  const core = dashboard?.querySelector<HTMLElement>(".dashboard-orbit-core");
  const coreBounds = core?.getBoundingClientRect();
  const coreOffsetX = coreBounds
    ? coreBounds.left + coreBounds.width / 2 - start.left - start.width / 2
    : 0;
  const coreOffsetY = coreBounds
    ? coreBounds.top + coreBounds.height / 2 - start.top - start.height / 2
    : 0;
  const centerX = coreBounds
    ? coreBounds.left + coreBounds.width / 2
    : window.innerWidth / 2;
  const centerY = Math.max(
    (coreBounds
      ? coreBounds.top + coreBounds.height / 2
      : start.top + start.height / 2) + 180,
    window.innerHeight * 0.72,
  );
  const offsetX = centerX - start.left - start.width / 2;
  const offsetY = centerY - start.top - start.height / 2;
  const animations = new Set<Animation>();
  const controller = new AbortController();
  const revealedTargets = new Set<HTMLElement>();
  const beams = createBeamMotion();
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  let cancelScroll: (() => void) | null = null;
  let progressFrame: number | null = null;
  let stopped = false;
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
  coin.style.left = `${start.left + start.width / 2 - 22}px`;
  coin.style.top = `${start.top + start.height / 2 - 22}px`;
  const getLightTargets = () => {
    const elements =
      dashboard?.querySelectorAll<HTMLElement>(
        '.chart, canvas[role="img"], .dashboard-maturity-table',
      ) ?? [];
    const targets = new Set<HTMLElement>();
    for (const element of elements) {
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
    element: HTMLElement,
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
    coin.remove();
    point?.classList.remove("is-hit");
    spark?.classList.remove("is-transmuting");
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
      const capture = point
        ? beams.travel(
            {
              x: sourceBounds.left + sourceBounds.width / 2,
              y: sourceBounds.top + sourceBounds.height / 2,
            },
            point,
            { kind: "capture", duration: captureDuration },
          )
        : Promise.resolve();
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
      point?.classList.add("is-hit");
      coin.classList.add("is-morphing");
      document.body.append(coin);
      await play(
        coin,
        [
          { transform: "translate(0, 0) scale(.14)", opacity: 0.9 },
          {
            transform: `translate(${coreOffsetX * 0.5}px, ${coreOffsetY * 0.5}px) scale(.5)`,
            opacity: 1,
            offset: 0.5,
          },
          {
            transform: `translate(${coreOffsetX}px, ${coreOffsetY}px) scale(1)`,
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
            transform: `translate(${coreOffsetX}px, ${coreOffsetY}px) scale(1)`,
            opacity: 1,
          },
          {
            transform: `translate(${offsetX}px, ${offsetY}px) scale(1)`,
            opacity: 1,
          },
        ],
        430,
      );
      coin.classList.remove("is-descending");
      point?.classList.remove("is-hit");
      spark?.classList.remove("is-transmuting");
      await waitForChartData(controller.signal);
      if (stopped) return;
      if (!charts.isConnected) {
        onComplete();
        return;
      }
      const chartTargets = getLightTargets();
      const groups: (typeof chartTargets)[] = [];
      // 按视口可容纳的落点分组，等滚动结束后再发射该组光束。
      for (const target of chartTargets) {
        const group = groups.at(-1) ?? [];
        const centers = [...group, target].map(
          ({ impact }) => elementCenter(impact).y,
        );
        if (
          !group.length ||
          Math.max(...centers) - Math.min(...centers) > innerHeight - 128
        ) {
          groups.push([target]);
        } else {
          group.push(target);
        }
      }
      const scrollToGroup = (group: typeof chartTargets) => {
        const bounds = group.map(({ impact }) =>
          impact.getBoundingClientRect(),
        );
        const top = Math.min(...bounds.map((box) => box.top));
        const bottom = Math.max(...bounds.map((box) => box.bottom));
        // 图表整体放不下时，确保每个落点仍在视口内。
        return scrollToTargets(
          bottom - top <= innerHeight - 128
            ? bounds
            : bounds.map(
                (box) => new DOMRect(0, box.top + box.height / 2, 0, 0),
              ),
        );
      };
      const [firstGroup, ...remainingGroups] = groups;
      const launchY = Math.min(centerY, innerHeight - 32);
      const launchOffsetY = offsetY + launchY - centerY;
      await Promise.all([
        firstGroup ? scrollToGroup(firstGroup) : Promise.resolve(),
        play(
          coin,
          [
            {
              transform: `translate(${offsetX}px, ${offsetY}px) scale(1) rotate(0)`,
            },
            {
              transform: `translate(${offsetX}px, ${launchOffsetY}px) scale(2.5) rotate(720deg)`,
            },
          ],
          520,
        ),
      ]);
      if (stopped) return;
      const highlighted = new Set<HTMLElement>();
      const launch = (group: typeof chartTargets) =>
        Promise.all(
          group.map(async ({ impact, card }, index) => {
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
              transform: `translate(${offsetX}px, ${launchOffsetY}px) scale(2.5)`,
              opacity: 1,
            },
            {
              transform: `translate(${offsetX}px, ${launchOffsetY}px) scale(3.3)`,
              opacity: 0,
            },
          ],
          220,
        ),
        firstGroup ? launch(firstGroup) : Promise.resolve(),
      ]);
      for (const group of remainingGroups) {
        await scrollToGroup(group);
        if (stopped) return;
        await launch(group);
      }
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
  const [version, setVersion] = useState(0);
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
  const filters = new URLSearchParams(params);
  if (!filters.has("savings_status")) filters.set("savings_status", "ACTIVE");
  const query = "?" + filters.toString();
  const compassParams = new URLSearchParams(filters);
  compassParams.delete("category");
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
  const selectedCategory = filters.get("category");
  const trendRows = trend.data?.results ?? [];
  const maturityRows = data.maturity_summary ?? [];
  const maturityTotal = sumMoney(maturityRows.map((row) => row.total_amount));
  const maturityPeak = Math.max(
    0,
    ...maturityRows.map((row) => Number(row.total_amount)),
  );
  const rankedCategories = [...compassData.category_summary]
    .filter((row) => Number(row.total_amount) > 0)
    .sort(
      (left, right) => Number(right.total_amount) - Number(left.total_amount),
    );
  const focusedCategory = rankedCategories.find(
    (row) => row.category === selectedCategory,
  );
  const orbitTotal = rankedCategories.reduce(
    (total, row) => total + Number(row.total_amount),
    0,
  );
  const orbitAmounts = rankedCategories.map((row) => Number(row.total_amount));
  const orbitPercentages = percentages(orbitAmounts);
  const savingsTotal = sumMoney(
    compassData.category_summary
      .filter((row) => row.category === "SAVINGS")
      .map((row) => row.total_amount),
  );
  const otherTotal = sumMoney(
    compassData.category_summary
      .filter((row) => row.category !== "SAVINGS")
      .map((row) => row.total_amount),
  );
  let orbitPosition = 0;
  const orbitGradient = orbitTotal
    ? `conic-gradient(from -90deg, ${orbitAmounts
        .map((amount, index) => {
          const start = orbitPosition;
          orbitPosition += (amount / orbitTotal) * 100;
          const color =
            focusedCategory &&
            rankedCategories[index]?.category !== selectedCategory
              ? "#dbe3f2"
              : orbitColors[index % orbitColors.length];
          return `${color} ${start}% ${orbitPosition}%`;
        })
        .join(", ")})`
    : "conic-gradient(from -90deg, #d8e2f5 0% 100%)";
  const memberCategories = data.category_summary.map((category) => ({
    label: category.category_display || category.category || "其他",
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
  return (
    <div
      className={`dashboard${state.loading && !transitioning ? " dashboard-filtering" : ""}`}
      ref={dashboardRef}
    >
      <PageTitle
        title="家庭资金总览"
        detail="看清每一份资产的去向，规划家庭的下一步。"
        actions={
          <Button onClick={() => setVersion(version + 1)}>刷新数据</Button>
        }
      />
      {data.demo && (
        <section className="dashboard-login-prompt" aria-label="登录提示">
          <div>
            <h2>当前展示演示数据</h2>
            <p>登录后查看真实的家庭资产、成员和资金趋势。</p>
          </div>
          <Link to="/login" className="button primary">
            登录查看真实资产
          </Link>
        </section>
      )}
      <div className="dashboard-hero dashboard-cockpit">
        <div className="dashboard-hero-main">
          <div className="dashboard-eyebrow">
            FAMILY PORTFOLIO · {activeScope}
          </div>
          <h2 className="dashboard-halo-heading">资金罗盘</h2>
          <div className="dashboard-hero-foot">
            {includesHistoricalRecords
              ? "包含历史状态记录，续存资金可能与当前资产重复"
              : "每一道光，代表一类真实资产。"}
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
            {focusedCategory
              ? "罗盘保留全部类别 · 下方已筛选"
              : "点击类别聚焦罗盘并筛选下方视图"}
          </div>
        </div>
        <section className="dashboard-orbit" aria-label="资金光环">
          <div className="dashboard-orbit-field" aria-hidden="true">
            <span className="dashboard-orbit-track dashboard-orbit-track-outer" />
            <span className="dashboard-orbit-track dashboard-orbit-track-inner" />
            <span className="dashboard-orbit-flow" />
            <span className="dashboard-orbit-spark">
              <span className="dashboard-orbit-spark-point" />
            </span>
            <span className="dashboard-orbit-aura" />
            {Array.from({ length: 16 }, (_, index) => (
              <span
                key={index}
                className="dashboard-orbit-beam"
                style={{
                  transform: `rotate(${index * 22.5}deg)`,
                  animationDelay: `${index * -0.22}s`,
                }}
              />
            ))}
            <span
              className="dashboard-orbit-progress"
              style={{ background: orbitGradient }}
            />
          </div>
          <div className="dashboard-orbit-core">
            <span>
              {includesHistoricalRecords ? "资产记录金额合计" : "家庭资产总额"}
            </span>
            <strong>¥{money(animatedTotal ?? data.total_amount)}</strong>
            <small>
              {focusedCategory
                ? `已筛选 · ${focusedCategory.category_display}`
                : activeScope}
            </small>
          </div>
          <div className="dashboard-orbit-nodes">
            {rankedCategories.map((row, index) => {
              const angle =
                -Math.PI / 2 +
                (Math.PI * 2 * index) / rankedCategories.length +
                (rankedCategories.length === 4 ? Math.PI / 4 : 0);
              return (
                <button
                  key={row.category || index}
                  type="button"
                  className={`dashboard-orbit-node${focusedCategory ? (selectedCategory === row.category ? " is-selected" : " is-muted") : ""}`}
                  style={
                    {
                      "--node-x": `${Math.cos(angle) * 220}px`,
                      "--node-y": `${Math.sin(angle) * 220}px`,
                    } as React.CSSProperties
                  }
                  onClick={(event) => {
                    const clearingCategory = selectedCategory === row.category;
                    const startAmount = animatedTotal ?? data.total_amount;
                    const targetAmount = clearingCategory
                      ? compassData.total_amount
                      : row.total_amount;
                    coinCleanupRef.current?.();
                    if (returnTopTimerRef.current !== null)
                      window.clearTimeout(returnTopTimerRef.current);
                    if (
                      !window.matchMedia("(prefers-reduced-motion: reduce)")
                        .matches
                    ) {
                      setHeldData(data);
                      setTransitioning(true);
                      setAnimationDone(false);
                      setAnimatedTotal(startAmount);
                      coinCleanupRef.current = flyCoin(
                        event.currentTarget,
                        dashboardRef.current,
                        clearingCategory
                          ? "全部资产"
                          : row.category_display || row.category || "资产",
                        clearingCategory ? 100 : orbitPercentages[index],
                        (progress) =>
                          setAnimatedTotal(
                            interpolateMoney(
                              startAmount,
                              targetAmount,
                              progress,
                            ),
                          ),
                        () => setAnimationDone(true),
                        () => setHeldData(null),
                        waitForChartData,
                      );
                    } else {
                      setTransitioning(false);
                      setAnimationDone(false);
                      setHeldData(null);
                      setAnimatedTotal(null);
                    }
                    const next = new URLSearchParams(filters);
                    if (clearingCategory) next.delete("category");
                    else next.set("category", row.category || "");
                    next.delete("page");
                    setParams(next);
                  }}
                  aria-label={`聚焦${row.category_display || row.category}，占比${orbitPercentages[index]}%`}
                  aria-pressed={selectedCategory === row.category}
                >
                  <span
                    className="dashboard-orbit-node-icon"
                    style={{ color: orbitColors[index % orbitColors.length] }}
                    aria-hidden="true"
                  >
                    ¥
                  </span>
                  <span className="dashboard-orbit-node-text">
                    <span>{row.category_display || row.category}</span>
                    <strong>{orbitPercentages[index]}%</strong>
                  </span>
                </button>
              );
            })}
          </div>
          <div className="dashboard-halo-caption">
            分类占比合计 {orbitTotal ? 100 : 0}% · {rankedCategories.length}{" "}
            类资产
          </div>
        </section>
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
            <span>家庭成员</span>
            <strong>{data.owner_count}</strong>
            <small>位</small>
          </div>
          <div>
            <span className="dashboard-metric-icon" aria-hidden="true">
              ↗
            </span>
            <span>未来半年到期</span>
            <strong>
              {data.demo && selectedCategory ? "—" : `¥${money(maturityTotal)}`}
            </strong>
          </div>
        </div>
      </div>
      <details className="dashboard-filter-panel">
        <summary>筛选资产视图</summary>
        <Filters
          params={filters}
          onChange={(next) => {
            coinCleanupRef.current?.();
            if (returnTopTimerRef.current !== null)
              window.clearTimeout(returnTopTimerRef.current);
            setTransitioning(false);
            setAnimationDone(false);
            setHeldData(null);
            setAnimatedTotal(null);
            setParams(next);
          }}
          owners={data.owner_choices}
          banks={data.bank_choices}
          categories={data.category_choices}
          statuses={data.status_choices}
        />
      </details>
      <div className="dashboard-section-heading dashboard-motion">
        <div>
          <span className="dashboard-kicker">PORTFOLIO INSIGHTS</span>
          <h2>资产透视</h2>
        </div>
        <span>使用上方筛选条件查看银行、类别与成员数据</span>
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
            labels={data.bank_summary.map((row) => row.bank_display || "")}
            values={data.bank_summary.map((row) => row.total_amount)}
          />
        </section>
        <section className="card dashboard-chart-card dashboard-motion">
          <div className="dashboard-chart-heading">
            <h3>资产类别</h3>
            <span>资金结构</span>
          </div>
          <Chart
            aurora
            type="doughnut"
            title="资产类别分布"
            labels={data.category_summary.map(
              (row) => row.category_display || "",
            )}
            values={data.category_summary.map((row) => row.total_amount)}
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
              (row) => row.first_name || "待核对所有者",
            )}
            series={memberCategories}
          />
        </section>
      </div>
      <section className="card dashboard-maturity dashboard-motion">
        <div className="dashboard-maturity-title">
          <div>
            <span className="dashboard-kicker">UPCOMING CASH FLOW</span>
            <h2>未来半年到期计划</h2>
            <p>
              {data.demo && selectedCategory
                ? "演示数据暂未提供按类别的到期时间明细。"
                : "仅统计当前筛选范围内、存续中且已填写到期日的资产。"}
            </p>
          </div>
          <span className="dashboard-maturity-badge">未来 6 个月</span>
        </div>
        <div className="dashboard-maturity-content">
          <div className="dashboard-maturity-chart">
            <Chart
              aurora
              title="未来半年到期金额"
              labels={maturityRows.map((row) => row.month.slice(5) + "月")}
              values={maturityRows.map((row) => row.total_amount)}
            />
          </div>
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
                {maturityRows.map((row, index) => (
                  <tr key={row.month}>
                    <td>
                      {row.month}
                      <span
                        className="dashboard-maturity-meter"
                        aria-hidden="true"
                      >
                        <span
                          style={{
                            width: `${maturityPeak ? (Number(row.total_amount) / maturityPeak) * 100 : 0}%`,
                            animationDelay: `${index * 80}ms`,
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
            {!maturityRows.length && (
              <div className="empty">暂无到期计划数据</div>
            )}
          </div>
        </div>
      </section>
      <ErrorNotice error={trend.error} />
      {trendRows.length > 0 && (
        <section className="card dashboard-trend dashboard-motion">
          <div className="dashboard-chart-heading">
            <h3>资金快照历史趋势</h3>
            <span>每日 ACTIVE 快照</span>
          </div>
          <p className="section-note">
            仅跟随所有者筛选；其他筛选用于实时统计。
          </p>
          <Chart
            aurora
            title="资金快照趋势"
            type="line"
            labels={trendRows.map((row) => row.snapshot_date)}
            values={trendRows.map((row) => row.total_amount)}
          />
        </section>
      )}
      <section className="card dashboard-members dashboard-motion">
        <h2>成员明细</h2>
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
                    {row.first_name || "待核对所有者"}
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
      </section>
    </div>
  );
}
