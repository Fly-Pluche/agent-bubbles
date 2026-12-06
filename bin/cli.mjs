#!/usr/bin/env node
import { parseArgs } from 'node:util';
import { writeFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { resolve, extname } from 'node:path';
import { buildArtifacts, getThemePackManifest, resolveCompileRecipe } from '../src/core/compile.mjs';
import { installToCodexTheme, uninstallFromCodexTheme } from '../src/adapters/antigravity/codex-theme.mjs';
import { injectIntoHost } from '../src/adapters/cdp.mjs';
import { getHost, TARGETS } from '../src/adapters/hosts.mjs';
import { moduleFlags, optionsFromFlags } from '../src/core/cli-flags.mjs';
import { preview } from './preview.mjs';

const themeFlags = ['recipe', 'preset', 'skin', 'persona', 'mode', 'status', 'snowfall', 'character-pack',
  'mascot', ...Object.keys(moduleFlags)];
const bundleFlags = ['lean', 'bundle-all-modules'];
const commands = {
  list: [],
  build: [...themeFlags, ...bundleFlags, 'out', 'target'],
  'export-recipe': [...themeFlags, 'out'],
  preview: ['port'],
  'install-codex-theme': [...themeFlags, ...bundleFlags, 'user-dir'],
  'uninstall-codex-theme': ['user-dir'],
  inject: [...themeFlags, ...bundleFlags, 'target', 'port', 'port-file', 'clean'],
  'clean-inject': ['target', 'port', 'port-file'],
};

function help() {
  console.log('agent-bubbles <command> [options]\n\n' + Object.keys(commands).join(' | ') +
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
    { type: ['clean', ...bundleFlags].includes(key) ? 'boolean' : 'string' }]));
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
