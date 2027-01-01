type StatusType = "operational" | "degraded" | "partial" | "major" | "maintenance";

const STATUS_MAP: Record<StatusType, { status: string; label: string }> = {
  operational: { status: "operational", label: "服务正常" },
  degraded: { status: "degraded", label: "性能下降" },
  partial: { status: "partial", label: "部分问题" },
  major: { status: "major", label: "重大事故" },
  maintenance: { status: "maintenance", label: "正在检修" },
};

export type StatusResponse = {
  status: string;
  label: string;
  updatedAt: string | null;
};

// 智能替换 URL 路径中的问号
function encodePathQuestionMarks(url: string, forceEncode = false): string {
  if (!url.includes("?")) return url;
  const parts = url.split("?");
  // 如果只有一个问号且强制作为路径，则全部替换
  if (parts.length === 2 && forceEncode) return parts.join("%3F");
  // 保留最后一段作为查询参数，其余问号替换为 %3F
  const query = parts.pop();
  return `${parts.join("%3F")}?${query}`;
}

export async function fetchSiteStatus(
  apiToken: string | undefined,
  rawUrl: string,
): Promise<StatusResponse> {
  if (!apiToken) {
    return { status: "unknown", label: "未配置状态", updatedAt: null };
  }

  try {
    let fetchUrl = "https://uptime.betterstack.com/api/v2/monitors";

    if (rawUrl) {
      // 默认将只带一个 ? 的 URL 视作路径一部分，如果有多个则只保留最后一个作为查询参数分隔符
      const formattedUrl = encodePathQuestionMarks(rawUrl, true);
      fetchUrl += `?url=${encodeURIComponent(formattedUrl)}`;
    }

    const response = await fetch(fetchUrl, {
      headers: {
        Authorization: `Bearer ${apiToken}`,
      },
      // 上游挂死时不要拖到平台超时，主动中止，让 catch 返回优雅的 JSON。
      signal: AbortSignal.timeout(5000),
    });

    if (!response.ok) {
      throw new Error(`Better Stack API error: ${response.statusText}`);
    }

    const data = (await response.json()) as {
      data: Array<{
        id: string;
        attributes: {
          url: string;
          pronounceable_name: string;
          status: "paused" | "pending" | "maintenance" | "up" | "validating" | "down";
        };
      }>;
    };

    const monitors = data.data || [];
    const totalCount = monitors.length;
    const downCount = monitors.filter((m) => m.attributes.status === "down").length;
    const maintenanceCount = monitors.filter((m) => m.attributes.status === "maintenance").length;
    const validatingCount = monitors.filter((m) => m.attributes.status === "validating").length;

    if (totalCount === 0) {
      return { status: "unknown", label: "无监控项", updatedAt: new Date().toISOString() };
    }

    let statusType: StatusType;
    if (downCount > totalCount / 2) {
      statusType = "major";
    } else if (downCount > 0) {
      statusType = "partial";
    } else if (maintenanceCount > 0) {
      statusType = "maintenance";
    } else if (validatingCount > 0) {
      statusType = "degraded";
    } else {
      statusType = "operational";
    }

    const statusInfo = STATUS_MAP[statusType];
    return {
      status: statusInfo.status,
      label: statusInfo.label,
      updatedAt: new Date().toISOString(),
    };
  } catch (error) {
    console.error("Fetch status failed:", error);
    return { status: "error", label: "无法获取状态", updatedAt: null };
  }
}
