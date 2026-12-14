// @vitest-environment happy-dom
/**
 * The Dynamic simulation tab in a simulated browser. Weather is SYNTHETIC; opening values are synthetic.
 */
import { describe, expect, it } from 'vitest';
import { createExampleHouse } from '../src/envelope';
import { DEFAULT_SIMULATION_SETTINGS, runSimulation } from '../src/simulation';
import { createBuildingResultsPanel } from '../src/ui/buildingResults';
import { show } from '../src/ui/dom';
import type { FileIo } from '../src/ui/io';
import { createSimulationPanel } from '../src/ui/simulationPanel';
import { syntheticWeather } from '../src/weather';
import { epwText } from './helpers/epw';
import { completeExample, MATERIALS } from './helpers/simulation';
import { chooseValue, click } from './helpers/ui';

function setup(project = completeExample()) {
  const downloads: Array<{ name: string; text: string }> = [];
  const io: FileIo = { download: (name, _t, text) => void downloads.push({ name, text }), print: () => undefined, now: () => new Date('2026-12-14T10:00:00Z') };
  let current = project;
  const panel = createSimulationPanel({ getProject: () => current, getMaterials: () => MATERIALS, io, defer: (fn) => fn() });
  document.body.replaceChildren(panel.element);
  const q = <T extends Element = HTMLElement>(role: string): T => panel.element.querySelector(`[data-role="${role}"]`) as T;
  return { panel, downloads, q, setProject: (p: typeof project) => void (current = p) };
}

const typeInto = (input: HTMLInputElement, text: string): void => {
  input.value = text;
  input.dispatchEvent(new Event('change', { bubbles: true }));
};

describe('Dynamic simulation tab', () => {
  it('runs the hourly simulation and shows the engine result (annual cooling, intensity, monthly table)', () => {
    const { q } = setup();
    click(q('sim-run'));
    const expected = runSimulation(completeExample(), MATERIALS, syntheticWeather(), DEFAULT_SIMULATION_SETTINGS);
    if (!expected.ok) throw new Error();
    expect(q('sim-kpis').textContent).toContain(`${show(expected.result.annual.coolingKWh, 4)} kWh`);
    expect(q('sim-kpis').textContent).toContain(`${show(expected.result.annual.coolingKWhPerM2, 3)} kWh/m²`);
    expect(q('sim-monthly').querySelectorAll('tbody tr')).toHaveLength(12);
    expect(q('sim-results').querySelectorAll('svg.series-chart')).toHaveLength(2);
    expect(q('sim-status').textContent).toMatch(/finished/);
    expect(q('sim-results').textContent).toMatch(/SYNTHETIC/);
  });

  it('lists what is missing instead of simulating an incomplete building', () => {
    const house = createExampleHouse(MATERIALS);
    const { q } = setup({ ...house, components: house.components.map((c) => (c.type === 'window' ? { ...c, uValue: null } : c)) });
    click(q('sim-run'));
    expect(q('sim-errors').textContent).toMatch(/U-value/);
    expect(q('sim-kpis')).toBeNull();
  });

  it('adds a scenario and compares it with the baseline using the same engine', () => {
    const { q } = setup();
    chooseValue(q('sim-change-kind'), 'glazing-g');
    q<HTMLInputElement>('sim-change-value').value = '0.3';
    click(q('sim-add-scenario'));
    expect(q('sim-scenarios').textContent).toContain('0.3');
    click(q('sim-run'));
    const rows = q('sim-comparison').querySelectorAll('tbody tr');
    expect(rows).toHaveLength(2);
    expect(rows[1]!.textContent).toMatch(/-\d/); // a reduction
  });

  it('adds an insulation-layer scenario from the material list (thickness typed in mm)', () => {
    const { q } = setup();
    chooseValue(q('sim-change-kind'), 'add-layer');
    chooseValue(q('sim-change-target'), 'roof');
    chooseValue(q('sim-change-material'), 'xps-board');
    q<HTMLInputElement>('sim-change-thickness').value = '80';
    click(q('sim-add-scenario'));
    expect(q('sim-scenarios').textContent).toContain('80 mm');
  });

  it('rejects an invalid scenario value with a message', () => {
    const { q } = setup();
    chooseValue(q('sim-change-kind'), 'glazing-g');
    q<HTMLInputElement>('sim-change-value').value = 'abc';
    click(q('sim-add-scenario'));
    expect(q('sim-scenario-error').textContent).toMatch(/number/);
  });

  it('loads an EPW file as the weather, and refuses a broken one', () => {
    const { panel, q } = setup();
    expect(panel.loadWeatherText(epwText(), 'site.epw')).toEqual([]);
    expect(q('sim-weather-info').textContent).toContain('site.epw');
    expect(panel.loadWeatherText('nonsense', 'bad.epw').length).toBeGreaterThan(0);
    expect(q('sim-weather-status').textContent).toMatch(/cannot be used/);
  });

  it('marks results out of date when a setting or the building changes after a run', () => {
    const { panel, q } = setup();
    click(q('sim-run'));
    expect(q('sim-stale').hidden).toBe(true);
    typeInto(panel.element.querySelector('#sim-coolingSetpointC') as HTMLInputElement, '27');
    expect(q('sim-stale').hidden).toBe(false);
    click(q('sim-run'));
    expect(q('sim-stale').hidden).toBe(true);
    panel.projectChanged();
    expect(q('sim-stale').hidden).toBe(false);
  });

  it('exports the hourly CSV, JSON and a report', () => {
    const { q, downloads } = setup();
    click(q('sim-run'));
    click(q('sim-export-csv'));
    click(q('sim-export-json'));
    click(q('sim-export-markdown'));
    expect(downloads.map((d) => d.name.split('.').pop())).toEqual(['csv', 'json', 'md']);
    expect(downloads[0]!.text.trim().split('\n')).toHaveLength(8761);
    expect(downloads[2]!.text).toMatch(/Annual results/);
  });
});

