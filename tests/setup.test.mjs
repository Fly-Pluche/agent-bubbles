import assert from 'node:assert/strict';
import test from 'node:test';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  setupCommands,
  resolveBackupIntegrity,
  resolveCatalogSlug,
  buildQuickCliApplyCommand,
} from '../playground/setup.mjs';
import { normalizeRecipe } from '../src/core/recipe.mjs';
import { browserRequired, openTestPage } from './chromium.mjs';

test('desktop setup pairs launch and cleanup for every target without running services', () => {
  for (const target of ['antigravity', 'codex', 'dsh']) {
    const port = { antigravity: '', codex: ' --port 9223', dsh: ' --port 9224' }[target];
    const args = '--target ' + target + port;
    const mac = setupCommands({ target, platform: 'darwin' });
    assert.equal(mac.apply, 'node bin/cli.mjs launch ' + args + ' --recipe recipe.json');
    assert.equal(mac.clean, 'node bin/cli.mjs clean-inject ' + args);
    for (const platform of ['darwin', 'linux', 'win32']) {
      const options = { target, platform, port: '15133', appPath: platform === 'win32'
        ? 'C:\\My Apps\\Client.exe' : '/opt/My Apps/Client' };
      const custom = setupCommands(options);
      assert.ok(custom.apply.includes(' --port 15133 --recipe recipe.json --app-path "'));
      assert.equal(custom.clean, 'node bin/cli.mjs clean-inject --target ' + target + ' --port 15133');
      const connect = setupCommands({ ...options, connect: true });
      assert.equal(connect.apply, 'node bin/cli.mjs inject --target ' + target + ' --port 15133 --recipe recipe.json');
      assert.equal(connect.clean, custom.clean);
    }
  }
  for (const platform of ['win32', 'linux']) {
    const target = 'codex';
    const missing = setupCommands({ target, platform });
    assert.equal(missing.error, 'path');
    assert.equal(missing.apply, '');
    assert.equal(setupCommands({ target, platform, connect: true }).apply,
      'node bin/cli.mjs inject --target codex --recipe recipe.json');
  }
});

test('setup refuses invalid command input and quotes paths for the chosen shell', () => {
  const options = { target: 'antigravity', platform: 'linux' };
  for (const target of ['invalid', 'generic', 'codex; other']) {
    assert.throws(() => setupCommands({ ...options, target }), TypeError);
  }
  assert.throws(() => setupCommands({ ...options, platform: 'unknown' }), TypeError);
  for (const port of ['0', '65536', '2.2', '42; exit', ' 42', '\n']) {
    assert.deepEqual(setupCommands({ ...options, port }), { error: 'port' });
  }
  for (const appPath of ['--help', 'relative path', '/bad\npath']) {
    assert.equal(setupCommands({ ...options, appPath }).apply, '');
  }
  const win = setupCommands({ ...options, platform: 'win32', appPath: "C:\\A $test\\It's here.exe" });
  assert.ok(win.apply.endsWith("--app-path 'C:\\A $test\\It''s here.exe'"));
  if (process.platform !== 'win32') {
    const appPath = "/opt/Client's Theme !";
    const command = setupCommands({ ...options, appPath }).apply;
    const output = execFileSync('/bin/sh', ['-c', command + ' --dry-run'], {
      cwd: new URL('../', import.meta.url), encoding: 'utf8',
    });
    assert.ok(output.includes('--remote-debugging-port=0'));
  }
});

