/** Public API of the dynamic simulation module. No screen code. */
export { Conduction } from './conduction';
export type { BoundaryKind, BoundarySpec } from './conduction';
export { periodicResponse } from './periodic';
export type { PeriodicResponse } from './periodic';
export { buildThermalModel } from './model';
export type { OpaqueElement, OuterBoundary, ThermalModel, TransparentElement } from './model';
export { AIR_HEAT_CAPACITY_J_PER_M3K, DEFAULT_SIMULATION_SETTINGS, DEFAULT_SOIL, SETTING_LABELS, validateSettings } from './settings';
export type { SimulationSettings } from './settings';
export { ENGINE_VERSION, runSimulation, SIMULATION_ASSUMPTIONS } from './simulate';
export type { AnnualResult, BreakdownItem, ElementSummary, MonthlyResult, SimulationOutcome, SimulationResult } from './simulate';
export { applyScenario, compareResults, describeChange, runComparison } from './scenarios';
export type { ApplyResult, Comparison, ComparisonOutcome, Difference, LayerTarget, Scenario, ScenarioChange, VariantOutcome } from './scenarios';
