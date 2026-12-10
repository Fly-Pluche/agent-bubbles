import fs from 'node:fs';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { homedir, tmpdir, uptime } from 'node:os';
import { join, resolve, win32 } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { assertOutsideAppBundle, atomicWrite } from '../atomic-write.mjs';

export const CDP_RELAUNCH_GUARD_FILE = join(tmpdir(), 'agent-bubbles-cdp-relaunch-guard.json');
export const CODEX_THEME_GUARD_FILE = join(tmpdir(), 'ag-codex-cdp-relaunch-guard.json');

export function parsePosixEtimeSeconds(raw) {
  const match = /^(?:(\d+)-)?(\d{1,2}(?::\d{2}){0,2})$/.exec(String(raw).trim());
  if (!match) return Infinity;
  const [, days, clock] = match;
  const [seconds, minutes = 0, hours = 0] = clock.split(':').reverse().map(Number);
  if (seconds > 59 || minutes > 59 || (days && (clock.length !== 8 || hours > 23))) return Infinity;
  const total = Number(days ?? 0) * 86400 + hours * 3600 + minutes * 60 + seconds;
  return Number.isSafeInteger(total) ? total : Infinity;
}

const conversationDir = (home, channel) => join(home, '.gemini',
  channel === 'insiders' ? 'antigravity-insiders' : 'antigravity', 'conversations');

export function hasActiveConversationWal(conversationsDirs = ['stable', 'insiders'].map(c => conversationDir(homedir(), c)),
  { windowSec = 15, procElapsedSec = Infinity, nowMs = Date.now(), fsImpl = fs } = {}) {
  if (Number.isFinite(procElapsedSec) && procElapsedSec < 4) return false;
  const procStartMs = nowMs - procElapsedSec * 1000;
  for (const dir of conversationsDirs) {
    let names;
    try { names = fsImpl.readdirSync(dir); } catch { continue; }
    for (const name of names.filter(name => name.endsWith('.db-wal'))) {
      try {
        const stat = fsImpl.statSync(join(dir, name));
        if (stat.size > 4096 && nowMs - stat.mtimeMs < windowSec * 1000 &&
          !(procStartMs > 0 && stat.mtimeMs <= procStartMs + 2500)) return true;
      } catch { /* SQLite may remove the WAL between readdir and stat. */ }
    }
  }
  return false;
}

export function evaluateColdStartDecision({ proc, hasActivePort = false, hasActiveWal = false, guard = {},
  externalGuard = {}, codexDaemonRunning = false, nowMs = Date.now(), systemUptimeSec = Infinity,
  daemonUptimeSec = Infinity, isIgnored = false, coldStartWindowSec = 15, updatedWindowSec = 25,
  bootSystemMaxSec = 300, bootDaemonMaxSec = 60, bootProcMaxSec = 180, codexYieldSec = 5 }) {
  if (!proc || proc.hasCdpFlag || isIgnored || hasActivePort) return { action: 'skip', reason: 'already-ready-or-ignored' };
  const maxWindowSec = proc.hasUpdatedFlag ? updatedWindowSec : coldStartWindowSec;
  const inNormalWindow = Number.isFinite(proc.elapsedSec) && proc.elapsedSec <= maxWindowSec;
  const inBootRaceWindow = Number.isFinite(proc.elapsedSec) && proc.elapsedSec <= bootProcMaxSec &&
    Number.isFinite(systemUptimeSec) && systemUptimeSec <= bootSystemMaxSec &&
    Number.isFinite(daemonUptimeSec) && daemonUptimeSec <= bootDaemonMaxSec;
  if (!inNormalWindow && !inBootRaceWindow) return { action: 'exempt', reason: 'uptime-exceeded', maxWindowSec };
  if (hasActiveWal) return { action: 'exempt', reason: 'active-wal-write' };

  const lastAt = guard.lastRelaunchAtMs ?? 0;
  const deltaMs = nowMs - lastAt;
  const cooldownMs = lastAt > 0 && guard.lastAttachedAtMs >= lastAt ? 3000 : 60000;
  if (guard.handledPids?.includes(proc.pid) || (lastAt > 0 && deltaMs < cooldownMs)) {
    return { action: 'exempt', reason: 'cooldown-active', deltaMs, cooldownMs };
  }
  const externalLastAt = externalGuard.lastRelaunchAtMs;
  if (externalGuard.handledPids?.includes(proc.pid) && externalLastAt > 0 && nowMs - externalLastAt < 15000) {
    return { action: 'wait', reason: 'external-relaunch-in-progress' };
  }
  if (codexDaemonRunning && proc.elapsedSec < codexYieldSec) {
    return { action: 'wait', reason: 'yield-to-codex-daemon', waitUntilSec: codexYieldSec };
  }
  const reason = proc.hasUpdatedFlag ? 'cold-start-post-update' : 'cold-start-unflagged';
  return { action: 'relaunch', reason: inNormalWindow ? reason : 'boot-race-unflagged' };
}

