# Cross-Platform Packaging Guide

**Agent Bubbles** ships with **zero runtime dependencies** and runs directly on **Node.js >= 22.13.0**. Because there is no native compilation or third-party `node_modules` tree to fetch, it packages cleanly across npm/npx and Nix Flakes, with maintainer templates prepared for Homebrew and Windows Scoop.

| Channel | Status | Notes |
| --- | --- | --- |
| **npx / npm** (`agent-bubbles`) | Primary distribution | Slim `< 1 MB` tarball (MIT code + credited default chibi pack; `--mascot builtin-svg --lean` for 0-WebP) |
| **Nix Flake** ([`flake.nix`](../flake.nix)) | Available from GitHub | Pure offline `nodejs_22` derivation |
| **Homebrew Tap** ([`packaging/homebrew/agent-bubbles.rb`](./homebrew/agent-bubbles.rb)) | **Unreleased template (not yet published)** | Template only — no public `Fly-Pluche/homebrew-tap` repo exists yet |
| **Windows Scoop Bucket** ([`packaging/scoop/agent-bubbles.json`](./scoop/agent-bubbles.json)) | **Unreleased template (not yet published)** | Template only — no public `Fly-Pluche/scoop-bucket` repo exists yet |

> **Tarball hygiene:** [`flake.nix`](../flake.nix) and everything inside `packaging/` live at repository level and are intentionally excluded from `package.json#files` so the published npm tarball stays compact (`< 1 MB` compressed).

---

## 1. npx / npm (All Platforms)

Run any command immediately with zero installation:

```bash
npx agent-bubbles preview
npx agent-bubbles apply night-sakura-velvet --dry-run
npx agent-bubbles themes
npx agent-bubbles info --json
# Bonus: preview optional zero-injection editor/terminal color sync
npx agent-bubbles sync catppuccin-mocha
```

Or install globally:

```bash
npm install -g agent-bubbles
agent-bubbles --version
```

---

## 2. Nix Flake (NixOS, nix-darwin, Linux, macOS)

[`flake.nix`](../flake.nix) supports `x86_64-linux`, `aarch64-linux`, `x86_64-darwin`, and `aarch64-darwin` with a pure offline derivation using `nodejs_22` (no npm network fetches).

### Run directly without installing

```bash
nix run github:Fly-Pluche/agent-bubbles -- preview
nix run github:Fly-Pluche/agent-bubbles -- apply night-sakura-velvet --dry-run
nix run github:Fly-Pluche/agent-bubbles -- themes
nix run github:Fly-Pluche/agent-bubbles -- info --json
```

### Install into your Nix profile

```bash
nix profile install github:Fly-Pluche/agent-bubbles
agent-bubbles info
```

### Enter the local development shell

```bash
nix develop
npm run check
npm run validate:recipes
npm test
```

### Add to a NixOS / Home Manager / nix-darwin flake

```nix
{
  inputs = {
    nixpkgs.url = "github:NixOS/nixpkgs/nixos-unstable";
    agent-bubbles.url = "github:Fly-Pluche/agent-bubbles";
  };

  outputs = { nixpkgs, agent-bubbles, ... }: {
    # Reference agent-bubbles.packages.${system}.default in environment.systemPackages
    # or home.packages.
  };
}
```

---

## 3. Homebrew Formula — Unreleased Template (Not Yet Published)

> **Not yet published:** There is currently **no** public Homebrew tap (`Fly-Pluche/homebrew-tap`). Do not run `brew tap Fly-Pluche/tap` yet — use `npx agent-bubbles` / `npm install -g agent-bubbles` instead.

[`packaging/homebrew/agent-bubbles.rb`](./homebrew/agent-bubbles.rb) is a maintainer template that wraps `bin/cli.mjs` against Homebrew's keg-only `node@22` runtime (`Formula["node@22"].opt_bin/"node"`).

### Test locally from a git checkout

```bash
# Test HEAD directly from a local clone of this repository
brew install --HEAD ./packaging/homebrew/agent-bubbles.rb

# Verify the installed binary
agent-bubbles info --json
brew test agent-bubbles
```

### Maintainer checklist for publishing a future Homebrew Tap

1. Create a tap repository (e.g., `Fly-Pluche/homebrew-tap`) and copy [`packaging/homebrew/agent-bubbles.rb`](./homebrew/agent-bubbles.rb) into `Formula/agent-bubbles.rb`.
2. Compute and uncomment the release tarball `sha256` after tagging `v0.2.0`:
   ```bash
   curl -sL https://github.com/Fly-Pluche/agent-bubbles/archive/refs/tags/v0.2.0.tar.gz | shasum -a 256
   ```
3. Validate syntax and style before announcing:
   ```bash
   ruby -c Formula/agent-bubbles.rb
   brew audit --strict Formula/agent-bubbles.rb
   ```

---

## 4. Windows Scoop Manifest — Unreleased Template (Not Yet Published)

> **Not yet published:** There is currently **no** public Scoop bucket (`Fly-Pluche/scoop-bucket`). Do not run `scoop bucket add fly-pluche ...` yet — use `npx agent-bubbles` / `npm install -g agent-bubbles` instead.

[`packaging/scoop/agent-bubbles.json`](./scoop/agent-bubbles.json) is a maintainer template that depends on `nodejs-lts`, creates an `agent-bubbles.cmd` shim pointing to `bin\cli.mjs`, and includes `checkver` + `autoupdate` metadata for GitHub Releases.

### Test locally from a git checkout

```powershell
# Test directly from a local clone (requires a published v0.2.0 GitHub tag archive):
scoop install .\packaging\scoop\agent-bubbles.json

# Verify on Windows PowerShell / CMD
agent-bubbles info --json
agent-bubbles apply night-sakura-velvet --dry-run
```

### Maintainer checklist for publishing a future Scoop bucket

1. Create a Scoop bucket repository (e.g., `Fly-Pluche/scoop-bucket`) and copy [`packaging/scoop/agent-bubbles.json`](./scoop/agent-bubbles.json) into `bucket/agent-bubbles.json`.
2. Run Scoop's built-in updater (`bin\checkver.ps1 -dir bucket -u`) after cutting a GitHub release to automatically sync `version`, `url`, `extract_dir`, and SHA-256 `hash`.

---

## Further Reading

- [Main Documentation](../README.md)
- [Official Examples & Ecosystem Starters](../examples/README.md)
- [Nix Flake Definition](../flake.nix)
