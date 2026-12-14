/**
 * Turns a building-envelope project into the thermal model used by the hourly simulation.
 *
 * Reuse: geometry, areas, model checks and surface resistances come from the envelope module,
 * so the dynamic model sees exactly the areas and U-values of the steady-state workspace.
 *
 * Elements:
 *  - opaque layered elements (walls, roof, floor, partitions, layered doors) → finite-difference
 *    constructions; the inside face always faces the zone air;
 *  - windows, glazed doors and doors with a documented U-value → no thermal mass: U·A to the
 *    other side, plus transmitted solar g·F_sh·I·A for glazing.
 * The other side of an opaque element is: outdoor air with sun and sky (exterior), a fixed
 * temperature (unconditioned space), the ground (monthly ground temperature from the weather
 * file), or the same zone (partitions between conditioned rooms: internal thermal mass).
 */
import type { Layer } from '../engine';
import { checkModel, dimensionsOf, surfaceResistancesFor } from '../envelope';
import type { BuildingProject, Component, ComponentType, Construction, DocumentedValue, Exposure, Side } from '../envelope';
import { materialToLayer } from '../materials';
import type { MaterialRecord } from '../materials';
import type { SimulationSettings } from './settings';
import { validateSettings } from './settings';

export type OuterBoundary =
  | { kind: 'exterior'; tiltDeg: number; azimuthDeg: number; absorptance: number; rseM2KPerW: number }
  | { kind: 'fixed'; temperatureC: number; resistanceM2KPerW: number }
  | { kind: 'ground' }
  | { kind: 'zone'; resistanceM2KPerW: number };

export interface OpaqueElement {
  componentId: string;
  name: string;
  type: ComponentType;
  areaM2: number;
  layers: Layer[];
  rsiM2KPerW: number;
  outer: OuterBoundary;
  usesUnverifiedData: boolean;
}

export interface TransparentElement {
  componentId: string;
  name: string;
  type: ComponentType;
  areaM2: number;
  uValueWPerM2K: number;
  /** 0 for opaque doors. */
  gValue: number;
  shadingFactor: number;
  azimuthDeg: number;
  /** null = outdoor air; a number = fixed temperature of an unconditioned space. */
  otherSideC: number | null;
  usesUnverifiedData: boolean;
}

export interface ThermalModel {
  opaque: OpaqueElement[];
  transparent: TransparentElement[];
  floorAreaM2: number;
  airVolumeM3: number;
  warnings: string[];
}

const SIDE_AZIMUTH: Record<Side, number> = { north: 0, east: 90, south: 180, west: 270 };
const normalise = (deg: number): number => ((deg % 360) + 360) % 360;

function layersOf(construction: Construction, materials: readonly MaterialRecord[], label: string, errors: string[], warnings: string[]): Layer[] {
  if (construction.layers.length === 0) errors.push(`${label}: no construction layers have been entered.`);
  const layers: Layer[] = [];
  construction.layers.forEach((l, i) => {
    const material = l.materialId === null ? undefined : materials.find((m) => m.id === l.materialId);
    if (!material) errors.push(`${label}, layer ${i + 1}: ${l.materialId === null ? 'no material chosen' : `material "${l.materialId}" is not in the material database`}.`);
    if (l.thicknessM === null || !(l.thicknessM > 0)) errors.push(`${label}, layer ${i + 1}: enter a thickness greater than zero.`);
    if (material && l.thicknessM !== null && l.thicknessM > 0) {
      const layer = materialToLayer(material, l.thicknessM);
      if (layer.densityKgPerM3 === undefined || layer.specificHeatJPerKgK === undefined) warnings.push(`${label}, layer ${i + 1} (${material.name}): density or specific heat is missing, so this layer stores no heat in the simulation.`);
      layers.push(layer);
    }
  });
  return layers;
}

function documented(v: DocumentedValue | null, label: string, what: string, min: number, max: number, errors: string[]): number | null {
  if (!v) {
    errors.push(`${label}: enter a documented ${what} (with its source); the simulation needs it.`);
    return null;
  }
  if (!(Number.isFinite(v.value) && v.value >= min && v.value <= max) || v.source.trim() === '') {
    errors.push(`${label}: the ${what} ${v.value} is outside ${min}–${max} or has no source.`);
    return null;
  }
  return v.value;
}

const isUnverified = (...values: Array<DocumentedValue | null>): boolean => values.some((v) => v !== null && (v.status === 'illustrative' || v.status === 'unverified'));

