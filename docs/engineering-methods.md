# Engineering methods of the hourly simulation

Everything below is implemented in `src/weather/` and `src/simulation/`; equation references point to the code. Standards that could not be read in full (ISO 52016-1, ISO 13786, most of ISO 6946) are **not** claimed as implemented; where the method resembles them this is stated as resemblance only. Source status is in `docs/research-review.md` and `docs/data-sources.md`.

Symbols: T temperature (°C), q heat flux (W/m²), Φ heat flow (W), A area (m²), R thermal resistance (m²·K/W), h surface coefficient (W/(m²·K)), C heat capacity, Δt time step (s).

## 1. Weather (EPW)

- Format: EnergyPlus Weather file, 8 header lines then 8760 hourly records (EnergyPlus *Auxiliary Programs* documentation). Fields used: dry-bulb temperature (6), horizontal infrared sky radiation (12), global (13), direct normal (14) and diffuse horizontal (15) irradiation, wind (20, 21, read but not used), plus LOCATION and GROUND TEMPERATURES headers (`src/weather/epw.ts`).
- Time: local standard time, hour *ending*; radiation is the energy of the hour ending at the stamp (Wh/m² = mean W/m²).
- Missing required values (codes 99.9 / 9999) reject the file; nothing is interpolated. A leap-year file loses 29 February. A missing IR value makes the sky temperature equal to the air temperature for that hour.
- Within an hour, outdoor temperature is interpolated linearly between the previous and current stamps; radiation is constant over the hour and evaluated with the sun at mid-hour (EPW convention, stamp − 0.5 h), or at the time the file states (PVGIS files: "Irradiance Time Offset (h)", −0.8383 h for the bundled Nicosia file).

## 2. Solar geometry and irradiance (`src/weather/solar.ts`)

- Declination and equation of time: Spencer (1971) series, as in Duffie & Beckman (D&B), *Solar Engineering of Thermal Processes*.
- Solar time = standard time + [4·(L_loc − 15·TZ) + E]/60 h (longitudes east positive); hour angle ω = 15°·(solar time − 12).
- Sun vector in (east, north, up): up = sin φ sin δ + cos φ cos δ cos ω; east = −cos δ sin ω; north = cos φ sin δ − sin φ cos δ cos ω.
- Incidence: cos θ = n·s with the surface normal n = (sin β sin γ, sin β cos γ, cos β), γ clockwise from north. Equivalent to D&B eq. 1.6.2 (checked with D&B Example 1.6.1, θ ≈ 35°).
- Irradiance on a surface (isotropic sky, Liu–Jordan): I = DNI·max(0, cos θ) + DHI·(1 + cos β)/2 + ρ_g·GHI·(1 − cos β)/2. Beam is zero when the sun is below the horizon at that time.
- **Difference from EnergyPlus:** EnergyPlus uses the anisotropic Perez model; the isotropic model gives less diffuse radiation on sun-facing facades.

## 3. Sky temperature

T_sky = (IR_h/σ)^¼ − 273.15 with σ = 5.670374419·10⁻⁸ W/(m²·K⁴) (as in the EnergyPlus Engineering Reference).

## 4. Opaque elements: transient conduction (`src/simulation/conduction.ts`)

- One-dimensional heat equation in each layer, finite-volume discretisation: a layer of thickness d is split into n = ⌈d/Δx_max⌉ equal cells (default Δx_max = 0.02 m); node at each cell centre with capacity C = ρ·c·Δx; conductance between neighbouring nodes 1/(Δx₁/2λ₁ + Δx₂/2λ₂).
- Time integration: fully implicit (backward Euler), unconditionally stable, exact in steady state. Default Δt = 300 s (12 steps per hour).
- Layers without ρ or c have no storage (a warning names them).
- Faces connect to an *equivalent temperature* through a boundary resistance:
  - **inside face** (zone): R_si, equivalent temperature T_air + q_rad·R_si, where q_rad is the absorbed radiant gain per m² (§6);
  - **outside face, outdoors**: R_se, equivalent (sol-air) temperature
    T_eq = T_o + [h_r·F_sky·(T_sky − T_o) + α·I] / h_e,  h_e = 1/R_se, h_r = 5·ε, F_sky = (1 + cos β)/2;
  - **unconditioned space**: its fixed temperature through R_si (both sides indoor air);
  - **ground**: soil layer down to the depth d_g of the weather file's shallowest ground temperature, whose monthly value is imposed there; soil λ, ρ, c from the file, otherwise λ = 2.0 W/(m·K), ρc = 2.0 MJ/(m³·K) (EN ISO 13370 "sand or gravel", secondary source);
  - **same zone** (partition between conditioned rooms): T_air + q_rad·R_si on both faces (internal thermal mass).
