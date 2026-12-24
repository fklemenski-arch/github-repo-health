import { analyzeCicd } from './cicd.js';
import { analyzeDependencies } from './dependencies.js';
import { analyzeDocumentation } from './documentation.js';
import { analyzeMaintenance } from './maintenance.js';
import { analyzeStructure } from './structure.js';
import { analyzeTesting } from './testing.js';
import { check, type CategoryId, type CategoryResult, type Check, type Context } from './types.js';

export type Enabled = Record<Exclude<CategoryId, 'structure'>, boolean>;

interface Analyzer {
  id: CategoryId;
  title: string;
  weight: number;
  run: (context: Context) => Promise<Check[]>;
}

/** Category weights live here. They are normalised, so they need not add up to 100. */
const ANALYZERS: Analyzer[] = [
  { id: 'documentation', title: 'Documentation', weight: 20, run: analyzeDocumentation },
  { id: 'structure', title: 'Repository structure', weight: 15, run: analyzeStructure },
  { id: 'testing', title: 'Testing', weight: 20, run: analyzeTesting },
  { id: 'cicd', title: 'CI/CD', weight: 15, run: analyzeCicd },
  { id: 'dependencies', title: 'Dependencies', weight: 10, run: analyzeDependencies },
  { id: 'maintenance', title: 'Maintenance', weight: 20, run: analyzeMaintenance },
];

export async function analyze(context: Context, enabled: Enabled): Promise<CategoryResult[]> {
  const results: CategoryResult[] = [];
  for (const { id, title, weight, run } of ANALYZERS) {
    if (id !== 'structure' && !enabled[id]) continue;
    let checks: Check[];
    try {
      checks = await run(context);
    } catch {
      // One failing analyzer must not lose the whole report.
      checks = [check(`${id}.error`, title, 1, 'unknown', 'This analyzer could not finish.')];
    }
    results.push({ id, title, weight, checks });
  }
  return results;
}
