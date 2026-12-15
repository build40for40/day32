import type { BrainSummary } from "../contract";
import { londonDate, londonTime, longDay } from "../time";
import { rememberedLines } from "./remember";
import { listPages } from "./vault";

export const MAX_SUMMARY_PAGES = 50;
export const MAX_SUMMARY_REMEMBERED = 40;

export function buildSummary(sql: SqlStorage, now: Date): BrainSummary {
  const pages = listPages(sql);
  return {
    today: londonDate(now),
    time: londonTime(now),
    page_count: pages.length,
    pages: pages.slice(0, MAX_SUMMARY_PAGES),
    remembered: rememberedLines(sql).slice(-MAX_SUMMARY_REMEMBERED),
  };
}

export function renderSummary({ today, time, page_count, pages, remembered }: BrainSummary): string {
  const shown = pages.length < page_count ? ` (the newest ${pages.length} of ${page_count})` : "";
  return [
    `It's ${time} on ${longDay(today)}, UK time.`,
    pages.length ? `Pages${shown}:\n${pages.map(({ path, title, summary }) => `- ${path}: ${title}${summary ? `. ${summary}` : ""}`).join("\n")}` : "No pages yet.",
    remembered.length ? `Remembered:\n${remembered.map((line) => `- ${line}`).join("\n")}` : "Nothing remembered yet.",
  ].join("\n\n");
}
