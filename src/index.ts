export { HeatmapReporter } from './reporter';
export { test, expect, createTrackedTest } from './fixtures';
export type { HeatmapConfig } from './config';
export type {
  PageData,
  Interaction,
  CoverageExportData,
  CoverageSummary,
  RouteSummary,
  ElementInteractionSummary,
  SessionRecord,
  VisitRecord,
} from './types';
export {
  DEFAULT_CONFIG,
  DOCUMENTED_ENV_VARS,
  getEnvConfigOverrides,
  resolveConfig,
  resolveConfigWithEnv,
} from './config';
export { HeatmapGenerator } from './heatmap';
export { ReportGenerator } from './report-generator';
export { PageTracker } from './page-tracker';
export {
  getRouteKey,
  matchesGlob,
  matchesRoutePattern,
  isUrlAllowed,
  loadRouteManifest,
  findUnvisitedRoutes,
} from './routes';
export {
  zipDirectory,
  readZipEntries,
  resolveArchivePath,
  archiveReportDirectory,
} from './zip';
export {
  readCoverageData,
  mergeCoverageInputs,
  generateMergedReport,
} from './merge';
export type { MergeResult, GenerateMergedReportResult } from './merge';
export { runCli } from './cli';
