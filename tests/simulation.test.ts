/**
 * Whole-building hourly simulation: zone heat balance, ideal loads, solar, energy balance.
 * Weather and opening values are SYNTHETIC; materials are the illustrative built-in ones.
 */
import { describe, expect, it } from 'vitest';
import { calculateEnvelope, createExampleHouse, updateComponent } from '../src/envelope';
import type { BuildingProject } from '../src/envelope';
import { AIR_HEAT_CAPACITY_J_PER_M3K, DEFAULT_SIMULATION_SETTINGS, DEFAULT_SOIL, runSimulation, validateSettings } from '../src/simulation';
import type { SimulationResult, SimulationSettings } from '../src/simulation';
import { syntheticWeather } from '../src/weather';
import type { WeatherData } from '../src/weather';
import { completeExample, constantWeather, MATERIALS, weatherFrom } from './helpers/simulation';

const settings = (over: Partial<SimulationSettings> = {}): SimulationSettings => ({ ...DEFAULT_SIMULATION_SETTINGS, ...over });

function run(project: BuildingProject, weather: WeatherData, over: Partial<SimulationSettings> = {}): SimulationResult {
  const r = runSimulation(project, MATERIALS, weather, settings(over));
  if (!r.ok) throw new Error(r.errors.join('\n'));
  return r.result;
}

/** The example house with the floor in outdoor air (the steady-state module cannot do ground floors). */
function exampleOverOutdoorAir(): BuildingProject {
  const p = completeExample();
  const floor = p.components.find((c) => c.type === 'floor');
  if (!floor || floor.type !== 'floor') throw new Error('example has no floor');
  return updateComponent(p, { ...floor, exposure: { kind: 'outside' } });
}

const synthetic = syntheticWeather();

describe('steady state (cross-check with the independent steady-state envelope calculation)', () => {
  it('at constant 0 °C outdoors and 20 °C indoors, the heating load equals Σ U·A·ΔT + ventilation', () => {
    const project = exampleOverOutdoorAir();
    const r = run(project, constantWeather(0), { heatingSetpointC: 20, coolingSetpointC: 20, internalGainsWPerM2: 0, surfaceResistanceCase: 'heating', airChangesPerHour: 0.5 });
    const steady = calculateEnvelope({ ...project, conditions: { ...project.conditions, insideC: 20, outsideC: 0 } }, MATERIALS);
    const ventilation = (AIR_HEAT_CAPACITY_J_PER_M3K * 0.5 * r.airVolumeM3) / 3600 * 20;
    expect(steady.notIncluded.filter((n) => n.status !== 'excluded')).toEqual([]);
    expect(r.hourly.heatingW[8759]! / (steady.netHeatFlowW + ventilation)).toBeCloseTo(1, 6);
    expect(r.annual.coolingKWh).toBe(0);
  });

  it('with no driving force at all (everything at 20 °C, no gains, no sun) there is no load and the air stays at 20 °C', () => {
    const r = run(completeExample(), constantWeather(20), { heatingSetpointC: 20, coolingSetpointC: 26, internalGainsWPerM2: 0 });
    expect(r.annual.heatingKWh).toBeCloseTo(0, 6);
    expect(r.annual.coolingKWh).toBeCloseTo(0, 6);
    expect(r.hourly.airC[5000]).toBeCloseTo(20, 6);
  });
});

describe('energy conservation', () => {
  it('the annual energy balance of the whole building closes (residual < 0.01 % of the energy throughput)', () => {
    const r = run(completeExample(), synthetic);
    expect(Math.abs(r.energyBalance.residualKWh)).toBeLessThan(1e-4 * r.energyBalance.throughputKWh);
    expect(r.energyBalance.throughputKWh).toBeGreaterThan(1000);
  });

  it('hourly, monthly and annual totals agree', () => {
    const r = run(completeExample(), synthetic);
    const sum = (a: Float64Array) => a.reduce((s, x) => s + x, 0) / 1000;
    expect(sum(r.hourly.coolingW)).toBeCloseTo(r.annual.coolingKWh, 6);
    expect(r.monthly.reduce((s, m) => s + m.coolingKWh, 0)).toBeCloseTo(r.annual.coolingKWh, 6);
    expect(r.monthly.reduce((s, m) => s + m.heatingKWh, 0)).toBeCloseTo(r.annual.heatingKWh, 6);
    expect(r.annual.coolingKWhPerM2).toBeCloseTo(r.annual.coolingKWh / r.floorAreaM2, 9);
    expect(Math.max(...r.hourly.coolingW)).toBeCloseTo(r.annual.peakCoolingW, 9);
  });

  it('the heat-balance breakdown accounts for the cooling and heating supplied', () => {
    const r = run(completeExample(), synthetic);
    const net = r.breakdown.reduce((s, b) => s + b.netKWh, 0);
    expect(Math.abs(net)).toBeLessThan(1e-3 * r.energyBalance.throughputKWh); // gains = losses + air storage
  });
});

