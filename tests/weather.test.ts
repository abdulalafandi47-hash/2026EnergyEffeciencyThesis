/**
 * Weather ingestion (EPW) and solar geometry.
 * All weather numbers are SYNTHETIC test data; the solar checks use textbook examples.
 */
import { describe, expect, it } from 'vitest';
import { dayOfYear, equationOfTimeMin, incidenceCos, parseEpw, skyTemperatureC, solarDeclinationDeg, sunPosition, sunFromAngles, surfaceIrradiance, syntheticWeather } from '../src/weather';
import { epwText } from './helpers/epw';

const ok = (text: string) => {
  const r = parseEpw(text, 'test.epw');
  if (!r.ok) throw new Error(r.errors.join('\n'));
  return r.weather;
};

describe('EPW parsing', () => {
  it('reads location, time zone, ground temperatures and 8760 hours', () => {
    const w = ok(epwText({ hour: (i) => ({ dryBulbC: i % 24, ghi: 100, dni: 200, dhi: 50, windSpeed: 3.5, windDirDeg: 270, rhPct: 61 }) }));
    expect(w.location).toMatchObject({ city: 'Synthetic Test Site', country: 'TST', latitudeDeg: 35, longitudeDeg: 33, timeZoneH: 2, elevationM: 100 });
    expect(w.hours).toHaveLength(8760);
    expect(w.ground).toEqual([{ depthM: 0.5, conductivityWPerMK: null, densityKgPerM3: null, specificHeatJPerKgK: null, monthlyC: [10, 11, 12, 14, 17, 20, 22, 23, 22, 19, 16, 13] }]);
    const h = w.hours[25]!;
    expect(h).toMatchObject({ month: 1, day: 2, hour: 2, dryBulbC: 1, ghiWhPerM2: 100, dniWhPerM2: 200, dhiWhPerM2: 50, windSpeedMPerS: 3.5, windDirectionDeg: 270, relativeHumidityPct: 61, horizontalIrWPerM2: 350 });
    expect(w.hours[8759]).toMatchObject({ month: 12, day: 31, hour: 24 });
  });

  it('reads the irradiance time offset a PVGIS file states, and assumes mid-hour (EPW convention) otherwise', () => {
    const pvgis = ok(epwText({ comments2: 'Irradiance Time Offset (h):-0.8383' }));
    expect(pvgis.irradianceTimeOffsetH).toBe(-0.8383);
    expect(pvgis.warnings.join(' ')).toMatch(/-0\.8383/);
    expect(ok(epwText()).irradianceTimeOffsetH).toBeUndefined();
  });

  it('leaves header fields a file marks "unknown" out of its label (as PVGIS files do)', () => {
    const w = ok(epwText({ location: 'LOCATION,unknown,-,unknown,ECMWF/ERA,unknown,35.17,33.36,2,156' }));
    expect(w.sourceLabel).not.toMatch(/unknown/i);
    expect(w.sourceLabel).toContain('ECMWF/ERA');
  });

  it('gives the same fingerprint for the same text and a different one for changed data', () => {
    const a = ok(epwText());
    expect(ok(epwText()).fingerprint).toBe(a.fingerprint);
    expect(ok(epwText({ hour: (i) => ({ dryBulbC: i === 100 ? 21 : 20 }) })).fingerprint).not.toBe(a.fingerprint);
  });

  it('rejects files that are not EPW or have the wrong number of hours', () => {
    const notEpw = parseEpw('hello,world', 'x.csv');
    expect(notEpw.ok).toBe(false);
    const short = parseEpw(epwText({ hours: 100 }), 'short.epw');
    expect(short.ok).toBe(false);
    if (!short.ok) expect(short.errors.join(' ')).toMatch(/8760/);
  });

  it('drops 29 February from a leap-year file and says so', () => {
    const r = parseEpw(epwText({ leapDay: true }), 'leap.epw');
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.weather.hours).toHaveLength(8760);
      expect(r.weather.warnings.join(' ')).toMatch(/29 February/);
    }
  });

  it('rejects missing dry-bulb temperature and radiation values instead of guessing them', () => {
    const t = parseEpw(epwText({ edit: (i, f) => { if (i === 10) f[6] = '99.9'; } }), 't.epw');
    expect(t.ok).toBe(false);
    if (!t.ok) expect(t.errors.join(' ')).toMatch(/dry-bulb/i);
    const r = parseEpw(epwText({ edit: (i, f) => { if (i === 10) f[14] = '9999'; } }), 'r.epw');
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.join(' ')).toMatch(/direct normal/i);
  });

  it('rejects records out of chronological order', () => {
    const r = parseEpw(epwText({ edit: (i, f) => { if (i === 5) f[3] = '9'; } }), 'order.epw');
    expect(r.ok).toBe(false);
  });

  it('keeps a missing long-wave sky value as null and warns', () => {
    const w = ok(epwText({ edit: (i, f) => { if (i === 3) f[12] = '9999'; } }));
    expect(w.hours[3]!.horizontalIrWPerM2).toBeNull();
    expect(w.warnings.join(' ')).toMatch(/infrared/i);
  });

  it('reads the soil properties given with the ground temperatures', () => {
    const w = ok(epwText({ ground: 'GROUND TEMPERATURES,1,0.5,2.3,1800,850,10,11,12,14,17,20,22,23,22,19,16,13' }));
    expect(w.ground[0]).toMatchObject({ depthM: 0.5, conductivityWPerMK: 2.3, densityKgPerM3: 1800, specificHeatJPerKgK: 850 });
  });

  it('treats a file without ground temperatures as having none', () => {
    expect(ok(epwText({ ground: null })).ground).toEqual([]);
  });
});

