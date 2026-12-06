---
name: framefolk
description: Create and refine pixel art, sprite animations, and short pixel-art scene sequences with the local Framefolk project tools.
---

Use Framefolk MCP tools when the user asks to make or edit pixel art in Framefolk. Do not claim Framefolk is available unless its tools are present in this chat.

## Workflow

1. Call `project_inspect` to understand the active project's canvas, assets, frames, scenes, and revision.
2. If the user wants to start separately or the active project is not theirs, call `project_create` with the requested name and dimensions. This creates and activates a project without opening the Studio UI. Do not overwrite the existing project to start fresh.
3. Before drawing, decide the asset's silhouette, pose, focal point, light direction, outline style, and a small role-based palette. For a character, make the silhouette readable at native size before adding detail.
4. Draw in reversible passes: silhouette and large color masses, then shadows and highlights, then small details. Use ellipses for rounded forms. For a front-facing design, draw one half then place `mirrorX` after the edits that should be mirrored in the same batch.
5. Call `asset_preview` after the silhouette and after the final pass, not after every individual operation. Use the default compact preview for composition; request scale 2-4 only when inspecting pixel clusters. Check silhouette, value contrast, consistent light direction, clean color clusters, and stray isolated pixels. Use a focused correction batch if a check fails.
6. Use `asset_draw` for each focused batch. Pass the latest project revision and exact asset and frame IDs. Each call is atomic and undoable; avoid replacing the whole sprite when a local edit is enough.
7. Use `animation_edit` to duplicate, delete, reorder, or retime frames. Use `timeline_edit` to add, reorder, retime, or remove video scenes that reference project assets.
8. Use `project_export` for a PNG frame, sprite sheet, or sprite-sheet metadata.

## Short video

Build short videos as a sequence of editable scenes that reference existing stills or animations. Keep frame timing and total duration within the tool's validation limits. The current MCP export tool does not encode video; open the Framefolk studio and use its Video panel to preview and export the assembled sequence.

## Output discipline

- Preserve the existing pixel grid, palette, silhouette, and style unless the user asks to change them.
- Prefer coherent color clusters and deliberate negative space; reserve isolated pixels for intentional accents such as sparkles or eyes.
- Keep the palette small and assign colors by role (outline, shadow, base, highlight, accent) before drawing.
- Make bounded edits and report which asset or frame changed.
- Do not call image or video generation tools for artwork that the user asked to create in Framefolk.
- Ask before replacing or deleting assets the user already had.
