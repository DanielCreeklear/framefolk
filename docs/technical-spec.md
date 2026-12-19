# Technical specification v1

**Status:** implementation direction selected for the MVP. Numeric limits are initial guardrails; change them only after measuring a working slice and recording the reason in `decisions.md`.

This document turns the product boundary in [MVP definition](mvp.md) into an implementation contract. It favors a small local application, editable files, deterministic pixel operations, and adapters that do not depend on a particular AI host.

## MVP contract

Framefolk v1 is a local-first TypeScript application for:

- Editing individual pixel-art assets and short sprite animations.
- Composing short videos from editable stills, animations, simple scene layers, title-card artwork, and one optional soundtrack.
- Exporting PNG assets and frame sequences, plus a browser-supported playable video when the current browser can encode one.
- Letting an AI host propose bounded changes through MCP, with a CLI for hosts that can only run commands.

The application does not generate flattened images or videos through a bundled model. The selected agent may help draw through pixel operations; Framefolk owns the document, validation, rendering, review, and export.

## Selected technical decisions

| Area | MVP decision |
| --- | --- |
| Runtime and language | TypeScript on Node.js 22.12 or newer; target Windows, macOS, and Linux. |
| UI | Local browser studio, React, Vite, and Canvas 2D. Use ordinary DOM controls for forms and timeline controls. |
| Rendering | CPU-based pure TypeScript core. No GPU, WebGL, native image library, or model runtime required. |
| Project storage | A folder with a readable JSON manifest and separate PNG/audio/reference files. No database or custom binary project container. |
| AI integration | MCP as the primary adapter; CLI as fallback. The host supplies the model and provider. |
| Video frames | Core renderer produces exact RGBA frames; PNG frame-sequence export is the deterministic reference output. |
| Video file | Use the browser's `MediaRecorder` when a supported container/codec is available. Detect support at runtime and report the actual output type. |
| Video fallback | If video encoding is unavailable or fails, keep the project intact and offer PNG sequence export with a clear explanation. |
| Future export path | Consider WebCodecs plus a muxing library only after the MVP shows a real need for tighter per-frame encoding control. Do not bundle FFmpeg or ffmpeg.wasm in v1. |

React/Vite are implementation choices for the studio, not dependencies of the domain core. Core types and operations must run in Node without a browser.

## Application shape

```mermaid
flowchart LR
    Host[Codex, Claude Code, OpenCode, or another MCP host] --> MCP[MCP stdio adapter]
    CLI[Framefolk CLI] --> Core[TypeScript core]
    MCP --> Local[Local project service]
    Studio[Browser studio] <--> Local
    Local --> Core
    Core --> Store[(Project folder)]
    Core --> Render[Deterministic frame renderer]
    Render --> Frames[PNG sequence]
    Render --> Recorder[Browser video encoder adapter]
    Recorder --> Video[WebM or another detected supported format]
```

Keep one application with clear module boundaries; do not create a multi-package workspace for the first implementation.

- `core`: schema types, validation, pixel operations, timeline evaluation, composition, and undoable transactions.
- `storage`: safe project loading, asset reads, atomic writes, import, and export file handling.
- `studio`: canvas editor, animation controls, timeline preview, and manual pixel editing.
- `local-service`: loopback-only API used by the studio and MCP adapter; owns project mutations while running.
- `mcp`: small protocol adapter that validates requests and calls the local service/core.
- `cli`: open/inspect/export and agent fallback commands; it uses the same core rules.
- `video-export`: browser capability detection, canvas capture, optional audio stream, and download handling.

UI and adapters must not implement their own pixel, palette, timing, or scene rules. They call the core.

## Project format

An opened project is a directory. The manifest is the source of truth for document structure; asset files remain ordinary files that users can inspect, copy, and back up.

```text
example.framefolk/
  framefolk.json
  assets/
    sprites/<asset-id>/<frame-id>.png
    references/<reference-id>.png
    audio/<audio-id>.<original-extension>
  exports/                  # generated output; not required in source control
```

