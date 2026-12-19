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
7. Use `animation_edit` to duplicate, delete, reorder, retime frames, mark key poses, or set a playback mode. Use `animation_tag_edit` for named frame ranges. Use `animation_preview` to inspect consecutive frames together. Use `layer_edit` when parts of an asset should be edited independently. Use `palette_cycle_edit` only when the requested art calls for a color-cycling effect. Use `timeline_edit` to arrange video scenes.
8. Use `project_export` for a PNG frame, sprite sheet, or sprite-sheet metadata.

## Animation and video

Before drawing a requested action, call `animation_plan` for its motion beats. Adapt the plan to the requested style and action rather than copying every beat mechanically. Draw the key poses first, then draw original breakdown poses between them. Duplication is only a starting point for editing a new pose; a stack of held or shifted copies is not fluid animation. Use anticipation, a clear contact or action pose, follow-through, and recovery when they fit the action. Vary frame spacing and duration to show acceleration, weight, and pauses. Keep the main body's path readable and curved when the action calls for an arc. Secondary motion should lag behind and support the main action.

After drawing, call `animation_review` and inspect its local warnings. It can detect identical adjacent frames, changes affecting more than a quarter of visible pixels, and a possible loop seam; it cannot judge whether an action is appealing or physically correct. Review the reported frame pairs in the contact sheet, then play the animation at its intended speed. Check feet or other anchors, silhouette scale, pose readability at native size, and the first-to-last transition. Treat warnings as prompts to inspect, not as automatic failures. If a large change is intentional, confirm that it reads as a planned impact, smear, or shot change rather than accidental scale or camera drift.

Only make frame animation when the user asks for motion, animation, or a loop. A static asset or a sequence of video scenes does not imply frame animation. If a video request is unclear about whether its subjects should move, ask before adding animation.

When animation is requested, establish the moving subject, action, and whether it should loop. Reuse the user's existing asset as the first pose when available; otherwise create an `animation` asset. Plan a small set of distinct key poses, mark them with `animation_edit`, duplicate frames, and use focused `asset_draw` batches to change the subject's pose or position. Use onion skin in the Studio when drawing adjacent poses, set frame durations to match the intended pace, and tag named ranges when an asset contains multiple motions. Do not count camera zooms, cuts, or transitions as animation of the subject. Use `animation_preview` to review consecutive frames as a contact sheet, then use Studio playback to check timing and loop closure. Confirm the subject visibly changes between frames before calling the result animated.

Use separate layers when the user wants independently editable parts or a moving foreground over a static background. The first layer created on a legacy asset preserves its existing flattened artwork as the base cel. Keep layer count small and name each layer by its visual role.

Color cycling swaps a short ordered list of exact pixel colors over time. Use it for a requested effect such as water shimmer, flickering lights, or flowing lava; do not add it to unrelated art. Avoid cycles with overlapping colors, and verify the result in playback and the video preview.

For a multi-scene video, first plan the visual progression and decide which scenes need actual character or environment movement. For narrative work, a 3-6 scene storyboard is a useful starting point; use fewer or more only when the brief calls for it. For each shot, decide its size (wide, medium, close), camera position, subject position and facing, action beat, duration, and what changes from the previous shot. Establish geography before close-ups; preserve screen direction and eyelines across cuts; cut during a readable action or use a reaction shot to bridge the action. Avoid several different framings for one uninterrupted beat. Track continuity in a short visual bible: character identity, palette, light direction, environment, screen position, and important object state. Assign imported PNGs their reference roles with `asset_reference_edit` (character, background, style, pose, prop). A reference is guidance, not finished scene art; draw or import a production asset and convert it out of reference status before placing it in the timeline.

Keep background, character, and prop art as reusable project assets. Add a scene with `timeline_edit`, then add each independent image or animation as a scene layer and set its integer position, scale, and playback. Reuse the same background asset across shots when the location has not changed. Inspect the composed scene preview after arranging layers. Do not make unrelated full-frame images for each shot if one consistent background plus moving foreground assets can tell the story. Do not use camera movement, cuts, or fades as a substitute when the user asked for character animation. Set a fade only when it supports the pacing; default to a cut otherwise.

Keep the total sequence within 30 seconds. Export `sequence` through `project_export` for deterministic full-frame PNGs and a timestamp manifest, which works independently of browser video codecs. The Studio's video export is also available for a playable file. Review the complete sequence at the intended size and inspect each action cut at its boundary. Confirm that backgrounds and character identity persist, title art does not cover the focal subject, and the opening frame is visible; revise weak scenes before delivery.

## Output discipline

- Preserve the existing pixel grid, palette, silhouette, and style unless the user asks to change them.
- Prefer coherent color clusters and deliberate negative space; reserve isolated pixels for intentional accents such as sparkles or eyes.
- Keep the palette small and assign colors by role (outline, shadow, base, highlight, accent) before drawing.
- Make bounded edits and report which asset or frame changed.
- Do not call image or video generation tools for artwork that the user asked to create in Framefolk.
- Ask before replacing or deleting assets the user already had.