const helper = /(?:--type=|--crashpad|--utility-sub-type=|--ms-enable-electron-run-as-node|\bHelper\b|agent-bubbles|daemon\.mjs)/i;
const psOptions = { encoding: 'utf8', timeout: 3000, windowsHide: true, maxBuffer: 16 * 1024 * 1024 };
const powershell = script => ['-NoProfile', '-NonInteractive', '-Command', '[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false); ' + script];
const psLiteral = value => "'" + value.replaceAll("'", "''") + "'";

function processInfo(pid, cmd, appPath, exePath, elapsedSec) {
  const name = win32.basename(exePath);
  if (!Number.isSafeInteger(pid) || pid <= 1 || !cmd || helper.test(cmd) ||
    /^(?:node(?:js)?|.*(?:sidecar|crashpad_handler|helper|renderer))(?:\.exe)?$/i.test(name)) return null;
  return { pid, cmd, appPath, exePath, elapsedSec, channel: /insiders/i.test(win32.basename(appPath)) ? 'insiders' : 'stable',
    hasCdpFlag: /(?:^|\s)"?--remote-debugging-port(?:[=\s"]|$)/.test(cmd),
    hasUpdatedFlag: /(?:^|\s)"?--updated(?:[=\s"]|$)/.test(cmd) };
}

function posixPaths(cmd, platform, appPath) {
  if (appPath && (cmd === appPath || cmd.startsWith(appPath + ' '))) {
    const bundle = platform === 'darwin' && /^(.*\.app)\/Contents\/MacOS\/[^/]+$/.exec(appPath);
    return { exePath: appPath, appPath: bundle ? bundle[1] : appPath };
  }
  if (platform === 'linux') {
    const exePath = cmd.split(/\s/, 1)[0];
    if (!appPath && /(?:^|\/)antigravity(?:-insiders)?$/.test(exePath)) return { exePath, appPath: exePath };
  } else {
    const match = /^(\/.*?\.app)\/Contents\/MacOS\/(?:Electron|Antigravity(?: - Insiders)?)(?=\s|$)/i.exec(cmd);
    if (match && !/\s(?:\/|--)/.test(match[1]) && (appPath ? match[1] === appPath : /\/Antigravity(?: - Insiders)?\.app$/i.test(match[1]))) {
      return { exePath: match[0], appPath: match[1] };
    }
    if (appPath?.endsWith('.app') && cmd.startsWith(appPath + '/Contents/MacOS/')) {
      const executable = cmd.slice((appPath + '/Contents/MacOS/').length).split(/\s/, 1)[0];
      if (executable && !executable.includes('/')) return { exePath: appPath + '/Contents/MacOS/' + executable, appPath };
    }
  }
}

export function probeAntigravityProcesses({ platform = process.platform, appPath, execFileSyncImpl = execFileSync } = {}) {
  if (platform === 'win32') {
    const names = appPath ? [win32.basename(appPath)] : ['Antigravity.exe', 'Antigravity - Insiders.exe'];
    const filter = names.map(name => 'Name = "' + name.replaceAll('"', '') + '"').join(' OR ');
    const script = '$session=(Get-Process -Id $PID).SessionId; Get-CimInstance Win32_Process -Filter ' + psLiteral(filter) +
      ' | Where-Object { $_.SessionId -eq $session }' +
      ' | Select-Object ProcessId,ExecutablePath,CommandLine,@{n="ElapsedSec";e={[math]::Floor(((Get-Date)-$_.CreationDate).TotalSeconds)}} | ConvertTo-Json -Compress';
    const output = execFileSyncImpl('powershell.exe', powershell(script), psOptions).trim();
    return [JSON.parse(output || '[]')].flat().flatMap(row => {
      const exe = row?.ExecutablePath;
      if (!exe || !names.some(name => name.toLowerCase() === win32.basename(exe).toLowerCase()) ||
        (appPath && win32.resolve(exe).toLowerCase() !== win32.resolve(appPath).toLowerCase())) return [];
      const age = row.ElapsedSec;
      return processInfo(+row.ProcessId, row.CommandLine, exe, exe, Number.isFinite(age) && age >= 0 ? age : Infinity) ?? [];
    });
  }
  if (!['darwin', 'linux'].includes(platform)) return [];
  const output = execFileSyncImpl('ps', ['-axo', 'pid=,etime=,command='], psOptions);
  return output.split(/\r?\n/).flatMap(line => {
    const match = /^\s*(\d+)\s+(\S+)\s+(.+)$/.exec(line);
    if (!match || helper.test(match[3])) return [];
    const paths = posixPaths(match[3], platform, appPath);
    return paths ? processInfo(+match[1], match[3], paths.appPath, paths.exePath, parsePosixEtimeSeconds(match[2])) ?? [] : [];
  });
}

