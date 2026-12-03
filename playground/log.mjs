const SHANGHAI = "Asia/Shanghai";
const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

function shanghaiNoon(isoDate) {
  const match = DATE_PATTERN.exec(isoDate);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const instant = new Date(Date.UTC(year, month - 1, day, 4, 0, 0));
  if (Number.isNaN(instant.getTime())) return null;
  const formatted = new Intl.DateTimeFormat("en-CA", {
    timeZone: SHANGHAI,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(instant);
  return formatted === isoDate ? instant : null;
}

export function formatShanghaiDate(isoDate) {
  const instant = shanghaiNoon(isoDate);
  if (!instant) return null;
  const parts = new Intl.DateTimeFormat("zh-CN", {
    timeZone: SHANGHAI,
    year: "numeric",
    month: "numeric",
    day: "numeric",
    weekday: "short",
  }).formatToParts(instant);
  const value = (type) => parts.find((part) => part.type === type)?.value ?? "";
  const year = value("year");
  const month = value("month");
  const day = value("day");
  const weekday = value("weekday");
  return {
    date: isoDate,
    label: `${year}年${month}月${day}日 · ${weekday}`,
    stamp: `${year}.${month.padStart(2, "0")}.${day.padStart(2, "0")}`,
    weekday,
  };
}

export function countLabel(count) {
  return `目前收录 ${String(count).padStart(2, "0")} 则 · 北京时间`;
}

export function prepareLog(entries) {
  if (!Array.isArray(entries)) {
    return { count: 0, rejected: [], days: [], invalidSource: true };
  }

  const accepted = [];
  const rejected = [];
  entries.forEach((entry, index) => {
    const date = entry && typeof entry.date === "string" ? entry.date : "";
    const text = entry && typeof entry.text === "string" ? entry.text.trim() : "";
    const formatted = text ? formatShanghaiDate(date) : null;
    if (!formatted) {
      rejected.push(index);
      return;
    }
    accepted.push({ ...formatted, text, index });
  });

  accepted.sort((a, b) => b.date.localeCompare(a.date) || a.index - b.index);

  const days = [];
  for (const entry of accepted) {
    const current = days[days.length - 1];
    if (!current || current.date !== entry.date) {
      days.push({
        date: entry.date,
        label: entry.label,
        stamp: entry.stamp,
        weekday: entry.weekday,
        thoughts: [entry.text],
      });
    } else {
      current.thoughts.push(entry.text);
    }
  }

  return {
    count: accepted.length,
    rejected,
    days,
    invalidSource: false,
  };
}
