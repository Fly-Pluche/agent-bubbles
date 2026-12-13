# Cross-Platform Packaging Guide

**Agent Bubbles** ships with **zero runtime dependencies** and runs directly on **Node.js >= 22.13.0**. Because there is no native compilation or third-party `node_modules` tree to fetch, it packages cleanly across npm/npx, Nix Flakes, Homebrew, and Windows Scoop.

> **Tarball hygiene:** [`flake.nix`](../flake.nix) and everything inside `packaging/` live at repository level and are intentionally excluded from `package.json#files` so the published npm tarball stays compact.

---

## 1. npx / npm (All Platforms)

Run any command immediately with zero installation:

```bash
npx agent-bubbles doctor
npx agent-bubbles info --json
npx agent-bubbles themes
```

Or install globally:

```bash
npm install -g agent-bubbles
agent-bubbles doctor
```

---

## 2. Nix Flake (NixOS, nix-darwin, Linux, macOS)

[`flake.nix`](../flake.nix) supports `x86_64-linux`, `aarch64-linux`, `x86_64-darwin`, and `aarch64-darwin` with a pure offline derivation using `nodejs_22` (no npm network fetches).

### Run directly without installing

```bash
nix run github:Fly-Pluche/agent-bubbles -- doctor
nix run github:Fly-Pluche/agent-bubbles -- info --json
nix run github:Fly-Pluche/agent-bubbles -- themes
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

## 3. Homebrew Formula (macOS & Linuxbrew)

[`packaging/homebrew/agent-bubbles.rb`](./homebrew/agent-bubbles.rb) wraps `bin/cli.mjs` against Homebrew's keg-only `node@22` runtime (`Formula["node@22"].opt_bin/"node"`).

### Install from a tap or local checkout

```bash
# Install HEAD directly from this repository's formula
brew install --HEAD ./packaging/homebrew/agent-bubbles.rb

# Verify the installed binary
agent-bubbles info --json
brew test agent-bubbles
```

### Publishing to a Homebrew Tap

1. Copy [`packaging/homebrew/agent-bubbles.rb`](./homebrew/agent-bubbles.rb) into `Formula/agent-bubbles.rb` in your tap repository (e.g., `Fly-Pluche/homebrew-tap`).
2. Compute and uncomment the release tarball `sha256` after tagging a release:
   ```bash
   curl -sL https://github.com/Fly-Pluche/agent-bubbles/archive/refs/tags/v0.1.0.tar.gz | shasum -a 256
   ```
3. Validate syntax and style:
   ```bash
   ruby -c Formula/agent-bubbles.rb
   brew audit --strict Formula/agent-bubbles.rb
   ```

Users can then install with:

```bash
brew tap Fly-Pluche/tap
brew install agent-bubbles
```

---

## 4. Windows Scoop Manifest

[`packaging/scoop/agent-bubbles.json`](./scoop/agent-bubbles.json) depends on `nodejs-lts`, creates an `agent-bubbles.cmd` shim pointing to `bin\cli.mjs`, and includes `checkver` + `autoupdate` metadata for GitHub Releases.

### Install from a Scoop bucket or local manifest

```powershell
# Add your bucket (once published) and install:
scoop bucket add fly-pluche https://github.com/Fly-Pluche/scoop-bucket
scoop install fly-pluche/agent-bubbles

# Or test directly from a local checkout:
scoop install .\packaging\scoop\agent-bubbles.json
```

### Verify on Windows PowerShell / CMD

```powershell
agent-bubbles info --json
agent-bubbles doctor
```

### Updating the Scoop manifest on release

1. Copy [`packaging/scoop/agent-bubbles.json`](./scoop/agent-bubbles.json) into `bucket/agent-bubbles.json` in your Scoop bucket repository.
2. Run Scoop's built-in updater (`bin\checkver.ps1 -dir bucket -u`) after cutting a GitHub release to automatically sync `version`, `url`, `extract_dir`, and SHA-256 `hash`.

---

## Further Reading

- [Main Documentation](../README.md)
- [Official Examples & Ecosystem Starters](../examples/README.md)
- [Nix Flake Definition](../flake.nix)
