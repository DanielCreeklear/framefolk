# Working agreements

These notes are for contributors and coding agents once implementation begins.

## Keep the code understandable

- Prefer direct names and small functions over generic frameworks and clever abstractions.
- Keep domain rules in the core; keep filesystem, browser, and MCP details at the edges.
- Validate data where it enters the application. Do not duplicate validation inside every operation.
- Use the smallest dependency set that solves a real, current need.
- Make state changes explicit, atomic, and reversible.
- Explain non-obvious tradeoffs in a short comment; do not narrate obvious code.
- Keep user-facing messages and developer logs separate from MCP protocol output.

## Project scope

- Preserve the first-version limits in `docs/mvp.md` and the implementation contract in `docs/technical-spec.md`, including bounded sprite-animation and general short-video scope.
- Do not add model-provider integrations or image-generation requirements to the core.
- Do not add abstractions for hypothetical engines, editors, or transports.
- Update the product and architecture notes when a decision changes.

## Change quality

- Keep changes focused and describe the behavior they add or fix.
- Add tests with implementation work for core rules and file-format boundaries.
- Avoid generated boilerplate, dead code, placeholder APIs, and unused configuration.
