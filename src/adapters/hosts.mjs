// These two checks per host are also serialized into the CDP evaluation. Keep
// them self-contained so a window navigating after /json/list is checked again.
function antigravityUrl(url, type, title) {
  if (/Launchpad/i.test(title)) return false;
  if (url.protocol === 'plugin:' && url.hostname.startsWith('swarm--')) return type === 'page' || type === 'iframe';
  if (type !== 'page') return false;
  return url.protocol === 'vscode-file:' || (['http:', 'https:'].includes(url.protocol)
    && ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname));
}

function antigravityDocument() {
  return (location.protocol === 'vscode-file:' && /antigravity/i.test(location.pathname))
    || (location.protocol === 'plugin:' && location.hostname.startsWith('swarm--'))
    || window.__APP_CONFIG__?.productName?.toLowerCase() === 'antigravity'
    || document.querySelector('body[data-agy-theme], body[data-newux-theme], [id="antigravity.agentSidePanelInputBox"]');
}

function codexUrl(url, type) {
  return type === 'page' && url.protocol === 'app:' && url.host === '-' && !url.username && !url.password
    && !/^\/(?:detached-window\.html|application-network)(?:\/|$)/.test(url.pathname);
}

function codexDocument() {
  return document.querySelector('meta[name="codex-primary-runtime-preload"]')
    && document.querySelector('#root [data-codex-composer-root], #root [data-app-action-timeline-scroll], #root form[data-chatgpt-composer]');
}

function dshUrl(url, type) {
  return type === 'page' && url.protocol === 'dsh-app:' && url.host === 'app' && !url.username && !url.password;
}

function dshDocument() {
  return document.querySelector('meta[name="apple-mobile-web-app-title"][content="DSH"]')
    && document.querySelector('#root [data-chat-flow], #root [data-composer-seat]');
}

export const HOSTS = Object.freeze({
  generic: {
    id: 'generic', name: 'Generic', defaultPersona: 'gemini', defaultPort: null,
    profileNames: [], launch: {}, selectors: null, attach: './generic/attach.mjs',
  },
  antigravity: {
    id: 'antigravity', name: 'Antigravity', defaultPersona: 'gemini', defaultPort: null,
    profileNames: ['Antigravity'], matchesUrl: antigravityUrl, matchesDocument: antigravityDocument,
    selectors: './antigravity/selectors.css', attach: './antigravity/attach.mjs',
    launch: {
      darwin: 'open -a Antigravity --args --remote-debugging-port=0',
      win32: '& "$env:LOCALAPPDATA\\Programs\\Antigravity\\Antigravity.exe" --remote-debugging-port=0',
      linux: 'antigravity --remote-debugging-port=0',
    },
  },
  codex: {
    id: 'codex', name: 'Codex Desktop', defaultPersona: 'chatgpt', defaultPort: 9223,
    profileNames: ['Codex'], matchesUrl: codexUrl, matchesDocument: codexDocument,
    selectors: './codex/selectors.css', attach: './codex/attach.mjs',
    launch: {
      darwin: 'open -a "/Applications/ChatGPT.app" --args --remote-debugging-port=9223',
      win32: '& "C:\\path\\to\\Codex.exe" --remote-debugging-port=9223',
      linux: '/path/to/codex-desktop --remote-debugging-port=9223',
    },
  },
  dsh: {
    id: 'dsh', name: 'DSH Harness Desktop', defaultPersona: 'deepseek', defaultPort: 9224,
    profileNames: ['dsh-desktop'], matchesUrl: dshUrl, matchesDocument: dshDocument,
    selectors: './dsh/selectors.css', attach: './dsh/attach.mjs',
    launch: {
      darwin: 'open -a "/Applications/DSH Desktop.app" --args --remote-debugging-port=9224',
      win32: '& "C:\\path\\to\\DSH Desktop.exe" --remote-debugging-port=9224',
      linux: '/path/to/dsh-desktop --remote-debugging-port=9224',
    },
  },
});

export const TARGETS = Object.freeze(Object.keys(HOSTS));

export function getHost(id) {
  if (typeof id !== 'string' || !Object.hasOwn(HOSTS, id)) throw new TypeError('Unknown target: ' + id);
  return HOSTS[id];
}
