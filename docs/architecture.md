# Architecture proposal

**Status:** proposed; validate the workflow before treating this as a fixed design.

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

- **Core:** document rules, drawing operations, palette constraints, frame operations, inspection, and export. Keep these functions independent of the browser and MCP SDK.
- **MCP adapter:** validate tool input, call the core, and return concise results.
- **CLI:** start the local workspace, inspect a project, and provide a simple fallback for agent calls.
- **Studio:** show the project, preview edits, and support direct pixel editing.
- **Project format:** a readable manifest plus separate image data and references. Final schema remains open until an import/edit/export spike clarifies the requirements.

## Stack proposal

Use TypeScript on Node.js for the first cross-platform implementation. Use a local browser UI before committing to a native desktop shell. Keep rendering CPU-based and deterministic; do not require a GPU. Keep host-specific setup in documentation and small install instructions, not in the core.

## AI-context budget

Start with a few batched tools rather than a large collection of single-pixel tools. Return a short summary and a preview reference; return exact pixel data only for a requested region. Keep project style notes and references outside the conversation and include only the subset relevant to the current edit.

## Operational constraints

- Local project files are the source of truth.
- A drawing operation should be atomic and undoable.
- MCP protocol output must stay separate from application logs.
- The tool should only modify the selected project and should report exactly what changed.
- Keep dependency count small; add native processing or a desktop wrapper only after a measured need.

## First implementation boundary

Build the deterministic project and canvas path before adding an AI provider. The first implementation should prove that one project can be opened, edited in the UI, changed through a batch operation, inspected, and exported without duplicating document rules between the editor and agent adapter.

MCP is an adapter boundary, not the application architecture. The core must remain callable directly by the UI and CLI so it can be reasoned about and used without a running model.