The v1 manifest contains:

- `format: "framefolk"` and an integer `schemaVersion`.
- Project ID/name, logical canvas width/height, background color, and optional palette.
- A list of assets with stable IDs, names, type, dimensions, and project-relative file paths.
- Sprite animations as ordered PNG frames, each with an integer `durationTicks`, optional key-pose marker, playback mode, and named frame-range tags.
- Optional drawing layers with one PNG cel per frame. The frame PNG remains a flattened compatibility preview; adding layers to an older asset copies its current frame into the initial layer.
- Optional ordered palette cycles with an explicit tick interval and direction. Cycled colors must be distinct across cycles on one asset.
- An optional video timeline containing ordered scenes, scene duration, layer references, integer positions/scales, transition settings, and an optional soundtrack reference.
- Reference images with a small role label such as `character`, `style`, `palette`, or `pose`.

Rules:

- Framefolk copies imported source assets into the project; it never edits the user's original file in place.
- Paths in the manifest must be relative, normalized, and remain inside the project directory. Reject path traversal and missing references during validation.
- Asset IDs remain stable when a file is renamed. User-facing names may change.
- PNG files are the editable raster source. Each frame and cel matches its asset's dimensions; cels stay independent, and the frame PNG provides a flattened compatibility preview for older project consumers.
- Keep schema migrations explicit. Unknown newer schema versions are opened read-only with an actionable error; never silently rewrite them.
- Save the manifest and changed asset files through temporary files and atomic rename where supported. A failed write leaves the previous revision intact.

Canonical v1 manifest shape:

```json
{
  "format": "framefolk",
  "schemaVersion": 1,
  "id": "project-id",
  "name": "Untitled",
  "revision": 0,
  "canvas": { "width": 320, "height": 180, "background": "#18202b" },
  "palette": { "mode": "free", "colors": [] },
  "timebase": 120,
  "assets": [
    {
      "id": "hero-walk",
      "kind": "animation",
      "name": "Hero walk",
      "width": 32,
      "height": 32,
      "frames": [
        { "file": "assets/sprites/hero-walk/000.png", "durationTicks": 10 },
        { "file": "assets/sprites/hero-walk/001.png", "durationTicks": 10 }
      ]
    }
  ],
  "timeline": {
    "fps": 24,
    "outputScale": 4,
    "scenes": [
      {
        "id": "scene-1",
        "durationTicks": 240,
        "layers": [
          { "assetId": "hero-walk", "x": 120, "y": 80, "scale": 1, "playback": "loop" }
        ],
        "transitionOut": { "kind": "cut", "durationTicks": 0 }
      }
    ],
    "soundtrack": null
  }
}
```

This is the canonical v1 shape: the top-level keys shown above are required except `palette`, which defaults to free-color mode, and `timeline`, which may be absent. Assets are a tagged union: `sprite` and `animation` assets have one or more `frames`; `reference` assets have a `role`; `audio` assets have one `file` and original MIME metadata. `timeline.soundtrack` references an audio asset plus trim and gain values.

The timebase is **120 ticks per second**. Scene lengths, frame lengths, and transition lengths are positive integers. Supported video frame rates are 12, 15, 24, and 30 fps, all exact divisors of the timebase. Scene and transition durations must be multiples of the selected output frame duration (`120 / fps` ticks). Animation frame durations may be any positive integer. This avoids floating-point time drift in the document model.

## Pixel and animation model

