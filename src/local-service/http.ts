import type http from "node:http";

const MAX_REQUEST_BYTES = 8 * 1024 * 1024;

export class ApiError extends Error {
  constructor(message: string, public status = 400, public code?: string) {
    super(message);
    this.name = "ApiError";
  }
}

export function fail(message: string, status = 400, code?: string): ApiError {
  return new ApiError(message, status, code);
}

export function sendJson(response: http.ServerResponse, value: unknown, status = 200): void {
  response.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
  });
  response.end(JSON.stringify(value));
}

export async function readJson(request: http.IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  let size = 0;

  for await (const chunk of request) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += buffer.length;
    if (size > MAX_REQUEST_BYTES) throw fail("O arquivo excede o limite de envio de 8 MB.", 413);
    chunks.push(buffer);
  }

  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8")) as Record<string, unknown>;
  } catch {
    throw fail("A solicitação não contém JSON válido.");
  }
}
