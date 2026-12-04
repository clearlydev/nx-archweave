import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { createDoctorCheck, computeOverallStatus, type DoctorCheck, type DoctorReport } from '@nx-archweave/shared';
import { detectEnvironment, type EnvironmentDetection } from './detect-environment.ts';
import { buildReviewChecks, REVIEW_CHECK_IDS } from './review-checks.ts';
import { buildBackendChecks, BACKEND_CHECK_IDS } from './backend-checks.ts';
import { buildFsdLikeCheck } from './fsd-like-check.ts';
import { isToolkitManaged } from './toolkit-managed.ts';
import { buildFsdEnforcementCheck, buildFsdRuleAnchoredCheck } from './fsd-enforcement-check.ts';
import { buildLintCacheCheck, buildLintInputsSpreadCheck } from './lint-cache-check.ts';
import type { DoctorProject } from './doctor-projects.ts';
import { buildStorybookSetupCheck } from './storybook-setup-check.ts';
import { buildTailwindSetupCheck } from './tailwind-setup-check.ts';

const NOT_APPLICABLE_IDS = [
  'fsd-like-structure',
  'fsd-enforcement-applied',
  'fsd-rule-anchored',
  'fsd-lint-cache',
  'lint-inputs-spread',
  'tailwind-setup',
  'storybook-setup',
  'nx-version',
  'package-manager',
  'workspace-root',
  'framework-react-vite',
  'framework-next',
  'existing-config',
  'agent-rules-files',
  'github-templates',
  'integration-manifest',
  ...REVIEW_CHECK_IDS,
  ...BACKEND_CHECK_IDS,
];

/** The Nx versions the running plugin supports, as the plugin reads them: the nx majors its
 * @nx/devkit supports (its own major, one before and one after — Nx's policy,
 * https://nx.dev/docs/kb/publish-plugin) and the nx installed in the workspace. */
export interface NxSupport {
  devkitVersion: string;
  supportedMajors: { min: number; max: number };
  /** node_modules/nx's version; undefined when nx isn't installed yet. */
  installedVersion: string | undefined;
  /** Whether installedVersion's major is within supportedMajors; undefined when unknown. */
  inRange: boolean | undefined;
}

/** `projects`: the workspace's projects as Nx lists them (the plugin's doctor passes them);
 * without them the checks scan the conventional apps/ and libs/ folders. `nxSupport`: the
 * plugin's supported Nx range, which turns an installed nx outside it into an error. */
export function runDoctorChecks(root: string, projects?: DoctorProject[], nxSupport?: NxSupport): DoctorReport {
  const env = detectEnvironment(root);

  if (!env.hasNxWorkspace) {
    const checks: DoctorCheck[] = [
      createDoctorCheck({
        id: 'nx-workspace-detected',
        label: 'Nx workspace detected',
        status: 'error',
        message: 'nx.json not found — this is not an Nx workspace.',
        evidence: [],
        suggestedAction: 'Run this command from the root of an Nx workspace.',
      }),
      ...NOT_APPLICABLE_IDS.map((id) =>
        createDoctorCheck({
          id,
          label: id,
          status: 'not-applicable',
          message: 'Skipped — not an Nx workspace',
          evidence: [],
        }),
      ),
    ];
    return { checks, overallStatus: 'unsupported' };
  }

  const checks: DoctorCheck[] = [
    createDoctorCheck({
      id: 'nx-workspace-detected',
      label: 'Nx workspace detected',
      status: 'pass',
      message: 'nx.json found',
      evidence: ['nx.json'],
    }),
    buildNxVersionCheck(env, nxSupport),
    buildFsdLikeCheck(root, projects),
    buildFsdEnforcementCheck(root, projects),
    buildFsdRuleAnchoredCheck(root, projects),
    buildLintCacheCheck(root, projects),
    buildLintInputsSpreadCheck(root, projects),
    buildTailwindSetupCheck(root, projects),
    buildStorybookSetupCheck(root, projects),
    createDoctorCheck({
      id: 'package-manager',
      label: 'Package manager',
      status: env.packageManager ? 'pass' : 'warning',
      message: env.packageManager ? `${env.packageManager} detected` : 'Unknown package manager',
      evidence: env.packageManager ? [env.packageManager] : [],
    }),
    createDoctorCheck({
      id: 'workspace-root',
      label: 'Workspace root',
      status: 'pass',
      message: root,
      evidence: [root],
    }),
    ...buildFrameworkChecks(env),
    buildExistingConfigCheck(root),
    buildAgentRulesCheck(root),
    buildGithubTemplatesCheck(root),
    buildIntegrationManifestCheck(root),
    ...buildReviewChecks(root),
    ...buildBackendChecks(root, projects, env.packageManager),
  ];

  const overallStatus = computeOverallStatus(checks);
  return { checks, overallStatus };
}

