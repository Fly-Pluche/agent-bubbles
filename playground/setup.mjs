import { getHost } from '../src/adapters/hosts.mjs';
import { shellQuote } from '../src/core/cli-flags.mjs';
import { diffRecipes } from '../src/core/diff.mjs';
import { normalizeRecipe } from '../src/core/recipe.mjs';
import { BUILTIN_PRESETS } from '../src/presets/index.mjs';
import { THEME_PAGES } from './theme-pages.mjs';

const desktops = ['antigravity', 'codex', 'dsh'];
const platforms = ['darwin', 'win32', 'linux'];
const SHA256_HEX_RE = /^[0-9a-f]{64}$/i;

const KNOWN_CATALOG_SLUGS = new Map();
for (const page of THEME_PAGES) {
  KNOWN_CATALOG_SLUGS.set(page.slug, page.slug);
  KNOWN_CATALOG_SLUGS.set(page.id, page.slug);
}
for (const presetId of Object.keys(BUILTIN_PRESETS)) {
  if (!KNOWN_CATALOG_SLUGS.has(presetId)) KNOWN_CATALOG_SLUGS.set(presetId, presetId);
}

function isValidSha256(value) {
  return typeof value === 'string' && SHA256_HEX_RE.test(value.trim());
}

/**
 * Inspect a backup snapshot entry for Wave 16 SHA-256 checksum verification metadata.
 * Gracefully degrades to `'legacy'` when snapshots carry no checksum fields.
 */
export function resolveBackupIntegrity(backup) {
  const totalFallback = Number.isFinite(backup?.fileCount) ? backup.fileCount : null;
  if (!backup || typeof backup !== 'object') {
    return { status: 'legacy', verifiedCount: 0, totalCount: null, digestPreview: null };
  }

  const checksums = backup.checksums;
  if (checksums && typeof checksums === 'object') {
    const verified = Number.isFinite(checksums.verified) ? checksums.verified : null;
    const unverified = Number.isFinite(checksums.unverified) ? checksums.unverified : null;
    const total = Number.isFinite(checksums.total) ? checksums.total : totalFallback;
    if (checksums.status === 'verified' || (verified !== null && verified > 0 && unverified === 0)) {
      return {
        status: 'verified',
        verifiedCount: verified ?? total,
        totalCount: total,
        digestPreview: isValidSha256(backup.sha256) ? backup.sha256.trim().slice(0, 8).toLowerCase() : null,
      };
    }
    if (checksums.status === 'partial' || (verified !== null && verified > 0 && unverified !== null && unverified > 0)) {
      return { status: 'partial', verifiedCount: verified, totalCount: total, digestPreview: null };
    }
    return { status: 'legacy', verifiedCount: 0, totalCount: total, digestPreview: null };
  }

  if (
    backup.sha256Verified === true ||
    backup.checksumVerified === true ||
    backup.integrity === 'verified' ||
    backup.integrity === 'sha256'
  ) {
    return {
      status: 'verified',
      verifiedCount: totalFallback,
      totalCount: totalFallback,
      digestPreview: isValidSha256(backup.sha256) ? backup.sha256.trim().slice(0, 8).toLowerCase() : null,
    };
  }

  if (isValidSha256(backup.sha256)) {
    return {
      status: 'verified',
      verifiedCount: totalFallback,
      totalCount: totalFallback,
      digestPreview: backup.sha256.trim().slice(0, 8).toLowerCase(),
    };
  }

  if (Array.isArray(backup.files) && backup.files.length > 0) {
    let verifiedCount = 0;
    let firstDigest = null;
    for (const file of backup.files) {
      if (isValidSha256(file?.sha256)) {
        verifiedCount++;
        if (!firstDigest) firstDigest = file.sha256.trim().slice(0, 8).toLowerCase();
      }
    }
    if (verifiedCount === backup.files.length) {
      return { status: 'verified', verifiedCount, totalCount: backup.files.length, digestPreview: firstDigest };
    }
    if (verifiedCount > 0) {
      return { status: 'partial', verifiedCount, totalCount: backup.files.length, digestPreview: firstDigest };
    }
    return { status: 'legacy', verifiedCount: 0, totalCount: backup.files.length, digestPreview: null };
  }

  return { status: 'legacy', verifiedCount: 0, totalCount: totalFallback, digestPreview: null };
}

function visualLayersSignature(normalized) {
  return JSON.stringify([
    normalized.surface,
    normalized.backdrop,
    normalized.typingFx,
    normalized.ornaments,
    normalized.mascot,
  ]);
}

/**
 * Resolve an allowlisted catalog or built-in preset slug for Desktop CDP CLI Apply (`npx agent-bubbles apply <slug> --dry-run`).
 * Returns `null` for custom recipes so callers cleanly fall back to `npx agent-bubbles apply recipe.json --dry-run`.
 */
export function resolveCatalogSlug({ recipe, slug } = {}) {
  if (typeof slug === 'string' && slug.trim()) {
    const matched = KNOWN_CATALOG_SLUGS.get(slug.trim());
    if (matched) return matched;
  }
  if (recipe && typeof recipe === 'object') {
    const metaId = typeof recipe.meta?.id === 'string' ? recipe.meta.id.trim() : '';
    if (metaId && KNOWN_CATALOG_SLUGS.has(metaId)) {
      return KNOWN_CATALOG_SLUGS.get(metaId);
    }
    try {
      const normalized = normalizeRecipe(recipe, { strict: false });
      const stockPreset = normalizeRecipe({ basePreset: normalized.basePreset }, { strict: false });
      if (
        KNOWN_CATALOG_SLUGS.has(normalized.basePreset) &&
        visualLayersSignature(normalized) === visualLayersSignature(stockPreset)
      ) {
        return KNOWN_CATALOG_SLUGS.get(normalized.basePreset);
      }
    } catch {
      // Fall back to custom recipe.json
    }
  }
  return null;
}

/**
 * Build a safe, shell-injection-free 1-click Desktop CDP CLI Apply command.
 * Includes `--dry-run` by default so pasting previews changes without mutating desktop config until the user removes `--dry-run`.
 * Uses `npx agent-bubbles apply <slug> --dry-run` for active catalog/preset themes, or
 * `npx agent-bubbles apply recipe.json --dry-run` for custom recipes.
 */
export function buildQuickCliApplyCommand({ recipe, slug, target = 'antigravity', dryRun = true } = {}) {
  if (target !== undefined && !desktops.includes(target)) {
    throw new TypeError('Unknown desktop target.');
  }
  const activeSlug = resolveCatalogSlug({ recipe, slug });
  const ref = activeSlug || 'recipe.json';
  const suffix = target && target !== 'antigravity' ? ` --target ${target}` : '';
  const previewFlag = dryRun ? ' --dry-run' : '';
  return {
    command: `npx agent-bubbles apply ${ref}${suffix}${previewFlag}`,
    slug: activeSlug,
    isCustom: !activeSlug,
  };
}

const DIFF_LAYER_LABELS = {
  core: ['Core', '基础'],
  surface: ['Surface', '气泡表面'],
  backdrop: ['Backdrop', '背景氛围'],
  typingFx: ['Typing FX', '打字特效'],
  ornaments: ['Ornaments', '装饰挂件'],
  mascot: ['Mascot', '宠物形象'],
  models: ['Models', '模型路由'],
  policy: ['Policy', '策略范围'],
};

const PLATFORM_NAMES = {
  darwin: 'macOS',
  win32: 'Windows',
  linux: 'Linux',
};

