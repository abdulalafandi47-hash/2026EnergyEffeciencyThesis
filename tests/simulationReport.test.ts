/**
 * The simulation report only formats numbers the engine produced. Weather is SYNTHETIC.
 */
import { describe, expect, it } from 'vitest';
import { buildSimulationReport, renderHourlyCsv, renderMarkdown, renderSimulationJson } from '../src/report';
import { DEFAULT_SIMULATION_SETTINGS, describeChange, runComparison, SETTING_LABELS } from '../src/simulation';
import type { Scenario } from '../src/simulation';
import { syntheticWeather } from '../src/weather';
import { completeExample, MATERIALS } from './helpers/simulation';

const scenario: Scenario = { name: 'Low-g glazing', changes: [{ kind: 'glazing-g', value: 0.3 }] };
const cmp = runComparison(completeExample(), MATERIALS, syntheticWeather(), DEFAULT_SIMULATION_SETTINGS, [scenario]);
if (!cmp.ok) throw new Error(cmp.errors.join());
const result = cmp.baseline;
const variant = cmp.variants[0]!;
if (!variant.ok) throw new Error('variant failed');
const input = {
  title: 'Test simulation report', notes: '', generatedAt: new Date('2026-12-14T10:00:00Z'), result, settingLabels: SETTING_LABELS,
  scenarios: [{ name: scenario.name, changes: scenario.changes.map((c) => describeChange(c, MATERIALS)), result: variant.result, comparison: variant.comparison, errors: [] }],
};

describe('simulation report', () => {
  const model = buildSimulationReport(input);
  const md = renderMarkdown(model);

  it('states the annual cooling demand, the intensity and the peak exactly as calculated', () => {
    expect(md).toContain(result.annual.coolingKWh.toFixed(1));
    expect(md).toContain(result.annual.coolingKWhPerM2.toFixed(2));
    expect(md).toContain((result.annual.peakCoolingW / 1000).toFixed(2));
  });

  it('identifies the weather data, the inputs and the engine version for reproducibility', () => {
    expect(md).toContain(result.weather.fingerprint);
    expect(md).toContain(result.inputFingerprint);
    expect(md).toContain(result.engineVersion);
  });

  it('warns about synthetic weather and says the model is verified, not validated', () => {
    expect(model.banners.join(' ')).toMatch(/SYNTHETIC/);
    expect(model.banners.join(' ')).toMatch(/not been validated/i);
  });

  it('lists every setting, every assumption and the monthly results', () => {
    for (const label of Object.values(SETTING_LABELS)) expect(md).toContain(label);
    for (const a of result.assumptions) expect(md).toContain(a.slice(0, 40));
    expect(md).toMatch(/\| Jul \|/);
  });

  it('compares each scenario with the baseline (difference and percentage)', () => {
    expect(md).toContain('Low-g glazing');
    expect(md).toContain(variant.comparison.cooling.difference.toFixed(1));
    expect(md).toContain(variant.comparison.cooling.percent!.toFixed(1));
  });

  it('never claims compliance', () => {
    expect(md).not.toMatch(/\bcomplies\b|\bcompliant\b/i);
  });
});

describe('data exports', () => {
  it('hourly CSV has a header and 8760 rows with the engine values', () => {
    const lines = renderHourlyCsv(result).trim().split('\n');
    expect(lines).toHaveLength(8761);
    expect(lines[0]).toMatch(/month,day,hour,outdoor_C,air_C,operative_C,cooling_W,heating_W,solar_gains_W,internal_gains_W/);
    const peak = result.hourly.coolingW.indexOf(result.annual.peakCoolingW);
    expect(Number(lines[peak + 1]!.split(',')[6])).toBeCloseTo(result.annual.peakCoolingW, 3);
  });

  it('JSON export holds the settings, the annual and monthly results and the fingerprints', () => {
    const data = JSON.parse(renderSimulationJson(input)) as { annual: unknown; settings: unknown; inputFingerprint: string; monthly: unknown[] };
    expect(data.annual).toEqual(result.annual);
    expect(data.settings).toEqual(result.settings);
    expect(data.inputFingerprint).toBe(result.inputFingerprint);
    expect(data.monthly).toHaveLength(12);
  });
});
