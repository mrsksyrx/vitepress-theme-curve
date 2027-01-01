import { resolveAudioUrl } from "../../server/music-url.ts";

export async function onRequestGet(context: any) {
  const { request } = context;
  const url = new URL(request.url);
  const raw = url.searchParams.get("url") || "";
  const upstreamServer = url.searchParams.get("server") || "";

  const headers = {
    "Content-Type": "application/json",
    "Cache-Control": "public, max-age=30",
    "Access-Control-Allow-Origin": "*",
  };

  if (!raw) {
    return new Response(JSON.stringify({ error: "missing url" }), { status: 400, headers });
  }

  try {
    const resolved = await resolveAudioUrl(raw, upstreamServer);
    return new Response(JSON.stringify({ url: resolved }), { status: 200, headers });
  } catch (error) {
    console.error("resolve music url failed:", error);
    return new Response(JSON.stringify({ error: "resolve failed" }), { status: 502, headers });
  }
}
