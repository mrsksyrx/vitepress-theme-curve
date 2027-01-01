const TIME_TAG_RE = /\[(\d{1,3}):(\d{2})(?:\.(\d{2,3}))?\]/g;

/**
 * 解析 LRC 文本。
 * 同一条歌词带多个时间标签时合并到对应时间点；同一时间点的多行内容保留为数组。
 * 返回 { time, lines, text }，其中 text 是供单行展示使用的合并文本。
 */
export const parseLrc = (text) => {
  if (!text) return [];
  const lines = text.split("\n");
  const timeMap = new Map();

  for (const rawLine of lines) {
    const matches = [...rawLine.matchAll(TIME_TAG_RE)];
    if (matches.length === 0) continue;
    const content = rawLine.replace(TIME_TAG_RE, "").trim();
    if (!content) continue;

    for (const match of matches) {
      let time = parseInt(match[1], 10) * 60 + parseInt(match[2], 10);
      time += match[3] ? parseInt(match[3], 10) / (match[3].length === 3 ? 1000 : 100) : 0;
      if (!timeMap.has(time)) timeMap.set(time, []);
      timeMap.get(time).push(content);
    }
  }

  return [...timeMap.entries()]
    .map(([time, lines]) => ({ time, lines, text: lines.join("\n") }))
    .sort((a, b) => a.time - b.time);
};
