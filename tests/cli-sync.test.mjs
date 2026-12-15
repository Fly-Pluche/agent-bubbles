import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import {
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  SYNC_ALL_TARGETS,
  SYNC_DIRECT_TARGETS,
  SYNC_MODES,
  SYNC_PASTE_TARGETS,
  detectSyncTargets,
  executeNativeSync,
  planNativeSync,
} from '../src/adapters/native-sync.mjs';
import { preview } from '../bin/preview.mjs';
import { resolveCardCliCommand } from '../playground/card-painter.mjs';
import { I18N } from '../playground/i18n.mjs';
import { buildQuickCliApplyCommand } from '../playground/setup.mjs';
import { THEME_PAGES } from '../playground/theme-pages.mjs';
import { browserRequired, openTestPage } from './chromium.mjs';

const REPO_ROOT = resolve(fileURLToPath(new URL('../', import.meta.url)));
const CLI_PATH = join(REPO_ROOT, 'bin', 'cli.mjs');

function makeTempDir(t, prefix = 'ab-sync-test-') {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function runCli(args, { cwd = REPO_ROOT } = {}) {
  return spawnSync(process.execPath, [CLI_PATH, ...args], {
    cwd,
    encoding: 'utf8',
    timeout: 30_000,
  });
}

function seedLocalApps(homeDir, apps) {
  const map = {
    opencode: ['.config', 'opencode'],
    zed: ['.config', 'zed'],
    ghostty: ['.config', 'ghostty'],
    alacritty: ['.config', 'alacritty'],
    wezterm: ['.config', 'wezterm'],
    kitty: ['.config', 'kitty'],
    warp: ['.warp'],
    base16: ['.config', 'tinted-theming'],
  };
  for (const app of apps) {
    mkdirSync(join(homeDir, ...map[app]), { recursive: true });
  }
}

test('native-sync constants, auto-detection, dry-run, atomic write, and backup-before-overwrite', t => {
  assert.deepEqual(SYNC_DIRECT_TARGETS, [
    'opencode', 'zed', 'ghostty', 'alacritty', 'wezterm', 'kitty', 'warp', 'base16',
  ]);
  assert.deepEqual(SYNC_PASTE_TARGETS, ['codex', 'vscode', 'tailwind', 'css-vars']);
  assert.equal(SYNC_ALL_TARGETS.length, 12);
  assert.deepEqual(SYNC_MODES, ['dark', 'light', 'both']);
  assert.ok(Object.isFrozen(SYNC_DIRECT_TARGETS));
  assert.ok(Object.isFrozen(SYNC_PASTE_TARGETS));

  const home = makeTempDir(t, 'ab-sync-home-');
  const outDir = join(makeTempDir(t, 'ab-sync-out-'), 'snippets');

  // Clean home detects 0 apps.
  const emptyDetect = detectSyncTargets({ homeDir: home });
  assert.equal(emptyDetect.length, 8);
  assert.equal(emptyDetect.filter(x => x.detected).length, 0);

  // Seed 3 apps + a fake VS Code settings.json that must NEVER be touched.
  seedLocalApps(home, ['opencode', 'zed', 'ghostty']);
  const vscodeSettingsDir = join(home, '.config', 'Code', 'User');
  mkdirSync(vscodeSettingsDir, { recursive: true });
  const vscodeSettingsPath = join(vscodeSettingsDir, 'settings.json');
  const originalSettings = '{"editor.fontSize":14}\n';
  writeFileSync(vscodeSettingsPath, originalSettings);

  const detected = detectSyncTargets({ homeDir: home });
  assert.deepEqual(
    detected.filter(x => x.detected).map(x => x.target),
    ['opencode', 'zed', 'ghostty'],
  );

  const recipe = JSON.parse(readFileSync(join(REPO_ROOT, 'examples/recipes/harness-focus.json'), 'utf8'));
  const plan = planNativeSync(recipe, {
    targets: 'auto',
    mode: 'both',
    slug: 'harness-focus',
    name: 'Harness Focus HUD',
    homeDir: home,
    outDir,
  });
  assert.equal(plan.dryRun, true);
  assert.deepEqual(plan.detectedTargets, ['opencode', 'zed', 'ghostty']);
  assert.equal(plan.writes.length, 6); // 3 detected targets × 2 modes
  assert.equal(plan.paste.length, 8); // 4 paste targets × 2 modes
  assert.equal(plan.contrast.ok, true);
  assert.equal(plan.contrast.grade, 'AAA');

  // Dry-run executes with zero filesystem writes.
  const dryRes = executeNativeSync(plan, { dryRun: true });
  assert.equal(dryRes.dryRun, true);
  assert.deepEqual(dryRes.written, []);
  for (const item of plan.writes) {
    assert.equal(existsSync(item.path), false, `Dry-run must not write ${item.path}`);
  }
  assert.equal(existsSync(outDir), false, 'Dry-run must not create --out-dir');

  // Apply (--write) writes all 6 direct files + 8 paste snippets atomically.
  const applyRes = executeNativeSync(plan, { dryRun: false });
  assert.equal(applyRes.dryRun, false);
  assert.equal(applyRes.written.length, 14);
  assert.equal(applyRes.backups.length, 0);

  // Verify exact expected paths & valid formats.
  const opencodeDark = join(home, '.config', 'opencode', 'themes', 'agent-bubbles-harness-focus-dark.json');
  const zedLight = join(home, '.config', 'zed', 'themes', 'agent-bubbles-harness-focus-light.json');
  const ghosttyDark = join(home, '.config', 'ghostty', 'themes', 'agent-bubbles-harness-focus-dark');
  assert.ok(existsSync(opencodeDark));
  assert.ok(existsSync(zedLight));
  assert.ok(existsSync(ghosttyDark));
  assert.doesNotThrow(() => JSON.parse(readFileSync(opencodeDark, 'utf8')));
  assert.doesNotThrow(() => JSON.parse(readFileSync(zedLight, 'utf8')));
  assert.match(readFileSync(ghosttyDark, 'utf8'), /background\s*=/);

  // User VS Code settings.json was NEVER mutated.
  assert.equal(readFileSync(vscodeSettingsPath, 'utf8'), originalSettings);

  // Second write creates automatic same-directory backups before overwriting.
  const sentinel = '{"previous":true}\n';
  writeFileSync(opencodeDark, sentinel);
  const secondPlan = planNativeSync(recipe, {
    targets: 'opencode',
    mode: 'dark',
    slug: 'harness-focus',
    homeDir: home,
  });
  assert.equal(secondPlan.writes[0].exists, true);
  assert.equal(secondPlan.writes[0].action, 'overwrite');
  const secondRes = executeNativeSync(secondPlan, { dryRun: false });
  assert.equal(secondRes.backups.length, 1);
  assert.equal(readFileSync(secondRes.backups[0].backupPath, 'utf8'), sentinel);
  assert.equal(dirname(secondRes.backups[0].backupPath), dirname(opencodeDark));
  assert.notEqual(readFileSync(opencodeDark, 'utf8'), sentinel);
  assert.doesNotThrow(() => JSON.parse(readFileSync(opencodeDark, 'utf8')));
});

test('native-sync rejects symlinks, .app bundles, traversal, unknown targets, and invalid modes', t => {
  const root = makeTempDir(t, 'ab-sync-sec-');
  const realHome = join(root, 'real-home');
  const outsideDir = join(root, 'outside');
  mkdirSync(realHome, { recursive: true });
  mkdirSync(outsideDir, { recursive: true });

  const recipe = { basePreset: 'imessage' };

  // 1. Symlinked --home-dir refused.
  const symHome = join(root, 'sym-home');
  symlinkSync(realHome, symHome);
  assert.throws(
    () => planNativeSync(recipe, { homeDir: symHome, targets: 'zed' }),
    /symlink/i,
  );

  // 2. Symlinked themes directory refused.
  const zedConfig = join(realHome, '.config', 'zed');
  mkdirSync(zedConfig, { recursive: true });
  symlinkSync(outsideDir, join(zedConfig, 'themes'));
  assert.throws(
    () => planNativeSync(recipe, { homeDir: realHome, targets: 'zed' }),
    /symlink/i,
  );

  // 3. Symlinked destination file refused.
  const ghosttyThemes = join(realHome, '.config', 'ghostty', 'themes');
  mkdirSync(ghosttyThemes, { recursive: true });
  const outsideFile = join(outsideDir, 'secret.txt');
  writeFileSync(outsideFile, 'do-not-touch');
  symlinkSync(outsideFile, join(ghosttyThemes, 'agent-bubbles-demo-dark'));
  assert.throws(
    () => planNativeSync(recipe, { homeDir: realHome, targets: 'ghostty', slug: 'demo', mode: 'dark' }),
    /symlink/i,
  );
  assert.equal(readFileSync(outsideFile, 'utf8'), 'do-not-touch');

  // 4. .app bundle path refused (POSIX & Windows style).
  assert.throws(
    () => planNativeSync(recipe, { homeDir: join(root, 'Fake.app', 'home'), targets: 'kitty' }),
    /application bundle/i,
  );
  assert.throws(
    () => planNativeSync(recipe, { homeDir: 'C:\\Apps\\Fake.app\\home', targets: 'kitty' }),
    /application bundle/i,
  );

  // 5. Invalid targets / modes / control characters refused.
  assert.throws(() => planNativeSync(recipe, { homeDir: realHome, targets: 'not-a-tool' }), /Unknown sync target/i);
  assert.throws(() => planNativeSync(recipe, { homeDir: realHome, targets: 'auto,zed' }), /Cannot combine/i);
  assert.throws(() => planNativeSync(recipe, { homeDir: realHome, mode: 'sepia' }), /Invalid --mode/i);
  assert.throws(() => planNativeSync(recipe, { homeDir: realHome + '\x00evil', targets: 'kitty' }), /control characters/i);
});

test('CLI sync supports catalog slug, OKLCH --seed, external --from, --targets all/auto, --dry-run default, --write, and --json', t => {
  const home = makeTempDir(t, 'ab-cli-sync-home-');
  const scratch = makeTempDir(t, 'ab-cli-sync-scratch-');
  seedLocalApps(home, ['opencode', 'zed', 'ghostty', 'alacritty', 'wezterm', 'kitty', 'warp', 'base16']);

  // 1. Catalog slug default dry-run (human + JSON) touches zero files.
  const dryHuman = runCli(['sync', 'catppuccin-mocha', '--home-dir', home]);
  assert.equal(dryHuman.status, 0, dryHuman.stderr);
  assert.match(dryHuman.stdout, /DRY RUN — no files written/);
  assert.match(dryHuman.stdout, /Catppuccin Mocha/);
  assert.match(dryHuman.stdout, /Re-run with --write/);

  const dryJsonRes = runCli(['sync', 'catppuccin-mocha', '--home-dir', home, '--json']);
  assert.equal(dryJsonRes.status, 0, dryJsonRes.stderr);
  const dryJson = JSON.parse(dryJsonRes.stdout);
  assert.equal(dryJson.ok, true);
  assert.equal(dryJson.dryRun, true);
  assert.equal(dryJson.slug, 'catppuccin-mocha');
  assert.equal(dryJson.detectedTargets.length, 8);
  assert.equal(dryJson.writes.length, 8);
  assert.equal(dryJson.paste.length, 4);
  assert.equal(dryJson.written.length, 0);
  for (const w of dryJson.writes) {
    assert.equal(existsSync(w.path), false);
  }

  // 2. Explicit --write across all 8 detected targets.
  const writeRes = runCli(['sync', 'catppuccin-mocha', '--home-dir', home, '--write', '--json']);
  assert.equal(writeRes.status, 0, writeRes.stderr);
  const writeJson = JSON.parse(writeRes.stdout);
  assert.equal(writeJson.ok, true);
  assert.equal(writeJson.dryRun, false);
  assert.equal(writeJson.written.length, 8);
  for (const entry of writeJson.written) {
    assert.ok(existsSync(entry.path), `Expected synced file: ${entry.path}`);
    assert.ok(lstatSync(entry.path).isFile());
    assert.ok(entry.bytes > 80);
  }

  // 3. OKLCH --seed input with --harmony, --vibe, --contrast AAA, --mode both, --out-dir.
  const seedOutDir = join(scratch, 'seed-paste');
  const seedRes = runCli([
    'sync',
    '--seed', '#7c3aed',
    '--harmony', 'triadic',
    '--vibe', 'midnight',
    '--contrast', 'AAA',
    '--targets', 'zed,ghostty,vscode,codex',
    '--mode', 'both',
    '--home-dir', home,
    '--out-dir', seedOutDir,
    '--write',
    '--json',
  ]);
  assert.equal(seedRes.status, 0, seedRes.stderr + '\n' + seedRes.stdout);
  const seedJson = JSON.parse(seedRes.stdout);
  assert.equal(seedJson.ok, true);
  assert.equal(seedJson.source.kind, 'seed');
  assert.equal(seedJson.source.harmony, 'triadic');
  assert.equal(seedJson.source.vibe, 'midnight');
  assert.equal(seedJson.contrast.ok, true);
  assert.equal(seedJson.contrast.grade, 'AAA');
  assert.equal(seedJson.writes.length, 4); // zed + ghostty × 2 modes
  assert.equal(seedJson.paste.length, 4); // vscode + codex × 2 modes
  assert.equal(seedJson.written.length, 8);
  assert.equal(readdirSync(seedOutDir).length, 4);

  // 4. External theme --from input (Ghostty config -> synced to Alacritty & Kitty).
  const externalGhostty = join(scratch, 'custom-night.conf');
  writeFileSync(externalGhostty, [
    '# Custom Midnight Ghostty',
    'background = #121726',
    'foreground = #e6edf8',
    'cursor-color = #38bdf8',
    'palette = 0=#121726',
    'palette = 4=#38bdf8',
    'palette = 7=#e6edf8',
    '',
  ].join('\n'));
  const fromRes = runCli([
    'sync',
    '--from', externalGhostty,
    '--targets', 'alacritty,kitty',
    '--name', 'Custom Midnight',
    '--home-dir', home,
    '--write',
    '--json',
  ]);
  assert.equal(fromRes.status, 0, fromRes.stderr + '\n' + fromRes.stdout);
  const fromJson = JSON.parse(fromRes.stdout);
  assert.equal(fromJson.ok, true);
  assert.equal(fromJson.source.kind, 'from');
  assert.equal(fromJson.source.format, 'ghostty');
  assert.deepEqual(fromJson.modes, ['dark']);
  assert.equal(fromJson.written.length, 2);
  assert.ok(existsSync(join(home, '.config', 'alacritty', 'themes', 'agent-bubbles-custom-midnight-dark.toml')));
  assert.ok(existsSync(join(home, '.config', 'kitty', 'themes', 'agent-bubbles-custom-midnight-dark.conf')));

  // 5. Error paths exit 1 cleanly without ANSI escape leaks.
  const badCases = [
    ['sync'],
    ['sync', 'catppuccin-mocha', '--seed', '#7c3aed'],
    ['sync', 'catppuccin-mocha', '--dry-run', '--write'],
    ['sync', 'catppuccin-mocha', '--mode', 'ultra', '--home-dir', home],
    ['sync', 'catppuccin-mocha', '--targets', 'bogus-app', '--home-dir', home],
    ['sync', 'catppuccin-mocha\x1b[31m', '--home-dir', home],
    ['sync', '--seed', '#zzzzzz', '--home-dir', home],
  ];
  for (const args of badCases) {
    const res = runCli(args);
    assert.equal(res.status, 1, `Expected exit 1 for ${args.join(' ')}`);
    assert.equal(res.stderr.includes('\x1b['), false, `ANSI leaked in stderr for ${args.join(' ')}`);
  }

  // CLI help & info include `sync`.
  const infoOut = JSON.parse(execFileSync(process.execPath, [CLI_PATH, 'info', '--json'], { encoding: 'utf8' }));
  assert.ok(infoOut.commands.includes('sync'));
});

test('Studio Export Colors modal displays live Zero-Injection CLI Sync bar and copies cleanly with zero overflow', browserRequired, async t => {
  const userDir = makeTempDir(t, 'ab-sync-studio-');
  const server = await preview(0, { userDir });
  t.after(() => new Promise(done => { server.close(done); server.closeAllConnections(); }));
  const url = `http://127.0.0.1:${server.address().port}/`;

  const page = await openTestPage(t, url, { monitor: true });
  await page.waitFor('document.querySelectorAll("#featured-strip .swatch").length === 31');

  const check = await page.evaluate(`(async () => {
    window.__copiedSync = '';
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: async text => { window.__copiedSync = text; } },
    });

    // Force deterministic Dark preview mode so the test is independent of host OS prefers-color-scheme.
    document.querySelector('[name=mode][value=dark]')?.click();

    const dlg = document.getElementById('color-dialog');
    const waitOpen = async () => {
      for (let i = 0; i < 80 && !dlg.open; i++) await new Promise(r => setTimeout(r, 15));
    };
    const cmdNode = document.getElementById('color-sync-cmd');
    document.getElementById('export-colors').click();
    await waitOpen();
    const initialCmd = cmdNode.textContent;

    document.getElementById('color-mode-light').click();
    const lightCmd = cmdNode.textContent;

    document.getElementById('color-sync-copy').click();
    await new Promise(r => setTimeout(r, 30));
    const copiedAfterClick = window.__copiedSync;
    const noticeAfterCopy = document.getElementById('color-notice').textContent;

    // Close, switch to Catppuccin Mocha, reopen, and check live slug update.
    dlg.close();
    document.querySelector('[data-featured="catppuccin-mocha"]').click();
    await new Promise(r => setTimeout(r, 80));
    document.getElementById('export-colors').click();
    await waitOpen();
    const catppuccinCmd = cmdNode.textContent;

    // Switch to ZH and verify localized title/note + zero overflow inside dialog.
    dlg.close();
    document.querySelector('[name=lang][value=zh]').click();
    document.getElementById('export-colors').click();
    await waitOpen();
    const zhTitle = document.querySelector('.color-sync-title').textContent;
    const zhOverflow = dlg.scrollWidth > dlg.clientWidth + 1;

    return { initialCmd, lightCmd, copiedAfterClick, noticeAfterCopy, catppuccinCmd, zhTitle, zhOverflow };
  })()`);

  assert.equal(check.initialCmd, 'npx agent-bubbles sync harness-focus --mode dark');
  assert.equal(check.lightCmd, 'npx agent-bubbles sync harness-focus --mode light');
  assert.equal(check.copiedAfterClick, 'npx agent-bubbles sync harness-focus --mode light');
  assert.equal(check.copiedAfterClick.includes('--dry-run'), false);
  assert.match(check.noticeAfterCopy, /--write/);
  assert.match(check.noticeAfterCopy, /dry-run/i);
  assert.equal(check.catppuccinCmd, 'npx agent-bubbles sync catppuccin-mocha --mode dark');
  assert.match(check.zhTitle, /零注入/);
  assert.equal(check.zhOverflow, false);
  assert.deepEqual(page.errors, []);

  // Appending --write to the exact copied Studio command must execute cleanly (no CONFLICTING_OPTIONS).
  const home = makeTempDir(t, 'ab-sync-studio-write-');
  seedLocalApps(home, ['ghostty', 'zed']);
  const copiedArgs = check.copiedAfterClick.replace(/^npx agent-bubbles\s+/, '').split(/\s+/);
  const dryRes = runCli([...copiedArgs, '--home-dir', home]);
  assert.equal(dryRes.status, 0, `Copied dry-run command failed: ${dryRes.stderr}`);
  const writeRes = runCli([...copiedArgs, '--write', '--home-dir', home]);
  assert.equal(writeRes.status, 0, `Copied command + --write failed: ${writeRes.stderr}`);
  assert.ok(existsSync(join(home, '.config', 'ghostty', 'themes', 'agent-bubbles-harness-focus-light')));
});

test('UI-generated CLI command audit: registered subcommands only and zero --dry-run / --write conflicts', t => {
  const infoOut = JSON.parse(execFileSync(process.execPath, [CLI_PATH, 'info', '--json'], { encoding: 'utf8' }));
  const registered = new Set(infoOut.commands);
  assert.equal(registered.has('studio'), false, 'studio is not a registered CLI subcommand');
  assert.equal(registered.has('sync'), true);
  assert.equal(registered.has('apply'), true);
  assert.equal(registered.has('preview'), true);

  // 1. Scan every playground/*.mjs and playground/*.html file for `npx agent-bubbles <cmd>` references.
  const playgroundDir = join(REPO_ROOT, 'playground');
  const uiFiles = readdirSync(playgroundDir)
    .filter(name => /\.(?:mjs|html)$/.test(name))
    .sort();
  const cmdRe = /\bnpx\s+agent-bubbles\s+([a-z][a-z0-9-]*)([^\n`'"<>]*)/g;
  const matchedCommands = [];
  for (const name of uiFiles) {
    const rel = `playground/${name}`;
    const src = readFileSync(join(playgroundDir, name), 'utf8');
    let match;
    while ((match = cmdRe.exec(src))) {
      const subcommand = match[1];
      const rest = match[2] || '';
      matchedCommands.push({ file: rel, subcommand, rest });
      assert.ok(
        registered.has(subcommand),
        `${rel} references unregistered CLI subcommand "npx agent-bubbles ${subcommand}"`,
      );
      if (subcommand === 'sync') {
        assert.equal(
          rest.includes('--dry-run'),
          false,
          `${rel} must not include --dry-run on sync commands (appending --write fails with CONFLICTING_OPTIONS): npx agent-bubbles ${subcommand}${rest}`,
        );
      }
    }
  }
  assert.ok(matchedCommands.length >= 6, `Expected >= 6 UI CLI command references across playground/, found ${matchedCommands.length}`);
  assert.equal(
    matchedCommands.some(m => m.subcommand === 'studio'),
    false,
    'No UI file may reference nonexistent `npx agent-bubbles studio`',
  );

  // 2. Static index.html initial #color-sync-cmd & EN/ZH i18n copy stay conflict-free.
  const indexHtml = readFileSync(join(playgroundDir, 'index.html'), 'utf8');
  const syncCodeMatch = indexHtml.match(/id="color-sync-cmd"[^>]*>([^<]+)</);
  assert.ok(syncCodeMatch, 'index.html must contain #color-sync-cmd');
  assert.equal(syncCodeMatch[1].trim(), 'npx agent-bubbles sync harness-focus --mode dark');
  assert.equal(syncCodeMatch[1].includes('--dry-run'), false);
  for (const locale of ['en', 'zh']) {
    assert.match(I18N[locale].colorSyncNote, /dry-run/i);
    assert.match(I18N[locale].colorSyncNote, /--write/);
    assert.match(I18N[locale].colorSyncCopied, /dry-run/i);
    assert.match(I18N[locale].colorSyncCopied, /--write/);
  }

  // 3. Card CLI helper & Setup Desktop CDP helper only emit valid registered safe preview commands.
  assert.equal(resolveCardCliCommand({ slug: 'catppuccin-mocha' }), 'npx agent-bubbles apply catppuccin-mocha --dry-run');
  assert.equal(resolveCardCliCommand(null), 'npx agent-bubbles preview');
  assert.equal(resolveCardCliCommand({ slug: '../bad' }), 'npx agent-bubbles preview');
  for (const page of THEME_PAGES) {
    const cardCmd = resolveCardCliCommand(page);
    assert.equal(cardCmd, `npx agent-bubbles apply ${page.slug} --dry-run`);
  }
  const setupCmd = buildQuickCliApplyCommand({ recipe: { basePreset: 'winter-snow' } });
  assert.equal(setupCmd.command, 'npx agent-bubbles apply winter-snow --dry-run');
  const setupCustomCmd = buildQuickCliApplyCommand({ recipe: { basePreset: 'winter-snow', surface: { opacity: 0.72 } }, target: 'codex' });
  assert.equal(setupCustomCmd.command, 'npx agent-bubbles apply recipe.json --target codex --dry-run');

  // 4. Execute representative UI-generated commands against bin/cli.mjs to confirm exit code 0.
  const home = makeTempDir(t, 'ab-ui-cmd-audit-');
  seedLocalApps(home, ['zed']);
  for (const args of [
    ['sync', 'catppuccin-mocha', '--home-dir', home],
    ['sync', 'catppuccin-mocha', '--mode', 'light', '--write', '--home-dir', home],
    ['apply', 'winter-snow', '--dry-run'],
    ['apply', 'tokyo-rain', '--mode', 'light', '--typing-fx', 'ink-ripple', '--dry-run'],
  ]) {
    const res = runCli(args);
    assert.equal(res.status, 0, `UI command failed (${args.join(' ')}): ${res.stderr}`);
  }
});
