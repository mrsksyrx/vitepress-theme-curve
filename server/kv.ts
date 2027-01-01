/**
 * KV REST（Upstash 协议）与通用请求工具。
 * Vercel、Cloudflare Pages 和本地 dev 共用同一份口径。
 */

export type KvConfig = { url: string; token: string };

export type EnvLike = Record<string, string | undefined>;

const RATE_LIMIT_PER_MINUTE = 30;
const KV_TIMEOUT_MS = 5000;

// 按优先级取第一个非空的环境变量
function firstEnv(env: EnvLike, ...names: string[]): string | undefined {
  return names.map((name) => env[name]).find(Boolean);
}

export function getKvConfig(env: EnvLike): KvConfig | null {
  // 兼容三组命名：Vercel KV 原生（KV_REST_API_*）、Upstash 直连（UPSTASH_REDIS_REST_*）、
  // 以及 Vercel Marketplace Upstash 集成带自定义前缀的形态（本项目实际生成 UPSTASH_REDIS_REST_KV_REST_API_*）
  const url = firstEnv(
    env,
    "KV_REST_API_URL",
    "UPSTASH_REDIS_REST_URL",
    "UPSTASH_REDIS_REST_KV_REST_API_URL",
  );
  const token = firstEnv(
    env,
    "KV_REST_API_TOKEN",
    "UPSTASH_REDIS_REST_TOKEN",
    "UPSTASH_REDIS_REST_KV_REST_API_TOKEN",
  );
  if (!url || !token) return null;
  return { url, token };
}

export async function kvCommand(
  kv: KvConfig,
  command: (string | number)[],
): Promise<string | number | null> {
  const response = await fetch(kv.url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${kv.token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(command),
    // 上游挂死时不要拖到平台超时（对齐 status/music-url 的超时口径）
    signal: AbortSignal.timeout(KV_TIMEOUT_MS),
  });
  if (!response.ok) {
    throw new Error(`KV error: ${response.statusText}`);
  }
  const data = (await response.json()) as { result: string | number | null };
  return data.result;
}

export function getClientIp(
  forwardedFor: string | null | undefined,
  realIp: string | null | undefined,
): string {
  const forwarded = forwardedFor || "";
  const ip = forwarded.split(",")[0].trim() || realIp || "";
  return ip || "unknown";
}

// 每 IP 每分钟限流；桶键 2 分钟过期（每次续期，避免首次 EXPIRE 失败后永不过期）
export async function checkRateLimit(kv: KvConfig, ip: string): Promise<boolean> {
  const bucket = Math.floor(Date.now() / 60000);
  const key = `rl:${ip}:${bucket}`;
  const count = Number(await kvCommand(kv, ["INCR", key]));
  await kvCommand(kv, ["EXPIRE", key, 120]);
  return count <= RATE_LIMIT_PER_MINUTE;
}

export function getCookieValue(
  cookieHeader: string | null | undefined,
  name: string,
): string | undefined {
  const header = cookieHeader || "";
  const part = header.split(";").find((item) => {
    const eq = item.indexOf("=");
    return eq !== -1 && item.slice(0, eq).trim() === name;
  });
  if (!part) return undefined;
  return part.slice(part.indexOf("=") + 1).trim();
}

export function buildSetCookie(name: string, value: string, maxAgeSeconds: number): string {
  return `${name}=${value}; Path=/; Max-Age=${maxAgeSeconds}; SameSite=Lax`;
}

export function hasControlChars(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code < 32 || code === 127) return true;
  }
  return false;
}