export function isCodexThemeDaemonRunning({ platform = process.platform, execFileSyncImpl = execFileSync } = {}) {
  try {
    const output = platform === 'win32'
      ? execFileSyncImpl('powershell.exe', powershell("Get-CimInstance Win32_Process -Filter \"Name='node.exe' OR Name='antigravity-codex-daemon.exe'\" | Select-Object -ExpandProperty CommandLine"), psOptions)
      : execFileSyncImpl('ps', ['-axo', 'command='], psOptions);
    return /(?:^|[\s/"\\])(?:antigravity-codex-daemon(?:\.(?:mjs|js|cjs|exe))?|(?:antigravity-)?codex-theme[/\\]core[/\\]daemon\.mjs)(?:$|[\s"])/im.test(output);
  } catch { return false; }
}

function readGuard(path, { ignoreErrors = false } = {}) {
  try { return JSON.parse(fs.readFileSync(path, 'utf8').replace(/^\uFEFF/, '')); }
  catch (error) { if (ignoreErrors || error.code === 'ENOENT') return {}; throw error; }
}

function pidAlive(pid) {
  try { process.kill(pid, 0); return true; } catch (error) { return error.code !== 'ESRCH'; }
}

// ps command= joins argv with spaces. Confirm the executable independently before signalling a PID.
function currentExecutable(proc, platform) {
  if (platform === 'darwin') {
    const line = execFileSync('ps', ['-p', String(proc.pid), '-o', 'uid=,comm='], psOptions).trim();
    const match = /^(\d+)\s+(.+)$/.exec(line);
    if (match && +match[1] === process.getuid() && match[2] === proc.exePath) return proc.exePath;
  } else {
    const dir = '/proc/' + proc.pid;
    const actual = fs.readlinkSync(dir + '/exe');
    const matches = proc.exePath.includes('/') ? actual === fs.realpathSync(proc.exePath) : actual.endsWith('/' + proc.exePath);
    if (matches && fs.statSync(dir).uid === process.getuid()) return actual;
  }
  throw new Error('Antigravity process owner or executable changed.');
}

