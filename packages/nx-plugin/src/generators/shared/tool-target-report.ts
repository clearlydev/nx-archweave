import type { ToolTargetRefusal } from './tool-target.ts';

/** The report lines for an app-picking refusal, shared by the frontend-tool generators
 * (add-tailwind, add-storybook); `generator` names the one that refused. */
export function toolTargetRefusalLines(refusal: ToolTargetRefusal, generator: string): string[] {
  switch (refusal.reason) {
    case 'project-not-found':
      return [`  --project=${refusal.project} names no project in this workspace.`];
    case 'ambiguous-frontend':
      return ['  More than one frontend app — rerun with --project=<one of them>:', ...refusal.candidates.map((name) => `    - ${name}`)];
    case 'no-frontend-app':
      return refusal.otherProjects.length > 0
        ? ['  No project was recognised as a frontend app. If one of these is it, rerun with --project=<name>:', ...refusal.otherProjects.map((name) => `    - ${name}`)]
        : ['  The workspace has no frontend app — create one (nx g @nx/react:app or nx g @nx/next:app), then rerun.'];
    case 'invalid-project-json':
      return [`  A project.json could not be parsed (${refusal.detail}) — fix it, then rerun.`];
    case 'not-a-frontend':
      return [
        `  ${refusal.project} is not a frontend app (a backend, a library, or not in toolkit.config.json's frontends).`,
        ...(refusal.recordedFrontends.length > 0 ? ['  The frontend apps recorded in toolkit.config.json:', ...refusal.recordedFrontends.map((name) => `    - ${name}`)] : []),
      ];
    case 'unsupported-framework':
      return [`  ${refusal.project} is ${refusal.framework === 'expo' ? 'an Expo' : `a ${refusal.framework}`} app; ${generator} supports React (Vite) and Next.js apps.`];
    case 'unsupported-library':
      return [`  ${refusal.project}'s Storybook uses ${refusal.framework}; ${generator} supports React (Vite) libraries only.`];
    case 'backend-library':
      return [`  ${refusal.project} is a backend library; ${generator} takes frontend apps and React (Vite) libraries.`];
  }
}
