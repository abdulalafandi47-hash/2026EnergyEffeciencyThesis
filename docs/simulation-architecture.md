# Simulation architecture (dynamic simulation, Phase 3)

Date of decision: 2026-12-14. This records why the hourly simulation is built the way it is, so the choice can be defended in the thesis.

## 1. The question

The application already calculated steady-state U-values and element heat flows in the browser (TypeScript, Vite, Three.js, deployed as static files to GitHub Pages). The thesis needs **dynamic** behaviour: hourly cooling demand under Cyprus weather, thermal mass, solar gains, ventilation and internal gains, plus scenario comparison. Finite elements are excluded by the brief.

## 2. Options assessed

| Criterion | A. EnergyPlus integration | B. Own dynamic model in TypeScript (chosen) | C. Hybrid: browser UI + local simulation server |
|---|---|---|---|
| Scientific credibility | Highest: validated engine (ASHRAE 140 results published), community standard | Moderate: textbook methods, verified here against exact solutions; not validated | As A if the server runs EnergyPlus |
| Runs in the browser | **No.** EnergyPlus is a native program; no supported WebAssembly build is distributed | Yes | No: needs a local process |
| Windows / local setup | Needs EnergyPlus installed (≈ 400 MB), IDF/epJSON generation, file exchange | `npm install` only | Needs EnergyPlus + a server process |
| Deployment (GitHub Pages) | Impossible | Unchanged | Impossible (static hosting only) |
| Data exchange | Write epJSON, run, parse CSV/SQL outputs | In-memory objects | HTTP + files |
| Speed | Seconds per run | ≈ 0.3–0.4 s per annual run (8760 h, 5-min steps) | Seconds per run + transfer |
| Reproducibility | Excellent with pinned version | Excellent: deterministic, input fingerprint, unit tests | Pinned versions on two sides |
| Maintenance | Translating the house model into IDF objects | One code base, tests in the same suite | Two code bases and a protocol |
| Transparency for a thesis | Black box unless the Engineering Reference is studied | Every equation in `docs/engineering-methods.md` and in the code | As A |

## 3. Decision

**B — an independent, documented reduced-order dynamic model in TypeScript, verified against analytical solutions, with EnergyPlus kept as the recommended external comparison (validation step, not runtime dependency).**

Reasons:
1. It preserves the working application: same browser app, same data model, no server, GitHub Pages still works.
2. It is scientifically defensible **for the thesis question** (how envelope parameters change sensible cooling demand), because the comparison between scenarios uses one consistent model, and each physical mechanism the thesis studies is represented explicitly (transient conduction and thermal mass, solar gains through glazing and on opaque surfaces, sky long-wave exchange, ventilation, internal gains, setpoints, orientation).
3. Every equation is visible and tested, which suits a thesis better than an opaque call.
4. It is **not** equivalent to EnergyPlus. The differences (single air node with combined surface coefficients instead of a radiant network, isotropic sky instead of Perez, fixed outside coefficient instead of wind-dependent convection, no latent loads) are listed in `docs/engineering-methods.md` §9 and `docs/limitations.md`. Option A remains the route for validation (`docs/validation-plan.md`, step V3).

A proof of concept preceded the decision in the sense required by the brief: the conduction core was built first and compared with the exact periodic solution (§ verification in `docs/validation-plan.md`) before the zone model was written on top of it.

## 4. Structure

```
src/weather/     EPW reader, solar geometry, irradiance on surfaces, sky temperature, synthetic test climate (pure)
src/simulation/  conduction.ts   implicit finite-volume conduction (multilayer, superposition coupling)
                 periodic.ts     exact periodic response (transfer matrix) for verification and thermal-mass indicators
                 model.ts        BuildingProject → thermal model (reuses envelope geometry, checks, surface resistances)
                 simulate.ts     hourly loop, zone air balance, ideal loads, results, energy-balance check
                 scenarios.ts    scenario changes, comparison against the baseline (same engine)
                 settings.ts     settings, defaults (illustrative), validation
src/report/simulationReport.ts   report model (HTML/Markdown via existing renderers), JSON, hourly CSV
src/charts/seriesChart.ts        time-series line chart
src/ui/simulationPanel.ts        the "Dynamic simulation" tab of the building workspace
```

Module rules are enforced by `tests/architecture.test.ts`: `weather` depends on nothing; `simulation` may use `weather`, `envelope`, `engine`, `materials`; neither touches the DOM; the UI only displays results.

## 5. Data flow

1. The building workspace holds the `BuildingProject` (unchanged data model).
2. The simulation tab takes the project, the material records, a `WeatherData` (EPW file or the synthetic test climate) and `SimulationSettings`.
3. `buildThermalModel` turns components into opaque finite-difference elements and massless openings, or returns the list of missing data (nothing is guessed).
4. `runSimulation` runs a warm-up period (end of the year) then the 8760 recorded hours; `runComparison` repeats this for each scenario.
5. Results carry the settings, the weather fingerprint, an input fingerprint and the engine version, so a run can be reproduced exactly.