- A pixel asset has integer width/height and RGBA 8-bit color. Transparency is allowed.
- Canvas coordinates start at `(0, 0)` in the top-left. A pixel occupies one whole logical canvas unit.
- A project's palette is optional. When palette enforcement is enabled, non-transparent pixels written by an agent operation must use a listed color; invalid colors reject the entire batch.
- Imported PNGs preserve source pixels. Import does not silently quantize or resize an image. The user can explicitly request a conversion as a separate edit.
- Animation frames share a width and height. Playback advances by integer `durationTicks`; supported modes are loop, once, ping-pong, and reverse ping-pong. Scene layers also support hold-last.
- Onion-skin and playback are previews only. They do not alter source frames. Key-pose markers and tags are metadata over frame ranges.
- Palette cycles remap exact RGB colors during preview and video rendering; they do not rewrite source cels or flattened frame files.
- Composition uses nearest-neighbor sampling and integer scale. No smoothing, fractional coordinates, or GPU-only filters are allowed in v1.
- For edits, the manifest `revision` is a non-negative integer incremented exactly once per accepted transaction, including undo. It never decreases or resets when an older document state is restored.

## Timeline and composition

The video timeline is a simple ordered scene list, not a multitrack editor.

- A scene has a duration in ticks and references zero or more project assets as ordered layers.
- A layer references a still or animation and has integer `x`/`y`, integer scale from 1 to 8, and explicit playback behavior.
- A scene may use a cut or a short fade to the next scene. No arbitrary keyframe curves, nested timelines, or effects graph.
- A title card is artwork on the same pixel canvas. Users may import it or draw/edit it with the same tools; vector typography is not part of v1.
- The optional soundtrack is one imported audio asset with trim-in, trim-out, and volume. No multitrack mixing, waveform editing, effects, or generated music.
- Output dimensions are the logical project dimensions multiplied by a user-selected integer scale from 1 to 4, capped at 1280 pixels on the longest side. Disable scale choices that exceed the cap; do not silently resize by a fractional factor. The output aspect ratio follows the logical canvas; letterboxing is explicit rather than automatic.
- Output frame rate is 12, 15, 24, or 30 fps. Total video duration is capped at 30 seconds and 20 scenes. The UI displays estimated frame count and output dimensions before export.

The renderer maps each output frame index to the corresponding project tick and composes all active scene layers in order. That function is pure: same manifest, assets, and frame index produce the same RGBA bytes.

## Video export decision

The renderer is independent of the encoder. This is important because browser encoders are not identical and the pixel sequence is the durable source of truth.

1. Render each target frame through the pure core compositor.
2. Keep PNG sequence export as the deterministic baseline and recovery path.
3. For a video file, draw rendered frames to an offscreen/export canvas at the exact selected pixel dimensions, with smoothing disabled.
4. Capture the canvas and optional Web Audio soundtrack into one `MediaStream`; record it with `MediaRecorder`.
5. Probe MIME candidates with `MediaRecorder.isTypeSupported()`, preferring `video/webm;codecs=vp8,opus`, then another explicitly supported WebM or MP4 candidate. Derive the filename extension from the actual recorder output; do not label a WebM file as MP4.
6. Surface runtime errors and allow PNG sequence export if the browser reports support but fails during recording.

The first implementation should target WebM with VP8 and Opus, then choose another supported configuration only if the browser exposes it. `isTypeSupported()` is a preflight hint, not a guarantee that recording will succeed. The app must not promise bit-identical compressed videos across browser, OS, or codec versions. It promises deterministic composed frames; encoder output may vary or be lossy.

Use `captureStream(fps)` for the initial baseline. `captureStream(0)` plus `requestFrame()` may provide more explicit capture timing, but `requestFrame()` is not available in all major browsers and cannot be required for v1. If the recording path drops frames on the reference hardware, lower the documented duration/resolution ceiling or add a measured follow-up spike before adopting WebCodecs.

WebCodecs is not the default v1 path: it provides lower-level frame encoding, but does not mux encoded chunks into a playable container by itself; it would add a muxing dependency and still requires runtime codec checks. FFmpeg is deferred because a bundled native build adds platform packaging and license-compliance work, while ffmpeg.wasm is slower than native FFmpeg and adds a comparatively heavy browser runtime.

## Agent-facing contract

Keep the MCP surface small and batched. Every mutation includes a `projectId` and `baseRevision`. The service returns a short summary by default; it does not send full RGBA buffers unless the caller asks for a small region.

