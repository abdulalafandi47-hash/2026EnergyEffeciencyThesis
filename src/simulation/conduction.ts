/**
 * One-dimensional transient conduction through a multilayer construction:
 * finite-volume discretisation in space, fully implicit (backward Euler) in time.
 *
 * Each layer is split into n = ⌈d / Δx_max⌉ equal cells; each cell has one temperature node
 * at its centre with capacity C = ρ·c·Δx (J/(m²·K)) and half-cell resistances Δx/(2λ) to its
 * faces. A layer without ρ or c is a pure resistance (no storage). Each face connects to an
 * "equivalent temperature" through a boundary resistance:
 *   - env:       a temperature known at every step (outdoor sol-air temperature, a fixed
 *                temperature of an unconditioned space or the ground);
 *   - zone:      the zone air temperature T_air (unknown until the zone balance is solved) plus a
 *                known offset (absorbed radiant gains / h);
 *   - adiabatic: no heat flow.
 * Backward Euler is unconditionally stable and gives the exact steady state; its accuracy for
 * daily cycles is checked against the exact periodic solution in tests/conduction.test.ts.
 *
 * Coupling to the zone uses superposition: the new temperatures are T = X + T_air·Y, where X
 * solves the system with every known term and Y (constant) solves it for a unit zone
 * temperature. This keeps the coupled building system exact without iteration.
 */
import type { Layer } from '../engine';

export type BoundaryKind = 'env' | 'zone' | 'adiabatic';
export interface BoundarySpec {
  kind: BoundaryKind;
  /** Resistance from the equivalent temperature to the face, m²·K/W (ignored for adiabatic). */
  resistanceM2KPerW: number;
}

export class Conduction {
  readonly temps: Float64Array;
  readonly heatCapacityJPerM2K: number;
  readonly resistanceM2KPerW: number;
  private readonly cap: Float64Array; // C/Δt per node
  private readonly lower: Float64Array; // conductance to previous node
  private readonly upper: Float64Array; // conductance to next node
  private readonly kIn: number;
  private readonly kOut: number;
  private readonly cPrime: Float64Array;
  private readonly denom: Float64Array;
  private readonly x: Float64Array;
  private readonly y: Float64Array;
  private readonly innerZone: boolean;
  private readonly outerZone: boolean;

