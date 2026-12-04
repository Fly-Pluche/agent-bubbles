# Changelog

## 0.1.0 · ThemeRecipe v2

- Compose surfaces, backdrop particles, typing effects, ornaments, model mascots and host policies independently. Seven built-in presets and four importable examples share the same recipe format.
- Customize the composer corner radius, minimum height and focus glow in Studio, JSON or CLI. Resetting an override restores its fallback. Studio copies commands for the current mix and uses a recipe file for settings that need one.
- Studio serves a local preview without host setup. Persistent Apply and Restore require the Studio origin, a per-launch token and a JSON request. Apply validates installation before saving the matching recipe and reports host availability.
- Keep typing state in sync after edits, including capture-phase input in the Antigravity composer. Split-screen mode suppresses the body backdrop over the browser pane.
- Limit imported model-matching rules and report standalone injection and cleanup outcomes for individual Antigravity windows.
- Keep the legacy skin entry points, effect exports and CLI aliases. Built bundles include a license banner. The default `builtin-chibi` pack has a separate [artwork credit](assets/chibi/ATTRIBUTION.md).
