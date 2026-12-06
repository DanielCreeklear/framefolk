# Framefolk

An open-source, agent-native workspace for making editable pixel art, sprite animations, and short pixel-art videos.

Framefolk is for game developers who know what they want to see, but do not necessarily know how to draw it. Start with a description, an existing sprite, or visual references. Work on a real pixel grid, keep every change editable, and use the AI agent you already prefer.

> **Project status:** early development. Product flows and the first MVP boundary are documented; the editor and pixel-art engine are not implemented yet.

## Product direction

Framefolk provides one local project and one visual workspace. A person can inspect and refine artwork while an AI agent works through a small, portable tool interface.

The first version is intended to support:

- Starting from a prompt, an existing PNG sprite, or selected references.
- Editing on a fixed pixel grid with a project palette.
- Reviewing, undoing, and manually refining agent changes.
- Creating a short looping sprite animation.
- Assembling a short pixel-art video from editable scenes, sprites, and animations.
- Exporting PNG frames, sprite sheets with metadata, and a video file.

## Design principles

- Keep artwork as editable source data, not only a flattened image.
- Use local deterministic operations for pixel edits, previews, and exports.
- Make the AI integration model- and host-agnostic.
- Send only the context needed for the current edit.
- Keep the engine small, explicit, and pleasant to maintain.

## Proposed integration

MCP is the primary integration for local coding-agent hosts. A small CLI is the fallback for agents that can run commands but do not support MCP. The visual editor and the agent operate on the same project.

Framefolk will not require an image-generation or video-generation model, or a GPU. The selected AI agent may use a cloud or local model according to the user's own setup. Video is assembled and rendered from project assets; it is not generated as a flattened AI video.

## Not in the first version

Long-form or general-purpose video editing, AI video generation, 3D animation, skeletal rigging, tile-map editing, game-engine plugins, model training, and native Aseprite file compatibility are outside the first MVP. Video in the MVP is a short, deliberately constrained sequence of pixel-art scenes.

## Project notes

- [MVP definition](docs/mvp.md)
- [Architecture proposal](docs/architecture.md)
- [Technical specification v1](docs/technical-spec.md)
- [User and system flows](docs/flows.md)
- [Decisions and open questions](docs/decisions.md)
- [License](LICENSE)

## License

Framefolk is licensed under the MIT License. See [LICENSE](LICENSE).
