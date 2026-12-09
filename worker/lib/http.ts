import type { Context } from "hono";
import type { z } from "zod";

export class HttpError extends Error {
  constructor(
    readonly status: 400 | 401 | 404 | 409 | 422,
    readonly code: string,
    message: string,
    readonly fields?: Record<string, string>,
  ) {
    super(message);
  }
}

export const notFound = (what = "Recurso") => new HttpError(404, "not_found", `${what} não encontrado`);
export const conflict = (message: string) => new HttpError(409, "conflict", message);

/** Lê o JSON do corpo e valida com Zod; erro 400 com mensagens por campo. */
export async function parseBody<S extends z.ZodType>(c: Context, schema: S): Promise<z.output<S>> {
  const raw = await c.req.json().catch(() => {
    throw new HttpError(400, "invalid_json", "Corpo da requisição não é um JSON válido");
  });
  const result = schema.safeParse(raw);
  if (!result.success) {
    const fields: Record<string, string> = {};
    for (const issue of result.error.issues) {
      const key = issue.path.join(".") || "_";
      fields[key] ??= issue.message;
    }
    throw new HttpError(400, "validation", "Dados inválidos", fields);
  }
  return result.data;
}

/** Garante que o PATCH tem ao menos um campo. */
export function ensureNotEmpty(data: object) {
  if (Object.values(data).every((v) => v === undefined)) {
    throw new HttpError(400, "validation", "Nada para atualizar");
  }
}
