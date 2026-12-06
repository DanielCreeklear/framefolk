# Install Framefolk for an AI agent

Use this guide to connect a local AI coding agent to Framefolk through MCP.

## Current status

Framefolk is not published as an npm package and does not have a one-click installer yet. Install it from the source repository. This requires Node.js 22.12 or newer. The MCP server runs locally over stdio and starts Framefolk's local service; it does not need a hosted Framefolk account.

## Install and build

```sh
git clone https://github.com/DanielCreeklear/framefolk.git
cd framefolk
npm install
npm run build
```

Keep the absolute path to this checkout as `<FRAMEFOLK_REPO>`. The MCP entry point is `<FRAMEFOLK_REPO>/dist-server/mcp.js`.
On Windows, use forward slashes in configuration paths, for example `C:/Users/you/src/framefolk`, to avoid escaping backslashes in TOML and JSON.

## ChatGPT desktop / Work mode

The local plugin package is in `plugins/framefolk`. After installing dependencies and building, run this from the repository root:

```sh
npm run setup:chatgpt
```

The command records this checkout path in the user's Framefolk settings and registers the local plugin marketplace with Codex. Restart the ChatGPT desktop app, open a new local chat, and select or mention `@framefolk`. If it is missing from the plugin directory, confirm that the app opened this machine's local session and that the build completed. The plugin starts the MCP server from this checkout and stores projects in its `.framefolk` folder by default.

This local plugin is for the ChatGPT desktop app's local sessions. It does not make the tools available in ChatGPT web, mobile, or a cloud-only session. Those surfaces need a reachable remote MCP connection; they cannot start a process on this computer. [ChatGPT plugin support and local MCP limits](https://help.openai.com/en/articles/20001256-plugins-in-chatgpt).

## Connect your agent

Configure the host to start this command, replacing `<FRAMEFOLK_REPO>` with the checkout path:

```text
node <FRAMEFOLK_REPO>/dist-server/mcp.js
```

### Codex

Add to `~/.codex/config.toml`:

```toml
[mcp_servers.framefolk]
command = "node"
args = ["<FRAMEFOLK_REPO>/dist-server/mcp.js"]
cwd = "<FRAMEFOLK_REPO>"
```

The Codex desktop app, CLI, and IDE integration share the host's MCP configuration. Restart or reload the host after adding the server. [Codex MCP instructions](https://developers.openai.com/codex/mcp/).

### Claude Code

Run this from the Framefolk checkout:

```sh
claude mcp add --transport stdio framefolk -- node "<FRAMEFOLK_REPO>/dist-server/mcp.js"
```

Check the connection with `claude mcp list` or `/mcp`. [Claude Code MCP instructions](https://code.claude.com/docs/en/mcp).

### OpenCode

Add to `opencode.json` (or `opencode.jsonc`):

```json
{
  "mcp": {
    "servers": {
      "framefolk": {
        "type": "local",
        "command": ["node", "<FRAMEFOLK_REPO>/dist-server/mcp.js"],
        "cwd": "<FRAMEFOLK_REPO>"
      }
    }
  }
}
```

Check the connection with `opencode mcp list`. [OpenCode MCP instructions](https://opencode.ai/docs/mcp-servers/).

## Start the visual studio

In a second terminal, from the same checkout:

```sh
npm run dev
```

The agent and studio must use the same `FRAMEFOLK_WORKSPACE` value to see the same project files. When unset, Framefolk stores projects under `.framefolk` in the process working directory. If the agent starts MCP from a different directory, set `FRAMEFOLK_WORKSPACE` for both processes to the same absolute path.

## Check that it works

Ask the agent to call `project_inspect`. It should return project metadata. `project_create` creates a new project without opening the Studio UI. `asset_preview` can show a small preview; `asset_draw`, `animation_edit`, `timeline_edit`, `project_undo`, and `project_export` can make bounded project changes or exports.

If the agent does not list Framefolk's tools, check that the build succeeded, the configured path is absolute, the host was reloaded, and the studio and MCP process share the same workspace. The host's MCP status command is listed in its section above.

## Notes for the agent performing setup

- Preserve existing agent configuration; add or update only the `framefolk` entry.
- Use the actual absolute checkout path. Do not leave `<FRAMEFOLK_REPO>` in the saved configuration.
- Do not install dependencies globally. `npm install` and the build stay inside the checkout.
- The project files stay on this computer. If the selected AI provider uses a cloud model, prompts and previews sent to that model are governed by that provider's data handling.
- This connection is for hosts that can start a local stdio MCP server. Cloud-only agents without local process access cannot use this connection.
