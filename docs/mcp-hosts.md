# Connect an MCP host

Framefolk's MCP server uses stdio and starts the local project service itself. It binds the service to `127.0.0.1`; it does not expose a network listener. The host and the Framefolk studio must use the same `FRAMEFOLK_WORKSPACE` directory to see the same project files.

## Prepare Framefolk

From a terminal in the Framefolk checkout:

```sh
npm install
npm run build
```

The MCP entry point is `dist-server/mcp.js`. Use absolute paths in host configuration. Replace `<FRAMEFOLK_REPO>` with the absolute path to this checkout. The path may contain spaces when each config field is passed as a separate argument.

To choose where projects are stored, set `FRAMEFOLK_WORKSPACE` in both the MCP process environment and the terminal that starts the studio. If it is unset, Framefolk uses `.framefolk` under the process working directory.

## ChatGPT desktop local plugin

ChatGPT Desktop runs Framefolk from its local plugin catalog rather than from a plain MCP server entry. After installing dependencies and building, run `npm run setup:chatgpt` from the repository root. Restart the ChatGPT desktop app, then enable or mention `@framefolk` in a local chat. The plugin starts the MCP server from this checkout and shares its `.framefolk` workspace with the studio.

This path is for ChatGPT Desktop local sessions. ChatGPT web and mobile cannot start this local process; they need a remote MCP connection. See [Install Framefolk for an AI agent](../INSTALL_FOR_AGENTS.md) for the full setup and limitations.

## Codex

Add this to `~/.codex/config.toml`:

```toml
[mcp_servers.framefolk]
command = "node"
args = ["<FRAMEFOLK_REPO>/dist-server/mcp.js"]
cwd = "<FRAMEFOLK_REPO>"
```

Restart or reload Codex after changing the config. Codex's MCP configuration is shared by the CLI and editor integration. See the [Codex MCP setup](https://developers.openai.com/learn/docs-mcp).

## Claude Code

Run this command, substituting the absolute path to the built entry point:

```sh
claude mcp add --transport stdio framefolk -- node "<FRAMEFOLK_REPO>/dist-server/mcp.js"
```

Claude Code starts the process from its current workspace. Set `FRAMEFOLK_WORKSPACE` in the environment before launching Claude Code if you want its project data in a specific location. See [Claude Code MCP setup](https://code.claude.com/docs/en/mcp).

## OpenCode

Add a local MCP server entry to `opencode.json`:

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

Configure `FRAMEFOLK_WORKSPACE` in OpenCode's environment if it should differ from `.framefolk` under the working directory. See [OpenCode MCP setup](https://opencode.ai/docs/mcp-servers/).

## Studio and MCP workspace

Start the local studio in the Framefolk checkout:

```sh
npm run dev
```

Set the same `FRAMEFOLK_WORKSPACE` value for this command and the MCP process. Keep both processes on the same machine and workspace while editing. The first project is created locally; later projects and assets stay in that workspace.

