# Local Video Gen UXP

This is the forward-looking UXP version of Local Video Gen for Premiere Pro 25.6+.

Adobe's current Premiere UXP docs show:

- UXP plugins use `manifestVersion: 5` with `host.app: "premierepro"`.
- Premiere APIs are accessed with `require("premierepro")`.
- File/network access must be declared in `requiredPermissions`.
- Installed plugins appear under `Window > UXP Plugins`.

## Current feature coverage

- AutoZoom applies Motion Scale through the Premiere UXP DOM.
- Workflow modes call the same local/Tailscale backend contract as the CEP panel.
- Workflow modes add timeline review markers when marker APIs are available.
- AutoB-Rolls resolves backend `brolls` / `assets` / `placements`, imports local or downloaded media, and places B-rolls using `SequenceEditor.createOverwriteItemAction()` inside `Project.executeTransaction()`.

## Auto Zoom

The Auto Zoom implementation lives in `auto-zoom.js`.

Important implementation details:

- Converts seconds to ticks with `254016000000` ticks per second.
- Does not search Motion/Scale by localized display names.
- Uses index-based targeting:
  - Motion component index: `1`
  - Scale parameter index: `1`
- Enables keyframing before setting values when the API exposes `setTimeVarying`.
- Attempts Hold interpolation with `constants.InterpolationMode.HOLD` when the API exposes a key interpolation setter.

## Load in Premiere

1. Open UXP Developer Tool.
2. Click **Add Plugin** or **Load Plugin**.
3. Select this folder:

```text
premiere-uxp-local-video-gen
```

4. Open the panel from:

```text
Window > UXP Plugins > Local Video Gen
```

## Preflight and package

Run local validation:

```bash
./scripts/preflight-macos.sh
```

Build a direct-install `.ccx` package:

```bash
./scripts/package-ccx-macos.sh
```

Install via Adobe's Unified Plugin Installer Agent:

```bash
./scripts/install-ccx-macos.sh
```

Adobe's UPIA may reject a hand-built development `.ccx` because production packaging is expected to come from Adobe UXP Developer Tool. When that happens, use UXP Developer Tool to load this folder during development, or package the plugin in UDT and pass the UDT-produced `.ccx` to `install-ccx-macos.sh`.

The CEP panel remains in `premiere-ai-cep-starter` for immediate testing on systems where your current extension path is still CEP-based. The UXP panel is the forward-compatible path for Premiere 25.6+.