- Coupling to the unknown air temperature by superposition: T_new = X + T_air·Y, where Y is the constant response to a unit air temperature. This keeps the building system exact without iteration.
- Surface resistances: the presets of the existing engine, chosen by heat-flow direction; the simulation uses the summer (cooling) direction by default (roof: downward R_si = 0.17; floor: upward R_si = 0.10; walls 0.13; R_se = 0.04). These presets are **unverified** against ISO 6946 (`docs/sources.md`).

## 5. Openings

Windows, glazed doors and doors with a documented U-value are massless:
- conduction Φ = U·A·(T_other − T_air), with U the documented overall value (it includes its surface resistances);
- transmitted solar (glazing only) Φ_sol = g·F_sh·A·I_window, with I_window on the vertical plane of the host wall. The normal-incidence g is used at all angles and no frame fraction is applied: enter an effective g for the whole opening.
- Openings in a wall to an unconditioned space receive no sun.

## 6. Zone air balance and ideal loads (`src/simulation/simulate.ts`)

One air node with C_a = ρc·V (ρc = 1200 J/(m³·K), V = L·D·H). Each step:

C_a·(T_a − T_a,old)/Δt = Σ_faces A·[q_rad − k_b·(T_eq,face − T_node)] + Σ_open U·A·(T_other − T_a) + H_ve·(T_o − T_a) + Φ_int,conv + Φ_HVAC

with H_ve = ρc·n·V/3600 (n = air changes per hour). The face term is linear in T_a (superposition), so T_a is solved directly:
1. free-floating T_a with Φ_HVAC = 0;
2. if T_a > T_cool: T_a = T_cool and Φ_HVAC (< 0) is the **sensible cooling load**; if T_a < T_heat: likewise for heating;
3. walls are completed with the final T_a.

Radiant gains: transmitted solar + the radiant share of internal gains are divided by the total inside opaque area and absorbed at every inside face (area-weighted). Inside faces exchange with the air through the combined coefficient 1/R_si; there is no separate radiant network between surfaces.

Reported hourly values are means over the sub-steps. The operative temperature shown is the mean of air temperature and area-weighted inside surface temperature (approximation).

## 7. Outputs

- Hourly: outdoor, air, approximate operative temperature, cooling and heating load (W), solar gains, internal gains.
- Monthly: cooling, heating, solar gains, internal gains (kWh), peak cooling, mean/min/max indoor air.
- Annual: cooling and heating demand (kWh, kWh/m² of floor L·D), peak loads and their time, mean/min/max air temperature.
- **Electricity is separate from thermal demand**: E_el = Q_cool / SEER and Q_heat / COP only when the user states SEER/COP. No HVAC system model.
- Heat balance of the zone air by path (each element, each opening, ventilation, solar, internal, cooling, heating, air storage); the rows sum to zero.
- Thermal-mass indicators per exterior element: decrement factor and time lag for a 24 h period from the exact periodic solution (`src/simulation/periodic.ts`, heat-transfer-matrix method of the kind used in ISO 13786; derived from the heat equation, not checked against the standard's text).

## 8. Self-checks inside every run

- Whole-building energy balance over the recorded year: heat entering through all outer faces, openings, ventilation, gains and HVAC minus the change of stored heat (walls, soil, air). Typical residual ≈ 10⁻⁹ kWh of ≈ 6·10⁴ kWh exchanged.
- Input fingerprint (project, used material records, settings, weather fingerprint, engine version).

## 9. What is not modelled (and how it biases results)

| Not modelled | Likely effect on cooling demand |
|---|---|
| Latent loads, humidity, dehumidification | Underestimates total cooling energy (Cyprus coastal humidity especially) |
| Perez anisotropic sky | Lower diffuse on sunlit facades → slightly lower solar gains than EnergyPlus |
| Wind-dependent exterior convection | Fixed h_e = 25 W/(m²·K); roof surface temperatures may differ |
| Radiant exchange network, solar beam on the floor | Gains are spread evenly; timing of peaks may differ |
| Angular g-value, frame fraction, external shading geometry | Overestimates glazing gains unless g and F_sh are entered as effective values |
| Schedules for occupancy, gains, ventilation, setpoints, night ventilation | Constant values; no occupancy-driven peaks |
| Multiple zones, attic/roof spaces, thermal bridges | Whole house at one temperature; extra losses through junctions ignored |
| HVAC capacity, part load, real system efficiency | Ideal loads; electricity only through a stated seasonal ratio |
| Ground: 3-D edge losses, EN ISO 13370 | 1-D through 0.5 m of soil to the file's ground temperature |

## 10. Numerical accuracy

For daily cycles, backward Euler slightly over-damps the conducted wave. Measured against the exact solution (`tests/conduction.test.ts`): at the default 300 s / 0.02 m the amplitude of the inside heat flux is 1.4–2.2 % low and the lag ≤ 0.05 h early; at 60 s / 0.005 m the error is < 0.5 % and < 0.05 h. Annual cooling demand changes by < 1 % between the default and 60 steps/hour with 1 cm cells (`tests/simulation.test.ts`).
