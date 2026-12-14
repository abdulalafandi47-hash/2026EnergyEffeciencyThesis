/**
 * The "Dynamic simulation" tab of the building workspace: weather, settings, energy-efficiency
 * scenarios, a run button, and the results of the hourly simulation (tables, charts, exports).
 *
 * It only DISPLAYS what the simulation module returns; every number comes from runComparison.
 */
import { buildBarChart, buildSeriesChart } from '../charts';
import type { BuildingProject } from '../envelope';
import type { MaterialRecord } from '../materials';
import { buildSimulationReport, renderHourlyCsv, renderHtml, renderMarkdown, renderSimulationJson } from '../report';
import type { SimulationReportInput } from '../report';
import { DEFAULT_SIMULATION_SETTINGS, describeChange, runComparison, SETTING_LABELS } from '../simulation';
import type { ComparisonOutcome, LayerTarget, Scenario, ScenarioChange, SimulationResult, SimulationSettings } from '../simulation';
import { lengthToMetres } from '../units';
import { parseEpw, syntheticWeather } from '../weather';
import type { WeatherData } from '../weather';
import { h, show, tableRegion } from './dom';
import type { FileIo } from './io';

export interface BundledWeather {
  id: string;
  label: string;
  /** Returns the EPW text (fetched from the app's own files). */
  load: () => Promise<string>;
}

export interface SimulationPanelOptions {
  getProject: () => BuildingProject;
  getMaterials: () => readonly MaterialRecord[];
  io: FileIo;
  /** Weather files shipped with the program (documented in docs/data-sources.md). */
  bundledWeather?: readonly BundledWeather[];
  /** Runs heavy work after the "Running…" message is painted; tests pass an immediate version. */
  defer?: (fn: () => void) => void;
}

