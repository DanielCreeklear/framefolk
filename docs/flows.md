# User and system flows

These diagrams describe the proposed first-version behavior. They are product boundaries, not claims about features already implemented.

## Start with what the user has

Every entry path becomes one editable project. Importing or attaching a reference must not silently replace the source image.

```mermaid
flowchart TD
    Start([Open Framefolk]) --> Choice{What do you have?}
    Choice -->|An idea| Brief[Write a short asset brief]
    Choice -->|A sprite| Import[Import a PNG sprite]
    Choice -->|References| Refs[Attach references and label their roles]
    Brief --> Project[Create or open the project]
    Import --> Project
    Refs --> Project
    Project --> Constraints[Set or confirm grid, palette, and canvas size]
    Constraints --> Canvas[Open the editable canvas]
    Canvas --> Review[Inspect at native size and integer zoom]
```

Reference roles should stay simple and explicit: character identity, style, palette, or pose. The project keeps the original reference and the editable sprite as separate assets.

## Agent edit and human review

The agent proposes a bounded set of operations. The core validates and applies them as one reversible change; the person decides whether to keep that revision.

```mermaid
flowchart TD
    Request[User asks for a change] --> Context[Load concise project summary and relevant region]
    Context --> Plan[Agent returns a batch of drawing operations]
    Plan --> Validate{Valid size, palette, and bounds?}
    Validate -->|No| Error[Return a concise error; leave project unchanged]
    Error --> Plan
    Validate -->|Yes| Apply[Apply batch as one undoable revision]
    Apply --> Preview[Update canvas and show changed region]
    Preview --> Decision{User review}
    Decision -->|Keep| Save[Save revision]
    Decision -->|Undo| Revert[Restore previous revision]
    Decision -->|Refine| Request
```

Routine pixel operations, previews, validation, and exports stay local. The agent is called for semantic drawing or revision decisions, not for deterministic file work.

## Host to project data flow

```mermaid
sequenceDiagram
    participant Person
    participant Host as AI host
    participant MCP as Framefolk MCP adapter
    participant Core as Pixel-art core
    participant Project as Local project
    participant Studio as Visual editor

    Person->>Host: Request a sprite or targeted edit
    Host->>MCP: Read project summary
    MCP->>Core: Get summary and constraints
    Core->>Project: Read manifest and relevant asset
    Project-->>Core: Project data
    Core-->>MCP: Compact summary
    MCP-->>Host: Summary and preview reference
    Host->>MCP: Submit one drawing batch
    MCP->>Core: Validate and apply operations
    Core->>Project: Save reversible revision
    Core-->>MCP: Changed bounds and revision id
    MCP-->>Host: Concise result
    Project-->>Studio: Updated project state
    Studio-->>Person: Preview, diff, and undo control
```

The editor and the host work on the same project. A tool response should contain a short summary and changed bounds by default; exact pixel data is returned only when requested for a specific region.

## Sprite animation loop

```mermaid
flowchart LR
    Sprite[Approved base sprite] --> Motion[Choose a short motion]
    Motion --> Frames[Create or edit a small frame set]
    Frames --> Onion[Review with onion skin and playback]
    Onion -->|Adjust| Frames
    Onion -->|Accept| Export[Export PNG frames and sprite sheet metadata]
```

The first loop is deliberately small. The initial implementation should not require skeletal rigging, video generation, or a motion model.

## Short video or trailer

Video is composed from editable project assets. The timeline references scenes and source assets; it does not flatten or replace them. AI can help create or revise the artwork through the same bounded drawing operations used for sprites.

```mermaid
flowchart TD
    Assets[Approved sprites, animations, and backgrounds] --> Story[Describe or outline a short trailer]
    Story --> Scenes[Create a small ordered scene list]
    Scenes --> Compose[Set scene duration, framing, and title cards]
    Compose --> Audio[Optionally add one soundtrack and set trim and volume]
    Audio --> Preview[Preview at target size and frame rate]
    Preview --> Decision{Review}
    Decision -->|Revise art| Assets
    Decision -->|Adjust timing or order| Compose
    Decision -->|Approve| Render[Render deterministic video frames]
    Render --> Export[Export video with optional soundtrack and PNG sequence]
```

The MVP timeline is intentionally narrow: short sequences, project-owned artwork, simple cuts or fades, title cards, one optional soundtrack, and a fixed output profile. It is not a general video editor and does not ask an AI video model to invent footage.

## Shared art and video workflow

```mermaid
flowchart LR
    Idea[Idea, sprite, or references] --> Project[Editable project assets]
    Project --> Sprite[Sprite editing]
    Sprite --> Animation[Frame animation]
    Project --> Scenes[Short video scenes]
    Animation --> Scenes
    Sprite --> Scenes
    Animation --> GameExport[Sprite sheet and frame export]
    Scenes --> VideoExport[Video and frame-sequence export]
```

## System shape

```mermaid
flowchart LR
    Host[AI host: Codex, Claude Code, OpenCode] -->|MCP or CLI| Adapter[Thin local adapter]
    Adapter --> Core[Pixel-art core]
    Studio[Local visual editor] <--> Core
    Core <--> Project[(Project files)]
```

The local project is the shared source of truth. The core owns document rules; the host adapter and studio call it instead of reimplementing them.
