import type { VercelRequest, VercelResponse } from "@vercel/node";
import { fetchSiteStatus } from "../server/status.ts";

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const apiToken = process.env.BETTER_STACK_API_TOKEN;
  res.setHeader("Cache-Control", "s-maxage=60, stale-while-revalidate=30");

  const rawUrl = typeof req.query.url === "string" ? req.query.url : "";
  const body = await fetchSiteStatus(apiToken, rawUrl);
  return res.status(200).json(body);
}
