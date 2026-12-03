import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { countLabel, formatShanghaiDate, prepareLog } from "../playground/log.mjs";
import { entries } from "../playground/entries.mjs";

const page = () => readFile(new URL("../playground/index.html", import.meta.url), "utf8");

test("shanghai dates keep the Beijing calendar day and reject impossible days", () => {
  assert.equal(formatShanghaiDate("2026-12-03")?.label, "2026年12月3日 · 周四");
  assert.equal(formatShanghaiDate("2026-12-03")?.stamp, "2026.12.03");
  assert.equal(formatShanghaiDate("2024-02-29")?.weekday, "周四");
  for (const value of ["2026-02-29", "2026-02-31", "2026-13-01", "2026-00-10", "2026-1-01", ""]) {
    assert.equal(formatShanghaiDate(value), null);
  }
});

test("inspirations list newest Beijing day first and keep same-day order", () => {
  const log = prepareLog([
    { date: "2026-01-02", text: " 较早的一天 " },
    { date: "2026-03-01", text: "同一天的第一则" },
    { date: "2026-03-01", text: "同一天的第二则" },
    { date: "2024-02-29", text: "闰日" },
    { date: "2026-02-29", text: "不是闰年" },
    { date: "2026-03-01", text: "   " },
    { text: "没有日期" },
    null,
  ]);

  assert.equal(log.invalidSource, false);
  assert.equal(log.count, 4);
  assert.deepEqual(log.rejected, [4, 5, 6, 7]);
  assert.deepEqual(
    log.days.map((day) => [day.date, day.thoughts]),
    [
      ["2026-03-01", ["同一天的第一则", "同一天的第二则"]],
      ["2026-01-02", ["较早的一天"]],
      ["2024-02-29", ["闰日"]],
    ],
  );
  assert.equal(countLabel(0), "目前收录 00 则 · 北京时间");
  assert.equal(countLabel(12), "目前收录 12 则 · 北京时间");
});

test("a missing or unreadable source stays an empty log", () => {
  const log = prepareLog(undefined);
  assert.equal(log.invalidSource, true);
  assert.deepEqual(log.days, []);
  assert.equal(log.count, 0);
});

test("the published log starts empty and the page shows that state", async () => {
  // The public log ships with no notes. Update this assertion when a real entry is added.
  assert.deepEqual(entries, []);
  const html = await page();
  assert.match(html, /<title>灵感日志 · Serebii Labs<\/title>/);
  assert.match(html, /id="empty"/);
  assert.match(html, /日志还是空白的。/);
  assert.match(html, /还没有记下的灵感。/);
  assert.match(html, /src="\.\/app\.mjs"/);
  assert.match(html, /href="\/playground\/" aria-current="page"/);
  assert.doesNotMatch(html, /<ol id="log"[\s\S]*<li/);
});
