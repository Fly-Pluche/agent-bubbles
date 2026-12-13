import assert from 'node:assert/strict';
import { execFile, execSync, spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

import { exportNativeTheme } from 'agent-bubbles/native-theme';
import { formatDoctorReport, runDoctor } from 'agent-bubbles/adapters/doctor';
import { HOST_LABELS, SUPPORTED_ORIGINS } from '../extension/controller.mjs';
import { THEME_PAGES } from '../playground/theme-pages.mjs';
import { BUILTIN_PRESETS } from '../src/core/recipe.mjs';

const cliPath = fileURLToPath(new URL('../bin/cli.mjs', import.meta.url));
const repoRoot = resolve(fileURLToPath(new URL('../', import.meta.url)));
const examplesDir = join(repoRoot, 'examples', 'recipes');
const execFileAsync = promisify(execFile);

const ALL_NATIVE_FORMATS = [
  'codex',
  'opencode',
  'vscode',
  'zed',
  'css-vars',
  'tailwind',
  'base16',
  'ghostty',
  'alacritty',
  'wezterm',
  'kitty',
  'warp',
];

const ALL_IMPORT_FORMATS = [
  'vscode',
  'zed',
  'base16',
  'css-vars',
  'ghostty',
  'kitty',
  'alacritty',
];

function runCli(args, { cwd = repoRoot } = {}) {
  return spawnSync(process.execPath, [cliPath, ...args], { cwd, encoding: 'utf8' });
}

function makeTempDir(t, prefix = 'ab-wave5-cli-') {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), prefix)));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function trySymlinkSync(target, linkPath, type) {
  try {
    symlinkSync(target, linkPath, type);
    return true;
  } catch (err) {
    if (process.platform === 'win32' && (err?.code === 'EPERM' || err?.code === 'EACCES')) {
      return false;
    }
    throw err;
  }
}

// ---------------------------------------------------------------------------
// 1. `agent-bubbles export-native` across all 12 ecosystem formats
// ---------------------------------------------------------------------------