describe('layout', () => {
  it('puts Run simulation above the inputs, so it is on the first screen', () => {
    const { panel, q } = setup();
    const settingsBlock = panel.element.querySelector('[aria-label="Settings"]')!;
    expect(q('sim-run').compareDocumentPosition(settingsBlock) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('shows the everyday settings and folds the numerical ones under More settings', () => {
    const { q } = setup();
    const folded = q('sim-more-settings') as HTMLDetailsElement;
    expect(folded.tagName).toBe('DETAILS');
    expect(folded.open).toBe(false);
    for (const key of ['coolingSetpointC', 'heatingSetpointC', 'airChangesPerHour', 'internalGainsWPerM2', 'coolingSeer', 'heatingCop']) expect(folded.querySelector(`#sim-${key}`)).toBeNull();
    for (const key of ['stepsPerHour', 'maxCellThicknessM', 'warmUpDays', 'wallSolarAbsorptance', 'surfaceResistanceCase']) expect(folded.querySelector(`#sim-${key}`)).not.toBeNull();
  });
});

describe('weather selector', () => {
  const io: FileIo = { download: () => undefined, print: () => undefined, now: () => new Date('2026-12-14T10:00:00Z') };
  const make = (load: () => Promise<string>) => {
    const panel = createSimulationPanel({ getProject: completeExample, getMaterials: () => MATERIALS, io, defer: (fn) => fn(), bundledWeather: [{ id: 'nicosia', label: 'Nicosia test', load }] });
    document.body.replaceChildren(panel.element);
    return { panel, select: panel.element.querySelector('[data-role="sim-weather"]') as HTMLSelectElement };
  };
  const settle = () => new Promise((r) => setTimeout(r, 0));

  it('goes back to the weather in use when a bundled file cannot be loaded', async () => {
    const { panel, select } = make(() => Promise.reject(new Error('404')));
    chooseValue(select, 'bundled:nicosia');
    await settle();
    expect(select.value).toBe('synthetic');
    expect(panel.element.textContent).toMatch(/could not be loaded/);
  });

  it('ignores a bundled file that arrives after another weather was chosen', async () => {
    let resolve: (t: string) => void = () => undefined;
    const { panel, select } = make(() => new Promise((r) => (resolve = r)));
    chooseValue(select, 'bundled:nicosia');
    expect(panel.loadWeatherText(epwText(), 'mine.epw')).toEqual([]);
    resolve(epwText());
    await settle();
    expect(select.value).toBe('file');
    expect(panel.element.querySelector('[data-role="sim-weather-info"]')!.textContent).toContain('mine.epw');
  });

  it('starts on the first bundled weather file, with Run unavailable until it has loaded', async () => {
    let resolve: (t: string) => void = () => undefined;
    const { panel, select } = make(() => new Promise((r) => (resolve = r)));
    const runButton = panel.element.querySelector('[data-role="sim-run"]') as HTMLButtonElement;
    expect(runButton.disabled).toBe(true);
    resolve(epwText());
    await settle();
    expect(select.value).toBe('bundled:nicosia');
    expect(runButton.disabled).toBe(false);
    expect(panel.element.querySelector('[data-role="sim-weather-status"]')!.textContent).toBe('Loaded Nicosia test.');
  });

  it('a bundled file that fails at start leaves the synthetic climate usable', async () => {
    const { panel, select } = make(() => Promise.reject(new Error('offline')));
    await settle();
    expect(select.value).toBe('synthetic');
    expect((panel.element.querySelector('[data-role="sim-run"]') as HTMLButtonElement).disabled).toBe(false);
  });

  it('shows a loaded file as selected even when its name contains a bundled id', () => {
    const { panel, select } = make(() => Promise.resolve(epwText()));
    panel.loadWeatherText(epwText(), 'nicosia-copy.epw');
    expect(select.value).toBe('file');
  });
});

describe('building results panel', () => {
  it('has a Dynamic simulation tab holding the simulation panel', () => {
    const sim = document.createElement('div');
    sim.dataset.role = 'sim-panel';
    const panel = createBuildingResultsPanel({ onSelect: () => undefined, simulation: sim });
    document.body.replaceChildren(panel.element);
    const tab = document.getElementById('btab-simulation')!;
    expect(tab.textContent).toBe('Dynamic simulation');
    click(tab);
    expect(document.getElementById('bpanel-simulation')!.hidden).toBe(false);
    expect(document.getElementById('bpanel-simulation')!.contains(sim)).toBe(true);
  });
});
