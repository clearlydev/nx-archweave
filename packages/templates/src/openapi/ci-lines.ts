/** The two lines a CI job runs to catch generated files that weren't committed after an API
 * change: regenerate without Nx's cache, then fail on any difference. */
export function openApiCiLines(sharedTypesProject: string): string[] {
  return [`nx run ${sharedTypesProject}:generate-api --skip-nx-cache`, 'git diff --exit-code'];
}
