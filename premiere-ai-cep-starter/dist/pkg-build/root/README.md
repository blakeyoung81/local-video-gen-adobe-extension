# Local Video Gen

Local Video Gen is a CEP panel for Adobe Premiere Pro that talks to a local video generation backend, saves the result to disk, imports it into Premiere, and can place it directly at the playhead.

## What it does

- Sends prompt, negative prompt, model, aspect ratio, duration, FPS, seed, and step settings to a local backend.
- Runs real local analysis when `ffmpeg`, `ffprobe`, and Whisper are installed: transcription, SRT sidecars, transcript markers, silence detection, profanity candidates, repeat candidates, viral candidates, chapter markers, podcast pacing markers, and B-roll planning.
- Supports synchronous backends that return raw media bytes.
- Supports JSON responses with a direct media URL or local path.
- Supports async job backends that return a job ID or polling URL.
- Accepts a source clip by drag/drop, local file picker, selected timeline clip, or clip under the Premiere playhead.
- Can upload the source clip as `multipart/form-data` for model runners. Premiere-native workflow tools do not require a runner.
- Applies an Auto Zoom punch-in to the selected timeline clip or the clip under the playhead.
- Applies AutoCut Silences / AutoCut Repeat edit plans to the selected timeline clip by rebuilding kept ranges from the same source media, including matching linked audio when Premiere exposes it.
- Downloads or copies outputs into `~/Movies/LocalVideoGen/`.
- Imports generated or existing media into a `Local Video Gen Imports` bin.
- Inserts or overwrites clips at the playhead on a selected video track.
- Keeps local history for fast re-importing or revealing files in Finder.

## Install for local development on macOS

Fast path:

```bash
cd premiere-ai-cep-starter
./scripts/install-all-macos.sh
```

That installs the CEP panel, enables CEP debug loading for local development, registers the local backend as a user LaunchAgent, and runs install checks.

Panel-only install:

```bash
cd premiere-ai-cep-starter
./scripts/install-dev-macos.sh
```

The installer uses the user CEP extensions folder by default:

```text
~/Library/Application Support/Adobe/CEP/extensions/com.blakeyoung.localvideogen
```

Use `./scripts/install-dev-macos.sh --system` only when you specifically want the system-wide `/Library` install.

Restart Premiere Pro, then open:

```text
Window > Extensions > Local Video Gen
```

If you want the backend to start automatically without the full installer:

```bash
./scripts/install-backend-launchagent-macos.sh
```

Check the install at any time:

```bash
./scripts/check-install-macos.sh
```

Run the full local preflight before opening Premiere:

```bash
./scripts/preflight-macos.sh
```

Preflight syntax-checks the CEP panel, ExtendScript bridge, shell scripts, mock backend, and UXP scaffold, validates manifests when `xmllint` is available, verifies the installed CEP folder matches source, checks the backend health URL, and smoke-tests every workflow mode.

Remove the user-level install:

```bash
./scripts/uninstall-macos.sh
```

## Backend contract

The panel sends:

```http
POST /generate
Content-Type: application/json
```

```json
{
  "prompt": "cinematic close-up of a handmade watch",
  "negative_prompt": "watermark, text, flicker",
  "model": "auto",
  "aspect_ratio": "16:9",
  "duration_seconds": 5,
  "fps": 24,
  "seed": null,
  "steps": 28,
  "output_format": "mp4",
  "source": "premiere-cep"
}
```

When a source clip is attached and **Upload source to model runner** is enabled, the panel sends multipart instead:

```http
POST /generate
Content-Type: multipart/form-data
```

Fields:

```text
payload       JSON string with the same shape shown above
source_media  Uploaded video/image file selected from drag/drop, picker, or Premiere timeline
```

The JSON payload also includes source metadata:

```json
{
  "source_media": {
    "name": "clip.mov",
    "path": "/Users/me/Movies/clip.mov",
    "type": "timeline",
    "origin": "selected timeline clip",
    "track": "V1",
    "start_ticks": "123",
    "end_ticks": "456"
  }
}
```

For a Tailscale runner, use the machine URL directly in the endpoint field, for example:

```text
http://100.x.y.z:8787/generate
```

The backend can respond in any of these shapes:

```json
{"url":"https://localhost-or-storage/result.mp4"}
```

```json
{"path":"/Users/me/Movies/result.mp4"}
```

```json
{"job_id":"abc123","status_url":"http://localhost:8787/jobs/abc123"}
```

or raw media bytes with a media content type such as `video/mp4`.

For async jobs, the status URL should eventually return one of:

```json
{"status":"running","progress":0.42}
```

```json
{"status":"succeeded","url":"http://localhost:8787/files/result.mp4"}
```

```json
{"status":"failed","error":"Out of VRAM"}
```

Workflow jobs can also return timeline edit actions:

```json
{
  "status": "succeeded",
  "markers": [
    {"seconds": 4, "name": "Silence removal candidate", "comment": "Low-energy section"}
  ],
  "actions": [
    {"type": "remove", "start_seconds": 4, "end_seconds": 5.4, "reason": "Dead air"}
  ]
}
```

