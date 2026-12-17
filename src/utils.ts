export function isHashRoute(hash: string): boolean {
  return /^#!?\//.test(hash);
}

export function normalizeUrl(url: string, stripParams: boolean = true): string {
  try {
    const urlObj = new URL(url);

    // Treat directory index URLs and their directory root as the same page.
    if (/\/index\.html?$/i.test(urlObj.pathname)) {
      urlObj.pathname = urlObj.pathname.replace(/index\.html?$/i, '');
    }

    if (stripParams) {
      urlObj.search = '';
    }

    // Hash-router routes (e.g. /#/dashboard, /#!/settings) identify distinct pages.
    // Ordinary anchor fragments (e.g. /docs#install) do not.
    if (isHashRoute(urlObj.hash)) {
      if (stripParams) {
        const queryIndex = urlObj.hash.indexOf('?');
        if (queryIndex !== -1) {
          urlObj.hash = urlObj.hash.slice(0, queryIndex);
        }
      }
    } else {
      urlObj.hash = '';
    }

    return urlObj.toString();
  } catch {
    return url;
  }
}

export function getUrlHash(url: string): string {
  return Buffer.from(url).toString('base64').replace(/[^a-z0-9]/gi, '').substring(0, 16);
}

export function interpolateColor(value: number): string {
  const clamped = Math.max(0, Math.min(1, value));

  if (clamped < 0.5) {
    const t = clamped * 2;
    const r = Math.round(0);
    const g = Math.round(255 * t);
    const b = Math.round(255 * (1 - t));
    return `rgba(${r},${g},${b},0.7)`;
  } else {
    const t = (clamped - 0.5) * 2;
    const r = Math.round(255 * t);
    const g = Math.round(255 * (1 - t));
    const b = 0;
    return `rgba(${r},${g},${b},0.7)`;
  }
}
