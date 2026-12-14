# Research review: data and literature for the hourly cooling-demand model (Cyprus)

Access date for every source below: **2026-12-14**.

Status labels:

- **directly examined**: the page or document itself was read.
- **secondary**: the fact comes from another source quoting or summarising the original.
- **not confirmed**: no reliable source was found or read. Do not cite these as fact.

Scope: this is research only. No EPW, ZIP or standard file was downloaded on purpose. While reading, the web-fetch tool cached a few PDFs automatically in the assistant's own session folder, outside this repository. These are: the EPBD-CA Cyprus 2020 report, Michopoulos et al. 2015, Judkoff & Neymark 2013, the ASHRAE 140-2023 User's Manual, and the free ISO 6946:2017 and ISO 13789:2007 preview samples. None of these files is in the repository.

---

## 1. Weather data for Cyprus

### 1.1 PVGIS TMY (European Commission, Joint Research Centre)

| Item | Finding | Status |
|---|---|---|
| Source | JRC, "PVGIS – API non-interactive service", https://joint-research-centre.ec.europa.eu/photovoltaic-geographical-information-system-pvgis/getting-started-pvgis/api-non-interactive-service_en | directly examined |
| URL pattern | `https://re.jrc.ec.europa.eu/api/v5_3/tmy?lat=<lat>&lon=<lon>&outputformat=epw` | directly examined |
| Parameters | `lat`, `lon`, `usehorizon` (default 1), `userhorizon`, `startyear`, `endyear` (default: the full database range; the period should be at least 10 years), `outputformat` = csv / basic / epw / json (default csv), `browser` | directly examined |
| Limits | 30 calls/s per IP (HTTP 429). HTTP 529 when the service is overloaded. GET requests only. The unversioned `/api/tmy` serves v5.2 "for a limited period". | directly examined |
| **No browser access** | The page says access to the PVGIS APIs via AJAX is not allowed, and asks users not to request CORS changes. | directly examined |
| Version and period | PVGIS 5.3 has been the production version since September 2024. Solar data come from SARAH-3 and ERA5, 2005–2023. Temperature, relative humidity, wind and pressure come from ERA5-Land/ERA5, 2005–2023. | directly examined (PVGIS 5.3 release page) |
| Method | TMY built per ISO 15927-4 (cites Huld et al. 2018, *Atmosphere*). The variables are T2m, RH, G(h), Gb(n), Gd(h), IR(h), WS10m, WD10m and SP. | directly examined (TMY tool page) |
| Timestamps | The EPW series starts at 01:00 and holds the same values as the CSV 00:00 row. The page summary said "local time", which I could not verify. | directly examined / timestamp convention **not confirmed** |
| Stale text | The TMY tool page still says the period is "2005-2020 in PVGIS 5.2". This conflicts with the 5.3 page above. | directly examined |
| Licence | Usage-conditions page, https://joint-research-centre.ec.europa.eu/photovoltaic-geographical-information-system-pvgis/general-information/usage-conditions-data-protection_en. It says the information "is free and there are no restrictions on its use". It asks for the acknowledgement "Data and calculations based on PVGIS – © European Union, Joint Research Centre" and says users must not imply endorsement by the Commission. | directly examined |
| Redistribution in a public GitHub repo | Appears allowed with attribution. This is my reading of "no restrictions"; the page has no explicit redistribution clause. Reuse framework: Commission Decision 2011/833/EU. | interpretation / secondary |
| Upcoming PVGIS 6 using 2014–2024 data | Mentioned in a JRC report | secondary, **not confirmed** |

### 1.2 climate.onebuilding.org (TMYx)

