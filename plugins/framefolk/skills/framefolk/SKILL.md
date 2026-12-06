---
name: framefolk
description: Create and refine pixel-art assets, animations, and short visual sequences with the local Framefolk project tools.
---

Use Framefolk MCP tools when the user asks to make or edit pixel art in Framefolk. Do not claim Framefolk is available unless its tools are present in this chat.

## Workflow

1. Call `project_inspect` to understand the active project's canvas, assets, frames, scenes, and revision. Treat each request and target project independently: derive medium, purpose, subject, palette, and style from the current request, project files, and available references. Do not carry over assumptions or art direction from another project.
2. Identify the requested deliverable first: a new asset, a revision of existing art, a looping sprite animation, or a sequence/video. Preserve and extend the user's current project when that is the request. Create a separate project with `project_create` only when asked to start separately or when the active project is clearly not the intended one. Never overwrite existing work to start fresh.
3. Choose the workflow to fit the deliverable: examples include a sprite, icon, prop, tile, texture, background, illustration, or other pixel-art asset. For existing art, inspect it and make localized edits. For new assets, establish the visual structure, composition, light direction, outline style, and a compact role-based palette. When the asset is a character, make its silhouette readable at native size before adding detail; when it is a scene, plan depth and negative space. Large flat rectangles may block in a scene but are not a finished scene.
4. Draw in reversible passes: silhouette and large color masses, then form-defining shadows and highlights, then selective texture and small details. Build features from clean pixel clusters instead of relying on oversized geometric primitives. Use ellipses for rounded forms. For a front-facing design, draw one half then place `mirrorX` after the edits that should be mirrored in the same batch.
5. Call `asset_preview` after the silhouette/block-in and after the final pass, not after every individual operation. Use the default compact preview to judge the complete composition; request scale 2-4 only when inspecting pixel clusters. Check focal hierarchy, readable silhouette, value contrast, consistent light direction, intentional palette roles, clean clusters, and stray isolated pixels. If the composition reads as a few flat blocks or loses its subject at native size, revise it before continuing.
6. Use `asset_draw` for each focused batch. Pass the latest project revision and exact asset and frame IDs. Each call is atomic and undoable; avoid replacing the whole sprite when a local edit is enough.
7. Use `animation_edit` to duplicate, delete, reorder, or retime frames. Use `timeline_edit` to add, reorder, retime, or remove video scenes that reference project assets.
8. Use `project_export` for a PNG frame, sprite sheet, or sprite-sheet metadata.

## Animation and video

Choose animation structure from the request. For a looping asset animation, keep canvas, scale, palette, and identifying features consistent across frames; animate only the intended motion. Do not turn it into a sequence of scenes. For a multi-scene video, use a brief outline when it helps clarify the requested progression; a 3-6 scene storyboard is an option for narrative pieces, not a default requirement. Create only the assets and scenes the brief needs with `asset_create` and `timeline_edit`. A scene may contain any pixel-art content appropriate to the project. Do not infer a genre, medium, subject, or fixed visual style. The current timeline uses one centered asset per scene and hard cuts; keep the total video within 30 seconds. Preview the requested deliverable at its intended size and revise weak parts. The MCP export tool does not encode video; open the Framefolk Studio's Video panel to export a sequence.

## Output discipline

- Preserve the existing pixel grid, palette, silhouette, and style unless the user asks to change them.
- Prefer coherent color clusters and deliberate negative space; reserve isolated pixels for intentional accents such as sparkles or eyes.
- Keep the palette small and assign colors by role (outline, shadow, base, highlight, accent) before drawing.
- Make bounded edits and report which asset or frame changed.
- Do not call image or video generation tools for artwork that the user asked to create in Framefolk.
- Ask before replacing or deleting assets the user already had.
