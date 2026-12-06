import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import type http from "node:http";
import path from "node:path";
import { PNG } from "pngjs";
import { createSpriteSheet, createSpriteSheetMetadata } from "../../core/sprite-sheet.js";
import { decodePng, readManifest } from "../../core/project.js";
import { readCompositedFrame } from "../../core/layers.js";
import { fail, readJson, sendJson } from "../http.js";
import { defaultAsset, findFrame, loadProject, projectDirectory } from "../project-workspace.js";

async function readAssetFrames(directory: string, asset: ReturnType<typeof defaultAsset>): Promise<PNG[]> {
  return Promise.all(asset.frames.map(async (frame) => decodePng(await readCompositedFrame(directory, asset, frame))));
}

function download(response: http.ServerResponse, contentType: string, filename: string, content: Buffer): void {
  response.writeHead(200, {
    "content-type": contentType,
    "content-disposition": `attachment; filename="${encodeURIComponent(filename)}"`,
  });
  response.end(content);
}

export async function handleExportRoutes(
  request: http.IncomingMessage,
  response: http.ServerResponse,
  url: URL,
): Promise<boolean> {
  const { method } = request;
  const route = url.pathname;

  if (method === "GET" && route === "/api/export/frame.png") {
    const { directory, manifest } = await loadProject(url.searchParams.get("projectId") ?? undefined);
    const requestedAssetId = url.searchParams.get("assetId");
    const asset = requestedAssetId ? manifest.assets.find((item) => item.id === requestedAssetId) : defaultAsset(manifest);
    if (!asset) throw fail("O asset não existe neste projeto.", 404);
    const frame = findFrame(asset, url.searchParams.get("frameId") ?? asset.frames[0].id);
    const index = asset.frames.findIndex((item) => item.id === frame.id) + 1;
    download(response, "image/png", `${asset.name}-${index}.png`, await readCompositedFrame(directory, asset, frame));
    return true;
  }

  if (method === "GET" && route === "/api/export/sprite-sheet.png") {
    const { directory, manifest } = await loadProject(url.searchParams.get("projectId") ?? undefined);
    const requestedAssetId = url.searchParams.get("assetId");
    const asset = requestedAssetId ? manifest.assets.find((item) => item.id === requestedAssetId) : defaultAsset(manifest);
    if (!asset) throw fail("O asset não existe neste projeto.", 404);
    const sheet = createSpriteSheet(asset, await readAssetFrames(directory, asset));
    download(response, "image/png", `${asset.name}-sheet.png`, PNG.sync.write(sheet));
    return true;
  }

  if (method === "GET" && route === "/api/export/sprite-sheet.json") {
    const { manifest } = await loadProject(url.searchParams.get("projectId") ?? undefined);
    const requestedAssetId = url.searchParams.get("assetId");
    const asset = requestedAssetId ? manifest.assets.find((item) => item.id === requestedAssetId) : defaultAsset(manifest);
    if (!asset) throw fail("O asset não existe neste projeto.", 404);
    const metadata = createSpriteSheetMetadata(manifest, asset);
    const json = Buffer.from(JSON.stringify(metadata, null, 2), "utf8");
    download(response, "application/json; charset=utf-8", `${asset.name}-sheet.json`, json);
    return true;
  }

  if (method === "POST" && route === "/api/export/save") {
    const body = await readJson(request);
    const directory = projectDirectory(String(body.projectId ?? ""));
    const manifest = await readManifest(directory);
    const asset = manifest.assets.find((item) => item.id === body.assetId) ?? defaultAsset(manifest);
    const target = String(body.target ?? "");
    const name = asset.name.replace(/[^\p{L}\p{N}-]+/gu, "-").replace(/^-|-$/g, "") || "sprite";
    const exportDirectory = path.join(directory, "exports");
    await mkdir(exportDirectory, { recursive: true });

    let extension: string;
    let output: Buffer;
    if (target === "frame") {
      const frame = findFrame(asset, String(body.frameId ?? asset.frames[0].id));
      const index = asset.frames.findIndex((item) => item.id === frame.id) + 1;
      extension = "png";
      output = await readCompositedFrame(directory, asset, frame);
      const filename = `${name}-${index}-${randomUUID().slice(0, 8)}.${extension}`;
      const outputPath = path.join(exportDirectory, filename);
      await writeFile(outputPath, output);
      sendJson(response, { path: outputPath, filename, format: target, bytes: output.length });
      return true;
    }

    if (target === "spriteSheet") {
      const sheet = createSpriteSheet(asset, await readAssetFrames(directory, asset));
      extension = "png";
      output = PNG.sync.write(sheet);
    } else if (target === "metadata") {
      const metadata = createSpriteSheetMetadata(manifest, asset);
      extension = "json";
      output = Buffer.from(`${JSON.stringify(metadata, null, 2)}\n`, "utf8");
    } else {
      throw fail("Escolha frame, spriteSheet ou metadata para exportar.");
    }

    const filename = `${name}-sheet-${randomUUID().slice(0, 8)}.${extension}`;
    const outputPath = path.join(exportDirectory, filename);
    await writeFile(outputPath, output);
    sendJson(response, { path: outputPath, filename, format: target, bytes: output.length });
    return true;
  }

  return false;
}