- Cyprus index: https://climate.onebuilding.org/WMO_Region_6_Europe/CYP_Cyprus/index.html (directly examined). It lists 83 files and shows no licence text.
- **Nicosia, government-controlled area:**
  - `CYP_NI_Nicosia.AP.176060_TMYx.zip` is the only Nicosia airport file.
  - `CYP_NI_Nicosia.Aglantzia.176070_TMYx.zip` is also available with the period variants `.2004-2018`, `.2007-2021`, `.2009-2023` and `.2011-2025`.
  - Further stations in the Nicosia district: Ercan.Intl.AP 176074, Lefkosa 175150, Guzelyurt 175000, Lefka 175010 and Yesilirmak 175070.
- **Larnaca:** `CYP_LA_Larnaca.Intl.AP.176090_TMYx[.2004-2018|.2007-2021|.2009-2023|.2011-2025].zip`.
  - **Note: WMO 176090 is Larnaca, not Nicosia.**
- **Limassol:** `CYP_LI_Akrotiri.AFB.176010_TMYx…`
- **Paphos:** `CYP_PA_Paphos.Intl.AP.176000_TMYx…`
- **Method** (main page, directly examined):
  - TMYx files are derived from NOAA ISD hourly data through 2023, using ISO 15927-4:2005, with solar data from ERA5.
  - A file name without a year range covers the whole record. A ranged name covers the most recent 15 years.
  - The 2004-2018 files derive solar radiation from cloud cover.
- **Licence:**
  - The site states "Copyright © 2014-2026 Climate.OneBuilding. All Rights Reserved.", followed by a liability disclaimer. No open licence was found.
  - Requested citation: Lawrie & Crawley (a 2026 paper in progress). The sources page also cites Lawrie & Crawley 2022, and ERA5 "courtesy of Oikolab".
  - **Redistribution is not granted. Link to these files; do not commit them.** (directly examined)

### 1.3 EnergyPlus weather site

- https://energyplus.net/weather and its region page returned HTTP 404, so where the files are hosted now is **not confirmed**.
- Secondary information (DesignBuilder support pages):
  - The EnergyPlus files overlap with onebuilding.
  - The IWEC files were licensed from ASHRAE.
  - An old thread lists only Larnaca for Cyprus.

### 1.4 Cyprus Department of Meteorology (DoM)

https://www.dom.org.cy (directly examined).

- **What is there:**
  - A Climatology section with monthly bulletins (normals period 1981–2010).
  - Stations include Athalassa (Nicosia), Larnaca AP, Paphos AP and Prodromos.
  - Daily Tmax/Tmin PDFs.
  - An open-data XML feed from the automatic weather stations at `/AWS/OpenData/CyDoM.xml`.
- **Not found:**
  - No terms of use.
  - No procedure for requesting hourly historical data.
  - Whether the data may be redistributed is **not confirmed**.
- **Secondary:**
  - Athalassa has operated since 1983.
  - A 43.2 °C reading at Athalassa on 23 July 2026 was reported in the press.

**Recommendation.** Use the PVGIS 5.3 TMY EPW for Nicosia, generated from coordinates. It is the only source with a confirmed free-use statement. Download it offline or through a proxy; a browser cannot fetch it directly. Use TMYx `CYP_NI_Nicosia.Aglantzia.176070_TMYx.2009-2023` (or `.2011-2025`) as an independent cross-check, linked but not committed.

---

## 2. Nicosia climate

| Item | Finding | Status |
|---|---|---|
| Köppen class | Climate-data.org gives Nicosia as BSh. Ozarisoy-group papers, citing Kottek et al. 2006, give the island as mostly Csa with BSh in the inland and north-east. | secondary. The Beck et al. 2018 map was not checked: **not confirmed** |
| General climate | Intense Mediterranean, with hot dry summers from mid-May to mid-October (World Bank Climate Change Knowledge Portal; Michopoulos et al. 2015). | secondary / directly examined (Michopoulos) |
| July mean daily maximum | About 37 °C (weather-atlas and Wikipedia). Official DoM normals were not extracted. | secondary |
| ASHRAE design conditions | The ashrae-meteo.info list (2009 data) has Akrotiri 176010, Larnaca 176090 and Paphos 176000, but no Nicosia station. The site needs JavaScript, so no values were read. | **not confirmed** |
| Cooling degree days | Cyprus 2021 = 732 (Malta 739). Cyprus 1979–2021 mean = 577. These come from news reports of Eurostat data. The Eurostat methodology page (base temperature) was not read. | secondary |
| Household cooling share | Cyprus has the highest share of household energy used for space cooling in the EU in 2024, about 16%. | secondary |

