#!/usr/bin/env node
import { parseArgs } from 'node:util';
import { writeFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { join, resolve, extname } from 'node:path';
import { buildArtifacts, getThemePackManifest, resolveCompileRecipe } from '../src/core/compile.mjs';
import { installToCodexTheme, uninstallFromCodexTheme } from '../src/adapters/antigravity/codex-theme.mjs';
import { createBackup, listBackups, restoreBackup } from '../src/adapters/backup.mjs';
import { injectIntoHost } from '../src/adapters/cdp.mjs';
import { defaultUserDir, desktopHost } from '../src/adapters/desktop-files.mjs';
import { getHost, TARGETS } from '../src/adapters/hosts.mjs';
import { moduleFlags, optionsFromFlags } from '../src/core/cli-flags.mjs';
import { runDoctor, formatDoctorReport } from '../src/adapters/doctor.mjs';
import { launchHost, resolveLaunchCommand } from '../src/adapters/launch.mjs';
import { installAutostart, uninstallAutostart } from '../src/adapters/autostart.mjs';
import { watchHost } from '../src/adapters/watch.mjs';
import { preview } from './preview.mjs';

const themeFlags = ['recipe', 'preset', 'skin', 'persona', 'mode', 'status', 'snowfall', 'character-pack',
  'mascot', ...Object.keys(moduleFlags)];
const bundleFlags = ['lean', 'bundle-all-modules'];
const commands = {
  list: [],
  doctor: ['target', 'port', 'port-file', 'user-dir', 'json'],
  setup: [...themeFlags, ...bundleFlags, 'target', 'user-dir', 'backup', 'app-path', 'dry-run', 'json'],
  backup: ['user-dir', 'out', 'json'],
  restore: ['from', 'user-dir', 'dry-run', 'json'],
  launch: [...themeFlags, ...bundleFlags, 'target', 'port', 'app-path', 'user-dir', 'wait', 'no-inject', 'dry-run'],
  watch: [...themeFlags, ...bundleFlags, 'target', 'port', 'port-file', 'user-dir', 'interval', 'clean-on-stop', 'auto-relaunch', 'defer-codex-theme', 'app-path'],
  'install-autostart': [...themeFlags, ...bundleFlags, 'target', 'user-dir', 'interval', 'app-path',
    'no-auto-relaunch', 'no-defer-codex-theme', 'no-start', 'dry-run', 'json'],
  'uninstall-autostart': ['user-dir', 'json'],
  build: [...themeFlags, ...bundleFlags, 'out', 'target'],
  'export-recipe': [...themeFlags, 'out'],
  'export-native': [...themeFlags, 'target', 'out'],
  preview: ['port'],
  'install-codex-theme': [...themeFlags, ...bundleFlags, 'user-dir'],
  'uninstall-codex-theme': ['user-dir'],
  inject: [...themeFlags, ...bundleFlags, 'target', 'port', 'port-file', 'clean'],
  'clean-inject': ['target', 'port', 'port-file'],
};

function help() {
  console.log('agent-bubbles <command> [options]\n\n' + Object.keys(commands).join(' | ') +
    '\n\n  doctor [--target <host>] [--json]     Check Node, installed apps, saved themes and connections.' +
    '\n  setup [--target <host>] [--backup]   Auto-detect installed clients, back up and apply a theme.' +
    '\n    Supports --preset, --recipe, --user-dir, --app-path, --dry-run and --json.' +
    '\n  backup [--user-dir <dir>] [--out <dir>] [--json]  Create a SHA-256 verified backup snapshot.' +
    '\n  restore [--from <dir>] [--user-dir <dir>] [--dry-run] [--json]  Restore a backup snapshot (latest if --from omitted).' +
    '\n  launch [--target <host>]             Reuse or start a desktop host and apply its theme.' +
    '\n    --dry-run prints the command. --no-inject only connects. --wait <ms> defaults to 15000.' +
    '\n    Use --app-path <executable> for a custom desktop install.' +
    '\n  watch [--target codex,dsh]            Restore themes until Ctrl+C (default target: antigravity).' +
    '\n    --interval <250..60000> defaults to 2000 ms. --clean-on-stop also removes the theme.' +
    '\n    --auto-relaunch enables the Antigravity cold-start relay. --defer-codex-theme yields managed windows.' +
    '\n  install-autostart [--dry-run] [--json]  Install the login watcher with both options enabled.' +
    '\n    --no-auto-relaunch, --no-defer-codex-theme and --no-start override the defaults.' +
    '\n  uninstall-autostart [--user-dir <dir>] [--json]  Remove the watcher and keep saved recipes.' +
    '\n  export-native --target codex|opencode [--mode light|dark] [--out <file>]' +
    '\n    Export native colors only (experimental). Defaults to Codex and the recipe mode, or dark for auto.' +
    '\n\nRecipe options\n' + themeFlags.map(f => '--' + f).join(' ') +
    '\n\nBuild supports --out <dir>, --target ' + TARGETS.join('|') + ' and --lean.' +
    '\nExport JSON to stdout or use --out <file>.\n' +
    'Use --mascot on|off|builtin-chibi|builtin-svg|custom. Use --opacity 0..1 and --blur 0..24.' +
    '\nInstall accepts --user-dir <dir>. Preview accepts --port <number>.\n' +
    'Inject and clean-inject default to Antigravity. Use --port <number> or --port-file <file> to select an endpoint.\n' +
    '  agent-bubbles inject --target codex --port 9223 --preset cyber-neon\n' +
    '  agent-bubbles inject --target dsh --port 9224 --preset qq-chibi\n' +
    '  agent-bubbles clean-inject --target codex --port 9223\n' +
    '  agent-bubbles clean-inject --target dsh --port 9224\n' +
    '  agent-bubbles build --target codex --out dist-codex\n' +
    '  agent-bubbles build --target dsh --out dist-dsh' +
    '\nRun agent-bubbles list for the module catalog.');
}

function wallpaperSource(value) {
  if (/^(?:https?:|data:)/i.test(value)) return value;
  const types = { '.jpg': 'jpeg', '.jpeg': 'jpeg', '.png': 'png', '.webp': 'webp',
    '.gif': 'gif', '.avif': 'avif', '.svg': 'svg+xml' };
  const type = types[extname(value).toLowerCase()];
  if (!type) throw new TypeError('Expected a local wallpaper image or HTTP(S)/image data URL.');
  return 'data:image/' + type + ';base64,' + readFileSync(value).toString('base64');
}

function parseOptions(command, args) {
  const schema = Object.fromEntries(commands[command].map(key => [key,
    { type: ['clean', 'clean-on-stop', 'json', 'no-inject', 'dry-run', 'auto-relaunch', 'defer-codex-theme',
      'no-auto-relaunch', 'no-defer-codex-theme', 'no-start', 'backup', ...bundleFlags].includes(key) ? 'boolean' : 'string' }]));
  const { values } = parseArgs({ args, options: schema });
  if (values.wallpaper !== undefined) values.wallpaper = wallpaperSource(values.wallpaper);
  return optionsFromFlags(values);
}

function catalog() {
  const m = getThemePackManifest();
  const ids = list => list.map(item => item.id ?? item).join(', ');
  const rows = [
    ['Targets', m.targets], ['Presets', m.presets], ['Skins', m.skins], ['Shapes', m.surfaces.shapes], ['Borders', m.surfaces.borders],
    ['Color sources', m.surfaces.colorSources], ['Palettes', m.surfaces.palettes],
    ['Backdrop particles', m.backdrops.effects], ['Ambient layers', m.backdrops.ambient],
    ['Typing FX', m.typingFx.effects], ['Typing anchors', m.typingFx.anchors], ['Typing palettes', m.typingFx.palettes],
    ...Object.entries(m.ornaments), ...Object.entries(m.mascot),
    ['Personas', ['auto', ...m.personas]], ['Additional model rules', m.modelBindings], ['Scopes', m.scopes], ['Restraints', m.restraints],
  ];
  console.log(['Agent Bubbles ' + m.version + ' · ThemeRecipe v' + m.schemaVersion, ...rows.map(([key, items]) => key + ': ' + ids(items))].join('\n'));
}

async function main([command, ...args]) {
  if (!command || ['-h', '--help', 'help'].includes(command) || args.includes('--help')) return help();
  if (!Object.hasOwn(commands, command)) throw new Error('Unknown command: ' + command);
  const options = parseOptions(command, args);
  switch (command) {
    case 'list': return catalog();
    case 'doctor': {
      const report = await runDoctor(options);
      console.log(options.json ? JSON.stringify(report, null, 2) : formatDoctorReport(report));
      if (!report.ok) process.exitCode = 1;
      break;
    }
    case 'backup': {
      const userDir = options.userDir ?? defaultUserDir();
      const result = createBackup({ userDir, out: options.out });
      if (options.json) console.log(JSON.stringify(result, null, 2));
      else console.log(`Backup created: ${result.path} (${result.fileCount} file(s))`);
      break;
    }
    case 'restore': {
      const userDir = options.userDir ?? defaultUserDir();
      let from = options.from;
      if (!from) {
        const snapshots = listBackups({ userDir });
        if (!snapshots.length) {
          throw new Error(`No backups found in ${join(userDir, 'backups')}. Run agent-bubbles backup first or pass --from <dir>.`);
        }
        from = snapshots[0].path;
      }
      const result = restoreBackup({ from, userDir, dryRun: Boolean(options.dryRun) });
      if (options.json) console.log(JSON.stringify(result, null, 2));
      else console.log(`Restored ${result.restoredCount} file(s) from ${result.from}${result.dryRun ? ' (dry-run)' : ''}.`);
      break;
    }
    case 'setup': {
      const { target: requestedTarget, userDir = defaultUserDir(), backup = false, appPath, dryRun = false, json = false, ...themeOptions } = options;
      if (requestedTarget != null) desktopHost(requestedTarget);
      const doctor = await runDoctor({
        ...(requestedTarget != null && { target: requestedTarget }),
        userDir,
        ...(appPath !== undefined && { appPath }),
      });
      const chosen = requestedTarget != null
        ? doctor.hosts[0]
        : (doctor.hosts.find(host => host.status === 'ready') ?? doctor.hosts.find(host => host.installed));
      if (!chosen) {
        throw new Error('No supported AI desktop client detected. Pass --target <antigravity|codex|dsh> and --app-path <executable>.');
      }
      const target = chosen.target;
      const resolvedAppPath = appPath ?? chosen.appPath ?? undefined;
      const hasExplicitTheme = Object.keys(themeOptions).length > 0;
      const effectiveTheme = hasExplicitTheme
        ? themeOptions
        : (chosen.savedRecipe?.valid ? { recipe: chosen.savedRecipe.path } : {});
      const useCodexTheme = target === 'antigravity' && chosen.codexThemeInstalled;

      if (dryRun) {
        let command = null;
        if (!useCodexTheme && chosen.cdp.status !== 'ready') {
          try {
            command = resolveLaunchCommand(target, { ...(resolvedAppPath && { appPath: resolvedAppPath }), dryRun: true }).displayCommand;
          } catch {}
        }
        const plan = {
          ok: true,
          dryRun: true,
          target,
          userDir,
          installed: chosen.installed,
          appPath: resolvedAppPath ?? null,
          codexThemeInstalled: Boolean(chosen.codexThemeInstalled),
          method: useCodexTheme ? 'codex-theme' : (chosen.cdp.status === 'ready' ? 'cdp-inject' : 'launch'),
          backupPlanned: Boolean(backup),
          ...(command && { command }),
        };
        if (json) console.log(JSON.stringify(plan, null, 2));
        else {
          console.log(`Setup plan for ${getHost(target).name}: method=${plan.method}, installed=${plan.installed}${plan.appPath ? ` (${plan.appPath})` : ''}, backup=${plan.backupPlanned}`);
          if (command) console.log(`Command: ${command}`);
        }
        break;
      }

      const backupResult = backup ? createBackup({ userDir }) : null;
      let method;
      let changed = [];
      let launchResult = null;
      if (useCodexTheme) {
        method = 'codex-theme';
        const applied = installToCodexTheme({ ...effectiveTheme, userDir });
        changed = applied.changed;
        if (chosen.cdp.status === 'ready') {
          launchResult = await launchHost({ ...effectiveTheme, target, userDir, ...(resolvedAppPath && { appPath: resolvedAppPath }) });
        }
      } else {
        launchResult = await launchHost({ ...effectiveTheme, target, userDir, ...(resolvedAppPath && { appPath: resolvedAppPath }) });
        method = launchResult.action === 'reused' ? 'cdp-inject' : 'launch';
      }

      const injectionOk = !launchResult?.injected
        || (useCodexTheme ? launchResult.injection.failed.length === 0 : (launchResult.injection.updated.length > 0 && launchResult.injection.failed.length === 0));
      const result = {
        ok: injectionOk,
        dryRun: false,
        target,
        userDir,
        installed: chosen.installed,
        appPath: resolvedAppPath ?? null,
        method,
        ...(backupResult && { backup: { id: backupResult.id, path: backupResult.path, fileCount: backupResult.fileCount } }),
        ...(useCodexTheme && { changed }),
        ...(launchResult && { port: launchResult.port, action: launchResult.action, injected: launchResult.injected }),
      };
      if (json) console.log(JSON.stringify(result, null, 2));
      else {
        if (backupResult) console.log(`Backup created: ${backupResult.path} (${backupResult.fileCount} file(s))`);
        if (useCodexTheme) console.log(`Setup applied ${getHost(target).name} codex-theme in ${userDir}.`);
        if (launchResult) console.log(`${getHost(target).name}: ${launchResult.action} on port ${launchResult.port}.`);
      }
      if (!injectionOk) process.exitCode = 1;
      break;
    }
    case 'launch': {
      const result = await launchHost(options);
      if (result.action === 'dry-run') console.log(result.displayCommand);
      else {
        console.log(`${getHost(result.target).name}: ${result.action} on port ${result.port}.`);
        if (result.injected) {
          const { updated, skipped, failed } = result.injection;
          console.log(`${updated.length} updated, ${skipped.length} skipped, ${failed.length} failed.`);
          for (const failure of failed) console.error(failure.id + ': ' + failure.error);
          if (!updated.length || failed.length) process.exitCode = 1;
        }
      }
      break;
    }
    case 'install-autostart':
    case 'uninstall-autostart': {
      const { json, noAutoRelaunch, noDeferCodexTheme, noStart, ...settings } = options;
      const result = command === 'install-autostart'
        ? installAutostart({ ...settings, autoRelaunch: !noAutoRelaunch, deferToHostIntegration: !noDeferCodexTheme, start: !noStart })
        : uninstallAutostart(settings);
      if (json) console.log(JSON.stringify(result, null, 2));
      else {
        console.log(`Autostart ${result.action}: ${result.servicePath}`);
        if (result.content) console.log(result.content);
      }
      break;
    }
    case 'watch': {
      const { deferCodexTheme, ...settings } = options;
      const watcher = watchHost({ ...settings, deferToHostIntegration: deferCodexTheme, onEvent(event) {
        if (event.type === 'stopped') console.log('Watch stopped.');
        else if (event.type === 'relaunched' || event.type === 'exempt') {
          console.log(`${event.target}: ${event.type} PID ${event.pid} (${event.elapsedSec}s, ${event.reason}).`);
        } else {
          const detail = event.updated ? event.updated.length + ' window(s)' : event.error;
          console.log(`${event.target}: ${event.type} ${detail ?? ''}`.replace(/\s+/g, ' ').trim());
        }
      } });
      console.log('Watching ' + watcher.targets.join(', ') + '. Press Ctrl+C to stop.');
      const stop = () => watcher.stop();
      process.on('SIGINT', stop);
      process.on('SIGTERM', stop);
      try { await watcher.done; } finally {
        process.off('SIGINT', stop);
        process.off('SIGTERM', stop);
      }
      break;
    }
    case 'build':
      console.log((await buildArtifacts(options)).join('\n'));
      break;
    case 'export-recipe': {
      const json = JSON.stringify(resolveCompileRecipe(options), null, 2) + '\n';
      if (options.out) {
        await writeFile(options.out, json);
        console.log(resolve(options.out));
      } else process.stdout.write(json);
      break;
    }
    case 'export-native': {
      const { exportNativeTheme } = await import('../src/core/native-theme.mjs');
      const { target, out, ...theme } = options;
      const { text } = exportNativeTheme(resolveCompileRecipe(theme), { target });
      if (out) {
        await writeFile(out, text);
        console.log(resolve(out));
      } else process.stdout.write(text + (text.endsWith('\n') ? '' : '\n'));
      break;
    }
    case 'preview': {
      const port = Number(options.port ?? 4173);
      if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error('Invalid preview port');
      await preview(port);
      break;
    }
    case 'install-codex-theme':
      await installToCodexTheme(options);
      console.log('Installed agent-bubbles in the codex-theme user directory.');
      break;
    case 'uninstall-codex-theme':
      await uninstallFromCodexTheme(options);
      console.log('Removed agent-bubbles integration blocks.');
      break;
    default: {
      const target = options.target ?? 'antigravity';
      const result = await injectIntoHost({ ...options, target, clean: command === 'clean-inject' || options.clean });
      console.log(`${getHost(target).name} windows: ${result.updated.length} updated, ${result.skipped.length} skipped, ${result.failed.length} failed.`);
      for (const failure of result.failed) console.error(failure.id + ': ' + failure.error);
      if (result.failed.length || (!result.clean && !result.updated.length)) process.exitCode = 1;
    }
  }
}

main(process.argv.slice(2)).catch(error => {
  console.error('agent-bubbles: ' + error.message);
  process.exitCode = 1;
});
