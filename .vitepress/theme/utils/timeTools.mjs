import dayjs from "dayjs";
import "dayjs/locale/zh-cn";

// 中文周一起算（dayjs 默认 en 从周日起算，「本周」对中文受众每天都偏 1 天）
dayjs.locale("zh-cn");

/**
 * 获取时间剩余的函数
 *
 * 四行的「还剩」统一按**天**显示，单位不再混用（原先当日行用 hour、其余用 day）。
 *
 * 百分比按当前时刻与周期起点、下一周期起点之间的实际毫秒数计算，避免周 / 月 / 年
 * 进度整天不变化；显示精度随进度自动调整，常见区间保留两位小数。
 *
 * @param {import("dayjs").Dayjs} [current] 当前时间，默认取本地浏览器当前时间
 * @return {Object} 包含day、week、month和year的剩余时间信息
 */
export const getTimeRemaining = (current) => {
  const now = current || dayjs();
  const dayText = {
    day: "今日",
    week: "本周",
    month: "本月",
    year: "本年",
  };
  const MINUTES_PER_DAY = 24 * 60;

  /** 将 0–1 的比例限制在有效区间内，避免系统时钟偏差导致负值或超过 100%。 */
  const getProgress = (start, nextStart) => {
    const duration = nextStart.diff(start);
    const elapsed = Math.min(Math.max(now.diff(start), 0), Math.max(duration, 0));
    const ratio = duration > 0 ? elapsed / duration : 0;
    const rawPercentage = ratio * 100;
    let percentage = Math.round(rawPercentage * 10000) / 10000;

    // 未到周期边界时最多显示 99.9999%，不要因四舍五入提前展示 100%。
    if (rawPercentage < 100) percentage = Math.min(percentage, 99.9999);

    let decimals = 2;
    if (percentage > 0 && percentage < 1) {
      decimals = Math.min(4, Math.ceil(-Math.log10(percentage)));
    } else if (percentage >= 99.995 && percentage < 100) {
      decimals = 4;
    }

    return {
      percentage,
      percentageText: percentage.toFixed(Math.max(2, decimals)),
    };
  };

  /**
   * 按「天」计算剩余的份额（用于 week / month / year）
   * @param {String} unit 时间单位，可以是 'week', 'month', 'year'
   */
  const getDifferenceByDay = (unit) => {
    // 获取当前时间单位的开始时间
    const start = now.startOf(unit);
    // 下一周期的起点既用于计算总天数，也作为毫秒进度的结束边界
    const nextStart = start.add(1, unit);

    // 先 startOf('day') 再 diff，保证得到的是日历天差而不是 24 小时制差，
    // 也不会被 dayjs 对 week/month/year 的 day 粒度取整影响。
    // 总天数按到下一周期起点的日历日差计算，因此 `total - passed` 是
    // 「含当天在内还剩几天」，与「今日 还剩 1 天」的语义一致。
    const total = nextStart.startOf("day").diff(start.startOf("day"), "day");
    // 已过去的完整天数：当天从 0 起算，跨天时才 +1
    const passed = now.startOf("day").diff(start.startOf("day"), "day");

    return {
      name: dayText[unit],
      total: total,
      passed: passed,
      remaining: total - passed,
      ...getProgress(start, nextStart),
    };
  };

  /**
   * 当日行：`remaining` 仍按「天」返回，保证不足一天时显示「还剩 1 天」。
   */
  const getDayDifference = () => {
    const dayStart = now.startOf("day");
    const nextStart = dayStart.add(1, "day");
    return {
      name: dayText.day,
      total: MINUTES_PER_DAY,
      passed: now.diff(dayStart, "minute"),
      remaining: 1,
      ...getProgress(dayStart, nextStart),
    };
  };

  return {
    day: getDayDifference(),
    week: getDifferenceByDay("week"),
    month: getDifferenceByDay("month"),
    year: getDifferenceByDay("year"),
  };
};
