#!/usr/bin/env node
import { readFileSync, realpathSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

export const DEFAULT_CATALOG_URL = 'https://fly-pluche.github.io/agent-bubbles/catalog.json';
export const SUPPORTED_FORMATS = Object.freeze(['table', 'json', 'alfred', 'fzf']);

const VALID_MODES = new Set(['dark', 'light']);

function sanitizeSingleLine(value) {
  return String(value ?? '')
    .replace(/[\t\r\n\x00-\x1f\x7f]+/g, ' ')
    .replace(/ {2,}/g, ' ')
    .trim();
}

function validateCatalogUrl(rawUrl) {
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new TypeError(`Invalid catalog URL: "${rawUrl}"`);
  }
  const isHttps = parsed.protocol === 'https:';
  const isLocalHttp =
    parsed.protocol === 'http:' &&
    ['localhost', '127.0.0.1', '[::1]'].includes(parsed.hostname.toLowerCase());
  if (!isHttps && !isLocalHttp) {
    throw new RangeError(
      `Unsupported catalog URL protocol "${parsed.protocol}". Expected https:// (or local http://127.0.0.1 / http://localhost).`,
    );
  }
  return parsed.href;
}

/**
 * Resolve the effective WCAG contrast metrics for a catalog theme entry.
 * When `mode` is provided ('dark' or 'light'), reads `accessibility[mode]`;
 * otherwise reads the theme's primary preview mode (`accessibility[theme.mode]`),
 * falling back cleanly to the overall `accessibility` summary.
 */
export function resolveThemeContrast(theme, mode) {
  const a11y = theme?.accessibility;
  const preferredMode =
    mode === 'dark' || mode === 'light'
      ? mode
      : (theme?.mode === 'light' || theme?.mode === 'dark' ? theme.mode : null);
  const bucket = (preferredMode && a11y?.[preferredMode]) || a11y || {};
  const minRatio = Number.isFinite(Number(bucket.minRatio)) ? Number(bucket.minRatio) : 0;
  const grade = typeof bucket.grade === 'string' && bucket.grade ? bucket.grade : 'N/A';
  return {
    mode: preferredMode || 'auto',
    minRatio,
    grade,
    passed: Boolean(bucket.passed ?? a11y?.passed),
  };
}

/**
 * Pure filter over catalog theme entries by search query, category, mode, and minimum WCAG contrast.
 *
 * @param {Array<object>} themes
 * @param {object} [filters]
 * @param {string} [filters.search]
 * @param {string} [filters.category]
 * @param {number|string} [filters.minContrast]
 * @param {'dark'|'light'} [filters.mode]
 */
