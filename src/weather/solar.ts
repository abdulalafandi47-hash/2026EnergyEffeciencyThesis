/**
 * Solar geometry and irradiance on a tilted surface.
 *
 * Sources (formulas as given in Duffie, J.A. & Beckman, W.A., Solar Engineering of
 * Thermal Processes, Wiley; equation numbers of the 4th edition, 2013):
 *  - declination and equation of time: Spencer (1971) Fourier series (D&B eq. 1.5.3 and 1.6.1b);
 *  - solar time = standard time + 4·(L_loc − L_st) + E  [minutes, longitudes east positive];
 *  - incidence angle from the sun and surface-normal unit vectors (equivalent to D&B eq. 1.6.2);
 *  - isotropic sky (Liu & Jordan) diffuse and ground-reflected radiation (D&B eq. 2.15.1).
 * The isotropic model is a stated simplification: it underestimates diffuse radiation
 * on sun-facing surfaces compared with anisotropic models (e.g. Perez).
 *
 * Angles in degrees at the interface. Azimuths are measured CLOCKWISE FROM NORTH
 * (north 0°, east 90°, south 180°, west 270°).
 */
const RAD = Math.PI / 180;

const DAYS_BEFORE_MONTH = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334];

/** Day of a 365-day year (1 January = 1). */
export function dayOfYear(month: number, day: number): number {
  return (DAYS_BEFORE_MONTH[month - 1] ?? 0) + day;
}

const fractionalYear = (doy: number): number => (2 * Math.PI * (doy - 1)) / 365;

/** Solar declination δ, degrees (Spencer 1971). */
export function solarDeclinationDeg(doy: number): number {
  const b = fractionalYear(doy);
  return (
    (0.006918 - 0.399912 * Math.cos(b) + 0.070257 * Math.sin(b) - 0.006758 * Math.cos(2 * b) + 0.000907 * Math.sin(2 * b) - 0.002697 * Math.cos(3 * b) + 0.00148 * Math.sin(3 * b)) /
    RAD
  );
}

/** Equation of time E, minutes (Spencer 1971, as in D&B eq. 1.5.3). */
export function equationOfTimeMin(doy: number): number {
  const b = fractionalYear(doy);
  return 229.2 * (0.000075 + 0.001868 * Math.cos(b) - 0.032077 * Math.sin(b) - 0.014615 * Math.cos(2 * b) - 0.04089 * Math.sin(2 * b));
}

/** Direction of the sun as a unit vector in local (east, north, up) coordinates. */
export interface Sun {
  east: number;
  north: number;
  /** Equals cos θz (θz = zenith angle); negative when the sun is below the horizon. */
  cosZenith: number;
  /** Solar azimuth clockwise from north, degrees 0..360. */
  azimuthDeg: number;
}

/** Sun position from latitude φ, declination δ and hour angle ω (negative before solar noon). */
export function sunFromAngles(latitudeDeg: number, declinationDeg: number, hourAngleDeg: number): Sun {
  const phi = latitudeDeg * RAD;
  const delta = declinationDeg * RAD;
  const omega = hourAngleDeg * RAD;
  const up = Math.sin(phi) * Math.sin(delta) + Math.cos(phi) * Math.cos(delta) * Math.cos(omega);
  const east = -Math.cos(delta) * Math.sin(omega);
  const north = Math.cos(phi) * Math.sin(delta) - Math.sin(phi) * Math.cos(delta) * Math.cos(omega);
  const azimuth = Math.atan2(east, north) / RAD;
  return { east, north, cosZenith: up, azimuthDeg: azimuth < 0 ? azimuth + 360 : azimuth };
}

/**
 * Sun position at a LOCAL STANDARD time (decimal hours, e.g. 12.5) on day `doy`.
 * Longitude east positive, time zone in hours east of GMT (EPW conventions).
 */
export function sunPosition(doy: number, standardTimeH: number, latitudeDeg: number, longitudeDeg: number, timeZoneH: number): Sun {
  const solarTimeH = standardTimeH + (4 * (longitudeDeg - 15 * timeZoneH) + equationOfTimeMin(doy)) / 60;
  return sunFromAngles(latitudeDeg, solarDeclinationDeg(doy), 15 * (solarTimeH - 12));
}

/** cos of the angle of incidence of beam radiation on a surface (tilt from horizontal, azimuth of its outward normal). Negative = sun behind the surface. */
export function incidenceCos(sun: Sun, tiltDeg: number, azimuthDeg: number): number {
  const beta = tiltDeg * RAD;
  const gamma = azimuthDeg * RAD;
  return Math.sin(beta) * Math.sin(gamma) * sun.east + Math.sin(beta) * Math.cos(gamma) * sun.north + Math.cos(beta) * sun.cosZenith;
}

export interface SurfaceIrradiance {
  beam: number;
  diffuse: number;
  reflected: number;
  total: number;
}

/**
 * Irradiance on a surface (same unit as the inputs: W/m² or Wh/m² for an hour), isotropic sky.
 * `albedo` is the ground solar reflectance.
 */
export function surfaceIrradiance(sun: Sun, tiltDeg: number, azimuthDeg: number, radiation: { dni: number; dhi: number; ghi: number }, albedo: number): SurfaceIrradiance {
  const cosBeta = Math.cos(tiltDeg * RAD);
  const beam = sun.cosZenith > 0 ? radiation.dni * Math.max(0, incidenceCos(sun, tiltDeg, azimuthDeg)) : 0;
  const diffuse = (radiation.dhi * (1 + cosBeta)) / 2;
  const reflected = (radiation.ghi * albedo * (1 - cosBeta)) / 2;
  return { beam, diffuse, reflected, total: beam + diffuse + reflected };
}

export const STEFAN_BOLTZMANN = 5.670374419e-8;

/** Effective sky temperature from horizontal infrared radiation, T_sky = (IR/σ)^¼ (as in the EnergyPlus Engineering Reference); air temperature if IR is missing. */
export function skyTemperatureC(horizontalIrWPerM2: number | null, airC: number): number {
  if (horizontalIrWPerM2 === null || !(horizontalIrWPerM2 > 0)) return airC;
  return (horizontalIrWPerM2 / STEFAN_BOLTZMANN) ** 0.25 - 273.15;
}
