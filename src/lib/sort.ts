// 一覧の並び順を覚える cookie(仕様書 第2章)。端末ごとに覚える(アカウントには保存しない)。
// サーバーがページを作るときにも読むので、最初の表示から選んだ並び順で出る(ちらつかない)
import type { SortKey } from "@/lib/task-types";

export const SORTS: readonly SortKey[] = ["due", "created"];

// はじめは締切日順
export const DEFAULT_SORT: SortKey = "due";

export const SORT_COOKIE = "sort";

// 1年もつようにする(ブラウザを閉じても残る)
export const SORT_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

// cookie の値を並び順に直す。無い・知らない値なら締切日順
export function toSortKey(value: unknown): SortKey {
  return typeof value === "string" && (SORTS as readonly string[]).includes(value) ? (value as SortKey) : DEFAULT_SORT;
}

// ブラウザで cookie に書く(画面を読み直さずに並び替えるため、サーバーを通さない)
export function writeSortCookie(sort: SortKey) {
  const secure = window.location.protocol === "https:" ? "; secure" : "";
  document.cookie = `${SORT_COOKIE}=${sort}; path=/; max-age=${SORT_COOKIE_MAX_AGE}; samesite=lax${secure}`;
}
