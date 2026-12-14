# Building Thermal Simulator

Thesis project (Civil and Environmental Engineering). The research objective is to investigate how insulation, thermal mass, solar gains and building-envelope characteristics influence residential cooling demand in Cyprus. The application is a 3D-first browser tool with two linked workspaces: a **single-wall calculator** (build a multilayer wall, get its steady-state thermal properties, compare alternatives, write a calculation report) and a **building envelope** workspace (walls, partitions, roof, floor, windows and doors of a simplified house, each calculated in steady state). A third capability, the **Dynamic simulation** tab of the building workspace, simulates the house hour by hour for a year from an EPW weather file (transient conduction through every layer, solar gains, sky radiation, ventilation, internal gains, ideal sensible cooling and heating) and compares energy-efficiency scenarios by their cooling demand.

## Current status: all 8 stages done (Stage 8: whole-application testing and limitations)

| Stage | Content | State |
|---|---|---|
| 1 | Repository inspection, architecture | done |
| 2 | Thermal calculation engine + tests | done |
| 3 | Material database, custom materials | done (all values illustrative) |
| 4 | Wall editor + input validation (UI) | done |
| **5** | **Interactive 3D visualisation** | **done** |
| **6** | **Temperature profile, results, comparison; dark 3D-first workspace** | **done** |
| **7** | **Calculation reports (HTML/Markdown/JSON/CSV/PDF), saved walls, source documentation** | **done** |
| **8** | **Whole-application testing, requirements audit, limitations; custom materials and the material database on screen** | **done** |

## New: dynamic simulation (Phase 3)

In the building workspace open the **Dynamic simulation** tab (results panel). Choose the weather (the bundled PVGIS typical year for Nicosia, the built-in SYNTHETIC test climate, or any EPW file you load; see `docs/data-sources.md`), adjust the settings (setpoints, air changes, internal gains, absorptances, rotation, SEER/COP), add scenarios (add insulation or thermal mass to walls/roof/floor, glazing U and g, shading, orientation, ventilation, setpoint, gains, absorptance) and press **Run simulation**. You get annual and monthly cooling and heating demand (kWh, kWh/m²), the peak cooling load and its time, hourly charts of temperatures and loads for any week, the annual heat balance by element, decrement factor and time lag of each element, a scenario comparison (difference and %), and exports (HTML/Markdown/PDF report, JSON, hourly CSV).

Method: implicit finite-difference conduction coupled to a single-air-node zone balance (no finite elements), isotropic-sky solar radiation, ground floors coupled through soil to the EPW ground temperature. Verified against exact periodic and steady-state solutions and a closed annual energy balance; **not validated** against measurements or ASHRAE 140. Read `docs/engineering-methods.md`, `docs/validation-plan.md` and `docs/simulation-architecture.md`.

## Building envelope workspace

A **Building envelope** button in the top bar (or `…/#building`) opens a second workspace for a simplified single-storey, single-zone house: exterior walls with windows, glazed doors and doors cut into them, interior partitions, a flat roof and a floor. Start from a blank project or an **illustrative example house** (not a real or verified building). Each element is calculated on its own in steady state, with its own temperature difference and surface resistances (roofs and floors depend on the heat-flow direction); the envelope total is Σ Uᵢ·Aᵢ·ΔTᵢ over the elements that could be calculated. Windows and doors need a **documented U-value with a source**; nothing is assumed. Ground floors are listed as **unsupported** (EN ISO 13370 not implemented), solar gains are **not** calculated, and partitions between conditioned rooms are not counted. The 3D view shows the whole house: click an element to select and edit it, choose architectural views (plan, elevations, four 3D views), colour by element type or by calculated heat flux, hide elements without losing their data. See `docs/building-envelope.md`.

Working with it:

- **Projects**: save several projects in this browser, or download a project file (with its documented values and custom materials) and open it later or elsewhere. The last wall and the last house come back on the next visit.
- **Report**: a building report (HTML, Markdown, JSON, CSV, print/PDF) with every component, every result, the documented sources, what is not included and why, equations, assumptions and limitations.
- **Guidance**: a welcome page on the first visit (Help reopens it), "?" explanations of U, R, Q̇, q, R_si and R_se, and a missing-data checklist that takes you to the field to fill in.
- **Editing**: undo and redo, units (°C, K, °F; mm, cm, m) shared by both workspaces, folding sidebar sections, a View menu for the camera, and a results panel you can drag taller.

## The single-wall calculator

A browser workspace (`npm run dev`): a compact inputs sidebar, a dominant interactive 3D view of the wall (about 70 % of the workspace on a 1440 × 900 screen; orbit, pan, zoom, five camera views including a plan view, exploded view, whole-wall and layer inspection, ground grid, x/y/z axes, a **temperature overlay** and **heat-flow arrows** drawn from the calculation), and a bottom results panel (U, R, Q̇ with direction, energy, heat capacity, layer table, temperature profile chart, one-change comparisons, assumptions). It models **one multilayer wall**, steady state only. A **Report** tab makes a self-contained calculation report (inputs as typed and as used, material data status, results, layer table, temperature profile, equations, assumptions, limitations, references, reproducibility record), and **Save wall / Open wall** keep the inputs in a small file. A **Materials** tab shows the whole material database (values, status, source, conditions, limitations), exports it, and lets you **add custom materials**, for example a manufacturer's declared value, which are then labelled "user-defined" everywhere. See `docs/report-format.md`, `docs/workspace.md`, `docs/wall-editor.md` and `docs/3d-viewer.md`.

## What the engine calculates

For a wall of homogeneous layers (interior → exterior): layer resistances R = d/λ, total resistance, U-value, heat-transfer rate Q̇ = U·A·|ΔT| (magnitude and direction reported separately), energy over a duration under constant conditions, heat capacity, and the steady-state temperature at every interface. See `docs/equations-and-assumptions.md`.

## Important scientific caveats

- **Read `docs/limitations.md`** before using any result. It lists every limitation with an id you can cite.
- The tests prove the code implements the documented equations (1093 automated tests, 176 real-browser checks; see `docs/testing.md`). They do **not** prove the model matches real walls. See `validation/REFERENCE_CASES.md`.
- Surface resistances (R_si, R_se) presets are labelled **unverified**: they have not yet been checked against the text of ISO 6946. See `docs/sources.md`.
- The material database is **not a certified source**: all nine built-in records are `illustrative` (no source). Results built from them carry a warning. To use real data, add a custom material with its source and conditions; it is labelled `user-defined` and not checked by the program. See `docs/material-database.md`. Test numbers are separate, synthetic values.
- The temperature overlay, arrows and charts display the engine's steady-state numbers; they are not a separate or dynamic simulation. Results built on illustrative materials say so on screen.
- A report documents what was calculated and on what basis. It is as reliable as its inputs and is **not** a compliance document: a test checks that the report never claims compliance.
- The wall calculator and the Envelope results are steady-state and one-dimensional (no thermal bridges, cavities, solar gains or ventilation; their energy figure is not an annual demand). Annual demand comes only from the Dynamic simulation tab, which is a single-zone, sensible-only research model: no latent loads, no schedules, no multi-zone or thermal-bridge effects, isotropic sky. See `docs/engineering-methods.md` §9.

## Running it

Requires Node.js 22.12 or newer (the test tool Vitest 5 supports Node 22 and 24; 22 LTS is recommended).

```bash
npm install            # one-time: downloads the development tools
npm test               # runs all automated tests
npm run dev            # start the editor in your browser (http://localhost:5173)
npm run build          # type-check and build the app into dist/
npm run typecheck      # checks types (catches unit/field mix-ups before running)
npm run test:coverage  # tests + which lines of src/ were executed
python3 validation/reference_cases.py   # regenerate independent reference values (rarely needed)
```

