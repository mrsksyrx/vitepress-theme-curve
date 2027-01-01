import { checkRateLimit, kvCommand, type KvConfig } from "./kv.ts";

export type LikeAction = "inc" | "dec";

export type LikeResult = {
  status: number;
  body: Record<string, unknown>;
  headers?: Record<string, string>;
};

// 文章 id（page.relativePath）：仅拒绝控制字符（KV 键任意字符串皆可，限流已兜住滥用）
const MAX_ID_LENGTH = 300;

export function isValidLikeId(id: unknown): id is string {
  return (
    typeof id === "string" &&
    id.length > 0 &&
    id.length <= MAX_ID_LENGTH &&
    // eslint-disable-next-line no-control-regex
    !/[\u0000-\u001f\u007f]/.test(id)
  );
}

export async function getLikeCount(kv: KvConfig | null, rawId: unknown): Promise<LikeResult> {
  // 未配置 KV：与 status 的 "unknown" 同一降级哲学，返回 200 + count: null
  if (!kv) return { status: 200, body: { count: null } };

  if (!isValidLikeId(rawId)) {
    return { status: 400, body: { error: "invalid id" } };
  }

  try {
    const result = await kvCommand(kv, ["GET", `like:${rawId}`]);
    const n = Number(result);
    return {
      status: 200,
      body: { count: result === null || !Number.isFinite(n) ? 0 : n },
      headers: { "Cache-Control": "public, s-maxage=15, stale-while-revalidate=30" },
    };
  } catch (error) {
    console.error("Like API failed:", error);
    return { status: 500, body: { error: "internal error" } };
  }
}

export async function updateLikeCount(
  kv: KvConfig | null,
  rawBody: { id?: unknown; action?: unknown } | undefined,
  ip: string,
): Promise<LikeResult> {
  if (!kv) return { status: 200, body: { count: null } };

  if (!rawBody || typeof rawBody !== "object") {
    return { status: 400, body: { error: "invalid body" } };
  }

  const { id, action } = rawBody;
  if (!isValidLikeId(id)) {
    return { status: 400, body: { error: "invalid id" } };
  }
  if (action !== "inc" && action !== "dec") {
    return { status: 400, body: { error: "invalid action" } };
  }

  try {
    if (!(await checkRateLimit(kv, ip))) {
      return { status: 429, body: { error: "too many requests" } };
    }

    const key = `like:${id}`;
    let count: number;
    if ((action as LikeAction) === "inc") {
      count = Number(await kvCommand(kv, ["INCR", key]));
    } else {
      count = Number(await kvCommand(kv, ["DECR", key]));
      // 计数不低于 0：并发下可能短暂为负，拉回 0
      if (count < 0) {
        await kvCommand(kv, ["INCR", key]);
        count = 0;
      }
    }

    return {
      status: 200,
      body: { count: Number.isFinite(count) ? count : 0 },
      headers: { "Cache-Control": "no-store" },
    };
  } catch (error) {
    console.error("Like API failed:", error);
    return { status: 500, body: { error: "internal error" } };
  }
}
