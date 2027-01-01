import type { VercelRequest, VercelResponse } from "@vercel/node";
import { getClientIp, getKvConfig, type EnvLike } from "../server/kv.ts";
import { recordVisit } from "../server/visit.ts";

function firstHeaderValue(value: string | string[] | undefined): string | null {
  return Array.isArray(value) ? value[0] : (value ?? null);
}

function send(res: VercelResponse, result: Awaited<ReturnType<typeof recordVisit>>) {
  if (result.headers) {
    for (const [name, value] of Object.entries(result.headers)) res.setHeader(name, value);
  }
  return res.status(result.status).json(result.body);
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "method not allowed" });
  }

  const kv = getKvConfig(process.env as EnvLike);
  const ip = getClientIp(
    firstHeaderValue(req.headers["x-forwarded-for"]),
    firstHeaderValue(req.headers["x-real-ip"]),
  );
  const cookieHeader = typeof req.headers.cookie === "string" ? req.headers.cookie : undefined;
  return send(res, await recordVisit(kv, cookieHeader, req.query.p, ip));
}
