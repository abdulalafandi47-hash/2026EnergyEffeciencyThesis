/**
 * Energy-efficiency scenarios. A scenario is the baseline project and settings with a list of
 * stated changes; every variant is simulated by the same engine with the same weather, so the
 * differences come from the changes only. Nothing here produces a number of its own.
 */
import type { BuildingProject, Component, DocumentedValue } from '../envelope';
import type { MaterialRecord } from '../materials';
import type { WeatherData } from '../weather';
import type { SimulationSettings } from './settings';
import { validateSettings } from './settings';
import { runSimulation } from './simulate';
import type { SimulationResult } from './simulate';

export type LayerTarget = 'exterior-walls' | 'roof' | 'floor';

export type ScenarioChange =
  | { kind: 'add-layer'; target: LayerTarget; materialId: string; thicknessM: number; position: 'outside' | 'inside' }
  | { kind: 'glazing-u'; value: number }
  | { kind: 'glazing-g'; value: number }
  | { kind: 'shading-factor'; value: number }
  | { kind: 'orientation'; deg: number }
  | { kind: 'air-changes'; ach: number }
  | { kind: 'cooling-setpoint'; c: number }
  | { kind: 'internal-gains'; wPerM2: number }
  | { kind: 'wall-absorptance'; value: number }
  | { kind: 'roof-absorptance'; value: number };

export interface Scenario {
  name: string;
  changes: ScenarioChange[];
}

const TARGET_LABEL: Record<LayerTarget, string> = { 'exterior-walls': 'every exterior wall', roof: 'the roof', floor: 'the floor' };

export function describeChange(change: ScenarioChange, materials: readonly MaterialRecord[]): string {
  switch (change.kind) {
    case 'add-layer': {
      const name = materials.find((m) => m.id === change.materialId)?.name ?? change.materialId;
      return `Add ${Number((change.thicknessM * 1000).toFixed(3))} mm of ${name} on the ${change.position} of ${TARGET_LABEL[change.target]}`;
    }
    case 'glazing-u': return `Glazing U-value set to ${change.value} W/(m²·K) on every window and glazed door`;
    case 'glazing-g': return `Glazing g-value set to ${change.value} on every window and glazed door`;
    case 'shading-factor': return `Shading reduction factor set to ${change.value} on every window and glazed door`;
    case 'orientation': return `Building rotated to ${change.deg}° (clockwise from the baseline north)`;
    case 'air-changes': return `Air change rate set to ${change.ach} h⁻¹`;
    case 'cooling-setpoint': return `Cooling setpoint set to ${change.c} °C`;
    case 'internal-gains': return `Internal gains set to ${change.wPerM2} W/m²`;
    case 'wall-absorptance': return `Wall solar absorptance set to ${change.value}`;
    case 'roof-absorptance': return `Roof solar absorptance set to ${change.value}`;
  }
}

const scenarioValue = (value: number, unit: string, scenario: string): DocumentedValue => ({
  value, unit, source: `Scenario "${scenario}": value set for comparison by the user`, valueType: 'unspecified', status: 'user-defined',
});

export type ApplyResult = { ok: true; project: BuildingProject; settings: SimulationSettings } | { ok: false; errors: string[] };

