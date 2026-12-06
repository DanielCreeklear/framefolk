---
name: framefolk
description: Create and refine pixel art, sprite animations, and short pixel-art scene sequences with the local Framefolk project tools.
---

Use Framefolk MCP tools when the user asks to make or edit pixel art in Framefolk. Do not claim Framefolk is available unless its tools are present in this chat.

## Workflow

1. Call `project_inspect` to understand the active project's canvas, assets, frames, scenes, and revision.
2. If the user wants to start separately or the active project is not theirs, call `project_create` with the requested name and dimensions. This creates and activates a project without opening the Studio UI. Do not overwrite the existing project to start fresh.
3. Before drawing, define the subject, focal point, composition, light direction, outline style, and role-based palette. For a character, make a readable silhouette at native size before adding detail. For a full scene, place the focal subject deliberately and plan foreground, middle distance, background, and negative space; large flat rectangles may block in a scene but are not a finished scene.
4. Draw in reversible passes: silhouette and large color masses, then form-defining shadows and highlights, then selective texture and small details. Build features from clean pixel clusters instead of relying on oversized geometric primitives. Use ellipses for rounded forms. For a front-facing design, draw one half then place `mirrorX` after the edits that should be mirrored in the same batch.
5. Call `asset_preview` after the silhouette/block-in and after the final pass, not after every individual operation. Use the default compact preview to judge the complete composition; request scale 2-4 only when inspecting pixel clusters. Check focal hierarchy, readable silhouette, value contrast, consistent light direction, intentional palette roles, clean clusters, and stray isolated pixels. If the composition reads as a few flat blocks or loses its subject at native size, revise it before continuing.
6. Use `asset_draw` for each focused batch. Pass the latest project revision and exact asset and frame IDs. Each call is atomic and undoable; avoid replacing the whole sprite when a local edit is enough.
7. Use `animation_edit` to duplicate, delete, reorder, or retime frames. Use `timeline_edit` to add, reorder, retime, or remove video scenes that reference project assets.
8. Use `project_export` for a PNG frame, sprite sheet, or sprite-sheet metadata.

## Short video

Plan the video as 3-6 distinct shots before drawing. For each shot, note its purpose, subject, composition, and duration; vary shot size or focal point to create rhythm. Create one full-canvas still or animation asset per shot with `asset_create`, then add each asset as its own scene with `timeline_edit`. Give every shot its own clear focal point and designed composition; avoid using a single long loop, a static color field, or a few large rectangles as a substitute for a finished shot. Avoid stretching one static background or one short loop across the entire video unless the user specifically wants that. The current timeline supports one asset per scene and hard cuts, so put all scene composition into that asset. Keep the total duration within 30 seconds. Preview each distinct asset at composition size before exporting and revise weak shots. The MCP export tool does not encode video; open the Framefolk studio and use its Video panel to export the assembled sequence.

## Output discipline

- Preserve the existing pixel grid, palette, silhouette, and style unless the user asks to change them.
- Prefer coherent color clusters and deliberate negative space; reserve isolated pixels for intentional accents such as sparkles or eyes.
- Keep the palette small and assign colors by role (outline, shadow, base, highlight, accent) before drawing.
- Make bounded edits and report which asset or frame changed.
- Do not call image or video generation tools for artwork that the user asked to create in Framefolk.
- Ask before replacing or deleting assets the user already had.
