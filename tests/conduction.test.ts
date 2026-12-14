/**
 * Transient conduction through multilayer constructions (finite differences, implicit Euler),
 * verified against the exact periodic solution (transfer-matrix method of the type used in ISO 13786)
 * and against steady state. All material numbers are SYNTHETIC test values.
 */
import { describe, expect, it } from 'vitest';
import type { Layer } from '../src/engine';
import { Conduction, periodicResponse } from '../src/simulation';

const heavy: Layer = { name: 'heavy (synthetic)', thicknessM: 0.2, lambdaWPerMK: 1.7, densityKgPerM3: 2300, specificHeatJPerKgK: 1000 };
const insulation: Layer = { name: 'insulation (synthetic)', thicknessM: 0.05, lambdaWPerMK: 0.035, densityKgPerM3: 30, specificHeatJPerKgK: 1400 };
const brick: Layer = { name: 'brick (synthetic)', thicknessM: 0.25, lambdaWPerMK: 0.5, densityKgPerM3: 1200, specificHeatJPerKgK: 900 };
const DAY = 86400;

/** Drives a construction with a sinusoidal outside temperature; returns the inside-face flux amplitude (W/m²) and lag (h) on the last day. */
function simulatePeriodic(layers: Layer[], dtS: number, maxCellM: number) {
  const rsi = 0.13;
  const rse = 0.04;
  const wall = new Conduction(layers, { kind: 'env', resistanceM2KPerW: rsi }, { kind: 'env', resistanceM2KPerW: rse }, dtS, maxCellM, 0);
  const steps = Math.round(DAY / dtS);
  let re = 0;
  let im = 0;
  for (let day = 0; day < 15; day++) {
    for (let k = 1; k <= steps; k++) {
      const t = day * DAY + k * dtS;
      wall.solve(0, 10 * Math.cos((2 * Math.PI * t) / DAY));
      wall.commit(0);
      if (day === 14) {
        const intoZone = -wall.innerFlux(0); // heat leaving the wall into the inside environment
        re += (intoZone * Math.cos((2 * Math.PI * t) / DAY) * 2) / steps;
        im += (intoZone * Math.sin((2 * Math.PI * t) / DAY) * 2) / steps;
      }
    }
  }
  // intoZone ≈ A·cos(ωt − φ) → re = A cos φ, im = A sin φ; lag = φ/ω
  const amplitude = Math.hypot(re, im) / 10;
  let lagH = (Math.atan2(im, re) / (2 * Math.PI)) * 24;
  if (lagH < 0) lagH += 24;
  return { amplitude, lagH, rsi, rse };
}

describe('periodic response (exact transfer-matrix solution)', () => {
  it('tends to the steady-state U-value for a very long period', () => {
    const r = periodicResponse([heavy, insulation], 0.13, 0.04, 1e9);
    const u = 1 / (0.13 + 0.2 / 1.7 + 0.05 / 0.035 + 0.04);
    expect(r.periodicTransmittanceWPerM2K).toBeCloseTo(u, 6);
    expect(r.decrementFactor).toBeCloseTo(1, 6);
    expect(r.uValueWPerM2K).toBeCloseTo(u, 12);
  });

  it('a heavy wall damps and delays the daily wave more than a light one of the same U-value', () => {
    const heavyR = periodicResponse([heavy, insulation], 0.13, 0.04, DAY);
    const lightR = periodicResponse([{ ...insulation, thicknessM: 0.05 + (0.2 / 1.7) * 0.035 }], 0.13, 0.04, DAY);
    expect(heavyR.uValueWPerM2K).toBeCloseTo(lightR.uValueWPerM2K, 9);
    expect(heavyR.decrementFactor).toBeLessThan(lightR.decrementFactor);
    expect(heavyR.timeLagH).toBeGreaterThan(lightR.timeLagH);
  });

  it('layer order matters dynamically (insulation outside beats insulation inside for damping) but not for U', () => {
    const out = periodicResponse([heavy, insulation], 0.13, 0.04, DAY);
    const inside = periodicResponse([insulation, heavy], 0.13, 0.04, DAY);
    expect(out.uValueWPerM2K).toBeCloseTo(inside.uValueWPerM2K, 12);
    expect(out.decrementFactor).not.toBeCloseTo(inside.decrementFactor, 3);
  });
});