describe('physical behaviour', () => {
  it('is deterministic: the same inputs give identical results and the same fingerprint', () => {
    const a = run(completeExample(), synthetic);
    const b = run(completeExample(), synthetic);
    expect(b.annual).toEqual(a.annual);
    expect(b.inputFingerprint).toBe(a.inputFingerprint);
  });

  it('places the sun at the time the weather says its irradiance refers to', () => {
    // A: sun 08:00-16:00 at mid-hour (EPW convention). B: the same values one record later, stated 1.5 h before the record's end.
    const sunny = (i: number) => (i % 24 >= 8 && i % 24 < 16 ? { dniWhPerM2: 600, dhiWhPerM2: 100, ghiWhPerM2: 400 } : {});
    const a = weatherFrom((i) => sunny(i));
    const b: WeatherData = { ...weatherFrom((i) => sunny(i - 1)), irradianceTimeOffsetH: -1.5 };
    const ra = run(completeExample(), a);
    const rb = run(completeExample(), b);
    expect(rb.annual.solarGainsKWh).toBeCloseTo(ra.annual.solarGainsKWh, 6);
    expect(rb.annual.coolingKWh).toBeCloseTo(ra.annual.coolingKWh, 3);
  });

  it('free-running without gains or sun, the indoor mean follows the outdoor mean', () => {
    const w = weatherFrom((i) => ({ dryBulbC: 20 + 8 * Math.sin((2 * Math.PI * i) / 24) }), Array(12).fill(20));
    const r = run(completeExample(), w, { coolingSetpointC: null, heatingSetpointC: null, internalGainsWPerM2: 0 });
    const mean = r.hourly.airC.reduce((s, x) => s + x, 0) / 8760;
    expect(mean).toBeCloseTo(20, 1);
    const last = Array.from(r.hourly.airC.slice(8760 - 24));
    expect(Math.max(...last) - Math.min(...last)).toBeLessThan(16); // damped by the building
    expect(Math.max(...last) - Math.min(...last)).toBeGreaterThan(0.1);
  });

  it('a higher cooling setpoint lowers the annual cooling demand', () => {
    expect(run(completeExample(), synthetic, { coolingSetpointC: 27 }).annual.coolingKWh).toBeLessThan(run(completeExample(), synthetic, { coolingSetpointC: 25 }).annual.coolingKWh);
  });

  it('a lower glazing g-value lowers cooling demand and solar gains', () => {
    const high = run(completeExample({ g: 0.7 }), synthetic);
    const low = run(completeExample({ g: 0.3 }), synthetic);
    expect(low.annual.coolingKWh).toBeLessThan(high.annual.coolingKWh);
    expect(low.annual.solarGainsKWh / high.annual.solarGainsKWh).toBeCloseTo(0.3 / 0.7, 6);
  });

  it('turning the house changes the solar gains through its windows (orientation matters)', () => {
    const a = run(completeExample(), synthetic, { orientationDeg: 0 });
    const b = run(completeExample(), synthetic, { orientationDeg: 90 });
    expect(Math.abs(a.annual.solarGainsKWh - b.annual.solarGainsKWh)).toBeGreaterThan(1);
  });

  it('internal gains raise cooling demand', () => {
    expect(run(completeExample(), synthetic, { internalGainsWPerM2: 8 }).annual.coolingKWh).toBeGreaterThan(run(completeExample(), synthetic, { internalGainsWPerM2: 2 }).annual.coolingKWh);
  });

  it('a darker roof (higher solar absorptance) raises cooling demand', () => {
    expect(run(completeExample(), synthetic, { roofSolarAbsorptance: 0.9 }).annual.coolingKWh).toBeGreaterThan(run(completeExample(), synthetic, { roofSolarAbsorptance: 0.3 }).annual.coolingKWh);
  });

  it('cooling electricity is the cooling demand divided by the stated seasonal efficiency, and absent without one', () => {
    const r = run(completeExample(), synthetic, { coolingSeer: 4 });
    expect(r.annual.coolingElectricityKWh).toBeCloseTo(r.annual.coolingKWh / 4, 9);
    expect(run(completeExample(), synthetic, { coolingSeer: null }).annual.coolingElectricityKWh).toBeNull();
  });

  it('a finer time step changes the annual cooling demand by less than 1 % (numerical convergence)', () => {
    const coarse = run(completeExample(), synthetic, { stepsPerHour: 12 });
    const fine = run(completeExample(), synthetic, { stepsPerHour: 60, maxCellThicknessM: 0.01 });
    expect(Math.abs(coarse.annual.coolingKWh / fine.annual.coolingKWh - 1)).toBeLessThan(0.01);
  });
});

