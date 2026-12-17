export interface HeatmapConfig {
  screenshotQuality: number;
  elementFilter: string[];
  outputDir: string;
  viewportWidth: number;
  viewportHeight: number;
  forceViewport: boolean;
  heatmapRadius: number;
  heatmapOpacity: number;
  includeHoverEvents: boolean;
  normalizeUrlParams: boolean;
  includeUrls: string[];
  excludeUrls: string[];
  expectedRoutes: string[];
  routeManifest: string;
  zip: boolean;
  zipPath: string;
}

export const DEFAULT_CONFIG: HeatmapConfig = {
  screenshotQuality: 80,
  elementFilter: [],
  outputDir: './heatmap-report',
  viewportWidth: 1280,
  viewportHeight: 720,
  forceViewport: false,
  heatmapRadius: 30,
  heatmapOpacity: 0.6,
  includeHoverEvents: false,
  normalizeUrlParams: true,
  includeUrls: [],
  excludeUrls: [],
  expectedRoutes: [],
  routeManifest: '',
  zip: false,
  zipPath: '',
};

export const HEATMAP_CONFIG_ENV = 'PLAYWRIGHT_HEATMAP_CONFIG';

export const DOCUMENTED_ENV_VARS = {
  outputDir: 'PLAYWRIGHT_HEATMAP_OUTPUT_DIR',
  zip: 'PLAYWRIGHT_HEATMAP_ZIP',
  zipPath: 'PLAYWRIGHT_HEATMAP_ZIP_PATH',
  routeManifest: 'PLAYWRIGHT_HEATMAP_ROUTE_MANIFEST',
  expectedRoutes: 'PLAYWRIGHT_HEATMAP_EXPECTED_ROUTES',
  includeUrls: 'PLAYWRIGHT_HEATMAP_INCLUDE_URLS',
  excludeUrls: 'PLAYWRIGHT_HEATMAP_EXCLUDE_URLS',
  forceViewport: 'PLAYWRIGHT_HEATMAP_FORCE_VIEWPORT',
  includeHoverEvents: 'PLAYWRIGHT_HEATMAP_INCLUDE_HOVER',
  normalizeUrlParams: 'PLAYWRIGHT_HEATMAP_NORMALIZE_URL_PARAMS',
} as const;

function parseBoolean(value: string | undefined): boolean | undefined {
  if (value === undefined) {
    return undefined;
  }
  const normalized = value.trim().toLowerCase();
  if (['1', 'true', 'yes', 'on'].includes(normalized)) {
    return true;
  }
  if (['0', 'false', 'no', 'off'].includes(normalized)) {
    return false;
  }
  return undefined;
}

function parseList(value: string | undefined): string[] | undefined {
  if (value === undefined || value.trim() === '') {
    return undefined;
  }
  const trimmed = value.trim();
  if (trimmed.startsWith('[')) {
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) {
        return parsed.map((item) => String(item)).filter(Boolean);
      }
    } catch {
      // Fall through to comma/newline splitting.
    }
  }
  return trimmed
    .split(/[\n,]/)
    .map((item) => item.trim())
    .filter(Boolean);
}

export function getEnvConfigOverrides(
  env: NodeJS.ProcessEnv = process.env
): Partial<HeatmapConfig> {
  const overrides: Partial<HeatmapConfig> = {};

  const outputDir = env[DOCUMENTED_ENV_VARS.outputDir];
  if (outputDir !== undefined && outputDir.trim() !== '') {
    overrides.outputDir = outputDir;
  }

  const zip = parseBoolean(env[DOCUMENTED_ENV_VARS.zip]);
  if (zip !== undefined) {
    overrides.zip = zip;
  }

  const zipPath = env[DOCUMENTED_ENV_VARS.zipPath];
  if (zipPath !== undefined && zipPath.trim() !== '') {
    overrides.zipPath = zipPath;
  }

  const routeManifest = env[DOCUMENTED_ENV_VARS.routeManifest];
  if (routeManifest !== undefined && routeManifest.trim() !== '') {
    overrides.routeManifest = routeManifest;
  }

  const expectedRoutes = parseList(env[DOCUMENTED_ENV_VARS.expectedRoutes]);
  if (expectedRoutes !== undefined) {
    overrides.expectedRoutes = expectedRoutes;
  }

  const includeUrls = parseList(env[DOCUMENTED_ENV_VARS.includeUrls]);
  if (includeUrls !== undefined) {
    overrides.includeUrls = includeUrls;
  }

  const excludeUrls = parseList(env[DOCUMENTED_ENV_VARS.excludeUrls]);
  if (excludeUrls !== undefined) {
    overrides.excludeUrls = excludeUrls;
  }

  const forceViewport = parseBoolean(env[DOCUMENTED_ENV_VARS.forceViewport]);
  if (forceViewport !== undefined) {
    overrides.forceViewport = forceViewport;
  }

  const includeHoverEvents = parseBoolean(env[DOCUMENTED_ENV_VARS.includeHoverEvents]);
  if (includeHoverEvents !== undefined) {
    overrides.includeHoverEvents = includeHoverEvents;
  }

  const normalizeUrlParams = parseBoolean(env[DOCUMENTED_ENV_VARS.normalizeUrlParams]);
  if (normalizeUrlParams !== undefined) {
    overrides.normalizeUrlParams = normalizeUrlParams;
  }

  return overrides;
}

export function resolveConfig(partial?: Partial<HeatmapConfig>): HeatmapConfig {
  const result: HeatmapConfig = {
    ...DEFAULT_CONFIG,
    ...(partial || {}),
  };
  // Copy arrays so callers cannot mutate shared defaults.
  result.elementFilter = [...(result.elementFilter || [])];
  result.includeUrls = [...(result.includeUrls || [])];
  result.excludeUrls = [...(result.excludeUrls || [])];
  result.expectedRoutes = [...(result.expectedRoutes || [])];
  result.routeManifest = result.routeManifest || '';
  result.zipPath = result.zipPath || '';
  return result;
}

export function resolveConfigWithEnv(
  partial?: Partial<HeatmapConfig>,
  env: NodeJS.ProcessEnv = process.env
): HeatmapConfig {
  return resolveConfig({
    ...(partial || {}),
    ...getEnvConfigOverrides(env),
  });
}

export function getConfigFromEnv(): HeatmapConfig {
  const raw = process.env[HEATMAP_CONFIG_ENV];
  if (!raw) {
    return resolveConfigWithEnv();
  }
  try {
    const parsed = JSON.parse(raw) as Partial<HeatmapConfig>;
    return resolveConfigWithEnv(parsed);
  } catch {
    return resolveConfigWithEnv();
  }
}

export function setConfigInEnv(config: HeatmapConfig): void {
  process.env[HEATMAP_CONFIG_ENV] = JSON.stringify(config);
}
