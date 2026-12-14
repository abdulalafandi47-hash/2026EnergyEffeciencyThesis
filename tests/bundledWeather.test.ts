/**
 * The weather file shipped with the program (public/weather/README.md): it must be the exact file
 * downloaded from PVGIS, and the EPW reader must accept it.
 */
import { describe, expect, it } from 'vitest';
import { parseEpw } from '../src/weather';

const text = Object.values(import.meta.glob<string>('../public/weather/nicosia_pvgis_tmy_2005-2023.epw', { query: '?raw', import: 'default', eager: true }))[0] ?? '';
const sha256 = async (s: string): Promise<string> =>
  Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))), (b) => b.toString(16).padStart(2, '0')).join('');

describe('bundled Nicosia weather (PVGIS 5.3 TMY)', () => {
  it('is byte-for-byte the downloaded file (SHA-256 recorded in public/weather/README.md)', async () => {
    expect(await sha256(text)).toBe('664f9b476bc2d5893fc6e0d8535b07ac6868e37875aee1aca19610f7287ac315');
  });

  it('is read as a complete year for Nicosia with the irradiance timing PVGIS states', () => {
    const parsed = parseEpw(text, 'nicosia_pvgis_tmy_2005-2023.epw');
    if (!parsed.ok) throw new Error(parsed.errors.join(' '));
    const w = parsed.weather;
    expect(w.hours).toHaveLength(8760);
    expect(w.location).toMatchObject({ latitudeDeg: 35.17, longitudeDeg: 33.36, timeZoneH: 2, elevationM: 156 });
    expect(w.irradianceTimeOffsetH).toBe(-0.8383);
    expect(w.ground).toEqual([]); // the file has none: floors use the annual mean air temperature (warned)
    expect(w.isSynthetic).toBe(false);
  });
});