function formatSnapshotTimestamp(iso) {
  if (typeof iso !== 'string' || !iso) return '';
  const parsed = Date.parse(iso);
  if (Number.isNaN(parsed)) return '';
  const d = new Date(parsed);
  const pad = n => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())} UTC`;
}

function formatSnapshotLabel(item, t) {
  const count = Number.isFinite(item?.fileCount) ? item.fileCount : 0;
  const filesText = t(
    `${count} file${count === 1 ? '' : 's'}`,
    `${count} 个文件`,
  );
  const stamp = formatSnapshotTimestamp(item?.createdAt);
  return [item?.id || 'latest', filesText, stamp].filter(Boolean).join(' · ');
}

function formatDiffLeafValue(value, t) {
  if (typeof value === 'string' && value.startsWith('data:image/')) {
    return t('[image]', '[图片]');
  }
  const raw = JSON.stringify(value);
  if (raw === undefined) return 'undefined';
  return raw.length > 48 ? raw.slice(0, 45) + '…' : raw;
}

function validPort(value) {
  return value === '' || (/^\d{1,5}$/.test(value) && +value > 0 && +value <= 65535);
}

// No recipe values go into a shell. Both actions use the same explicit endpoint.
export function setupCommands({ target, platform, port = '', appPath = '', connect = false }) {
  if (!desktops.includes(target) || !platforms.includes(platform)) throw new TypeError('Unknown desktop or platform.');
  const windows = platform === 'win32';
  if (!validPort(port)) return { error: 'port' };
  const path = connect ? '' : appPath.trim();
  const needsPath = !connect && platform !== 'darwin' && target !== 'antigravity';
  const validPath = path ? !/[\x00-\x1f\x7f]/.test(appPath) &&
    (windows ? /^[a-z]:[\\/]/i.test(path) && !path.includes('"') : path.startsWith('/')) : !needsPath;
  const endpoint = port || (!connect && getHost(target).defaultPort);
  const args = '--target ' + target + (endpoint ? ' --port ' + Number(endpoint) : '');
  const base = 'node bin/cli.mjs ';
  return {
    apply: validPath ? base + (connect ? 'inject ' : 'launch ') + args + ' --recipe recipe.json' +
      (path ? ' --app-path ' + shellQuote(path, windows) : '') : '',
    clean: base + 'clean-inject ' + args,
    error: validPath ? null : 'path',
  };
}

function detectPlatform() {
  const os = navigator.userAgentData?.platform || navigator.platform;
  return /mac/i.test(os) ? 'darwin' : /win/i.test(os) ? 'win32' : 'linux';
}

const MAX_BUNDLE_UPLOAD_BYTES = 512 * 1024;
const BUNDLE_DOWNLOAD_NAME = 'agent-bubbles-desktop.ab-bundle.json';

function downloadJsonFile(payload, filename) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2) + '\n'], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function downloadRecipe(recipe) {
  downloadJsonFile(recipe, 'recipe.json');
}

function el(tag, attrs = null, ...children) {
  const node = document.createElement(tag);
  if (attrs) {
    for (const [key, value] of Object.entries(attrs)) {
      if (value === undefined || value === null || value === false) continue;
      if (key === 'className') node.className = value;
      else if (key === 'hidden') node.hidden = Boolean(value);
      else if (key === 'disabled') node.disabled = Boolean(value);
      else if (key === 'open') node.open = Boolean(value);
      else if (key === 'text') node.textContent = value;
      else node.setAttribute(key, value === true ? '' : String(value));
    }
  }
  for (const child of children) {
    if (child === undefined || child === null || child === false) continue;
    node.append(typeof child === 'string' ? document.createTextNode(child) : child);
  }
  return node;
}

function detectDomCatalogSlug() {
  if (typeof document === 'undefined') return null;
  const customBadge = document.getElementById('custom');
  if (customBadge && !customBadge.hidden) return null;
  const activeCard = document.querySelector('#featured-strip .swatch[aria-pressed="true"]');
  const featuredId = activeCard?.dataset?.featured;
  if (featuredId && KNOWN_CATALOG_SLUGS.has(featuredId)) {
    return KNOWN_CATALOG_SLUGS.get(featuredId);
  }
  return null;
}

export function openSetup({ recipe, slug, lang = 'en', target, online = true, port = '', studioInfo } = {}) {
  const snapshot = normalizeRecipe(recipe, { strict: true });
  const activeCatalogSlug = resolveCatalogSlug({ recipe, slug }) || detectDomCatalogSlug();
  const token = document.querySelector('meta[name="ab-studio-token"]')?.content;
  const local = online === false && Boolean(token);
  const system = local && document.querySelector('meta[name="ab-platform"]')?.content;
  const installedApps = local && studioInfo?.installedApps && typeof studioInfo.installedApps === 'object'
    ? studioInfo.installedApps
    : null;
  let savedRecipes = local && studioInfo?.savedRecipes && typeof studioInfo.savedRecipes === 'object'
    ? studioInfo.savedRecipes
    : null;
  let backups = local && Array.isArray(studioInfo?.backups) ? [...studioInfo.backups] : [];
  let selectedBackupId = backups[0]?.id ?? '';
  let pendingImportBundle = null;
  let quickCopyTimer = null;
  const zh = lang.startsWith('zh');
  const t = (en, cn) => zh ? cn : en;
  const previous = document.getElementById('ab-setup');
  if (previous?.open) return previous;
  previous?.remove();

  const dialog = document.createElement('dialog');
  dialog.id = 'ab-setup';
  dialog.lang = lang;
  dialog.setAttribute('aria-labelledby', 'setup-title');

  const header = el('header', null,
    el('h2', { id: 'setup-title', text: t('Try on desktop', '在电脑上试用') }),
    el('button', { type: 'button', id: 'setup-close', text: t('Close', '关闭') }),
  );
  const intro = el('p', {
    text: local
      ? t('Open a chat with local debugging enabled. Apply to matching windows now, or remove this temporary theme.', '打开已启用本机调试的聊天窗口，即可临时应用主题或还原。')
      : t('This page only prepares the file and commands. Run them on your own computer.', '此页面只准备配方和命令。请在自己的电脑上执行。'),
  });
  const topFields = el('div', { className: 'setup-fields' },
    el('label', null, t('Desktop app', '桌面应用'), el('select', { id: 'setup-target' })),
    el('label', null, t('Debug port', '调试端口'), el('input', {
      id: 'setup-port',
      dir: 'ltr',
      inputmode: 'numeric',
      autocomplete: 'off',
      'aria-describedby': 'setup-port-error',
    })),
  );
  const portError = el('p', {
    id: 'setup-port-error',
    role: 'alert',
    hidden: true,
    text: t('Use a port from 1 to 65535, or leave it blank.', '端口请填 1 到 65535，或留空自动查找。'),
  });
  dialog.append(header, intro, topFields, portError);

  if (local && installedApps) {
    dialog.append(el('div', { id: 'setup-detected-apps', className: 'setup-apps', 'aria-live': 'polite' }));
  }

  if (local) {
    const diffPanel = el('section', { id: 'setup-diff-panel', className: 'setup-diff', hidden: true },
      el('div', { className: 'setup-diff-head' },
        el('span', { id: 'setup-diff-badge', className: 'setup-diff-badge' }),
        el('span', { id: 'setup-diff-summary', className: 'setup-diff-summary' }),
      ),
      el('details', { id: 'setup-diff-details', className: 'setup-diff-details', hidden: true },
        el('summary', { id: 'setup-diff-toggle', text: t('View changes', '查看变更明细') }),
        el('ul', { id: 'setup-diff-list', className: 'setup-diff-list' }),
      ),
    );
    const actionRow = el('div', { className: 'setup-row' },
      el('button', { type: 'button', id: 'setup-apply', className: 'setup-primary', text: t('Apply temporarily', '临时应用') }),
      el('button', { type: 'button', id: 'setup-clean', text: t('Remove temporary theme', '移除临时主题') }),
    );
    const launchPanel = el('section', { id: 'setup-launch-panel', hidden: true },
      el('p', {
        id: 'setup-launch-help',
        text: t('App closed? Start the default installation with local debugging, or reuse a connected window. This never closes an app or enables auto-start.', '应用还没打开？可从默认路径启用本机调试并启动应用，或复用已连接的窗口。不会关闭现有应用，也不会设置开机自启。'),
      }),
      el('button', {
        type: 'button',
        id: 'setup-launch',
        'aria-describedby': 'setup-launch-help',
        text: t('Launch & apply', '启动并临时应用'),
      }),
    );
    const backupPanel = el('section', { id: 'setup-backup-panel', className: 'setup-backup' },
      el('div', { className: 'setup-backup-head' },
        el('div', { className: 'setup-backup-title-row' },
          el('label', { for: 'setup-backup-select', text: t('Backup snapshot', '备份快照') }),
          el('span', { id: 'setup-backup-integrity', className: 'setup-backup-integrity', hidden: true }),
        ),
        el('span', { id: 'setup-backup-info' }),
      ),
      el('select', { id: 'setup-backup-select', disabled: true }),
      el('div', { className: 'setup-row' },
        el('button', { type: 'button', id: 'setup-backup', text: t('Create backup', '立即备份') }),
        el('button', { type: 'button', id: 'setup-restore', disabled: true, text: t('Restore snapshot', '恢复所选备份') }),
      ),
    );
    const bundlePanel = el('section', { id: 'setup-bundle-panel', className: 'setup-bundle' },
      el('div', { className: 'setup-bundle-head' },
        el('span', { id: 'setup-bundle-title', className: 'setup-bundle-title', text: t('Portable setup bundle', '跨机迁移包') }),
        el('span', { id: 'setup-bundle-note', text: t('Privacy-first · strips inline images by default.', '默认剥离内联图片，含 SHA-256 完整性校验。') }),
      ),
      el('div', { className: 'setup-row' },
        el('button', { type: 'button', id: 'setup-export-bundle', text: t('Export Setup Bundle', '导出跨机迁移包') }),
        el('label', { id: 'setup-import-label', className: 'setup-file-btn' },
          el('span', { className: 'setup-file-label', text: t('Import Bundle', '导入迁移包') }),
          el('input', {
            type: 'file',
            id: 'setup-import-bundle',
            className: 'setup-file-input',
            accept: '.ab-bundle.json,.json,application/json',
          }),
        ),
        el('button', {
          type: 'button',
          id: 'setup-confirm-import',
          className: 'setup-primary',
          disabled: true,
          text: t('Confirm Import (Auto-Backup)', '确认导入（自动备份）'),
        }),
      ),
      el('div', { id: 'setup-bundle-preview', className: 'setup-bundle-preview', hidden: true, 'aria-live': 'polite' }),
      el('p', { id: 'setup-bundle-receipt', role: 'status', hidden: true }),
    );
    const doctorPanel = el('section', { id: 'setup-doctor-panel', className: 'setup-doctor' },
      el('div', { className: 'setup-row setup-doctor-bar' },
        el('button', { type: 'button', id: 'setup-diagnose', text: t('Diagnose', '诊断连接') }),
        el('span', { id: 'setup-doctor-status', text: t('Check app status, CDP port, and OS fix hints.', '检查本机客户端、CDP 端口与修复建议。') }),
      ),
      el('details', { id: 'setup-doctor-details', className: 'setup-doctor-details', hidden: true },
        el('summary', { id: 'setup-doctor-summary', text: t('Diagnostics', '诊断详情') }),
        el('div', { id: 'setup-doctor-output', className: 'setup-doctor-output', 'aria-live': 'polite' }),
        el('p', { id: 'setup-doctor-copy-note', role: 'status', hidden: true }),
      ),
    );
    const receipt = el('p', { id: 'setup-receipt', role: 'status', hidden: true });
    dialog.append(diffPanel, actionRow, launchPanel, backupPanel, bundlePanel, doctorPanel, receipt);
  }

  const quickCliPanel = el('section', { id: 'setup-quick-cli-panel', className: 'setup-quick-cli' },
    el('div', { className: 'setup-quick-cli-head' },
      el('span', { id: 'setup-quick-cli-title', className: 'setup-quick-cli-title', text: t('Desktop CDP CLI Apply', '桌面端 CDP 应用（CLI）') }),
      el('span', { id: 'setup-quick-cli-badge', className: 'setup-quick-cli-badge' }),
    ),
    el('p', { id: 'setup-quick-cli-hint', className: 'setup-quick-cli-hint' }),
    el('div', { className: 'setup-snippet setup-quick-cli-snippet' },
      el('code', { id: 'setup-quick-cli', dir: 'ltr' }),
      el('button', {
        type: 'button',
        id: 'setup-quick-cli-copy',
        className: 'setup-quick-cli-copy',
        'aria-describedby': 'setup-quick-cli',
        text: t('Copy', '复制'),
      }),
    ),
    el('p', { id: 'setup-quick-cli-note', role: 'status', hidden: true }),
  );

  const platformSelect = el('select', { id: 'setup-platform' },
    el('option', { value: 'darwin', text: 'macOS' }),
    el('option', { value: 'win32', text: 'Windows · PowerShell' }),
    el('option', { value: 'linux', text: 'Linux' }),
  );
  const methodSelect = el('select', { id: 'setup-method' },
    el('option', { value: 'launch', text: t('Launch or reuse', '启动或复用') }),
    el('option', { value: 'inject', text: t('Already debugging', '已开启调试') }),
  );

  const guide = el('details', { id: 'setup-guide', open: !local },
    el('summary', { text: t('First time? Start from your terminal', '首次使用？从终端启动') }),
    quickCliPanel,
    el('p', {
      text: t('Use Git and Node.js 22.13+. If you already have the project, open a terminal in its folder. Otherwise run this once.', '需要 Git 和 Node.js 22.13 以上版本。已有源码时在项目根目录打开终端，首次下载可执行以下命令。'),
    }),
    el('div', { className: 'setup-snippet' },
      el('code', { id: 'setup-clone', dir: 'ltr', text: 'git clone https://github.com/Fly-Pluche/agent-bubbles.git\ncd agent-bubbles' }),
    ),
    el('div', { className: 'setup-row' },
      el('button', { type: 'button', id: 'setup-download', className: 'setup-primary', text: t('Download recipe.json', '下载 recipe.json') }),
      el('span', { text: t('Keep this file next to package.json. Check its name after download.', '将文件放在 package.json 旁边，确认文件名为 recipe.json。') }),
    ),
    el('div', { className: 'setup-fields' },
      el('label', null, t('Operating system', '操作系统'), platformSelect),
      el('label', null, t('Connection', '连接方式'), methodSelect),
    ),
    el('label', { id: 'setup-path-label' },
      el('span', { id: 'setup-path-title' }),
      el('input', {
        id: 'setup-path',
        dir: 'ltr',
        autocomplete: 'off',
        spellcheck: 'false',
        'aria-describedby': 'setup-path-error',
      }),
    ),
    el('p', {
      id: 'setup-path-error',
      role: 'status',
      hidden: true,
      text: t('Enter the full executable path, or choose Already debugging if it is already connected.', '请填写可执行文件的完整路径，已开启调试则选择对应的连接方式。'),
    }),
    el('p', {
      id: 'setup-launch-note',
      text: t('If the app is running without debugging, save your work and quit it fully before launching. Open a chat after launch.', '若应用已运行但未开启调试，请先保存工作并完全退出应用，再执行启动命令。启动后打开聊天窗口。'),
    }),
    el('div', { className: 'setup-snippet' }, el('code', { id: 'setup-command', dir: 'ltr' })),
    el('p', { id: 'setup-undo-hint', text: t('To undo the temporary change, run the following command.', '需要移除临时主题时，再执行下面这条命令。') }),
    el('div', { className: 'setup-snippet' }, el('code', { id: 'setup-undo', dir: 'ltr' })),
    el('p', { id: 'setup-copy-note', role: 'status', hidden: true }),
  );

  const foot = el('p', {
    className: 'setup-foot',
    text: t('No auto-start or persistent changes. Stop any watcher before removing the theme. To turn debugging off, quit and reopen the app normally.', '不注册自启动，不写入持久主题。若已有 watch 服务，移除前请先停止它。完全退出并正常重开应用可关闭本次启动的调试端口。'),
  });
  dialog.append(guide, foot);
  const $ = name => dialog.querySelector('#setup-' + name);
  const hosts = $('target'), ports = $('port'), platform = $('platform'), path = $('path');
  for (const id of desktops) hosts.add(new Option(getHost(id).name, id));
  hosts.value = desktops.includes(target) ? target : 'antigravity';
  ports.value = String(port ?? '');
  platform.value = platforms.includes(system) ? system : detectPlatform();
  let busy = false;
  let diagnosing = false;
  let diagnoseSeq = 0;
  let lastDiffTarget = null;
  function canLaunch() {
    return local && platform.value === system && !path.value.trim() && $('method').value === 'launch' &&
      (system === 'darwin' || (system === 'win32' && hosts.value === 'antigravity'));
  }

  async function copySnippet(code, note, relocate = false) {
    const text = code.textContent;
    try {
      await navigator.clipboard.writeText(text);
      if (text !== code.textContent) return;
      note.textContent = t('Command copied.', '命令已复制。');
    } catch {
      if (text !== code.textContent) return;
      const range = document.createRange();
      range.selectNodeContents(code);
      const selection = getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      note.textContent = t('Command selected. Copy it with your keyboard.', '已选中命令，请用键盘复制。');
    }
    if (relocate) code.parentElement.after(note);
    note.hidden = false;
  }

  function syncBackupSelect() {
    if (!local) return;
    const select = $('backup-select');
    const available = backups.filter(item => item && typeof item.id === 'string' && item.id);
    if (!available.length) {
      selectedBackupId = '';
      select.replaceChildren(new Option(t('No snapshots yet', '暂无可用快照'), ''));
      select.value = '';
      return;
    }
    if (!available.some(item => item.id === selectedBackupId)) {
      selectedBackupId = available[0].id;
    }
    select.replaceChildren(...available.map(item => new Option(formatSnapshotLabel(item, t), item.id)));
    select.value = selectedBackupId;
  }

  function renderSavedDiff() {
    if (!local) return;
    const targetId = hosts.value;
    if (targetId === lastDiffTarget) return;
    lastDiffTarget = targetId;
    const panel = $('diff-panel');
    const details = $('diff-details');
    const list = $('diff-list');
    const badge = $('diff-badge');
    const summary = $('diff-summary');
    const saved = savedRecipes?.[targetId];
    if (!saved || typeof saved !== 'object') {
      panel.hidden = true;
      details.hidden = true;
      details.open = false;
      list.replaceChildren();
      return;
    }
    let diff;
    try {
      diff = diffRecipes(saved, snapshot, { strict: false });
    } catch {
      panel.hidden = true;
      details.hidden = true;
      details.open = false;
      list.replaceChildren();
      return;
    }
    panel.hidden = false;
    details.open = false;
    list.replaceChildren();
    if (diff.equal) {
      panel.dataset.state = 'clean';
      badge.textContent = t('Synced', '无变更');
      summary.textContent = t('No changes from saved', '与已保存配方一致');
      details.hidden = true;
      return;
    }
    panel.dataset.state = 'changed';
    badge.textContent = t('Draft diff', '配方差异');
    const layerLabels = diff.layersChanged.map(layer => {
      const entry = DIFF_LAYER_LABELS[layer];
      return entry ? t(entry[0], entry[1]) : layer;
    });
    summary.textContent = t(
      `${diff.count} ${diff.count === 1 ? 'change' : 'changes'} across ${layerLabels.join(', ')}`,
      `相对已保存有 ${diff.count} 项变更 · ${layerLabels.join('、')}`,
    );
    const maxItems = 24;
    for (const change of diff.changes.slice(0, maxItems)) {
      const item = document.createElement('li');
      item.className = 'setup-diff-item';
      item.dataset.kind = change.kind;
      item.dataset.path = change.path;
      const kind = document.createElement('span');
      kind.className = 'setup-diff-kind';
      kind.textContent = change.kind === 'added' ? '+' : change.kind === 'removed' ? '−' : '~';
      const pathNode = document.createElement('code');
      pathNode.className = 'setup-diff-path';
      pathNode.dir = 'ltr';
      pathNode.textContent = change.path;
      const values = document.createElement('span');
      values.className = 'setup-diff-values';
      values.dir = 'ltr';
      if (change.kind === 'added') {
        values.textContent = formatDiffLeafValue(change.after, t);
      } else if (change.kind === 'removed') {
        values.textContent = formatDiffLeafValue(change.before, t);
      } else {
        values.textContent = `${formatDiffLeafValue(change.before, t)} → ${formatDiffLeafValue(change.after, t)}`;
      }
      item.append(kind, pathNode, values);
      list.append(item);
    }
    if (diff.changes.length > maxItems) {
      const more = document.createElement('li');
      more.className = 'setup-diff-more';
      const extra = diff.changes.length - maxItems;
      more.textContent = t(`+${extra} more changes`, `另有 ${extra} 项变更`);
      list.append(more);
    }
    details.hidden = false;
  }

  function resetDoctorPanel() {
    if (!local) return;
    diagnoseSeq += 1;
    diagnosing = false;
    $('doctor-status').textContent = t(
      'Check app status, CDP port, and OS fix hints.',
      '检查本机客户端、CDP 端口与修复建议。',
    );
    $('doctor-details').hidden = true;
    $('doctor-details').open = false;
    $('doctor-output').replaceChildren();
    $('doctor-copy-note').hidden = true;
  }

  if (local && installedApps) {
    const appsBox = $('detected-apps');
    const label = document.createElement('span');
    label.className = 'setup-apps-label';
    label.textContent = t('Detected desktop apps:', '检测到本机客户端：');
    appsBox.append(label);
    const found = desktops.filter(id => installedApps[id]?.installed);
    if (!found.length) {
      const none = document.createElement('span');
      none.className = 'setup-app-badge setup-app-none';
      none.textContent = t('None in default locations', '默认路径未检测到');
      appsBox.append(none);
    } else {
      for (const id of found) {
        const info = installedApps[id];
        const badge = document.createElement('span');
        badge.className = 'setup-app-badge';
        badge.dataset.app = id;
        badge.textContent = getHost(id).name;
        if (info.appPath) badge.title = info.appPath;
        appsBox.append(badge);
      }
    }
  }

  for (const code of dialog.querySelectorAll('.setup-snippet:not(.setup-quick-cli-snippet) code')) {
    const copy = document.createElement('button');
    copy.type = 'button';
    copy.textContent = t('Copy', '复制');
    copy.setAttribute('aria-describedby', code.id);
    code.after(copy);
    copy.onclick = () => copySnippet(code, $('copy-note'), true);
  }

  $('quick-cli-copy').onclick = async () => {
    const btn = $('quick-cli-copy');
    const code = $('quick-cli');
    const note = $('quick-cli-note');
    await copySnippet(code, note, false);
    if (!dialog.isConnected) return;
    btn.textContent = t('Copied!', '已复制');
    btn.dataset.copied = 'true';
    clearTimeout(quickCopyTimer);
    quickCopyTimer = setTimeout(() => {
      if (!dialog.isConnected) return;
      btn.textContent = t('Copy', '复制');
      delete btn.dataset.copied;
    }, 1600);
  };

  function renderBackupIntegrityBadge() {
    if (!local) return;
    const badge = $('backup-integrity');
    if (!badge) return;
    const available = backups.filter(item => item && typeof item.id === 'string' && item.id);
    if (!available.length) {
      badge.hidden = true;
      badge.textContent = '';
      delete badge.dataset.integrity;
      delete badge.dataset.tone;
      return;
    }
    const selected = available.find(item => item.id === selectedBackupId) || available[0];
    const info = resolveBackupIntegrity(selected);
    badge.hidden = false;
    badge.dataset.integrity = info.status;
    if (info.status === 'verified') {
      badge.dataset.tone = 'ok';
      badge.textContent = t('SHA-256 verified', 'SHA-256 校验');
      const detail = info.digestPreview
        ? `${info.digestPreview}…`
        : (info.verifiedCount !== null && info.totalCount !== null ? `${info.verifiedCount}/${info.totalCount}` : '');
      badge.title = detail
        ? t(`SHA-256 checksum verified (${detail})`, `SHA-256 完整性校验通过（${detail}）`)
        : t('SHA-256 checksum verified', 'SHA-256 完整性校验通过');
    } else if (info.status === 'partial') {
      badge.dataset.tone = 'warn';
      badge.textContent = t('Partial SHA-256', '部分 SHA-256 校验');
      badge.title = info.verifiedCount !== null && info.totalCount !== null
        ? t(`${info.verifiedCount}/${info.totalCount} files carry SHA-256 checksums`, `${info.verifiedCount}/${info.totalCount} 个文件含 SHA-256 校验值`)
        : t('Some files lack SHA-256 checksums', '部分文件不含 SHA-256 校验值');
    } else {
      badge.dataset.tone = 'neutral';
      badge.textContent = t('Legacy backup', '旧版备份');
      badge.title = t('Snapshot without SHA-256 checksum metadata', '不含 SHA-256 校验元数据的旧版快照');
    }
  }

  function render() {
    const connect = $('method').value === 'inject';
    const host = getHost(hosts.value);
    const plan = setupCommands({ target: hosts.value, platform: platform.value, port: ports.value, appPath: path.value, connect });
    const quickCli = buildQuickCliApplyCommand({ recipe: snapshot, slug: activeCatalogSlug, target: hosts.value });
    const invalidPort = plan.error === 'port';
    ports.setAttribute('aria-invalid', String(invalidPort));
    $('port-error').hidden = !invalidPort;
    ports.placeholder = local || connect ? t('Auto', '自动查找') : host.defaultPort || t('Auto', '自动查找');
    if (local) {
      renderSavedDiff();
      $('apply').disabled = $('clean').disabled = busy || invalidPort;
      $('launch-panel').hidden = !canLaunch();
      $('launch').disabled = busy || invalidPort || !canLaunch();
      $('backup').disabled = busy;
      $('backup-select').disabled = busy || !backups.length;
      $('restore').disabled = busy || !backups.length;
      $('export-bundle').disabled = busy;
      $('import-bundle').disabled = busy;
      $('confirm-import').disabled = busy || !pendingImportBundle;
      const cancelImport = $('cancel-import');
      if (cancelImport) cancelImport.disabled = busy;
      $('diagnose').disabled = busy || diagnosing;
      $('backup-info').textContent = backups.length
        ? t(`${backups.length} backup${backups.length === 1 ? '' : 's'} · latest ${backups[0].id}`,
            `已有 ${backups.length} 份备份 · 最新 ${backups[0].id}`)
        : t('No backups yet.', '暂无备份。');
      renderBackupIntegrityBadge();
      for (const badge of dialog.querySelectorAll('#setup-detected-apps [data-app]')) {
        badge.dataset.selected = String(badge.dataset.app === hosts.value);
      }
    }
    const quickBadge = $('quick-cli-badge');
    quickBadge.dataset.kind = quickCli.isCustom ? 'custom' : 'slug';
    quickBadge.textContent = quickCli.isCustom
      ? t('Custom recipe.json', '自定义配方')
      : t(`Preset · ${quickCli.slug}`, `目录主题 · ${quickCli.slug}`);
    $('quick-cli-hint').textContent = quickCli.isCustom
      ? t(
          `Download recipe.json below, then preview desktop CDP apply for ${host.name} (remove --dry-run to back up & apply).`,
          `先下载下方 recipe.json，再带 --dry-run 预览 ${host.name} 桌面端 CDP 应用方案（去掉 --dry-run 即可备份并应用）。`,
        )
      : t(
          `Preview desktop CDP apply for ${host.name} with npx — no git clone needed (remove --dry-run to back up & apply; for zero-injection editor/terminal colors use npx agent-bubbles sync).`,
          `无需克隆仓库，直接通过 npx 预览 ${host.name} 桌面端 CDP 应用方案（去掉 --dry-run 即可备份并应用；零注入编辑器/终端配色请用 npx agent-bubbles sync）。`,
        );
    $('quick-cli').textContent = quickCli.command;
    $('quick-cli-note').hidden = true;
    $('path-label').hidden = connect;
    $('launch-note').hidden = connect;
    $('path-error').hidden = plan.error !== 'path';
    $('undo-hint').hidden = !plan.clean;
    path.setAttribute('aria-invalid', String(plan.error === 'path'));
    const required = !connect && platform.value !== 'darwin' && hosts.value !== 'antigravity';
    $('path-title').textContent = required ? t('Executable path', '可执行文件路径') : t('Custom app path (optional)', '自定义应用路径（选填）');
    path.placeholder = platform.value === 'darwin' ? '/Applications/' + ({ codex: 'ChatGPT', dsh: 'DSH Desktop', antigravity: 'Antigravity' })[hosts.value] + '.app'
      : required ? t('Full path required', '请填写完整路径') : t('Optional', '选填');
    for (const [id, value] of [['command', plan.apply], ['undo', plan.clean]]) {
      const code = $(id);
      code.textContent = value || '';
      code.parentElement.hidden = !value;
    }
    $('copy-note').hidden = true;
  }
  function resetReceipt() {
    if (local) $('receipt').hidden = true;
    render();
  }
  hosts.onchange = () => { ports.value = path.value = ''; resetDoctorPanel(); resetReceipt(); };
  platform.onchange = () => { path.value = ''; render(); };
  $('method').onchange = render;
  path.oninput = render;
  ports.oninput = resetReceipt;
  $('download').onclick = () => downloadRecipe(snapshot);
  $('close').onclick = () => dialog.close();
  dialog.onclose = () => {
    clearTimeout(quickCopyTimer);
    dialog.remove();
  };

  async function apply(clean, launch = false) {
    if (busy || !validPort(ports.value) || (launch && !canLaunch())) return;
    const id = hosts.value;
    const receipt = $('receipt');
    const body = { target: id, ...(ports.value && { port: Number(ports.value) }),
      ...(clean ? { clean: true } : { recipe: snapshot }), ...(launch && { launch: true }) };
    busy = true;
    hosts.disabled = ports.disabled = path.disabled = platform.disabled = $('method').disabled = $('close').disabled = true;
    render();
    receipt.hidden = false;
    receipt.dataset.state = 'busy';
    receipt.textContent = launch ? t('Waiting for the app. Open a chat window…', '正在等待应用启动，请打开聊天窗口…')
      : t('Checking matching chat windows…', '正在查找匹配的聊天窗口…');
    try {
      const result = await fetch('/api/temporary-host', {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'x-ab-studio-token': token },
        body: JSON.stringify(body), signal: AbortSignal.timeout(45000),
      });
      const data = await result.json();
      if (!Array.isArray(data.updated) || !Array.isArray(data.failed)) throw new Error(data.error || 'Invalid response');
      const changed = data.updated.length, failed = data.failed.length, skipped = data.skipped?.length ?? 0;
      if (changed && validPort(data.port) && data.port) ports.value = String(data.port);
      const action = clean ? t('Removed from', '已移除') : t('Applied to', '已应用');
      const count = t(`${changed} updated · ${skipped} skipped · ${failed} failed`, `更新 ${changed} · 跳过 ${skipped} · 失败 ${failed}`);
      const host = getHost(id).name + (data.port ? ' · ' + data.port : '');
      receipt.dataset.state = failed || !changed || !result.ok || !data.ok ? 'warning' : 'success';
      const summary = changed ? action + ' ' + host : clean ? t('No temporary theme removed.', '没有移除任何临时主题。') : t('No chat updated.', '没有更新任何聊天窗口。');
      const detail = failed ? ' ' + (data.failed[0]?.error ?? '') :
        !changed ? t(' Check the selected app and port, then open a chat.', ' 请检查应用和端口，并打开聊天窗口。') : '';
      receipt.textContent = summary + ' · ' + count + detail;
    } catch (error) {
      receipt.dataset.state = 'warning';
      receipt.textContent = t('Check the app and port. If debugging is off, follow the launch steps below. ', '请检查应用和端口。若未启用调试，请按下方步骤启动。') + error.message;
      $('guide').open = true;
    } finally {
      busy = false;
      hosts.disabled = ports.disabled = path.disabled = platform.disabled = $('method').disabled = $('close').disabled = false;
      render();
    }
  }
  async function runBackup() {
    if (busy) return;
    const receipt = $('receipt');
    busy = true;
    hosts.disabled = ports.disabled = path.disabled = platform.disabled = $('method').disabled = $('close').disabled = true;
    render();
    receipt.hidden = false;
    receipt.dataset.state = 'busy';
    receipt.textContent = t('Creating local backup…', '正在创建本地备份…');
    try {
      const result = await fetch('/api/backup-host', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-ab-studio-token': token },
        body: '{}',
        signal: AbortSignal.timeout(45000),
      });
      const data = await result.json().catch(() => ({}));
      if (!result.ok || !data.ok) throw new Error(data.error || `HTTP ${result.status}`);
      backups = Array.isArray(data.backups)
        ? data.backups
        : [{
            id: data.id || 'latest',
            fileCount: data.count ?? 0,
            ...(data.checksums ? { checksums: data.checksums } : {}),
            ...(data.sha256 ? { sha256: data.sha256 } : {}),
            ...(Array.isArray(data.files) ? { files: data.files } : {}),
          }];
      selectedBackupId = backups[0]?.id ?? '';
      syncBackupSelect();
      if (studioInfo && typeof studioInfo === 'object') studioInfo.backups = backups;
      receipt.dataset.state = 'success';
      receipt.textContent = t(
        `Backup created (${data.count ?? 0} file${data.count === 1 ? '' : 's'}).`,
        `备份已创建（共 ${data.count ?? 0} 个文件）。`,
      );
    } catch (error) {
      receipt.dataset.state = 'warning';
      receipt.textContent = t('Backup failed. ', '备份失败：') + error.message;
    } finally {
      busy = false;
      hosts.disabled = ports.disabled = path.disabled = platform.disabled = $('method').disabled = $('close').disabled = false;
      render();
    }
  }

  async function runRestore() {
    if (busy || !backups.length) return;
    const select = $('backup-select');
    const chosenId = select?.value || selectedBackupId || '';
    const payload = chosenId ? { id: chosenId } : {};
    const receipt = $('receipt');
    busy = true;
    hosts.disabled = ports.disabled = path.disabled = platform.disabled = $('method').disabled = $('close').disabled = true;
    render();
    receipt.hidden = false;
    receipt.dataset.state = 'busy';
    receipt.textContent = chosenId
      ? t(`Restoring snapshot ${chosenId}…`, `正在恢复快照 ${chosenId}…`)
      : t('Restoring latest backup…', '正在恢复最近备份…');
    try {
      const result = await fetch('/api/restore-host', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-ab-studio-token': token },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(45000),
      });
      const data = await result.json().catch(() => ({}));
      if (!result.ok || !data.ok) throw new Error(data.error || `HTTP ${result.status}`);
      if (data.checksums && typeof data.checksums === 'object') {
        const targetId = data.id || chosenId;
        backups = backups.map(item => (item && item.id === targetId ? { ...item, checksums: data.checksums } : item));
        if (studioInfo && typeof studioInfo === 'object') studioInfo.backups = backups;
      }
      receipt.dataset.state = 'success';
      receipt.textContent = t(
        `Restored ${data.restoredCount ?? 0} file(s) from ${data.id}.`,
        `已从备份 ${data.id} 恢复 ${data.restoredCount ?? 0} 个文件。`,
      );
    } catch (error) {
      receipt.dataset.state = 'warning';
      receipt.textContent = t('Restore failed. ', '恢复失败：') + error.message;
    } finally {
      busy = false;
      hosts.disabled = ports.disabled = path.disabled = platform.disabled = $('method').disabled = $('close').disabled = false;
      render();
    }
  }

  function setDialogLocked(locked) {
    hosts.disabled = ports.disabled = path.disabled = platform.disabled = $('method').disabled = $('close').disabled = locked;
  }

  function clearPendingImport(hideReceipt = false) {
    pendingImportBundle = null;
    const preview = $('bundle-preview');
    if (preview) {
      preview.hidden = true;
      preview.replaceChildren();
    }
    if (hideReceipt) {
      const receipt = $('bundle-receipt');
      if (receipt) receipt.hidden = true;
    }
  }

  function renderBundlePreview(data, filename) {
    const preview = $('bundle-preview');
    preview.replaceChildren();
    const importedHosts = Array.isArray(data.importedHosts) ? data.importedHosts : [];
    const diffs = data.diffs && typeof data.diffs === 'object' ? data.diffs : {};
    const actions = data.actions && typeof data.actions === 'object' ? data.actions : {};

    const head = document.createElement('div');
    head.className = 'setup-bundle-preview-head';

    const headLeft = document.createElement('div');
    headLeft.className = 'setup-bundle-preview-meta';

    const badge = document.createElement('span');
    badge.className = 'setup-bundle-badge';
    badge.textContent = t('Dry-run diff preview', '预演变更预览');

    const summary = document.createElement('span');
    summary.className = 'setup-bundle-preview-summary';
    summary.textContent = filename
      ? t(
          `${filename} · ${importedHosts.length} ${importedHosts.length === 1 ? 'host' : 'hosts'}`,
          `${filename} · 共 ${importedHosts.length} 个客户端`,
        )
      : t(
          `${importedHosts.length} ${importedHosts.length === 1 ? 'host' : 'hosts'} ready`,
          `共 ${importedHosts.length} 个客户端待导入`,
        );

    headLeft.append(badge, summary);

    const cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.id = 'setup-cancel-import';
    cancelBtn.className = 'setup-bundle-cancel';
    cancelBtn.textContent = t('Cancel', '取消');
    cancelBtn.onclick = () => {
      if (busy) return;
      clearPendingImport(true);
      render();
    };

    head.append(headLeft, cancelBtn);
    preview.append(head);

    if (!importedHosts.length) {
      const empty = document.createElement('p');
      empty.className = 'setup-bundle-empty';
      empty.textContent = t('No desktop host recipes found in this bundle.', '此迁移包中未包含任何桌面客户端配方。');
      preview.append(empty);
      preview.hidden = false;
      return;
    }

    const list = document.createElement('ul');
    list.className = 'setup-bundle-host-list';

    for (const hostId of importedHosts) {
      const li = document.createElement('li');
      li.className = 'setup-bundle-host-item';
      li.dataset.host = hostId;

      const hostDiff = diffs[hostId];
      const equal = Boolean(hostDiff?.equal);
      const action = typeof actions[hostId] === 'string'
        ? actions[hostId]
        : equal ? 'unchanged' : 'update';
      li.dataset.action = action;

      const rowHead = document.createElement('div');
      rowHead.className = 'setup-bundle-host-head';

      const nameNode = document.createElement('strong');
      nameNode.className = 'setup-bundle-host-name';
      nameNode.textContent = desktops.includes(hostId) ? getHost(hostId).name : String(hostId);

      const actionChip = document.createElement('span');
      actionChip.className = 'setup-bundle-action';
      actionChip.dataset.action = action;
      actionChip.textContent = action === 'create'
        ? t('New', '新增')
        : action === 'unchanged'
          ? t('Unchanged', '无变更')
          : action === 'replace-invalid'
            ? t('Replace invalid', '替换损坏配方')
            : t('Update', '更新');

      const detail = document.createElement('span');
      detail.className = 'setup-bundle-host-summary';
      const layers = Array.isArray(hostDiff?.layersChanged) ? hostDiff.layersChanged : [];
      const layerLabels = layers.map(layer => {
        const entry = DIFF_LAYER_LABELS[layer];
        return entry ? t(entry[0], entry[1]) : layer;
      });
      const count = Number.isFinite(hostDiff?.count) ? hostDiff.count : 0;
      if (equal || count === 0) {
        detail.textContent = t('No changes from saved recipe', '与已保存配方一致');
      } else {
        detail.textContent = layerLabels.length
          ? t(
              `${count} ${count === 1 ? 'change' : 'changes'} across ${layerLabels.join(', ')}`,
              `${count} 项变更 · ${layerLabels.join('、')}`,
            )
          : t(`${count} ${count === 1 ? 'change' : 'changes'}`, `${count} 项变更`);
      }

      rowHead.append(nameNode, actionChip, detail);
      li.append(rowHead);

      const changes = Array.isArray(hostDiff?.changes) ? hostDiff.changes : [];
      if (changes.length) {
        const paths = document.createElement('div');
        paths.className = 'setup-bundle-paths';
        const maxPaths = 6;
        for (const change of changes.slice(0, maxPaths)) {
          const chip = document.createElement('code');
          chip.className = 'setup-bundle-path-chip';
          chip.dir = 'ltr';
          chip.textContent = String(change.path ?? '');
          paths.append(chip);
        }
        if (changes.length > maxPaths) {
          const more = document.createElement('span');
          more.className = 'setup-bundle-paths-more';
          more.textContent = t(`+${changes.length - maxPaths} more`, `另有 ${changes.length - maxPaths} 项`);
          paths.append(more);
        }
        li.append(paths);
      }

      list.append(li);
    }

    preview.append(list);
    preview.hidden = false;
  }

  async function runExportBundle() {
    if (!local || busy) return;
    const receipt = $('bundle-receipt');
    busy = true;
    setDialogLocked(true);
    render();
    receipt.hidden = false;
    receipt.dataset.state = 'busy';
    receipt.textContent = t('Exporting portable setup bundle…', '正在导出跨机迁移包…');
    try {
      const response = await fetch('/api/export-bundle', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-ab-studio-token': token },
        body: JSON.stringify({ includeInlineAssets: false }),
        signal: AbortSignal.timeout(45000),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.ok || !data.bundle) {
        throw new Error(data.error || `HTTP ${response.status}`);
      }
      const filename = typeof data.filename === 'string' && data.filename
        ? data.filename
        : BUNDLE_DOWNLOAD_NAME;
      downloadJsonFile(data.bundle, filename);
      const hostCount = Number.isFinite(data.hostCount)
        ? data.hostCount
        : Object.keys(data.bundle.hosts || {}).length;
      const omittedCount = Array.isArray(data.omittedAssets) ? data.omittedAssets.length : 0;
      receipt.dataset.state = 'success';
      receipt.textContent = omittedCount > 0
        ? t(
            `Exported ${filename} (${hostCount} ${hostCount === 1 ? 'host' : 'hosts'} · ${omittedCount} inline image${omittedCount === 1 ? '' : 's'} stripped for privacy).`,
            `已导出 ${filename}（共 ${hostCount} 个桌面客户端 · 出于隐私已剥离 ${omittedCount} 项内联图片）。`,
          )
        : t(
            `Exported ${filename} (${hostCount} ${hostCount === 1 ? 'host' : 'hosts'} · inline images stripped for privacy).`,
            `已导出 ${filename}（共 ${hostCount} 个桌面客户端 · 已剥离内联图片以保护隐私）。`,
          );
    } catch (error) {
      receipt.dataset.state = 'warning';
      receipt.textContent = t('Bundle export failed. ', '迁移包导出失败：') + error.message;
    } finally {
      busy = false;
      setDialogLocked(false);
      render();
    }
  }

  async function handleImportBundleFile(event) {
    if (!local || busy) return;
    const input = event.target;
    const file = input?.files?.[0];
    if (input) input.value = '';
    if (!file) return;
    const receipt = $('bundle-receipt');
    clearPendingImport(false);
    if (file.size > MAX_BUNDLE_UPLOAD_BYTES) {
      receipt.hidden = false;
      receipt.dataset.state = 'warning';
      receipt.textContent = t(
        'Bundle file exceeds the 512 KiB limit.',
        '迁移包文件超过 512 KiB 大小限制。',
      );
      render();
      return;
    }
    let parsed;
    try {
      const rawText = await file.text();
      parsed = JSON.parse(rawText);
    } catch {
      receipt.hidden = false;
      receipt.dataset.state = 'warning';
      receipt.textContent = t(
        'Invalid bundle JSON file.',
        '无效的迁移包 JSON 文件。',
      );
      render();
      return;
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      receipt.hidden = false;
      receipt.dataset.state = 'warning';
      receipt.textContent = t(
        'Bundle file must contain a JSON object.',
        '迁移包文件必须是 JSON 对象。',
      );
      render();
      return;
    }

    busy = true;
    setDialogLocked(true);
    render();
    receipt.hidden = false;
    receipt.dataset.state = 'busy';
    receipt.textContent = t('Verifying bundle & computing diff preview…', '正在校验迁移包并生成变更预览…');
    try {
      const response = await fetch('/api/import-bundle', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-ab-studio-token': token },
        body: JSON.stringify({ bundle: parsed, dryRun: true }),
        signal: AbortSignal.timeout(45000),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.ok) {
        throw new Error(data.error || `HTTP ${response.status}`);
      }
      const importedHosts = Array.isArray(data.importedHosts) ? data.importedHosts : [];
      renderBundlePreview(data, file.name || BUNDLE_DOWNLOAD_NAME);
      if (importedHosts.length > 0) {
        pendingImportBundle = parsed;
        receipt.dataset.state = 'info';
        receipt.textContent = t(
          `Dry-run verified (${importedHosts.length} ${importedHosts.length === 1 ? 'host' : 'hosts'}). Review changes above, then click Confirm Import.`,
          `迁移包校验通过（共 ${importedHosts.length} 个客户端）。请核对上方变更预览后点击确认导入。`,
        );
      } else {
        pendingImportBundle = null;
        receipt.dataset.state = 'warning';
        receipt.textContent = t(
          'Bundle verified, but it contains 0 desktop host recipes.',
          '迁移包校验通过，但其中不包含任何桌面客户端配方。',
        );
      }
    } catch (error) {
      clearPendingImport(false);
      receipt.dataset.state = 'warning';
      receipt.textContent = t('Bundle verification failed. ', '迁移包校验失败：') + error.message;
    } finally {
      busy = false;
      setDialogLocked(false);
      render();
    }
  }

  async function runConfirmImportBundle() {
    if (!local || busy || !pendingImportBundle) return;
    const receipt = $('bundle-receipt');
    const bundleToImport = pendingImportBundle;
    busy = true;
    setDialogLocked(true);
    render();
    receipt.hidden = false;
    receipt.dataset.state = 'busy';
    receipt.textContent = t('Creating auto-backup and importing bundle…', '正在自动备份当前配置并导入迁移包…');
    try {
      const response = await fetch('/api/import-bundle', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-ab-studio-token': token },
        body: JSON.stringify({ bundle: bundleToImport, dryRun: false }),
        signal: AbortSignal.timeout(45000),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.ok) {
        throw new Error(data.error || `HTTP ${response.status}`);
      }
      if (Array.isArray(data.backups)) {
        backups = [...data.backups];
      } else if (data.backup && typeof data.backup === 'object' && typeof data.backup.id === 'string') {
        backups = [data.backup, ...backups.filter(item => item?.id !== data.backup.id)];
      }
      selectedBackupId = backups[0]?.id ?? '';
      syncBackupSelect();
      if (studioInfo && typeof studioInfo === 'object') studioInfo.backups = backups;

      if (data.savedRecipes && typeof data.savedRecipes === 'object') {
        savedRecipes = { ...data.savedRecipes };
        if (studioInfo && typeof studioInfo === 'object') studioInfo.savedRecipes = savedRecipes;
        lastDiffTarget = null;
      }

      clearPendingImport(false);
      const hostCount = Array.isArray(data.importedHosts) ? data.importedHosts.length : 0;
      const backupId = typeof data.backup?.id === 'string' ? data.backup.id : '';
      receipt.dataset.state = 'success';
      receipt.textContent = backupId
        ? t(
            `Imported ${hostCount} ${hostCount === 1 ? 'host' : 'hosts'} · Auto-backup ${backupId} created.`,
            `已导入 ${hostCount} 个桌面客户端 · 已自动创建备份 ${backupId}。`,
          )
        : t(
            `Imported ${hostCount} ${hostCount === 1 ? 'host' : 'hosts'}.`,
            `已导入 ${hostCount} 个桌面客户端。`,
          );
    } catch (error) {
      receipt.dataset.state = 'warning';
      receipt.textContent = t('Bundle import failed. ', '迁移包导入失败：') + error.message;
    } finally {
      busy = false;
      setDialogLocked(false);
      render();
    }
  }

  async function runDiagnose() {
    if (!local || busy || diagnosing) return;
    const targetId = hosts.value;
    const seq = ++diagnoseSeq;
    diagnosing = true;
    const status = $('doctor-status');
    const details = $('doctor-details');
    const summary = $('doctor-summary');
    const output = $('doctor-output');
    const copyNote = $('doctor-copy-note');
    copyNote.hidden = true;
    status.textContent = t(
      `Checking ${getHost(targetId).name}…`,
      `正在诊断 ${getHost(targetId).name}…`,
    );
    render();
    try {
      const response = await fetch('/api/doctor-hints?target=' + encodeURIComponent(targetId), {
        method: 'GET',
        signal: AbortSignal.timeout(15000),
      });
      const data = await response.json().catch(() => ({}));
      if (seq !== diagnoseSeq || !dialog.isConnected) return;
      if (!response.ok || !Array.isArray(data.hosts)) {
        throw new Error(data.error || `HTTP ${response.status}`);
      }
      const hostInfo = data.hosts.find(item => item.id === targetId) || data.hosts[0];
      if (!hostInfo) throw new Error(t('No host diagnostic data returned.', '未返回宿主诊断数据。'));
      const hints = Array.isArray(hostInfo.hints) ? hostInfo.hints : [];
      const osLabel = PLATFORM_NAMES[data.platform] || data.platform || '';

      output.replaceChildren();
      const pills = document.createElement('div');
      pills.className = 'setup-doctor-pills';

      function addPill(text, tone, title = '') {
        const pill = document.createElement('span');
        pill.className = 'setup-doctor-pill';
        pill.dataset.tone = tone;
        pill.textContent = text;
        if (title) pill.title = title;
        pills.append(pill);
        return pill;
      }

      if (osLabel) addPill(osLabel, 'neutral');
      addPill(
        hostInfo.installed
          ? t('App detected', '已检测到应用')
          : t('App not detected', '未检测到应用'),
        hostInfo.installed ? 'ok' : 'warn',
        hostInfo.appPath || '',
      );
      addPill(
        hostInfo.reachable
          ? t(
              hostInfo.port ? `CDP :${hostInfo.port}` : 'CDP reachable',
              hostInfo.port ? `CDP :${hostInfo.port}` : 'CDP 已连通',
            )
          : t('CDP unreachable', 'CDP 未连通'),
        hostInfo.reachable ? 'ok' : 'warn',
      );
      if (hostInfo.savedRecipe) {
        addPill(
          hostInfo.savedRecipe.valid
            ? t('Saved recipe valid', '已保存配方有效')
            : hostInfo.savedRecipe.exists
              ? t('Saved recipe invalid', '已保存配方无效')
              : t('No saved recipe', '未保存配方'),
          hostInfo.savedRecipe.valid ? 'ok' : hostInfo.savedRecipe.exists ? 'error' : 'neutral',
          hostInfo.savedRecipe.path || '',
        );
      }
      if (hostInfo.autostart && typeof hostInfo.autostart === 'object') {
        const auto = hostInfo.autostart;
        let autoText;
        let autoTone;
        let autoState;
        if (auto.error) {
          autoText = t('Autostart: Service issue', '自启守护：服务异常');
          autoTone = 'error';
          autoState = 'error';
        } else if (auto.installed && auto.running) {
          autoText = t('Autostart: Installed · Running', '自启守护：已安装 · 运行中');
          autoTone = 'ok';
          autoState = 'running';
        } else if (auto.installed) {
          autoText = t('Autostart: Installed · Stopped', '自启守护：已安装 · 已停止');
          autoTone = 'warn';
          autoState = 'stopped';
        } else {
          autoText = t('Autostart: Not installed', '自启守护：未安装');
          autoTone = 'neutral';
          autoState = 'not-installed';
        }
        const autoPill = addPill(autoText, autoTone, auto.summary || auto.servicePath || '');
        autoPill.id = 'setup-autostart-badge';
        autoPill.classList.add('setup-autostart-badge');
        autoPill.dataset.autostartState = autoState;
      }
      if (data.node && !data.node.ok) {
        addPill(
          t(`Node ${data.node.current} (< ${data.node.required})`, `Node ${data.node.current}（需 >= ${data.node.required}）`),
          'error',
        );
      }
      output.append(pills);

      if (!hints.length) {
        const okNote = document.createElement('p');
        okNote.className = 'setup-doctor-ok';
        okNote.textContent = t('All local checks look healthy.', '本机连接与配置状态正常。');
        output.append(okNote);
      } else {
        const list = document.createElement('div');
        list.className = 'setup-hint-list';
        hints.forEach((hint, hintIndex) => {
          const card = document.createElement('article');
          card.className = 'setup-hint-card';
          card.dataset.severity = hint.severity || 'info';
          card.dataset.category = hint.category || 'general';

          const head = document.createElement('div');
          head.className = 'setup-hint-head';
          const sev = document.createElement('span');
          sev.className = 'setup-hint-sev';
          sev.textContent = hint.severity === 'error'
            ? t('Error', '错误')
            : hint.severity === 'warn'
              ? t('Fix', '建议')
              : t('Tip', '提示');
          const title = document.createElement('strong');
          title.className = 'setup-hint-title';
          title.textContent = hint.title || '';
          head.append(sev, title);
          card.append(head);

          if (hint.reason) {
            const reason = document.createElement('p');
            reason.className = 'setup-hint-reason';
            reason.textContent = hint.reason;
            card.append(reason);
          }

          const commands = Array.isArray(hint.commands) ? hint.commands.filter(Boolean) : [];
          commands.forEach((cmd, cmdIndex) => {
            const row = document.createElement('div');
            row.className = 'setup-snippet setup-hint-cmd';
            const code = document.createElement('code');
            code.id = `setup-hint-cmd-${hintIndex}-${cmdIndex}`;
            code.dir = 'ltr';
            code.textContent = cmd;
            const copyBtn = document.createElement('button');
            copyBtn.type = 'button';
            copyBtn.className = 'setup-hint-copy';
            copyBtn.textContent = t('Copy', '复制');
            copyBtn.setAttribute('aria-describedby', code.id);
            copyBtn.onclick = () => copySnippet(code, copyNote, false);
            row.append(code, copyBtn);
            card.append(row);
          });

          list.append(card);
        });
        output.append(list);
      }

      const headline = hostInfo.reachable
        ? t(
            hostInfo.port ? `CDP ready on :${hostInfo.port}` : 'CDP reachable',
            hostInfo.port ? `CDP 端口 :${hostInfo.port} 已连通` : 'CDP 已连通',
          )
        : hostInfo.installed
          ? t('CDP unreachable', 'CDP 未连通')
          : t('App not detected', '未检测到应用');
      status.textContent = t(
        `${headline} · ${hints.length} hint${hints.length === 1 ? '' : 's'}`,
        `${headline} · ${hints.length} 条诊断建议`,
      );
      summary.textContent = t(
        `Diagnostics · ${hostInfo.name}${osLabel ? ' (' + osLabel + ')' : ''}`,
        `诊断详情 · ${hostInfo.name}${osLabel ? '（' + osLabel + '）' : ''}`,
      );
      details.hidden = false;
      details.open = true;
    } catch (error) {
      if (seq !== diagnoseSeq || !dialog.isConnected) return;
      output.replaceChildren();
      const warn = document.createElement('p');
      warn.className = 'setup-doctor-warn';
      warn.dataset.state = 'warning';
      warn.setAttribute('role', 'status');
      warn.textContent = t('Diagnostics failed. ', '诊断失败：') + error.message;
      output.append(warn);
      status.textContent = t('Diagnostics unavailable.', '诊断未能完成。');
      summary.textContent = t('Diagnostics', '诊断详情');
      details.hidden = false;
      details.open = true;
    } finally {
      if (seq === diagnoseSeq) {
        diagnosing = false;
        render();
      }
    }
  }

  if (local) {
    dialog.oncancel = event => { if (busy) event.preventDefault(); };
    $('apply').onclick = () => apply(false);
    $('clean').onclick = () => apply(true);
    $('launch').onclick = () => apply(false, true);
    $('backup').onclick = () => runBackup();
    $('restore').onclick = () => runRestore();
    $('backup-select').onchange = () => {
      selectedBackupId = $('backup-select').value;
      render();
    };
    $('export-bundle').onclick = () => runExportBundle();
    $('import-bundle').onchange = event => handleImportBundleFile(event);
    $('confirm-import').onclick = () => runConfirmImportBundle();
    $('diagnose').onclick = () => runDiagnose();
    syncBackupSelect();
  }
  render();
  document.body.append(dialog);
  dialog.showModal();
  return dialog;
}