export function filterCatalogThemes(themes, filters = {}) {
  if (!Array.isArray(themes)) {
    throw new TypeError('Expected catalog themes to be an array.');
  }

  let normalizedMode = null;
  if (filters.mode !== undefined && filters.mode !== null && String(filters.mode).trim() !== '') {
    normalizedMode = String(filters.mode).trim().toLowerCase();
    if (!VALID_MODES.has(normalizedMode)) {
      throw new RangeError(`Invalid mode "${filters.mode}". Expected "dark" or "light".`);
    }
  }

  let minContrast = null;
  if (
    filters.minContrast !== undefined &&
    filters.minContrast !== null &&
    String(filters.minContrast).trim() !== ''
  ) {
    minContrast = Number(filters.minContrast);
    if (!Number.isFinite(minContrast) || minContrast < 0 || minContrast > 21) {
      throw new RangeError(`Invalid minContrast "${filters.minContrast}". Expected a number between 0 and 21.`);
    }
  }

  const categorySet =
    typeof filters.category === 'string' && filters.category.trim()
      ? new Set(
          filters.category
            .split(',')
            .map(part => part.trim().toLowerCase())
            .filter(Boolean),
        )
      : null;

  const queryTokens =
    typeof filters.search === 'string' && filters.search.trim()
      ? filters.search.trim().toLowerCase().split(/\s+/).filter(Boolean)
      : [];

  return themes.filter(theme => {
    if (!theme || typeof theme !== 'object') return false;

    if (normalizedMode && String(theme.mode || '').toLowerCase() !== normalizedMode) {
      return false;
    }

    if (categorySet) {
      const cat = String(theme.category || '').toLowerCase();
      if (!categorySet.has(cat)) return false;
    }

    if (minContrast !== null) {
      const { minRatio } = resolveThemeContrast(theme, normalizedMode);
      if (minRatio < minContrast) return false;
    }

    if (queryTokens.length > 0) {
      const haystack = [
        theme.slug,
        theme.id,
        theme.title,
        theme.titleZh,
        theme.description,
        theme.category,
        theme.author,
        theme.persona,
        theme.mode,
        ...(Array.isArray(theme.tags) ? theme.tags : []),
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();

      for (const token of queryTokens) {
        if (!haystack.includes(token)) return false;
      }
    }

    return true;
  });
}

/**
 * Convert catalog themes into Alfred Script Filter item objects (also consumable by Raycast scripts).
 */
export function formatAlfredItems(themes, { mode } = {}) {
  if (!Array.isArray(themes)) {
    throw new TypeError('Expected themes to be an array.');
  }
  return themes.map(theme => {
    const slug = sanitizeSingleLine(theme.slug || theme.id || 'theme');
    const title = sanitizeSingleLine(theme.title || slug);
    const category = sanitizeSingleLine(theme.category || 'theme');
    const themeMode = sanitizeSingleLine(theme.mode || 'dark');
    const description = sanitizeSingleLine(theme.description || '');
    const contrast = resolveThemeContrast(theme, mode);
    const cli = sanitizeSingleLine(theme.snippets?.cli || `npx agent-bubbles apply ${slug}`);
    const webComponent = sanitizeSingleLine(
      theme.snippets?.webComponent || `<agent-bubbles-chat preset="${slug}"></agent-bubbles-chat>`,
    );
    const tryUrl = sanitizeSingleLine(theme.urls?.try || '');
    const studioUrl = sanitizeSingleLine(theme.urls?.studio || '');
    const recipeUrl = sanitizeSingleLine(theme.urls?.recipe || '');
    const tags = Array.isArray(theme.tags) ? theme.tags.map(sanitizeSingleLine).join(' ') : '';

    const ratioBadge = `WCAG ${contrast.grade} ${contrast.minRatio.toFixed(2)}:1`;
    const subtitle = `[${category} · ${themeMode} · ${ratioBadge}] ${description}`.trim();

    return {
      uid: slug,
      title,
      subtitle,
      arg: cli,
      autocomplete: slug,
      match: sanitizeSingleLine([slug, title, theme.titleZh, category, themeMode, tags, description].join(' ')),
      ...(tryUrl ? { quicklookurl: tryUrl } : {}),
      text: {
        copy: cli,
        largetype: `${title} (${ratioBadge})\n${cli}`,
      },
      mods: {
        cmd: {
          valid: Boolean(tryUrl),
          arg: tryUrl || cli,
          subtitle: tryUrl ? `Open live Try preview: ${tryUrl}` : 'No preview URL available',
        },
        alt: {
          valid: true,
          arg: webComponent,
          subtitle: `Copy Web Component snippet: ${webComponent}`,
        },
      },
      variables: {
        slug,
        mode: themeMode,
        category,
        contrastGrade: contrast.grade,
        contrastMinRatio: contrast.minRatio.toFixed(2),
        ...(recipeUrl ? { recipeUrl } : {}),
        ...(studioUrl ? { studioUrl } : {}),
      },
    };
  });
}

/**
 * Wrap Alfred items into the top-level Alfred Script Filter JSON payload.
 */
export function formatAlfredPayload(themes, options = {}) {
  return {
    items: formatAlfredItems(themes, options),
  };
}

/**
 * Convert catalog themes into tab-delimited lines suitable for terminal `fzf` pipelines:
 * `<slug>\t<title>\t<category>\t<mode> WCAG <grade> <ratio>:1\t<cli>\t<tryUrl>`
 */
export function formatFzfLines(themes, { mode } = {}) {
  if (!Array.isArray(themes)) {
    throw new TypeError('Expected themes to be an array.');
  }
  return themes.map(theme => {
    const slug = sanitizeSingleLine(theme.slug || theme.id || 'theme');
    const title = sanitizeSingleLine(theme.title || slug);
    const category = sanitizeSingleLine(theme.category || 'theme');
    const themeMode = sanitizeSingleLine(theme.mode || 'dark');
    const contrast = resolveThemeContrast(theme, mode);
    const cli = sanitizeSingleLine(theme.snippets?.cli || `npx agent-bubbles apply ${slug}`);
    const tryUrl = sanitizeSingleLine(theme.urls?.try || '');
    const badge = `${themeMode} WCAG ${contrast.grade} ${contrast.minRatio.toFixed(2)}:1`;
    return [slug, title, category, badge, cli, tryUrl].join('\t');
  });
}

/**
 * Format catalog themes as an aligned human-readable terminal table.
 */
export function formatTable(themes, { mode } = {}) {
  if (!Array.isArray(themes)) {
    throw new TypeError('Expected themes to be an array.');
  }
  if (themes.length === 0) {
    return 'No matching themes found.';
  }

  const rows = themes.map(theme => {
    const slug = sanitizeSingleLine(theme.slug || theme.id || 'theme');
    const title = sanitizeSingleLine(theme.title || slug);
    const category = sanitizeSingleLine(theme.category || 'theme');
    const themeMode = sanitizeSingleLine(theme.mode || 'dark');
    const contrast = resolveThemeContrast(theme, mode);
    const wcag = `${contrast.grade} ${contrast.minRatio.toFixed(2)}:1`;
    const cli = sanitizeSingleLine(theme.snippets?.cli || `npx agent-bubbles apply ${slug}`);
    return [slug, title, category, themeMode, wcag, cli];
  });

  const headers = ['SLUG', 'TITLE', 'CATEGORY', 'MODE', 'WCAG', 'CLI'];
  const widths = headers.map((header, idx) =>
    Math.max(header.length, ...rows.map(row => row[idx].length)),
  );
  const formatRow = cols => cols.map((col, idx) => col.padEnd(widths[idx])).join('  ').trimEnd();

  return [
    formatRow(headers),
    formatRow(widths.map(w => '-'.repeat(w))),
    ...rows.map(formatRow),
  ].join('\n');
}

/**
 * Load a catalog JSON payload from a local file or remote URL.
 */
export async function loadCatalog({
  file,
  url,
  fetchImpl = globalThis.fetch,
  timeoutMs = 10_000,
} = {}) {
  if (file && url) {
    throw new TypeError('Specify either --file or --url, not both.');
  }

  let rawText;
  let source;

  if (file) {
    const absPath = resolve(file);
    rawText = readFileSync(absPath, 'utf8');
    source = absPath;
  } else {
    const targetUrl = validateCatalogUrl(url || DEFAULT_CATALOG_URL);
    if (typeof fetchImpl !== 'function') {
      throw new Error('Global fetch is unavailable in this runtime.');
    }
    const response = await fetchImpl(targetUrl, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!response.ok) {
      throw new Error(`Failed to fetch catalog (${response.status} ${response.statusText}) from ${targetUrl}`);
    }
    rawText = await response.text();
    source = targetUrl;
  }

  let catalog;
  try {
    catalog = JSON.parse(rawText);
  } catch (error) {
    throw new SyntaxError(`Invalid JSON in catalog from ${source}: ${error.message}`);
  }

  if (!catalog || typeof catalog !== 'object' || !Array.isArray(catalog.themes)) {
    throw new TypeError(`Invalid catalog schema from ${source}: expected an object with a "themes" array.`);
  }

  return { source, catalog };
}

function printHelp() {
  console.log([
    'Usage: node examples/catalog-api-consumer/index.mjs [options]',
    '',
    'Browse, filter, and format the Agent Bubbles catalog.json theme API for terminals,',
    'JSON pipelines, Alfred Script Filters, Raycast, and fzf launchers.',
    '',
    'Options:',
    '  --file <path>              Read a local catalog.json file (offline)',
    `  --url <https://...>        Fetch remote catalog.json (default: ${DEFAULT_CATALOG_URL})`,
    '  --search <query>           Case-insensitive search across slug, title, tags, description',
    '  --category <cat>           Filter by category (e.g. classics, featured, preset; comma-separated)',
    '  --min-contrast <num>       Minimum WCAG contrast ratio (e.g. 7 for AAA only, 4.5 for AA+)',
    '  --mode <dark|light>        Filter by theme preview mode & evaluate contrast in that mode',
    `  --format <fmt>             Output format: ${SUPPORTED_FORMATS.join(' | ')} (default: table)`,
    '  -h, --help                 Show this help message',
    '',
    'Examples:',
    '  node examples/catalog-api-consumer/index.mjs --search catppuccin --format table',
    '  node examples/catalog-api-consumer/index.mjs --file dist-studio/catalog.json --min-contrast 7 --format json',
    '  node examples/catalog-api-consumer/index.mjs --file dist-studio/catalog.json --format alfred',
    '  node examples/catalog-api-consumer/index.mjs --file dist-studio/catalog.json --format fzf | fzf --delimiter="\\t" --with-nth=1..4',
  ].join('\n'));
}

export async function runCli(argv = process.argv.slice(2)) {
  const { values } = parseArgs({
    args: argv,
    allowPositionals: false,
    options: {
      file: { type: 'string' },
      url: { type: 'string' },
      search: { type: 'string' },
      category: { type: 'string' },
      'min-contrast': { type: 'string' },
      mode: { type: 'string' },
      format: { type: 'string', default: 'table' },
      help: { type: 'boolean', short: 'h', default: false },
    },
  });

  if (values.help) {
    printHelp();
    return 0;
  }

  const format = String(values.format || 'table').trim().toLowerCase();
  if (!SUPPORTED_FORMATS.includes(format)) {
    throw new RangeError(`Unsupported --format "${values.format}". Expected one of: ${SUPPORTED_FORMATS.join(', ')}.`);
  }

  const { source, catalog } = await loadCatalog({
    file: values.file,
    url: values.url,
  });

  const filters = {
    ...(values.search !== undefined && { search: values.search }),
    ...(values.category !== undefined && { category: values.category }),
    ...(values['min-contrast'] !== undefined && { minContrast: Number(values['min-contrast']) }),
    ...(values.mode !== undefined && { mode: values.mode }),
  };

  const matched = filterCatalogThemes(catalog.themes, filters);
  const modeOpt = values.mode ? String(values.mode).trim().toLowerCase() : undefined;

  if (format === 'json') {
    console.log(
      JSON.stringify(
        {
          source,
          schemaVersion: catalog.schemaVersion ?? 1,
          version: catalog.version ?? null,
          total: catalog.themes.length,
          count: matched.length,
          filters,
          themes: matched,
        },
        null,
        2,
      ),
    );
  } else if (format === 'alfred') {
    console.log(JSON.stringify(formatAlfredPayload(matched, { mode: modeOpt }), null, 2));
  } else if (format === 'fzf') {
    const lines = formatFzfLines(matched, { mode: modeOpt });
    if (lines.length > 0) {
      console.log(lines.join('\n'));
    }
  } else {
    console.log(formatTable(matched, { mode: modeOpt }));
  }

  return 0;
}

function isExecutedDirectly() {
  if (!process.argv[1]) return false;
  try {
    return realpathSync(resolve(process.argv[1])) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return resolve(process.argv[1]) === fileURLToPath(import.meta.url);
  }
}

if (isExecutedDirectly()) {
  try {
    process.exitCode = await runCli(process.argv.slice(2));
  } catch (error) {
    console.error(`Error: ${error?.message || String(error)}`);
    process.exitCode = 1;
  }
}