/** Majors the toolkit's own E2E validates: 24.x, the major CI runs on. Kept as its own list,
 * not derived from @nx/devkit's ±1 majors: devkit support means "may work" (nx 23 and 25),
 * this means "measured". Outside devkit's majors the installed-nx error below applies instead. */
const VALIDATED_NX_MAJORS = [24];
const VALIDATED_RANGE_TEXT =
  VALIDATED_NX_MAJORS.length === 1
    ? `${VALIDATED_NX_MAJORS[0]}.x`
    : `${VALIDATED_NX_MAJORS[0]}.x–${VALIDATED_NX_MAJORS[VALIDATED_NX_MAJORS.length - 1]}.x`;
const NEWEST_VALIDATED_MAJOR = VALIDATED_NX_MAJORS[VALIDATED_NX_MAJORS.length - 1];

function extractMajor(version: string): number | null {
  // First digit run on purpose — deliberately conservative: a multi-major
  // range like '>=22 <24' judges as 22 and warns 'below', which is the safe
  // direction for a warning-level check.
  const match = /(\d+)/.exec(version);
  return match ? Number(match[1]) : null;
}

function buildNxVersionCheck(env: EnvironmentDetection, nxSupport?: NxSupport): DoctorCheck {
  // Outside the nx majors @nx/devkit supports the plugin's generators may not even load, so
  // this outranks the validated-major judgment below.
  if (nxSupport?.inRange === false && nxSupport.installedVersion !== undefined) {
    const major = extractMajor(nxSupport.installedVersion);
    const supported = `${nxSupport.supportedMajors.min}.x–${nxSupport.supportedMajors.max}.x`;
    return createDoctorCheck({
      id: 'nx-version',
      label: 'Nx version',
      status: 'error',
      message: `Nx ${nxSupport.installedVersion} is installed, outside the majors the plugin's @nx/devkit ${nxSupport.devkitVersion} supports (nx ${supported}) — the generators may fail to load or misbehave`,
      evidence: [`nx@${nxSupport.installedVersion}`, `@nx/devkit@${nxSupport.devkitVersion}`],
      suggestedAction: `Install the @clearlydev/nx-archweave release built for Nx ${major ?? 'this'}${major === null ? '' : '.x'}, or keep nx at ${supported}.`,
    });
  }
  if (env.rootPackageJsonError) {
    return createDoctorCheck({
      id: 'nx-version',
      label: 'Nx version',
      status: 'error',
      message: `Could not read root package.json: ${env.rootPackageJsonError}`,
      evidence: ['package.json'],
      suggestedAction: 'Fix the JSON syntax in the root package.json and re-run doctor.',
    });
  }
  if (!env.nxVersion) {
    return createDoctorCheck({
      id: 'nx-version',
      label: 'Nx version',
      status: 'warning',
      message: 'Could not determine Nx version',
      evidence: [],
    });
  }
  const major = extractMajor(env.nxVersion);
  if (major === null) {
    return createDoctorCheck({
      id: 'nx-version',
      label: 'Nx version',
      status: 'warning',
      message: `Nx version "${env.nxVersion}" could not be parsed — range judgment skipped`,
      evidence: [`nx@${env.nxVersion}`],
    });
  }
  if (VALIDATED_NX_MAJORS.includes(major)) {
    return createDoctorCheck({
      id: 'nx-version',
      label: 'Nx version',
      status: 'pass',
      message: `Nx ${env.nxVersion} — within the toolkit-validated range (${VALIDATED_RANGE_TEXT})`,
      evidence: [`nx@${env.nxVersion}`],
    });
  }
  // Inside the majors the plugin's @nx/devkit supports (judged on the declared version too, so
  // before nx is installed): the generators load there, they just aren't validated.
  if (nxSupport !== undefined && major >= nxSupport.supportedMajors.min && major <= nxSupport.supportedMajors.max) {
    return createDoctorCheck({
      id: 'nx-version',
      label: 'Nx version',
      status: 'warning',
      message: `Nx ${env.nxVersion} is outside the toolkit-validated range (${VALIDATED_RANGE_TEXT}) — may work, unvalidated`,
      evidence: [`nx@${env.nxVersion}`],
      suggestedAction:
        major < VALIDATED_NX_MAJORS[0]
          ? `Upgrade to Nx ${NEWEST_VALIDATED_MAJOR}, or stay on @clearlydev/nx-archweave 0.6.x.`
          : 'Proceed with care and report issues; validation for newer majors lands with toolkit updates.',
    });
  }
  if (major < VALIDATED_NX_MAJORS[0]) {
    return createDoctorCheck({
      id: 'nx-version',
      label: 'Nx version',
      status: 'warning',
      message: `Nx ${env.nxVersion} is below the toolkit-validated range (${VALIDATED_RANGE_TEXT}) — generator behavior is not guaranteed`,
      evidence: [`nx@${env.nxVersion}`],
      suggestedAction: `Upgrade the workspace to Nx ${NEWEST_VALIDATED_MAJOR}.x before running the generators.`,
    });
  }
  return createDoctorCheck({
    id: 'nx-version',
    label: 'Nx version',
    status: 'warning',
    message: `Nx ${env.nxVersion} is above the toolkit-validated range (${VALIDATED_RANGE_TEXT}) — may work, unvalidated`,
    evidence: [`nx@${env.nxVersion}`],
    suggestedAction: 'Proceed with care and report issues; validation for newer majors lands with toolkit updates.',
  });
}

