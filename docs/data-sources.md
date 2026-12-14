# Data sources used by the hourly simulation

What data the simulation uses, where each item comes from, and how far it is verified. Full research notes with every URL and access date: `docs/research-review.md` (accessed 2026-12-14).

## 1. Weather

| Dataset | Status in the program | Provenance | Terms | Verification |
|---|---|---|---|---|
| **SYNTHETIC test climate** (built in) | Default, for trying the program | Formula in `src/weather/synthetic.ts` (sinusoidal temperatures, clear-sky-like radiation at 35° N, 33° E). **Not the weather of any place.** | — | Labelled on screen, in warnings and in every report banner |
| Any EPW file loaded by the user | Supported ("Load EPW file…") | Whatever the file says (LOCATION header and comments are shown) | User's responsibility | Parser rejects incomplete files; fingerprint recorded with each result |
| **PVGIS 5.3 TMY for Nicosia (recommended)** | **Bundled**: `public/weather/nicosia_pvgis_tmy_2005-2023.epw`, offered in the weather list (provenance, SHA-256 and caveats in `public/weather/README.md`) | European Commission JRC, PVGIS. API: `https://re.jrc.ec.europa.eu/api/v5_3/tmy?lat=35.17&lon=33.36&outputformat=epw` (coordinates: approximate Nicosia position). Period 2005–2023; solar from SARAH-3/ERA5, other variables ERA5(-Land); typical months by ISO 15927-4 | Free use with acknowledgement "© European Union, Joint Research Centre" (no explicit redistribution clause; see research review §1.1) | Directly examined documentation; file downloaded 14 Dec 2026 and kept byte-for-byte (checked by `tests/bundledWeather.test.ts`). The file has no ground temperatures, says "unknown" for city and WMO, and states its irradiance refers to −0.8383 h from each stamp (instantaneous satellite values), which the program uses |
| climate.onebuilding.org TMYx, `CYP_NI_Nicosia.Aglantzia.176070_TMYx.2009-2023` (or Nicosia airport 176060) | Recommended as a cross-check; **do not commit** | Climate.OneBuilding.Org repository | "All Rights Reserved" on the site: link, do not redistribute | Directly examined listing |

The browser cannot call the PVGIS API (no CORS support), so the Nicosia file was downloaded once and committed under `public/weather/` with the JRC credit (PVGIS terms allow use with attribution). Git keeps it byte-for-byte (`.gitattributes`), so its fingerprint is the same on every machine.

## 2. Ground

The EPW GROUND TEMPERATURES header (monthly undisturbed temperature at the shallowest depth listed; soil λ, ρ, c if given). Without soil properties: λ = 2.0 W/(m·K), ρc = 2.0 MJ/(m³·K), the EN ISO 13370 "sand or gravel" category as reported by secondary sources (not checked against the standard). Without ground temperatures: the annual mean air temperature (warning shown).

## 3. Constants and defaults

| Item | Value | Source / status |
|---|---|---|
| Air volumetric heat capacity ρc | 1200 J/(m³·K) | Commonly used in EN ISO 13790 / 52016-1 hourly methods (≈ 1.2 kg/m³ × 1005 J/(kg·K)); clause **not confirmed** (standards paywalled) |
| Radiative outside coefficient h_r | 5·ε W/(m²·K) | Simplification as in EN ISO 13790 (secondary); ε default 0.9 (illustrative) |
| Surface resistances R_si 0.13 / 0.10 / 0.17, R_se 0.04 | Existing presets | R_se 0.04 and the R_si range confirmed in the free ISO 6946 preview; the direction-specific values are secondary (`docs/sources.md`, `docs/research-review.md` §6.2) |
| Stefan–Boltzmann constant | 5.670374419·10⁻⁸ W/(m²·K⁴) | CODATA exact value |
| Settings defaults: cooling 26 °C, heating 20 °C, 0.5 ACH, 4 W/m² internal gains (50 % radiant), absorptance walls 0.6 / roof 0.7, albedo 0.2 | Defaults | **Illustrative** inputs chosen to make the program usable; replace with documented thesis values |

## 4. Building data

Unchanged from the envelope workspace: material values are illustrative unless the user adds sourced custom materials (`docs/material-database.md`); window and door U/g/shading values must be entered with a source (the simulation refuses to run without U and g).

## 5. Cyprus regulation (for comparison only, not used in calculations)

Maximum U-values for new buildings and NZEBs reported as 0.40 W/(m²·K) for walls, roofs and floors and 2.25 W/(m²·K) for windows (Κ.Δ.Π. 121/2020 as summarised by secondary sources, e.g. Economidou et al. 2018, Energies 11:3071, and the EPBD Concerted Action 2020 report). The decree texts could not be opened (HTTP 403), so these are **secondary** values; see `docs/research-review.md` §3.