## Folder map

```
src/engine/       Calculation engine (pure maths, no UI). Start with calculateWall.ts.
src/analysis/     The only bridge from the screen to the engine: results and comparisons.
src/charts/       Dependency-free SVG charts (profile, bars).
src/envelope/     Building envelope: the house model, per-element calculation (reusing the wall engine), editing, the example house (no screen code).
src/geometry/     Pure drawing arithmetic: box positions, colour map, grid, the house layout (no 3D library).
src/viewer3d/     Three.js scene and viewer (the only place that imports the 3D library).
src/editor/       Wall editor logic: draft, unit conversion, validation, save/open of wall files (no screen code).
src/weather/      EPW weather reader, solar geometry and irradiance, sky temperature, synthetic test climate (no screen code).
src/simulation/   Hourly dynamic simulation: finite-difference conduction, zone heat balance, ideal loads, scenarios (no screen code).
src/report/       Calculation report: builds a plain document from existing results, writes HTML/Markdown/JSON/CSV (no calculation, no screen code).
src/ui/           The browser screen (only displays the editor state).
src/materials/    Material database (data in a JSON file), search, custom materials, export.
src/units/        Unit conversions (mm↔m, kWh↔J, °C↔K↔°F, …). The engine only sees SI.
tests/            Automated tests; tests/fixtures/ holds the independent reference values.
validation/       Reference-value script and write-up; `mutation_check.py` (deliberate-bug check); real-browser checks: `browser-workspace.cjs` (3D view and results), `browser-reports.cjs` (reports, downloads, PDF, saved walls), `browser-e2e.cjs` (whole session, keyboard, accessibility scan, sub-folder hosting), `browser-building.cjs` (building-envelope workspace); `mutation_check_envelope.py`.
docs/             Documentation (see the list below).
```

`index.html` is the browser entry page.

## Documentation

| Document | What it holds |
|---|---|
| `docs/limitations.md` | **every limitation**, with ids (M, D, S, V, A) to cite |
| `docs/simulation-architecture.md` | why the hourly simulation is an own TypeScript model (vs. EnergyPlus or a server), and its structure |
| `docs/engineering-methods.md` | every equation of the hourly simulation, what is not modelled, numerical accuracy |
| `docs/validation-plan.md` | verification done (with results) and the validation steps still open |
| `docs/data-sources.md` | weather datasets (PVGIS Nicosia, TMYx), ground data, constants and defaults with their status |
| `docs/research-review.md` | literature and data research with URLs and access dates; open questions |
| `docs/building-envelope.md` | the building-envelope workspace: model, per-element methods, totals, 3D view, editing |
| `docs/testing.md` | how to repeat every check, what each proves, latest results, defects found in Stage 8 |
| `docs/requirements-traceability.md` | each requirement of the project brief → implementation → evidence → status |
| `docs/equations-and-assumptions.md` | symbols, the 13 equations, assumptions, the four easily confused quantities |
| `docs/sources.md` | standards and sources with their verification status, and the open questions |
| `docs/material-database.md` | record format, data status rules, custom materials, how to verify a record |
| `docs/wall-editor.md`, `docs/3d-viewer.md`, `docs/workspace.md` | the screen: inputs, 3D view, results panel |
| `docs/report-format.md` | calculation reports and the saved-wall file |
| `validation/REFERENCE_CASES.md` | independent reference calculations and the validation log |

## Preview without installing anything

Every push to `master` runs `.github/workflows/preview-pages.yml`, which tests, builds and publishes the app to the `gh-pages` branch. With GitHub Pages switched on (repository Settings → Pages → Deploy from a branch → `gh-pages`, `/ (root)`), it is at `https://abdulalafandi47-hash.github.io/2026EnergyEffeciencyThesis/`. GitHub only serves Pages from a **public** repository on a free plan, so anyone with the link can open it. The app sends no data anywhere.
