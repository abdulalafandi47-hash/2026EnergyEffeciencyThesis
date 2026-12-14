// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { buildSeriesChart } from '../src/charts';

describe('time-series line chart', () => {
  it('draws one line per series through exactly the given points', () => {
    const chart = buildSeriesChart({ title: 'Week', unit: '°C', xLabel: 'hour', series: [{ name: 'Outdoor', values: [10, 20, 15] }, { name: 'Indoor', values: [22, 23, 24], dashed: true }] });
    const lines = chart.querySelectorAll('polyline');
    expect(lines).toHaveLength(2);
    expect(lines[0]!.getAttribute('points')!.trim().split(/\s+/)).toHaveLength(3);
    expect(lines[1]!.getAttribute('stroke-dasharray')).toBeTruthy();
  });

  it('describes the data for screen readers (range of each series)', () => {
    const chart = buildSeriesChart({ title: 'Week', unit: '°C', xLabel: 'hour', series: [{ name: 'Outdoor', values: [10, 20, 15] }] });
    expect(chart.getAttribute('aria-label')).toMatch(/Outdoor: 10 to 20 °C/);
  });

  it('the y axis covers every value (no clipping)', () => {
    const chart = buildSeriesChart({ title: 'Load', unit: 'W', xLabel: 'hour', series: [{ name: 'Cooling', values: [0, 1234, 50] }] });
    const ticks = Array.from(chart.querySelectorAll('[data-tick="y"]')).map((t) => Number(t.textContent));
    expect(Math.max(...ticks)).toBeGreaterThanOrEqual(1234);
    expect(Math.min(...ticks)).toBeLessThanOrEqual(0);
  });

  it('copes with an empty or constant series', () => {
    expect(() => buildSeriesChart({ title: 'x', unit: 'W', xLabel: 'h', series: [{ name: 'a', values: [] }] })).not.toThrow();
    expect(() => buildSeriesChart({ title: 'x', unit: 'W', xLabel: 'h', series: [{ name: 'a', values: [5, 5, 5] }] })).not.toThrow();
  });
});
