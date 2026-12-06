import { randomUUID } from "node:crypto";
import type http from "node:http";
import type { PaletteCycle } from "../../core/types.js";
import { fail, readJson, sendJson } from "../http.js";
import { mutateFrame } from "../project-workspace.js";

export async function handlePaletteCycleRoutes(
  request: http.IncomingMessage,
  response: http.ServerResponse,
  url: URL,
): Promise<boolean> {
  if (request.method !== "POST") return false;

  if (url.pathname === "/api/palette-cycle/add") {
    const body = await readJson(request);
    const colors = Array.isArray(body.colors) ? body.colors.map(String) : [];
    if (colors.length < 2 || colors.length > 16 || colors.some((color) => !/^#[0-9a-f]{6}$/i.test(color))) {
      throw fail("Um ciclo precisa de 2 a 16 cores hexadecimais.");
    }
    const normalized = colors.map((color) => color.toLowerCase());
    if (new Set(normalized).size !== normalized.length) throw fail("As cores de um ciclo precisam ser diferentes.");
    const stepTicks = Number(body.stepTicks);
    if (!Number.isInteger(stepTicks) || stepTicks < 1 || stepTicks > 1200) throw fail("O intervalo do ciclo precisa ficar entre 1 e 1200 ticks.");
    const direction = body.direction === "reverse" ? "reverse" : "forward";
    const name = String(body.name ?? "Color cycle").trim().slice(0, 40) || "Color cycle";

    const result = await mutateFrame(
      String(body.projectId ?? ""), String(body.frameId ?? ""), Number(body.baseRevision),
      async (_manifest, _directory, asset) => {
        const existingColors = new Set((asset.paletteCycles ?? []).flatMap((cycle) => cycle.colors.map((color) => color.toLowerCase())));
        if (normalized.some((color) => existingColors.has(color))) throw fail("Uma cor não pode participar de mais de um ciclo neste asset.");
        const cycle: PaletteCycle = { id: randomUUID(), name, colors, stepTicks, direction };
        asset.paletteCycles = [...(asset.paletteCycles ?? []), cycle];
        return { changes: [], result: { cycleId: cycle.id } };
      },
      typeof body.assetId === "string" ? body.assetId : undefined,
    );
    sendJson(response, result);
    return true;
  }

  if (url.pathname === "/api/palette-cycle/delete") {
    const body = await readJson(request);
    const result = await mutateFrame(
      String(body.projectId ?? ""), String(body.frameId ?? ""), Number(body.baseRevision),
      async (_manifest, _directory, asset) => {
        const cycles = asset.paletteCycles ?? [];
        const remaining = cycles.filter((cycle) => cycle.id !== body.cycleId);
        if (cycles.length === remaining.length) throw fail("O ciclo de cores não foi encontrado.", 404);
        asset.paletteCycles = remaining;
        return { changes: [] };
      },
      typeof body.assetId === "string" ? body.assetId : undefined,
    );
    sendJson(response, result);
    return true;
  }

  return false;
}
