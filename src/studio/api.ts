import type { ProjectSummary } from "../core/types.js";

export interface ProjectListItem {
  id: string;
  name: string;
  revision: number;
}

interface ApiResponse {
  project?: ProjectSummary;
  projects?: ProjectListItem[];
  activeProjectId?: string | null;
  selectedFrameId?: string;
  changedPixels?: number;
  assetId?: string;
  error?: string;
  review?: unknown;
  path?: string;
  frameCount?: number;
}

export async function api<T extends ApiResponse>(route: string, options?: RequestInit): Promise<T> {
  const response = await fetch(route, {
    ...options,
    headers: { "content-type": "application/json", ...options?.headers },
  });
  const data = await response.json() as T;
  if (!response.ok) throw new Error(data.error ?? `Falha ao acessar Framefolk (${response.status}).`);
  return data;
}

export async function pngFileToBase64(file: File): Promise<string> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let binary = "";
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize));
  }
  return btoa(binary);
}