describe('the example house', () => {
  it('can be simulated as loaded, without entering anything', () => {
    const outcome = runSimulation(createExampleHouse(MATERIALS), MATERIALS, syntheticWeather(), DEFAULT_SIMULATION_SETTINGS);
    expect(outcome.ok).toBe(true);
  });
});

describe('inputs', () => {
  it('refuses to simulate an opening without a documented U-value or g-value, naming it', () => {
    const p = completeExample();
    const win = p.components.find((c) => c.type === 'window');
    if (!win || win.type !== 'window') throw new Error('no window');
    const r = runSimulation(updateComponent(p, { ...win, gValue: null }), MATERIALS, synthetic, settings());
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.join(' ')).toContain(win.name);
  });

  it('refuses a project with no envelope', () => {
    const p = completeExample();
    const r = runSimulation({ ...p, components: [] }, MATERIALS, synthetic, settings());
    expect(r.ok).toBe(false);
  });

  it('validates the settings', () => {
    expect(validateSettings(settings())).toEqual([]);
    expect(validateSettings(settings({ stepsPerHour: 0 }))).not.toEqual([]);
    expect(validateSettings(settings({ heatingSetpointC: 27, coolingSetpointC: 25 }))).not.toEqual([]);
    expect(validateSettings(settings({ wallSolarAbsorptance: 1.5 }))).not.toEqual([]);
    expect(validateSettings(settings({ airChangesPerHour: -1 }))).not.toEqual([]);
    expect(validateSettings(settings({ coolingSeer: 0 }))).not.toEqual([]);
  });

  it('records the weather dataset, the settings and the warnings with every result', () => {
    const r = run(completeExample(), synthetic);
    expect(r.weather.fingerprint).toBe(synthetic.fingerprint);
    expect(r.weather.isSynthetic).toBe(true);
    expect(r.settings).toEqual(settings());
    expect(r.warnings.join(' ')).toMatch(/SYNTHETIC/);
    expect(r.assumptions.length).toBeGreaterThan(5);
  });

  it('couples a ground floor to the weather-file ground temperature through soil as deep as that temperature', () => {
    const r = run(completeExample(), synthetic);
    const floor = r.elements.find((e) => e.type === 'floor');
    const ground = synthetic.ground[0]!;
    const soil = ground.depthM / (ground.conductivityWPerMK ?? DEFAULT_SOIL.conductivityWPerMK);
    const project = completeExample();
    const slab = project.components.find((c) => c.type === 'floor');
    if (!slab || slab.type !== 'floor') throw new Error('no floor');
    const layersR = slab.construction.layers.reduce((s, l) => s + (l.thicknessM ?? 0) / (MATERIALS.find((m) => m.id === l.materialId)?.lambdaWPerMK ?? 1), 0);
    expect(floor!.uValueWPerM2K).toBeCloseTo(1 / (0.1 + layersR + soil), 9); // cooling case: upward-flow preset R_si = 0.10 for the floor
    expect(floor!.boundary).toMatch(/soil/);
  });

  it('uses the ground temperature of the weather file for a ground floor', () => {
    const cold = run(completeExample(), constantWeather(20, 10), { heatingSetpointC: 20, coolingSetpointC: 26, internalGainsWPerM2: 0 });
    expect(cold.annual.heatingKWh).toBeGreaterThan(0);
  });
});