async function setupPage(t) {
  const dir = await mkdtemp(join(tmpdir(), 'ab-setup-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const url = pathToFileURL(join(dir, 'setup.html'));
  const module = new URL('../playground/setup.mjs', import.meta.url);
  const style = new URL('../playground/setup.css', import.meta.url);
  await writeFile(url, `<!doctype html><html lang="en"><link rel="stylesheet" href="${style.href}">
    <body><script type="module">
      import { openSetup } from '${module.href}';
      window.setup = openSetup;
      window.el = id => document.getElementById('setup-' + id);
      window.change = (id, value, type = 'change') => {
        el(id).value = value;
        el(id).dispatchEvent(new Event(type));
      };
    </script></body></html>`);
  const page = await openTestPage(t, url.href, { monitor: true });
  await page.waitFor('window.setup !== undefined');
  return page;
}

test('online setup keeps the recipe intact and never sends a desktop request', browserRequired, async t => {
  const page = await setupPage(t);
  const original = JSON.parse(await readFile(new URL('../examples/recipes/night-sakura-velvet.json', import.meta.url)));
  await page.evaluate(`window.calls = [];
    window.fetch = async (...args) => {calls.push(args); throw Error('Unexpected request')};
    window.current = ${JSON.stringify(original)};
    window.dialog = setup({recipe:current, target:'codex', online:false});
    current.surface.opacity = 0;
    change('platform', 'darwin');
    Object.defineProperty(navigator,'clipboard',{value:{ writeText: async text => window.copied=text },configurable:true});
    el('command').nextElementSibling.click();`);
  assert.equal(await page.waitFor('window.copied'), 'node bin/cli.mjs launch --target codex --port 9223 --recipe recipe.json');
  assert.equal(await page.evaluate('!!el("apply") || !!el("clean")'), false);
  await page.evaluate(`change('platform', 'win32');`);
  assert.equal(await page.evaluate('el("command").parentElement.hidden'), true);
  await page.evaluate(`change('method', 'inject');
    Object.defineProperty(navigator,'clipboard',{value:undefined});
    el('undo').nextElementSibling.click();`);
  assert.equal(await page.evaluate('getSelection().toString()'), 'node bin/cli.mjs clean-inject --target codex');
  await page.evaluate(`URL.createObjectURL = blob => { window.data = blob; return 'blob:dummy' };
    HTMLAnchorElement.prototype.click = function(){ window.downloadName=this.download };
    el('download').click();`);
  assert.equal(await page.evaluate('downloadName'), 'recipe.json');
  assert.deepEqual(await page.evaluate('data.text().then(JSON.parse)'), normalizeRecipe(original));
  await page.evaluate(`dialog.close();
    const meta = document.createElement('meta'); meta.name = 'ab-studio-token'; meta.content = 'sample'; document.head.append(meta);
    setup({recipe:{}, online:true, lang:'zh'});`);
  assert.equal(await page.evaluate('el("title").textContent'), '在电脑上试用');
  assert.equal(await page.evaluate('!!el("apply")'), false);
  assert.deepEqual(await page.evaluate('calls'), []);
  assert.deepEqual(page.errors, []);
});

test('local setup applies once with the Studio token, distinguishes receipts, and removes from the actual port', browserRequired, async t => {
  const page = await setupPage(t);
  await page.evaluate(`const meta = document.createElement('meta');
    meta.name = 'ab-studio-token'; meta.content = 'sample'; document.head.append(meta);
    window.requests = []; window.reply = {ok:true,port:51828, updated:['chat'], skipped:[], failed:[]};
    window.fetch = async (url, opts) => {
      requests.push({ url, method:opts.method, token:opts.headers['x-ab-studio-token'], body:JSON.parse(opts.body) });
      return Response.json(reply);
    };
    setup({recipe:{basePreset:'winter-snow'}, online:false, target:'antigravity', lang:'zh'});
    change('port','65536','input'); el('apply').click();`);
  assert.deepEqual(await page.evaluate('[el("apply").disabled,el("clean").disabled,requests.length]'), [true, true, 0]);
  await page.evaluate(`change('port','','input');el('apply').click();el('apply').click();`);
  await page.waitFor('el("receipt").dataset.state==="success"');
  const [request] = await page.evaluate('requests');
  assert.deepEqual(request, { url:'/api/temporary-host',method:'POST', token:'sample',
    body:{target:'antigravity', recipe:normalizeRecipe({basePreset:'winter-snow'})} });
  assert.equal(await page.evaluate('el("port").value'), '51828');
  await page.evaluate(`el('clean').click()`);
  await page.waitFor('el("receipt").textContent.includes("已移除")');
  assert.equal(await page.evaluate('requests.length'), 2);
  assert.deepEqual(await page.evaluate('requests[1].body'), { target:'antigravity',port:51828,clean:true });
  await page.evaluate(`change('target','dsh');reply={ok:false,updated:[],skipped:['worker'],failed:[]};el('apply').click();`);
  await page.waitFor('el("receipt").textContent.includes("没有更新")');
  assert.equal(await page.evaluate('el("receipt").dataset.state'), 'warning');
  assert.equal(await page.evaluate('el("port").value'), '');
  await page.evaluate(`reply={ok:false,updated:['chat'],skipped:[],failed:[{error:'closed'}]};el('apply').click();`);
  await page.waitFor('el("receipt").textContent.includes("closed")');
  assert.equal(await page.evaluate('el("receipt").dataset.state'), 'warning');
  await page.evaluate(`reply={ok:false,error:'offline'};el('apply').click();`);
  await page.waitFor('el("guide").open');
  assert.match(await page.evaluate('el("receipt").textContent'), /offline/);
  assert.deepEqual(page.errors, []);
});

test('launch needs an explicit local action, supported server platform and default app path', browserRequired, async t => {
  const page = await setupPage(t);
  await page.evaluate(`for (const [name, value] of [['ab-studio-token','sample'],['ab-platform','linux']]) {
      const meta = document.createElement('meta');
      meta.name = name; meta.content = value;
      document.head.append(meta);
    }
    window.calls = [];
    window.fetch = async (url, opts) => {
      calls.push([url,JSON.parse(opts.body)]);
      return Response.json({ok:true,port:51828,updated:['chat'],failed:[],skipped:[]});
    };
    window.openFor = (system, online=false) => {
      document.getElementById('ab-setup')?.close();
      document.querySelector('meta[name=ab-platform]').content=system;
      setup({recipe:{basePreset:'imessage'},target:'antigravity',online});
    };
    window.canLaunch = () => !!el('launch') && !el('launch').disabled && el('launch').checkVisibility();
    openFor('linux');`);
  for (const system of ['linux', 'win32', 'darwin']) {
    await page.evaluate('openFor(' + JSON.stringify(system) + ')');
    for (const target of ['antigravity', 'codex', 'dsh']) {
      assert.equal(await page.evaluate(`change('target','${target}'); canLaunch()`),
        system === 'darwin' || (system === 'win32' && target === 'antigravity'));
    }
  }
  assert.equal(await page.evaluate("change('path','/other.app','input'); el('launch').click(); canLaunch()"), false);
  assert.equal(await page.evaluate("change('path','','input');change('platform','win32');canLaunch()"), false);
  assert.equal(await page.evaluate("change('platform','darwin');change('method','inject');canLaunch()"), false);
  assert.equal(await page.evaluate("openFor('darwin',true);canLaunch()"), false);
  assert.equal(await page.evaluate("openFor('darwin');change('port','0','input');el('launch').click();canLaunch()"), false);
  assert.deepEqual(await page.evaluate('calls'), []);
  await page.evaluate("change('port','51828','input');el('launch').click();el('launch').click()");
  await page.waitFor('el("receipt").dataset.state==="success"');
  assert.deepEqual(await page.evaluate('calls'), [
    ['/api/temporary-host', {target:'antigravity',launch:true,port:51828,recipe:normalizeRecipe({basePreset:'imessage'})}],
  ]);
  assert.deepEqual(page.errors, []);
});

test('local setup renders detected apps and backup/restore without extra fetch on open, while online stays isolated', browserRequired, async t => {
  const page = await setupPage(t);
  await page.evaluate(`const meta = document.createElement('meta');
    meta.name = 'ab-studio-token'; meta.content = 'sample'; document.head.append(meta);
    window.calls = [];
    window.failNext = false;
    window.fetch = async (url, opts) => {
      calls.push({ url, method: opts.method, token: opts.headers['x-ab-studio-token'], body: JSON.parse(opts.body) });
      if (failNext) {
        failNext = false;
        return Response.json({ ok: false, error: 'Simulated failure' }, { status: 400 });
      }
      if (url === '/api/backup-host') {
        return Response.json({
          ok: true,
          id: 'ab-20261212-001',
          backupPath: '/tmp/backups/ab-20261212-001',
          count: 2,
          backups: [{ id: 'ab-20261212-001', createdAt: '2026-12-12T10:00:00.000Z', fileCount: 2 }],
        });
      }
      if (url === '/api/restore-host') {
        return Response.json({
          ok: true,
          id: 'ab-20261212-001',
          restoredCount: 2,
          from: '/tmp/backups/ab-20261212-001',
        });
      }
      throw new Error('Unexpected fetch: ' + url);
    };
    window.sampleInfo = {
      installedApps: {
        antigravity: { installed: true, appPath: '/Applications/Antigravity.app' },
        codex: { installed: false, appPath: null },
        dsh: { installed: true, appPath: '/Applications/DSH Desktop.app' },
      },
      backups: [],
    };
    setup({ recipe: { basePreset: 'winter-snow' }, online: true, target: 'antigravity', studioInfo: sampleInfo });`);

  assert.deepEqual(await page.evaluate('calls'), []);
  assert.deepEqual(
    await page.evaluate('[!!el("detected-apps"), !!el("diff-panel"), !!el("backup-panel"), !!el("backup-select"), !!el("backup"), !!el("restore"), !!el("doctor-panel"), !!el("diagnose")]'),
    [false, false, false, false, false, false, false, false],
  );

  await page.evaluate(`document.getElementById('ab-setup').close();
    setup({ recipe: { basePreset: 'winter-snow' }, online: false, target: 'antigravity', studioInfo: sampleInfo });`);
  assert.deepEqual(await page.evaluate('calls'), [], 'openSetup must not fetch on open');
  assert.deepEqual(
    await page.evaluate(`[...el('detected-apps').querySelectorAll('[data-app]')].map(n => [n.dataset.app, n.textContent, n.title, n.dataset.selected])`),
    [
      ['antigravity', 'Antigravity', '/Applications/Antigravity.app', 'true'],
      ['dsh', 'DSH Harness Desktop', '/Applications/DSH Desktop.app', 'false'],
    ],
  );
  await page.evaluate(`change('target', 'dsh')`);
  assert.deepEqual(
    await page.evaluate(`[...el('detected-apps').querySelectorAll('[data-app]')].map(n => [n.dataset.app, n.dataset.selected])`),
    [['antigravity', 'false'], ['dsh', 'true']],
  );
  assert.equal(await page.evaluate('el("restore").disabled'), true);
  assert.equal(await page.evaluate('el("backup-select").disabled'), true);
  assert.equal(await page.evaluate('el("backup").disabled'), false);

  await page.evaluate('el("backup").click()');
  await page.waitFor('el("receipt").dataset.state === "success"');
  assert.equal(await page.evaluate('el("restore").disabled'), false);
  assert.equal(await page.evaluate('el("backup-select").disabled'), false);
  assert.equal(await page.evaluate('el("backup-select").value'), 'ab-20261212-001');
  assert.match(await page.evaluate('el("backup-info").textContent'), /ab-20261212-001/);

  await page.evaluate('el("restore").click()');
  await page.waitFor('el("receipt").textContent.includes("Restored 2 file(s)")');
  assert.equal(await page.evaluate('el("receipt").dataset.state'), 'success');
  assert.deepEqual(await page.evaluate('calls'), [
    { url: '/api/backup-host', method: 'POST', token: 'sample', body: {} },
    { url: '/api/restore-host', method: 'POST', token: 'sample', body: { id: 'ab-20261212-001' } },
  ]);

  await page.evaluate('failNext = true; el("restore").click()');
  await page.waitFor('el("receipt").dataset.state === "warning"');
  assert.match(await page.evaluate('el("receipt").textContent'), /Simulated failure/);

  await page.evaluate(`document.getElementById('ab-setup').close();
    setup({ recipe: { basePreset: 'winter-snow' }, online: false, target: 'antigravity' });`);
  assert.equal(await page.evaluate('el("detected-apps")'), null);
  assert.equal(await page.evaluate('el("restore").disabled'), true);
  assert.equal(await page.evaluate('el("backup-select").disabled'), true);
  assert.equal(await page.evaluate('calls.length'), 3);
  assert.deepEqual(page.errors, []);
});

test('local setup shows per-host saved recipe diff, named backup selector, and inline doctor diagnostics while staying isolated online', browserRequired, async t => {
  const page = await setupPage(t);
  await page.evaluate(`const meta = document.createElement('meta');
    meta.name = 'ab-studio-token'; meta.content = 'sample'; document.head.append(meta);
    const plat = document.createElement('meta');
    plat.name = 'ab-platform'; plat.content = 'darwin'; document.head.append(plat);
    window.calls = [];
    window.doctorError = false;
    window.copiedCommands = [];
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: async text => { copiedCommands.push(text); } },
    });
    window.fetch = async (url, opts = {}) => {
      const method = opts.method || 'GET';
      const body = opts.body ? JSON.parse(opts.body) : null;
      calls.push({ url, method, token: opts.headers?.['x-ab-studio-token'] ?? null, body });
      if (url.startsWith('/api/doctor-hints')) {
        if (doctorError) {
          doctorError = false;
          return Response.json({ ok: false, error: 'Simulated diagnostics outage' }, { status: 500 });
        }
        const target = new URL(url, 'http://127.0.0.1').searchParams.get('target');
        if (target === 'codex') {
          return Response.json({
            ok: true,
            platform: 'darwin',
            node: { ok: true, current: '22.14.0', required: '22.13.0' },
            hosts: [{
              id: 'codex',
              name: 'Codex Desktop',
              installed: true,
              appPath: '/Applications/ChatGPT.app',
              reachable: false,
              port: null,
              savedRecipe: { exists: true, valid: true, path: '/tmp/agent-bubbles.codex.recipe.json', error: null },
              hints: [{
                category: 'cdp',
                severity: 'warn',
                title: 'Codex Desktop is running without remote debugging',
                reason: 'Quit Codex Desktop completely, then relaunch with --remote-debugging-port=9223.',
                commands: [
                  'osascript -e \\'quit app "ChatGPT"\\'',
                  'agent-bubbles launch --target codex',
                ],
              }],
            }],
          });
        }
        return Response.json({
          ok: true,
          platform: 'darwin',
          node: { ok: true, current: '22.14.0', required: '22.13.0' },
          hosts: [{
            id: target,
            name: 'DSH Harness Desktop',
            installed: false,
            appPath: null,
            reachable: false,
            port: null,
            savedRecipe: { exists: false, valid: false, path: '/tmp/agent-bubbles.dsh.recipe.json', error: null },
            hints: [{
              category: 'install',
              severity: 'warn',
              title: 'DSH Harness Desktop not detected in standard macOS locations',
              reason: 'Pass --app-path to launch a custom installation.',
              commands: ['agent-bubbles launch --target dsh --app-path "/Applications/DSH Desktop.app"'],
            }],
          }],
        });
      }
      if (url === '/api/restore-host') {
        return Response.json({
          ok: true,
          id: body?.id || 'ab-20261212-002',
          restoredCount: body?.id === 'ab-20261212-001' ? 2 : 3,
          from: '/tmp/backups/' + (body?.id || 'ab-20261212-002'),
        });
      }
      throw new Error('Unexpected fetch: ' + url);
    };
    window.currentRecipe = {
      basePreset: 'winter-snow',
      surface: { opacity: 0.9, blur: 12 },
      typingFx: { effect: 'frost-melt' },
    };
    window.proStudioInfo = {
      installedApps: {
        antigravity: { installed: true, appPath: '/Applications/Antigravity.app' },
        codex: { installed: true, appPath: '/Applications/ChatGPT.app' },
        dsh: { installed: false, appPath: null },
      },
      savedRecipes: {
        antigravity: {
          basePreset: 'winter-snow',
          surface: { opacity: 0.9, blur: 12 },
          typingFx: { effect: 'frost-melt' },
        },
        codex: {
          basePreset: 'winter-snow',
          surface: { opacity: 0.72, blur: 18 },
          typingFx: { effect: 'sakura-burst' },
        },
      },
      backups: [
        { id: 'ab-20261212-002', createdAt: '2026-12-12T12:30:00.000Z', fileCount: 3 },
        { id: 'ab-20261212-001', createdAt: '2026-12-12T09:15:00.000Z', fileCount: 2 },
      ],
    };
    setup({ recipe: currentRecipe, online: true, target: 'codex', studioInfo: proStudioInfo });`);

  // Online Studio isolation: zero local-only controls and zero fetches
  assert.deepEqual(await page.evaluate('calls'), []);
  assert.deepEqual(
    await page.evaluate('[!!el("diff-panel"), !!el("backup-select"), !!el("bundle-panel"), !!el("export-bundle"), !!el("import-bundle"), !!el("confirm-import"), !!el("doctor-panel"), !!el("diagnose"), !!el("doctor-output"), !!el("autostart-badge")]'),
    [false, false, false, false, false, false, false, false, false, false],
  );

  // Local Studio: identical saved recipe on antigravity
  await page.evaluate(`document.getElementById('ab-setup').close();
    setup({ recipe: currentRecipe, online: false, target: 'antigravity', studioInfo: proStudioInfo });`);
  assert.deepEqual(await page.evaluate('calls'), [], 'opening local setup must not trigger fetches');
  assert.deepEqual(
    await page.evaluate('[el("diff-panel").hidden, el("diff-panel").dataset.state, el("diff-summary").textContent, el("diff-details").hidden]'),
    [false, 'clean', 'No changes from saved', true],
  );

  // Switch to codex: 3 leaf changes across Surface, Typing FX
  await page.evaluate(`change('target', 'codex')`);
  assert.deepEqual(
    await page.evaluate('[el("diff-panel").hidden, el("diff-panel").dataset.state, el("diff-summary").textContent, el("diff-details").hidden]'),
    [false, 'changed', '3 changes across Surface, Typing FX', false],
  );
  await page.evaluate(`el('diff-details').open = true`);
  assert.deepEqual(
    await page.evaluate(`[...el('diff-list').querySelectorAll('.setup-diff-item')].map(li => [li.dataset.kind, li.dataset.path, li.querySelector('.setup-diff-values').textContent])`),
    [
      ['changed', 'surface.blur', '18 → 12'],
      ['changed', 'surface.opacity', '0.72 → 0.9'],
      ['changed', 'typingFx.effect', '"sakura-burst" → "frost-melt"'],
    ],
  );

  // Named backup snapshot selector: defaults to latest, lets user pick older snapshot
  assert.deepEqual(
    await page.evaluate('[el("backup-select").disabled, el("backup-select").value, [...el("backup-select").options].map(o => [o.value, o.textContent])]'),
    [
      false,
      'ab-20261212-002',
      [
        ['ab-20261212-002', 'ab-20261212-002 · 3 files · 2026-12-12 12:30 UTC'],
        ['ab-20261212-001', 'ab-20261212-001 · 2 files · 2026-12-12 09:15 UTC'],
      ],
    ],
  );
  await page.evaluate(`change('backup-select', 'ab-20261212-001'); el('restore').click();`);
  await page.waitFor('el("receipt").textContent.includes("ab-20261212-001")');
  assert.deepEqual(await page.evaluate('calls.at(-1)'), {
    url: '/api/restore-host',
    method: 'POST',
    token: 'sample',
    body: { id: 'ab-20261212-001' },
  });

  // Inline Doctor Diagnostics panel: fetches on demand and copies OS remediation hints
  assert.equal(await page.evaluate('el("doctor-details").hidden'), true);
  await page.evaluate(`el('diagnose').click()`);
  await page.waitFor('el("doctor-details").open');
  assert.deepEqual(await page.evaluate('calls.at(-1)'), {
    url: '/api/doctor-hints?target=codex',
    method: 'GET',
    token: null,
    body: null,
  });
  assert.deepEqual(
    await page.evaluate(`[...el('doctor-output').querySelectorAll('.setup-doctor-pill')].map(p => [p.textContent, p.dataset.tone])`),
    [
      ['macOS', 'neutral'],
      ['App detected', 'ok'],
      ['CDP unreachable', 'warn'],
      ['Saved recipe valid', 'ok'],
    ],
  );
  assert.equal(
    await page.evaluate('el("doctor-output").querySelector(".setup-hint-title").textContent'),
    'Codex Desktop is running without remote debugging',
  );
  await page.evaluate(`el('doctor-output').querySelector('.setup-hint-copy').click()`);
  assert.equal(await page.waitFor('copiedCommands[0]'), 'osascript -e \'quit app "ChatGPT"\'');
  assert.equal(await page.evaluate('el("doctor-copy-note").hidden'), false);

  // Switch to dsh: diff hidden (no saved recipe), doctor output resets cleanly, error handled gracefully
  await page.evaluate(`change('target', 'dsh')`);
  assert.equal(await page.evaluate('el("diff-panel").hidden'), true);
  assert.equal(await page.evaluate('el("doctor-details").hidden'), true);
  await page.evaluate(`doctorError = true; el('diagnose').click();`);
  await page.waitFor('el("doctor-details").open');
  assert.match(await page.evaluate('el("doctor-output").textContent'), /Simulated diagnostics outage/);

  // Chinese locale smoke check for diff, snapshot selector, and diagnostics
  await page.evaluate(`document.getElementById('ab-setup').close();
    setup({ recipe: currentRecipe, online: false, target: 'codex', lang: 'zh', studioInfo: proStudioInfo });`);
  assert.match(await page.evaluate('el("diff-summary").textContent'), /3 项变更/);
  assert.match(await page.evaluate('el("backup-select").options[0].textContent'), /3 个文件/);
  assert.equal(await page.evaluate('el("diagnose").textContent'), '诊断连接');
  assert.deepEqual(page.errors, []);
});

test('local setup supports portable bundle export/dry-run/confirm import and autostart health badges in EN/ZH while staying isolated online', browserRequired, async t => {
  const page = await setupPage(t);
  await page.evaluate(`const meta = document.createElement('meta');
    meta.name = 'ab-studio-token'; meta.content = 'sample-token'; document.head.append(meta);
    const plat = document.createElement('meta');
    plat.name = 'ab-platform'; plat.content = 'darwin'; document.head.append(plat);
    window.calls = [];
    window.downloads = [];
    URL.createObjectURL = blob => { window.lastBlob = blob; return 'blob:bundle-test'; };
    HTMLAnchorElement.prototype.click = function () { downloads.push({ download: this.download, href: this.href }); };

    window.exportedBundle = {
      schemaVersion: 1,
      createdAt: '2026-12-13T05:00:00.000Z',
      generator: 'agent-bubbles',
      hosts: {
        antigravity: { basePreset: 'winter-snow', surface: { opacity: 0.78, blur: 18 }, typingFx: { effect: 'sakura-burst' } },
        codex: { basePreset: 'cyber-neon', mode: 'dark' },
      },
      sha256: 'a'.repeat(64),
    };
    window.tamperedBundle = { ...exportedBundle, sha256: '0'.repeat(64) };

    window.autostartByHost = {
      antigravity: { installed: true, running: true, healthy: true, summary: 'LaunchAgent running' },
      codex: { installed: true, running: false, healthy: false, summary: 'LaunchAgent stopped' },
      dsh: { installed: false, running: false, healthy: false, summary: 'Not installed' },
    };

    window.fetch = async (url, opts = {}) => {
      const method = opts.method || 'GET';
      const body = opts.body ? JSON.parse(opts.body) : null;
      calls.push({ url, method, token: opts.headers?.['x-ab-studio-token'] ?? null, body });
      if (url.startsWith('/api/doctor-hints')) {
        const target = new URL(url, 'http://127.0.0.1').searchParams.get('target');
        return Response.json({
          ok: true,
          platform: 'darwin',
          node: { ok: true, current: '22.14.0', required: '22.13.0' },
          hosts: [{
            id: target,
            name: target === 'antigravity' ? 'Antigravity' : target === 'codex' ? 'Codex Desktop' : 'DSH Harness Desktop',
            installed: target !== 'dsh',
            appPath: target === 'dsh' ? null : '/Applications/' + target + '.app',
            reachable: target === 'antigravity',
            port: target === 'antigravity' ? 9222 : null,
            savedRecipe: { exists: target !== 'dsh', valid: target !== 'dsh', path: '/tmp/' + target + '.json', error: null },
            autostart: autostartByHost[target],
            hints: [],
          }],
        });
      }
      if (url === '/api/export-bundle') {
        return Response.json({
          ok: true,
          filename: 'agent-bubbles-desktop.ab-bundle.json',
          bundle: exportedBundle,
          hostCount: 2,
          omittedAssets: [{ target: 'antigravity', path: 'backdrop.wallpaper', kind: 'wallpaper' }],
        });
      }
      if (url === '/api/import-bundle') {
        if (body?.bundle?.sha256 === '0'.repeat(64)) {
          return Response.json({ ok: false, error: 'Invalid desktop bundle: sha256: Bundle SHA-256 digest mismatch' }, { status: 400 });
        }
        const diffs = {
          antigravity: {
            equal: false,
            count: 2,
            layersChanged: ['surface', 'typingFx'],
            changes: [
              { path: 'surface.blur', layer: 'surface', kind: 'changed', before: 12, after: 18 },
              { path: 'typingFx.effect', layer: 'typingFx', kind: 'changed', before: 'frost-melt', after: 'sakura-burst' },
            ],
          },
          codex: {
            equal: false,
            count: 1,
            layersChanged: ['core'],
            changes: [
              { path: 'basePreset', layer: 'core', kind: 'changed', before: 'imessage', after: 'cyber-neon' },
            ],
          },
        };
        if (body?.dryRun === true) {
          return Response.json({
            ok: true,
            dryRun: true,
            importedHosts: ['antigravity', 'codex'],
            actions: { antigravity: 'update', codex: 'create' },
            diffs,
            backup: null,
            backups: [],
            savedRecipes: {
              antigravity: { basePreset: 'winter-snow', surface: { opacity: 0.9, blur: 12 }, typingFx: { effect: 'frost-melt' } },
            },
          });
        }
        return Response.json({
          ok: true,
          dryRun: false,
          importedHosts: ['antigravity', 'codex'],
          actions: { antigravity: 'update', codex: 'create' },
          diffs,
          backup: { id: 'ab-20261213-auto', createdAt: '2026-12-13T05:10:00.000Z', fileCount: 1 },
          backups: [{ id: 'ab-20261213-auto', createdAt: '2026-12-13T05:10:00.000Z', fileCount: 1 }],
          savedRecipes: {
            antigravity: { basePreset: 'winter-snow', surface: { opacity: 0.78, blur: 18 }, typingFx: { effect: 'sakura-burst' } },
            codex: { basePreset: 'cyber-neon', mode: 'dark' },
          },
        });
      }
      throw new Error('Unexpected fetch: ' + url);
    };

    window.feedBundle = (obj, name = 'agent-bubbles-desktop.ab-bundle.json') => {
      const dt = new DataTransfer();
      dt.items.add(new File([JSON.stringify(obj)], name, { type: 'application/json' }));
      const input = el('import-bundle');
      input.files = dt.files;
      input.dispatchEvent(new Event('change'));
    };

    window.baseRecipe = { basePreset: 'winter-snow', surface: { opacity: 0.78, blur: 18 }, typingFx: { effect: 'sakura-burst' } };
    window.initialInfo = {
      installedApps: {
        antigravity: { installed: true, appPath: '/Applications/Antigravity.app' },
        codex: { installed: true, appPath: '/Applications/ChatGPT.app' },
        dsh: { installed: false, appPath: null },
      },
      savedRecipes: {
        antigravity: { basePreset: 'winter-snow', surface: { opacity: 0.9, blur: 12 }, typingFx: { effect: 'frost-melt' } },
      },
      backups: [],
    };

    // 1. Online Studio isolation: ZERO bundle controls, autostart badge, or fetches
    setup({ recipe: baseRecipe, online: true, target: 'antigravity', studioInfo: initialInfo });`);

  assert.deepEqual(await page.evaluate('calls'), []);
  assert.deepEqual(
    await page.evaluate('[!!el("bundle-panel"), !!el("export-bundle"), !!el("import-bundle"), !!el("confirm-import"), !!el("bundle-preview"), !!el("bundle-receipt"), !!el("autostart-badge")]'),
    [false, false, false, false, false, false, false],
  );

  // 2. Local Studio: Bundle Export + Autostart Health Badges (Running / Stopped / Not installed)
  await page.evaluate(`document.getElementById('ab-setup').close();
    setup({ recipe: baseRecipe, online: false, target: 'antigravity', studioInfo: structuredClone(initialInfo) });`);
  assert.deepEqual(await page.evaluate('calls'), [], 'opening local setup must not fetch');
  assert.equal(await page.evaluate('el("confirm-import").disabled'), true);
  assert.equal(await page.evaluate('el("restore").disabled'), true);
  assert.equal(await page.evaluate('el("diff-panel").dataset.state'), 'changed');

  // Export Setup Bundle
  await page.evaluate(`el('export-bundle').click()`);
  await page.waitFor('el("bundle-receipt").dataset.state === "success"');
  assert.deepEqual(await page.evaluate('calls.at(-1)'), {
    url: '/api/export-bundle',
    method: 'POST',
    token: 'sample-token',
    body: { includeInlineAssets: false },
  });
  assert.equal(await page.evaluate('downloads.at(-1).download'), 'agent-bubbles-desktop.ab-bundle.json');
  assert.deepEqual(await page.evaluate('lastBlob.text().then(JSON.parse)'), await page.evaluate('exportedBundle'));
  const exportReceipt = await page.evaluate('el("bundle-receipt").textContent');
  assert.match(exportReceipt, /2 hosts/);
  assert.match(exportReceipt, /stripped for privacy/);

  // Tampered bundle is rejected cleanly during dry-run and keeps confirm disabled
  await page.evaluate(`feedBundle(tamperedBundle, 'tampered.ab-bundle.json')`);
  await page.waitFor('el("bundle-receipt").dataset.state === "warning"');
  assert.match(await page.evaluate('el("bundle-receipt").textContent'), /SHA-256|digest/i);
  assert.equal(await page.evaluate('el("bundle-preview").hidden'), true);
  assert.equal(await page.evaluate('el("confirm-import").disabled'), true);

  // Valid bundle triggers dry-run diff preview and enables Confirm Import
  await page.evaluate(`feedBundle(exportedBundle)`);
  await page.waitFor('!el("bundle-preview").hidden && !el("confirm-import").disabled');
  assert.deepEqual(await page.evaluate('calls.at(-1)'), {
    url: '/api/import-bundle',
    method: 'POST',
    token: 'sample-token',
    body: { bundle: await page.evaluate('exportedBundle'), dryRun: true },
  });
  assert.deepEqual(
    await page.evaluate(`[...el('bundle-preview').querySelectorAll('.setup-bundle-host-item')].map(li => [li.dataset.host, li.dataset.action, li.querySelector('.setup-bundle-host-summary').textContent])`),
    [
      ['antigravity', 'update', '2 changes across Surface, Typing FX'],
      ['codex', 'create', '1 change across Core'],
    ],
  );
  assert.deepEqual(
    await page.evaluate(`[...el('bundle-preview').querySelectorAll('.setup-bundle-path-chip')].map(c => c.textContent)`),
    ['surface.blur', 'typingFx.effect', 'basePreset'],
  );

  // Confirm Import runs live import, creates auto-backup, refreshes backups & saved-recipe diff
  await page.evaluate(`el('confirm-import').click()`);
  await page.waitFor('el("bundle-receipt").dataset.state === "success"');
  assert.deepEqual(await page.evaluate('calls.at(-1)'), {
    url: '/api/import-bundle',
    method: 'POST',
    token: 'sample-token',
    body: { bundle: await page.evaluate('exportedBundle'), dryRun: false },
  });
  assert.match(await page.evaluate('el("bundle-receipt").textContent'), /ab-20261213-auto/);
  assert.equal(await page.evaluate('el("bundle-preview").hidden'), true);
  assert.equal(await page.evaluate('el("confirm-import").disabled'), true);
  assert.equal(await page.evaluate('el("backup-select").value'), 'ab-20261213-auto');
  assert.equal(await page.evaluate('el("restore").disabled'), false);
  // Saved recipe for antigravity now matches baseRecipe -> diff panel refreshes to clean!
  assert.equal(await page.evaluate('el("diff-panel").dataset.state'), 'clean');

  // Autostart Health Badge across all 3 states in EN
  await page.evaluate(`el('diagnose').click()`);
  await page.waitFor('!!el("autostart-badge")');
  assert.deepEqual(
    await page.evaluate('[el("autostart-badge").textContent, el("autostart-badge").dataset.tone, el("autostart-badge").dataset.autostartState]'),
    ['Autostart: Installed · Running', 'ok', 'running'],
  );

  await page.evaluate(`change('target', 'codex'); el('diagnose').click();`);
  await page.waitFor('!!el("autostart-badge")');
  assert.deepEqual(
    await page.evaluate('[el("autostart-badge").textContent, el("autostart-badge").dataset.tone, el("autostart-badge").dataset.autostartState]'),
    ['Autostart: Installed · Stopped', 'warn', 'stopped'],
  );

  await page.evaluate(`change('target', 'dsh'); el('diagnose').click();`);
  await page.waitFor('!!el("autostart-badge")');
  assert.deepEqual(
    await page.evaluate('[el("autostart-badge").textContent, el("autostart-badge").dataset.tone, el("autostart-badge").dataset.autostartState]'),
    ['Autostart: Not installed', 'neutral', 'not-installed'],
  );

  // 3. Bilingual ZH verification for bundle controls, dry-run preview, confirm import & autostart badge
  await page.evaluate(`document.getElementById('ab-setup').close();
    setup({ recipe: baseRecipe, online: false, target: 'antigravity', lang: 'zh', studioInfo: structuredClone(initialInfo) });`);
  assert.equal(await page.evaluate('el("export-bundle").textContent'), '导出跨机迁移包');
  assert.equal(await page.evaluate('el("import-label").querySelector(".setup-file-label").textContent'), '导入迁移包');
  assert.equal(await page.evaluate('el("confirm-import").textContent'), '确认导入（自动备份）');

  await page.evaluate(`el('diagnose').click()`);
  await page.waitFor('!!el("autostart-badge")');
  assert.equal(await page.evaluate('el("autostart-badge").textContent'), '自启守护：已安装 · 运行中');

  await page.evaluate(`feedBundle(exportedBundle)`);
  await page.waitFor('!el("bundle-preview").hidden && !el("confirm-import").disabled');
  assert.match(await page.evaluate('el("bundle-preview").textContent'), /预演变更预览/);
  assert.match(await page.evaluate('el("bundle-preview").textContent'), /气泡表面/);
  await page.evaluate(`el('confirm-import').click()`);
  await page.waitFor('el("bundle-receipt").dataset.state === "success"');
  assert.match(await page.evaluate('el("bundle-receipt").textContent'), /已自动创建备份 ab-20261213-auto/);

  assert.deepEqual(page.errors, []);
});

test('setup helpers: zero innerHTML, SHA-256 backup integrity detection, and Quick CLI Apply slug resolution', async () => {
  const setupSrc = await readFile(new URL('../playground/setup.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(setupSrc, /from\s+['"]node:|import\s*\(\s*['"]node:/, 'setup.mjs must have zero node:* imports');
  assert.doesNotMatch(setupSrc, /\.innerHTML\s*[+]?=/, 'setup.mjs must have zero innerHTML assignments');

  const sha = 'a'.repeat(64);
  assert.equal(resolveBackupIntegrity({ id: 's1', checksums: { status: 'verified', verified: 3, unverified: 0, total: 3 } }).status, 'verified');
  assert.equal(resolveBackupIntegrity({ id: 's2', sha256: sha, fileCount: 2 }).status, 'verified');
  assert.equal(resolveBackupIntegrity({ id: 's3', sha256Verified: true, fileCount: 1 }).status, 'verified');
  assert.equal(resolveBackupIntegrity({ id: 's4', files: [{ relPath: 'a.json', sha256: sha }, { relPath: 'b.json', sha256: sha }] }).status, 'verified');
  assert.equal(resolveBackupIntegrity({ id: 's5', files: [{ relPath: 'a.json', sha256: sha }, { relPath: 'b.json' }] }).status, 'partial');
  assert.equal(resolveBackupIntegrity({ id: 's6', checksums: { status: 'legacy-unverified', verified: 0, unverified: 2, total: 2 } }).status, 'legacy');
  assert.equal(resolveBackupIntegrity({ id: 's7', createdAt: '2026-12-12T00:00:00.000Z', fileCount: 2 }).status, 'legacy');
  assert.equal(resolveBackupIntegrity(null).status, 'legacy');

  // Catalog / preset slug resolution & Quick CLI Apply command builder
  assert.equal(resolveCatalogSlug({ recipe: { basePreset: 'winter-snow' } }), 'winter-snow');
  assert.equal(resolveCatalogSlug({ recipe: { basePreset: 'qq-chibi', meta: { id: 'catppuccin-mocha' } } }), 'catppuccin-mocha');
  assert.equal(resolveCatalogSlug({ recipe: { basePreset: 'winter-snow' }, slug: 'night-sakura-velvet' }), 'sakura');
  assert.equal(resolveCatalogSlug({ recipe: { basePreset: 'winter-snow', surface: { opacity: 0.77, blur: 18 } } }), null);
  assert.equal(resolveCatalogSlug({ recipe: { basePreset: 'winter-snow', surface: { opacity: 0.77 } }, slug: 'bad; rm -rf /' }), null);

  assert.deepEqual(buildQuickCliApplyCommand({ recipe: { basePreset: 'winter-snow' } }), {
    command: 'npx agent-bubbles apply winter-snow --dry-run',
    slug: 'winter-snow',
    isCustom: false,
  });
  assert.deepEqual(buildQuickCliApplyCommand({ recipe: { basePreset: 'winter-snow' }, dryRun: false }), {
    command: 'npx agent-bubbles apply winter-snow',
    slug: 'winter-snow',
    isCustom: false,
  });
  assert.deepEqual(buildQuickCliApplyCommand({ recipe: { basePreset: 'qq-chibi', meta: { id: 'catppuccin-mocha' } }, target: 'codex' }), {
    command: 'npx agent-bubbles apply catppuccin-mocha --target codex --dry-run',
    slug: 'catppuccin-mocha',
    isCustom: false,
  });
  assert.deepEqual(buildQuickCliApplyCommand({ recipe: { basePreset: 'winter-snow', surface: { opacity: 0.72, blur: 16 } } }), {
    command: 'npx agent-bubbles apply recipe.json --dry-run',
    slug: null,
    isCustom: true,
  });
  assert.deepEqual(buildQuickCliApplyCommand({ recipe: { basePreset: 'winter-snow', surface: { opacity: 0.72 } }, target: 'dsh' }), {
    command: 'npx agent-bubbles apply recipe.json --target dsh --dry-run',
    slug: null,
    isCustom: true,
  });
  assert.throws(() => buildQuickCliApplyCommand({ recipe: { basePreset: 'imessage' }, target: 'codex; evil' }), TypeError);
});

test('setup renders SHA-256 backup integrity badges (verified vs legacy vs partial) and 1-click Quick CLI Apply copy in EN & ZH', browserRequired, async t => {
  const page = await setupPage(t);
  await page.evaluate(`const meta = document.createElement('meta');
    meta.name = 'ab-studio-token'; meta.content = 'sample'; document.head.append(meta);
    window.copied = [];
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: async text => { copied.push(text); } },
    });
    window.sha = 'f'.repeat(64);
    window.integrityStudioInfo = {
      backups: [
        { id: 'ab-20261213-sha', createdAt: '2026-12-13T08:00:00.000Z', fileCount: 2, checksums: { status: 'verified', verified: 2, unverified: 0, total: 2 }, sha256: sha },
        { id: 'ab-20261212-part', createdAt: '2026-12-12T18:00:00.000Z', fileCount: 2, files: [{ relPath: 'a.json', sha256: sha }, { relPath: 'b.json' }] },
        { id: 'ab-20261210-old', createdAt: '2026-12-10T10:00:00.000Z', fileCount: 2 },
      ],
    };

    // 1. Local Studio EN: SHA-256 verified -> Partial -> Legacy snapshot switching
    setup({
      recipe: { basePreset: 'winter-snow' },
      online: false,
      target: 'antigravity',
      lang: 'en',
      studioInfo: integrityStudioInfo,
    });`);

  assert.deepEqual(
    await page.evaluate('[el("backup-integrity").hidden, el("backup-integrity").textContent, el("backup-integrity").dataset.integrity, el("backup-integrity").dataset.tone]'),
    [false, 'SHA-256 verified', 'verified', 'ok'],
  );
  await page.evaluate(`change('backup-select', 'ab-20261212-part')`);
  assert.deepEqual(
    await page.evaluate('[el("backup-integrity").textContent, el("backup-integrity").dataset.integrity, el("backup-integrity").dataset.tone]'),
    ['Partial SHA-256', 'partial', 'warn'],
  );
  await page.evaluate(`change('backup-select', 'ab-20261210-old')`);
  assert.deepEqual(
    await page.evaluate('[el("backup-integrity").textContent, el("backup-integrity").dataset.integrity, el("backup-integrity").dataset.tone]'),
    ['Legacy backup', 'legacy', 'neutral'],
  );

  // Desktop CDP Quick CLI Apply inside Local Studio (preset slug + target switching + 1-click Copy + feedback)
  await page.evaluate(`el('guide').open = true`);
  assert.match(await page.evaluate('el("quick-cli-title").textContent'), /Desktop CDP/i);
  assert.match(await page.evaluate('el("quick-cli-hint").textContent'), /--dry-run/);
  assert.doesNotMatch(await page.evaluate('el("quick-cli-hint").textContent'), /--write/);
  assert.equal(await page.evaluate('el("quick-cli").textContent'), 'npx agent-bubbles apply winter-snow --dry-run');
  assert.equal(await page.evaluate('el("quick-cli-badge").dataset.kind'), 'slug');
  await page.evaluate(`el('quick-cli-copy').click()`);
  assert.equal(await page.waitFor('copied[0]'), 'npx agent-bubbles apply winter-snow --dry-run');
  assert.equal(await page.evaluate('el("quick-cli-copy").textContent'), 'Copied!');
  assert.equal(await page.evaluate('el("quick-cli-note").hidden'), false);

  await page.evaluate(`change('target', 'codex')`);
  assert.equal(await page.evaluate('el("quick-cli").textContent'), 'npx agent-bubbles apply winter-snow --target codex --dry-run');

  // 2. Online Studio ZH: no backup integrity badge (isolated), custom recipe falls back to recipe.json, catalog slug uses slug
  await page.evaluate(`document.getElementById('ab-setup').close();
    setup({
      recipe: { basePreset: 'winter-snow', surface: { opacity: 0.72, blur: 18 } },
      online: true,
      target: 'antigravity',
      lang: 'zh',
      studioInfo: integrityStudioInfo,
    });`);
  assert.equal(await page.evaluate('el("backup-integrity")'), null);
  assert.match(await page.evaluate('el("quick-cli-title").textContent'), /桌面端 CDP/);
  assert.equal(await page.evaluate('el("quick-cli").textContent'), 'npx agent-bubbles apply recipe.json --dry-run');
  assert.equal(await page.evaluate('el("quick-cli-badge").dataset.kind'), 'custom');
  await page.evaluate(`el('quick-cli-copy').click()`);
  assert.equal(await page.waitFor('copied[1]'), 'npx agent-bubbles apply recipe.json --dry-run');
  assert.equal(await page.evaluate('el("quick-cli-copy").textContent'), '已复制');

  // 3. Local Studio ZH: SHA-256 校验 vs 旧版备份 & catalog slug
  await page.evaluate(`document.getElementById('ab-setup').close();
    setup({
      recipe: { basePreset: 'qq-chibi', meta: { id: 'catppuccin-mocha' } },
      online: false,
      target: 'antigravity',
      lang: 'zh',
      studioInfo: integrityStudioInfo,
    });`);
  assert.equal(await page.evaluate('el("backup-integrity").textContent'), 'SHA-256 校验');
  await page.evaluate(`change('backup-select', 'ab-20261210-old')`);
  assert.equal(await page.evaluate('el("backup-integrity").textContent'), '旧版备份');
  assert.equal(await page.evaluate('el("quick-cli").textContent'), 'npx agent-bubbles apply catppuccin-mocha --dry-run');
  assert.deepEqual(page.errors, []);
});
