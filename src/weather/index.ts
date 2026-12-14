/** Public API of the weather module: EPW reading, solar geometry, the synthetic test climate. No screen code. */
export { parseEpw } from './epw';
export { fingerprintText } from './fingerprint';
export { dayOfYear, equationOfTimeMin, incidenceCos, skyTemperatureC, solarDeclinationDeg, STEFAN_BOLTZMANN, sunFromAngles, sunPosition, surfaceIrradiance } from './solar';
export type { Sun, SurfaceIrradiance } from './solar';
export { syntheticWeather } from './synthetic';
export type * from './types';
