# Framefolk

An open-source, agent-native workspace for making editable pixel art, frame animations, and short pixel-art videos.

Framefolk is for creators who want pixel art without having to draw every pixel by hand. Start from a description or existing artwork, then create or refine sprites, icons, environments, animations, or short visual sequences on an editable pixel grid with the AI agent you already prefer. No single project type or use case is assumed.

> **Project status:** early development. The local studio supports PNG projects, manual pixel editing, frame animation with onion skin, layers, named ranges, color cycles, a simple scene sequence, browser-based video export, and an MCP server. Reference-image workflows, audio, richer scene controls, and the CLI fallback are not implemented yet. See [implementation status](docs/implementation-status.md).

## Product direction

Framefolk provides one local project and one visual workspace. A person can inspect and refine artwork while an AI agent works through a small, portable tool interface.

The first version is intended to support different pixel-art projects, including:

- Starting from a description, existing PNG artwork, or selected references.
- Editing on a fixed pixel grid with a project palette.
- Reviewing, undoing, and manually refining agent changes.
- Creating a short looping animation from pixel-art frames.
- Assembling a short pixel-art video from editable scenes, artwork, and animations for the creator's chosen purpose.
- Exporting PNG frames, sprite sheets with metadata, and a video file.

## Design principles

- Keep artwork as editable source data, not only a flattened image.
- Use local deterministic operations for pixel edits, previews, and exports.
- Make the AI integration model- and host-agnostic.
- Send only the context needed for the current edit.
- Keep the engine small, explicit, and pleasant to maintain.

## Proposed integration

MCP is the integration for local coding-agent hosts. A local plugin package also connects ChatGPT Desktop's local sessions to the same MCP server. ChatGPT web and mobile cannot start a process on the user's computer; they require a separate reachable remote connection. A CLI fallback is planned for agents that do not support MCP. The visual editor and agent operate on the same project when configured with the same workspace directory.

Framefolk will not require an image-generation or video-generation model, or a GPU. The selected AI agent may use a cloud or local model according to the user's own setup. Video is assembled and rendered from project assets; it is not generated as a flattened AI video.

## Not in the first version

Long-form or general-purpose video editing, AI video generation, 3D animation, skeletal rigging, tile-map editing, game-engine plugins, model training, and native Aseprite file compatibility are outside the first MVP. Video in the MVP is a short, deliberately constrained sequence of pixel-art scenes.

## Project notes

- [MVP definition](docs/mvp.md)
- [Architecture proposal](docs/architecture.md)
- [Technical specification v1](docs/technical-spec.md)
- [Implementation status and next gaps](docs/implementation-status.md)
- [MCP setup for agent hosts](docs/mcp-hosts.md)
- [Install Framefolk for an AI agent](INSTALL_FOR_AGENTS.md)
- [User and system flows](docs/flows.md)
- [Decisions and open questions](docs/decisions.md)
- [License](LICENSE)

## License

Framefolk is licensed under the MIT License. See [LICENSE](LICENSE).

## Run the local studio

Requirements: Node.js 22.12 or newer.

```sh
npm install
npm run dev
```

Open the local URL printed by Vite (normally `http://127.0.0.1:5173`). Projects are stored under `.framefolk/projects` in the current working directory. The local service binds to loopback and does not upload artwork.
