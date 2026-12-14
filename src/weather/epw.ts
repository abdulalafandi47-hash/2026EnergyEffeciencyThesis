/**
 * EnergyPlus Weather (EPW) file reader.
 *
 * Format: 8 header lines (LOCATION, DESIGN CONDITIONS, TYPICAL/EXTREME PERIODS,
 * GROUND TEMPERATURES, HOLIDAYS/DAYLIGHT SAVINGS, COMMENTS 1, COMMENTS 2,
 * DATA PERIODS) followed by one comma-separated record per hour. Field
 * positions and missing-value codes follow the EnergyPlus "Auxiliary Programs"
 * documentation (Weather Converter, EPW CSV format).
 *
 * Policy: required values (dry-bulb temperature, global/direct/diffuse
 * radiation) are never guessed. A file with any of them missing is rejected
 * and the first problems are listed. Optional values become null.
 */
import type { GroundTemperature, ParseEpwResult, WeatherHour, WeatherLocation } from './types';
import { fingerprintText } from './fingerprint';

const DAYS_IN_MONTH = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const MAX_LISTED_ERRORS = 10;

// Field index → [name, missing code (value ≥ code means missing), required]
const F = {
  year: 0, month: 1, day: 2, hour: 3,
  dryBulb: 6, dewPoint: 7, rh: 8, pressure: 9, ir: 12, ghi: 13, dni: 14, dhi: 15, windDir: 20, windSpeed: 21,
} as const;

const numberAt = (fields: string[], i: number): number => {
  const text = fields[i];
  return text === undefined || text.trim() === '' ? Number.NaN : Number(text);
};

/** Missing-value rule: NaN or at/above the EPW missing code. */
const optional = (value: number, missingAtOrAbove: number): number | null => (Number.isFinite(value) && value < missingAtOrAbove ? value : null);

function parseLocation(line: string): WeatherLocation | string {
  const f = line.split(',');
  if ((f[0] ?? '').trim().toUpperCase() !== 'LOCATION') return 'The first line must be the LOCATION header: this does not look like an EPW file.';
  const lat = Number(f[6]);
  const lon = Number(f[7]);
  const tz = Number(f[8]);
  const elev = Number(f[9]);
  if (!(Number.isFinite(lat) && Math.abs(lat) <= 90)) return 'LOCATION: the latitude is missing or impossible.';
  if (!(Number.isFinite(lon) && Math.abs(lon) <= 180)) return 'LOCATION: the longitude is missing or impossible.';
  if (!(Number.isFinite(tz) && Math.abs(tz) <= 14)) return 'LOCATION: the time zone is missing or impossible.';
  return {
    city: (f[1] ?? '').trim(), region: (f[2] ?? '').trim(), country: (f[3] ?? '').trim(), source: (f[4] ?? '').trim(), wmo: (f[5] ?? '').trim(),
    latitudeDeg: lat, longitudeDeg: lon, timeZoneH: tz, elevationM: Number.isFinite(elev) ? elev : 0,
  };
}

function parseGround(line: string | undefined): GroundTemperature[] {
  if (!line) return [];
  const f = line.split(',').map((s) => s.trim());
  const count = Number(f[1]);
  const result: GroundTemperature[] = [];
  for (let k = 0; k < (Number.isInteger(count) ? count : 0); k++) {
    const base = 2 + k * 16;
    const depth = Number(f[base]);
    const monthly = f.slice(base + 4, base + 16).map(Number);
    const prop = (i: number): number | null => {
      const v = f[base + i] === '' || f[base + i] === undefined ? Number.NaN : Number(f[base + i]);
      return Number.isFinite(v) && v > 0 ? v : null;
    };
    if (Number.isFinite(depth) && monthly.length === 12 && monthly.every(Number.isFinite)) {
      result.push({ depthM: depth, conductivityWPerMK: prop(1), densityKgPerM3: prop(2), specificHeatJPerKgK: prop(3), monthlyC: monthly });
    }
  }
  return result;
}

