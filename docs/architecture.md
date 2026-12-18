# Architecture

Framefolk separates project rules from the local service and the browser studio. The model provider stays outside the application: Codex, Claude Code, OpenCode, or another host can call the same local capabilities.

```text
AI host ── MCP adapter ──┐
                         ├── core project rules ── project files
Browser studio ─ local API┘
       ├── pixel canvas and animation panel
       └── video timeline and deterministic export
```

## Boundaries in the current code

- **Core** (`src/core`): project data and file format, drawing rules, file transactions, sprite sheet composition, and project summaries. It knows about Node file storage but not browser or HTTP details.
- **Local service** (`src/local-service`): active-project orchestration, request parsing, and focused HTTP route handlers. It adapts requests to core operations.
- **Studio** (`src/studio`): UI composition in `App.tsx`; canvas, sprite animation, video timeline, API calls, and video export each have their own small module.
- **MCP adapter** (`src/mcp.ts`): exposes local project operations to AI hosts. It should call the same project operations as the studio rather than reimplement document rules.

## Design constraints

- Local project files are the source of truth.
- Changes are atomic and undoable; stale edits fail with a revision conflict.
- Video scenes reference reusable artwork assets as ordered layers. Reference-role assets stay out of the scene asset selector until converted back to artwork.
- The deterministic core renders composed PNG sequences and scene previews; browser video recording is an optional adapter.
- Motion plans are deterministic guidance returned through the shared MCP contract. Local motion review reports measurable frame differences without calling a model.
- HTTP stays in the local service. Project storage and transactions live in core so other adapters can reuse the same rules.
- Keep provider-specific setup outside the core. Avoid a provider framework until a concrete integration requires one.
- Keep browser video encoding behind the export module; do not turn the studio into a general-purpose video editor.

## Context and resource use

Batch pixel edits into one operation, return concise project summaries, and read exact pixel data only when needed. Keep references and project notes in local project data so an AI host only receives context relevant to the current edit.

## Current limits

The implemented MVP supports local projects, role-labelled PNG references, pixel edits, bounded sprite animation, layered short scenes, motion guidance and review, deterministic PNG sequence export, and browser video export. It does not yet include an AI provider integration, a CLI, audio tracks, camera keyframes, or a native desktop shell. Add those only against a concrete user need and update the technical specification when the product boundary changes.
