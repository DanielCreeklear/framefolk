import { access, mkdir, writeFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
const repositoryDirectory = path.resolve(scriptDirectory, "..");
const builtServer = path.join(repositoryDirectory, "dist-server", "mcp.js");

try {
  await access(builtServer);
} catch {
  console.error("Framefolk ainda não foi compilado. Execute npm install e npm run build primeiro.");
  process.exit(1);
}

const configDirectory = process.platform === "win32"
  ? path.join(process.env.APPDATA ?? path.join(os.homedir(), "AppData", "Roaming"), "Framefolk")
  : path.join(process.env.XDG_CONFIG_HOME ?? path.join(os.homedir(), ".config"), "framefolk");
const configPath = path.join(configDirectory, "install.json");

await mkdir(configDirectory, { recursive: true });
await writeFile(configPath, `${JSON.stringify({
  repositoryDirectory,
  workspaceDirectory: path.join(repositoryDirectory, ".framefolk"),
}, null, 2)}\n`, "utf8");

function runCodex(args) {
  const result = spawnSync("codex", args, { cwd: repositoryDirectory, stdio: "inherit" });
  if (result.error) {
    console.error("Não encontrei o comando codex. Instale o Codex CLI ou adicione o marketplace pelo ChatGPT desktop.");
    process.exit(1);
  }
  if (result.status !== 0) process.exit(result.status ?? 1);
}

runCodex(["plugin", "marketplace", "add", repositoryDirectory]);
runCodex(["plugin", "add", "framefolk@framefolk-local"]);

console.log("Framefolk foi instalado no catálogo local de plugins.");
console.log("Reinicie o ChatGPT desktop e habilite @framefolk em um chat local.");
