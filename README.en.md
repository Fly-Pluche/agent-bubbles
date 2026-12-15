<div align="center">

<h1>Agent Bubbles</h1>

<p><strong>Give one seed color or preset → WCAG-verified native themes across Zed, Ghostty, OpenCode, Warp, Codex &amp; VS Code.</strong><br>
Zero-dependency OKLCH color harmony &amp; zero-injection theme sync CLI (dry-run by default), plus a calm <strong>Harness Focus HUD</strong> for AI desktop clients.</p>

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

<p>
  <a href="https://fly-pluche.github.io/agent-bubbles/">
    <img src="https://raw.githubusercontent.com/Fly-Pluche/agent-bubbles/main/docs/hero-studio.png" width="760" alt="Agent Bubbles Online Studio defaulting to Harness Focus HUD (WCAG AAA) with 2px semantic status rails, pure-text Model · Status pills, and one-click 12-format native color sync">
  </a><br>
  <sub><strong>Online Studio · Harness Focus HUD (WCAG AAA, pure MIT, 0 WebP)</strong><br>
  OKLCH Seed Harmony Lab, 31 built-in themes, and one-click zero-injection sync commands for 12 editor &amp; terminal formats.</sub>
</p>

</div>

<a id="sync" name="sync"></a>

## 1. Zero-Injection AI Coding Stack Color Sync (`npx agent-bubbles sync`)

**No CDP debugging port. No app restart. Never touches VS Code `settings.json`.** Pass one seed hex color, any of 31 built-in themes, or an existing terminal/editor theme to generate WCAG 2.1 AA/AAA native theme files across your coding tools:

```sh
# 1) Default dry-run preview: auto-detects installed tools with zero disk writes
npx agent-bubbles sync --seed "#7c3aed" --harmony triadic --vibe midnight --contrast AAA

# 2) Review planned paths & contrast, then append --write to apply atomically with backups
npx agent-bubbles sync catppuccin-mocha --write
npx agent-bubbles sync harness-focus --mode both --write

# 3) Reverse-import an existing Ghostty / Kitty / Alacritty / VS Code / Zed / Base16 theme and sync
npx agent-bubbles sync --from ~/.config/ghostty/themes/my.conf --targets auto --write
```

### How `sync` actually works (honest boundaries)

- **Dry-run by default**: omitting `--write` prints detected local targets, planned file paths, WCAG contrast grades, and exact activation steps with zero disk writes. Append `--write` to apply (do not combine `--dry-run` and `--write`).
- **Direct `themes/` directory targets (8 auto-detected)**: `opencode`, `zed`, `ghostty`, `alacritty`, `wezterm`, `kitty`, `warp`, and `base16` (Tinty). `--write` writes standalone theme files atomically into each tool's native `themes/` (or `colors/`) directory, creates a same-directory `.bak` backup before overwriting, rejects symlinks, path traversal, and `.app` bundles, and prints a one-line activation instruction (never edits your main config or force-reloads apps).
- **Paste / merge-only targets (4)**: `codex` (Codex Desktop), `vscode` (VS Code / Cursor / Windsurf), `tailwind` (Tailwind CSS v4 `@theme`), and `css-vars` (plain CSS Variables). **Never auto-mutates VS Code `settings.json`**; pass `--out-dir <dir>` to save standalone snippet files.
- Full 12-format export & 7-format import matrix: [Native Theme & Sync Guide](docs/native-themes.md).

---

<a id="harness-focus" name="harness-focus"></a>

## 2. Harness Focus HUD (Antigravity · Codex Desktop · DSH)

Want calm, glanceable runtime status alongside unified colors when running multiple AI agents? The flagship default theme **`harness-focus`** (pure MIT, 0 WebP, WCAG AAA `9.05:1` dark / `13.01:1` light) turns agent state into high-signal engineer cues:

