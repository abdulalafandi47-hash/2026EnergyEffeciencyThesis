/**
 * Line chart of one or more equally spaced series (e.g. hourly temperatures over a week).
 * It joins exactly the given values with straight lines; nothing is smoothed or invented.
 */
import { formatTick, linearScale, niceTicks } from './scales';
import { svg } from './svg';

export interface Series {
  name: string;
  values: readonly number[];
  dashed?: boolean;
}

export interface SeriesChartInput {
  title: string;
  unit: string;
  xLabel: string;
  series: readonly Series[];
  /** Label under every n-th point (e.g. day names); optional. */
  xTicks?: ReadonlyArray<{ index: number; label: string }>;
}

const W = 720;
const H = 280;
const M = { l: 56, r: 14, t: 26, b: 40 };
const COLORS = ['var(--chart-1, #e07b39)', 'var(--chart-2, #4aa3df)', 'var(--chart-3, #8bc34a)', 'var(--chart-4, #c678dd)'];

export function buildSeriesChart(input: SeriesChartInput): SVGSVGElement {
  const all = input.series.flatMap((s) => s.values).filter(Number.isFinite);
  const lo = all.length ? Math.min(...all) : 0;
  const hi = all.length ? Math.max(...all) : 1;
  const ticks = niceTicks(lo, hi === lo ? lo + 1 : hi, 5);
  const y = linearScale([ticks[0]!, ticks[ticks.length - 1]!], [H - M.b, M.t]);
  const n = Math.max(...input.series.map((s) => s.values.length), 2);
  const x = linearScale([0, n - 1], [M.l, W - M.r]);
  const range = (s: Series): string => (s.values.length ? `${formatTick(Math.min(...s.values))} to ${formatTick(Math.max(...s.values))} ${input.unit}` : 'no data');

  const root = svg('svg', { viewBox: `0 0 ${W} ${H}`, class: 'chart series-chart', role: 'img', preserveAspectRatio: 'xMidYMid meet' });
  root.setAttribute('aria-label', `${input.title}. ` + input.series.map((s) => `${s.name}: ${range(s)}`).join('; ') + '.');
  root.append(svg('title', {}, input.title), svg('text', { x: 4, y: 14, class: 'chart-note' }, `${input.title} (${input.unit})`));
  for (const t of ticks) {
    root.append(
      svg('line', { x1: M.l, x2: W - M.r, y1: y(t), y2: y(t), class: 'grid-line' }),
      svg('text', { x: M.l - 6, y: y(t) + 4, 'text-anchor': 'end', class: 'tick', 'data-tick': 'y' }, formatTick(t)),
    );
  }
  for (const t of input.xTicks ?? []) root.append(svg('text', { x: x(t.index), y: H - M.b + 16, 'text-anchor': 'middle', class: 'tick' }, t.label));
  root.append(svg('text', { x: (M.l + W - M.r) / 2, y: H - 6, 'text-anchor': 'middle', class: 'axis-label' }, input.xLabel));
  input.series.forEach((s, k) => {
    const color = COLORS[k % COLORS.length]!;
    const points = s.values.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
    root.append(svg('polyline', { points, fill: 'none', stroke: color, 'stroke-width': 1.6, 'stroke-dasharray': s.dashed ? '5 3' : undefined, 'data-series': s.name }));
    root.append(svg('text', { x: M.l + 8 + k * 150, y: M.t + 12, class: 'legend', fill: color }, `${s.dashed ? '- - ' : '— '}${s.name}`));
  });
  return root;
}
