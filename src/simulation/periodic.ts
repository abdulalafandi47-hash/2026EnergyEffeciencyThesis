/**
 * Exact response of a multilayer construction to a SINUSOIDAL temperature (heat-transfer
 * matrix method, the approach of ISO 13786 "Dynamic thermal characteristics").
 *
 * For a homogeneous layer of thickness d, conductivity λ and diffusivity a = λ/(ρc),
 * with k = (1 + i)/δ and periodic penetration depth δ = √(λT / (πρc)):
 *
 *   [θ₂]   [ cosh(kd)        −sinh(kd)/(λk) ] [θ₁]
 *   [q₂] = [ −λk·sinh(kd)     cosh(kd)       ] [q₁]
 *
 * (θ temperature amplitude, q heat-flux amplitude, positive from inside towards outside.)
 * A surface resistance R is [[1, −R], [0, 1]]. The matrices are chained from the inside air
 * to the outside air. With a unit outdoor amplitude and no indoor variation, the heat flux
 * INTO the zone is Y = −1/M₁₂: |Y| is the periodic thermal transmittance, |Y|/U the decrement
 * factor, and the phase of Y gives the time lag.
 *
 * This is derived here from the 1-D heat equation; it has not been checked clause by clause
 * against the text of ISO 13786 (the standard was not available), so no compliance is claimed.
 * It is used (1) to verify the numerical conduction model and (2) to describe thermal mass.
 */
import type { Layer } from '../engine';

interface Complex { re: number; im: number }
type Matrix = [Complex, Complex, Complex, Complex]; // m11, m12, m21, m22

const c = (re: number, im = 0): Complex => ({ re, im });
const add = (a: Complex, b: Complex): Complex => c(a.re + b.re, a.im + b.im);
const mul = (a: Complex, b: Complex): Complex => c(a.re * b.re - a.im * b.im, a.re * b.im + a.im * b.re);
const div = (a: Complex, b: Complex): Complex => {
  const d = b.re * b.re + b.im * b.im;
  return c((a.re * b.re + a.im * b.im) / d, (a.im * b.re - a.re * b.im) / d);
};
const neg = (a: Complex): Complex => c(-a.re, -a.im);
const cosh = (z: Complex): Complex => c(Math.cosh(z.re) * Math.cos(z.im), Math.sinh(z.re) * Math.sin(z.im));
const sinh = (z: Complex): Complex => c(Math.sinh(z.re) * Math.cos(z.im), Math.cosh(z.re) * Math.sin(z.im));

const matMul = (a: Matrix, b: Matrix): Matrix => [
  add(mul(a[0], b[0]), mul(a[1], b[2])),
  add(mul(a[0], b[1]), mul(a[1], b[3])),
  add(mul(a[2], b[0]), mul(a[3], b[2])),
  add(mul(a[2], b[1]), mul(a[3], b[3])),
];

const resistanceMatrix = (r: number): Matrix => [c(1), c(-r), c(0), c(1)];

function layerMatrix(layer: Layer, periodS: number): Matrix {
  const { thicknessM: d, lambdaWPerMK: lambda, densityKgPerM3: rho, specificHeatJPerKgK: cp } = layer;
  if (rho === undefined || cp === undefined || rho * cp === 0) return resistanceMatrix(d / lambda);
  const delta = Math.sqrt((lambda * periodS) / (Math.PI * rho * cp));
  const k = c(1 / delta, 1 / delta);
  const kd = c(d / delta, d / delta);
  const lk = mul(c(lambda), k);
  return [cosh(kd), neg(div(sinh(kd), lk)), neg(mul(lk, sinh(kd))), cosh(kd)];
}

export interface PeriodicResponse {
  periodS: number;
  uValueWPerM2K: number;
  /** |Y|, W/(m²·K): amplitude of heat flux into the zone per kelvin of outdoor amplitude. */
  periodicTransmittanceWPerM2K: number;
  /** |Y| / U (1 = no damping). */
  decrementFactor: number;
  /** Delay of the indoor heat-flux peak after the outdoor temperature peak, hours (0 ≤ lag < period). */
  timeLagH: number;
}

/** Layers listed INSIDE → OUTSIDE (as everywhere in this program). */
export function periodicResponse(layers: readonly Layer[], rsiM2KPerW: number, rseM2KPerW: number, periodS = 86400): PeriodicResponse {
  let m = resistanceMatrix(rsiM2KPerW);
  for (const layer of layers) m = matMul(layerMatrix(layer, periodS), m);
  m = matMul(resistanceMatrix(rseM2KPerW), m);
  const y = neg(div(c(1), m[1]));
  const u = 1 / (rsiM2KPerW + rseM2KPerW + layers.reduce((s, l) => s + l.thicknessM / l.lambdaWPerMK, 0));
  const amplitude = Math.hypot(y.re, y.im);
  let lag = (-Math.atan2(y.im, y.re) / (2 * Math.PI)) * (periodS / 3600);
  if (lag < 0) lag += periodS / 3600;
  return { periodS, uValueWPerM2K: u, periodicTransmittanceWPerM2K: amplitude, decrementFactor: amplitude / u, timeLagH: lag };
}
