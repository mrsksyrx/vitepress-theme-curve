import { getClientIp, getKvConfig, type EnvLike } from "../../server/kv.ts";
import { getLikeCount, updateLikeCount } from "../../server/like.ts";

function json(result: Awaited<ReturnType<typeof getLikeCount>>) {
  return new Response(JSON.stringify(result.body), {
    status: result.status,
    headers: { "Content-Type": "application/json", ...(result.headers || {}) },
  });
}

export async function onRequestGet(context: any) {
  const { request, env } = context;
  const kv = getKvConfig((env || {}) as EnvLike);
  const url = new URL(request.url);
  return json(await getLikeCount(kv, url.searchParams.get("id")));
}

export async function onRequestPost(context: any) {
  const { request, env } = context;
  const kv = getKvConfig((env || {}) as EnvLike);

  let body: { id?: unknown; action?: unknown } | undefined;
  try {
    body = await request.json();
  } catch {
    return new Response(JSON.stringify({ error: "invalid body" }), {
      status: 400,
      headers: { "Content-Type": "application/json" },
    });
  }

  const ip = getClientIp(request.headers.get("x-forwarded-for"), request.headers.get("x-real-ip"));
  return json(await updateLikeCount(kv, body, ip));
}