  constructor(layers: readonly Layer[], inner: BoundarySpec, outer: BoundarySpec, dtS: number, maxCellM: number, initialC: number) {
    const cellR: number[] = [];
    const cellC: number[] = [];
    for (const layer of layers) {
      const n = Math.max(1, Math.ceil(layer.thicknessM / maxCellM - 1e-9));
      const dx = layer.thicknessM / n;
      const rhoC = layer.densityKgPerM3 !== undefined && layer.specificHeatJPerKgK !== undefined ? layer.densityKgPerM3 * layer.specificHeatJPerKgK : 0;
      for (let i = 0; i < n; i++) {
        cellR.push(dx / layer.lambdaWPerMK);
        cellC.push(rhoC * dx);
      }
    }
    const n = cellR.length;
    if (n === 0) throw new Error('A construction needs at least one layer.');
    this.resistanceM2KPerW = cellR.reduce((s, r) => s + r, 0);
    this.heatCapacityJPerM2K = cellC.reduce((s, x) => s + x, 0);
    this.temps = new Float64Array(n).fill(initialC);
    this.cap = Float64Array.from(cellC, (x) => x / dtS);
    this.lower = new Float64Array(n);
    this.upper = new Float64Array(n);
    for (let i = 0; i < n - 1; i++) {
      const k = 1 / ((cellR[i] ?? 0) / 2 + (cellR[i + 1] ?? 0) / 2);
      this.upper[i] = k;
      this.lower[i + 1] = k;
    }
    const boundaryK = (b: BoundarySpec, halfCellR: number): number => (b.kind === 'adiabatic' ? 0 : 1 / (halfCellR + b.resistanceM2KPerW));
    this.kIn = boundaryK(inner, (cellR[0] ?? 0) / 2);
    this.kOut = boundaryK(outer, (cellR[n - 1] ?? 0) / 2);
    this.innerZone = inner.kind === 'zone';
    this.outerZone = outer.kind === 'zone';

    // Thomas factorisation of the constant tridiagonal matrix.
    this.cPrime = new Float64Array(n);
    this.denom = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const diag = this.cap[i]! + this.lower[i]! + this.upper[i]! + (i === 0 ? this.kIn : 0) + (i === n - 1 ? this.kOut : 0);
      const d = diag + (i > 0 ? this.lower[i]! * this.cPrime[i - 1]! : 0);
      this.denom[i] = d;
      this.cPrime[i] = -this.upper[i]! / d;
    }
    this.x = new Float64Array(n);
    this.y = new Float64Array(n);
    const unit = new Float64Array(n);
    if (this.innerZone) unit[0] = this.kIn;
    if (this.outerZone) unit[n - 1] = (unit[n - 1] ?? 0) + this.kOut;
    this.solveInto(unit, this.y);
  }

  private solveInto(rhs: Float64Array, out: Float64Array): void {
    const n = rhs.length;
    let prev = 0;
    for (let i = 0; i < n; i++) {
      prev = (rhs[i]! + (i > 0 ? this.lower[i]! * prev : 0)) / this.denom[i]!;
      out[i] = prev;
    }
    for (let i = n - 2; i >= 0; i--) out[i] = out[i]! - this.cPrime[i]! * out[i + 1]!;
  }

  /**
   * Solves the known part of the next step. `innerKnownC` / `outerKnownC` are the equivalent
   * temperatures of env faces, or the known offsets (radiant flux / h) of zone faces.
   */
  solve(innerKnownC: number, outerKnownC: number): void {
    const n = this.temps.length;
    const rhs = this.x; // reuse storage: rhs first, solution in place
    for (let i = 0; i < n; i++) rhs[i] = this.cap[i]! * this.temps[i]!;
    rhs[0] = rhs[0]! + this.kIn * innerKnownC;
    rhs[n - 1] = rhs[n - 1]! + this.kOut * outerKnownC;
    this.solveInto(rhs, this.x);
  }

  /** dT_face-coupling: how much the inner (or outer) node rises per kelvin of zone temperature. */
  zoneResponse(side: 'inner' | 'outer'): number {
    return side === 'inner' ? this.y[0]! : this.y[this.y.length - 1]!;
  }
  /** Inner (or outer) node temperature of the known part X. */
  knownNode(side: 'inner' | 'outer'): number {
    return side === 'inner' ? this.x[0]! : this.x[this.x.length - 1]!;
  }
  boundaryConductance(side: 'inner' | 'outer'): number {
    return side === 'inner' ? this.kIn : this.kOut;
  }

  /** Completes the step once the zone air temperature is known (any value when no face is zone-coupled). */
  commit(zoneC: number): void {
    for (let i = 0; i < this.temps.length; i++) this.temps[i] = this.x[i]! + zoneC * this.y[i]!;
  }

  /** Heat flux INTO the construction through its inner face, W/m², for the given equivalent temperature. */
  innerFlux(equivalentC: number): number {
    return this.kIn * (equivalentC - this.temps[0]!);
  }
  /** Heat flux INTO the construction through its outer face, W/m². */
  outerFlux(equivalentC: number): number {
    return this.kOut * (equivalentC - this.temps[this.temps.length - 1]!);
  }
  /** Stored heat relative to 0 °C, J/m² (for energy-balance checks). */
  storedJPerM2(): number {
    let s = 0;
    for (let i = 0; i < this.temps.length; i++) s += this.cap[i]! * this.temps[i]!;
    return s; // multiplied by Δt by the caller (cap holds C/Δt)
  }
}
