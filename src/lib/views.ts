// タスク一覧のビュー(今日 / すべて / 各リスト / その他)と絞り込み(すべて / 未完了 / 完了)。ブラウザで使う。
// どのビューを開いているかは URL に持たせる(再読み込みや「戻る」でも同じビューに戻れるように)
//   /tasks?view=today(/tasks だけのときも「今日」) … 今日
//   /tasks?view=all … すべて(全リストと「その他」のタスク)
//   /tasks?view=other … その他(どのリストにも入っていないタスク = list_id が空)。
//     古い ?view=inbox(ステップ8までの「インボックス」)も「その他」として読む
//   /tasks?list=<リストの ID> … そのリスト
//   上のどれにも &status=todo / &status=done を付けると「未完了」「完了」タブ(付けなければ「すべて」)
//   検索中は &q=<言葉> を足す(仕様書 F-13)。?view= の部分は「検索をやめたときに戻る先」として残す。
//     q が空(&q=)のときは、検索の画面を開いて、まだ何も入れていない状態(スマホで虫眼鏡を押した直後)
import { sortTasks, type SortKey, type TaskDTO } from "@/lib/task-types";
import { isOverdue } from "@/lib/dates";
import { SEARCH_MAX } from "@/lib/search";

export type View = { kind: "today" } | { kind: "all" } | { kind: "other" } | { kind: "list"; listId: string };
export type StatusFilter = "all" | "todo" | "done";

export function parseView(params: URLSearchParams): View {
  const listId = params.get("list");
  if (listId) return { kind: "list", listId };
  const view = params.get("view");
  if (view === "all") return { kind: "all" };
  if (view === "other" || view === "inbox") return { kind: "other" };
  return { kind: "today" };
}

// 古い URL(?view=inbox)かどうか。画面が URL を ?view=other に直すために使う
export function isLegacyInboxUrl(params: URLSearchParams): boolean {
  return !params.get("list") && params.get("view") === "inbox";
}

export function parseStatus(params: URLSearchParams): StatusFilter {
  const status = params.get("status");
  return status === "todo" || status === "done" ? status : "all";
}

// 検索の言葉。検索していなければ null
export function parseQuery(params: URLSearchParams): string | null {
  const q = params.get("q");
  return q === null ? null : q.slice(0, SEARCH_MAX);
}

// ビューと絞り込み(と検索の言葉)から URL の ? 以降を作る
export function viewSearch(view: View, status: StatusFilter = "all", q: string | null = null): string {
  const params = new URLSearchParams();
  if (view.kind === "list") params.set("list", view.listId);
  else params.set("view", view.kind);
  if (status !== "all") params.set("status", status);
  if (q !== null) params.set("q", q);
  return `?${params.toString()}`;
}

export function sameView(a: View, b: View) {
  return a.kind === b.kind && (a.kind !== "list" || (b.kind === "list" && a.listId === b.listId));
}

// 完了した日(端末の日付)
function localDate(iso: string) {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

// 「今日」ビューに出す未完了タスク(仕様書 F-12): 期限が今日以前の未完了。全リスト横断
export function isTodayTodo(task: TaskDTO, today: string) {
  return task.status === "todo" && task.dueDate !== null && task.dueDate <= today;
}

// 「今日」ビューの「完了」: 今日(端末の日付で)完了にしたタスク。進み具合「○件中○件完了」に数える
export function isDoneToday(task: TaskDTO, today: string) {
  return task.status === "done" && task.completedAt !== null && localDate(task.completedAt) === today;
}

// そのビューに入るタスク(絞り込みタブをかける前)。「今日」は端末の日付がわかるまで(today = null)空
export function tasksInView(tasks: TaskDTO[], view: View, today: string | null): TaskDTO[] {
  switch (view.kind) {
    case "today":
      if (today === null) return [];
      return tasks.filter((t) => isTodayTodo(t, today) || isDoneToday(t, today));
    case "all":
      return tasks;
    case "other":
      return tasks.filter((t) => t.listId === null);
    case "list":
      return tasks.filter((t) => t.listId === view.listId);
  }
}

// サイドバーの件数(未完了の数)
export function sidebarCounts(tasks: TaskDTO[], today: string | null) {
  const todo = tasks.filter((t) => t.status === "todo");
  const byList = new Map<string, number>();
  for (const t of todo) if (t.listId) byList.set(t.listId, (byList.get(t.listId) ?? 0) + 1);
  return {
    today: today === null ? null : todo.filter((t) => isTodayTodo(t, today)).length,
    all: todo.length,
    other: todo.filter((t) => t.listId === null).length,
    byList,
  };
}

// 一覧の区切り。「今日」ビューは 期限切れ / 今日 / 完了、それ以外は 未完了 / 完了。
// 見出しの文言は、画面が key から辞書(board.sections)で引く
export type SectionKey = "overdue" | "today" | "todo" | "done";
export type Section = { key: SectionKey; tasks: TaskDTO[]; danger?: boolean; done?: boolean };

// 区切りは並び順を変えても同じ(「今日」ビューの「期限切れ / 今日」も残す)。並び替えは各区切りの中だけにかける
export function sectionsFor(
  tasks: TaskDTO[],
  view: View,
  status: StatusFilter,
  today: string | null,
  sort: SortKey = "due",
): Section[] {
  const sorted = sortTasks(tasks, sort);
  const todo = status === "done" ? [] : sorted.filter((t) => t.status === "todo");
  const done = status === "todo" ? [] : sorted.filter((t) => t.status === "done");
  const sections: Section[] =
    view.kind === "today" && today !== null
      ? [
          { key: "overdue", tasks: todo.filter((t) => isOverdue(t, today)), danger: true },
          { key: "today", tasks: todo.filter((t) => t.dueDate === today) },
        ]
      : [{ key: "todo", tasks: todo }];
  sections.push({ key: "done", tasks: done, done: true });
  return sections.filter((s) => s.tasks.length > 0);
}
