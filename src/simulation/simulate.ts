/**
 * Hourly dynamic simulation of a single thermal zone for one year (8760 h).
 *
 * Zone air heat balance (one air node, fully implicit in time):
 *   C_a·(T_a − T_a,old)/Δt = Σ_faces h_i·A·(T_s − T_a) + Σ_win U·A·(T_other − T_a)
 *                           + H_ve·(T_o − T_a) + Φ_int,conv + Φ_HVAC
 * with C_a = ρc·V (air only), H_ve = ρc·n·V/3600, and ideal control:
 *   - T_a is first solved with Φ_HVAC = 0 (free-floating);
 *   - above the cooling setpoint, T_a is held AT the setpoint and Φ_HVAC < 0 is the sensible
 *     cooling load; below the heating setpoint likewise for heating.
 * Inside faces use a combined convective + radiative coefficient h_i = 1/R_si to the air node
 * (no separate radiant exchange network). Transmitted solar and the radiant part of internal
 * gains are spread over all inside faces in proportion to area (absorbed at the face).
 * Outside faces: sol-air temperature with sky long-wave exchange,
 *   T_eq = T_o + [h_r·F_sky·(T_sky − T_o) + α·I] / h_e,   h_e = 1/R_se, h_r = 5·ε, F_sky = (1+cos β)/2.
 *
 * Only SENSIBLE heat is modelled. Latent loads, humidity, HVAC capacity limits, part-load
 * behaviour and schedules are NOT modelled. See docs/engineering-methods.md.
 */
import type { MaterialRecord } from '../materials';
import type { BuildingProject } from '../envelope';
import { dayOfYear, fingerprintText, skyTemperatureC, sunPosition, surfaceIrradiance } from '../weather';
import type { WeatherData, WeatherLocation } from '../weather';
import { Conduction } from './conduction';
import { buildThermalModel } from './model';
import type { OpaqueElement, TransparentElement } from './model';
import { periodicResponse } from './periodic';
import { AIR_HEAT_CAPACITY_J_PER_M3K, DEFAULT_SOIL } from './settings';
import type { Layer } from '../engine';
import type { SimulationSettings } from './settings';

export const ENGINE_VERSION = 'dynamic-1.0.0';
const HOURS = 8760;

export interface ElementSummary {
  componentId: string;
  name: string;
  type: string;
  areaM2: number;
  /** Steady-state U-value with the surface resistances used in the simulation. */
  uValueWPerM2K: number;
  /** Heat capacity of the layers per m² (0 for openings). */
  arealHeatCapacityJPerM2K: number;
  /** Daily decrement factor and time lag (exterior opaque elements only). */
  decrementFactor: number | null;
  timeLagH: number | null;
  boundary: string;
  gValue: number | null;
  shadingFactor: number | null;
}

export interface MonthlyResult {
  month: number;
  coolingKWh: number;
  heatingKWh: number;
  solarGainsKWh: number;
  internalGainsKWh: number;
  meanOutdoorC: number;
  meanAirC: number;
  maxAirC: number;
  minAirC: number;
  peakCoolingW: number;
}

export interface AnnualResult {
  coolingKWh: number;
  heatingKWh: number;
  coolingKWhPerM2: number;
  heatingKWhPerM2: number;
  peakCoolingW: number;
  peakCoolingAt: { month: number; day: number; hour: number } | null;
  peakHeatingW: number;
  solarGainsKWh: number;
  internalGainsKWh: number;
  coolingElectricityKWh: number | null;
  heatingElectricityKWh: number | null;
  meanAirC: number;
  maxAirC: number;
  minAirC: number;
}

export interface BreakdownItem {
  label: string;
  kind: 'opaque' | 'opening' | 'ventilation' | 'solar' | 'internal' | 'cooling' | 'heating' | 'air-storage';
  /** Net heat delivered to the zone over the year, kWh (positive = gain). */
  netKWh: number;
  gainKWh: number;
  lossKWh: number;
}

export interface SimulationResult {
  engineVersion: string;
  projectName: string;
  settings: SimulationSettings;
  weather: { label: string; fingerprint: string; isSynthetic: boolean; location: WeatherLocation };
  inputFingerprint: string;
  floorAreaM2: number;
  airVolumeM3: number;
  elements: ElementSummary[];
  hourly: {
    outdoorC: Float64Array;
    airC: Float64Array;
    /** Approximate operative temperature: mean of air and area-weighted inside surface temperature. */
    operativeC: Float64Array;
    coolingW: Float64Array;
    heatingW: Float64Array;
    solarGainsW: Float64Array;
    internalGainsW: Float64Array;
  };
  monthly: MonthlyResult[];
  annual: AnnualResult;
  breakdown: BreakdownItem[];
  energyBalance: { residualKWh: number; throughputKWh: number };
  warnings: string[];
  assumptions: string[];
}