export function buildThermalModel(project: BuildingProject, materials: readonly MaterialRecord[], settings: SimulationSettings): { ok: true; model: ThermalModel } | { ok: false; errors: string[] } {
  const errors = validateSettings(settings);
  const warnings: string[] = [];
  for (const issue of checkModel(project)) {
    const owner = project.components.find((c) => c.id === issue.componentId);
    errors.push(owner ? `${owner.name}: ${issue.message}` : issue.message);
  }
  const deltaForCase = settings.surfaceResistanceCase === 'cooling' ? -1 : 1;
  const opaque: OpaqueElement[] = [];
  const transparent: TransparentElement[] = [];

  const otherSide = (exposure: Exposure, label: string): { kind: 'outside' } | { kind: 'fixed'; c: number } | { kind: 'ground' } | { kind: 'zone' } | null => {
    if (exposure.kind === 'unconditioned') {
      if (exposure.temperatureC === null) {
        errors.push(`${label}: enter the temperature of the unconditioned space behind it.`);
        return null;
      }
      return { kind: 'fixed', c: exposure.temperatureC };
    }
    if (exposure.kind === 'conditioned') return { kind: 'zone' };
    return exposure;
  };

  const addOpaque = (c: Component, construction: Construction, exposure: Exposure, areaM2: number, azimuthDeg: number, tiltDeg: number, absorptance: number): void => {
    const layers = layersOf(construction, materials, c.name, errors, warnings);
    const side = otherSide(exposure, c.name);
    if (!side) return;
    const presetSide = side.kind === 'fixed' || side.kind === 'zone' ? 'unconditioned' : 'outside';
    const surfaces = surfaceResistancesFor(c.type, deltaForCase, presetSide);
    const outer: OuterBoundary =
      side.kind === 'outside' ? { kind: 'exterior', tiltDeg, azimuthDeg, absorptance, rseM2KPerW: surfaces.outsideM2KPerW }
      : side.kind === 'fixed' ? { kind: 'fixed', temperatureC: side.c, resistanceM2KPerW: surfaces.outsideM2KPerW }
      : side.kind === 'zone' ? { kind: 'zone', resistanceM2KPerW: surfaces.outsideM2KPerW }
      : { kind: 'ground' };
    if (!(areaM2 > 0)) {
      warnings.push(`${c.name}: its net area is zero, so it is left out.`);
      return;
    }
    opaque.push({
      componentId: c.id, name: c.name, type: c.type, areaM2, layers, rsiM2KPerW: surfaces.insideM2KPerW, outer,
      usesUnverifiedData: layers.some((l) => l.propertyStatus === 'illustrative' || l.propertyStatus === 'unverified') || surfaces.status === 'unverified',
    });
  };

  for (const c of project.components) {
    const area = dimensionsOf(project, c).netAreaM2;
    switch (c.type) {
      case 'exterior-wall':
        addOpaque(c, c.construction, c.exposure, area, normalise(SIDE_AZIMUTH[c.side] + settings.orientationDeg), 90, settings.wallSolarAbsorptance);
        break;
      case 'partition':
        addOpaque(c, c.construction, c.exposure, area, 0, 90, 0);
        break;
      case 'roof':
        addOpaque(c, c.construction, c.exposure, area, 0, 0, settings.roofSolarAbsorptance);
        break;
      case 'floor':
        addOpaque(c, c.construction, c.exposure, area, 0, 180, settings.wallSolarAbsorptance);
        break;
      default: {
        const host = project.components.find((h) => h.id === c.hostId);
        if (!host || host.type !== 'exterior-wall') break; // reported by checkModel
        const azimuthDeg = normalise(SIDE_AZIMUTH[host.side] + settings.orientationDeg);
        if (c.type === 'door' && c.spec.kind === 'layers') {
          addOpaque(c, c.spec.construction, host.exposure, area, azimuthDeg, 90, settings.wallSolarAbsorptance);
          break;
        }
        const side = otherSide(host.exposure, c.name);
        const glass = c.type === 'door' ? null : c;
        const uDoc = glass ? glass.uValue : c.type === 'door' && c.spec.kind === 'u-value' ? c.spec.uValue : null;
        const u = documented(uDoc, c.name, 'U-value', 0.05, 20, errors);
        const g = glass ? documented(glass.gValue, c.name, 'g-value (solar energy transmittance)', 0, 1, errors) : 0;
        let shading = 1;
        if (glass?.shadingFactor) shading = documented(glass.shadingFactor, c.name, 'shading reduction factor', 0, 1, errors) ?? 1;
        else if (glass) warnings.push(`${c.name}: no shading factor entered, so it is taken as 1 (no shading).`);
        if (!side || u === null || g === null) break;
        transparent.push({
          componentId: c.id, name: c.name, type: c.type, areaM2: area, uValueWPerM2K: u, gValue: g, shadingFactor: shading, azimuthDeg,
          otherSideC: side.kind === 'fixed' ? side.c : null,
          usesUnverifiedData: glass ? isUnverified(glass.uValue, glass.gValue, glass.shadingFactor) : isUnverified(uDoc),
        });
        if (side.kind === 'fixed') transparent[transparent.length - 1]!.gValue = 0; // no sun through a wall to an unconditioned space
      }
    }
  }
  if (opaque.length === 0 && errors.length === 0) errors.push('The project has no opaque elements (walls, roof, floor): there is nothing to simulate.');
  if (errors.length > 0) return { ok: false, errors };

  const has = (type: ComponentType): boolean => project.components.some((c) => c.type === type);
  if (!has('roof')) warnings.push('The project has no roof: no heat flows through the top of the zone (treated as adiabatic).');
  if (!has('floor')) warnings.push('The project has no floor: no heat flows through the bottom of the zone (treated as adiabatic).');
  const walls = project.components.filter((c) => c.type === 'exterior-wall').length;
  if (walls < 4) warnings.push(`Only ${walls} of 4 sides have an exterior wall: the missing sides are treated as adiabatic.`);
  if ([...opaque, ...transparent].some((e) => e.usesUnverifiedData)) warnings.push('Some values used are illustrative or unverified (materials, surface resistances or opening data): the results are a demonstration, not design values.');

  const g = project.geometry;
  return { ok: true, model: { opaque, transparent, floorAreaM2: g.lengthM * g.depthM, airVolumeM3: g.lengthM * g.depthM * g.heightM, warnings } };
}
