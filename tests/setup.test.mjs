import assert from 'node:assert/strict';
import test from 'node:test';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { setupCommands } from '../playground/setup.mjs';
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
    await page.evaluate('[!!el("diff-panel"), !!el("backup-select"), !!el("doctor-panel"), !!el("diagnose"), !!el("doctor-output")]'),
    [false, false, false, false, false],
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