// Root-package-only: only the workspace root package.json is inspected for
// `react`/`vite`/`next` dependencies. A framework used exclusively by a sub-package under
// packages/* is not detected here. This function does not claim monorepo-wide coverage;
// callers must not read a `not-applicable` result here as "no project in this workspace
// uses this framework."
function buildFrameworkChecks(env: EnvironmentDetection): DoctorCheck[] {
  if (env.rootPackageJsonError) {
    const message = `Could not read root package.json: ${env.rootPackageJsonError}`;
    return [
      createDoctorCheck({
        id: 'framework-react-vite',
        label: 'React + Vite (root package.json only)',
        status: 'error',
        message,
        evidence: ['package.json'],
      }),
      createDoctorCheck({
        id: 'framework-next',
        label: 'Next.js (root package.json only)',
        status: 'error',
        message,
        evidence: ['package.json'],
      }),
    ];
  }

  const dependencies = (env.rootPackageJson?.['dependencies'] ?? {}) as Record<string, string>;
  const devDependencies = (env.rootPackageJson?.['devDependencies'] ?? {}) as Record<string, string>;
  const allDeps = { ...dependencies, ...devDependencies };
  const hasNext = Boolean(allDeps.next);
  // A Next.js app tested with vitest brings vite (and @vitejs/plugin-react) into the root too, so
  // next next to react + vite can't say whether a React + Vite app is there.
  const reactViteDeps = Boolean(allDeps.vite && allDeps.react);
  const hasReactVite = reactViteDeps && !hasNext;

  return [
    createDoctorCheck({
      id: 'framework-react-vite',
      label: 'React + Vite (root package.json only)',
      status: hasReactVite ? 'pass' : 'not-applicable',
      message: hasReactVite
        ? 'react + vite dependencies detected in the root package.json'
        : reactViteDeps
          ? "next is in the root package.json too, so vite may come from its test runner — see each app's Frontend framework check"
          : 'Not detected in the root package.json (sub-packages are not scanned)',
      evidence: hasReactVite ? ['package.json'] : [],
    }),
    createDoctorCheck({
      id: 'framework-next',
      label: 'Next.js (root package.json only)',
      status: hasNext ? 'pass' : 'not-applicable',
      message: hasNext
        ? 'next dependency detected in the root package.json'
        : 'Not detected in the root package.json (sub-packages are not scanned)',
      evidence: hasNext ? ['package.json'] : [],
    }),
  ];
}


