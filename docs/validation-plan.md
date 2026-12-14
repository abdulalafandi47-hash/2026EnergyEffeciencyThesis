# Verification and validation of the hourly simulation

**Verification** = the code solves the stated equations correctly. **Validation** = the model represents real buildings. This program has been verified (below). It has **not** been validated: no measured Cypriot building data and no certified comparison have been used yet. Passing tests is not validation.

## 1. Verification done (automated, `npm test`)

| Id | Check | Reference | Result | Test |
|---|---|---|---|---|
| VF1 | Finite-difference conduction vs. exact periodic solution, 24 h sinusoid, three constructions (heavy + insulation, single brick, insulation inside) | Heat-transfer-matrix solution of the 1-D heat equation (`src/simulation/periodic.ts`) | fine grid: amplitude within 0.5 %, lag within 0.05 h; default grid: within 2.5 % and 0.1 h | `tests/conduction.test.ts` |
| VF2 | Periodic solution limit: very long period → U, decrement 1 | Steady-state series resistance | exact to 10⁻⁶ | `tests/conduction.test.ts` |
| VF3 | Steady state: constant 0 °C outside, 20 °C inside, whole house | The independent steady-state envelope module (Σ U·A·ΔT) + ventilation | equal to 10⁻⁶ (relative) | `tests/simulation.test.ts` |
| VF4 | No driving force (everything at 20 °C, no sun, no gains) | Trivial solution | zero loads, 20 °C | `tests/simulation.test.ts` |
| VF5 | Annual whole-building energy balance | First law | residual < 10⁻⁴ of throughput (≈ 10⁻⁹ kWh observed) | `tests/simulation.test.ts` |
| VF6 | Hourly → monthly → annual sums, peak, intensity | Arithmetic | exact | `tests/simulation.test.ts` |
| VF7 | Time-step / grid convergence of annual cooling | Same model, 60 steps/h and 1 cm cells | < 1 % change | `tests/simulation.test.ts` |
| VF8 | Solar incidence angle | Duffie & Beckman Example 1.6.1 (θ ≈ 35°) | 35.2° | `tests/weather.test.ts` |
| VF9 | Declination and equation of time extremes; noon sun position | Known astronomical values | within 0.5° / 0.5 min | `tests/weather.test.ts` |
| VF10 | Irradiance decomposition on horizontal and north wall at noon | Hand calculation | exact | `tests/weather.test.ts` |
| VF11 | Physical directions: higher setpoint, lower g, lower internal gains, lighter roof → less cooling; orientation changes solar gains; g scales solar gains exactly | Physics | as expected | `tests/simulation.test.ts` |
| VF12 | Scenario results equal a direct run of the modified project | Same engine | identical | `tests/scenarios.test.ts` |
| VF13 | Deliberate-bug checks: 5 mutations of new code (energy-balance term, solar absorptance, sun vector sign, comparison sign, stale-results flag) | Each must make a test fail | all 5 detected | run on 2026-12-14 |

Limit of VF1–VF13: written by the same developer from the same reading of the methods (same caveat as V2 in `docs/limitations.md`).

## 2. Validation steps still to do (in order of value)

| Id | Step | What it needs | Status |
|---|---|---|---|
| V1 | Run the program with a documented Nicosia EPW (PVGIS TMY, `docs/data-sources.md`) and check the annual cooling intensity of a typical Cypriot house against published ranges (`docs/research-review.md` §4) | Done: the file is bundled. Still needed: a documented typical Cypriot house (the example house is illustrative) and the published ranges | **in progress**: first run of the illustrative example house (synthetic U 2.8 / g 0.6 glazing) gives 31.9 kWh/m²·yr sensible cooling, peak 2.57 kW; not yet compared with literature |
| V2 | ASHRAE 140 / BESTEST Case 600 and 900 (light and heavy single zone, the classic thermal-mass pair) built as projects; compare annual heating/cooling and peaks with the published ranges of other programs | The test specification (ASHRAE 140-2023 is sold; the free ANL user's manual and BESTEST reports describe the cases) and its weather file (Denver) | **open**. Do not claim ASHRAE 140 compliance; at most "compared with Case 600/900 reference ranges" |
| V3 | Comparative test against EnergyPlus for the example house in Nicosia: same geometry, constructions, ideal loads, constant gains/ventilation | EnergyPlus installed locally; an epJSON written by hand or by a small exporter | **open** (expected differences: Perez sky, wind-dependent convection, radiant exchange; see `docs/engineering-methods.md` §9) |
| V4 | Measured data from a Cypriot dwelling (indoor temperature in free-running mode, or metered cooling) | Monitoring data from a published study or a supervisor | **open**; physical validation remains incomplete until then |

## 3. How to repeat

```bash
npm test                       # all automated checks, including VF1–VF12
npm run dev                    # open #building → Dynamic simulation → Run simulation
```
Each result records its engine version, weather fingerprint and input fingerprint; the same inputs give the same fingerprint and identical numbers (`tests/simulation.test.ts`, "is deterministic").
