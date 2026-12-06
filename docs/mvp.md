# MVP definition

## Primary user

A creator working on any pixel-art project who has an idea or existing artwork, wants help making or refining it, and uses an AI agent as part of their workflow. Game development is one supported use case, not the product's assumed context.

## Problem

Prompt-to-image output is difficult to correct as pixel art. Creators need control over the pixel grid, palette, revisions, and animation frames without repeatedly regenerating the whole asset.

## MVP promise

Start from a short description or existing artwork; create and refine editable pixel art; animate assets; assemble project artwork into short pixel-art videos; and export reusable assets or videos for the creator's chosen purpose.

## Proposed user flow

1. Create or open a project.
2. Describe the intended result, import existing artwork, or provide references for the parts of the design they should guide.
3. Ask an available AI agent to draw or revise the requested pixel-art asset.
4. Inspect the change in the visual workspace, undo it, or make manual pixel edits.
5. Create the animation or scene sequence that fits the project, reusing existing assets when appropriate.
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
- A user can create a short video from project artwork and animations for their intended use, then preview and export it without a video-generation model.
- The core produces identical composed RGBA frames for the same project and settings. Encoded video may vary by browser and codec; PNG sequence is the deterministic reference export.
- A short video can include one optional soundtrack with simple start/end and volume controls; audio mixing and effects are not required.
- The core workflow works without a GPU, bundled AI provider, or image-generation call.
- Setup instructions exist for Codex, Claude Code, and OpenCode through the shared integration path.

## First-version limits

The first version covers individual pixel-art assets (such as sprites, icons, and simple scene artwork), short loops, and short pixel-art videos assembled from project assets. It is not a general-purpose video editor, a full pixel-art editor replacement, or a complete production pipeline for any one medium.

The first animation and video use bounded canvas dimensions, scene count, frame rate, and duration, with explicit review. Initial guardrails and the runtime-detected video format are defined in [Technical specification v1](technical-spec.md); verify them with a working slice on ordinary CPU hardware and adjust only if measurement requires it.

For the first video workflow, a scene is a short ordered section that references editable project artwork or sprite animations. The MVP offers a deliberately small set of timeline controls (duration, ordering, and simple cuts or fades), title cards, and an optional single soundtrack with start/end and volume controls. It does not generate footage, provide a multitrack editing suite, or include detailed audio editing. The same workflow can support different short-form uses without making any one genre or purpose the product's focus.

## Delivery sequence

1. **Editable canvas and project:** open a project, import a PNG or make a blank pixel-art asset, edit pixels by hand, save, reopen, and export.
2. **Agent edits:** expose a compact batch-edit and inspect interface over MCP; show a reversible change in the same editor.
3. **Sprite animation:** add frames, onion-skin preview, playback, and sprite-sheet export.
4. **Short video timeline:** arrange stills, title cards, and animations as bounded scenes; preview and export a short video.
5. **Input polish:** make descriptions, existing artwork, and references converge on the same project workflow and be reusable across asset, animation, and video work.

This sequence brings the editable source and visual review forward. Both animation and video reuse the same project assets and deterministic rendering path; neither requires a video model.

## Success signal

A creator who is not a pixel artist can get from an idea or existing artwork to editable pixel art, make the animation or video their project needs, and apply a targeted correction without starting over.
