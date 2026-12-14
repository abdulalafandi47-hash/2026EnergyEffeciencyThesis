/**
 * Hourly weather for one year, as read from an EnergyPlus Weather (EPW) file.
 *
 * Conventions (EPW definition, EnergyPlus "Auxiliary Programs" documentation):
 *  - times are LOCAL STANDARD TIME (no daylight saving); `hour` 1..24 is the hour ENDING at that time;
 *  - radiation values are the energy received during the hour ending at `hour`, Wh/m²
 *    (numerically equal to the mean irradiance over that hour in W/m²);
 *  - temperatures are instantaneous values at the time stamp.
 * A missing optional value is null; missing required values make the file unusable.
 */
export interface WeatherLocation {
  city: string;
  region: string;
  country: string;
  /** Data source code given in the file (e.g. a TMY/TMYx label). */
  source: string;
  wmo: string;
  /** Degrees, north positive. */
  latitudeDeg: number;
  /** Degrees, EAST positive (EPW convention). */
  longitudeDeg: number;
  /** Hours from GMT, east positive. */
  timeZoneH: number;
  elevationM: number;
}

export interface WeatherHour {
  month: number;
  day: number;
  /** 1..24, hour ending. */
  hour: number;
  dryBulbC: number;
  dewPointC: number | null;
  relativeHumidityPct: number | null;
  pressurePa: number | null;
  /** Horizontal infrared radiation from the sky, W/m² (used for the sky temperature). */
  horizontalIrWPerM2: number | null;
  /** Global horizontal irradiation, Wh/m². */
  ghiWhPerM2: number;
  /** Direct normal irradiation, Wh/m². */
  dniWhPerM2: number;
  /** Diffuse horizontal irradiation, Wh/m². */
  dhiWhPerM2: number;
  windDirectionDeg: number | null;
  windSpeedMPerS: number | null;
}

export interface GroundTemperature {
  depthM: number;
  /** Soil properties stated in the file for this depth (often blank → null). */
  conductivityWPerMK: number | null;
  densityKgPerM3: number | null;
  specificHeatJPerKgK: number | null;
  /** Monthly undisturbed ground temperature, January..December, °C. */
  monthlyC: number[];
}

export interface WeatherData {
  location: WeatherLocation;
  ground: GroundTemperature[];
  /** Exactly 8760 hours, 1 January 01:00 .. 31 December 24:00. */
  hours: WeatherHour[];
  /** What the data is and where it came from, shown on every result. */
  sourceLabel: string;
  /** True only for the built-in synthetic test climate (NOT real weather). */
  isSynthetic: boolean;
  /** Hash of the file text (or of the generated values): identifies the exact dataset. */
  fingerprint: string;
  comments: string;
  warnings: string[];
  /**
   * When the irradiance values refer to, in hours relative to the record's time stamp. Absent: −0.5
   * (EPW convention: the mean of the hour ending at the stamp). PVGIS files state their own value
   * ("Irradiance Time Offset (h)") because their irradiance is an instantaneous satellite value.
   */
  irradianceTimeOffsetH?: number;
}

export type ParseEpwResult = { ok: true; weather: WeatherData } | { ok: false; errors: string[] };