---

## 3. Cyprus regulation

### 3.1 Primary and near-primary sources

- **EPBD Concerted Action, "Implementation of the EPBD – Cyprus – Status in 2020"** (N. Hadjinicolaou), https://cdn1.gopublic.dk/epbd/Media/638373601753670260/Implementation-of-the-EPBD-in-Cyprus.pdf (directly examined).
  - **Decree history:** minimum requirements from 21 Dec 2007 (Κ.Δ.Π. 568/2007), then 446/2009, then 432/2013 (U-values about 15% lower, shading factor introduced), then 119/2016 and 379/2016 (in force 1 Jan 2017). The NZEB definition decree is Κ.Δ.Π. 366/2014.
  - **2020 requirements:** class A, at least 25% of primary energy from renewables (9% for hotels), a maximum primary energy, and a maximum heating demand for residential buildings. The report says NZEB "does not have any significant impact on the U-values".
  - **Table 03.06 (renovated elements):** walls 0.4, roofs and floors to exterior 0.4, windows 2.9 W/m²K.
  - **Methodology:** MECI "Methodology for Calculating the Energy Performance of Buildings" plus the "Guide of Thermal Insulation of Buildings", revised 2015. A new methodology based on the EN ISO 52000 series, with new software, was planned for 2021; its status is **not confirmed**.
  - **EPC register:** https://epc.mcit.gov.cy/. **Framework law:** 142(I)/2006 as amended.
- **European Commission, Clean Energy for EU Islands, Cyprus page** (directly examined):
  - Κ.Δ.Π. (R.A.A.) 121/2020 sets the minimum requirements: 25% renewables (9% hotels) and a maximum heating demand for residential buildings.
  - R.A.A. 122/2020 defines NZEB.
  - Law 142(I)/2006, amended by 172(I)/2021 Art. 5a, makes all new buildings NZEB from 31 Dec 2020.
