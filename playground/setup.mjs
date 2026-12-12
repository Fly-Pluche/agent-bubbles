import { getHost } from '../src/adapters/hosts.mjs';
import { shellQuote } from '../src/core/cli-flags.mjs';
import { normalizeRecipe } from '../src/core/recipe.mjs';

const desktops = ['antigravity', 'codex', 'dsh'];
const platforms = ['darwin', 'win32', 'linux'];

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

function downloadRecipe(recipe) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(recipe, null, 2) + '\n'], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = 'recipe.json';
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export function openSetup({ recipe, lang = 'en', target, online = true, port = '', studioInfo } = {}) {
  const snapshot = normalizeRecipe(recipe, { strict: true });
  const token = document.querySelector('meta[name="ab-studio-token"]')?.content;
  const local = online === false && Boolean(token);
  const system = local && document.querySelector('meta[name="ab-platform"]')?.content;
  const installedApps = local && studioInfo?.installedApps && typeof studioInfo.installedApps === 'object'
    ? studioInfo.installedApps
    : null;
  let backups = local && Array.isArray(studioInfo?.backups) ? [...studioInfo.backups] : [];
  const zh = lang.startsWith('zh');
  const t = (en, cn) => zh ? cn : en;
  const previous = document.getElementById('ab-setup');
  if (previous?.open) return previous;
  previous?.remove();

  const dialog = document.createElement('dialog');
  dialog.id = 'ab-setup';
  dialog.lang = lang;
  dialog.setAttribute('aria-labelledby', 'setup-title');
  // The template contains only fixed UI strings. Paths, errors and command text
  // are assigned through DOM properties below.
  dialog.innerHTML = `
    <header><h2 id="setup-title">${t('Try on desktop', '在电脑上试用')}</h2>
      <button type="button" id="setup-close">${t('Close', '关闭')}</button>
    </header>
    <p>${local
      ? t('Open a chat with local debugging enabled. Apply to matching windows now, or remove this temporary theme.', '打开已启用本机调试的聊天窗口，即可临时应用主题或还原。')
      : t('This page only prepares the file and commands. Run them on your own computer.', '此页面只准备配方和命令。请在自己的电脑上执行。')}</p>
    <div class="setup-fields">
      <label>${t('Desktop app', '桌面应用')}<select id="setup-target"></select></label>
      <label>${t('Debug port', '调试端口')}<input id="setup-port" dir="ltr" inputmode="numeric" autocomplete="off" aria-describedby="setup-port-error"></label>
    </div>
    <p id="setup-port-error" role="alert" hidden>${t('Use a port from 1 to 65535, or leave it blank.', '端口请填 1 到 65535，或留空自动查找。')}</p>
    ${local && installedApps ? `<div id="setup-detected-apps" class="setup-apps" aria-live="polite"></div>` : ''}
    ${local ? `<div class="setup-row">
      <button type="button" id="setup-apply" class="setup-primary">${t('Apply temporarily', '临时应用')}</button>
      <button type="button" id="setup-clean">${t('Remove temporary theme', '移除临时主题')}</button>
    </div>
    <section id="setup-launch-panel" hidden>
      <p id="setup-launch-help">${t('App closed? Start the default installation with local debugging, or reuse a connected window. This never closes an app or enables auto-start.', '应用还没打开？可从默认路径启用本机调试并启动应用，或复用已连接的窗口。不会关闭现有应用，也不会设置开机自启。')}</p>
      <button type="button" id="setup-launch" aria-describedby="setup-launch-help">${t('Launch & apply', '启动并临时应用')}</button>
    </section>
    <section id="setup-backup-panel" class="setup-backup">
      <div class="setup-row">
        <button type="button" id="setup-backup">${t('Create backup', '立即备份')}</button>
        <button type="button" id="setup-restore" disabled>${t('Restore latest', '恢复最近备份')}</button>
        <span id="setup-backup-info"></span>
      </div>
    </section>
    <p id="setup-receipt" role="status" hidden></p>` : ''}
    <details id="setup-guide" ${local ? '' : 'open'}>
      <summary>${t('First time? Start from your terminal', '首次使用？从终端启动')}</summary>
      <p>${t('Use Git and Node.js 22.13+. If you already have the project, open a terminal in its folder. Otherwise run this once.', '需要 Git 和 Node.js 22.13 以上版本。已有源码时在项目根目录打开终端，首次下载可执行以下命令。')}</p>
      <div class="setup-snippet"><code id="setup-clone" dir="ltr">git clone https://github.com/Fly-Pluche/agent-bubbles.git\ncd agent-bubbles</code></div>
      <div class="setup-row">
        <button type="button" id="setup-download" class="setup-primary">${t('Download recipe.json', '下载 recipe.json')}</button>
        <span>${t('Keep this file next to package.json. Check its name after download.', '将文件放在 package.json 旁边，确认文件名为 recipe.json。')}</span>
      </div>
      <div class="setup-fields">
        <label>${t('Operating system', '操作系统')}<select id="setup-platform">
          <option value="darwin">macOS</option><option value="win32">Windows · PowerShell</option><option value="linux">Linux</option>
        </select></label>
        <label>${t('Connection', '连接方式')}<select id="setup-method">
          <option value="launch">${t('Launch or reuse', '启动或复用')}</option>
          <option value="inject">${t('Already debugging', '已开启调试')}</option>
        </select></label>
      </div>
      <label id="setup-path-label"><span id="setup-path-title"></span><input id="setup-path" dir="ltr" autocomplete="off" spellcheck="false" aria-describedby="setup-path-error"></label>
      <p id="setup-path-error" role="status" hidden>${t('Enter the full executable path, or choose Already debugging if it is already connected.', '请填写可执行文件的完整路径，已开启调试则选择对应的连接方式。')}</p>
      <p id="setup-launch-note">${t('If the app is running without debugging, save your work and quit it fully before launching. Open a chat after launch.', '若应用已运行但未开启调试，请先保存工作并完全退出应用，再执行启动命令。启动后打开聊天窗口。')}</p>
      <div class="setup-snippet"><code id="setup-command" dir="ltr"></code></div>
      <p id="setup-undo-hint">${t('To undo the temporary change, run the following command.', '需要移除临时主题时，再执行下面这条命令。')}</p>
      <div class="setup-snippet"><code id="setup-undo" dir="ltr"></code></div>
      <p id="setup-copy-note" role="status" hidden></p>
    </details>
    <p class="setup-foot">${t('No auto-start or persistent changes. Stop any watcher before removing the theme. To turn debugging off, quit and reopen the app normally.', '不注册自启动，不写入持久主题。若已有 watch 服务，移除前请先停止它。完全退出并正常重开应用可关闭本次启动的调试端口。')}</p>`;
  const $ = name => dialog.querySelector('#setup-' + name);
  const hosts = $('target'), ports = $('port'), platform = $('platform'), path = $('path');
  for (const id of desktops) hosts.add(new Option(getHost(id).name, id));
  hosts.value = desktops.includes(target) ? target : 'antigravity';
  ports.value = String(port ?? '');
  platform.value = platforms.includes(system) ? system : detectPlatform();
  let busy = false;
  function canLaunch() {
    return local && platform.value === system && !path.value.trim() && $('method').value === 'launch' &&
      (system === 'darwin' || (system === 'win32' && hosts.value === 'antigravity'));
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

  for (const code of dialog.querySelectorAll('.setup-snippet code')) {
    const copy = document.createElement('button');
    copy.type = 'button';
    copy.textContent = t('Copy', '复制');
    copy.setAttribute('aria-describedby', code.id);
    code.after(copy);
    copy.onclick = async () => {
      const note = $('copy-note');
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
      code.parentElement.after(note);
      note.hidden = false;
    };
  }

  function render() {
    const connect = $('method').value === 'inject';
    const host = getHost(hosts.value);
    const plan = setupCommands({ target: hosts.value, platform: platform.value, port: ports.value, appPath: path.value, connect });
    const invalidPort = plan.error === 'port';
    ports.setAttribute('aria-invalid', String(invalidPort));
    $('port-error').hidden = !invalidPort;
    ports.placeholder = local || connect ? t('Auto', '自动查找') : host.defaultPort || t('Auto', '自动查找');
    if (local) {
      $('apply').disabled = $('clean').disabled = busy || invalidPort;
      $('launch-panel').hidden = !canLaunch();
      $('launch').disabled = busy || invalidPort || !canLaunch();
      $('backup').disabled = busy;
      $('restore').disabled = busy || !backups.length;
      $('backup-info').textContent = backups.length
        ? t(`${backups.length} backup${backups.length === 1 ? '' : 's'} · latest ${backups[0].id}`,
            `已有 ${backups.length} 份备份 · 最新 ${backups[0].id}`)
        : t('No backups yet.', '暂无备份。');
      for (const badge of dialog.querySelectorAll('#setup-detected-apps [data-app]')) {
        badge.dataset.selected = String(badge.dataset.app === hosts.value);
      }
    }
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
  hosts.onchange = () => { ports.value = path.value = ''; resetReceipt(); };
  platform.onchange = () => { path.value = ''; render(); };
  $('method').onchange = render;
  path.oninput = render;
  ports.oninput = resetReceipt;
  $('download').onclick = () => downloadRecipe(snapshot);
  $('close').onclick = () => dialog.close();
  dialog.onclose = () => dialog.remove();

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
      backups = Array.isArray(data.backups) ? data.backups : [{ id: data.id || 'latest', fileCount: data.count ?? 0 }];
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
    const receipt = $('receipt');
    busy = true;
    hosts.disabled = ports.disabled = path.disabled = platform.disabled = $('method').disabled = $('close').disabled = true;
    render();
    receipt.hidden = false;
    receipt.dataset.state = 'busy';
    receipt.textContent = t('Restoring latest backup…', '正在恢复最近备份…');
    try {
      const result = await fetch('/api/restore-host', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-ab-studio-token': token },
        body: '{}',
        signal: AbortSignal.timeout(45000),
      });
      const data = await result.json().catch(() => ({}));
      if (!result.ok || !data.ok) throw new Error(data.error || `HTTP ${result.status}`);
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

  if (local) {
    dialog.oncancel = event => { if (busy) event.preventDefault(); };
    $('apply').onclick = () => apply(false);
    $('clean').onclick = () => apply(true);
    $('launch').onclick = () => apply(false, true);
    $('backup').onclick = () => runBackup();
    $('restore').onclick = () => runRestore();
  }
  render();
  document.body.append(dialog);
  dialog.showModal();
  return dialog;
}
