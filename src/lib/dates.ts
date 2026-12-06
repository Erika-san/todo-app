// 日付の扱い(ブラウザで使う)。「今日」「期限切れ」は利用者の端末の日付で判定する(仕様書 第8章 ルール5)
// 期限は時刻なしの "YYYY-MM-DD" 文字列のまま比べる(タイムゾーンで日付がずれないように)

import type { TaskDTO } from "@/lib/task-types";
import type { Lang } from "@/i18n/config";
import { getMessages } from "@/i18n/messages";

const pad = (n: number) => String(n).padStart(2, "0");

function toYmd(d: Date) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

// 端末の今日("YYYY-MM-DD")
export function todayLocal(): string {
  return toYmd(new Date());
}

// "YYYY-MM-DD" に日数を足す
export function addDays(ymd: string, days: number): string {
  const [y, m, d] = ymd.split("-").map(Number);
  return toYmd(new Date(y, m - 1, d + days));
}

// "YYYY-MM-DD" を、端末の時刻のその日の 0 時として Date にする(UTC として読むと日付がずれるため)
function localDate(ymd: string) {
  const [y, m, d] = ymd.split("-").map(Number);
  return new Date(y, m - 1, d);
}

const WEEKDAYS_JA = ["日", "月", "火", "水", "木", "金", "土"];

// 英語の日付は、ブラウザに入っている Intl で作る(「Nov 16」「Mon, Nov 16」)
const EN_MONTH_DAY = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" });
const EN_WITH_WEEKDAY = new Intl.DateTimeFormat("en-US", { weekday: "short", month: "short", day: "numeric" });

// 「月/日」/「Nov 16」
function monthDay(date: Date, lang: Lang): string {
  return lang === "ja" ? `${date.getMonth() + 1}/${date.getDate()}` : EN_MONTH_DAY.format(date);
}

// 一覧に出す期限の言葉: 今日・明日・昨日は言葉で、それ以外は「11/16」/「Nov 16」
export function dueLabel(due: string, today: string, lang: Lang): string {
  const words = getMessages(lang).dates;
  if (due === today) return words.today;
  if (due === addDays(today, 1)) return words.tomorrow;
  if (due === addDays(today, -1)) return words.yesterday;
  return monthDay(localDate(due), lang);
}

// 詳細パネル用: 「11/16(月)」/「Mon, Nov 16」
export function dueWithWeekday(due: string, lang: Lang): string {
  const date = localDate(due);
  if (lang === "en") return EN_WITH_WEEKDAY.format(date);
  return `${date.getMonth() + 1}/${date.getDate()}(${WEEKDAYS_JA[date.getDay()]})`;
}

// 「今日」ビューの見出しの日付: 「11月19日(木)」/「Thu, Nov 19」
export function headingDate(ymd: string, lang: Lang): string {
  const date = localDate(ymd);
  if (lang === "en") return EN_WITH_WEEKDAY.format(date);
  return `${date.getMonth() + 1}月${date.getDate()}日(${WEEKDAYS_JA[date.getDay()]})`;
}

// 期限切れ = 未完了で、期限が今日より前(完了したタスクは赤くしない)
export function isOverdue(task: Pick<TaskDTO, "status" | "dueDate">, today: string): boolean {
  return task.status === "todo" && task.dueDate !== null && task.dueDate < today;
}

// 作成日時(ISO)を端末の日付の「11/15」/「Nov 15」に
export function localMonthDay(iso: string, lang: Lang): string {
  return monthDay(new Date(iso), lang);
}
