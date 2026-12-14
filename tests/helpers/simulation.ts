/**
 * Helpers for simulation tests. All numbers are SYNTHETIC test values (not real data).
 */
import { BUILT_IN_MATERIALS } from '../../src/materials';
import { createExampleHouse } from '../../src/envelope';
import type { BuildingProject, Component, DocumentedValue } from '../../src/envelope';
import type { WeatherData, WeatherHour } from '../../src/weather';

export const testValue = (value: number, unit = '-'): DocumentedValue => ({ value, unit, source: 'synthetic test value', valueType: 'unspecified', status: 'user-defined' });

/** One year of weather built from a function of the hour index (0..8759). */
export function weatherFrom(hour: (i: number) => Partial<WeatherHour>, ground: number[] | null = Array(12).fill(15)): WeatherData {
  const days = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  const hours: WeatherHour[] = [];
  let i = 0;
  days.forEach((n, m) => {
    for (let d = 1; d <= n; d++) {
      for (let h = 1; h <= 24; h++, i++) {
        hours.push({
          month: m + 1, day: d, hour: h, dryBulbC: 20, dewPointC: null, relativeHumidityPct: null, pressurePa: null, horizontalIrWPerM2: null,
          ghiWhPerM2: 0, dniWhPerM2: 0, dhiWhPerM2: 0, windDirectionDeg: null, windSpeedMPerS: null, ...hour(i),
        });
      }
    }
  });
  return {
    location: { city: 'Test', region: '-', country: '-', source: 'test', wmo: '', latitudeDeg: 35, longitudeDeg: 33, timeZoneH: 2, elevationM: 0 },
    ground: ground ? [{ depthM: 0.5, conductivityWPerMK: null, densityKgPerM3: null, specificHeatJPerKgK: null, monthlyC: ground }] : [], hours, sourceLabel: 'test weather', isSynthetic: true, fingerprint: 'test', comments: '', warnings: [],
  };
}

export const constantWeather = (tC: number, groundC = tC): WeatherData => weatherFrom(() => ({ dryBulbC: tC }), Array(12).fill(groundC));

/** The example house with synthetic U/g values on every opening, so it can be simulated. */
export function completeExample(options: { u?: number; g?: number; doorU?: number } = {}): BuildingProject {
  const p = createExampleHouse(BUILT_IN_MATERIALS);
  const components: Component[] = p.components.map((c) => {
    if (c.type === 'window' || c.type === 'glazed-door') return { ...c, uValue: testValue(options.u ?? 2.8, 'W/(m²·K)'), gValue: testValue(options.g ?? 0.6) };
    if (c.type === 'door' && c.spec.kind === 'u-value') return { ...c, spec: { kind: 'u-value', uValue: testValue(options.doorU ?? 2.0, 'W/(m²·K)') } };
    return c;
  });
  return { ...p, components };
}

export const MATERIALS = BUILT_IN_MATERIALS;
