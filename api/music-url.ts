import type { VercelRequest, VercelResponse } from "@vercel/node";
import { resolveAudioUrl } from "../server/music-url.ts";

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Method Not Allowed" });
  }

  const raw = typeof req.query.url === "string" ? req.query.url : "";
  const upstreamServer = typeof req.query.server === "string" ? req.query.server : "";
  if (!raw) {
    return res.status(400).json({ error: "missing url" });
  }

  try {
    const url = await resolveAudioUrl(raw, upstreamServer);
    // 签名 URL 会轮换，只做短缓存
    res.setHeader("Cache-Control", "public, max-age=30");
    return res.status(200).json({ url });
  } catch (error) {
    console.error("resolve music url failed:", error);
    return res.status(502).json({ error: "resolve failed" });
  }
}
