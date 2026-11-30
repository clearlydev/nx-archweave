import { getProjects, type Tree } from '@nx/devkit';
import { classifyFsdEslintConfig, ESLINT_CONFIG_CANDIDATES, runNxCommand } from '@nx-archweave/template-engine';
import { applyLintInputs } from '../../generators/init/lint-inputs.ts';
import { renderLintInputs } from '../../generators/init/render.ts';
import { readToolkitConfig, treePackageManager } from '../../generators/shared/toolkit-config-file.ts';

/** The FSD rule reads toolkit.config.json, so lint's cache has to see it. init adds it to
 * targetDefaults on a workspace it sets up from 0.5.0 on; this adds it where init only printed
 * the snippet, with the same checks: nx.json is written only when the key Nx applies to the
 * inferred lint targets can take it, otherwise the next steps say what to add by hand. */
export default async function addToolkitConfigLintInput(tree: Tree): Promise<string[]> {
  const config = readToolkitConfig(tree);
  if (config === null) return [];
  const fsdProjects = [...getProjects(tree)].filter(([, project]) => wiresFsdRule(tree, project.root)).map(([name]) => name);
  if (fsdProjects.length === 0) return [];

  const outcome = applyLintInputs(tree, {
    firstRun: true,
    fsdProjects,
    dryRun: false,
    runNx: runNxCommand(treePackageManager(tree, config)),
  });
  if (outcome === undefined || outcome.action !== 'snippet') return [];
  return asNextSteps(renderLintInputs(outcome, false));
}

/** nx migrate prints each next step as its own bullet, so the report's lines become one step per
 * sentence: the reason (the report's two-space lines), then the snippet and the check command
 * (its four-space lines), with a sentence the report wraps over two lines joined into one. */
function asNextSteps(report: string[]): string[] {
  const reason = report.filter((line) => /^ {2}\S/.test(line)).map((line) => line.trim()).join(' ');
  const steps: string[] = [];
  for (const line of report.filter((entry) => entry.startsWith('    ')).map((entry) => entry.slice(4).trimEnd())) {
    const previous = steps.at(-1);
    const continues = previous !== undefined && !/^\s/.test(previous) && !/^\s/.test(line) && !/[.:]$/.test(previous);
    if (continues) steps[steps.length - 1] = `${previous} ${line}`;
    else steps.push(line);
  }
  return [reason, ...steps];
}

function wiresFsdRule(tree: Tree, root: string): boolean {
  const prefix = root === '' || root === '.' ? '' : `${root}/`;
  return ESLINT_CONFIG_CANDIDATES.some((name) => {
    const text = tree.read(`${prefix}${name}`, 'utf-8');
    return text !== null && classifyFsdEslintConfig(text) === 'applied';
  });
}