- **Economidou, Zangheri, Müller, Kranzl (2018)**, "Energy Efficiency Upgrade Potential of the Residential Building Stock of Cyprus", *Energies* 11(11):3071, DOI [10.3390/en11113071](https://doi.org/10.3390/en11113071) (directly examined). Table 2, maximum U-values in W/m²K:

| Element | 2007 (568/2007) | 2009 (446/2009) | 2013 (432/2013) | 2017 (119/2016) | 2020 NZEB |
|---|---|---|---|---|---|
| Walls | 0.85 | 0.85 | 0.72 | 0.40 | 0.40 |
| Roofs | 0.75 | 0.75 | 0.63 | 0.40 | 0.40 |
| Floors | 2.00 | 2.00 | 2.00 | 0.40 | 0.40 |
| Windows | 3.8 | 3.8 | 3.23 | 2.9 | 2.25 |

  - Further limits: shading coefficient 0.63 (2013 and 2017).
  - 2020 limits: maximum heating need 15 kWh/m²·yr for residential buildings; maximum primary energy 100 kWh/m²·yr (residential) and 125 kWh/m²·yr (non-residential); at least 25% renewables.

- **Kyprianou Dracou, REHVA Journal 04/2015** (directly examined).
  - 2013 limits: walls, columns and beams 0.72; roofs 0.63; floors over unconditioned space 2.00; openings 3.23; mean envelope U 1.30.
  - Only 54.5% of 22 audited buildings complied.

### 3.2 Confirmation level

| Claim | Level |
|---|---|
| Current U-limits of 0.40 (walls, roofs, floors) and 2.25 (windows) | **Secondary.** Consistent across a peer-reviewed paper (Economidou 2018) and a commercial summary of Κ.Δ.Π. 121/2020, which also gives a whole-envelope fallback of mean U ≤ 0.65. The decree text was not read: cylaw.org returned HTTP 403. |
| nZEB primary energy ≤ 100 kWh/m²·yr (residential) | Secondary (Economidou 2018) |
| Κ.Δ.Π. 121/2020 and 122/2020 as the current pair | Directly examined (EC islands page) |
| Κ.Δ.Π. 105/2025 (17 Apr 2025), amending the 2020 decree | Title only, from search listing. Content **not confirmed** |

### 3.3 Official software

- **iSBEM-Cy v3.4a** was used in Vardopoulos et al. 2024, *Buildings* 14(4):1009, DOI [10.3390/buildings14041009](https://doi.org/10.3390/buildings14041009) (directly examined). The paper reports a large gap between the iSBEM-Cy ratings and actual energy use.
- **SBEMcy** is named as the approved tool in an older BUILD UP document (secondary).
- Whether iSBEM-Cy uses the ISO 13790 monthly method, or already the ISO 52016 method, is **not confirmed**.

---

## 4. Published studies on Cypriot residential cooling and construction

| Citation | DOI / URL | What it supports | Status |
|---|---|---|---|
| Michopoulos, Tsikaloudaki, Voulgari, Zachariadis (2015). "Analysis of Ground Source Heat Pump Systems in Residential Buildings". Proc. World Geothermal Congress 2015, Melbourne. | https://pangea.stanford.edu/ERE/db/WGC/papers/WGC/2015/29014.pdf (no DOI found) | Typical construction: "majority of buildings in Cyprus are made of reinforced concrete for the structural elements and hollow bricks for the external and internal masonries". EnergyPlus model with Meteonorm TMY2, cooling setpoint 25/27 °C, 0.8 ach, cooling season 16 May to 15 Nov. Single-family cooling need: Nicosia 94.9 kWh/m²·a (highest), Saittas 60.4. Multi-family: Nicosia 83. U-values used: masonry 0.691, RC 0.586, roof 0.61. | directly examined |
| Economidou et al. (2018), *Energies* 11:3071 | 10.3390/en11113071 | Residential cooling need by age band (before 1981 / 1981–2006 / after 2006), kWh/m²: single-family 72/54/50; row 58/44/40; apartments 105/84/76. Cooling was 47% of residential thermal needs in 2012. | directly examined |
| Panayiotou, Kalogirou, Florides, Maxoulis, Papadopoulos, Neophytou, Fokaides, Georgiou, Symeou, Georgakis (2010). *Energy and Buildings* 42(11):2083–2089 | 10.1016/j.enbuild.2010.06.018 | Survey of 500 Cypriot buildings; energy use and the cooling share | DOI verified via Crossref; abstract secondary |
| Florides, Kalogirou, Tassou, Wrobel (2000). "Modeling of the modern houses of Cyprus and energy consumption analysis". *Energy* 25:915–937 | 10.1016/S0360-5442(00)00030-X | TRNSYS model with a Nicosia TMY. Unconditioned summer indoor temperatures of 30–50 °C. Roof insulation cuts the cooling load by up to 45.5%. | DOI via Crossref; abstract directly examined (RePEc) |
| Florides, Tassou, Kalogirou, Wrobel (2002). "Measures used to lower building energy consumption and their cost effectiveness". *Applied Energy* 73:299–328 | 10.1016/S0306-2619(02)00119-8 | Insulation, shading and glazing measures for Cyprus | DOI via Crossref; content secondary |
| Fokaides, Polycarpou, Kalogirou (2017). *Energy Policy* 111:1–8 | 10.1016/j.enpol.2017.09.009 | Cyprus EPC and nZEB policy context | DOI via Crossref; content **not examined** |
| EPISCOPE/TABULA, "Building Typology Cyprus" (Cyprus Energy Agency, May 2012; Cyprus University of Technology as national contact point) | https://episcope.eu/building-typology/country/cy/ | U-values, uninsulated / insulated: 20 cm brick wall 1.4 / 0.614; RC beams and columns 2.8 / 0.808; flat roof 3.3 / 0.553; floor 2.0 / 0.534; windows 6.0 / 3.7–3.8. Space cooling about 1,107 kWh per household (2009). | directly examined |
| Vurro et al. (2025), *Urban Climate* 62:102507 (Nicosia heatwave, WRF-BEP/BEM) | DOI **not confirmed** | Urban heat context | secondary |

---

## 5. Validation sources

### 5.1 ASHRAE Standard 140

- **Current edition:** ANSI/ASHRAE Standard 140-2023. Earlier editions: 2001, 2004, 2007, 2011, 2014, 2017 and 2020.
  - Section 7 (thermal fabric) was rewritten by Addendum a to 140-2017, approved 1 Sep 2020.
  - The background report is Neymark et al. 2020, NREL/TP-5500-77628, DOI [10.2172/1643690](https://doi.org/10.2172/1643690) (secondary: NREL research-hub and ASHRAE addendum listings).
- **User's Manual:** "ASHRAE Standard 140-2023 User's Manual", ANL-25/11 (Wang, Glazer, Witte, Muehleisen, Kim, Zeng; 21 Feb 2025), https://data.ashrae.org/standard140/140UsersManual-PartI-Final%20(050825).pdf (directly examined).
  - 176 test cases.
  - §6 Weather Drivers tests sky models and tilted-surface trigonometry.
  - §7 is the Building Thermal Envelope and Fabric Load tests, with Case 600 as the base case. Case 900 is the heavyweight case: concrete block 0.100 m, k 0.51, ρ 1400 kg/m³, cp 1000.
  - §8 is the ground-coupled analytical tests.
  - Acceptance criteria are in Annex A3.
  - Degree-day and bin-type programs are not suitable for these tests.
  - Free accompanying files: https://data.ashrae.org/standard140/accompany.html.
- **Judkoff & Neymark (2013)**, "Twenty Years On!: Updating the IEA BESTEST Building Thermal Fabric Test Cases for ASHRAE Standard 140", NREL/CP-5500-58487, https://docs.nlr.gov/docs/fy13osti/58487.pdf (free; directly examined).
  - Base building 8 × 6 × 2.7 m with 12 m² of south glazing.
  - Case 600: lightweight, setpoints 20/27 °C, 200 W internal gains (60% radiant), 0.5 ach.
- **Original BESTEST:** NREL/TP-472-6231 (1995), DOI 10.2172/90674. It is free, but it is the old specification, not the current §7. (secondary listing; OSTI refused the connection)
- **Addenda:** Addenda b, c and d to 140-2023 (d adds an empirical Section 13, 2026) and errata dated 9 Nov 2026 appear in ASHRAE listings. **Content not confirmed.**
- **Accessibility verdict:** the standard itself must be bought (ASHRAE / Accuris). The ashrae.org and ANSI store pages returned HTTP 403, so the price was not seen. The User's Manual, the accompanying files and the NREL reports are free. Building the Case 600/900 geometry from the free reports is possible. Claiming Standard 140 compliance needs the purchased current §7 specification and the Annex A3 acceptance ranges.

### 5.2 EnergyPlus Engineering Reference (v24.1, Big Ladder mirror)

Base URL: https://bigladdersoftware.com/epx/docs/24-1/engineering-reference/ (all directly examined).

| Topic | Page | Key content |
|---|---|---|
| CTF | `conduction-through-the-walls.html#calculation-of-conduction-transfer-functions` | CTF is the default conduction method |
| Finite difference | `conduction-finite-difference-solution.html` | Crank-Nicolson and fully implicit schemes (the implicit one is "first order in time"). Node spacing Δx = √(C·α·Δt), with default C = 3, the inverse of the grid Fourier number. Recommended 20–60 timesteps per hour. Intended for PCM and variable conductivity; it complements CTF. The page does not state which scheme is the default. |
| Sky diffuse on tilted surfaces | `sky-radiance-model.html` | **Anisotropic** Perez et al. (1990) model: isotropic dome + circumsolar + horizon brightening |
| Exterior longwave | `outside-surface-heat-balance.html#external-longwave-radiation` | F_sky = 0.5(1+cos φ), F_gnd = 0.5(1−cos φ), with a sky/air split β = √(0.5(1+cos φ)). Ground temperature is taken as equal to air temperature. |
| Sky temperature | `climate-calculations.html#sky-radiation-modeling` | Sky temperature from the EPW horizontal infrared radiation |
| Ideal loads | `ideal-loads-air-system.html` | Ideal VAV unit: "supply air flow rate is varied between zero and the maximum in order to satisfy the zone heating or cooling load". Latent control is optional. Capacity limits are optional. |

### 5.3 Analytical transient-conduction references

- The ISO 13786:2017 periodic (harmonic, admittance-matrix) solution is a usable closed-form check for a finite-difference wall model under sinusoidal forcing. The standard is paywalled and was not read. Clause numbers are **not confirmed**.
- ASHRAE 140-2023 §8 is analytical, but it covers ground coupling, not wall conduction (User's Manual, directly examined).
- CIBSE TM33 (2006) is **archived** according to CIBSE ("should not be used on current projects"), https://www.cibse.org/knowledge-research/knowledge-portal/technical-memorandum-33-tests-for-software-accreditation-and-verification-2006-pdf/ (secondary, search listing). Whether it contains a dynamic-conduction or decrement-factor test is **not confirmed**. CIBSE now runs "Software Verification Assessments" instead.

---

## 6. Methods

### 6.1 ISO 52016-1:2017 hourly method (paywalled; all secondary)

- **Opaque elements:** "Up to five heat capacities and four thermal resistances" per opaque element. **Windows and doors:** two nodes. Source: Ballarini, Costantino, Fabrizio, Corrado (2020), *Energies* 13(23):6217, DOI [10.3390/en13236217](https://doi.org/10.3390/en13236217) (directly examined).
  - Other Politecnico papers say five nodes are always used for opaque elements, regardless of the layers.
  - The exact rule (fixed five, or up to five) is **not confirmed**.
- **Mass-distribution classes** (secondary, search snippets): I (mass at the internal side), E (external), IE (split between internal and external), D (equally distributed). The fifth class, usually given as M (concentrated in the middle), is **not confirmed**. The DIN table of contents points to §6.5.7 for this.
- **Gains:**
  - The radiative parts of solar and internal gains are spread uniformly over the internal surfaces, weighted by area.
  - A convective fraction (f_int,c and f_sol,c) goes directly to the air node.
  - Source: De Luca, Bianco Mauthe Degerfeld, Ballarini, Corrado (2021), *Energies* 14(20):6841, DOI [10.3390/en14206841](https://doi.org/10.3390/en14206841) (directly examined). The standard's default fraction values are **not confirmed**.
  - Ballarini et al. 2020 used 40% convective and 60% radiative internal gains as a modelling choice, not as the standard's default.
  - Internal gains are in §6.5.12 (DIN table of contents, secondary).
- **Air node:** the effective heat capacity of the zone includes furniture (Ballarini et al. 2020).
- **Surface coefficients quoted by De Luca et al. 2021, citing ISO 6946 / ISO 13789:**
  - Internal convective coefficient h_c,int = 5.0 / 2.5 / 0.7 W/m²K for horizontal, upward and downward heat flow.
  - External convective coefficient h_c,ext = 4 + 4v.

### 6.2 ISO 6946:2017 (directly examined: free official preview pages)

- Third edition 2017-06, corrected version 2021-12.
- Preview URL: https://cdn.standards.iteh.ai/samples/65708/fcbae03d539c493d89aa2b10bee7691c/ISO-6946-2017.pdf
- **Table 5 values:**

| Quantity | Value | Defined in |
|---|---|---|
| R_se | 0.04 m²K/W | §6.8 |
| R_si | range 0.10 to 0.20 m²K/W | §6.8 |
| h_c,e | 20 W/m²K | Annex C |
| h_r0 | 5.1 W/m²K | Annex C |
| h_c,i | 0.7 to 5.0 W/m²K | Annex C |
| h_r,i | 4.59 W/m²K | Annex D |
| h_r,e | 5.13 W/m²K | Annex D |
| ε | 0.9 | Annex D |

- **Direction-specific R_si:** 0.13 (horizontal), 0.10 (upward) and 0.17 (downward) are in §6.8, which is not in the preview. These values are **secondary** (a manufacturer's knowledge-base page) but agree with the 0.10–0.20 range above.
- **Scope:** ISO 6946 is steady-state only. Its §6.2 says the values are "independent of actual conditions, such as indoor temperature or effect of wind or solar radiation". Using these constant coefficients in an hourly model is a simplification, and the thesis should state it.

### 6.3 ISO 13786:2017

- Paywalled and not read. Its contents (periodic thermal transmittance, decrement factor, time shift, areal heat capacity) are **secondary / general knowledge**.

### 6.4 Volumetric heat capacity of air

- ISO 13789:2007 (preview, directly examined) states that its ventilation clause (Clause 5) was "taken unchanged from 7.3 of ISO 13790". Its symbol table lists c_p in Wh/(kg·K) and ρ in kg/m³.
- The value ρ_a·c_a = 1200 J/(m³·K) used in ISO 13790 and ISO 52016-1 is **not confirmed**: Clause 5 is not in the preview.

---

## Facts that affect the modelling plan

1. **PVGIS cannot be called from the browser.** The API forbids AJAX and CORS requests. Ship a pre-downloaded EPW with attribution, or fetch it through a server or proxy.
2. **Do not commit TMYx files.** There is no open licence ("All Rights Reserved").
3. **WMO 176090 is Larnaca.** Nicosia is 176060 (airport) or 176070 (Aglantzia).
4. **The sky model differs from EnergyPlus.** EnergyPlus and the ASHRAE 140 Weather Driver tests use the anisotropic Perez model. An isotropic sky model will differ from EnergyPlus on tilted surfaces, mainly on sunny facades. Expect and document this deviation, or add Perez later.
5. **ASHRAE 140 compliance cannot be claimed from free material alone.** The current Section 7 specification must be bought.
6. **ISO 6946 coefficients are steady-state conventions.** The hourly exterior coefficient should not be fixed at 1/0.04 = 25 W/m²K if wind-dependent convection is wanted.

---

## Open questions for the student

1. Can you get the official text of Κ.Δ.Π. 121/2020, 122/2020 and 105/2025, from cylaw.org in a normal browser or from MECI? The confirmed U-limits here are secondary only.
2. Which weather file will the thesis cite: PVGIS 5.3 TMY (redistributable, 2005–2023, reanalysis and satellite data) or TMYx Aglantzia 2009–2023 (station data, not redistributable)? Will you use both as a sensitivity case?
3. Which Köppen class will you state for Nicosia (BSh or Csa), and from which map (Kottek 2006 or Beck 2018)?
4. Which methodology version and software (iSBEM-Cy version, ISO 13790 monthly or ISO 52016) is currently mandatory for Cypriot EPCs? Has the planned EN ISO 52000-based methodology been adopted?
5. Can the department buy ANSI/ASHRAE 140-2023 (with addenda) so that the Case 600/900 comparison can be claimed formally?
6. Will the model use isotropic or Perez sky diffuse, and fixed or wind-dependent exterior convection? Both change the agreement with EnergyPlus and BESTEST.
7. Which cooling setpoint and season will you use? Michopoulos et al. used 25/27 °C and 16 May to 15 November; BESTEST uses 27 °C.
8. Do you need ASHRAE design conditions for Nicosia? None exist for a Nicosia station. Larnaca 176090 is the nearest listed station.
