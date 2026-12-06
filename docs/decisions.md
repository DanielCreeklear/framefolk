# Decisions and open questions

## Decisions for the initial project definition

- **Project name:** Framefolk.
- **License:** MIT.
- **Primary user:** creator working on any pixel-art project who wants AI assistance and editable results. Game development is an important use case, not the assumed one.
- **Integration direction:** MCP first, CLI fallback, shared local engine and project.
- **AI provider:** supplied by the agent host; no bundled provider in the MVP.
- **Hardware:** no GPU requirement for the editor, pixel engine, or export pipeline.
- **First asset scope:** editable pixel-art assets (including sprites and icons), short asset animations, and short project-specific videos assembled from project assets.
- **Video approach:** render a simple timeline of project-owned stills, title cards, and sprite animations; do not require AI video generation.
- **Video audio:** allow one optional soundtrack with simple trim and volume controls; no multitrack mixing or effects in the MVP.
- **Technical specification:** use a local TypeScript/Node app with a pure CPU renderer, readable folder project, deterministic PNG sequence, and browser-detected `MediaRecorder` video export; see [Technical specification v1](technical-spec.md).
- **Video export boundary:** defer WebCodecs, FFmpeg, and ffmpeg.wasm until a measured need justifies their extra compatibility, packaging, or runtime complexity.

## Open questions to resolve before implementation

- The accepted input audio formats and reference image formats based on browser decoding support.
- Whether the initial canvas, frame, scene-count, frame-rate, and duration guardrails need adjustment after measuring the working slice.
- Browser coverage and actual `MediaRecorder` output MIME support on reference hardware; use the runtime-detected container described in the technical spec.
- The install experience for people who do not already have Node.js.
- Whether the initial public release should include an Aseprite interchange path.

## Name note

Framefolk is a working project name selected after a public search did not surface an exact matching pixel-art project. This is not a trademark clearance.

## Current implementation order

1. Establish the editable project and canvas path.
2. Add local pixel operations and preview/export.
3. Expose the same operations through MCP.
4. Add short sprite animation and the three project entry paths.
5. Add a constrained scene timeline and short video export using the same project assets.

This order is chosen to prove the shared project model before adding agent protocol work.
