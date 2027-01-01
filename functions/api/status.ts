import { fetchSiteStatus } from "../../server/status.ts";

export async function onRequestGet(context: any) {
  const { request, env } = context;
  const url = new URL(request.url);
  const body = await fetchSiteStatus(
    env?.BETTER_STACK_API_TOKEN,
    url.searchParams.get("url") || "",
  );

  return new Response(JSON.stringify(body), {
    status: 200,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "s-maxage=60, stale-while-revalidate=30",
    },
  });
}