| Tool | Purpose | Default response |
| --- | --- | --- |
| `project.inspect` | Read project dimensions, palette mode, asset names, animation/timeline summaries, warnings, and current revision. | Compact metadata only. |
| `asset.create` | Add a blank still or animation asset for the current project's needs. | Asset/frame IDs, dimensions, and new revision. |
| `asset.preview` | Get a thumbnail or a specific bounded region/frame for visual review. | One preview plus dimensions; no full pixel dump. |
| `animation.preview` | Get a compact contact sheet of consecutive frames to inspect motion. | One bounded contact sheet plus frame range. |
| `animation_plan` | Return ordered poses, action beats, drawing notes, and review checks for a selected movement. | A compact deterministic plan; it does not draw frames. |
| `animation_review` | Compare visible frame pixels for duplicate poses, low change, abrupt changes over 25%, and loop seams. | Counts, affected frame pairs, and warnings; no subjective quality score. |
| `asset_reference_edit` | Mark an imported image as a character, background, style, pose, or prop reference, or return it to artwork. | Updated role and project revision. |
| `asset.draw` | Apply a batch of pixel operations to one frame/asset. | New revision, changed bounds, operation and pixel counts. |
| `animation.edit` | Insert, duplicate, delete, reorder, or retime frames; mark key poses or set playback mode. | New revision and concise frame summary. |
| `animation.tag.edit` | Add or remove a named frame range with playback behavior. | Tag ID and updated revision. |
| `layer.edit` | Add, remove, reorder, hide, rename, or change opacity of cels. | Layer ID, selected layer, and updated revision. |
| `palette.cycle.edit` | Add or remove an ordered color cycle with a tick interval. | Cycle ID and updated revision. |
| `timeline.edit` | Add/reorder/remove scenes, change duration/transitions, or place/remove layers. | New revision and changed scene IDs. |
| `project.undo` | Revert the last accepted transaction. | New revision, restored prior state, and affected assets. |
| `project.export` | Export a sprite sheet, frame sequence, or video using bounded options. | Output paths, format, frame count, and warnings. |

Pixel operations in `asset.draw` are limited to `setPixelRun`, `fillRect`, `ellipse`, `line`, `mirrorX`, and `replaceColor`. An optional `layerId` selects an editable cel; omission uses the base layer or flattened source. `mirrorX` mirrors the edits already made in the current batch across the canvas's vertical centerline. Flood fill, free-form scripting, arbitrary file writes, and model-generated binary blobs are out of scope. A batch is capped at 256 operations and 65,536 changed pixels. Validate operation bounds, palette rules, asset dimensions, and revision before writing anything.

Transaction semantics:

- A batch is all-or-nothing and creates one undo step. Persist changed assets and the new manifest through a small rollback journal; publish the incremented manifest revision last, after all staged files are ready.
- Keep the last 50 accepted transactions for the active project session. Undo is explicit and may only revert the latest transaction; redo is out of scope for v1.
- If `baseRevision` is stale, make no changes and return `REVISION_CONFLICT` with the current revision. Never use last-write-wins.
- The local project service serializes writes. The MCP adapter and studio call that service; the CLI uses the same transaction code and reports a conflict if another writer owns the project.
- Responses contain changed bounds and concise warnings. Previews or exact pixel values are returned only on explicit request.

These defaults reduce token and image-context use: agents inspect once, request a localized preview when needed, submit one bounded batch, and receive a small change summary.

## Local API and safety boundaries

- Bind the studio/service to loopback only. Do not expose a network listener or cloud account in v1.
- The MCP process communicates through stdio. Protocol output must not contain logs or progress text.
- File access is restricted to the selected project directory and explicit import/export paths. Reject traversal, symlink escapes, unsupported formats, and writes outside those paths.
- Import operations copy files into project storage; exports write to the user-selected destination.
- Do not execute project contents, scripts, or agent-provided commands.
- The service reports a clear error when no project is open, when a write conflicts, or when a browser codec is unavailable.