export function parseEpw(text: string, fileName: string): ParseEpwResult {
  const lines = text.split(/\r?\n/).filter((l) => l.trim() !== '');
  const location = parseLocation(lines[0] ?? '');
  if (typeof location === 'string') return { ok: false, errors: [location] };
  const dataStart = lines.findIndex((l) => l.toUpperCase().startsWith('DATA PERIODS'));
  if (dataStart < 0) return { ok: false, errors: ['The DATA PERIODS header line is missing: this does not look like a complete EPW file.'] };
  const header = lines.slice(0, dataStart + 1);
  const ground = parseGround(header.find((l) => l.toUpperCase().startsWith('GROUND TEMPERATURES')));
  const comments = header.filter((l) => l.toUpperCase().startsWith('COMMENTS')).map((l) => l.replace(/^COMMENTS \d,?/i, '').trim()).filter(Boolean).join(' ');

  let records = lines.slice(dataStart + 1).map((l) => l.split(','));
  const warnings: string[] = [];
  const isLeapDay = (f: string[]): boolean => numberAt(f, F.month) === 2 && numberAt(f, F.day) === 29;
  if (records.length === 8784 && records.some(isLeapDay)) {
    records = records.filter((f) => !isLeapDay(f));
    warnings.push('The file covers a leap year: the 24 hours of 29 February were dropped so the year has 365 days.');
  }
  if (records.length !== 8760) return { ok: false, errors: [`An EPW file for this simulation must hold one full year of 8760 hourly records; this file holds ${records.length}.`] };

  const errors: string[] = [];
  const problem = (message: string): void => {
    if (errors.length < MAX_LISTED_ERRORS) errors.push(message);
    else if (errors.length === MAX_LISTED_ERRORS) errors.push('… further problems not listed.');
  };
  const hours: WeatherHour[] = [];
  let missingIr = 0;
  let i = 0;
  for (let m = 1; m <= 12; m++) {
    for (let d = 1; d <= (DAYS_IN_MONTH[m - 1] ?? 0); d++) {
      for (let h = 1; h <= 24; h++, i++) {
        const f = records[i] ?? [];
        const where = `record ${i + 1} (${d}/${m} hour ${h})`;
        if (numberAt(f, F.month) !== m || numberAt(f, F.day) !== d || numberAt(f, F.hour) !== h) {
          problem(`${where}: expected month ${m}, day ${d}, hour ${h} but found ${f[F.month]}/${f[F.day]}/${f[F.hour]}; records must be one full year in chronological order.`);
          continue;
        }
        const dryBulb = optional(numberAt(f, F.dryBulb), 99.9);
        const ghi = optional(numberAt(f, F.ghi), 9999);
        const dni = optional(numberAt(f, F.dni), 9999);
        const dhi = optional(numberAt(f, F.dhi), 9999);
        if (dryBulb === null || dryBulb < -90) problem(`${where}: the dry-bulb temperature is missing.`);
        if (ghi === null || ghi < 0) problem(`${where}: the global horizontal radiation is missing or negative.`);
        if (dni === null || dni < 0) problem(`${where}: the direct normal radiation is missing or negative.`);
        if (dhi === null || dhi < 0) problem(`${where}: the diffuse horizontal radiation is missing or negative.`);
        const ir = optional(numberAt(f, F.ir), 9999);
        if (ir === null) missingIr++;
        hours.push({
          month: m, day: d, hour: h,
          dryBulbC: dryBulb ?? Number.NaN,
          dewPointC: optional(numberAt(f, F.dewPoint), 99.9),
          relativeHumidityPct: optional(numberAt(f, F.rh), 999),
          pressurePa: optional(numberAt(f, F.pressure), 999999),
          horizontalIrWPerM2: ir,
          ghiWhPerM2: ghi ?? Number.NaN, dniWhPerM2: dni ?? Number.NaN, dhiWhPerM2: dhi ?? Number.NaN,
          windDirectionDeg: optional(numberAt(f, F.windDir), 999),
          windSpeedMPerS: optional(numberAt(f, F.windSpeed), 999),
        });
      }
    }
  }
  if (errors.length > 0) return { ok: false, errors };
  if (missingIr > 0) warnings.push(`${missingIr} hours have no horizontal infrared (sky) radiation; for those hours the sky temperature is taken equal to the air temperature (no extra long-wave loss to the sky).`);
  const offsetMatch = /Irradiance Time Offset \(h\):\s*(-?\d+(?:\.\d+)?)/i.exec(comments);
  const irradianceTimeOffsetH = offsetMatch ? Number(offsetMatch[1]) : undefined;
  if (irradianceTimeOffsetH !== undefined) warnings.push(`The file states that its irradiance refers to ${irradianceTimeOffsetH} h from each time stamp (not the EPW mid-hour, -0.5 h); the sun position is computed at that time.`);
  if (ground.length === 0) warnings.push('The file has no ground temperatures; floors on the ground use the annual mean air temperature as the ground temperature (a crude stand-in).');

  const known = (s: string): boolean => s !== '' && s !== '-' && s.toLowerCase() !== 'unknown';
  const label = [location.city, location.region, location.country].filter(known).join(', ');
  return {
    ok: true,
    weather: {
      location, ground, hours, comments, warnings, isSynthetic: false,
      ...(irradianceTimeOffsetH !== undefined ? { irradianceTimeOffsetH } : {}),
      sourceLabel: `${label || 'Unnamed location'} — EPW file "${fileName}"${known(location.source) ? `, source ${location.source}` : ''}${known(location.wmo) ? `, WMO ${location.wmo}` : ''}`,
      fingerprint: fingerprintText(text),
    },
  };
}
