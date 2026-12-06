import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { readManifest, summarizeProject, writeJsonAtomic } from "./project.js";
import type { ProjectManifest, ProjectSummary } from "./types.js";

interface FileChange {
  path: string;
  content: Buffer | null;
}

interface UndoEntry {
  manifestBefore: ProjectManifest;
  filesBefore: Map<string, Buffer | null>;
}

const undoHistory = new Map<string, UndoEntry[]>();

async function writeBufferAtomic(filePath: string, content: Buffer): Promise<void> {
  await mkdir(path.dirname(filePath), { recursive: true });
  const temporaryPath = `${filePath}.${randomUUID()}.tmp`;
  await writeFile(temporaryPath, content);
  await rename(temporaryPath, filePath);
}

function safeAssetPath(projectDirectory: string, relativePath: string): string {
  if (path.isAbsolute(relativePath) || relativePath.split(/[\\/]/).includes("..")) {
    throw new Error("O caminho do asset não é permitido.");
  }
  return path.join(projectDirectory, relativePath);
}

export async function applyTransaction(
  projectDirectory: string,
  manifest: ProjectManifest,
  changes: FileChange[],
  manifestBefore: ProjectManifest = structuredClone(manifest),
): Promise<ProjectSummary> {
  manifestBefore = structuredClone(manifestBefore);
  const filesBefore = new Map<string, Buffer | null>();
  const manifestPath = path.join(projectDirectory, "framefolk.json");
  for (const change of changes) {
    const absolutePath = safeAssetPath(projectDirectory, change.path);
    filesBefore.set(change.path, await readFile(absolutePath).catch(() => null));
  }

  const nextManifest = structuredClone(manifest);
  nextManifest.revision += 1;
  const written: string[] = [];
  try {
    for (const change of changes) {
      const absolutePath = safeAssetPath(projectDirectory, change.path);
      if (change.content === null) {
        await unlink(absolutePath).catch((error: NodeJS.ErrnoException) => {
          if (error.code !== "ENOENT") throw error;
        });
      } else {
        await writeBufferAtomic(absolutePath, change.content);
      }
      written.push(change.path);
    }
    await writeJsonAtomic(manifestPath, nextManifest);
  } catch (error) {
    for (const relativePath of written.reverse()) {
      const previous = filesBefore.get(relativePath);
      const absolutePath = safeAssetPath(projectDirectory, relativePath);
      if (previous) await writeBufferAtomic(absolutePath, previous);
      else await unlink(absolutePath).catch(() => undefined);
    }
    throw error;
  }

  manifest.revision = nextManifest.revision;
  manifest.assets = nextManifest.assets;
  manifest.timeline = nextManifest.timeline;
  const history = undoHistory.get(manifest.id) ?? [];
  history.push({ manifestBefore, filesBefore });
  if (history.length > 50) history.shift();
  undoHistory.set(manifest.id, history);
  return summarizeProject(manifest);
}

export async function undoTransaction(projectDirectory: string, expectedRevision?: number): Promise<ProjectSummary> {
  const current = await readManifest(projectDirectory);
  if (expectedRevision !== undefined && current.revision !== expectedRevision) {
    throw new Error("O projeto mudou desde a última leitura. Atualize e tente novamente.");
  }
  const history = undoHistory.get(current.id) ?? [];
  const entry = history.pop();
  if (!entry) throw new Error("Não há alterações para desfazer nesta sessão.");

  const restored = structuredClone(entry.manifestBefore);
  restored.revision = current.revision + 1;
  const manifestPath = path.join(projectDirectory, "framefolk.json");
  const changedFiles = [...entry.filesBefore.entries()];
  const rollback: Map<string, Buffer | null> = new Map();
  for (const [relativePath] of changedFiles) {
    rollback.set(relativePath, await readFile(safeAssetPath(projectDirectory, relativePath)).catch(() => null));
  }

  const written: string[] = [];
  try {
    for (const [relativePath, content] of changedFiles) {
      const absolutePath = safeAssetPath(projectDirectory, relativePath);
      if (content === null) await unlink(absolutePath).catch(() => undefined);
      else await writeBufferAtomic(absolutePath, content);
      written.push(relativePath);
    }
    await writeJsonAtomic(manifestPath, restored);
  } catch (error) {
    for (const relativePath of written.reverse()) {
      const previous = rollback.get(relativePath);
      const absolutePath = safeAssetPath(projectDirectory, relativePath);
      if (previous) await writeBufferAtomic(absolutePath, previous);
      else await unlink(absolutePath).catch(() => undefined);
    }
    history.push(entry);
    throw error;
  }
  return summarizeProject(restored);
}
