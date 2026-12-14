/**
 * The example house with its window and door values removed: an incomplete building for tests of the
 * missing-data workflows (checklist, Not included tab, typing a documented value).
 */
import { createExampleHouse } from '../../src/envelope';
import type { BuildingProject, Component } from '../../src/envelope';
import { BUILT_IN_MATERIALS } from '../../src/materials';

export function incompleteExample(): BuildingProject {
  const p = createExampleHouse(BUILT_IN_MATERIALS);
  const components: Component[] = p.components.map((c) =>
    c.type === 'window' || c.type === 'glazed-door' ? { ...c, uValue: null, gValue: null, shadingFactor: null }
    : c.type === 'door' ? { ...c, spec: { kind: 'u-value', uValue: null } }
    : c);
  return { ...p, components };
}
