# MVP definition

## Primary user

An independent game developer who has a character idea or source image, does not have strong pixel-art skills, and uses an AI coding agent as part of their workflow.

## Problem

Prompt-to-image output is difficult to correct as pixel art. The creator needs control over the pixel grid, palette, revisions, and animation frames without repeatedly regenerating the whole asset.

## MVP promise

Start from a short description, a PNG sprite, or visual references; create and refine editable pixel art; animate sprites; assemble project assets into short pixel-art videos; export both game-ready assets and playable videos.

## Proposed user flow

1. Create or open a project.
2. Describe the asset, import a PNG, or attach references with simple roles such as character, style, palette, or pose.
3. Ask an available AI agent to draw or revise the sprite.
4. Inspect the change in the visual workspace, undo it, or make manual pixel edits.
5. Create a short looping animation from the same character, or arrange stills and animations into a simple scene sequence.
6. Review the sequence in a timeline and preview it at the intended playback size and frame rate.
7. Export PNG frames and sprite-sheet metadata, or render the sequence as a short video.

The detailed paths, review loop, and host-to-editor data flow are shown in [User and system flows](flows.md).

The implementation contract, data model, initial limits, and export strategy are defined in [Technical specification v1](technical-spec.md).

## Acceptance criteria for the first usable release

- A project made from any of the three starting points can be saved and reopened without losing its editable canvas data.
- Agent changes appear in the visual workspace and can be undone.
- A person can edit pixels manually after an agent change.
- Palette and grid constraints are visible and remain consistent across the short animation.
- Exported frames have hard pixel edges and correct dimensions; the sheet metadata matches the export.
- A user can create a short video from project scenes, still artwork, and sprite animations, then preview and export it without a video-generation model.
- The core produces identical composed RGBA frames for the same project and settings. Encoded video may vary by browser and codec; PNG sequence is the deterministic reference export.
- A short video can include one optional soundtrack with simple start/end and volume controls; audio mixing and effects are not required.
- The core workflow works without a GPU, bundled AI provider, or image-generation call.
- Setup instructions exist for Codex, Claude Code, and OpenCode through the shared integration path.

## First-version limits

The first version covers individual sprites, short loops, and short pixel-art videos assembled from project assets. It is not a general-purpose video editor, a full pixel-art editor replacement, or a complete game-art pipeline.

The first animation and video use bounded canvas dimensions, scene count, frame rate, and duration, with explicit review. Initial guardrails and the runtime-detected video format are defined in [Technical specification v1](technical-spec.md); verify them with a working slice on ordinary CPU hardware and adjust only if measurement requires it.

For the first video workflow, a scene is a short ordered section that references editable project artwork or sprite animations. The MVP offers a deliberately small set of timeline controls (duration, ordering, and simple cuts or fades), title cards, and an optional single soundtrack with start/end and volume controls. It does not generate footage, provide a multitrack editing suite, or include detailed audio editing. The same workflow can support different short-form uses without making any one genre or purpose the product's focus.

## Delivery sequence

1. **Editable canvas and project:** open a project, import a PNG or make a blank sprite, edit pixels by hand, save, reopen, and export.
2. **Agent edits:** expose a compact batch-edit and inspect interface over MCP; show a reversible change in the same editor.
3. **Sprite animation:** add frames, onion-skin preview, playback, and sprite-sheet export.
4. **Short video timeline:** arrange stills, title cards, and sprite animations as bounded scenes; preview and export a short video.
5. **Input polish:** make prompt, existing sprite, and references converge on the same project workflow and be reusable across animation and video projects.

This sequence brings the editable source and visual review forward. Both animation and video reuse the same project assets and deterministic rendering path; neither requires a video model.

## Success signal

A creator who is not a pixel artist can get from an idea, existing sprite, or references to editable art, create short animations and videos for their own purpose, and make a targeted correction without starting over.
