<div align="center">

<h1>Agent Bubbles</h1>

<p><strong>Zero-dependency visual status layer &amp; zero-injection full-stack color sync for AI harness engineers.</strong><br>
One portable JSON recipe powering editor/terminal color sync, restrained agent status HUD skins, and a 12-site MV3 browser extension.</p>

<p>
  <a href="https://fly-pluche.github.io/agent-bubbles/"><strong>Open Online Studio</strong></a> ·
  <a href="https://fly-pluche.github.io/agent-bubbles/themes/harness-focus/">Try Harness Focus HUD</a> ·
  <a href="https://fly-pluche.github.io/agent-bubbles/market/">Browse 31 themes</a> ·
  <a href="README.md">简体中文</a>
</p>

<p>
  <a href="https://github.com/Fly-Pluche/agent-bubbles/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/Fly-Pluche/agent-bubbles/ci.yml?branch=main&label=CI&labelColor=262937&logo=githubactions&logoColor=white" alt="CI"></a>
  <img src="https://img.shields.io/static/v1?label=deps&message=zero&color=2563EB&labelColor=262937" alt="zero dependencies">
  <img src="https://img.shields.io/static/v1?label=Node.js&message=%3E%3D%2022.13&color=16A34A&labelColor=262937&logo=nodedotjs&logoColor=white" alt="Node.js >= 22.13">
  <img src="https://img.shields.io/static/v1?label=WCAG&message=AA%20%2F%20AAA&color=0D9488&labelColor=262937" alt="WCAG AA / AAA">
  <a href="LICENSE"><img src="https://img.shields.io/static/v1?label=license&message=MIT&color=475569&labelColor=262937" alt="MIT License"></a>
</p>

</div>

<table>
  <tr>
    <td width="64%" align="center" valign="top">
      <a href="https://fly-pluche.github.io/agent-bubbles/"><img src="docs/hero-studio.png" width="560" alt="Agent Bubbles Studio defaulting to Harness Focus HUD with a 5-slot slim toolbar, 2px semantic status rails, and a live WCAG AAA badge"></a><br>
      <sub><strong>Online Studio · Default Harness Focus HUD (WCAG AAA)</strong><br>2px semantic status rails, pure-text <code>Model · Status</code> pills, zero mascots or particles, and one-click 12-format color sync.</sub>
    </td>
    <td width="36%" align="center" valign="top">
      <a href="#browser-extension"><img src="docs/extension-preview.en.png" width="248" alt="Chrome/Edge/Firefox MV3 extension popup with per-site opt-in auto-apply persistence toggle, live WCAG AAA pill, and one-click revoke-all"></a><br>
      <sub><strong>12-Site MV3 Extension (Per-Site Opt-In Persistence)</strong><br>Zero default host permissions; toggle one site at a time to persist across refreshes, or revoke all in one click.</sub>
    </td>
  </tr>
</table>

<a id="quick-start" name="quick-start"></a>

## Three Ways to Use It

Pick the entry point that matches your workflow — each works independently:

---

<a id="sync" name="sync"></a>

### 1. Zero-Injection Full-Stack Color Sync (Start here for 90% of developers)

**No CDP debugging port. No app restart. Never touches VS Code `settings.json`.** Sync any built-in theme, a single OKLCH seed color, or an existing terminal/editor theme across your local tools:

```sh
# 1) Default dry-run preview: auto-detects installed tools with zero disk writes
npx agent-bubbles sync catppuccin-mocha

# 2) Apply atomically with automatic same-directory backups
npx agent-bubbles sync harness-focus --mode both --write

# 3) Synthesize a WCAG AAA dark + light palette from one seed hex and preview
npx agent-bubbles sync --seed "#7c3aed" --harmony triadic --vibe midnight --contrast AAA --dry-run

# 4) Reverse-import an existing Ghostty / Kitty / Alacritty / VS Code / Zed / Base16 theme and sync
npx agent-bubbles sync --from ~/.config/ghostty/themes/my.conf --targets auto --write
```

- **Auto-detected `themes/` directory targets (8)**: OpenCode, Zed, Ghostty, Alacritty, WezTerm, Kitty, Warp, Base16/Tinty (atomic writes with `.bak` backups before overwrite; symlinks, path traversal, and `.app` bundles are refused).
- **Paste / merge-only targets (4)**: Codex Desktop, VS Code / Cursor / Windsurf, Tailwind CSS v4 `@theme`, plain CSS Variables (never auto-edits `settings.json`; pass `--out-dir <dir>` to save standalone snippets).
- Full format matrix and activation steps: [Native Theme & Sync Guide](docs/native-themes.md).

---

<a id="desktop" name="desktop"></a>

### 2. Restrained Harness Status HUD Skins (Antigravity · Codex Desktop · DSH)

The default flagship theme **`harness-focus`** (pure MIT, 0 WebP, WCAG AAA `9.05:1` dark / `13.01:1` light) turns runtime agent awareness into calm, high-signal engineer cues:

- **2px left semantic rail + pure-text HUD pill (`policy.statusSignal: "rail"`)**: distinguishes `thinking`, `approval` (amber focus ring when awaiting confirmation without blocking buttons), `error`, and `done` even with mascots and particles turned off.
- **Honest CDP boundaries**: temporary desktop trials attach strictly over loopback CDP (`127.0.0.1`), never modify `.app` bundles, and cleanly revert with one command.

```sh
git clone https://github.com/Fly-Pluche/agent-bubbles.git
cd agent-bubbles
npm run preview                              # Start local Studio (no npm install)

# Or run CLI diagnostics, temporary apply, and clean restore directly
node bin/cli.mjs doctor --target codex --fix-hint
node bin/cli.mjs apply harness-focus --target codex --dry-run
node bin/cli.mjs clean-inject --target codex
```

Full setup, SHA-256 backup/restore, autostart health checks, and OS matrix: [Desktop & CLI Guide](docs/setup.md) and [Compatibility Matrix](docs/desktop-compatibility.md).

---

<a id="browser-extension" name="browser-extension"></a>

### 3. 12-Site Cross-Browser Extension (Chrome / Edge / Firefox MV3)

Build locally with zero dependencies for ChatGPT, Gemini, and experimental Claude, DeepSeek, Perplexity, Grok, Qwen, Mistral, Poe, Kimi, Copilot, and Meta AI:

```sh
npm run build:extension                      # Chrome / Edge -> dist-extension/
npm run build:extension -- --target firefox  # Firefox 121+  -> dist-extension-firefox/
```

- **Zero default host permissions, zero background service worker, zero network calls**: requires only `activeTab`, `scripting`, and `storage`, with strict `connect-src 'none'` CSP.
- **Per-site opt-in persistence**: toggle **Auto-apply on this site** on any of the 12 supported hosts to grant `optional_host_permissions` for that exact origin only and register a `document_idle` script via `scripting.registerContentScripts`. Revoke any site or all sites in one click from the footer panel.
- Installation, Fine-Tune sliders, and `#r=` link import/copy: [Extension Guide](docs/extension.md).

---

## Web SDK & Framework Starters

Zero-dependency native ESM with complete [TypeScript definitions](types/index.d.ts), [JSON Schema 2020-12](schemas/recipe.schema.json), and an SSR-safe `<agent-bubbles-chat>` Web Component:

```html
<link rel="stylesheet" href="https://unpkg.com/agent-bubbles/src/modules/theme.css">
<script type="module">
  import 'agent-bubbles/web-component';
</script>
<agent-bubbles-chat preset="harness-focus" mode="dark">
  <div data-ab-role="user">Check the failing test cases.</div>
  <article data-ab-role="assistant" data-ab-live-turn="true">Tracing the root cause…</article>
</agent-bubbles-chat>
```

Includes **16 copy-paste starters** for Next.js 15, Vercel AI SDK (`useChat`), React 19, Vue 3, Svelte 5, SolidJS, Astro, Tailwind v4, HTMX, Open WebUI, and dotfiles workflows — see the [Examples Catalog](examples/README.md) and [Web SDK Guide](docs/sdk.md).

---

## Documentation Index

Looking for the full **31-theme catalog** (11 Developer Classics plus optional ambient & companion themes), OKLCH Harmony Lab, Theme Mixer, CVD color-vision simulator, or security/performance benchmarks?

| Topic | Documentation |
| --- | --- |
| **Zero-injection sync, 12-format export & 7-format import** | [docs/native-themes.md](docs/native-themes.md) |
| **31-theme catalog, compare arena & ambient/mascot themes** | [docs/market.md](docs/market.md) · [Online Market](https://fly-pluche.github.io/agent-bubbles/market/) |
| **Desktop clients (Antigravity / Codex / DSH) & full CLI reference** | [docs/setup.md](docs/setup.md) · [docs/desktop-compatibility.md](docs/desktop-compatibility.md) |
| **Cross-browser MV3 extension & per-site persistence privacy** | [docs/extension.md](docs/extension.md) |
| **Web SDK, OKLCH engine & 16 framework starters** | [docs/sdk.md](docs/sdk.md) · [examples/README.md](examples/README.md) |
| **Offline/local AI theme synthesis & PNG share cards** | [docs/ai-themes.md](docs/ai-themes.md) · [docs/share-cards.md](docs/share-cards.md) |
| **Architecture, zero-`innerHTML` security audit & benchmarks** | [docs/architecture.md](docs/architecture.md) · [docs/benchmarks.md](docs/benchmarks.md) |
| **Contributing themes, changelog & security policy** | [CONTRIBUTING.md](CONTRIBUTING.md) · [CHANGELOG.md](CHANGELOG.md) · [SECURITY.md](SECURITY.md) |

## License

Code is released under the [MIT License](LICENSE). The default `harness-focus` theme and `--mascot builtin-svg --lean` builds are pure MIT with zero external assets; optional bundled chibi portraits are documented in [ATTRIBUTION.md](assets/chibi/ATTRIBUTION.md).