export function applyScenario(project: BuildingProject, settings: SimulationSettings, scenario: Scenario, materials: readonly MaterialRecord[]): ApplyResult {
  const errors: string[] = [];
  let components: Component[] = JSON.parse(JSON.stringify(project.components)) as Component[];
  const s: SimulationSettings = { ...settings };
  const unit = (v: number, label: string): boolean => {
    if (Number.isFinite(v) && v >= 0 && v <= 1) return true;
    errors.push(`${label} must be between 0 and 1 (got ${v}).`);
    return false;
  };
  for (const change of scenario.changes) {
    switch (change.kind) {
      case 'add-layer': {
        if (!materials.some((m) => m.id === change.materialId)) errors.push(`Material "${change.materialId}" is not in the material database.`);
        if (!(Number.isFinite(change.thicknessM) && change.thicknessM > 0 && change.thicknessM <= 2)) errors.push(`The added layer must be thicker than 0 and at most 2 m (got ${change.thicknessM} m).`);
        const type = change.target === 'exterior-walls' ? 'exterior-wall' : change.target;
        const layer = { materialId: change.materialId, thicknessM: change.thicknessM };
        let found = false;
        components = components.map((c) => {
          if (c.type !== type || !('construction' in c)) return c;
          found = true;
          const layers = change.position === 'outside' ? [...c.construction.layers, layer] : [layer, ...c.construction.layers];
          return { ...c, construction: { layers } };
        });
        if (!found) errors.push(`The project has no ${type.replace('-', ' ')} to add a layer to.`);
        break;
      }
      case 'glazing-u':
      case 'glazing-g':
      case 'shading-factor': {
        if (change.kind === 'glazing-u' && !(Number.isFinite(change.value) && change.value > 0 && change.value <= 20)) {
          errors.push(`Glazing U-value must be above 0 and at most 20 (got ${change.value}).`);
          break;
        }
        if (change.kind !== 'glazing-u' && !unit(change.value, change.kind === 'glazing-g' ? 'The g-value' : 'The shading factor')) break;
        components = components.map((c) => {
          if (c.type !== 'window' && c.type !== 'glazed-door') return c;
          if (change.kind === 'glazing-u') return { ...c, uValue: scenarioValue(change.value, 'W/(m²·K)', scenario.name) };
          if (change.kind === 'glazing-g') return { ...c, gValue: scenarioValue(change.value, '-', scenario.name) };
          return { ...c, shadingFactor: scenarioValue(change.value, '-', scenario.name) };
        });
        break;
      }
      case 'orientation': s.orientationDeg = change.deg; break;
      case 'air-changes': s.airChangesPerHour = change.ach; break;
      case 'cooling-setpoint': s.coolingSetpointC = change.c; break;
      case 'internal-gains': s.internalGainsWPerM2 = change.wPerM2; break;
      case 'wall-absorptance': s.wallSolarAbsorptance = change.value; break;
      case 'roof-absorptance': s.roofSolarAbsorptance = change.value; break;
    }
  }
  errors.push(...validateSettings(s));
  if (errors.length > 0) return { ok: false, errors: errors.map((e) => `${scenario.name}: ${e}`) };
  return { ok: true, project: { ...project, name: `${project.name} — ${scenario.name}`, components }, settings: s };
}

export interface Difference {
  baseline: number;
  variant: number;
  /** variant − baseline */
  difference: number;
  /** 100 · difference / baseline, null when the baseline is 0 */
  percent: number | null;
}

export interface Comparison {
  cooling: Difference;
  coolingIntensity: Difference;
  peakCooling: Difference;
  heating: Difference;
  solarGains: Difference;
}

const diff = (baseline: number, variant: number): Difference => ({ baseline, variant, difference: variant - baseline, percent: baseline === 0 ? null : (100 * (variant - baseline)) / baseline });

export function compareResults(baseline: SimulationResult, variant: SimulationResult): Comparison {
  const b = baseline.annual;
  const v = variant.annual;
  return {
    cooling: diff(b.coolingKWh, v.coolingKWh),
    coolingIntensity: diff(b.coolingKWhPerM2, v.coolingKWhPerM2),
    peakCooling: diff(b.peakCoolingW, v.peakCoolingW),
    heating: diff(b.heatingKWh, v.heatingKWh),
    solarGains: diff(b.solarGainsKWh, v.solarGainsKWh),
  };
}

export type VariantOutcome = { ok: true; scenario: Scenario; result: SimulationResult; comparison: Comparison } | { ok: false; scenario: Scenario; errors: string[] };
export type ComparisonOutcome = { ok: true; baseline: SimulationResult; variants: VariantOutcome[] } | { ok: false; errors: string[] };

/** Simulates the baseline and every scenario with the same weather. */
export function runComparison(project: BuildingProject, materials: readonly MaterialRecord[], weather: WeatherData, settings: SimulationSettings, scenarios: readonly Scenario[]): ComparisonOutcome {
  const baseline = runSimulation(project, materials, weather, settings);
  if (!baseline.ok) return baseline;
  const variants = scenarios.map((scenario): VariantOutcome => {
    const applied = applyScenario(project, settings, scenario, materials);
    if (!applied.ok) return { ok: false, scenario, errors: applied.errors };
    const r = runSimulation(applied.project, materials, weather, applied.settings);
    if (!r.ok) return { ok: false, scenario, errors: r.errors };
    return { ok: true, scenario, result: r.result, comparison: compareResults(baseline.result, r.result) };
  });
  return { ok: true, baseline: baseline.result, variants };
}