describe('synthetic test climate', () => {
  it('is clearly labelled as not real weather and is deterministic', () => {
    const a = syntheticWeather();
    expect(a.isSynthetic).toBe(true);
    expect(a.sourceLabel).toMatch(/SYNTHETIC/);
    expect(a.hours).toHaveLength(8760);
    expect(syntheticWeather().fingerprint).toBe(a.fingerprint);
    // Its radiation is internally consistent: GHI = DHI + DNI·cos θz at mid-hour.
    for (const h of a.hours) {
      const sun = sunPosition(dayOfYear(h.month, h.day), h.hour - 0.5, a.location.latitudeDeg, a.location.longitudeDeg, a.location.timeZoneH);
      expect(Math.abs(h.ghiWhPerM2 - (h.dhiWhPerM2 + h.dniWhPerM2 * Math.max(0, sun.cosZenith)))).toBeLessThan(1e-6);
    }
  });
});

describe('solar geometry', () => {
  it('counts the day of the year for a 365-day year', () => {
    expect(dayOfYear(1, 1)).toBe(1);
    expect(dayOfYear(2, 13)).toBe(44);
    expect(dayOfYear(12, 31)).toBe(365);
  });

  it('declination is about −23.4° at the December solstice, +23.4° in June and ≈0 at the equinoxes', () => {
    expect(solarDeclinationDeg(dayOfYear(12, 21))).toBeCloseTo(-23.44, 0);
    expect(solarDeclinationDeg(dayOfYear(6, 21))).toBeCloseTo(23.44, 0);
    expect(Math.abs(solarDeclinationDeg(dayOfYear(3, 20)))).toBeLessThan(1);
  });

  it('equation of time matches its known extremes (≈ −14 min mid-February, ≈ +16 min early November)', () => {
    expect(equationOfTimeMin(dayOfYear(2, 11))).toBeCloseTo(-14.2, 0);
    expect(equationOfTimeMin(dayOfYear(11, 3))).toBeCloseTo(16.4, 0);
  });

  it('reproduces Duffie & Beckman Example 1.6.1: incidence angle 35° (Madison, 13 Feb 10:30 solar time, β=45°, γ=15° W of S)', () => {
    // δ = −14°, ω = −22.5° as given in the example; surface azimuth 15° west of south = 195° from north.
    const sun = sunFromAngles(43, -14, -22.5);
    const theta = (Math.acos(incidenceCos(sun, 45, 195)) * 180) / Math.PI;
    expect(theta).toBeCloseTo(35.2, 0);
  });

  it('puts the noon sun due south at zenith φ − δ (northern hemisphere)', () => {
    const sun = sunFromAngles(35, 10, 0);
    expect((Math.acos(sun.cosZenith) * 180) / Math.PI).toBeCloseTo(25, 6);
    expect(sun.azimuthDeg).toBeCloseTo(180, 6);
  });

  it('places the morning sun in the east and the afternoon sun in the west', () => {
    expect(sunFromAngles(35, 0, -45).azimuthDeg).toBeGreaterThan(90 - 1e-9);
    expect(sunFromAngles(35, 0, -45).azimuthDeg).toBeLessThan(180);
    expect(sunFromAngles(35, 0, 45).azimuthDeg).toBeGreaterThan(180);
  });

  it('converts local standard time to solar time with longitude and the equation of time', () => {
    // On the standard meridian (lon = 15·tz) solar noon is at 12:00 − E.
    const doy = dayOfYear(6, 1);
    const e = equationOfTimeMin(doy);
    const noon = sunPosition(doy, 12 - e / 60, 35, 30, 2);
    expect(noon.azimuthDeg).toBeCloseTo(180, 3);
  });

  it('splits surface irradiance into beam, isotropic sky diffuse and ground-reflected parts', () => {
    const sun = sunFromAngles(35, 0, 0); // zenith 35°
    const horizontal = surfaceIrradiance(sun, 0, 0, { dni: 800, dhi: 100, ghi: 800 * Math.cos((35 * Math.PI) / 180) + 100 }, 0.2);
    expect(horizontal.beam).toBeCloseTo(800 * Math.cos((35 * Math.PI) / 180), 9);
    expect(horizontal.diffuse).toBeCloseTo(100, 9);
    expect(horizontal.reflected).toBeCloseTo(0, 9);
    const north = surfaceIrradiance(sun, 90, 0, { dni: 800, dhi: 100, ghi: 755.3 }, 0.2);
    expect(north.beam).toBe(0); // the sun is behind a north wall at noon
    expect(north.diffuse).toBeCloseTo(50, 9);
    expect(north.reflected).toBeCloseTo(0.2 * 755.3 * 0.5, 9);
  });

  it('gives no beam radiation when the sun is below the horizon', () => {
    const sun = sunFromAngles(35, 0, 120);
    expect(surfaceIrradiance(sun, 0, 0, { dni: 500, dhi: 0, ghi: 0 }, 0.2).beam).toBe(0);
  });

  it('derives the sky temperature from horizontal infrared radiation (σT⁴), or uses air temperature when missing', () => {
    expect(skyTemperatureC(5.670374419e-8 * 273.15 ** 4, 20)).toBeCloseTo(0, 6);
    expect(skyTemperatureC(null, 20)).toBe(20);
  });
});
