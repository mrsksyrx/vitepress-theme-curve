import { getClientIp, getKvConfig, type EnvLike } from "../../server/kv.ts";
import { recordVisit } from "../../server/visit.ts";

function json(result: Awaited<ReturnType<typeof recordVisit>>) {
  return new Response(JSON.stringify(result.body), {
    status: result.status,
    headers: { "Content-Type": "application/json", ...(result.headers || {}) },
  });
}

export async function onRequestGet(context: any) {
  const { request, env } = context;
  const kv = getKvConfig((env || {}) as EnvLike);
  const url = new URL(request.url);
  const ip = getClientIp(request.headers.get("x-forwarded-for"), request.headers.get("x-real-ip"));
  return json(await recordVisit(kv, request.headers.get("cookie"), url.searchParams.get("p"), ip));
}

// 非 GET 直接 405：本端点只有「写入 + 读取」一种语义
export async function onRequest() {
  return new Response(JSON.stringify({ error: "method not allowed" }), {
    status: 405,
    headers: { "Content-Type": "application/json", Allow: "GET" },
  });
}
