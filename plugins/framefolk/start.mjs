import { access, readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const pluginDirectory = path.dirname(fileURLToPath(import.meta.url));
const settingsPath = process.platform === "win32"
  ? path.join(process.env.APPDATA ?? path.join(os.homedir(), "AppData", "Roaming"), "Framefolk", "install.json")
  : path.join(process.env.XDG_CONFIG_HOME ?? path.join(os.homedir(), ".config"), "framefolk", "install.json");
const settings = await readFile(settingsPath, "utf8")
  .then((value) => JSON.parse(value))
  .catch(() => ({}));
const candidates = [process.env.FRAMEFOLK_REPO, settings.repositoryDirectory, path.resolve(pluginDirectory, "../..")];

let repositoryDirectory = "";
for (const candidate of candidates) {
  if (!candidate) continue;
  try {
    await access(path.join(candidate, "dist-server", "mcp.js"));
    repositoryDirectory = candidate;
    break;
  } catch { /* try the next known repository location */ }
}

if (!repositoryDirectory) {
  console.error("Framefolk has not been built. Run npm install, npm run build, and npm run setup:chatgpt in the Framefolk checkout.");
  process.exit(1);
}

process.chdir(repositoryDirectory);
process.env.FRAMEFOLK_WORKSPACE ??= settings.workspaceDirectory ?? path.join(repositoryDirectory, ".framefolk");

await import(pathToFileURL(path.join(repositoryDirectory, "dist-server", "mcp.js")).href);