## Initial resource limits

These are MVP guardrails for ordinary CPU-only computers, not claims that larger projects are impossible.

| Resource | Initial limit |
| --- | ---: |
| Logical canvas edge | 512 × 512 pixels |
| Animation frames | 120 per animation |
| Agent operations | 256 operations and 65,536 changed pixels per transaction |
| Video output longest edge | 1280 pixels |
| Video frame rate | 12, 15, 24, or 30 fps |
| Video duration | 30 seconds |
| Video scenes | 20 |
| Video layers per scene | 8 |
| Timeline timebase | 120 ticks per second |
| Undo history | 50 accepted transactions per active project session |

Show validation errors before applying or exporting. Limits should be configurable only after profiling demonstrates a user need; do not expose speculative engine settings in v1.

## Verification requirements for implementation

These are acceptance requirements for future code work, not a claim that the application already exists:

- Open, save, close, and reopen a project without changing asset pixels, palette, frame order, durations, or scene references.
- Reject invalid dimensions, broken relative paths, out-of-bounds drawing operations, forbidden palette colors, and stale revisions without partial writes.
- Verify exact renderer RGBA output for nearest-neighbor scaling, alpha compositing, scene boundaries, and cuts/fades.
- Verify that one accepted edit produces one undo step, and that failed batches produce none.
- Verify frame count and timestamps for each supported output FPS and integer tick duration.
- Verify export capability detection, actual MIME-derived file extension, audio trim/volume behavior, and PNG-sequence fallback when MediaRecorder is unavailable or errors.
- Smoke-test the studio and MCP path on Windows, macOS, and Linux, with no GPU dependency.

Do not add performance frameworks or end-to-end infrastructure before the core import/edit/export slice exists. Add focused tests alongside implementation at the core and file-format boundaries.

## Explicitly out of scope for v1

- Bundled AI models, provider APIs, image/video generation, or cloud project storage.
- General-purpose video editing, multiple audio tracks, detailed sound editing, vector text, visual effects, or arbitrary keyframe curves.
- WebCodecs-based encoding, FFmpeg, or ffmpeg.wasm as required dependencies.
- Layers within an individual sprite frame, skeletal animation, tile maps, 3D, or game-engine integration.
- Native Aseprite compatibility and destructive modification of imported files.

## Research references

- [MDN: MediaRecorder and media stream recording](https://developer.mozilla.org/en-US/docs/Web/API/MediaStream_Recording_API/Using_the_MediaStream_Recording_API) — records audio and video streams.
- [MDN: MediaRecorder constructor](https://developer.mozilla.org/en-US/docs/Web/API/MediaRecorder/MediaRecorder) and [MIME capability check](https://developer.mozilla.org/en-US/docs/Web/API/MediaRecorder/isTypeSupported_static) — explicit MIME selection and runtime capability checks; a positive check is not a resource guarantee.
- [MDN: Canvas captureStream](https://developer.mozilla.org/en-US/docs/Web/API/HTMLCanvasElement/captureStream) and [requestFrame support](https://developer.mozilla.org/en-US/docs/Web/API/CanvasCaptureMediaStreamTrack/requestFrame) — canvas capture is real-time; manual frame requests are not broadly available.
- [MDN: WebCodecs](https://developer.mozilla.org/en-US/docs/Web/API/WebCodecs_API) and [codec selection](https://developer.mozilla.org/en-US/docs/Web/API/WebCodecs_API/Codec_selection) — low-level encoding control, runtime codec variation, and need for a muxer to create a playable file.
- [ffmpeg.wasm performance notes](https://ffmpegwasm.netlify.app/docs/performance/) — its maintainers document lower performance than native FFmpeg.
- [FFmpeg license information](https://www.ffmpeg.org/legal.html) — FFmpeg builds can include LGPL and optional GPL components; packaging requires deliberate license review.
