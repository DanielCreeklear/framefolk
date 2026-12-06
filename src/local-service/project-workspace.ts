import { randomUUID } from "node:crypto";
import { mkdir, readdir } from "node:fs/promises";
import path from "node:path";
import { applyTransaction, undoTransaction } from "../core/transactions.js";
import {
  createBlankPng,
  createManifest,
  createProjectFiles,
  readManifest,
  readFrame,
  summarizeProject,
  validateDimensions,
} from "../core/project.js";
import type { AnimationFrame, PixelAsset, ProjectManifest } from "../core/types.js";
import { fail } from "./http.js";

const workspaceRoot = path.resolve(process.env.FRAMEFOLK_WORKSPACE ?? ".framefolk");
export const projectsRoot = path.join(workspaceRoot, "projects");
export const MAX_ANIMATION_FRAMES = 120;

let activeProjectId: string | null = null;
let mutationQueue: Promise<void> = Promise.resolve();

export function getActiveProjectId(): string | null {
  return activeProjectId;
}

export function projectDirectory(projectId: string): string {
  if (!/^[0-9a-f-]{36}$/i.test(projectId)) throw fail("Projeto inválido.");
  return path.join(projectsRoot, `${projectId}.framefolk`);
}

export async function loadProject(projectId = activeProjectId): Promise<{
  directory: string;
  manifest: ProjectManifest;
}> {
  if (!projectId) throw fail("Nenhum projeto está aberto.", 404, "NO_PROJECT");
  const directory = projectDirectory(projectId);
  const manifest = await readManifest(directory);
  return { directory, manifest };
}

export async function openProject(projectId: string): Promise<ProjectManifest> {
  const { manifest } = await loadProject(projectId);
  activeProjectId = manifest.id;
  return manifest;
}

export function defaultAsset(manifest: ProjectManifest): PixelAsset {
  const asset = manifest.assets.find((item) => item.kind === "animation");
  if (!asset) throw fail("O projeto não tem uma animação aberta.", 404);
  return asset;
}

export function findFrame(asset: PixelAsset, frameId: string): AnimationFrame {
  const frame = asset.frames.find((item) => item.id === frameId);
  if (!frame) throw fail("O frame não existe neste projeto.", 404);
  return frame;
}

export async function createNewProject(name: string, width: number, height: number, png?: Buffer): Promise<ProjectManifest> {
  validateDimensions(width, height);
  const { manifest, framePath } = createManifest(name, width, height);
  const directory = projectDirectory(manifest.id);
  await mkdir(directory, { recursive: true });
  await createProjectFiles(directory, manifest, framePath, png ?? createBlankPng(width, height));
  activeProjectId = manifest.id;
  return manifest;
}

export async function listProjects(): Promise<Array<{ id: string; name: string; revision: number }>> {
  await mkdir(projectsRoot, { recursive: true });
  const entries = await readdir(projectsRoot, { withFileTypes: true });
  const projects = await Promise.all(entries
    .filter((entry) => entry.isDirectory() && entry.name.endsWith(".framefolk"))
    .map(async (entry) => {
      try {
        const manifest = await readManifest(path.join(projectsRoot, entry.name));
        return { id: manifest.id, name: manifest.name, revision: manifest.revision };
      } catch {
        return null;
      }
    }));
  return projects.filter((project): project is NonNullable<typeof project> => project !== null);
}

type FileChange = { path: string; content: Buffer | null };
type MutationResult = { changes: FileChange[]; result?: unknown };

function serializeMutation<T>(action: () => Promise<T>): Promise<T> {
  const result = mutationQueue.then(action);
  mutationQueue = result.then(() => undefined, () => undefined);
  return result;
}

function resultFields(result: unknown): Record<string, unknown> {
  return result && typeof result === "object" ? result as Record<string, unknown> : {};
}

export async function mutateFrame(
  projectId: string,
  frameId: string,
  baseRevision: number,
  mutate: (manifest: ProjectManifest, directory: string, asset: PixelAsset, frame: AnimationFrame) => Promise<MutationResult>,
  assetId?: string,
): Promise<unknown> {
  return serializeMutation(async () => {
    const { directory, manifest } = await loadProject(projectId);
    if (manifest.revision !== baseRevision) throw fail("O projeto mudou desde a última leitura. Atualize e tente novamente.", 409, "REVISION_CONFLICT");
    const asset = assetId ? manifest.assets.find((item) => item.id === assetId) : defaultAsset(manifest);
    if (!asset) throw fail("O asset não existe neste projeto.", 404);
    const frame = findFrame(asset, frameId);
    const beforeMutation = JSON.stringify(manifest);
    const manifestBefore = structuredClone(manifest);
    const { changes, result } = await mutate(manifest, directory, asset, frame);
    if (changes.length === 0 && JSON.stringify(manifest) === beforeMutation) {
      return { project: summarizeProject(manifest), ...resultFields(result) };
    }
    const project = await applyTransaction(directory, manifest, changes, manifestBefore);
    return { project, ...resultFields(result) };
  });
}

export async function mutateProject(
  projectId: string,
  baseRevision: number,
  mutate: (manifest: ProjectManifest, directory: string) => Promise<MutationResult>,
): Promise<unknown> {
  return serializeMutation(async () => {
    const { directory, manifest } = await loadProject(projectId);
    if (manifest.revision !== baseRevision) throw fail("O projeto mudou desde a última leitura. Atualize e tente novamente.", 409, "REVISION_CONFLICT");
    const beforeMutation = JSON.stringify(manifest);
    const manifestBefore = structuredClone(manifest);
    const { changes, result } = await mutate(manifest, directory);
    if (changes.length === 0 && JSON.stringify(manifest) === beforeMutation) {
      return { project: summarizeProject(manifest), ...resultFields(result) };
    }
    const project = await applyTransaction(directory, manifest, changes, manifestBefore);
    return { project, ...resultFields(result) };
  });
}

export async function undoProject(projectId: string, baseRevision: number) {
  return serializeMutation(async () => {
    const { directory } = await loadProject(projectId);
    return undoTransaction(directory, baseRevision);
  });
}

export async function initializeWorkspace(): Promise<void> {
  await mkdir(projectsRoot, { recursive: true });
  const projects = await listProjects();
  if (projects.length > 0) activeProjectId = projects[0].id;
  else await createNewProject("My first artwork", 32, 32);
}