export type SimulationOutcome = { ok: true; result: SimulationResult } | { ok: false; errors: string[] };

export const SIMULATION_ASSUMPTIONS: readonly string[] = [
  'One thermal zone: the whole house is one room with one air temperature (partitions between conditioned rooms act as internal thermal mass).',
  'Conduction is one-dimensional through each element (no thermal bridges), solved by finite differences with implicit time steps; layer properties are constant.',
  'Inside faces exchange heat with the air through the combined coefficient 1/R_si (convection and radiation together); there is no separate radiant exchange between surfaces.',
  'Transmitted solar radiation and the radiant part of internal gains are absorbed by the inside faces of opaque elements in proportion to their area.',
  'Outside faces receive solar radiation (isotropic sky model) and exchange long-wave radiation with the sky (sky temperature from the weather file); the outside coefficient 1/R_se is fixed (no wind dependence).',
  'Windows and doors with a documented U-value have no thermal mass; glazing transmits g × shading factor × incident radiation, with the g-value used at all angles of incidence and no frame fraction.',
  'No shading by overhangs, neighbouring buildings or terrain is modelled; reduce the shading factor to represent it.',
  'Infiltration and ventilation are a constant air-change rate of outdoor air; internal gains are constant all year (no schedules).',
  'Cooling and heating are ideal: unlimited capacity holding the air exactly at the setpoint, sensible heat only (no latent load, no dehumidification).',
  'Electricity, when shown, is the thermal demand divided by a stated seasonal efficiency (SEER, COP); it is not a model of a real HVAC system.',
  'Floors on the ground: one-dimensional heat flow through the floor and a soil layer down to the depth of the weather file\'s (shallowest) monthly ground temperature, which is imposed there; edge effects and the EN ISO 13370 method are not modelled.',
  'Dimensions are external: floor area = length × depth and air volume = length × depth × storey height (slightly overstated).',
];

const monthOf = (h: number, weather: WeatherData): number => weather.hours[h]!.month;

interface RuntimeOpaque {
  element: OpaqueElement;
  cond: Conduction;
  hiIn: number;
  hiOut: number; // for zone partitions
  hrFsky: number; // h_r·F_sky for exterior faces
  he: number;
  hourAbsorbed: number; // α·I of the current hour, W/m²
  netJ: number;
  gainJ: number;
  lossJ: number;
}

