import * as fs from 'fs';
import * as path from 'path';
import { normalizeUrl } from './utils';
import { PageData } from './types';

const ROUTE_BASE = 'http://heatmap.local';

export function getRouteKey(url: string, baseUrl: string = ROUTE_BASE): string {
  const raw = String(url || '');
  if (!raw) {
    return '/';
  }

  try {
    const absolute = /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(raw)
      ? raw
      : new URL(raw, baseUrl).toString();
    const normalized = normalizeUrl(absolute, true);
    const parsed = new URL(normalized, baseUrl);
    return `${parsed.pathname || '/'}${parsed.hash || ''}`;
  } catch {
    return raw;
  }
}

function escapeRegex(value: string): string {
  return value.replace(/[|\\{}()[\]^$+?.]/g, '\\$&');
}

export function matchesGlob(value: string, pattern: string): boolean {
  let regexSource = escapeRegex(pattern);
  // Simple `:param` support for route patterns like /projects/:id.
  regexSource = regexSource.replace(/\/:([A-Za-z0-9_]+)/g, '/[^/]+');
  // Allow `*` to match across path segments; useful for /app/* and /app/**.
  regexSource = regexSource.replace(/\*/g, '.*');
  try {
    return new RegExp(`^${regexSource}$`).test(value);
  } catch {
    return value === pattern;
  }
}

export function matchesRoutePattern(routeKey: string, pattern: string): boolean {
  const normalizedPattern = getRouteKey(pattern);
  return matchesGlob(routeKey, normalizedPattern);
}

export function isUrlAllowed(
  url: string,
  includeUrls: string[] = [],
  excludeUrls: string[] = []
): boolean {
  if (!url || url === 'about:blank') {
    return false;
  }

  const candidates = new Set<string>();
  candidates.add(url);
  candidates.add(getRouteKey(url));

  try {
    candidates.add(normalizeUrl(url, true));
    candidates.add(normalizeUrl(url, false));
  } catch {
    // Ignore malformed URLs.
  }

  const matchesAny = (patterns: string[]) =>
    patterns.some((pattern) =>
      Array.from(candidates).some((candidate) => matchesGlob(candidate, pattern))
    );

  if (excludeUrls.length > 0 && matchesAny(excludeUrls)) {
    return false;
  }
  if (includeUrls.length > 0 && !matchesAny(includeUrls)) {
    return false;
  }
  return true;
}

export function loadRouteManifest(manifestPath: string): string[] {
  if (!manifestPath || !manifestPath.trim()) {
    return [];
  }
  const resolved = path.resolve(process.cwd(), manifestPath);
  const content = fs.readFileSync(resolved, 'utf-8').trim();
  if (!content) {
    return [];
  }

  if (content.startsWith('[') || content.startsWith('{')) {
    const parsed = JSON.parse(content);
    if (Array.isArray(parsed)) {
      return parsed.map((item) => String(item)).filter(Boolean);
    }
    if (parsed && typeof parsed === 'object' && Array.isArray((parsed as any).routes)) {
      return (parsed as any).routes.map((item: unknown) => String(item)).filter(Boolean);
    }
  }

  return content
    .split(/[\n,]/)
    .map((item) => item.trim())
    .filter((item) => item && !item.startsWith('#'));
}

export function findUnvisitedRoutes(pages: PageData[], expectedRoutes: string[] = []): string[] {
  if (!expectedRoutes.length) {
    return [];
  }
  const visitedKeys = pages.map((page) => getRouteKey(page.normalizedUrl || page.url));
  return expectedRoutes.filter((expected) => {
    const patternKey = getRouteKey(expected);
    return !visitedKeys.some((visited) => matchesGlob(visited, patternKey));
  });
}
