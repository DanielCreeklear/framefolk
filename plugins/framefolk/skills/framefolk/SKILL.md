---
name: framefolk
description: Create and refine pixel art, sprite animations, and short pixel-art scene sequences with the local Framefolk project tools.
---

Use Framefolk MCP tools when the user asks to make or edit pixel art in Framefolk. Do not claim Framefolk is available unless its tools are present in this chat.

## Workflow

1. Call `project_inspect` to understand the active project's canvas, assets, frames, scenes, and revision.
2. If the user wants to start separately or the active project is not theirs, call `project_create` with the requested name and dimensions. This creates and activates a project without opening the Studio UI. Do not overwrite the existing project to start fresh.
3. Call `asset_preview` only when you need to inspect visual details. It returns a small preview rather than the full pixel array.
4. Use `asset_draw` for a focused batch of pixel operations. Pass the latest project revision and the exact asset and frame IDs. Avoid replacing the whole sprite when a local edit is enough.
5. Preview the result after meaningful edits. If it is wrong, use `project_undo` with the latest revision, then try a smaller correction.
6. Use `animation_edit` to duplicate, delete, reorder, or retime frames. Use `timeline_edit` to add, reorder, retime, or remove video scenes that reference project assets.
7. Use `project_export` for a PNG frame, sprite sheet, or sprite-sheet metadata.

## Short video

Build short videos as a sequence of editable scenes that reference existing stills or animations. Keep frame timing and total duration within the tool's validation limits. The current MCP export tool does not encode video; open the Framefolk studio and use its Video panel to preview and export the assembled sequence.

## Output discipline

- Preserve the existing pixel grid, palette, silhouette, and style unless the user asks to change them.
- Make bounded edits and report which asset or frame changed.
- Do not call image or video generation tools for artwork that the user asked to create in Framefolk.
- Ask before replacing or deleting assets the user already had.