- **2px left semantic rail + pure-text badge (`policy.statusSignal: "rail"`)**: distinguishes `thinking` (accent rail), `approval` (amber focus ring when awaiting confirmation without covering buttons), `error` (alert red), and `done` (calm green) — zero mascots, zero particles.
- **Honest injection boundary**: temporary desktop trials attach strictly over loopback CDP (`127.0.0.1`) to active windows, **never modify `.app` bundles**, and revert cleanly with one command.

```sh
# Read-only desktop client & CDP diagnostics
npx agent-bubbles doctor --target codex --fix-hint

# Preview desktop config plan (dry-run) or cleanly remove temporary injection
npx agent-bubbles apply harness-focus --target codex --dry-run
npx agent-bubbles clean-inject --target codex
```

Full desktop setup, SHA-256 backup/restore, local Studio (`npm run preview`), and OS matrix: [Desktop & CLI Guide](docs/setup.md) and [Compatibility Matrix](docs/desktop-compatibility.md).

---

<a id="more" name="more"></a>

## Additional Surfaces & Documentation

Beyond the core zero-injection color sync CLI and Harness Focus HUD, the repository includes optional standalone surfaces:

- **12-Site MV3 Browser Extension (build from source)**: Chrome, Edge, and Firefox 121+ via `npm run build:extension` (**not yet listed on browser extension stores**). Only **ChatGPT and Gemini are real-site verified**; the other 10 hosts (Claude, DeepSeek, Perplexity, Grok, Qwen, Mistral, Poe, Kimi, Copilot, Meta AI) are experimental and synthetic-layout verified. Ships with zero default host permissions and optional per-site persistence — see [docs/extension.md](docs/extension.md).
- **Web SDK & 16 Framework Starters**: zero-dependency ESM with [TypeScript definitions](types/index.d.ts), [JSON Schema 2020-12](schemas/recipe.schema.json), and `<agent-bubbles-chat>` Web Component covering Next.js 15, Vercel AI SDK, React 19, Vue 3, Svelte 5, SolidJS, Astro, Tailwind v4, HTMX, Open WebUI, and more — see [docs/sdk.md](docs/sdk.md) and [examples/README.md](https://github.com/Fly-Pluche/agent-bubbles/blob/main/examples/README.md).

| Topic | Documentation & Links |
| --- | --- |
| **Zero-injection sync, 12-format export & 7-format import** | [docs/native-themes.md](docs/native-themes.md) |
| **31-theme catalog, compare arena & Studio tools** | [docs/market.md](docs/market.md) · [Online Market](https://fly-pluche.github.io/agent-bubbles/market/) |
| **Harness Focus HUD desktop setup & full CLI reference** | [docs/setup.md](docs/setup.md) · [docs/desktop-compatibility.md](docs/desktop-compatibility.md) |
| **MV3 browser extension (source build & privacy boundaries)** | [docs/extension.md](docs/extension.md) |
| **Web SDK, OKLCH engine & 16 framework starters** | [docs/sdk.md](docs/sdk.md) · [examples/README.md](https://github.com/Fly-Pluche/agent-bubbles/blob/main/examples/README.md) |
| **Offline AI theme synthesis & PNG share cards** | [docs/ai-themes.md](docs/ai-themes.md) · [docs/share-cards.md](docs/share-cards.md) |
| **Architecture, zero-`innerHTML` gate & benchmarks** | [docs/architecture.md](docs/architecture.md) · [docs/benchmarks.md](docs/benchmarks.md) |
| **Sync feedback, contributing, changelog & security** | [Report sync result](https://github.com/Fly-Pluche/agent-bubbles/issues/new?template=sync-feedback.yml) · [CONTRIBUTING.md](CONTRIBUTING.md) · [CHANGELOG.md](CHANGELOG.md) · [SECURITY.md](SECURITY.md) |

## License

Code is released under the [MIT License](LICENSE). Published npm packages, Online Studio builds, MV3 extension builds, and the default `harness-focus` theme are **pure MIT with 0 bundled WebP assets**; attribution notes for optional source-only assets live in [ATTRIBUTION.md](assets/chibi/ATTRIBUTION.md).
