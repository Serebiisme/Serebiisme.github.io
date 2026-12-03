import { entries } from "./entries.mjs";
import { countLabel, prepareLog } from "./log.mjs";

const log = prepareLog(entries);
const list = document.querySelector("#log");
const empty = document.querySelector("#empty");
const count = document.querySelector("#log-count");
const rejected = document.querySelector("#log-rejected");

if (count) count.textContent = countLabel(log.count);

if (log.invalidSource && rejected) {
  rejected.hidden = false;
  rejected.textContent = "日志数据无法读取，所以这里先保持空白。";
}

if (log.rejected.length && rejected) {
  rejected.hidden = false;
  rejected.textContent = `${log.rejected.length} 则日期或正文无法读取，没有放进日志。`;
}

if (log.days.length && list && empty) {
  empty.hidden = true;
  list.hidden = false;
  const fragment = document.createDocumentFragment();
  for (const day of log.days) {
    const item = document.createElement("li");
    item.className = "day";

    const time = document.createElement("time");
    time.dateTime = day.date;
    const [dateText] = day.label.split(" · ");
    time.append(dateText, " ");
    const weekday = document.createElement("span");
    weekday.textContent = day.weekday;
    time.append(weekday);

    const thoughts = document.createElement("div");
    thoughts.className = "thoughts";
    for (const thought of day.thoughts) {
      const paragraph = document.createElement("p");
      paragraph.textContent = thought;
      thoughts.append(paragraph);
    }

    item.append(time, thoughts);
    fragment.append(item);
  }
  list.append(fragment);
}
