# Security Policy / 安全策略

[English](#supported-versions) · [中文安全说明](#中文安全说明)

Agent Bubbles is designed as a **local-first, zero-dependency** chat customization engine. It styles AI chat interfaces without telemetry, without remote scripts, and without modifying host application binaries.

---

## Supported Versions

Security fixes are maintained on the latest `0.1.x` release line and the `main` branch.

| Version | Supported | Runtime Requirement |
| --- | --- | --- |
| `0.1.x` / `main` | ✅ Yes | Node.js `>= 22.13.0` |
| `< 0.1.0` | ❌ No | — |

---

## Security Architecture & Trust Boundaries

Every major subsystem enforces explicit, fail-closed security boundaries implemented directly in the repository:

| Surface | Policy & Safeguards | Source Reference |
| --- | --- | --- |
| **Supply Chain & Runtime** | Zero `dependencies` and zero `devDependencies` in `package.json`. No remote analytics, telemetry, fonts, CDN scripts, or background network calls. | [`package.json`](package.json) |
| **Desktop CDP Injection** | Connects strictly to loopback HTTP (`http://127.0.0.1:<port>/json/list`, `redirect: 'error'`) and loopback WebSocket debugger endpoints (`ws:` on `127.0.0.1`, `localhost`, or `[::1]` only; rejects embedded credentials, port mismatches, and non-`/devtools/page/` paths). Verifies target windows twice (`matchesUrl` + in-document `matchesDocument`). Never patches host binaries. | [`src/adapters/cdp.mjs`](src/adapters/cdp.mjs), [`src/adapters/hosts.mjs`](src/adapters/hosts.mjs) |
| **Filesystem Writes & App Bundles** | `assertOutsideAppBundle()` resolves real paths and refuses any write inside `.app` application bundles. `atomicWrite()` writes to an exclusive (`wx`) temporary file and atomically renames into place. | [`src/adapters/atomic-write.mjs`](src/adapters/atomic-write.mjs) |
| **Backup & Rollback Integrity** | Snapshots record SHA-256 digests and exact byte sizes for every regular file in `manifest.json` (`schemaVersion: 1`). Restore verifies every hash and byte length before writing, refuses symbolic links along the entire userDir/source/destination chain (`lstatSync`), rejects path traversal (`..`), absolute paths, backslashes, control characters, and reserved paths (`backups`, `.agent-bubbles.lock`), acquires an atomic lock directory, and rolls back all changes on failure. | [`src/adapters/backup.mjs`](src/adapters/backup.mjs), [`src/adapters/antigravity/codex-theme.mjs`](src/adapters/antigravity/codex-theme.mjs) |
| **Chrome / Edge MV3 Extension** | Requests **only** `activeTab`, `scripting`, and `storage`. Zero `host_permissions`, zero `<all_urls>`, zero background service worker, zero automatic `content_scripts`. Popup CSP enforces `connect-src 'none'`. Injection occurs strictly on explicit user click into the active tab's top-frame `ISOLATED` world on an exact HTTPS origin allowlist (rejects HTTP, iframes, subdomains, userinfo, and auth forms). Local `recipe.json` import caps size at `512 KiB`, nesting depth at `10`, blocks `__proto__`/`constructor`/`prototype`, and rejects remote URLs and SVG data URIs. | [`extension/manifest.json`](extension/manifest.json), [`extension/controller.mjs`](extension/controller.mjs), [`extension/recipe-import.mjs`](extension/recipe-import.mjs), [`src/adapters/browser/attach.mjs`](src/adapters/browser/attach.mjs) |
| **Online Studio (GitHub Pages)** | Pure static site (`data-studio-mode="online"`) with strict meta CSP (`default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'`). Has zero filesystem, CLI, or desktop CDP access. Share tokens (`#r=v1.<token>`) strip wallpapers and custom/model avatars automatically and enforce `16,384` char / `64 KiB` decompressed / depth `10` limits. | [`scripts/build-studio.mjs`](scripts/build-studio.mjs), [`bin/studio-pages.mjs`](bin/studio-pages.mjs), [`src/core/share.mjs`](src/core/share.mjs) |
| **Local Studio (`npm run preview`)** | Binds strictly to `127.0.0.1`. Enforces exact `Host` allowlist (`127.0.0.1:<port>`, `localhost:<port>`). Protects every `POST /api/*` route with exact `Origin` validation, a per-session cryptographic `X-AB-Studio-Token` (`randomBytes(24)`), strict `application/json` `Content-Type`, and a `10 MiB` body cap. Sets `Content-Security-Policy: frame-ancestors 'none'`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, and `Cache-Control: no-store`. Serves static files only after `realpath` confinement to allowlisted repository directories. | [`bin/preview.mjs`](bin/preview.mjs) |
| **Recipe & Asset Hardening** | Blocks prototype-pollution keys (`__proto__`, `constructor`, `prototype`), validates every enum/numeric bound in `normalizeRecipe()`, guards community model-matching regexes against ReDoS (`checkedRegex` in `matcher.mjs`: max length `120`, no backreferences, no lookarounds, bounded quantifiers and branching), sanitizes image URLs (`sanitizeImageUrl`), and confines `loadCharacterPack()` relative asset paths via `realpathSync`. | [`src/core/recipe.mjs`](src/core/recipe.mjs), [`src/modules/mascot/matcher.mjs`](src/modules/mascot/matcher.mjs), [`src/personas/assets.mjs`](src/personas/assets.mjs), [`src/personas/index.mjs`](src/personas/index.mjs) |

### Key Operational Safety Notes

- **Temporary Desktop Injection (`inject` / `clean-inject`)**: Injects styles and runtime in memory over loopback CDP only. Quitting the desktop host or running `clean-inject` restores the original UI with zero files left on disk.
- **Persistent Host Install (`install-codex-theme`)**: Edits only `custom.css`, `custom.js`, and `agent-bubbles.recipe.json` inside the user's configuration directory (`~/.gemini/antigravity/codex-theme/user/` by default) using explicit `>>> agent-bubbles:start >>>` / `<<< agent-bubbles:end <<<` markers, atomic writes, and rollback on error.
- **Untrusted Recipes**: Always inspect third-party recipes before importing them locally. In the browser extension, remote image URLs and inline SVGs are rejected automatically (`extension/recipe-import.mjs`). When sharing recipes publicly (issues, PRs, or `#r=v1.` links), keep private model names, personal file paths, custom avatars, wallpapers, and real chat transcripts out of submissions.

---

## Reporting a Vulnerability

**Please do not report security vulnerabilities through public GitHub issues, pull requests, or discussions.**

Instead, report them privately using GitHub's built-in advisory flow:

- **Primary channel**: [GitHub Private Vulnerability Reporting](https://github.com/Fly-Pluche/agent-bubbles/security/advisories/new)

To help us triage and resolve the issue quickly, please include:

1. **Affected area & file(s)** (e.g., `bin/preview.mjs`, `src/adapters/cdp.mjs`, `src/adapters/backup.mjs`, `extension/recipe-import.mjs`, `src/core/share.mjs`).
2. **Step-by-step reproduction** or minimal proof-of-concept (including sample recipe JSON or HTTP/CDP payload where relevant).
3. **Security boundary crossed** (e.g., XSS/CSP bypass, path traversal, symlink escape, CSRF on Local Studio, ReDoS, privilege/origin bypass).
4. **Environment details** (OS, Node.js version, browser or desktop host version).
5. **Suggested fix** (optional, always welcome).

### Disclosure & Response Timeline

- **Acknowledgement**: Within **72 hours** of submission.
- **Initial triage & severity assessment**: Within **7 days**.
- **Remediation & coordinated disclosure**: We will work with you on a fix, regression test, and release timeline before publishing an advisory. Reporters who wish to be credited will be acknowledged in the advisory and `CHANGELOG.md`.

### Out of Scope

- Security issues in third-party host applications (Antigravity, Codex Desktop, DSH Harness, Chromium, or web chat providers) outside Agent Bubbles' code.
- Attacks that already require arbitrary local code execution as the current OS user (for example, modifying the user's own local files or launching arbitrary commands locally).
- Missing HTTP security headers on third-party static hosts outside what `bin/studio-pages.mjs` or `bin/preview.mjs` controls.

---

## 中文安全说明

Agent Bubbles 是一个**纯本地、零运行时依赖**的 AI 对话主题引擎，坚持最小权限与可逆操作原则：

- **零外部依赖与零遥测**：`package.json` 不含任何运行时或开发依赖，不收集、不上传聊天内容，也不发起外部统计或字体请求。
- **桌面端仅限本机回环调试（不修改应用本体）**：桌面端临时注入仅通过本机回环地址（`127.0.0.1` / `localhost` / `[::1]`）的 CDP 端口通信，会对目标 URL 与页面 DOM 做双重校验，并通过 `assertOutsideAppBundle()` 明确拒绝向 `.app` 应用包内写入任何文件。
- **备份校验与原子回滚**：`src/adapters/backup.mjs` 为每个常规文件记录 SHA-256 校验和与字节长度，恢复前全量校验并拒绝符号链接与路径穿越（`..`），通过锁目录与原子写入保证失败时自动回滚。
- **浏览器扩展最小权限策略**：Chrome / Edge MV3 扩展仅声明 `activeTab`、`scripting`、`storage` 三项权限，不申请 `host_permissions` 或全站权限，无后台常驻脚本，仅在用户主动点击后向受支持精确 HTTPS 源的顶层 `ISOLATED` 世界注入；本地导入 `recipe.json` 限制 512 KiB 并拒绝任何远程图片链接与 SVG 数据链接。
- **本地 Studio 与在线 Studio 隔离**：在线版仅静态部署于 GitHub Pages，无法访问本地文件或桌面端；本地版（`npm run preview`）仅监听 `127.0.0.1`，所有写接口均校验精确 `Host`、`Origin`、会话随机令牌 `X-AB-Studio-Token` 及 `application/json`。

### 漏洞上报方式

如发现安全漏洞，请**切勿公开提交 Issue 或 PR**，请通过 [GitHub 私有漏洞报告（Private Vulnerability Reporting）](https://github.com/Fly-Pluche/agent-bubbles/security/advisories/new) 联系维护者。我们通常会在 **72 小时内**确认收到，并在 **7 天内**完成初步评估与修复排期。