export function runSimulation(project: BuildingProject, materials: readonly MaterialRecord[], weather: WeatherData, settings: SimulationSettings): SimulationOutcome {
  const built = buildThermalModel(project, materials, settings);
  if (!built.ok) return built;
  if (weather.hours.length !== HOURS) return { ok: false, errors: [`The weather data must hold ${HOURS} hours (it holds ${weather.hours.length}).`] };
  const model = built.model;
  const n = settings.stepsPerHour;
  const dt = 3600 / n;
  const annualMeanC = weather.hours.reduce((s, h) => s + h.dryBulbC, 0) / HOURS;
  // Ground floors: soil from the floor down to the depth of the file's (shallowest) ground temperature.
  const groundRecord = weather.ground.length > 0 ? [...weather.ground].sort((a, b) => a.depthM - b.depthM)[0]! : null;
  const groundC = (month: number): number => (groundRecord ? groundRecord.monthlyC[month - 1]! : annualMeanC);
  const soil: Layer = {
    name: groundRecord?.conductivityWPerMK ? 'Soil (properties from the weather file)' : 'Soil (default: EN ISO 13370 sand/gravel, secondary source)',
    thicknessM: groundRecord && groundRecord.depthM > 0 ? groundRecord.depthM : 0.5,
    lambdaWPerMK: groundRecord?.conductivityWPerMK ?? DEFAULT_SOIL.conductivityWPerMK,
    densityKgPerM3: groundRecord?.densityKgPerM3 ?? DEFAULT_SOIL.densityKgPerM3,
    specificHeatJPerKgK: groundRecord?.specificHeatJPerKgK ?? DEFAULT_SOIL.specificHeatJPerKgK,
  };
  const layersOf = (e: OpaqueElement): Layer[] => (e.outer.kind === 'ground' ? [...e.layers, soil] : e.layers);
  const hr = 5 * settings.exteriorEmissivity;

  const opaque: RuntimeOpaque[] = model.opaque.map((element) => {
    const outerKind = element.outer.kind === 'exterior' || element.outer.kind === 'fixed' || element.outer.kind === 'ground' ? 'env' : 'zone';
    const outerR = element.outer.kind === 'exterior' ? element.outer.rseM2KPerW : element.outer.kind === 'ground' ? 0 : element.outer.resistanceM2KPerW;
    const he = element.outer.kind === 'exterior' ? 1 / element.outer.rseM2KPerW : 0;
    const fsky = element.outer.kind === 'exterior' ? (1 + Math.cos((element.outer.tiltDeg * Math.PI) / 180)) / 2 : 0;
    return {
      element,
      cond: new Conduction(layersOf(element), { kind: 'zone', resistanceM2KPerW: element.rsiM2KPerW }, { kind: outerKind, resistanceM2KPerW: outerR }, dt, settings.maxCellThicknessM, annualMeanC),
      hiIn: 1 / element.rsiM2KPerW,
      hiOut: element.outer.kind === 'zone' ? 1 / element.outer.resistanceM2KPerW : 0,
      hrFsky: hr * fsky, he, hourAbsorbed: 0, netJ: 0, gainJ: 0, lossJ: 0,
    };
  });
  const windows = model.transparent.map((t) => ({ t, ua: t.uValueWPerM2K * t.areaM2, hourSolarW: 0, netJ: 0, gainJ: 0, lossJ: 0 }));
  const radiantArea = opaque.reduce((s, o) => s + o.element.areaM2 * (o.element.outer.kind === 'zone' ? 2 : 1), 0);
  const ca = AIR_HEAT_CAPACITY_J_PER_M3K * model.airVolumeM3;
  const hve = (AIR_HEAT_CAPACITY_J_PER_M3K * settings.airChangesPerHour * model.airVolumeM3) / 3600;
  const internalW = settings.internalGainsWPerM2 * model.floorAreaM2;
  const internalRadW = internalW * settings.internalGainsRadiantFraction;
  const internalConvW = internalW - internalRadW;
  const { latitudeDeg, longitudeDeg, timeZoneH } = weather.location;

  const out = {
    outdoorC: new Float64Array(HOURS), airC: new Float64Array(HOURS), operativeC: new Float64Array(HOURS),
    coolingW: new Float64Array(HOURS), heatingW: new Float64Array(HOURS), solarGainsW: new Float64Array(HOURS), internalGainsW: new Float64Array(HOURS),
  };
  let airC = annualMeanC;
  let ventJ = { net: 0, gain: 0, loss: 0 };
  let solarJ = 0;
  let internalJ = 0;
  let coolJ = 0;
  let heatJ = 0;
  let inflowJ = 0;
  let throughputJ = 0;
  const stored = (): number => opaque.reduce((s, o) => s + o.element.areaM2 * o.cond.storedJPerM2() * dt, 0) + ca * airC;
  let storedAtStart = 0;
  let airAtStart = 0;

  const warmUpH = Math.round(settings.warmUpDays * 24);
  for (let k = 0; k < warmUpH + HOURS; k++) {
    const h = (((k - warmUpH) % HOURS) + HOURS) % HOURS;
    const record = k >= warmUpH;
    if (k === warmUpH) {
      storedAtStart = stored();
      airAtStart = airC;
    }
    const wh = weather.hours[h]!;
    const prevC = weather.hours[(h + HOURS - 1) % HOURS]!.dryBulbC;
    const sun = sunPosition(dayOfYear(wh.month, wh.day), wh.hour + (weather.irradianceTimeOffsetH ?? -0.5), latitudeDeg, longitudeDeg, timeZoneH);
    const radiation = { dni: wh.dniWhPerM2, dhi: wh.dhiWhPerM2, ghi: wh.ghiWhPerM2 };
    for (const o of opaque) {
      const outer = o.element.outer;
      o.hourAbsorbed = outer.kind === 'exterior' ? outer.absorptance * surfaceIrradiance(sun, outer.tiltDeg, outer.azimuthDeg, radiation, settings.groundReflectance).total : 0;
    }
    let solarW = 0;
    for (const w of windows) {
      w.hourSolarW = w.t.gValue > 0 ? w.t.gValue * w.t.shadingFactor * w.t.areaM2 * surfaceIrradiance(sun, 90, w.t.azimuthDeg, radiation, settings.groundReflectance).total : 0;
      solarW += w.hourSolarW;
    }
    const qRad = radiantArea > 0 ? (solarW + internalRadW) / radiantArea : 0;
    const ground = groundC(wh.month);
    let sumAir = 0;
    let sumOp = 0;
    let sumCool = 0;
    let sumHeat = 0;

    for (let s = 1; s <= n; s++) {
      const to = prevC + ((wh.dryBulbC - prevC) * s) / n;
      const tsky = skyTemperatureC(wh.horizontalIrWPerM2, to);
      let alpha = 0;
      let beta = 0;
      const outerEq: number[] = [];
      for (const o of opaque) {
        const outer = o.element.outer;
        const offIn = qRad / o.hiIn;
        let outerKnown = 0;
        if (outer.kind === 'exterior') outerKnown = to + (o.hrFsky * (tsky - to) + o.hourAbsorbed) / o.he;
        else if (outer.kind === 'fixed') outerKnown = outer.temperatureC;
        else if (outer.kind === 'ground') outerKnown = ground;
        else outerKnown = qRad / o.hiOut;
        outerEq.push(outerKnown);
        o.cond.solve(offIn, outerKnown);
        const a = o.element.areaM2;
        const kIn = o.cond.boundaryConductance('inner');
        alpha += a * (qRad - kIn * (offIn - o.cond.knownNode('inner')));
        beta += a * -kIn * (1 - o.cond.zoneResponse('inner'));
        if (outer.kind === 'zone') {
          const kOut = o.cond.boundaryConductance('outer');
          alpha += a * (qRad - kOut * (outerKnown - o.cond.knownNode('outer')));
          beta += a * -kOut * (1 - o.cond.zoneResponse('outer'));
        }
      }
      let winUA = 0;
      let winUAT = 0;
      for (const w of windows) {
        winUA += w.ua;
        winUAT += w.ua * (w.t.otherSideC ?? to);
      }
      const numer = (ca / dt) * airC + alpha + winUAT + hve * to + internalConvW;
      const denom = ca / dt - beta + winUA + hve;
      let tAir = numer / denom;
      let hvacW = 0;
      if (settings.coolingSetpointC !== null && tAir > settings.coolingSetpointC) tAir = settings.coolingSetpointC;
      else if (settings.heatingSetpointC !== null && tAir < settings.heatingSetpointC) tAir = settings.heatingSetpointC;
      hvacW = denom * tAir - numer;
      if (Math.abs(hvacW) < 1e-9) hvacW = 0;
      airC = tAir;

      // Commit and book the flows of this step.
      let surfaceSum = 0;
      let inflowW = 0;
      opaque.forEach((o, idx) => {
        o.cond.commit(tAir);
        const a = o.element.areaM2;
        const offIn = qRad / o.hiIn;
        const conductedIn = -o.cond.innerFlux(tAir + offIn); // heat from the construction to its inside face
        let toZone = conductedIn * a;
        surfaceSum += a * (tAir + (qRad + conductedIn) / o.hiIn);
        const outer = o.element.outer;
        if (outer.kind === 'zone') {
          const conductedOut = -o.cond.outerFlux(tAir + qRad / o.hiOut);
          toZone += conductedOut * a;
          surfaceSum += a * (tAir + (qRad + conductedOut) / o.hiOut);
        } else {
          const fromOutside = o.cond.outerFlux(outerEq[idx]!) * a;
          inflowW += fromOutside;
          if (record) throughputJ += Math.abs(fromOutside) * dt;
        }
        if (record) {
          o.netJ += toZone * dt;
          if (toZone > 0) o.gainJ += toZone * dt;
          else o.lossJ -= toZone * dt;
        }
      });
      const ventW = hve * (to - tAir);
      let windowsW = 0;
      for (const w of windows) {
        const q = w.ua * ((w.t.otherSideC ?? to) - tAir);
        windowsW += q;
        if (record) {
          w.netJ += q * dt;
          if (q > 0) w.gainJ += q * dt;
          else w.lossJ -= q * dt;
        }
      }
      inflowW += ventW + windowsW + solarW + internalW + hvacW;
      if (record) throughputJ += (Math.abs(ventW) + Math.abs(windowsW) + solarW + internalW + Math.abs(hvacW)) * dt;
      if (record) {
        inflowJ += inflowW * dt;
        ventJ = { net: ventJ.net + ventW * dt, gain: ventJ.gain + Math.max(0, ventW) * dt, loss: ventJ.loss + Math.max(0, -ventW) * dt };
        solarJ += solarW * dt;
        internalJ += internalW * dt;
        if (hvacW < 0) coolJ -= hvacW * dt;
        else heatJ += hvacW * dt;
      }
      sumAir += tAir;
      sumOp += (tAir + surfaceSum / radiantArea) / 2;
      sumCool += Math.max(0, -hvacW);
      sumHeat += Math.max(0, hvacW);
    }
    if (record) {
      out.outdoorC[h] = wh.dryBulbC;
      out.airC[h] = sumAir / n;
      out.operativeC[h] = sumOp / n;
      out.coolingW[h] = sumCool / n;
      out.heatingW[h] = sumHeat / n;
      out.solarGainsW[h] = solarW;
      out.internalGainsW[h] = internalW;
    }
  }
  const storedChangeJ = stored() - storedAtStart;

  const kWh = (j: number): number => j / 3.6e6;
  const sum = (a: Float64Array, from = 0, to = HOURS): number => {
    let s = 0;
    for (let i = from; i < to; i++) s += a[i]!;
    return s;
  };
  const monthly: MonthlyResult[] = [];
  let start = 0;
  for (let m = 1; m <= 12; m++) {
    let end = start;
    while (end < HOURS && monthOf(end, weather) === m) end++;
    const air = Array.from(out.airC.subarray(start, end));
    monthly.push({
      month: m,
      coolingKWh: sum(out.coolingW, start, end) / 1000,
      heatingKWh: sum(out.heatingW, start, end) / 1000,
      solarGainsKWh: sum(out.solarGainsW, start, end) / 1000,
      internalGainsKWh: sum(out.internalGainsW, start, end) / 1000,
      meanOutdoorC: sum(out.outdoorC, start, end) / (end - start),
      meanAirC: sum(out.airC, start, end) / (end - start),
      maxAirC: Math.max(...air),
      minAirC: Math.min(...air),
      peakCoolingW: Math.max(...Array.from(out.coolingW.subarray(start, end))),
    });
    start = end;
  }
  let peakIndex = -1;
  let peak = 0;
  out.coolingW.forEach((w, i) => {
    if (w > peak) {
      peak = w;
      peakIndex = i;
    }
  });
  const coolingKWh = sum(out.coolingW) / 1000;
  const heatingKWh = sum(out.heatingW) / 1000;
  const airAll = Array.from(out.airC);
  const annual: AnnualResult = {
    coolingKWh, heatingKWh,
    coolingKWhPerM2: coolingKWh / model.floorAreaM2,
    heatingKWhPerM2: heatingKWh / model.floorAreaM2,
    peakCoolingW: peak,
    peakCoolingAt: peakIndex >= 0 ? { month: weather.hours[peakIndex]!.month, day: weather.hours[peakIndex]!.day, hour: weather.hours[peakIndex]!.hour } : null,
    peakHeatingW: Math.max(...Array.from(out.heatingW)),
    solarGainsKWh: sum(out.solarGainsW) / 1000,
    internalGainsKWh: sum(out.internalGainsW) / 1000,
    coolingElectricityKWh: settings.coolingSeer === null ? null : coolingKWh / settings.coolingSeer,
    heatingElectricityKWh: settings.heatingCop === null ? null : heatingKWh / settings.heatingCop,
    meanAirC: sum(out.airC) / HOURS,
    maxAirC: Math.max(...airAll),
    minAirC: Math.min(...airAll),
  };

  const breakdown: BreakdownItem[] = [
    ...opaque.map((o): BreakdownItem => ({ label: o.element.name, kind: 'opaque', netKWh: kWh(o.netJ), gainKWh: kWh(o.gainJ), lossKWh: kWh(o.lossJ) })),
    ...windows.map((w): BreakdownItem => ({ label: `${w.t.name} (conduction)`, kind: 'opening', netKWh: kWh(w.netJ), gainKWh: kWh(w.gainJ), lossKWh: kWh(w.lossJ) })),
    { label: 'Infiltration and ventilation', kind: 'ventilation', netKWh: kWh(ventJ.net), gainKWh: kWh(ventJ.gain), lossKWh: kWh(ventJ.loss) },
    { label: 'Solar gains through glazing', kind: 'solar', netKWh: kWh(solarJ), gainKWh: kWh(solarJ), lossKWh: 0 },
    { label: 'Internal gains', kind: 'internal', netKWh: kWh(internalJ), gainKWh: kWh(internalJ), lossKWh: 0 },
    { label: 'Cooling supplied', kind: 'cooling', netKWh: -kWh(coolJ), gainKWh: 0, lossKWh: kWh(coolJ) },
    { label: 'Heating supplied', kind: 'heating', netKWh: kWh(heatJ), gainKWh: kWh(heatJ), lossKWh: 0 },
    { label: 'Change of heat stored in the air', kind: 'air-storage', netKWh: -kWh(ca * (airC - airAtStart)), gainKWh: 0, lossKWh: 0 },
  ];

  const elements: ElementSummary[] = [
    ...model.opaque.map((e): ElementSummary => {
      const r = layersOf(e).reduce((s, l) => s + l.thicknessM / l.lambdaWPerMK, 0);
      const rOut = e.outer.kind === 'exterior' ? e.outer.rseM2KPerW : e.outer.kind === 'ground' ? 0 : e.outer.resistanceM2KPerW;
      const periodic = e.outer.kind === 'exterior' ? periodicResponse(e.layers, e.rsiM2KPerW, rOut) : null;
      return {
        componentId: e.componentId, name: e.name, type: e.type, areaM2: e.areaM2, uValueWPerM2K: 1 / (e.rsiM2KPerW + r + rOut),
        arealHeatCapacityJPerM2K: e.layers.reduce((s, l) => s + (l.densityKgPerM3 ?? 0) * (l.specificHeatJPerKgK ?? 0) * l.thicknessM, 0),
        decrementFactor: periodic?.decrementFactor ?? null, timeLagH: periodic?.timeLagH ?? null,
        boundary: e.outer.kind === 'exterior' ? `outdoors (azimuth ${e.outer.azimuthDeg.toFixed(0)}°, tilt ${e.outer.tiltDeg}°, α ${e.outer.absorptance})` : e.outer.kind === 'fixed' ? `unconditioned space at ${e.outer.temperatureC} °C` : e.outer.kind === 'ground' ? `ground: ${soil.thicknessM} m of soil (λ ${soil.lambdaWPerMK}) to the weather-file ground temperature at that depth` : 'same zone on both sides (internal mass)',
        gValue: null, shadingFactor: null,
      };
    }),
    ...model.transparent.map((t: TransparentElement): ElementSummary => ({
      componentId: t.componentId, name: t.name, type: t.type, areaM2: t.areaM2, uValueWPerM2K: t.uValueWPerM2K, arealHeatCapacityJPerM2K: 0,
      decrementFactor: null, timeLagH: null, boundary: t.otherSideC === null ? `outdoors (azimuth ${t.azimuthDeg.toFixed(0)}°)` : `unconditioned space at ${t.otherSideC} °C`,
      gValue: t.type === 'door' ? null : t.gValue, shadingFactor: t.type === 'door' ? null : t.shadingFactor,
    })),
  ];

  const usedMaterials = materials.filter((m) => project.components.some((c) => JSON.stringify(c).includes(`"materialId":"${m.id}"`)));
  const warnings = [...model.warnings, ...weather.warnings];
  if (weather.isSynthetic) warnings.unshift('Weather: SYNTHETIC test climate, not real weather. Load a documented EPW file before drawing any conclusion.');
  return {
    ok: true,
    result: {
      engineVersion: ENGINE_VERSION,
      projectName: project.name,
      settings: { ...settings },
      weather: { label: weather.sourceLabel, fingerprint: weather.fingerprint, isSynthetic: weather.isSynthetic, location: weather.location },
      inputFingerprint: fingerprintText(JSON.stringify({ engine: ENGINE_VERSION, geometry: project.geometry, components: project.components, settings, weather: weather.fingerprint, materials: usedMaterials })),
      floorAreaM2: model.floorAreaM2,
      airVolumeM3: model.airVolumeM3,
      elements,
      hourly: out,
      monthly,
      annual,
      breakdown,
      energyBalance: { residualKWh: kWh(inflowJ - storedChangeJ), throughputKWh: kWh(throughputJ) },
      warnings,
      assumptions: [...SIMULATION_ASSUMPTIONS],
    },
  };
}