describe('finite-difference conduction', () => {
  it('reaches the steady-state flux U·ΔT under constant boundary temperatures', () => {
    const wall = new Conduction([heavy, insulation], { kind: 'env', resistanceM2KPerW: 0.13 }, { kind: 'env', resistanceM2KPerW: 0.04 }, 3600, 0.02, 0);
    for (let i = 0; i < 24 * 200; i++) {
      wall.solve(20, 0);
      wall.commit(0);
    }
    const u = 1 / (0.13 + 0.2 / 1.7 + 0.05 / 0.035 + 0.04);
    expect(wall.innerFlux(20)).toBeCloseTo(u * 20, 6);
    expect(wall.outerFlux(0)).toBeCloseTo(-u * 20, 6);
  });

  for (const [name, layers] of [['heavy + insulation', [heavy, insulation]], ['single brick', [brick]], ['insulation inside', [insulation, heavy]]] as const) {
    it(`matches the exact periodic solution for a daily cycle (${name})`, () => {
      const exact = periodicResponse([...layers], 0.13, 0.04, DAY);
      const fine = simulatePeriodic([...layers], 60, 0.005);
      expect(fine.amplitude / exact.periodicTransmittanceWPerM2K).toBeCloseTo(1, 2); // within 0.5 %
      expect(Math.abs(fine.lagH - exact.timeLagH)).toBeLessThan(0.05);
      // The default settings (5-minute steps, cells ≤ 2 cm): backward Euler slightly over-damps the
      // daily wave (measured −1.4 % to −2.2 % in amplitude, ≤ 0.05 h in lag; see docs/engineering-methods.md).
      const standard = simulatePeriodic([...layers], 300, 0.02);
      expect(Math.abs(standard.amplitude / exact.periodicTransmittanceWPerM2K - 1)).toBeLessThan(0.025);
      expect(Math.abs(standard.lagH - exact.timeLagH)).toBeLessThan(0.1);
    });
  }

  it('treats a layer without density or specific heat as having no thermal mass (still a resistance)', () => {
    const massless = new Conduction([{ name: 'x', thicknessM: 0.1, lambdaWPerMK: 0.5 }], { kind: 'env', resistanceM2KPerW: 0.13 }, { kind: 'env', resistanceM2KPerW: 0.04 }, 600, 0.02, 0);
    expect(massless.heatCapacityJPerM2K).toBe(0);
    massless.solve(20, 0);
    massless.commit(0);
    expect(massless.innerFlux(20)).toBeCloseTo(20 / (0.13 + 0.2 + 0.04), 9); // responds instantly
  });

  it('couples to a zone temperature by superposition: commit(T) gives the same result as a known boundary at T', () => {
    const a = new Conduction([brick], { kind: 'zone', resistanceM2KPerW: 0.13 }, { kind: 'env', resistanceM2KPerW: 0.04 }, 600, 0.02, 15);
    const b = new Conduction([brick], { kind: 'env', resistanceM2KPerW: 0.13 }, { kind: 'env', resistanceM2KPerW: 0.04 }, 600, 0.02, 15);
    for (let i = 0; i < 50; i++) {
      a.solve(0.7, 30); // known part only (radiant term, as a temperature offset)
      a.commit(24);
      b.solve(24.7, 30);
      b.commit(0);
    }
    for (let j = 0; j < a.temps.length; j++) expect(a.temps[j]).toBeCloseTo(b.temps[j] ?? Number.NaN, 9);
  });

  it('an adiabatic face passes no heat', () => {
    const w = new Conduction([brick], { kind: 'env', resistanceM2KPerW: 0.13 }, { kind: 'adiabatic', resistanceM2KPerW: 0 }, 3600, 0.02, 0);
    for (let i = 0; i < 24 * 100; i++) {
      w.solve(20, 0);
      w.commit(0);
    }
    expect(w.innerFlux(20)).toBeCloseTo(0, 6);
    expect(w.temps.every((t) => Math.abs(t - 20) < 1e-6)).toBe(true);
  });
});