export function createAntigravityRelaunchController(options = {}) {
  const { platform = process.platform, homeDir = homedir(), guardFile = CDP_RELAUNCH_GUARD_FILE,
    externalGuardFile = CODEX_THEME_GUARD_FILE, now = Date.now, getSystemUptimeSec = uptime,
    probeProcesses = probeAntigravityProcesses, checkActiveWal = hasActiveConversationWal,
    checkCodexDaemon = isCodexThemeDaemonRunning, isPidAlive = pidAlive, killProcess = process.kill,
    sleep = delay, spawnSyncImpl = spawnSync, spawnImpl = spawn } = options;
  const appPath = options.appPath && (platform === 'win32' ? win32.resolve(options.appPath) : resolve(options.appPath));
  const daemonStartedAtMs = now();
  const ignoredPids = new Set(), announcedExemptPids = new Set();
  let isRelaunching = false;
  function save(guard) {
    if (platform === 'darwin') assertOutsideAppBundle(guardFile);
    atomicWrite(guardFile, JSON.stringify(guard) + '\n', 0o600);
  }
  function markCdpAttached() {
    const guard = readGuard(guardFile);
    if (guard.lastRelaunchAtMs > 0 && (guard.lastAttachedAtMs ?? 0) < guard.lastRelaunchAtMs) {
      save({ ...guard, lastAttachedAtMs: now() });
    }
  }

  function run(command, args, timeout) {
    const result = spawnSyncImpl(command, args, { stdio: 'ignore', timeout, ...(platform === 'win32' && { windowsHide: true }) });
    if (result.error) throw result.error;
    if (result.status !== 0) throw new Error(command + ' failed to complete (status ' + result.status + ').');
  }
  async function waitForExit(pid, attempts) {
    for (let i = 0; i < attempts && isPidAlive(pid); i++) await sleep(100);
    return !isPidAlive(pid);
  }
  async function restart(proc, exePath) {
    const { pid } = proc;
    if (platform === 'win32') {
      run('powershell.exe', powershell("$ErrorActionPreference='Stop'; $p=Get-Process -Id " + pid +
        '; if ($p.Path -ne ' + psLiteral(proc.exePath) + ') {throw "Executable changed"};' +
        ' $null=$p.CloseMainWindow(); if (!$p.WaitForExit(1800)) {Stop-Process -InputObject $p -Force; $p.WaitForExit(1000) | Out-Null}'), 5000);
      if (isPidAlive(pid)) throw new Error('Antigravity did not exit.');
    } else {
      killProcess(pid, 'SIGTERM');
      if (!await waitForExit(pid, 44)) {
        if (killProcess === process.kill) currentExecutable(proc, platform);
        killProcess(pid, 'SIGKILL');
        if (!await waitForExit(pid, 10)) throw new Error('Antigravity did not exit.');
      }
    }
    await sleep(180);
    const flag = '--remote-debugging-port=0';
    if (platform === 'darwin') run('/usr/bin/open', ['-a', proc.appPath, '--args', flag], 5000);
    else {
      const child = spawnImpl(exePath, [flag], { detached: true, stdio: 'ignore', windowsHide: false });
      if (child.once) await once(child, 'spawn');
      child.unref();
    }
  }

  async function maybeAutoRelaunch({ hasActivePort = false } = {}) {
    if (hasActivePort || isRelaunching) return { action: 'idle' };
    isRelaunching = true;
    try {
      for (const pid of ignoredPids) if (!isPidAlive(pid)) {
        ignoredPids.delete(pid);
        announcedExemptPids.delete(pid);
      }
      for (const proc of probeProcesses({ platform, appPath })) {
        if (!Number.isSafeInteger(proc.pid) || proc.pid <= 1 || (!appPath && proc.channel !== 'stable')) continue;
        if (appPath && ![proc.appPath, proc.exePath].some(path => platform === 'win32'
          ? path?.toLowerCase() === appPath.toLowerCase() : path === appPath)) continue;
        const nowMs = now();
        const info = { pid: proc.pid, elapsedSec: proc.elapsedSec };
        const dirs = [conversationDir(homeDir, proc.channel)];
        let codexDaemonRunning;
        function assess(time) {
          const elapsedSec = proc.elapsedSec + (time - nowMs) / 1000;
          const current = { proc: { ...proc, elapsedSec }, isIgnored: ignoredPids.has(proc.pid), nowMs: time,
            daemonUptimeSec: (time - daemonStartedAtMs) / 1000, systemUptimeSec: getSystemUptimeSec() };
          const eligibility = evaluateColdStartDecision(current);
          if (eligibility.action !== 'relaunch') return { decision: eligibility };
          current.hasActiveWal = checkActiveWal(dirs, { procElapsedSec: elapsedSec, nowMs: time });
          if (current.hasActiveWal) return { decision: evaluateColdStartDecision(current) };
          current.guard = readGuard(guardFile);
          // The Codex theme daemon can leave a partial write while we read its guard.
          current.externalGuard = readGuard(externalGuardFile, { ignoreErrors: true });
          if (elapsedSec < 5) current.codexDaemonRunning = codexDaemonRunning ??= checkCodexDaemon({ platform });
          return { decision: evaluateColdStartDecision(current), guard: current.guard };
        }
        let { decision } = assess(nowMs);
        if (decision.action === 'skip') continue;
        if (decision.action === 'relaunch') {
          // Serialize competing watchers for this PID. Recheck the WAL and guards before committing.
          if (platform === 'darwin') assertOutsideAppBundle(guardFile);
          const claim = guardFile + '.' + proc.pid + '.lock';
          try { fs.writeFileSync(claim, '', { flag: 'wx', mode: 0o600 }); }
          catch (error) { if (error.code === 'EEXIST') continue; throw error; }
          let exePath;
          try {
            exePath = platform !== 'win32' && killProcess === process.kill ? currentExecutable(proc, platform) : proc.exePath;
            const final = assess(now());
            decision = final.decision;
            if (decision.action === 'relaunch') {
              const handledPids = (final.guard.handledPids ?? []).filter(isPidAlive);
              save({ ...final.guard, lastRelaunchAtMs: now(), handledPids: [...handledPids, proc.pid] });
              ignoredPids.add(proc.pid);
            }
          } finally { fs.unlinkSync(claim); }
          if (decision.action === 'relaunch') {
            await restart(proc, exePath);
            return { action: 'relaunched', ...info, reason: decision.reason };
          }
        }
        if (decision.action === 'wait') return { action: 'wait', ...info, reason: decision.reason };
        if (decision.action === 'exempt') {
          ignoredPids.add(proc.pid);
          const firstNotice = !announcedExemptPids.has(proc.pid);
          announcedExemptPids.add(proc.pid);
          return { action: 'exempt', ...info, reason: decision.reason, firstNotice };
        }
      }
      return { action: 'idle' };
    } catch (error) { return { action: 'error', error: error.message }; }
    finally { isRelaunching = false; }
  }
  return { maybeAutoRelaunch, markCdpAttached };
}