test('export-native supports all 12 formats via --format and --target with --preset, --recipe, --mode, --json and --out', t => {
  assert.deepEqual([...exportNativeTheme.formats], ALL_NATIVE_FORMATS);
  const dir = makeTempDir(t);
  const mochaFile = join(examplesDir, 'catppuccin-mocha.json');
  const mochaRecipe = JSON.parse(readFileSync(mochaFile, 'utf8'));

  for (const format of ALL_NATIVE_FORMATS) {
    for (const mode of ['dark', 'light']) {
      // --format with --recipe + --json
      const jsonRes = runCli([
        'export-native', '--format', format, '--mode', mode, '--recipe', mochaFile, '--json',
      ]);
      assert.equal(jsonRes.status, 0, `${format}/${mode}: ${jsonRes.stderr}`);
      const payload = JSON.parse(jsonRes.stdout);
      const expected = exportNativeTheme(mochaRecipe, { format, mode });

      assert.deepEqual(Object.keys(payload).sort(), ['colors', 'filename', 'format', 'mime', 'mode', 'text']);
      assert.equal(payload.format, format);
      assert.equal(payload.mode, mode);
      assert.equal(payload.filename, expected.filename);
      assert.equal(payload.mime, expected.mime);
      assert.equal(payload.text, expected.text);
      assert.deepEqual(payload.colors, expected.colors);

      // Verify metadata preservation for named recipe files on non-legacy formats
      if (['vscode', 'zed', 'css-vars', 'tailwind', 'base16', 'ghostty', 'alacritty', 'wezterm', 'kitty', 'warp'].includes(format)) {
        assert.match(payload.filename, /^agent-bubbles-catppuccin-mocha-(?:dark|light)\./);
      }

      // --target alias with --preset + --out (nested directory auto-created atomically)
      const outPath = join(dir, format, mode, expected.filename);
      const presetExpected = exportNativeTheme({ basePreset: 'cyber-neon' }, { target: format, mode });
      const writeRes = runCli([
        'export-native', '--target', format, '--mode', mode, '--preset', 'cyber-neon', '--out', outPath,
      ]);
      assert.equal(writeRes.status, 0, `${format}/${mode} --out: ${writeRes.stderr}`);
      assert.equal(writeRes.stdout.trim(), outPath);
      assert.equal(readFileSync(outPath, 'utf8'), presetExpected.text);
    }
  }

  // Format-specific structural spot checks
  const vscodeJson = JSON.parse(
    runCli(['export-native', '--format', 'vscode', '--mode', 'dark', '--preset', 'winter-snow']).stdout,
  );
  assert.ok(vscodeJson['workbench.colorCustomizations']['editor.background']);
  assert.ok(vscodeJson['workbench.colorCustomizations']['chat.requestBackground']);

  const zedJson = JSON.parse(
    runCli(['export-native', '--format', 'zed', '--mode', 'light', '--recipe', mochaFile]).stdout,
  );
  assert.equal(zedJson.$schema, 'https://zed.dev/schema/themes/v0.2.0.json');
  assert.equal(zedJson.name, 'Agent Bubbles — Catppuccin Mocha');
  assert.equal(zedJson.themes[0].appearance, 'light');

  const cssVarsScoped = runCli([
    'export-native', '--format', 'css-vars', '--mode', 'dark', '--preset', 'sakura-breeze', '--slug', 'sakura-custom',
  ]);
  assert.equal(cssVarsScoped.status, 0, cssVarsScoped.stderr);
  assert.match(cssVarsScoped.stdout, /\[data-theme="sakura-custom"\]\s*\{/);
  assert.match(cssVarsScoped.stdout, /--ab-user-bg:/);

  const tailwindOut = runCli([
    'export-native', '--format', 'tailwind', '--mode', 'dark', '--preset', 'pixel-retro',
  ]);
  assert.equal(tailwindOut.status, 0, tailwindOut.stderr);
  assert.match(tailwindOut.stdout, /@theme\s*\{/);
  assert.match(tailwindOut.stdout, /--color-chat-user:/);

  const base16Out = runCli([
    'export-native', '--format', 'base16', '--mode', 'dark', '--recipe', mochaFile,
  ]);
  assert.equal(base16Out.status, 0, base16Out.stderr);
  assert.match(base16Out.stdout, /^system: "base16"$/m);
  assert.match(base16Out.stdout, /^variant: "dark"$/m);
  assert.match(base16Out.stdout, /^  base00: "#[0-9a-f]{6}"$/m);
  assert.match(base16Out.stdout, /^  base0F: "#[0-9a-f]{6}"$/m);

  const ghosttyOut = runCli([
    'export-native', '--format', 'ghostty', '--mode', 'dark', '--recipe', mochaFile,
  ]);
  assert.equal(ghosttyOut.status, 0, ghosttyOut.stderr);
  assert.match(ghosttyOut.stdout, /^background = #[0-9a-f]{6}$/m);
  assert.match(ghosttyOut.stdout, /^foreground = #[0-9a-f]{6}$/m);
  assert.match(ghosttyOut.stdout, /^cursor-color = #[0-9a-f]{6}$/m);
  assert.match(ghosttyOut.stdout, /^palette = 0=#[0-9a-f]{6}$/m);
  assert.match(ghosttyOut.stdout, /^palette = 15=#[0-9a-f]{6}$/m);

  const alacrittyOut = runCli([
    'export-native', '--format', 'alacritty', '--mode', 'light', '--recipe', mochaFile,
  ]);
  assert.equal(alacrittyOut.status, 0, alacrittyOut.stderr);
  assert.match(alacrittyOut.stdout, /^\[colors\.primary\]$/m);
  assert.match(alacrittyOut.stdout, /^\[colors\.cursor\]$/m);
  assert.match(alacrittyOut.stdout, /^\[colors\.selection\]$/m);
  assert.match(alacrittyOut.stdout, /^\[colors\.normal\]$/m);
  assert.match(alacrittyOut.stdout, /^\[colors\.bright\]$/m);

  const weztermOut = runCli([
    'export-native', '--format', 'wezterm', '--mode', 'dark', '--recipe', mochaFile,
  ]);
  assert.equal(weztermOut.status, 0, weztermOut.stderr);
  assert.match(weztermOut.stdout, /^\[colors\]$/m);
  assert.match(weztermOut.stdout, /^ansi = \[$/m);
  assert.match(weztermOut.stdout, /^brights = \[$/m);
  assert.match(weztermOut.stdout, /^\[metadata\]$/m);

  const kittyOut = runCli([
    'export-native', '--format', 'kitty', '--mode', 'dark', '--recipe', mochaFile,
  ]);
  assert.equal(kittyOut.status, 0, kittyOut.stderr);
  assert.match(kittyOut.stdout, /^foreground #[0-9a-f]{6}$/m);
  assert.match(kittyOut.stdout, /^background #[0-9a-f]{6}$/m);
  assert.match(kittyOut.stdout, /^color0 #[0-9a-f]{6}$/m);
  assert.match(kittyOut.stdout, /^color15 #[0-9a-f]{6}$/m);

  const warpOut = runCli([
    'export-native', '--format', 'warp', '--mode', 'light', '--recipe', mochaFile,
  ]);
  assert.equal(warpOut.status, 0, warpOut.stderr);
  assert.match(warpOut.stdout, /^details: lighter$/m);
  assert.match(warpOut.stdout, /^terminal_colors:$/m);
  assert.match(warpOut.stdout, /^  normal:$/m);
  assert.match(warpOut.stdout, /^  bright:$/m);

  // Combined --out + --json writes file and reports out path in JSON payload
  const comboOut = join(dir, 'combo', 'tokens.css');
  const comboRes = runCli([
    'export-native', '--format', 'css-vars', '--mode', 'light', '--preset', 'paper-journal', '--out', comboOut, '--json',
  ]);
  assert.equal(comboRes.status, 0, comboRes.stderr);
  const comboPayload = JSON.parse(comboRes.stdout);
  assert.equal(comboPayload.out, comboOut);
  assert.equal(readFileSync(comboOut, 'utf8'), comboPayload.text);
});

test('export-native refuses .app bundles, symlinks, directories, conflicting flags, and invalid formats', t => {
  const dir = makeTempDir(t);

  // 1. Direct .app bundle refusal
  const directApp = join(dir, 'FakeApp.app', 'Contents', 'Resources', 'theme.json');
  const directRes = runCli(['export-native', '--format', 'vscode', '--preset', 'imessage', '--out', directApp]);
  assert.equal(directRes.status, 1);
  assert.match(directRes.stderr, /application bundle/i);
  assert.equal(existsSync(directApp), false);

  // 1b. Direct .app bundle refusal & symlink refusal for terminal formats (base16, ghostty, alacritty, wezterm, kitty, warp)
  for (const [fmt, ext] of [
    ['base16', '.base16.yaml'],
    ['ghostty', '.ghostty'],
    ['alacritty', '.alacritty.toml'],
    ['wezterm', '.wezterm.toml'],
    ['kitty', '.kitty.conf'],
    ['warp', '.warp.yaml'],
  ]) {
    const appTarget = join(dir, 'TerminalHost.app', 'Contents', 'Resources', `theme${ext}`);
    const appRes = runCli(['export-native', '--format', fmt, '--preset', 'cyber-neon', '--out', appTarget]);
    assert.equal(appRes.status, 1, `${fmt} must refuse .app target`);
    assert.match(appRes.stderr, /application bundle/i);
    assert.equal(existsSync(appTarget), false);

    const keepFile = join(dir, `keep-${fmt}${ext}`);
    const linkFile = join(dir, `link-${fmt}${ext}`);
    writeFileSync(keepFile, '# untouched\n');
    if (trySymlinkSync(keepFile, linkFile)) {
      const linkRes = runCli(['export-native', '--format', fmt, '--preset', 'cyber-neon', '--out', linkFile]);
      assert.equal(linkRes.status, 1, `${fmt} must refuse symlink target`);
      assert.match(linkRes.stderr, /symbolic link/i);
      assert.equal(readFileSync(keepFile, 'utf8'), '# untouched\n');
    }
  }

  // 2. Symlinked parent directory pointing into .app bundle
  const hiddenApp = join(dir, 'Hidden.app', 'Contents');
  mkdirSync(hiddenApp, { recursive: true });
  const linkParent = join(dir, 'link-to-app');
  if (trySymlinkSync(hiddenApp, linkParent, 'dir')) {
    const viaLink = join(linkParent, 'tokens.css');
    const viaLinkRes = runCli(['export-native', '--format', 'tailwind', '--preset', 'cyber-neon', '--out', viaLink]);
    assert.equal(viaLinkRes.status, 1);
    assert.match(viaLinkRes.stderr, /application bundle/i);
    assert.equal(existsSync(join(hiddenApp, 'tokens.css')), false);
  }

  // 3. Existing symlink file target (live)
  const realFile = join(dir, 'real.json');
  const symFile = join(dir, 'sym.json');
  writeFileSync(realFile, '{"untouched":true}\n');
  if (trySymlinkSync(realFile, symFile)) {
    const symRes = runCli(['export-native', '--format', 'zed', '--preset', 'cyber-neon', '--out', symFile]);
    assert.equal(symRes.status, 1);
    assert.match(symRes.stderr, /symbolic link/i);
    assert.equal(readFileSync(realFile, 'utf8'), '{"untouched":true}\n');
  }

  // 4. Dangling symlink file target
  const danglingSym = join(dir, 'dangling.css');
  if (trySymlinkSync(join(dir, 'missing-target.css'), danglingSym)) {
    const danglingRes = runCli(['export-native', '--format', 'css-vars', '--preset', 'imessage', '--out', danglingSym]);
    assert.equal(danglingRes.status, 1);
    assert.match(danglingRes.stderr, /symbolic link/i);
    assert.equal(existsSync(join(dir, 'missing-target.css')), false);
  }

  // 5. Directory & empty --out refusal
  assert.equal(runCli(['export-native', '--format', 'codex', '--out', dir]).status, 1);
  assert.equal(runCli(['export-native', '--format', 'codex', '--out', '   ']).status, 1);

  // 6. Invalid format & conflicting --target / --format
  const badFmt = runCli(['export-native', '--format', 'sublime', '--preset', 'imessage']);
  assert.equal(badFmt.status, 1);
  assert.match(badFmt.stderr, /unsupported native theme target/i);
  assert.match(badFmt.stderr, /vscode.*zed.*css-vars.*tailwind.*base16.*ghostty.*alacritty.*wezterm.*kitty.*warp/i);

  const conflict = runCli(['export-native', '--target', 'codex', '--format', 'vscode', '--preset', 'imessage']);
  assert.equal(conflict.status, 1);
  assert.match(conflict.stderr, /conflicting/i);

  // Matching --target and --format succeeds
  const matching = runCli(['export-native', '--target', 'zed', '--format', 'zed', '--preset', 'imessage', '--json']);
  assert.equal(matching.status, 0, matching.stderr);
  assert.equal(JSON.parse(matching.stdout).format, 'zed');
});

// ---------------------------------------------------------------------------
// 2. Actionable `doctor --fix-hint` diagnostics across darwin / win32 / linux
// ---------------------------------------------------------------------------

test('doctor --fix-hint generates OS-specific actionable commands across darwin, win32, and linux without mutating files', async t => {
  const dir = makeTempDir(t);
  const missingUserDir = join(dir, 'never-created');
  const unreachable = { status: 'unreachable', reachable: false };
  const ready = { status: 'ready', reachable: true, port: 41326, windowCount: 2 };
  const noChat = { status: 'no-chat-window', reachable: true, port: 9223, windowCount: 0 };

  // A. macOS (darwin): installed & running-without-cdp vs installed & ready vs missing app
  const darwinReport = await runDoctor({
    userDir: missingUserDir,
    platform: 'darwin',
    fixHints: true,
    exists: p => p === '/Applications/Antigravity.app' || p === '/Applications/ChatGPT.app',
    probe: ({ target }) => ({ antigravity: unreachable, codex: ready, dsh: unreachable })[target],
    isRunning: target => target === 'antigravity',
    inspectAutostart: () => ({
      installed: true,
      running: false,
      matchesUserDir: true,
      targets: ['antigravity'],
      servicePath: '/Users/dev/Library/LaunchAgents/com.agent-bubbles.watch.plist',
      error: null,
    }),
  });

  assert.equal(darwinReport.ok, true);
  assert.equal(darwinReport.platform, 'darwin');
  assert.deepEqual(darwinReport.fixHints, []);
  // Must remain strictly read-only
  assert.equal(existsSync(missingUserDir), false);

  const [agMac, codexMac, dshMac] = darwinReport.hosts;
  assert.deepEqual(agMac.diagnostics, {
    platform: 'darwin',
    appInstalled: true,
    appRunning: true,
    savedRecipeStatus: 'missing',
    cdpStatus: 'running-without-cdp',
    autostartStatus: 'stopped',
  });
  const agMacCmds = agMac.fixHints.flatMap(h => h.commands).join('\n');
  assert.match(agMacCmds, /osascript -e 'quit app "Antigravity"'/);
  assert.match(agMacCmds, /open -a \/Applications\/Antigravity\.app --args --remote-debugging-port=0/);
  assert.match(agMacCmds, /launchctl kickstart -k/);
  assert.match(agMacCmds, /agent-bubbles export-recipe/);

  assert.equal(codexMac.diagnostics.cdpStatus, 'ready');
  assert.ok(codexMac.fixHints.some(h => h.category === 'cdp' && h.commands.some(c => c.includes('agent-bubbles inject --target codex --port 41326'))));
  assert.ok(codexMac.fixHints.some(h => h.category === 'autostart' && /macOS LaunchAgent/.test(h.title)));

  assert.equal(dshMac.diagnostics.appInstalled, false);
  assert.equal(dshMac.diagnostics.cdpStatus, 'not-running');
  assert.ok(dshMac.fixHints.some(h => h.category === 'install' && h.commands.some(c => c.includes('--app-path "/Applications/DSH Desktop.app"'))));

  const darwinText = formatDoctorReport(darwinReport);
  assert.match(darwinText, /Fix hints \(macOS\):/);
  assert.match(darwinText, /\[cdp\] Antigravity is running without remote debugging/);
  assert.match(darwinText, /\[autostart\] Autostart watcher is installed but stopped on macOS/);
  assert.match(darwinText, /\[install\] DSH Harness Desktop not detected in standard macOS locations/);

  // B. Windows (win32): installed + not-running + invalid saved recipe + stopped schtasks + unsupported Node
  const winUserDir = join(dir, 'win-user');
  mkdirSync(winUserDir, { recursive: true });
  const badCodexRecipe = join(winUserDir, 'agent-bubbles.codex.recipe.json');
  writeFileSync(badCodexRecipe, '{ broken json');

  const winReport = await runDoctor({
    userDir: winUserDir,
    platform: 'win32',
    nodeVersion: '20.11.0',
    fixHints: true,
    env: { LOCALAPPDATA: 'C:\\Users\\Ada\\AppData\\Local', Path: '' },
    exists: p => p === 'C:\\Users\\Ada\\AppData\\Local\\Programs\\OpenAI\\ChatGPT\\ChatGPT.exe',
    probe: ({ target }) => ({ antigravity: unreachable, codex: unreachable, dsh: noChat })[target],
    isRunning: target => target === 'dsh',
    inspectAutostart: () => ({
      installed: true,
      running: false,
      matchesUserDir: true,
      targets: ['codex'],
      servicePath: 'C:\\Users\\Ada\\.gemini\\antigravity\\codex-theme\\user\\AgentBubblesWatch.vbs',
      error: null,
    }),
  });

  assert.equal(winReport.ok, false);
  assert.equal(winReport.platform, 'win32');
  assert.equal(winReport.fixHints.length, 1);
  assert.equal(winReport.fixHints[0].category, 'node');
  assert.ok(winReport.fixHints[0].commands.some(c => /winget install/.test(c)));

  const [agWin, codexWin, dshWin] = winReport.hosts;
  assert.equal(agWin.diagnostics.appInstalled, false);
  assert.ok(agWin.fixHints.some(h => h.category === 'install' && h.commands.some(c => c.includes('Antigravity.exe'))));

  assert.equal(codexWin.diagnostics.appInstalled, true);
  assert.equal(codexWin.diagnostics.savedRecipeStatus, 'invalid');
  assert.equal(codexWin.diagnostics.cdpStatus, 'not-running');
  assert.equal(codexWin.diagnostics.autostartStatus, 'stopped');
  const codexWinCmds = codexWin.fixHints.flatMap(h => h.commands).join('\n');
  assert.match(codexWinCmds, /& "C:\\Users\\Ada\\AppData\\Local\\Programs\\OpenAI\\ChatGPT\\ChatGPT\.exe" --remote-debugging-port=9223/);
  assert.match(codexWinCmds, /agent-bubbles validate/);
  assert.match(codexWinCmds, /schtasks \/Run \/TN AgentBubblesWatch/);

  assert.equal(dshWin.diagnostics.cdpStatus, 'no-chat-window');
  assert.ok(dshWin.fixHints.some(h => h.category === 'cdp' && h.commands.some(c => c.includes('agent-bubbles inject --target dsh --port 9223'))));

  const winText = formatDoctorReport(winReport);
  assert.match(winText, /Fix hints \(Windows\):/);
  assert.match(winText, /winget install OpenJS\.NodeJS\.LTS/);
  assert.match(winText, /schtasks \/Run \/TN AgentBubblesWatch/);

  // C. Linux (linux): installed + unreachable (unknown process state) + valid saved recipe + systemd autostart
  const linuxUserDir = join(dir, 'linux-user');
  mkdirSync(linuxUserDir, { recursive: true });
  const validDshRecipe = join(linuxUserDir, 'agent-bubbles.dsh.recipe.json');
  writeFileSync(validDshRecipe, JSON.stringify({ basePreset: 'cyber-neon' }));

  const linuxReport = await runDoctor({
    userDir: linuxUserDir,
    platform: 'linux',
    fixHints: true,
    env: { PATH: '/usr/local/bin' },
    exists: p => p === '/opt/DSH Desktop/dsh-desktop',
    probe: () => unreachable,
    isRunning: () => null,
    inspectAutostart: () => ({
      installed: true,
      running: false,
      matchesUserDir: true,
      targets: ['dsh'],
      servicePath: '/home/dev/.config/systemd/user/agent-bubbles-watch.service',
      error: null,
    }),
  });

  const [, , dshLinux] = linuxReport.hosts;
  assert.equal(dshLinux.diagnostics.appInstalled, true);
  assert.equal(dshLinux.diagnostics.appRunning, null);
  assert.equal(dshLinux.diagnostics.savedRecipeStatus, 'valid');
  assert.equal(dshLinux.diagnostics.cdpStatus, 'unreachable');
  assert.equal(dshLinux.diagnostics.autostartStatus, 'stopped');
  const dshLinuxCmds = dshLinux.fixHints.flatMap(h => h.commands).join('\n');
  assert.match(dshLinuxCmds, /"\/opt\/DSH Desktop\/dsh-desktop" --remote-debugging-port=9224/);
  assert.match(dshLinuxCmds, /systemctl --user restart agent-bubbles-watch\.service/);
  // Valid recipe should not emit a missing/invalid recipe hint
  assert.equal(dshLinux.fixHints.some(h => h.category === 'recipe'), false);

  const linuxText = formatDoctorReport(linuxReport);
  assert.match(linuxText, /Fix hints \(Linux\):/);
  assert.match(linuxText, /systemctl --user restart agent-bubbles-watch\.service/);
});

test('doctor --fix-hint CLI outputs human hints and structured JSON cleanly while preserving default doctor schema', async t => {
  const dir = makeTempDir(t);
  const userDir = join(dir, 'cli-doctor');
  mkdirSync(userDir, { recursive: true });
  const validRecipe = join(userDir, 'agent-bubbles.codex.recipe.json');
  writeFileSync(validRecipe, JSON.stringify({ basePreset: 'winter-snow' }));

  // Spin up mock CDP server for codex
  const server = createServer((_req, res) => {
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify([{
      id: 'chat-1',
      type: 'page',
      url: 'app://-/chat',
      webSocketDebuggerUrl: `ws://127.0.0.1:${server.address().port}/devtools/page/chat-1`,
    }]));
  });
  await new Promise(done => server.listen(0, '127.0.0.1', done));
  t.after(() => new Promise(done => { server.close(done); server.closeAllConnections(); }));
  const port = String(server.address().port);

  // 1. Default doctor --json stays backward compatible (no fixHints / diagnostics keys)
  const { stdout: defaultStdout } = await execFileAsync(process.execPath, [
    cliPath, 'doctor', '--target', 'codex', '--port', port, '--user-dir', userDir, '--json',
  ]);
  const defaultPayload = JSON.parse(defaultStdout);
  assert.equal(defaultPayload.ok, true);
  assert.equal('fixHints' in defaultPayload, false);
  assert.equal('diagnostics' in defaultPayload.hosts[0], false);
  assert.equal('fixHints' in defaultPayload.hosts[0], false);

  // 2. doctor --fix-hint --json includes platform, diagnostics, and copy-pasteable commands
  const { stdout: hintJsonStdout } = await execFileAsync(process.execPath, [
    cliPath, 'doctor', '--target', 'codex', '--port', port, '--user-dir', userDir, '--fix-hint', '--json',
  ]);
  const hintPayload = JSON.parse(hintJsonStdout);
  assert.equal(hintPayload.ok, true);
  assert.equal(hintPayload.platform, process.platform);
  assert.deepEqual(hintPayload.fixHints, []);
  const [codexHost] = hintPayload.hosts;
  assert.equal(codexHost.status, 'ready');
  assert.equal(codexHost.diagnostics.cdpStatus, 'ready');
  assert.equal(codexHost.diagnostics.savedRecipeStatus, 'valid');
  assert.ok(codexHost.fixHints.some(h => h.category === 'cdp' && h.commands.some(c => c.includes(`--port ${port}`) && c.includes(validRecipe))));

  // 3. doctor --fix-hint human-readable output prints Fix hints block
  const { stdout: hintHumanStdout } = await execFileAsync(process.execPath, [
    cliPath, 'doctor', '--target', 'codex', '--port', port, '--user-dir', userDir, '--fix-hint',
  ]);
  assert.match(hintHumanStdout, /✔ Codex Desktop — ready/);
  assert.match(hintHumanStdout, /Fix hints \(/);
  assert.match(hintHumanStdout, /\[cdp\] Codex Desktop CDP is reachable on port/);
  assert.match(hintHumanStdout, new RegExp(`agent-bubbles inject --target codex --port ${port}`));

  // 4. Corrupt Antigravity integration markers surface repair commands and exit 1
  const corruptDir = join(dir, 'corrupt-ag');
  mkdirSync(corruptDir, { recursive: true });
  writeFileSync(join(corruptDir, 'custom.css'), '/* >>> agent-bubbles:start >>> */\n');
  const corruptRes = runCli([
    'doctor', '--target', 'antigravity', '--port-file', join(dir, 'absent-port'), '--user-dir', corruptDir, '--fix-hint', '--json',
  ]);
  assert.equal(corruptRes.status, 1);
  const corruptPayload = JSON.parse(corruptRes.stdout);
  assert.equal(corruptPayload.ok, false);
  const markerHint = corruptPayload.hosts[0].fixHints.find(h => h.category === 'markers');
  assert.ok(markerHint);
  assert.equal(markerHint.severity, 'error');
  assert.ok(markerHint.commands.some(c => c.includes('uninstall-codex-theme')));
  assert.ok(markerHint.commands.some(c => c.includes('install-codex-theme')));
});

// ---------------------------------------------------------------------------
// 3. `agent-bubbles info [--json]` & `--help`
// ---------------------------------------------------------------------------

test('agent-bubbles info prints concise environment, targets, dynamic theme catalog, 12 native export and 7 import formats', () => {
  const pkg = JSON.parse(readFileSync(join(repoRoot, 'package.json'), 'utf8'));
  const expectedPresets = Object.keys(BUILTIN_PRESETS).length;
  const expectedRecipes = readdirSync(examplesDir).filter(f => f.endsWith('.json')).sort();
  const expectedTotal = expectedPresets + expectedRecipes.length;
  assert.equal(expectedTotal, THEME_PAGES.length);
  assert.ok(expectedTotal >= 26);

  const jsonRes = runCli(['info', '--json']);
  assert.equal(jsonRes.status, 0, jsonRes.stderr);
  const info = JSON.parse(jsonRes.stdout);

  assert.equal(info.name, pkg.name);
  assert.equal(info.version, pkg.version);
  assert.equal(info.schemaVersion, 2);
  assert.equal(info.license, 'MIT');
  assert.equal(info.environment.node, process.version);
  assert.equal(info.environment.platform, process.platform);
  assert.equal(info.environment.arch, process.arch);
  assert.ok(typeof info.environment.release === 'string' && info.environment.release.length > 0);

  assert.deepEqual(info.targets.all, ['generic', 'antigravity', 'codex', 'dsh']);
  assert.deepEqual(info.targets.desktop.map(t => t.id), ['antigravity', 'codex', 'dsh']);
  assert.ok(SUPPORTED_ORIGINS.length >= 12);
  assert.equal(info.targets.web.length, SUPPORTED_ORIGINS.length);
  assert.deepEqual(
    info.targets.web.map(s => s.origin),
    [...SUPPORTED_ORIGINS],
  );
  assert.deepEqual(
    info.targets.web.map(s => s.name),
    SUPPORTED_ORIGINS.map(origin => HOST_LABELS[origin]),
  );
  assert.deepEqual(
    info.targets.web.map(s => s.id),
    SUPPORTED_ORIGINS.map(origin => HOST_LABELS[origin].toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')),
  );

  assert.equal(info.catalog.presetsCount, expectedPresets);
  assert.equal(info.catalog.recipesCount, expectedRecipes.length);
  assert.equal(info.catalog.total, expectedTotal);

  assert.deepEqual(info.nativeExportFormats.map(f => f.id), ALL_NATIVE_FORMATS);
  for (const fmt of info.nativeExportFormats) {
    assert.ok(typeof fmt.ecosystem === 'string' && fmt.ecosystem.length > 0, `${fmt.id} ecosystem`);
    assert.ok(typeof fmt.extension === 'string' && fmt.extension.startsWith('.'), `${fmt.id} extension`);
    assert.ok(typeof fmt.installPath === 'string' && fmt.installPath.length > 0, `${fmt.id} installPath`);
  }
  const byId = Object.fromEntries(info.nativeExportFormats.map(f => [f.id, f]));
  assert.equal(byId.base16.extension, '.base16.yaml');
  assert.match(byId.base16.installPath, /base16/);
  assert.equal(byId.ghostty.extension, '.ghostty');
  assert.match(byId.ghostty.installPath, /ghostty\/themes/);
  assert.equal(byId.alacritty.extension, '.alacritty.toml');
  assert.match(byId.alacritty.installPath, /alacritty\/themes/);
  assert.equal(byId.wezterm.extension, '.wezterm.toml');
  assert.match(byId.wezterm.installPath, /wezterm\/colors/);
  assert.equal(byId.kitty.extension, '.kitty.conf');
  assert.match(byId.kitty.installPath, /kitty\/themes/);
  assert.equal(byId.warp.extension, '.warp.yaml');
  assert.match(byId.warp.installPath, /\.warp\/themes/);

  assert.deepEqual(info.importThemeFormats.map(f => f.id), ALL_IMPORT_FORMATS);
  for (const fmt of info.importThemeFormats) {
    assert.ok(typeof fmt.label === 'string' && fmt.label.length > 0, `${fmt.id} label`);
  }
  assert.deepEqual(info.harmonyRules, [
    'analogous',
    'complementary',
    'triadic',
    'split-complementary',
    'monochrome',
    'tetradic',
  ]);
  assert.deepEqual(info.harmonyVibes, [
    'midnight',
    'glass',
    'nordic',
    'pastel',
    'editorial',
    'cyber',
  ]);
  assert.ok(Array.isArray(info.commands) && info.commands.includes('generate-theme'));
  assert.ok(info.commands.includes('apply'));
  assert.deepEqual(info.personas.builtin, ['gemini', 'claude', 'chatgpt', 'deepseek']);
  assert.deepEqual(info.personas.additional, ['qwen', 'grok', 'kimi']);

  // Human-readable output
  const humanRes = runCli(['info']);
  assert.equal(humanRes.status, 0, humanRes.stderr);
  assert.match(humanRes.stdout, new RegExp(`Agent Bubbles v${pkg.version.replaceAll('.', '\\.')}`));
  assert.match(humanRes.stdout, /Environment:\s+Node v\d+/);
  assert.match(humanRes.stdout, /Desktop hosts:.*antigravity.*codex.*dsh/);
  const expectedWebList = SUPPORTED_ORIGINS
    .map(origin => HOST_LABELS[origin].replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .join(', ');
  assert.match(
    humanRes.stdout,
    new RegExp(`Web targets:.*${SUPPORTED_ORIGINS.length} extension sites \\(${expectedWebList}\\)`),
  );
  assert.match(
    humanRes.stdout,
    new RegExp(`Theme catalog:\\s+${expectedTotal} themes \\(${expectedPresets} built-in presets \\+ ${expectedRecipes.length} example recipes\\)`),
  );
  assert.match(
    humanRes.stdout,
    /Native export:\s+12 formats \(codex, opencode, vscode, zed, css-vars, tailwind, base16, ghostty, alacritty, wezterm, kitty, warp\)/,
  );
  assert.match(
    humanRes.stdout,
    /Theme import:\s+7 formats \(vscode, zed, base16, css-vars, ghostty, kitty, alacritty\)/,
  );
  assert.match(
    humanRes.stdout,
    /Harmony gen:\s+6 rules \(analogous, complementary, triadic, split-complementary, monochrome, tetradic\) × 6 vibes \(midnight, glass, nordic, pastel, editorial, cyber\) via generate-theme/,
  );

  // Help mentions all 12 export-native formats, --all <out-dir>, all 7 import formats, generate-theme, themes --preview, doctor --fix-hint, diff, info, and bench
  const helpRes = runCli(['--help']);
  assert.equal(helpRes.status, 0);
  assert.match(helpRes.stdout, /--version/);
  assert.match(helpRes.stdout, /\bapply\b/);
  assert.match(helpRes.stdout, /\binfo\b/);
  assert.match(helpRes.stdout, /\bgenerate-theme\b/);
  assert.match(helpRes.stdout, /--harmony analogous\|complementary\|triadic\|split-complementary\|monochrome\|tetradic/);
  assert.match(helpRes.stdout, /--vibe midnight\|glass\|nordic\|pastel\|editorial\|cyber/);
  assert.match(helpRes.stdout, /--export-all <out-dir>/);
  assert.match(helpRes.stdout, /\bdiff\b/);
  assert.match(helpRes.stdout, /--exit-code/);
  assert.match(helpRes.stdout, /\bbench\b/);
  assert.match(helpRes.stdout, /--fix-hint/);
  assert.match(helpRes.stdout, /--preview/);
  assert.match(helpRes.stdout, /codex\|opencode\|vscode\|zed\|css-vars\|tailwind\|base16\|ghostty\|alacritty\|wezterm\|kitty\|warp/);
  assert.match(helpRes.stdout, /export-native \[<preset-or-recipe>\] --all <out-dir>/);
  assert.match(helpRes.stdout, /auto\|vscode\|zed\|base16\|css-vars\|ghostty\|kitty\|alacritty/);
  assert.match(helpRes.stdout, /wezterm\/colors/);
  assert.match(helpRes.stdout, /kitty\/themes/);
  assert.match(helpRes.stdout, /\.warp\/themes/);

  const exportHelpRes = runCli(['export-native', '--help']);
  assert.equal(exportHelpRes.status, 0);
  assert.match(exportHelpRes.stdout, /--all <out-dir>/);
  assert.match(exportHelpRes.stdout, /12 ecosystem formats/);

  const harmonyHelpRes = runCli(['generate-theme', '--help']);
  assert.equal(harmonyHelpRes.status, 0);
  assert.match(harmonyHelpRes.stdout, /generate-theme \[--seed\] <#hex>/);
  assert.match(harmonyHelpRes.stdout, /--contrast AA\|AAA/);
  assert.match(harmonyHelpRes.stdout, /--export-all <out-dir>/);

  const applyHelpRes = runCli(['apply', '--help']);
  assert.equal(applyHelpRes.status, 0);
  assert.match(applyHelpRes.stdout, /\bapply <slug-or-preset-or-recipe-file-or-#r-token>/);
  assert.match(applyHelpRes.stdout, /--target antigravity\|codex\|dsh\|all/);
  assert.match(applyHelpRes.stdout, /--typing-fx <fx>/);
  assert.match(applyHelpRes.stdout, /--no-backup/);
});

// ---------------------------------------------------------------------------
// 4. `npm run bench`, `agent-bubbles bench`, and `package.json` packaging wiring
// ---------------------------------------------------------------------------

test('npm run bench and CLI bench execute with --iterations 50 --json and package.json ships docs/benchmarks.md cleanly', t => {
  const pkg = JSON.parse(readFileSync(join(repoRoot, 'package.json'), 'utf8'));
  assert.equal(pkg.scripts.bench, 'node scripts/benchmark.mjs');
  assert.ok(pkg.files.includes('docs/benchmarks.md'));

  // Run `npm run bench -- --iterations 50 --json`
  const npmBench = spawnSync('npm', ['run', '--silent', 'bench', '--', '--iterations', '50', '--json'], {
    cwd: repoRoot,
    encoding: 'utf8',
    shell: process.platform === 'win32',
  });
  assert.equal(npmBench.status, 0, npmBench.stderr);
  const benchData = JSON.parse(npmBench.stdout);
  const expectedTotal = THEME_PAGES.length;
  assert.equal(benchData.meta.iterations, 50);
  assert.equal(benchData.catalogSweep.themeCount, expectedTotal);
  assert.equal(benchData.hotPaths.length, 5);
  assert.equal(benchData.bundles.length, 12);
  assert.equal(benchData.engineBenchmarks.length, 4);
  assert.deepEqual(
    benchData.engineBenchmarks.map(row => row.name),
    [
      'generateHarmonyTheme (AA, dark+light)',
      'generateHarmonyTheme (AAA, dark+light)',
      'exportNativeTheme (all 12 formats)',
      'importExternalTheme (all 7 formats, auto-detect)',
    ],
  );
  for (const row of benchData.engineBenchmarks) {
    assert.ok(Number.isFinite(row.iterations) && row.iterations > 0, `${row.id}: iterations`);
    assert.ok(Number.isFinite(row.totalMs) && row.totalMs > 0, `${row.id}: totalMs`);
    assert.ok(Number.isFinite(row.usPerOp) && row.usPerOp > 0, `${row.id}: usPerOp`);
    assert.ok(Number.isFinite(row.opsPerSec) && row.opsPerSec > 0, `${row.id}: opsPerSec`);
  }
  assert.equal(benchData.harmony.aa.passedCount, benchData.harmony.caseCount);
  assert.ok(benchData.harmony.aa.minRatio >= 4.5);
  assert.equal(benchData.harmony.aaa.passedCount, benchData.harmony.caseCount);
  assert.ok(benchData.harmony.aaa.minRatio >= 7.0);
  assert.equal(benchData.nativeExportSweep.theme, 'catppuccin-mocha');
  assert.equal(benchData.nativeExportSweep.formatCount, 12);
  assert.ok(Number.isFinite(benchData.nativeExportSweep.msPerSweep) && benchData.nativeExportSweep.msPerSweep > 0);
  assert.ok(Number.isFinite(benchData.nativeExportSweep.sweepsPerSec) && benchData.nativeExportSweep.sweepsPerSec > 0);
  assert.equal(benchData.themeImportSweep.formatCount, 7);
  assert.equal(benchData.themeImportSweep.autoDetectedCount, 7);
  assert.equal(benchData.themeImportSweep.validCount, 7);
  assert.equal(benchData.themeImportSweep.contrastPassedCount, 7);
  assert.ok(benchData.themeImportSweep.minRatio >= 4.5);
  assert.ok(Number.isFinite(benchData.themeImportSweep.msPerSweep) && benchData.themeImportSweep.msPerSweep > 0);
  assert.ok(Number.isFinite(benchData.themeImportSweep.sweepsPerSec) && benchData.themeImportSweep.sweepsPerSec > 0);

  // Run `agent-bubbles bench --iterations 50 --json`
  const cliBench = runCli(['bench', '--iterations', '50', '--json']);
  assert.equal(cliBench.status, 0, cliBench.stderr);
  const cliBenchData = JSON.parse(cliBench.stdout);
  assert.equal(cliBenchData.meta.iterations, 50);
  assert.equal(cliBenchData.catalogSweep.themeCount, expectedTotal);
  assert.equal(cliBenchData.engineBenchmarks.length, 4);

  // Human-readable Markdown report includes all flagship engine rows
  const cliBenchMd = runCli(['bench', '--iterations', '25']);
  assert.equal(cliBenchMd.status, 0, cliBenchMd.stderr);
  assert.match(cliBenchMd.stdout, /generateHarmonyTheme \(AA, dark\+light\)/);
  assert.match(cliBenchMd.stdout, /generateHarmonyTheme \(AAA, dark\+light\)/);
  assert.match(cliBenchMd.stdout, /exportNativeTheme \(all 12 formats\)/);
  assert.match(cliBenchMd.stdout, /importExternalTheme \(all 7 formats, auto-detect\)/);
  assert.match(cliBenchMd.stdout, /ms\/sweep/);
  assert.match(cliBenchMd.stdout, /sweeps\/sec/);

  // Reject invalid --iterations
  assert.equal(runCli(['bench', '--iterations', '0']).status, 1);
  assert.equal(runCli(['bench', '--iterations', 'abc']).status, 1);

  // Verify npm pack --dry-run includes docs/benchmarks.md and still excludes scripts/ and docs/retro/
  const cache = makeTempDir(t, 'ab-pack-bench-');
  const [pack] = JSON.parse(execSync('npm pack --dry-run --json --ignore-scripts', {
    cwd: repoRoot,
    encoding: 'utf8',
    env: { ...process.env, npm_config_cache: cache },
  }));
  const packedPaths = new Set(pack.files.map(file => file.path.replaceAll('\\', '/')));
  assert.ok(packedPaths.has('docs/benchmarks.md'), 'Expected docs/benchmarks.md in npm tarball');
  for (const filePath of packedPaths) {
    assert.doesNotMatch(filePath, /^scripts\//, 'scripts/ must stay excluded from npm tarball');
    assert.doesNotMatch(filePath, /^docs\/retro(?:\/|$)/, 'docs/retro/ must stay excluded from npm tarball');
  }
});
