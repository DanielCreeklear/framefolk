import { randomUUID } from "node:crypto";
import type http from "node:http";
import { PNG } from "pngjs";
import { decodePng, readFrame, summarizeProject } from "../../core/project.js";
import { defaultAsset, createNewProject, findFrame, getActiveProjectId, listProjects, loadProject, mutateProject, openProject } from "../project-workspace.js";
import { fail, readJson, sendJson } from "../http.js";

export async function handleProjectRoutes(
  request: http.IncomingMessage,
  response: http.ServerResponse,
  url: URL,
): Promise<boolean> {
  const { method } = request;
  const route = url.pathname;

  if (method === "GET" && route === "/api/projects") {
    sendJson(response, { projects: await listProjects(), activeProjectId: getActiveProjectId() });
    return true;
  }

  if (method === "POST" && route === "/api/project/new") {
    const body = await readJson(request);
    const manifest = await createNewProject(
      String(body.name ?? "Untitled project"),
      Number(body.width ?? 32),
      Number(body.height ?? 32),
    );
    sendJson(response, { project: summarizeProject(manifest) }, 201);
    return true;
  }

  if (method === "POST" && route === "/api/project/import") {
    const body = await readJson(request);
    if (typeof body.pngBase64 !== "string") throw fail("O PNG não foi recebido.");
    const image = decodePng(Buffer.from(body.pngBase64, "base64"));
    const name = String(body.name ?? "Imported sprite").replace(/\.png$/i, "");
    const manifest = await createNewProject(name, image.width, image.height, PNG.sync.write(image));
    sendJson(response, { project: summarizeProject(manifest) }, 201);
    return true;
  }

  if (method === "POST" && route === "/api/asset/import") {
    const body = await readJson(request);
    if (typeof body.pngBase64 !== "string") throw fail("O PNG não foi recebido.");
    const image = decodePng(Buffer.from(body.pngBase64, "base64"));
    const result = await mutateProject(String(body.projectId ?? ""), Number(body.baseRevision), async (manifest) => {
      const assetId = randomUUID();
      const frameId = randomUUID();
      const framePath = `assets/sprites/${assetId}/${frameId}.png`;
      manifest.assets.push({
        id: assetId,
        kind: "sprite",
        name: String(body.name ?? "Imported art").replace(/\.png$/i, ""),
        width: image.width,
        height: image.height,
        frames: [{ id: frameId, file: framePath, durationTicks: 120 }],
      });
      return { changes: [{ path: framePath, content: PNG.sync.write(image) }], result: { assetId } };
    });
    sendJson(response, result);
    return true;
  }

  if (method === "POST" && route === "/api/project/open") {
    const body = await readJson(request);
    const manifest = await openProject(String(body.projectId ?? ""));
    sendJson(response, { project: summarizeProject(manifest) });
    return true;
  }

  if (method === "GET" && route === "/api/project") {
    const { manifest } = await loadProject();
    sendJson(response, { project: summarizeProject(manifest) });
    return true;
  }

  if (method === "GET" && route === "/api/frame.png") {
    const requestedProjectId = url.searchParams.get("projectId") ?? undefined;
    const { directory, manifest } = await loadProject(requestedProjectId);
    const requestedAssetId = url.searchParams.get("assetId");
    const asset = requestedAssetId
      ? manifest.assets.find((item) => item.id === requestedAssetId)
      : defaultAsset(manifest);
    if (!asset) throw fail("O asset não existe neste projeto.", 404);
    const frame = findFrame(asset, url.searchParams.get("frameId") ?? asset.frames[0].id);
    const png = await readFrame(directory, frame.file);
    response.writeHead(200, { "content-type": "image/png", "cache-control": "no-store" });
    response.end(png);
    return true;
  }

  return false;
}
