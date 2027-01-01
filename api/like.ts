import type { VercelRequest, VercelResponse } from "@vercel/node";
import { getClientIp, getKvConfig, type EnvLike } from "../server/kv.ts";
import { getLikeCount, updateLikeCount } from "../server/like.ts";

type LikeBody = { id?: unknown; action?: unknown } | undefined;

function firstHeaderValue(value: string | string[] | undefined): string | null {
  return Array.isArray(value) ? value[0] : (value ?? null);
}

function send(res: VercelResponse, result: Awaited<ReturnType<typeof getLikeCount>>) {
  if (result.headers) {
    for (const [name, value] of Object.entries(result.headers)) res.setHeader(name, value);
  }
  return res.status(result.status).json(result.body);
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const kv = getKvConfig(process.env as EnvLike);

  if (req.method === "GET") {
    const { id } = req.query;
    return send(res, await getLikeCount(kv, id));
  }

  if (req.method === "POST") {
    const ip = getClientIp(
      firstHeaderValue(req.headers["x-forwarded-for"]),
      firstHeaderValue(req.headers["x-real-ip"]),
    );
    return send(res, await updateLikeCount(kv, req.body as LikeBody, ip));
  }

  res.setHeader("Allow", "GET, POST");
  return res.status(405).json({ error: "method not allowed" });
}