/** toolkit.config.json is nx-archweave's own file, but other generators and the user write it
 * too: only init's recorded preset says init set the workspace up. Not a conflict either way —
 * init and the generators merge into it, changing only their own fields. */
function buildExistingConfigCheck(root: string): DoctorCheck {
  const exists = existsSync(join(root, 'toolkit.config.json'));
  return createDoctorCheck({
    id: 'existing-config',
    label: 'toolkit.config.json',
    status: 'pass',
    message: !exists
      ? 'Not found — init creates it'
      : isToolkitManaged(root)
        ? 'Found — the workspace is managed by nx-archweave; init and the generators merge into it, changing only their own fields'
        : "Found — init hasn't set this workspace up yet (no preset recorded); init and the generators merge into it",
    evidence: exists ? ['toolkit.config.json'] : [],
  });
}

/** Only nx-archweave writes archweave-integrations.json, and init never touches it; the
 * integration checks compare it with what is installed. */
function buildIntegrationManifestCheck(root: string): DoctorCheck {
  const exists = existsSync(join(root, 'archweave-integrations.json'));
  return createDoctorCheck({
    id: 'integration-manifest',
    label: 'Integration manifest',
    status: 'pass',
    message: exists
      ? "Found — nx-archweave's record of installed integrations (checked against what is installed below)"
      : 'Not found — written when an integration is installed',
    evidence: exists ? ['archweave-integrations.json'] : [],
  });
}

function buildAgentRulesCheck(root: string): DoctorCheck {
  const claudeExists = existsSync(join(root, 'CLAUDE.md'));
  const agentsExists = existsSync(join(root, 'AGENTS.md'));
  const exists = claudeExists || agentsExists;
  const evidence = [claudeExists && 'CLAUDE.md', agentsExists && 'AGENTS.md'].filter(Boolean) as string[];
  // Not a conflict any more: nx-archweave writes only its own
  // marked block and leaves everything around it — Nx's block, the user's text — untouched.
  return createDoctorCheck({
    id: 'agent-rules-files',
    label: 'CLAUDE.md / AGENTS.md',
    status: 'pass',
    message: exists
      ? "Existing agent rules file(s) found — nx-archweave adds or updates only its own marked block"
      : 'Not found — safe to create',
    evidence,
  });
}

function buildGithubTemplatesCheck(root: string): DoctorCheck {
  const issueTemplateExists = existsSync(join(root, '.github', 'ISSUE_TEMPLATE'));
  const prTemplateExists = existsSync(join(root, '.github', 'PULL_REQUEST_TEMPLATE.md'));
  const exists = issueTemplateExists || prTemplateExists;
  // add-github-templates never overwrites a template (it skips it). Before init that is
  // worth a look — the user's own template stays instead of ours; once the workspace is
  // toolkit-managed, the templates are expected.
  const managed = isToolkitManaged(root);
  return createDoctorCheck({
    id: 'github-templates',
    label: 'GitHub Issue/PR templates',
    status: exists && !managed ? 'warning' : 'pass',
    message: !exists
      ? 'Not found — safe to create'
      : managed
        ? 'Found — kept as they are (add-github-templates never overwrites a template); the workspace is managed by nx-archweave'
        : 'Existing template(s) found — add-github-templates keeps them as they are (it never overwrites a template)',
    evidence: [issueTemplateExists && '.github/ISSUE_TEMPLATE', prTemplateExists && '.github/PULL_REQUEST_TEMPLATE.md'].filter(
      Boolean,
    ) as string[],
  });
}
