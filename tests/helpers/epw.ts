/**
 * Builds EPW text for tests. Every number here is SYNTHETIC test data, not weather.
 *
 * Field order follows the EnergyPlus "Auxiliary Programs" EPW definition
 * (35 comma-separated fields per hourly record).
 */
export interface EpwHourInput {
  dryBulbC: number;
  dewPointC?: number;
  rhPct?: number;
  pressurePa?: number;
  horizontalIr?: number;
  ghi?: number;
  dni?: number;
  dhi?: number;
  windDirDeg?: number;
  windSpeed?: number;
}

const DAYS_IN_MONTH = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

export interface EpwOptions {
  location?: string;
  ground?: string | null;
  hours?: number; // default 8760
  hour?: (index: number) => EpwHourInput;
  /** Mutate one record's 35 fields before joining (for broken-file tests). */
  edit?: (index: number, fields: string[]) => void;
  leapDay?: boolean;
  comments2?: string;
}

export function epwText(options: EpwOptions = {}): string {
  const location = options.location ?? 'LOCATION,Synthetic Test Site,-,TST,synthetic,000000,35.00,33.00,2.0,100.0';
  const ground =
    options.ground === undefined
      ? 'GROUND TEMPERATURES,1,0.5,,,,10.0,11.0,12.0,14.0,17.0,20.0,22.0,23.0,22.0,19.0,16.0,13.0'
      : options.ground;
  const header = [
    location,
    'DESIGN CONDITIONS,0',
    'TYPICAL/EXTREME PERIODS,0',
    ...(ground === null ? ['GROUND TEMPERATURES,0'] : [ground]),
    'HOLIDAYS/DAYLIGHT SAVINGS,No,0,0,0',
    'COMMENTS 1,synthetic test file',
    `COMMENTS 2,${options.comments2 ?? ''}`,
    'DATA PERIODS,1,1,Data,Sunday, 1/ 1,12/31',
  ];
  const rows: string[] = [];
  const total = options.hours ?? (options.leapDay ? 8784 : 8760);
  let index = 0;
  outer: for (let m = 1; m <= 12; m++) {
    const days = m === 2 && options.leapDay ? 29 : (DAYS_IN_MONTH[m - 1] ?? 0);
    for (let d = 1; d <= days; d++) {
      for (let h = 1; h <= 24; h++) {
        if (index >= total) break outer;
        const v = options.hour ? options.hour(index) : { dryBulbC: 20 };
        const fields = [
          '1999', String(m), String(d), String(h), '60', '?9?9?9?9E0?9?9?9?9?9?9?9?9?9?9?9?9?9?9?9*9*9?9?9?9',
          String(v.dryBulbC), String(v.dewPointC ?? 10), String(v.rhPct ?? 50), String(v.pressurePa ?? 101325),
          '0', '0', String(v.horizontalIr ?? 350), String(v.ghi ?? 0), String(v.dni ?? 0), String(v.dhi ?? 0),
          '999999', '999999', '999999', '9999', String(v.windDirDeg ?? 0), String(v.windSpeed ?? 2),
          '5', '5', '9999', '99999', '9', '999999999', '0', '0.1', '0', '88', '0.2', '0', '1.0',
        ];
        options.edit?.(index, fields);
        rows.push(fields.join(','));
        index++;
      }
    }
  }
  return [...header, ...rows].join('\r\n') + '\r\n';
}