export interface SimulationPanel {
  element: HTMLElement;
  /** Loads EPW text as the current weather; returns the problems if it cannot be used. */
  loadWeatherText(text: string, fileName: string): string[];
  run(): void;
  /** Tells the panel that the building changed, so shown results are marked out of date. */
  projectChanged(): void;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const NUMERIC_SETTINGS: Array<keyof SimulationSettings> = [
  'coolingSetpointC', 'heatingSetpointC', 'airChangesPerHour', 'internalGainsWPerM2', 'internalGainsRadiantFraction', 'wallSolarAbsorptance', 'roofSolarAbsorptance',
  'exteriorEmissivity', 'groundReflectance', 'orientationDeg', 'coolingSeer', 'heatingCop', 'stepsPerHour', 'maxCellThicknessM', 'warmUpDays',
];
/** Shown at once; the rest (surfaces, sun, numerics) is folded under "More settings". */
const MAIN_SETTINGS: Array<keyof SimulationSettings> = ['coolingSetpointC', 'heatingSetpointC', 'airChangesPerHour', 'internalGainsWPerM2', 'coolingSeer', 'heatingCop'];
const NULLABLE = new Set<keyof SimulationSettings>(['coolingSetpointC', 'heatingSetpointC', 'coolingSeer', 'heatingCop']);

type ChangeKind = ScenarioChange['kind'];
const CHANGE_KINDS: Array<[ChangeKind, string, string]> = [
  ['add-layer', 'Add a layer (insulation, thermal mass …)', ''],
  ['glazing-u', 'Glazing U-value', 'W/(m²·K)'],
  ['glazing-g', 'Glazing g-value', '0–1'],
  ['shading-factor', 'Window shading factor', '0–1'],
  ['orientation', 'Building rotation', '° clockwise'],
  ['air-changes', 'Air changes per hour', 'h⁻¹'],
  ['cooling-setpoint', 'Cooling setpoint', '°C'],
  ['internal-gains', 'Internal gains', 'W/m²'],
  ['wall-absorptance', 'Wall solar absorptance', '0–1'],
  ['roof-absorptance', 'Roof solar absorptance', '0–1'],
];

export function createSimulationPanel(options: SimulationPanelOptions): SimulationPanel {
  const defer = options.defer ?? ((fn: () => void) => void setTimeout(fn, 30));
  let weather: WeatherData = syntheticWeather();
  let weatherValue = 'synthetic'; // what the selector shows: synthetic, bundled:<id> or file
  let loadToken = 0;
  let settings: SimulationSettings = { ...DEFAULT_SIMULATION_SETTINGS };
  const scenarios: Scenario[] = [];
  let outcome: ComparisonOutcome | null = null;
  let weekStartDay = 1;

  const field = (id: string, label: string, control: HTMLElement, hint?: string): HTMLElement =>
    h('div', { class: 'field' }, h('label', { for: id }, label), control, hint ? h('small', { class: 'hint' }, hint) : null);
  const button = (text: string, role: string, onClick: () => void, cls = ''): HTMLButtonElement => {
    const b = h('button', { type: 'button', class: `btn ${cls}`.trim(), 'data-role': role }, text);
    b.addEventListener('click', onClick);
    return b;
  };

  // ---- weather ----------------------------------------------------------------------------------------------
  const weatherInfo = h('div', { 'data-role': 'sim-weather-info' });
  const weatherSelect = h('select', { id: 'sim-weather', 'data-role': 'sim-weather' });
  const fileInput = h('input', { type: 'file', accept: '.epw,text/plain', hidden: true, 'data-role': 'sim-epw-input' });
  const weatherStatus = h('p', { role: 'status', 'data-role': 'sim-weather-status' });
  function renderWeatherOptions(): void {
    weatherSelect.replaceChildren(
      h('option', { value: 'synthetic' }, 'SYNTHETIC test climate (not real weather)'),
      ...(options.bundledWeather ?? []).map((b) => h('option', { value: `bundled:${b.id}` }, b.label)),
      ...(weatherValue === 'file' ? [h('option', { value: 'file' }, `Loaded file: ${weather.sourceLabel}`)] : []),
    );
  }
  function renderWeatherInfo(): void {
    const l = weather.location;
    weatherInfo.replaceChildren(
      h('p', { class: weather.isSynthetic ? 'warning' : '' }, weather.sourceLabel),
      h('p', { class: 'hint' }, `Latitude ${l.latitudeDeg}°, longitude ${l.longitudeDeg}° (east +), GMT${l.timeZoneH >= 0 ? '+' : ''}${l.timeZoneH}, elevation ${l.elevationM} m · fingerprint ${weather.fingerprint}`),
      ...(weather.warnings.length ? [h('ul', { class: 'hint' }, ...weather.warnings.map((w) => h('li', {}, w)))] : []),
    );
  }
  function useWeather(w: WeatherData, value: string): void {
    loadToken++; // a bundled file still loading must not replace this choice
    runButton.disabled = false;
    weather = w;
    weatherValue = value;
    renderWeatherOptions();
    weatherSelect.value = value;
    renderWeatherInfo();
    markStale();
  }
  function loadWeatherText(text: string, fileName: string): string[] {
    const parsed = parseEpw(text, fileName);
    if (!parsed.ok) {
      weatherStatus.textContent = `"${fileName}" cannot be used: ${parsed.errors.join(' ')}`;
      return parsed.errors;
    }
    useWeather(parsed.weather, 'file');
    weatherStatus.textContent = `Loaded ${parsed.weather.sourceLabel}.`;
    return [];
  }
  fileInput.addEventListener('change', () => {
    const file = fileInput.files?.[0];
    if (file) void file.text().then((t) => loadWeatherText(t, file.name));
    fileInput.value = '';
  });
  weatherSelect.addEventListener('change', () => {
    const v = weatherSelect.value;
    if (v === 'synthetic') useWeather(syntheticWeather(), v);
    const bundled = (options.bundledWeather ?? []).find((b) => `bundled:${b.id}` === v);
    if (bundled) loadBundled(bundled);
  });
  function loadBundled(bundled: BundledWeather): void {
    const v = `bundled:${bundled.id}`;
    weatherStatus.textContent = `Loading ${bundled.label}…`;
    weatherSelect.value = weatherValue; // stays on the weather in use until the file has loaded
    runButton.disabled = true;
    const token = ++loadToken;
    const done = (message: string): void => {
      if (token !== loadToken) return;
      weatherStatus.textContent = message;
      runButton.disabled = false;
    };
    void bundled.load().then(
      (text) => {
        if (token !== loadToken) return;
        const parsed = parseEpw(text, bundled.id);
        if (!parsed.ok) return done(`${bundled.label} cannot be used: ${parsed.errors.join(' ')}`);
        useWeather({ ...parsed.weather, sourceLabel: `${bundled.label} — bundled EPW file "${bundled.id}"` }, v); // ends this load (new token)
        weatherStatus.textContent = `Loaded ${bundled.label}.`;
      },
      () => done(`${bundled.label} could not be loaded; using the weather shown.`),
    );
  }
  renderWeatherOptions();
  renderWeatherInfo();

  // ---- settings ---------------------------------------------------------------------------------------------
  const settingsMessage = h('p', { class: 'field-error', 'data-role': 'sim-settings-error', role: 'alert' });
  const settingInputs = new Map<keyof SimulationSettings, HTMLElement>();
  for (const key of NUMERIC_SETTINGS) {
    const input = h('input', { id: `sim-${key}`, type: 'text', inputmode: 'decimal', value: settings[key] === null ? '' : String(settings[key]), 'data-setting': key });
    input.addEventListener('change', () => {
      const text = input.value.trim().replace(',', '.');
      const value = text === '' && NULLABLE.has(key) ? null : Number(text);
      if (value !== null && !Number.isFinite(value)) {
        settingsMessage.textContent = `${SETTING_LABELS[key]}: "${input.value}" is not a number.`;
        return;
      }
      settingsMessage.textContent = '';
      settings = { ...settings, [key]: value };
      markStale();
    });
    settingInputs.set(key, field(`sim-${key}`, SETTING_LABELS[key], input, NULLABLE.has(key) ? 'Leave empty for none.' : undefined));
  }
  const fieldsFor = (keys: Array<keyof SimulationSettings>): HTMLElement[] => keys.map((k) => settingInputs.get(k)!);
  const caseSelect = h('select', { id: 'sim-surfaceResistanceCase', 'data-setting': 'surfaceResistanceCase' }, h('option', { value: 'cooling' }, 'summer (cooling)'), h('option', { value: 'heating' }, 'winter (heating)'));
  caseSelect.addEventListener('change', () => {
    settings = { ...settings, surfaceResistanceCase: caseSelect.value === 'heating' ? 'heating' : 'cooling' };
    markStale();
  });

  // ---- scenarios --------------------------------------------------------------------------------------------
  const scenarioList = h('ul', { class: 'scenario-list', 'data-role': 'sim-scenarios' });
  const scenarioMessage = h('p', { class: 'field-error', role: 'alert', 'data-role': 'sim-scenario-error' });
  const kindSelect = h('select', { id: 'sim-change-kind', 'data-role': 'sim-change-kind' }, ...CHANGE_KINDS.map(([k, label]) => h('option', { value: k }, label)));
  const valueInput = h('input', { id: 'sim-change-value', type: 'text', inputmode: 'decimal', 'data-role': 'sim-change-value' });
  const targetSelect = h('select', { id: 'sim-change-target', 'data-role': 'sim-change-target' }, h('option', { value: 'exterior-walls' }, 'exterior walls'), h('option', { value: 'roof' }, 'roof'), h('option', { value: 'floor' }, 'floor'));
  const materialSelect = h('select', { id: 'sim-change-material', 'data-role': 'sim-change-material' });
  const thicknessInput = h('input', { id: 'sim-change-thickness', type: 'text', inputmode: 'decimal', value: '50', 'data-role': 'sim-change-thickness' });
  const positionSelect = h('select', { id: 'sim-change-position', 'data-role': 'sim-change-position' }, h('option', { value: 'outside' }, 'outside face'), h('option', { value: 'inside' }, 'inside face'));
  const nameInput = h('input', { id: 'sim-change-name', type: 'text', 'data-role': 'sim-change-name', placeholder: 'e.g. Roof insulation +50 mm' });
  const layerFields = h('div', { class: 'scenario-layer-fields' }, field('sim-change-target', 'Element', targetSelect), field('sim-change-material', 'Material', materialSelect), field('sim-change-thickness', 'Thickness (mm)', thicknessInput), field('sim-change-position', 'Position', positionSelect));
  const valueField = field('sim-change-value', 'New value', valueInput);
  function syncKind(): void {
    const isLayer = kindSelect.value === 'add-layer';
    layerFields.hidden = !isLayer;
    valueField.hidden = isLayer;
    const unit = CHANGE_KINDS.find(([k]) => k === kindSelect.value)?.[2] ?? '';
    (valueField.querySelector('label') as HTMLLabelElement).textContent = `New value${unit ? ` (${unit})` : ''}`;
    materialSelect.replaceChildren(...options.getMaterials().map((m) => h('option', { value: m.id }, m.name)));
  }
  kindSelect.addEventListener('change', syncKind);
  function renderScenarios(): void {
    scenarioList.replaceChildren(
      ...scenarios.map((s, i) =>
        h('li', { 'data-scenario': s.name }, h('strong', {}, s.name), ` — ${s.changes.map((c) => describeChange(c, options.getMaterials())).join('; ')} `, button('Remove', `sim-remove-${i}`, () => {
          scenarios.splice(i, 1);
          renderScenarios();
          markStale();
        })),
      ),
    );
    if (scenarios.length === 0) scenarioList.append(h('li', { class: 'hint' }, 'No scenarios yet: the simulation runs the baseline only.'));
  }
  function addScenario(): void {
    const kind = kindSelect.value as ChangeKind;
    const num = (text: string): number => (text.trim() === '' ? Number.NaN : Number(text.trim().replace(',', '.')));
    let change: ScenarioChange;
    if (kind === 'add-layer') {
      const mm = num(thicknessInput.value);
      if (!(mm > 0)) return void (scenarioMessage.textContent = 'Enter a layer thickness in millimetres greater than zero.');
      change = { kind, target: targetSelect.value as LayerTarget, materialId: materialSelect.value, thicknessM: lengthToMetres(mm, 'mm'), position: positionSelect.value === 'inside' ? 'inside' : 'outside' };
    } else {
      const v = num(valueInput.value);
      if (!Number.isFinite(v)) return void (scenarioMessage.textContent = 'Enter the new value as a number.');
      change =
        kind === 'orientation' ? { kind, deg: v }
        : kind === 'air-changes' ? { kind, ach: v }
        : kind === 'cooling-setpoint' ? { kind, c: v }
        : kind === 'internal-gains' ? { kind, wPerM2: v }
        : { kind, value: v };
    }
    const name = nameInput.value.trim() || describeChange(change, options.getMaterials());
    if (scenarios.some((s) => s.name === name)) return void (scenarioMessage.textContent = `A scenario called "${name}" already exists.`);
    scenarioMessage.textContent = '';
    scenarios.push({ name, changes: [change] });
    nameInput.value = '';
    renderScenarios();
    markStale();
  }

  // ---- run and results ------------------------------------------------------------------------------------
  const runStatus = h('p', { role: 'status', 'aria-live': 'polite', 'data-role': 'sim-status' }, 'Not run yet.');
  const runButton = button('Run simulation', 'sim-run', () => run(), 'primary');
  const results = h('div', { 'data-role': 'sim-results' });
  const staleNote = h('p', { class: 'warning', 'data-role': 'sim-stale', hidden: true }, 'The building, weather, settings or scenarios changed after this run: the results below are OUT OF DATE. Run the simulation again.');

  function markStale(): void {
    if (outcome) staleNote.hidden = false;
  }

  function run(): void {
    runButton.disabled = true;
    runStatus.textContent = `Running the hourly simulation (baseline${scenarios.length ? ` and ${scenarios.length} scenario${scenarios.length > 1 ? 's' : ''}` : ''})…`;
    defer(() => {
      const started = options.io.now().getTime();
      outcome = runComparison(options.getProject(), options.getMaterials(), weather, settings, scenarios);
      const seconds = (options.io.now().getTime() - started) / 1000;
      runButton.disabled = false;
      staleNote.hidden = true;
      if (outcome.ok) {
        const peak = outcome.baseline.annual.peakCoolingAt;
        weekStartDay = peak ? Math.max(1, Math.min(359, dayIndex(peak.month, peak.day) - 3)) : 1;
        runStatus.textContent = `Simulation finished (${show(seconds, 2)} s): 8760 hours${scenarios.length ? `, ${scenarios.length + 1} runs` : ''}.`;
      } else runStatus.textContent = 'The simulation could not run: see the problems below.';
      renderResults();
    });
  }

  const dayIndex = (month: number, day: number): number => [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334][month - 1]! + day;

  const tile = (key: string, label: string, value: string, sub: string): HTMLElement =>
    h('div', { class: 'kpi', 'data-skpi': key }, h('div', { class: 'kpi-label' }, label), h('div', { class: 'kpi-value' }, h('span', { class: 'kpi-number' }, value)), h('div', { class: 'kpi-sub' }, sub));

  const table = (label: string, role: string, columns: string[], rows: string[][]): HTMLElement =>
    tableRegion(label, h('table', { class: 'data-table compact', 'data-role': role }, h('thead', {}, h('tr', {}, ...columns.map((c) => h('th', { scope: 'col' }, c)))), h('tbody', {}, ...rows.map((r) => h('tr', {}, ...r.map((c) => h('td', {}, c)))))));

  function reportInput(r: SimulationResult): SimulationReportInput {
    const variants = outcome && outcome.ok ? outcome.variants : [];
    return {
      title: `Dynamic simulation — ${r.projectName}`, notes: '', generatedAt: options.io.now(), result: r, settingLabels: SETTING_LABELS,
      scenarios: variants.map((v) => ({ name: v.scenario.name, changes: v.scenario.changes.map((c) => describeChange(c, options.getMaterials())), result: v.ok ? v.result : null, comparison: v.ok ? v.comparison : null, errors: v.ok ? [] : v.errors })),
    };
  }

  function weekCharts(r: SimulationResult): HTMLElement {
    const from = (weekStartDay - 1) * 24;
    const slice = (a: Float64Array): number[] => Array.from(a.subarray(from, from + 168));
    const ticks = Array.from({ length: 7 }, (_, d) => {
      let doy = weekStartDay + d;
      let m = 0;
      const lengths = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
      while (doy > lengths[m]!) doy -= lengths[m++]!;
      return { index: d * 24 + 12, label: `${doy} ${MONTHS[m]}` };
    });
    const dayInput = h('input', { id: 'sim-week', type: 'number', min: '1', max: '359', value: String(weekStartDay), 'data-role': 'sim-week' });
    dayInput.addEventListener('change', () => {
      const d = Math.round(Number(dayInput.value));
      if (d >= 1 && d <= 359) {
        weekStartDay = d;
        renderResults();
      }
    });
    return h(
      'section', { class: 'sim-block', 'aria-label': 'Hourly results for one week' },
      h('h3', {}, 'Hourly results for one week'),
      field('sim-week', 'First day of the 7-day window (day of the year; starts 3 days before the cooling peak)', dayInput),
      buildSeriesChart({ title: 'Temperatures', unit: '°C', xLabel: 'day', xTicks: ticks, series: [{ name: 'Outdoor air', values: slice(r.hourly.outdoorC) }, { name: 'Indoor air', values: slice(r.hourly.airC) }, { name: 'Operative (approx.)', values: slice(r.hourly.operativeC), dashed: true }] }),
      buildSeriesChart({ title: 'Loads and solar gains', unit: 'W', xLabel: 'day', xTicks: ticks, series: [{ name: 'Cooling load', values: slice(r.hourly.coolingW) }, { name: 'Heating load', values: slice(r.hourly.heatingW) }, { name: 'Solar gains (glazing)', values: slice(r.hourly.solarGainsW), dashed: true }] }),
    );
  }

  function renderResults(): void {
    if (!outcome) return void results.replaceChildren();
    if (!outcome.ok) {
      results.replaceChildren(h('div', { class: 'warning', 'data-role': 'sim-errors' }, h('p', {}, 'Fix these before simulating:'), h('ul', {}, ...outcome.errors.map((e) => h('li', {}, e)))));
      return;
    }
    const r = outcome.baseline;
    const a = r.annual;
    const kw = (w: number): string => `${show(w / 1000, 3)} kW`;
    const exports = (['html', 'markdown', 'json', 'csv', 'print'] as const).map((fmt) =>
      button({ html: 'Report (HTML)', markdown: 'Report (Markdown)', json: 'Results (JSON)', csv: 'Hourly results (CSV)', print: 'Print / PDF' }[fmt], `sim-export-${fmt}`, () => {
        const input = reportInput(r);
        const base = `simulation-${r.projectName.replace(/[^\w-]+/g, '-').slice(0, 40)}`;
        if (fmt === 'csv') return options.io.download(`${base}-hourly.csv`, 'text/csv', renderHourlyCsv(r));
        if (fmt === 'json') return options.io.download(`${base}.json`, 'application/json', renderSimulationJson(input));
        const model = buildSimulationReport(input);
        if (fmt === 'html') options.io.download(`${base}.html`, 'text/html', renderHtml(model));
        else if (fmt === 'markdown') options.io.download(`${base}.md`, 'text/markdown', renderMarkdown(model));
        else options.io.print(renderHtml(model));
      }),
    );
    const variants = outcome.variants;
    results.replaceChildren(
      ...r.warnings.filter((w) => /SYNTHETIC/.test(w)).map((w) => h('p', { class: 'warning' }, w)),
      h('div', { class: 'kpis', 'data-role': 'sim-kpis' },
        tile('cooling', 'Annual cooling demand', `${show(a.coolingKWh, 4)} kWh`, 'sensible, ideal system'),
        tile('intensity', 'Cooling intensity', `${show(a.coolingKWhPerM2, 3)} kWh/m²`, `per m² floor (${show(r.floorAreaM2, 4)} m²)`),
        tile('peak', 'Peak cooling load', kw(a.peakCoolingW), a.peakCoolingAt ? `${a.peakCoolingAt.day} ${MONTHS[a.peakCoolingAt.month - 1]}, hour ending ${a.peakCoolingAt.hour}:00` : 'no cooling'),
        tile('heating', 'Annual heating demand', `${show(a.heatingKWh, 4)} kWh`, `${show(a.heatingKWhPerM2, 3)} kWh/m²`),
        tile('electricity', 'Cooling electricity', a.coolingElectricityKWh === null ? '—' : `${show(a.coolingElectricityKWh, 4)} kWh`, a.coolingElectricityKWh === null ? 'enter a SEER to estimate' : `demand ÷ SEER ${r.settings.coolingSeer}`),
        tile('indoor', 'Indoor air', `${show(a.minAirC, 3)}–${show(a.maxAirC, 3)} °C`, `mean ${show(a.meanAirC, 3)} °C`),
      ),
      ...(variants.length === 0 ? [] : [h('section', { class: 'sim-block', 'aria-label': 'Scenario comparison' },
            h('h3', {}, 'Scenario comparison (same engine, same weather)'),
            table('Scenario comparison table', 'sim-comparison', ['Scenario', 'Cooling (kWh/yr)', 'Δ cooling (kWh)', 'Δ cooling (%)', 'kWh/(m²·yr)', 'Peak (kW)', 'Δ peak (kW)', 'Heating (kWh/yr)'], [
              ['Baseline', show(a.coolingKWh, 5), '—', '—', show(a.coolingKWhPerM2, 4), show(a.peakCoolingW / 1000, 4), '—', show(a.heatingKWh, 5)],
              ...variants.map((v) =>
                v.ok
                  ? [v.scenario.name, show(v.result.annual.coolingKWh, 5), show(v.comparison.cooling.difference, 4), v.comparison.cooling.percent === null ? '—' : `${show(v.comparison.cooling.percent, 3)} %`, show(v.result.annual.coolingKWhPerM2, 4), show(v.result.annual.peakCoolingW / 1000, 4), show(v.comparison.peakCooling.difference / 1000, 3), show(v.result.annual.heatingKWh, 5)]
                  : [v.scenario.name, `not simulated: ${v.errors.join(' ')}`, '—', '—', '—', '—', '—', '—'],
              ),
            ]),
            buildBarChart([{ label: 'Baseline', value: a.coolingKWh, highlight: true }, ...variants.map((v) => ({ label: v.scenario.name, value: v.ok ? v.result.annual.coolingKWh : null }))], { title: 'Annual cooling demand by scenario', unit: 'kWh', decimals: 0 }),
          )]),
      h('section', { class: 'sim-block', 'aria-label': 'Monthly results' },
        h('h3', {}, 'Monthly results'),
        buildBarChart(r.monthly.map((m) => ({ label: MONTHS[m.month - 1]!, value: m.coolingKWh })), { title: 'Monthly cooling demand', unit: 'kWh', decimals: 0 }),
        buildBarChart(r.monthly.map((m) => ({ label: MONTHS[m.month - 1]!, value: m.heatingKWh })), { title: 'Monthly heating demand', unit: 'kWh', decimals: 0 }),
        table('Monthly results table', 'sim-monthly', ['Month', 'Cooling (kWh)', 'Heating (kWh)', 'Solar gains (kWh)', 'Peak cooling (kW)', 'Mean outdoor (°C)', 'Mean indoor (°C)', 'Max indoor (°C)'],
          r.monthly.map((m) => [MONTHS[m.month - 1]!, show(m.coolingKWh, 4), show(m.heatingKWh, 4), show(m.solarGainsKWh, 4), show(m.peakCoolingW / 1000, 3), show(m.meanOutdoorC, 3), show(m.meanAirC, 3), show(m.maxAirC, 3)])),
      ),
      weekCharts(r),
      h('section', { class: 'sim-block', 'aria-label': 'Heat balance' },
        h('h3', {}, 'Annual heat balance of the zone air'),
        h('p', { class: 'hint' }, 'Heat delivered to the zone air by each path over the year (positive = gain). The rows add up to zero.'),
        table('Heat balance table', 'sim-breakdown', ['Path', 'Net (kWh)', 'Gains (kWh)', 'Losses (kWh)'], r.breakdown.map((b) => [b.label, show(b.netKWh, 4), show(b.gainKWh, 4), show(b.lossKWh, 4)])),
      ),
      h('section', { class: 'sim-block', 'aria-label': 'Elements as simulated' },
        h('h3', {}, 'Elements as simulated (thermal mass indicators)'),
        table('Elements table', 'sim-elements', ['Element', 'Area (m²)', 'U (W/(m²·K))', 'Heat capacity (kJ/(m²·K))', 'Decrement (24 h)', 'Time lag (h)', 'Other side'],
          r.elements.map((e) => [e.name, show(e.areaM2, 4), show(e.uValueWPerM2K, 3), show(e.arealHeatCapacityJPerM2K / 1000, 3), e.decrementFactor === null ? '—' : show(e.decrementFactor, 3), e.timeLagH === null ? '—' : show(e.timeLagH, 3), e.boundary])),
      ),
      h('section', { class: 'sim-block', 'aria-label': 'Warnings and assumptions' },
        h('h3', {}, 'Warnings'), h('ul', { 'data-role': 'sim-warnings' }, ...(r.warnings.length ? r.warnings : ['None.']).map((w) => h('li', {}, w))),
        h('h3', {}, 'Method and assumptions'), h('ul', {}, ...r.assumptions.map((x) => h('li', {}, x))),
        h('p', { class: 'hint', 'data-role': 'sim-verification' }, `Verification: energy-balance residual ${r.energyBalance.residualKWh.toExponential(1)} kWh of ${show(r.energyBalance.throughputKWh, 4)} kWh exchanged. Engine ${r.engineVersion} · input fingerprint ${r.inputFingerprint} · weather ${r.weather.fingerprint}. Verified against analytical solutions; not validated against measurements (see docs/validation-plan.md).`),
      ),
      h('div', { class: 'report-buttons', 'data-role': 'sim-exports' }, ...exports),
    );
  }

  syncKind();
  renderScenarios();
  const firstBundled = options.bundledWeather?.[0];
  if (firstBundled) loadBundled(firstBundled); // real weather by default; the synthetic climate stays one click away
  const element = h(
    'div', { class: 'sim-panel', 'data-role': 'sim-panel' },
    h('p', { class: 'hint' }, 'Simulates the house above hour by hour for one year and reports its cooling and heating demand. Choose the weather, check the settings, add scenarios to compare, then run. Default settings are illustrative inputs.'),
    h('div', { class: 'sim-run' }, runButton, runStatus),
    staleNote,
    h('div', { class: 'sim-columns' },
      h('section', { class: 'sim-block', 'aria-label': 'Weather' }, h('h3', {}, '1. Weather'), field('sim-weather', 'Weather data', weatherSelect), button('Load EPW file…', 'sim-load-epw', () => fileInput.click()), fileInput, weatherStatus, weatherInfo),
      h('section', { class: 'sim-block', 'aria-label': 'Settings' }, h('h3', {}, '2. Settings'),
        h('div', { class: 'sim-settings' }, ...fieldsFor(MAIN_SETTINGS)),
        h('details', { class: 'sim-more', 'data-role': 'sim-more-settings' }, h('summary', {}, 'More settings (surfaces, sun, numerical method)'),
          h('div', { class: 'sim-settings' }, ...fieldsFor(NUMERIC_SETTINGS.filter((k) => !MAIN_SETTINGS.includes(k))), field('sim-surfaceResistanceCase', SETTING_LABELS.surfaceResistanceCase, caseSelect))),
        settingsMessage),
      h('section', { class: 'sim-block', 'aria-label': 'Scenarios' }, h('h3', {}, '3. Energy-efficiency scenarios'), field('sim-change-kind', 'Change', kindSelect), valueField, layerFields, field('sim-change-name', 'Scenario name (optional)', nameInput), button('Add scenario', 'sim-add-scenario', addScenario), scenarioMessage, scenarioList),
    ),
    results,
  );
  return { element, loadWeatherText, run, projectChanged: markStale };
}
