# Bundled weather

## `nicosia_pvgis_tmy_2005-2023.epw`

| | |
|---|---|
| What | Typical meteorological year (TMY) for Nicosia, Cyprus, in EnergyPlus EPW format |
| Source | PVGIS 5.3, European Commission Joint Research Centre — <https://re.jrc.ec.europa.eu/pvg_tools/en/> |
| Request | `https://re.jrc.ec.europa.eu/api/v5_3/tmy?lat=35.17&lon=33.36&outputformat=epw` (default settings) |
| Downloaded | 14 December 2026, kept byte-for-byte (Git does not convert its line endings: `.gitattributes`) |
| SHA-256 | `664f9b476bc2d5893fc6e0d8535b07ac6868e37875aee1aca19610f7287ac315` (checked by `tests/bundledWeather.test.ts`) |
| Months taken from | Jan, Apr, Jul 2005 · Sep 2006 · Dec 2007 · May 2009 · Oct 2010 · Feb, Jun 2011 · Mar 2015 · Aug 2018 · Nov 2023 |
| Data behind it | Irradiance: satellite (PVGIS-SARAH3); temperature, humidity, wind, pressure, infrared: ECMWF ERA5 reanalysis |
| Licence / credit | Free to use with acknowledgement: **© European Union, 2001–2026, PVGIS / Joint Research Centre** |

What to know when using it (also shown by the program as warnings):

- It is modelled data for a point (35.17 N, 33.36 E, 156 m), not measurements from a Nicosia weather station. The header's city, country and WMO fields say "unknown".
- Its irradiance values are instantaneous satellite values, stated by the file to refer to **−0.8383 h** from each time stamp (about 10 minutes past the start of the hour), not the EPW mean over the hour. The program places the sun at that time.
- It has **no ground temperatures**: floors on the ground use the annual mean air temperature (20.4 °C).
- Basic facts checked on download: 8760 hours, local standard time GMT+2, dry-bulb 3.6 to 39.7 °C (mean 20.4 °C), global horizontal 1912 kWh/m² a year.
