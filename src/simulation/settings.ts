/**
 * Simulation settings. Every default below is an ILLUSTRATIVE input chosen to make the program
 * usable, not a value taken from a Cypriot regulation or a measurement. Each is shown on screen
 * and in every result so that it can be replaced by a documented value for the thesis.
 */
export interface SimulationSettings {
  /** Calculation steps per hour (weather is hourly; temperatures are interpolated within the hour). */
  stepsPerHour: number;
  /** Largest finite-difference cell thickness, m. */
  maxCellThicknessM: number;
  /** Days simulated before the recorded year (taken from the end of the year) so that stored heat is realistic on 1 January. */
  warmUpDays: number;
  /** Zone air is not allowed above this temperature (ideal sensible cooling). null = no cooling (free-running in summer). */
  coolingSetpointC: number | null;
  /** Zone air is not allowed below this temperature (ideal heating). null = no heating. */
  heatingSetpointC: number | null;
  /** Outdoor air entering the zone (infiltration + ventilation), air changes per hour of the zone volume, constant all year. */
  airChangesPerHour: number;
  /** Internal heat gains (people, appliances, lighting), W per m² of floor, constant all year. */
  internalGainsWPerM2: number;
  /** Share of internal gains released as radiation to the room surfaces (the rest goes straight to the air). */
  internalGainsRadiantFraction: number;
  /** Solar absorptance of the outside face of exterior walls (and layered doors, exposed floors). */
  wallSolarAbsorptance: number;
  /** Solar absorptance of the outside face of the roof. */
  roofSolarAbsorptance: number;
  /** Long-wave emissivity of outside faces (sets the radiative part of the outside surface coefficient). */
  exteriorEmissivity: number;
  /** Solar reflectance of the ground in front of the building (albedo). */
  groundReflectance: number;
  /** Rotation of the whole building, degrees clockwise: 0 = the "north" wall faces north. */
  orientationDeg: number;
  /** Which heat-flow direction chooses the roof/floor surface resistances: summer (cooling) or winter (heating). */
  surfaceResistanceCase: 'cooling' | 'heating';
  /** Seasonal energy efficiency ratio of the cooling system (kWh heat / kWh electricity). null = do not estimate electricity. */
  coolingSeer: number | null;
  /** Seasonal coefficient of performance of the heating system. null = do not estimate electricity. */
  heatingCop: number | null;
}

export const DEFAULT_SIMULATION_SETTINGS: SimulationSettings = {
  stepsPerHour: 12,
  maxCellThicknessM: 0.02,
  warmUpDays: 60,
  coolingSetpointC: 26,
  heatingSetpointC: 20,
  airChangesPerHour: 0.5,
  internalGainsWPerM2: 4,
  internalGainsRadiantFraction: 0.5,
  wallSolarAbsorptance: 0.6,
  roofSolarAbsorptance: 0.7,
  exteriorEmissivity: 0.9,
  groundReflectance: 0.2,
  orientationDeg: 0,
  surfaceResistanceCase: 'cooling',
  coolingSeer: null,
  heatingCop: null,
};

/**
 * Soil used between a ground floor and the depth of the weather file's ground temperature when the
 * file gives no soil properties: the "sand or gravel" category of EN ISO 13370 (λ = 2.0 W/(m·K),
 * ρc = 2.0 MJ/(m³·K)), as reported in secondary sources; not checked against the standard's text.
 */
export const DEFAULT_SOIL = { conductivityWPerMK: 2.0, densityKgPerM3: 2000, specificHeatJPerKgK: 1000 } as const;

/** Volumetric heat capacity of air ρ·c, J/(m³·K): the rounded value commonly used in EN ISO 13790 / 52016 hourly methods (≈ 1.2 kg/m³ × 1005 J/(kg·K)). */
export const AIR_HEAT_CAPACITY_J_PER_M3K = 1200;

export const SETTING_LABELS: Record<keyof SimulationSettings, string> = {
  stepsPerHour: 'Steps per hour',
  maxCellThicknessM: 'Largest cell thickness (m)',
  warmUpDays: 'Warm-up days',
  coolingSetpointC: 'Cooling setpoint (°C)',
  heatingSetpointC: 'Heating setpoint (°C)',
  airChangesPerHour: 'Air changes per hour (infiltration + ventilation)',
  internalGainsWPerM2: 'Internal gains (W/m² floor)',
  internalGainsRadiantFraction: 'Radiant share of internal gains',
  wallSolarAbsorptance: 'Wall solar absorptance',
  roofSolarAbsorptance: 'Roof solar absorptance',
  exteriorEmissivity: 'Outside surface emissivity',
  groundReflectance: 'Ground reflectance (albedo)',
  orientationDeg: 'Building rotation (° clockwise)',
  surfaceResistanceCase: 'Roof/floor surface resistances for',
  coolingSeer: 'Cooling seasonal efficiency SEER',
  heatingCop: 'Heating seasonal COP',
};

/** Problems with the settings (empty = usable). */
export function validateSettings(s: SimulationSettings): string[] {
  const issues: string[] = [];
  const between = (key: keyof SimulationSettings, value: number, min: number, max: number): void => {
    if (!(Number.isFinite(value) && value >= min && value <= max)) issues.push(`${SETTING_LABELS[key]} must be between ${min} and ${max} (got ${value}).`);
  };
  if (!Number.isInteger(s.stepsPerHour)) issues.push('Steps per hour must be a whole number.');
  between('stepsPerHour', s.stepsPerHour, 1, 60);
  between('maxCellThicknessM', s.maxCellThicknessM, 0.002, 0.1);
  between('warmUpDays', s.warmUpDays, 0, 365);
  if (s.coolingSetpointC !== null) between('coolingSetpointC', s.coolingSetpointC, 10, 40);
  if (s.heatingSetpointC !== null) between('heatingSetpointC', s.heatingSetpointC, 0, 30);
  if (s.coolingSetpointC !== null && s.heatingSetpointC !== null && s.heatingSetpointC > s.coolingSetpointC) issues.push('The heating setpoint must not be above the cooling setpoint.');
  between('airChangesPerHour', s.airChangesPerHour, 0, 50);
  between('internalGainsWPerM2', s.internalGainsWPerM2, 0, 100);
  between('internalGainsRadiantFraction', s.internalGainsRadiantFraction, 0, 1);
  between('wallSolarAbsorptance', s.wallSolarAbsorptance, 0, 1);
  between('roofSolarAbsorptance', s.roofSolarAbsorptance, 0, 1);
  between('exteriorEmissivity', s.exteriorEmissivity, 0, 1);
  between('groundReflectance', s.groundReflectance, 0, 1);
  between('orientationDeg', s.orientationDeg, -360, 360);
  if (s.surfaceResistanceCase !== 'cooling' && s.surfaceResistanceCase !== 'heating') issues.push('The surface-resistance case must be "cooling" or "heating".');
  if (s.coolingSeer !== null) between('coolingSeer', s.coolingSeer, 0.5, 15);
  if (s.heatingCop !== null) between('heatingCop', s.heatingCop, 0.5, 10);
  return issues;
}
