# Decisions and open questions

## Decisions for the initial project definition

- **Project name:** Framefolk.
- **License:** MIT.
- **Primary user:** independent game developer who wants pixel-art help and already uses an AI coding agent.
- **Integration direction:** MCP first, CLI fallback, shared local engine and project.
- **AI provider:** supplied by the agent host; no bundled provider in the MVP.
- **Hardware:** no GPU requirement for the editor, pixel engine, or export pipeline.
- **First asset scope:** individual sprites and a short loop.

## Open questions to resolve before implementation

- The exact project file format and image-data representation.
- The first supported import modes and how references are assigned roles.
- The canvas and frame limits after measuring the proposed workflow.
- Whether the first loop is authored frame by frame or uses a narrowly scoped motion helper.
- The install experience for people who do not already have Node.js.
- Whether the initial public release should include an Aseprite interchange path.

## Name note

Framefolk is a working project name selected after a public search did not surface an exact matching pixel-art project. This is not a trademark clearance.

## Current implementation order

1. Establish the editable project and canvas path.
2. Add local pixel operations and preview/export.
3. Expose the same operations through MCP.
4. Add short animation and the three project entry paths.

This order is chosen to prove the shared project model before adding agent protocol work.
