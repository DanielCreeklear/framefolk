# MVP definition

## Primary user

An independent game developer who has a character idea or source image, does not have strong pixel-art skills, and uses an AI coding agent as part of their workflow.

## Problem

Prompt-to-image output is difficult to correct as pixel art. The creator needs control over the pixel grid, palette, revisions, and animation frames without repeatedly regenerating the whole asset.

## MVP promise

Start from a short description, a PNG sprite, or visual references; produce an editable sprite; review and refine changes in a visual workspace; create a short loop; export game-ready files.

## Proposed user flow

1. Create or open a project.
2. Describe the asset, import a PNG, or attach references with simple roles such as character, style, palette, or pose.
3. Ask an available AI agent to draw or revise the sprite.
4. Inspect the change in the visual workspace, undo it, or make manual pixel edits.
5. Create a short looping animation from the same character.
6. Export PNG frames and a sprite sheet with metadata.

The detailed paths, review loop, and host-to-editor data flow are shown in [User and system flows](flows.md).

## Acceptance criteria for the first usable release

- A project made from any of the three starting points can be saved and reopened without losing its editable canvas data.
- Agent changes appear in the visual workspace and can be undone.
- A person can edit pixels manually after an agent change.
- Palette and grid constraints are visible and remain consistent across the short animation.
- Exported frames have hard pixel edges and correct dimensions; the sheet metadata matches the export.
- The core workflow works without a GPU, bundled AI provider, or image-generation call.
- Setup instructions exist for Codex, Claude Code, and OpenCode through the shared integration path.

## First-version limits

The first version is for individual sprites and short loops. It is not a video editor, a full pixel-art editor replacement, or a complete game-art pipeline.

The first animation should use a small frame count and explicit review. The exact canvas and frame ceilings will be chosen after a working slice establishes a responsive baseline on ordinary CPU hardware.

## Delivery sequence

1. **Editable canvas:** open a project, import a PNG or make a blank sprite, edit pixels by hand, save, reopen, and export.
2. **Agent edits:** expose a compact batch-edit and inspect interface over MCP; show a reversible change in the same editor.
3. **Short animation:** add frames, onion-skin preview, playback, and sprite-sheet export.
4. **Input polish:** make prompt, existing sprite, and references converge on the same project workflow.

This sequence brings the editable source and visual review forward. Animation and provider breadth depend on that foundation working first.

## Success signal

A developer who is not a pixel artist can get from an idea or an existing sprite to an editable, usable short animation, and can make a targeted correction without starting over.
