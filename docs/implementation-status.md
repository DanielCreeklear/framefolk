# Implementation status

This page separates the product contract from what the current code actually supports. The MVP definition remains the target; this page describes the first working implementation slice.

## Available now

- Create a local project or import a PNG as a project; import additional PNG assets.
- Draw and erase individual pixels on a canvas, then undo a saved edit.
- Add, duplicate, delete, retime, and play animation frames.
- Use onion skin, mark key poses, and choose loop, once, ping-pong, or reverse ping-pong playback.
- Request a structured motion plan for idle, walk, run, jump, attack, turn, and interaction actions; review local warnings for duplicate frames, subtle changes, abrupt visible-pixel changes, and loop seams.
- Tag named frame ranges for distinct motions and preview the selected range.
- Add, remove, reorder, hide, and adjust opacity for independent drawing layers; existing flattened art is preserved as a base cel when layers are first enabled.
- Cycle an ordered set of colors over time for effects such as water or lights.
- Preview up to 24 consecutive animation frames together through MCP; use Studio playback to review timing.
- Export a frame, sprite sheet, and sprite-sheet metadata.
- Import project PNGs as role-labelled character, background, style, pose, or prop references; convert them back to artwork before placing them in a scene.
- Build scenes from up to eight reusable artwork layers with integer placement and scale, playback selection, layer ordering, composed previews, and cuts or fades to black.
- Export a deterministic full-frame PNG sequence with a tick-timed JSON manifest, or export a playable file through the browser `MediaRecorder`, which paints the opening frame before capture begins.
- Use MCP to inspect reference roles and scene layers, request motion plans, review motion, draw bounded pixel batches, edit animation frames and scene composition, undo, and export PNG assets or sequences.
- Create and activate a blank project through MCP without opening the Studio UI.
- Create blank still or animation assets through MCP for any independent asset or animation in the project.
- Draw filled or outlined ellipses, mirror the current batch across the vertical centerline, and request enlarged previews for close pixel-cluster review.
- Install the Framefolk local plugin in ChatGPT Desktop's local plugin catalog with `npm run setup:chatgpt` after building the repository.
- Store editable project files locally as a JSON manifest and PNG files.

## Not implemented yet

- Palette editing and strict-palette controls in the studio.
- Camera keyframe paths, title-card helpers, and soundtrack import/playback.
- Automatic in-between drawing; the agent still draws and reviews each breakdown frame.
- A CLI fallback for agent hosts that do not support MCP.
- A hosted remote MCP endpoint for ChatGPT web/mobile or cloud-only agents.
- The full renderer, schema validation, path/symlink safeguards, and durable transaction journal described by the technical specification.

The current video editor is a short pixel-art sequence with reusable scene layers, integer placement, cuts or fades to black, and deterministic PNG sequence export. It still does not encode video when browser codecs are unavailable; use the PNG sequence with a host video encoder in that case.

## Current bounds

- Canvas: 1–512 pixels per side.
- Animation: at most 120 frames per asset.
- MCP drawing batch: at most 256 operations and 65,536 affected pixels.
- Video: at most 20 scenes, 8 layers per scene, and 30 seconds total; the current UI uses 24 fps and exports at an integer scale within 1280 pixels on the longest edge.
- Undo: up to 50 accepted transactions during the running service session.

