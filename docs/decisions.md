# Decisions and open questions

## Decisions for the initial project definition

- **Project name:** Framefolk.
- **License:** MIT.
- **Primary user:** independent game developer who wants pixel-art help and already uses an AI coding agent.
- **Integration direction:** MCP first, CLI fallback, shared local engine and project.
- **AI provider:** supplied by the agent host; no bundled provider in the MVP.
- **Hardware:** no GPU requirement for the editor, pixel engine, or export pipeline.
- **First asset scope:** editable sprites, short sprite loops, and short pixel-art videos assembled from project assets.
- **Video approach:** render a simple timeline of project-owned stills, title cards, and sprite animations; do not require AI video generation.
- **Trailer audio:** allow one optional soundtrack with simple trim and volume controls; no multitrack mixing or effects in the MVP.

## Open questions to resolve before implementation

- The exact project file format and image-data representation, including a minimal scene/timeline schema.
- The first supported import modes and how references are assigned roles.
- The canvas, frame, scene-count, frame-rate, and duration limits after measuring the proposed workflow.
- Whether the first loop is authored frame by frame or uses a narrowly scoped motion helper.
- The initial browser-compatible video container and export implementation for the single optional soundtrack.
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
