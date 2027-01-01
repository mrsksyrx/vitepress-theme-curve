import {
  buildSetCookie,
  checkRateLimit,
  getCookieValue,
  hasControlChars,
  kvCommand,
  type KvConfig,
} from "./kv.ts";

// 访客去重 cookie：与不蒜子同思路，由服务端首次生成并下发
const UV_COOKIE = "suvid";
const UV_TTL_SECONDS = 31536000; // 1 年
// 页面路径（page_pv 的 KV 键）：仅拒绝控制字符并限长，限流已兜住滥用
const MAX_PATH_LENGTH = 300;

export type VisitResult = {
  status: number;
  body: Record<string, unknown>;
  headers?: Record<string, string>;
};

// 控制字符（含 DEL）不得进入 KV 键
function isValidPath(p: unknown): p is string {
  return (
    typeof p === "string" && p.length > 0 && p.length <= MAX_PATH_LENGTH && !hasControlChars(p)
  );
}

// cookie 中的访客 id：限定为安全字符集，非法则重新生成
function isValidUvId(id: unknown): id is string {
  return typeof id === "string" && /^[a-zA-Z0-9-]{8,64}$/.test(id);
}

// 不依赖 crypto.randomUUID（各运行时类型支持不一），随机碰撞概率已足够低
function newUvId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}-${Math.random()
    .toString(36)
    .slice(2, 12)}`;
}

export async function recordVisit(
  kv: KvConfig | null,
  cookieHeader: string | null | undefined,
  rawPagePath: unknown,
  ip: string,
): Promise<VisitResult> {
  // 未配置 KV：返回全 0，让前端照常渲染降级数字（不阻塞页面，对齐 like 的降级哲学）
  if (!kv) {
    return {
      status: 200,
      body: { site_pv: 0, page_pv: 0, site_uv: 0 },
      headers: { "Cache-Control": "no-store" },
    };
  }

  try {
    if (!(await checkRateLimit(kv, ip))) {
      return { status: 429, body: { error: "too many requests" } };
    }

    // 访客去重标识：读 cookie，缺失/非法则重新生成并下发
    const incoming = getCookieValue(cookieHeader, UV_COOKIE);
    const uvId = isValidUvId(incoming) ? incoming : newUvId();
    const setCookie = incoming !== uvId ? buildSetCookie(UV_COOKIE, uvId, UV_TTL_SECONDS) : null;
    const pagePath = isValidPath(rawPagePath) ? rawPagePath : null;

    // 并行打点：站点总访问量 + UV 去重哨兵
    const [sitePvRaw, sentinel] = await Promise.all([
      kvCommand(kv, ["INCR", "stat:site_pv"]),
      kvCommand(kv, ["SET", `uv:${uvId}`, "1", "EX", UV_TTL_SECONDS, "NX"]),
    ]);

    // 单页访问量：仅在路径合法时累加
    let pagePv = 0;
    if (pagePath) {
      pagePv = Number(await kvCommand(kv, ["INCR", `stat:page:${pagePath}`]));
    }

    // 哨兵首次写入成功（"OK"）才计为新访客，否则读取现有访客数
    const isNewUv = sentinel === "OK";
    const siteUv = Number(
      isNewUv
        ? await kvCommand(kv, ["INCR", "stat:site_uv"])
        : await kvCommand(kv, ["GET", "stat:site_uv"]),
    );

    const sitePv = Number(sitePvRaw);
    const headers: Record<string, string> = { "Cache-Control": "no-store" };
    if (setCookie) headers["Set-Cookie"] = setCookie;

    return {
      status: 200,
      body: {
        site_pv: Number.isFinite(sitePv) ? sitePv : 0,
        page_pv: Number.isFinite(pagePv) ? pagePv : 0,
        site_uv: Number.isFinite(siteUv) ? siteUv : 0,
      },
      headers,
    };
  } catch (error) {
    console.error("Visit API failed:", error);
    return { status: 500, body: { error: "internal error" } };
  }
}