For `silences` and `repeat`, when **Apply timeline edits** is enabled, the CEP host bridge applies those `remove` ranges to the selected video clip or clip under the playhead. It uses Premiere track item `start`, `end`, `inPoint`, and `outPoint` properties plus `Track.overwriteClip()`/`Track.insertClip()` to rebuild the selected clip from the same source media. It does not call the unsupported QE razor DOM.

## Premiere-native and real analysis workflows

The panel can do useful work without Tailscale or any model runner:

- **AutoZoom** applies Motion scale keyframes directly in Premiere.
- **AutoResize** changes the active sequence settings directly in Premiere.
- **AutoCut Silences** and **AutoCut Repeat** create local review markers and optional conservative cut-plan edits when **Apply timeline edits** is enabled.
- **Podcast**, **B-rolls**, **Viral**, **Profanity**, **Captions**, and **Chapters** create Premiere review/scaffold markers when the backend is unavailable.

The bundled local runner upgrades those marker scaffolds into real local analysis when dependencies are installed:

- `ffmpeg` / `ffprobe` for audio extraction, media duration, and silence detection.
- `whisper.cpp` or OpenAI Whisper CLI for transcription.
- A local B-roll folder at `~/Movies/LocalVideoGen/Broll` for placing real stock/local B-roll assets.

Install the local analysis stack:

```bash
./scripts/install-analysis-deps-macos.sh
./scripts/install-backend-launchagent-macos.sh
```

The first script installs `ffmpeg` and `whisper.cpp` through Homebrew and downloads the default `base.en` Whisper model to:

```text
~/Library/Application Support/LocalVideoGen/models/ggml-base.en.bin
```

After that:

- **AutoCaptions** transcribes the source clip, writes a real `.srt`, imports it into Premiere, and adds timed transcript markers.
- **AutoChapters**, **AutoViral**, **AutoProfanity**, **AutoCut Repeat**, **AutoB-Rolls**, and **AutoCut Podcast** use the transcript segments instead of placeholder timing.
- **AutoCut Silences** uses `ffmpeg` `silencedetect` output for real removable ranges.

The local/Tailscale model runner path is still useful for generated video/image assets and heavier AI models.

To live-test the Premiere-only fallback path, deliberately point workflows at a dead endpoint:

```bash
OFFLINE_WORKFLOWS=1 ./scripts/test-live-cep-panel.js
```

## Test without a generation backend

1. Put an `.mp4`, `.mov`, `.png`, `.jpg`, `.wav`, or `.mp3` path in the media input.
2. Click **Import path**.
3. Once that works, try **Download and import** with an HTTP media URL.
4. Start your local generation backend and use **Generate and import**.

## Run the bundled mock backend

The mock backend does not require dependencies. It creates deterministic PNG placeholders so you can test the whole request, polling, saving, history, and Premiere import flow before wiring in the real model runner.

To run both the browser preview and mock backend:

```bash
cd premiere-ai-cep-starter
./scripts/start-dev.sh
```

Then open:

```text
http://127.0.0.1:4173/index.html
```

To run only the backend:

```bash
cd premiere-ai-cep-starter
node scripts/mock-backend.js
```

Then use this endpoint in the panel:

```text
http://localhost:8787/generate
```

Health check:

```text
http://localhost:8787/health
```

Run a workflow smoke test for every AutoCut-style mode:

```bash
./scripts/smoke-test-workflows.js
```

The smoke test posts `silences`, `captions`, `autozoom`, `repeat`, `profanity`, `chapter`, `brolls`, `resize`, `podcast`, and `viral` jobs, then verifies each one returns timeline marker data.

## Important files

- `CSXS/manifest.xml` tells Adobe this is a CEP panel for Premiere.
- `index.html`, `style.css`, and `js/main.js` implement the panel UI and local download/job logic.
- `jsx/host.jsx` runs inside Premiere and imports, inserts, overwrites, or reveals media.
- `scripts/mock-backend.js` runs a dependency-free local test backend.
- `scripts/start-dev.sh` starts the browser preview and mock backend together.
- `scripts/install-dev-macos.sh` copies the panel to the user CEP extensions folder by default.
- `scripts/install-all-macos.sh` installs the panel, backend LaunchAgent, and runs checks.
- `scripts/check-install-macos.sh` reports install/backend health.
- `scripts/preflight-macos.sh` runs install checks, syntax checks, manifest checks, source/install drift checks, backend health, and workflow smoke tests.
- `scripts/uninstall-macos.sh` removes the user CEP panel and backend LaunchAgent.
- `scripts/smoke-test-workflows.js` validates the backend workflow contract.
- `scripts/build-pkg-macos.sh` builds a basic unsigned macOS `.pkg`.

## Production notes

- A UXP scaffold now lives at `../premiere-uxp-local-video-gen` for the forward-looking Premiere 25.6+ path.
- Replace `lib/CSInterface.js` with Adobe's official `CSInterface.js` from CEP-Resources before shipping broadly.
- Sign/notarize distribution artifacts if sending the extension to other Macs.
- Add authentication if the backend leaves localhost.
- Add backend-specific presets once the exact model runner is fixed.
