export * from './api-lint.ts';
export * from './dependencies.ts';
export * from './nest-document.ts';
export * from './next-api-route.ts';
export * from './normalize-document.ts';
export * from './nx-targets.ts';
export * from './orval-config.ts';
export * from './vite-proxy.ts';
export {
  apiLintReportLines,
  apiLintRule,
  NX_NEST_DEV_ORIGIN,
  OPENAPI_DEPENDENCIES,
  OPENAPI_WEBPACK_LINES,
  openApiCiLines,
  orvalAppEntry,
  orvalConfigFile,
  outdatedDependencyLine,
  viteApiProxyLine,
  viteProxyAssumptionLine,
  viteProxyReportLines,
} from '@nx-archweave/templates';
export type { ApiLintRule, OpenApiDependency, OrvalAppEntryOptions } from '@nx-archweave/templates';
