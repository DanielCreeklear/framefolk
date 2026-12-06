import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ApiError, sendJson } from "./local-service/http.js";
import { initializeWorkspace } from "./local-service/project-workspace.js";
import { handleAnimationRoutes } from "./local-service/routes/animation.js";
import { handleDrawingRoutes } from "./local-service/routes/drawing.js";
import { handleExportRoutes } from "./local-service/routes/exports.js";
import { handleLayerRoutes } from "./local-service/routes/layers.js";
import { handlePaletteCycleRoutes } from "./local-service/routes/palette-cycles.js";
import { handleProjectRoutes } from "./local-service/routes/projects.js";
import { handleTimelineRoutes } from "./local-service/routes/timeline.js";

const PORT = Number(process.env.FRAMEFOLK_PORT ?? 3147);
const staticTypes: Record<string, string> = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
};

const routeHandlers = [
  handleProjectRoutes,
  handleDrawingRoutes,
  handleAnimationRoutes,
  handleLayerRoutes,
  handlePaletteCycleRoutes,
  handleTimelineRoutes,
  handleExportRoutes,
];

async function handleApi(request: http.IncomingMessage, response: http.ServerResponse, url: URL): Promise<void> {
  for (const handleRoute of routeHandlers) {
    if (await handleRoute(request, response, url)) return;
  }
  sendJson(response, { error: "Rota não encontrada." }, 404);
}

async function serveStatic(response: http.ServerResponse, url: URL): Promise<void> {
  const currentDirectory = path.dirname(fileURLToPath(import.meta.url));
  const distDirectory = path.resolve(currentDirectory, "../dist");
  const requestedPath = decodeURIComponent(url.pathname === "/" ? "/index.html" : url.pathname);
  const relativePath = path.normalize(requestedPath).replace(/^([/\\])+/, "");
  const filePath = path.resolve(distDirectory, relativePath);
  const isInsideDist = filePath.startsWith(`${distDirectory}${path.sep}`);

  if (!isInsideDist && filePath !== path.join(distDirectory, "index.html")) {
    response.writeHead(403).end("Forbidden");
    return;
  }

  const fileStat = await stat(filePath).catch(() => null);
  if (!fileStat?.isFile()) {
    response.writeHead(404).end("Not found. Run npm run build first.");
    return;
  }

  response.writeHead(200, { "content-type": staticTypes[path.extname(filePath)] ?? "application/octet-stream" });
  createReadStream(filePath).pipe(response);
}

const server = http.createServer(async (request, response) => {
  const url = new URL(request.url ?? "/", `http://${request.headers.host ?? "127.0.0.1"}`);
  try {
    if (url.pathname.startsWith("/api/")) {
      await handleApi(request, response, url);
      return;
    }

    const currentDirectory = path.dirname(fileURLToPath(import.meta.url));
    const builtIndex = path.resolve(currentDirectory, "../dist/index.html");
    if (await stat(builtIndex).then(() => true).catch(() => false)) {
      await serveStatic(response, url);
      return;
    }
    sendJson(response, { error: "Abra o studio pelo servidor de desenvolvimento." }, 404);
  } catch (error) {
    const issue = error instanceof ApiError ? error : new ApiError(error instanceof Error ? error.message : "Erro interno.", 500);
    sendJson(response, { error: issue.message, code: issue.code }, issue.status);
  }
});

let serviceStart: Promise<void> | null = null;

export function startLocalService(): Promise<void> {
  if (serviceStart) return serviceStart;
  serviceStart = (async () => {
    await initializeWorkspace();
    await new Promise<void>((resolve, reject) => {
      const onError = async (error: NodeJS.ErrnoException) => {
        if (error.code === "EADDRINUSE") {
          try {
            const response = await fetch(`http://127.0.0.1:${PORT}/api/projects`);
            if (response.ok) {
              server.off("error", onError);
              resolve();
              return;
            }
          } catch { /* the occupied port is not a Framefolk service */ }
        }
        reject(error);
      };

      server.on("error", onError);
      server.listen(PORT, "127.0.0.1", () => {
        server.off("error", onError);
        process.stderr.write(`Framefolk local service: http://127.0.0.1:${PORT}\n`);
        resolve();
      });
    });
  })().catch((error) => {
    serviceStart = null;
    throw error;
  });
  return serviceStart;
}
