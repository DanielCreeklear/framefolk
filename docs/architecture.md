# Architecture proposal

**Status:** MVP implementation direction selected; validate runtime assumptions with the first working slice.

The selected MVP implementation contract is documented in [Technical specification v1](technical-spec.md). If this architecture sketch conflicts with that contract, update both documents and record the decision before implementation.

## Shape

```text
AI host (Codex, Claude Code, OpenCode)
                 |
          local MCP adapter
                 |
           pixel-art core
            /         \
   project files     local editor
            \         /
         shared project model
```

A small CLI is a fallback entry point for agent hosts that can run commands but do not connect to MCP. The AI host supplies the model. Framefolk supplies local tools and a visual workspace; it does not own a model provider.

## Proposed boundaries

- **Core:** document rules, drawing operations, palette constraints, frame operations, scene/timeline data, inspection, and deterministic rendering/export. Keep these functions independent of the browser and MCP SDK.
- **MCP adapter:** validate tool input, call the core, and return concise results.
- **CLI:** start the local workspace, inspect a project, and provide a simple fallback for agent calls.
- **Studio:** show the project, preview edits, support direct pixel editing, and provide a small timeline for arranging short video scenes.
- **Project format:** a readable manifest plus separate image data and references; see the v1 schema in [Technical specification](technical-spec.md) and validate it through an import/edit/export slice.

## Stack proposal

Use TypeScript on Node.js for the first cross-platform implementation. Use a local browser UI before committing to a native desktop shell. Keep rendering CPU-based and deterministic; do not require a GPU. Keep host-specific setup in documentation and small install instructions, not in the core.

## AI-context budget

Start with a few batched tools rather than a large collection of single-pixel tools. Return a short summary and a preview reference; return exact pixel data only for a requested region. Keep project style notes and references outside the conversation and include only the subset relevant to the current edit.

## Operational constraints

- Local project files are the source of truth.
- A drawing operation should be atomic and undoable.
- Video scenes should reference editable project assets instead of storing flattened duplicates as their only source.
- Rendering should use a fixed output profile and deterministic frame composition; video encoding stays behind a small export boundary.
- Keep the MVP video path short and constrained. Do not add a general-purpose editor or require an AI video provider.
- MCP protocol output must stay separate from application logs.
- The tool should only modify the selected project and should report exactly what changed.
- Keep dependency count small; add native processing or a desktop wrapper only after a measured need.

## First implementation boundary

Build the deterministic project, canvas, and frame model before adding an AI provider. The first implementation should prove that one project can be opened, edited in the UI, changed through a batch operation, inspected, and exported without duplicating document rules between the editor and agent adapter. The video timeline should reuse these same assets and the deterministic renderer rather than introduce a second artwork model.

MCP is an adapter boundary, not the application architecture. The core must remain callable directly by the UI and CLI so it can be reasoned about and used without a running model.
