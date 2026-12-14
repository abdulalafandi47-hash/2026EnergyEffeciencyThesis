/**
 * Energy-efficiency scenarios: each variant is the baseline with stated changes, simulated by the
 * same engine. Weather is SYNTHETIC; materials are the illustrative built-in ones.
 */
import { describe, expect, it } from 'vitest';
import { applyScenario, compareResults, DEFAULT_SIMULATION_SETTINGS, describeChange, runComparison, runSimulation } from '../src/simulation';
import type { Scenario } from '../src/simulation';
import { syntheticWeather } from '../src/weather';
import { completeExample, MATERIALS } from './helpers/simulation';

const weather = syntheticWeather();
const base = completeExample();
const settings = DEFAULT_SIMULATION_SETTINGS;
const insulation = MATERIALS.find((m) => m.category === 'EPS')!;

describe('applying a scenario', () => {
  it('never changes the baseline project or settings', () => {
    const before = JSON.stringify({ base, settings });
    applyScenario(base, settings, { name: 'x', changes: [{ kind: 'glazing-g', value: 0.3 }, { kind: 'orientation', deg: 90 }, { kind: 'add-layer', target: 'roof', materialId: insulation.id, thicknessM: 0.1, position: 'outside' }] }, MATERIALS);
    expect(JSON.stringify({ base, settings })).toBe(before);
  });

  it('sets every glazing g-value and records the scenario as the source', () => {
    const v = applyScenario(base, settings, { name: 'low g', changes: [{ kind: 'glazing-g', value: 0.35 }] }, MATERIALS);
    if (!v.ok) throw new Error(v.errors.join());
    const glazing = v.project.components.filter((c) => c.type === 'window' || c.type === 'glazed-door');
    expect(glazing.length).toBeGreaterThan(0);
    for (const g of glazing) if (g.type === 'window' || g.type === 'glazed-door') expect(g.gValue).toMatchObject({ value: 0.35, status: 'user-defined', source: expect.stringMatching(/scenario/i) });
  });

  it('adds a layer on the outside of every exterior wall', () => {
    const v = applyScenario(base, settings, { name: 'ETICS', changes: [{ kind: 'add-layer', target: 'exterior-walls', materialId: insulation.id, thicknessM: 0.08, position: 'outside' }] }, MATERIALS);
    if (!v.ok) throw new Error(v.errors.join());
    for (const w of v.project.components) if (w.type === 'exterior-wall') expect(w.construction.layers.at(-1)).toEqual({ materialId: insulation.id, thicknessM: 0.08 });
  });

  it('changes settings for orientation, ventilation, setpoint, gains and absorptance', () => {
    const v = applyScenario(base, settings, { name: 's', changes: [{ kind: 'orientation', deg: 45 }, { kind: 'air-changes', ach: 1 }, { kind: 'cooling-setpoint', c: 27 }, { kind: 'internal-gains', wPerM2: 6 }, { kind: 'roof-absorptance', value: 0.3 }, { kind: 'wall-absorptance', value: 0.4 }] }, MATERIALS);
    if (!v.ok) throw new Error(v.errors.join());
    expect(v.settings).toMatchObject({ orientationDeg: 45, airChangesPerHour: 1, coolingSetpointC: 27, internalGainsWPerM2: 6, roofSolarAbsorptance: 0.3, wallSolarAbsorptance: 0.4 });
  });

  it('refuses an unknown material or an impossible value', () => {
    expect(applyScenario(base, settings, { name: 'bad', changes: [{ kind: 'add-layer', target: 'roof', materialId: 'nope', thicknessM: 0.1, position: 'outside' }] }, MATERIALS).ok).toBe(false);
    expect(applyScenario(base, settings, { name: 'bad', changes: [{ kind: 'glazing-g', value: 1.5 }] }, MATERIALS).ok).toBe(false);
    expect(applyScenario(base, settings, { name: 'bad', changes: [{ kind: 'add-layer', target: 'roof', materialId: insulation.id, thicknessM: 0, position: 'outside' }] }, MATERIALS).ok).toBe(false);
  });

  it('describes each change in words', () => {
    expect(describeChange({ kind: 'add-layer', target: 'roof', materialId: insulation.id, thicknessM: 0.1, position: 'outside' }, MATERIALS)).toContain('100 mm');
    expect(describeChange({ kind: 'glazing-g', value: 0.35 }, MATERIALS)).toContain('0.35');
  });
});

describe('comparing results', () => {
  it('reports absolute and percentage differences against the baseline', () => {
    const scenario: Scenario = { name: 'Roof insulation +100 mm', changes: [{ kind: 'add-layer', target: 'roof', materialId: insulation.id, thicknessM: 0.1, position: 'outside' }] };
    const cmp = runComparison(base, MATERIALS, weather, settings, [scenario]);
    if (!cmp.ok) throw new Error(cmp.errors.join());
    const v = cmp.variants[0]!;
    if (!v.ok) throw new Error(v.errors.join());
    const b = cmp.baseline.annual;
    expect(v.comparison.cooling.baseline).toBe(b.coolingKWh);
    expect(v.comparison.cooling.difference).toBeCloseTo(v.result.annual.coolingKWh - b.coolingKWh, 9);
    expect(v.comparison.cooling.percent).toBeCloseTo((100 * (v.result.annual.coolingKWh - b.coolingKWh)) / b.coolingKWh, 9);
    expect(v.result.annual.coolingKWh).toBeLessThan(b.coolingKWh); // more roof insulation → less cooling here
  });

  it('a variant gives exactly the result of simulating the modified project directly (same engine, no shortcuts)', () => {
    const scenario: Scenario = { name: 'g 0.3', changes: [{ kind: 'glazing-g', value: 0.3 }] };
    const cmp = runComparison(base, MATERIALS, weather, settings, [scenario]);
    const applied = applyScenario(base, settings, scenario, MATERIALS);
    if (!cmp.ok || !applied.ok) throw new Error('failed');
    const direct = runSimulation(applied.project, MATERIALS, weather, applied.settings);
    if (!direct.ok || !cmp.variants[0]!.ok) throw new Error('failed');
    expect(cmp.variants[0]!.result.annual).toEqual(direct.result.annual);
  });

  it('gives no percentage when the baseline value is zero', () => {
    const r = runSimulation(base, MATERIALS, weather, settings);
    if (!r.ok) throw new Error();
    const zero = { ...r.result, annual: { ...r.result.annual, heatingKWh: 0 } };
    expect(compareResults(zero, r.result).heating.percent).toBeNull();
  });
});
