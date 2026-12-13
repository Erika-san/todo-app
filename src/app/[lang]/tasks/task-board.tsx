"use client";
// タスク一覧の画面(S-03)と詳細パネル(S-04)。
// 追加・編集・完了・削除は「先に画面を変えて、後から保存」(仕様書 第9章の楽観的更新)。失敗したら元に戻してエラーを出す。
// どのビュー(今日 / すべて / 各リスト / その他)と絞り込みタブを開いているかは URL の ? 以降に持つ(src/lib/views.ts)。
// タスクは全部を一度に読み込み、ビューの切り替えは画面の中で絞る(ページを読み直さないので速い)。
// 設定(S-05)を開いているあいだは URL が /tasks/settings になる
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type FormEvent,
  type ReactNode,
} from "react";
import { flushSync } from "react-dom";
import { usePathname, useSearchParams } from "next/navigation";
import { sortTasks, type SortKey, type TaskDTO } from "@/lib/task-types";
import { parseTerms, searchTasks, type SearchMatch } from "@/lib/search";
import { writeSortCookie } from "@/lib/sort";
import type { ListDTO } from "@/lib/list-types";
import { createTaskSchema } from "@/lib/validation/task";
import { dueLabel, headingDate, isOverdue, localMonthDay, todayLocal } from "@/lib/dates";
import type { Lang } from "@/i18n/config";
import { useI18n } from "@/i18n/client";
import { errorText, type ErrorKey } from "@/i18n/messages";
import {
  isLegacyInboxUrl,
  parseQuery,
  parseStatus,
  parseView,
  sectionsFor,
  sidebarCounts,
  tasksInView,
  viewSearch,
  type StatusFilter,
  type View,
} from "@/lib/views";
import { TaskPanel, type TaskPatch } from "./task-panel";
import { Sidebar } from "./sidebar";
import { Settings } from "./settings";
import { SortMenu } from "./sort-menu";
import { Highlighted, SearchBar, SearchBefore, SearchEmpty, SearchExitHint, SearchHead } from "./search-box";
import { BulkBar, BulkDock, BulkHint, BulkTop, Notice, SelectButton } from "./bulk";
import { ConfirmDialog } from "./confirm-dialog";
import {
  AlertIcon,
  CalendarIcon,
  ChevronDownIcon,
  FlagIcon,
  MemoIcon,
  MenuIcon,
  PlusIcon,
  SearchIcon,
} from "./icons";
import styles from "./tasks.module.css";

// 検索の言葉を URL に書くのは、打ち終わって少し待ってから(1文字ごとに書き換えない)
const SEARCH_URL_DELAY = 300;
const isMobile = () => window.matchMedia("(max-width: 767px)").matches;

type Props = {
  user: { name: string; email: string };
  initialTasks: TaskDTO[];
  initialLists: ListDTO[];
  accountLang: Lang | null; // アカウントに保存した表示言語(null = まだ保存していない)
  initialSort: SortKey; // この端末で選んだ並び順(cookie。サーバーで読んだもの)
};

// エラーは辞書のキーか、API から届いた文(その人の言語)。表示するときに errorText で文にする
const SAVE_ERROR: ErrorKey = "saveFailed";
const DELETE_ERROR: ErrorKey = "deleteFailed";
const MOVE_ERROR: ErrorKey = "moveFailed";

// 保存の通信。keepalive を付けると、押した直後に再読み込みしたり画面を閉じたりしても送信が途中で切れない
function send(url: string, method: "POST" | "PATCH" | "DELETE", body?: unknown) {
  return fetch(url, {
    method,
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    keepalive: true,
  });
}

// API がエラー本文 { error } を返したときだけ、その文言を画面に出す(API はその人の言語で返す)
class ApiError extends Error {}

async function readError(res: Response, fallback: string) {
  try {
    const body = (await res.json()) as { error?: string };
    return new ApiError(body.error ?? fallback);
  } catch {
    return new ApiError(fallback);
  }
}

// 通信が切れた等(ブラウザの英語のメッセージ)は、決まった文言にする
function messageOf(error: unknown, fallback: string) {
  return error instanceof ApiError ? error.message : fallback;
}

// 端末の「今日」。サーバーで描いた画面には出さず(サーバーの時計は UTC のため)、ブラウザで決める。
// 1分ごと・画面に戻ったときに確かめ直すので、日付をまたいでも表示が更新される
function subscribeToday(onChange: () => void) {
  const timer = window.setInterval(onChange, 60_000);
  window.addEventListener("focus", onChange);
  return () => {
    window.clearInterval(timer);
    window.removeEventListener("focus", onChange);
  };
}
function useToday(): string | null {
  return useSyncExternalStore(subscribeToday, todayLocal, () => null);
}

// URL(/tasks/[id])から、詳細を開いているタスクの ID を読む
const DETAIL_PATH = /^\/tasks\/([0-9a-f-]{36})$/i;
// 設定を開いているときの URL
const SETTINGS_PATH = "/tasks/settings";

const colorStyle = (color: string) => ({ "--c": color }) as CSSProperties;

const TABS: StatusFilter[] = ["all", "todo", "done"];

export function TaskBoard({ user, initialTasks, initialLists, accountLang, initialSort }: Props) {
  const { lang, t } = useI18n();
  const [tasks, setTasks] = useState<TaskDTO[]>(initialTasks);
  const [lists, setLists] = useState<ListDTO[]>(initialLists);
  const [title, setTitle] = useState("");
  const [titleError, setTitleError] = useState<string | null>(null);
  useAccountLanguage(accountLang);
  // 並び順(締切日順 / 作成日順)。URL には入れず、cookie に覚える(仕様書 第2章)
  const [sort, setSortState] = useState<SortKey>(initialSort);
  function changeSort(next: SortKey) {
    setSortState(next);
    writeSortCookie(next);
  }
  const [listError, setListError] = useState<string | null>(null);
  const [panelError, setPanelError] = useState<{ taskId: string; message: string } | null>(null);
  const [savedTaskId, setSavedTaskId] = useState<string | null>(null);
  const [doneCollapsed, setDoneCollapsed] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const today = useToday();
  // まとめて操作(仕様書 F-21)。選択モードのあいだは、行を押すと選ぶ / 外す(詳細は開かない)。
  // 選んでいるかどうかは URL に入れない(読み直すと、ふつうの一覧に戻る)
  const [selecting, setSelecting] = useState(false);
  const [picked, setPicked] = useState<ReadonlySet<string>>(() => new Set());
  const [confirmingBulkDelete, setConfirmingBulkDelete] = useState(false);
  const [notice, setNotice] = useState<{ id: number; text: string } | null>(null);
  const selectButtonRef = useRef<HTMLButtonElement>(null);

  // --- URL から、開いているビュー・タブ・タスクを読む ---
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const requestedView = parseView(searchParams);
  // 消したリスト・他人のリストの ID が URL にあるときは「今日」を出す(下の effect で URL も直す)
  const listMissing = requestedView.kind === "list" && !lists.some((l) => l.id === requestedView.listId);
  const view: View = listMissing ? { kind: "today" } : requestedView;
  const status = parseStatus(searchParams);
  const currentList = view.kind === "list" ? lists.find((l) => l.id === view.listId) : undefined;
  const viewName =
    view.kind === "today"
      ? t.common.today
      : view.kind === "all"
        ? t.common.all
        : view.kind === "other"
          ? t.common.other
          : (currentList?.name ?? "");

  const selectedId = pathname.match(DETAIL_PATH)?.[1] ?? null;
  const selected = selectedId ? (tasks.find((t) => t.id === selectedId) ?? null) : null;
  // 一覧から開いたとき(履歴を1つ積んだとき)だけ、閉じるときに「戻る」を使う
  const openedFromList = useRef(false);
  const settingsOpen = pathname === SETTINGS_PATH;

  // --- このビューに出すタスク・件数 ---
  const inView = tasksInView(tasks, view, today);
  const tabCounts: Record<StatusFilter, number> = {
    all: inView.length,
    todo: inView.filter((t) => t.status === "todo").length,
    done: inView.filter((t) => t.status === "done").length,
  };
  const sections = sectionsFor(inView, view, status, today, sort);
  const counts = sidebarCounts(tasks, today);
  const waitingForToday = view.kind === "today" && today === null;

  // --- 検索(仕様書 F-13)。読み込み済みの全タスクから、ブラウザの中で探す ---
  // URL の &q= は再読み込み・「戻る」用。画面は手元の状態(searchOpen・searchInput・searchQuery)で動かし、
  // URL へは少し待ってから書く。「戻る」「進む」で URL が変わったときは、URL に合わせ直す(下の popstate)
  const initialQuery = parseQuery(searchParams);
  const [searchOpen, setSearchOpen] = useState(initialQuery !== null);
  const [searchInput, setSearchInput] = useState(initialQuery ?? ""); // 入力欄の文字(変換中も含む)
  const [searchQuery, setSearchQuery] = useState(initialQuery ?? ""); // 実際に探す言葉(変換が確定したもの)
  const [searchDoneCollapsed, setSearchDoneCollapsed] = useState(false);
  const searchOpenRef = useRef(initialQuery !== null); // 同じ操作の中で2回開かないように、すぐ読める形でも持つ
  const searchPushed = useRef(false); // 検索を始めたときに履歴を1つ積んだか(やめるときに「戻る」を使う)
  const searchTimer = useRef<number | null>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const searchButtonRef = useRef<HTMLButtonElement>(null);

  const cancelSearchUrl = useCallback(() => {
    if (searchTimer.current !== null) window.clearTimeout(searchTimer.current);
    searchTimer.current = null;
  }, []);

  // 検索の状態を「閉じた」にする(URL は呼ぶ側で変える)
  const resetSearch = useCallback(() => {
    cancelSearchUrl();
    searchOpenRef.current = false;
    searchPushed.current = false;
    setSearchOpen(false);
    setSearchInput("");
    setSearchQuery("");
  }, [cancelSearchUrl]);

  const matches = useMemo(
    () => (searchOpen ? searchTasks(tasks, searchQuery) : new Map<string, SearchMatch>()),
    [searchOpen, tasks, searchQuery],
  );
  const hasTerms = searchOpen && parseTerms(searchQuery).length > 0;
  // 結果は「未完了 / 完了」に分け、区切りの中は選んでいる並び順(締切日順 / 作成日順)
  const searchSections = hasTerms
    ? sectionsFor(
        tasks.filter((t) => matches.has(t.id)),
        { kind: "all" },
        "all",
        today,
        sort,
      )
    : [];

  // --- ビューの切り替え(URL だけを変える。ページの読み直しはしない)。検索中なら検索をやめる ---
  const navigate = useCallback(
    (next: View) => {
      openedFromList.current = false;
      resetSearch();
      window.history.pushState(null, "", `/tasks${viewSearch(next)}`);
      setDrawerOpen(false);
    },
    [resetSearch],
  );

  function setStatus(next: StatusFilter) {
    // タブの切り替えは履歴に積まない(「戻る」で前のビューに戻れるように)
    window.history.replaceState(null, "", `${window.location.pathname}${viewSearch(view, next)}`);
  }

  useEffect(() => {
    if (!listMissing) return;
    // 今の URL で確かめ直す(リストを消したときは、すでに「その他」の URL に変えてあるので、そのままにする)
    const current = parseView(new URLSearchParams(window.location.search));
    if (current.kind === "list" && !lists.some((l) => l.id === current.listId)) {
      window.history.replaceState(null, "", `${window.location.pathname}${viewSearch({ kind: "today" }, "all", parseQuery(new URLSearchParams(window.location.search)))}`);
    }
  }, [listMissing, lists]);

  // 古い URL(?view=inbox。ステップ8までの「インボックス」)は、「その他」の URL(?view=other)に直す
  const legacyInbox = isLegacyInboxUrl(searchParams);
  useEffect(() => {
    if (!legacyInbox) return;
    const params = new URLSearchParams(window.location.search);
    window.history.replaceState(
      null,
      "",
      `${window.location.pathname}${viewSearch({ kind: "other" }, parseStatus(params), parseQuery(params))}`,
    );
  }, [legacyInbox]);

  // --- 検索を始める・言葉を変える・やめる ---
  // 始めるときだけ履歴を1つ積む(「戻る」で検索をやめられるように)。詳細を開いていたら閉じる
  function startSearch(q: string) {
    searchOpenRef.current = true;
    searchPushed.current = selectedId === null; // 詳細から始めたときは、やめるときに「戻る」を使わない
    openedFromList.current = false;
    window.history.pushState(null, "", `/tasks${viewSearch(view, status, q)}`);
    setSearchOpen(true);
    setSearchDoneCollapsed(false);
  }

  // 言葉を URL に書く(少し待ってから。詳細を開いていれば、その URL のまま q だけ変える)
  function writeSearchUrl(q: string) {
    cancelSearchUrl();
    searchTimer.current = window.setTimeout(() => {
      searchTimer.current = null;
      const params = new URLSearchParams(window.location.search);
      if (!params.has("q")) return; // その間に検索をやめていた
      params.set("q", q);
      window.history.replaceState(null, "", `${window.location.pathname}?${params.toString()}`);
    }, SEARCH_URL_DELAY);
  }

  // 書きかけの言葉を、すぐ URL に書く(詳細を開く前など)
  function flushSearchUrl() {
    if (searchTimer.current === null) return;
    cancelSearchUrl();
    const params = new URLSearchParams(window.location.search);
    if (!params.has("q")) return;
    params.set("q", searchQuery);
    window.history.replaceState(null, "", `${window.location.pathname}?${params.toString()}`);
  }

  // 探す言葉が決まったとき(1文字ごと。日本語の変換中は確定してから)
  function applySearch(value: string) {
    setSearchQuery(value);
    if (!searchOpenRef.current) {
      // PC: 1文字目を打ったら検索を始める(空白だけのときは始めない)
      if (value.trim() !== "") startSearch(value);
      return;
    }
    // PC で入力を全部消したら、検索をやめて元の画面に戻る(スマホは ‹ で戻るので、空でも検索の画面のまま)
    if (value === "" && !isMobile()) {
      stopSearch();
      return;
    }
    writeSearchUrl(value);
  }

  function onSearchInput(value: string, composing: boolean) {
    setSearchInput(value);
    if (!composing) applySearch(value);
  }

  // スマホの虫眼鏡: 検索の画面に切り替えて、すぐ入力できるようにする。
  // iPhone でキーボードを開くため、押した処理の中で画面を描き、そのまま入力欄にカーソルを入れる
  function openMobileSearch() {
    flushSync(() => {
      setSearchInput("");
      setSearchQuery("");
      startSearch("");
    });
    searchInputRef.current?.focus();
    window.scrollTo(0, 0);
  }

  // 検索をやめて、検索を始める前の画面に戻る(PC の ×・Esc、スマホの ‹)
  function stopSearch() {
    const wasOpen = searchOpenRef.current;
    const canGoBack = searchPushed.current && (selectedId === null || openedFromList.current);
    const steps = selectedId === null ? 1 : 2; // 結果から詳細を開いていたら、その分も戻る
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur(); // 詳細の入力中なら先に保存させる
    flushSync(() => resetSearch());
    if (wasOpen) {
      openedFromList.current = false;
      if (canGoBack) window.history.go(-steps);
      else window.history.replaceState(null, "", `/tasks${viewSearch(view, status)}`);
    }
    // 次の操作の場所へカーソルを戻す(PC は検索欄、スマホは虫眼鏡)
    if (isMobile()) searchButtonRef.current?.focus();
    else searchInputRef.current?.focus();
  }

  // スマホの ×: 入力だけを消して、カーソルは入力欄に残す
  function clearSearch() {
    setSearchInput("");
    setSearchQuery("");
    if (searchOpenRef.current) writeSearchUrl("");
    searchInputRef.current?.focus();
  }

  // 「戻る」「進む」で URL が変わったら、検索の状態を URL に合わせる
  useEffect(() => {
    const onPop = () => {
      const q = parseQuery(new URLSearchParams(window.location.search));
      cancelSearchUrl();
      searchOpenRef.current = q !== null;
      if (q === null) searchPushed.current = false;
      setSearchOpen(q !== null);
      setSearchInput(q ?? "");
      setSearchQuery(q ?? "");
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [cancelSearchUrl]);

  // 検索中の Esc で検索をやめる(詳細パネル・ダイアログ・メニューが開いているときは、そちらが先に閉じる)
  const stopSearchRef = useRef(stopSearch);
  useEffect(() => {
    stopSearchRef.current = stopSearch;
  });
  useEffect(() => {
    if (!searchOpen || selected || selecting) return; // 選択中の Esc は、まず選択をやめる(下)
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.isComposing || e.defaultPrevented) return;
      if (document.querySelector("dialog[open]")) return;
      e.preventDefault(); // 入力欄の「Esc で文字を消す」ではなく、検索をやめる
      stopSearchRef.current();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [searchOpen, selected, selecting]);

  // --- 詳細パネルを開く・閉じる ---
  function openTask(id: string) {
    if (id === selectedId) return;
    flushSearchUrl(); // 打ちかけの検索の言葉も URL に入れてから開く(閉じたとき同じ結果に戻れるように)
    const url = `/tasks/${id}${window.location.search}`;
    if (selectedId) {
      window.history.replaceState(null, "", url);
    } else {
      window.history.pushState(null, "", url);
      openedFromList.current = true;
    }
  }

  const closePanel = useCallback(() => {
    // 入力中の欄があれば、先にフォーカスを外して自動保存させる
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    if (openedFromList.current) {
      openedFromList.current = false;
      window.history.back();
    } else {
      window.history.replaceState(null, "", `/tasks${window.location.search}`);
    }
  }, []);

  // --- 設定を開く・閉じる(詳細パネルと同じく、アプリの中から開いたときだけ「戻る」で閉じる) ---
  function openSettings() {
    setDrawerOpen(false);
    if (settingsOpen) return;
    const url = `${SETTINGS_PATH}${window.location.search}`;
    if (selectedId) {
      window.history.replaceState(null, "", url);
    } else {
      window.history.pushState(null, "", url);
      openedFromList.current = true;
    }
  }

  // スマホの「‹ メニュー」: 設定を閉じて、メニューを開き直す
  function backToMenu() {
    closePanel();
    setDrawerOpen(true);
  }

  // 「戻る」で閉じたとき(popstate)は、次に閉じるとき「戻る」を使わない
  useEffect(() => {
    const onPop = () => {
      const path = window.location.pathname;
      if (!DETAIL_PATH.test(path) && path !== SETTINGS_PATH) openedFromList.current = false;
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  // Esc キーで閉じる(確認ダイアログ・スマホのメニュー・リストのメニューが開いているときは、そちらが先に閉じる)
  useEffect(() => {
    if (!selected) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.isComposing || e.defaultPrevented) return;
      if (document.querySelector("dialog[open]")) return;
      closePanel();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [selected, closePanel]);

  // URL の ID が自分のタスクに無い(消した・他人の ID 等)ときは一覧に戻す
  useEffect(() => {
    if (selectedId && !tasks.some((t) => t.id === selectedId)) {
      openedFromList.current = false;
      window.history.replaceState(null, "", `/tasks${window.location.search}`);
    }
  }, [selectedId, tasks]);

  // --- 追加(今開いているビューに合わせる: リストならそのリスト、「今日」なら期限を今日に) ---
  async function addTask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const listId = view.kind === "list" ? view.listId : null;
    const dueDate = view.kind === "today" ? todayLocal() : null;
    const parsed = createTaskSchema.safeParse({ title, listId, dueDate });
    if (!parsed.success) {
      setTitleError(parsed.error.issues[0]?.message ?? "titleRequired");
      return;
    }
    setTitleError(null);
    setListError(null);
    // 「完了」タブを開いていたら、追加した行が見えるように「すべて」に戻す
    if (status === "done") setStatus("all");

    // 1. 仮の行を先に出す(ID は保存後に本物と入れ替える)
    const tempId = `temp-${crypto.randomUUID()}`;
    const temp: TaskDTO = {
      id: tempId,
      title: parsed.data.title,
      description: null,
      status: "todo",
      priority: "medium",
      dueDate,
      completedAt: null,
      createdAt: new Date().toISOString(),
      listId,
    };
    setTasks((prev) => sortTasks([...prev, temp]));
    setTitle("");

    // 2. 保存する
    try {
      const res = await send("/api/tasks", "POST", parsed.data);
      if (!res.ok) throw await readError(res, SAVE_ERROR);
      const saved = (await res.json()) as TaskDTO;
      setTasks((prev) => sortTasks(prev.map((t) => (t.id === tempId ? saved : t))));
    } catch (error) {
      // 3. 失敗したら仮の行を消し、入力欄に文字を戻す
      setTasks((prev) => prev.filter((t) => t.id !== tempId));
      setTitle((current) => current || parsed.data.title);
      setListError(messageOf(error, SAVE_ERROR));
    }
  }

  // --- 編集・完了の切り替え・リストの移動(送った項目だけを変える) ---
  async function updateTask(id: string, patch: TaskPatch, from: "list" | "panel"): Promise<boolean> {
    const before = tasks.find((t) => t.id === id);
    if (!before) return false;
    const keys = Object.keys(patch) as (keyof TaskPatch)[];
    if (from === "list") setListError(null);
    else setPanelError(null);

    // 1. 先に画面を変える(完了にした行は「完了」の側へ移る)
    const completedAt =
      patch.status === undefined ? undefined : patch.status === "done" ? new Date().toISOString() : null;
    setTasks((prev) =>
      sortTasks(
        prev.map((t) =>
          t.id === id ? { ...t, ...patch, ...(completedAt !== undefined ? { completedAt } : {}) } : t,
        ),
      ),
    );

    // 2. 保存する
    try {
      const res = await send(`/api/tasks/${id}`, "PATCH", patch);
      if (!res.ok) throw await readError(res, SAVE_ERROR);
      const saved = (await res.json()) as TaskDTO;
      // 送った項目だけをサーバーの値でそろえる(その間に別の項目を変えていても消さない)
      setTasks((prev) =>
        sortTasks(
          prev.map((t) => {
            if (t.id !== id) return t;
            const next = { ...t };
            for (const k of keys) Object.assign(next, { [k]: saved[k] });
            if (patch.status !== undefined) next.completedAt = saved.completedAt;
            return next;
          }),
        ),
      );
      if (from === "panel") setSavedTaskId(id);
      return true;
    } catch (error) {
      // 3. 失敗したら、変えた項目だけを元に戻す
      setTasks((prev) =>
        sortTasks(
          prev.map((t) => {
            if (t.id !== id) return t;
            const next = { ...t };
            for (const k of keys) Object.assign(next, { [k]: before[k] });
            if (patch.status !== undefined) next.completedAt = before.completedAt;
            return next;
          }),
        ),
      );
      const message = messageOf(error, SAVE_ERROR);
      if (from === "list") setListError(message);
      else setPanelError({ taskId: id, message });
      return false;
    }
  }

  // --- タスクの削除(確認ダイアログで OK を押したあとに呼ばれる) ---
  async function deleteTask(task: TaskDTO) {
    setListError(null);
    // 1. 先に一覧から消して、パネルを閉じる
    setTasks((prev) => prev.filter((t) => t.id !== task.id));
    closePanel();
    // 2. 削除する
    try {
      const res = await send(`/api/tasks/${task.id}`, "DELETE");
      if (!res.ok) throw await readError(res, DELETE_ERROR);
    } catch (error) {
      // 3. 失敗したら一覧に戻す
      setTasks((prev) => sortTasks([...prev, task]));
      setListError(messageOf(error, DELETE_ERROR));
    }
  }

  // --- リストの作成。ID が決まってから開くので、保存を待ってから一覧に足す ---
  async function createList(name: string): Promise<string | null> {
    try {
      const res = await send("/api/lists", "POST", { name });
      if (!res.ok) throw await readError(res, SAVE_ERROR);
      const saved = (await res.json()) as ListDTO;
      setLists((prev) => [...prev, saved]);
      navigate({ kind: "list", listId: saved.id });
      return null;
    } catch (error) {
      return messageOf(error, SAVE_ERROR);
    }
  }

  // --- リストの名前・色の変更(先に画面を変える)。失敗したらエラー文言を返す ---
  async function updateList(id: string, patch: { name?: string; color?: string }): Promise<string | null> {
    const before = lists.find((l) => l.id === id);
    if (!before) return null;
    setListError(null);
    setLists((prev) => prev.map((l) => (l.id === id ? { ...l, ...patch } : l)));
    try {
      const res = await send(`/api/lists/${id}`, "PATCH", patch);
      if (!res.ok) throw await readError(res, SAVE_ERROR);
      return null;
    } catch (error) {
      setLists((prev) => prev.map((l) => (l.id === id ? { ...l, name: before.name, color: before.color } : l)));
      const message = messageOf(error, SAVE_ERROR);
      if (patch.name === undefined) setListError(message); // 色の失敗は一覧の上に出す(名前は入力欄の下に出る)
      return message;
    }
  }

  // --- リストの削除。中のタスクは「その他」へ移る(仕様書 第8章 ルール3) ---
  async function deleteList(list: ListDTO) {
    setListError(null);
    const index = lists.findIndex((l) => l.id === list.id);
    const movedIds = tasks.filter((t) => t.listId === list.id).map((t) => t.id);
    // 1. 先に画面から消し、中のタスクを「その他」へ。そのリストを開いていたら「その他」を開く
    setLists((prev) => prev.filter((l) => l.id !== list.id));
    setTasks((prev) => prev.map((t) => (t.listId === list.id ? { ...t, listId: null } : t)));
    if (view.kind === "list" && view.listId === list.id) {
      window.history.replaceState(null, "", `/tasks${viewSearch({ kind: "other" }, "all", parseQuery(new URLSearchParams(window.location.search)))}`);
    }
    // 2. 削除する
    try {
      const res = await send(`/api/lists/${list.id}`, "DELETE");
      if (!res.ok) throw await readError(res, DELETE_ERROR);
    } catch (error) {
      // 3. 失敗したら、リストと中のタスクを元に戻す
      setLists((prev) => {
        const next = [...prev];
        next.splice(Math.min(index, next.length), 0, list);
        return next;
      });
      setTasks((prev) => prev.map((t) => (movedIds.includes(t.id) ? { ...t, listId: list.id } : t)));
      setListError(messageOf(error, DELETE_ERROR));
    }
  }

  // --- まとめて操作(仕様書 F-21) ---
  // 「すべて選択」で選ぶのは、今のビューと絞り込みタブの中で見えているタスクだけ(畳んである「完了」の中は選ばない)
  const visibleIds = (
    searchOpen
      ? searchSections.map((s) => ({ tasks: s.tasks, hidden: s.done && searchDoneCollapsed }))
      : waitingForToday
        ? []
        : sections.map((s) => ({ tasks: s.tasks, hidden: s.done && status === "all" && doneCollapsed }))
  )
    .flatMap((s) => (s.hidden ? [] : s.tasks.map((x) => x.id)))
    .filter((id) => !id.startsWith("temp-")); // 保存中の行は選べない
  // 選んでいて、今見えているもの(見えている順)。操作するのはこれだけ
  const pickedIds = visibleIds.filter((id) => picked.has(id));
  const allPicked = visibleIds.length > 0 && pickedIds.length === visibleIds.length;

  // 別のビュー・タブに移った・検索の言葉を変えたら、選択モードを抜ける(選んだものは消える)
  const selectionScope = searchOpen ? `search:${searchQuery}` : viewSearch(view, status);
  const [pickScope, setPickScope] = useState(selectionScope);
  if (pickScope !== selectionScope) {
    setPickScope(selectionScope);
    if (selecting) {
      setSelecting(false);
      setPicked(new Set());
      setConfirmingBulkDelete(false);
    }
  }

  function startSelecting() {
    if (selectedId) closePanel(); // 詳細を開いていたら閉じる
    setListError(null);
    flushSync(() => {
      setSelecting(true);
      setPicked(new Set());
    });
    // キーボードで続けて選べるように、最初の行へ
    document.querySelector<HTMLInputElement>("[data-pick]")?.focus({ preventScroll: true });
  }

  function stopSelecting(returnFocus = true) {
    flushSync(() => {
      setSelecting(false);
      setPicked(new Set());
      setConfirmingBulkDelete(false);
    });
    if (returnFocus) selectButtonRef.current?.focus({ preventScroll: true });
  }

  function togglePick(id: string) {
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleAll() {
    setPicked(allPicked ? new Set() : new Set(visibleIds));
  }

  const hideNotice = useCallback(() => setNotice(null), []);
  const noticeSeq = useRef(0); // 同じ文が続いても、出し直して時間を数え直すための番号
  function showNotice(text: string) {
    noticeSeq.current += 1;
    setNotice({ id: noticeSeq.current, text });
  }

  // 失敗したとき: 選択モードに戻し、同じものを選んだ状態にする(そのままもう一度押せるように)
  function restoreSelection(ids: string[], error: unknown, fallback: ErrorKey) {
    setSelecting(true);
    setPicked(new Set(ids));
    setListError(messageOf(error, fallback));
  }

  // まとめてリスト(または「その他」)に移す。先に画面を変え、全部保存できたらお知らせを出す
  async function bulkMove(listId: string | null) {
    const ids = pickedIds;
    if (ids.length === 0) return;
    const idSet = new Set(ids);
    const before = new Map(tasks.filter((x) => idSet.has(x.id)).map((x) => [x.id, x.listId]));
    const name = listId ? (lists.find((l) => l.id === listId)?.name ?? "") : t.common.other;
    setListError(null);
    setTasks((prev) => prev.map((x) => (idSet.has(x.id) ? { ...x, listId } : x)));
    stopSelecting();
    try {
      const res = await send("/api/tasks/bulk", "POST", { action: "move", ids, listId });
      if (!res.ok) throw await readError(res, MOVE_ERROR);
      showNotice(t.bulk.moved(ids.length, name));
    } catch (error) {
      setTasks((prev) => prev.map((x) => (before.has(x.id) ? { ...x, listId: before.get(x.id) ?? null } : x)));
      restoreSelection(ids, error, MOVE_ERROR);
    }
  }

  // まとめて削除(確認ダイアログで「○件を削除」を押したあと)
  async function bulkDelete() {
    const ids = pickedIds;
    setConfirmingBulkDelete(false);
    if (ids.length === 0) return;
    const idSet = new Set(ids);
    const removed = tasks.filter((x) => idSet.has(x.id));
    setListError(null);
    setTasks((prev) => prev.filter((x) => !idSet.has(x.id)));
    stopSelecting();
    try {
      const res = await send("/api/tasks/bulk", "POST", { action: "delete", ids });
      if (!res.ok) throw await readError(res, DELETE_ERROR);
      showNotice(t.bulk.deleted(ids.length));
    } catch (error) {
      setTasks((prev) => sortTasks([...prev, ...removed]));
      restoreSelection(ids, error, DELETE_ERROR);
    }
  }

  // 削除の確認の本文: 3件まではタイトル(長いものは 30文字で切る)、4件以上は件数だけ
  function bulkDeleteMessage() {
    if (pickedIds.length > 3) return t.bulk.deleteMany(pickedIds.length);
    const titles = pickedIds.map((id) => {
      const chars = [...(tasks.find((x) => x.id === id)?.title ?? "")];
      return chars.length > 30 ? `${chars.slice(0, 30).join("")}…` : chars.join("");
    });
    return t.bulk.deleteFew(titles);
  }

  // 選択中の Esc で選択をやめる(確認ダイアログ・メニューが開いているときは、そちらが先に閉じる)
  const stopSelectingRef = useRef(stopSelecting);
  useEffect(() => {
    stopSelectingRef.current = stopSelecting;
  });
  useEffect(() => {
    if (!selecting) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.isComposing || e.defaultPrevented) return;
      if (document.querySelector("dialog[open]")) return;
      e.preventDefault();
      stopSelectingRef.current();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [selecting]);

  const bulkCommon = {
    count: pickedIds.length,
    allPicked,
    canPickAll: visibleIds.length > 0,
    onToggleAll: toggleAll,
    onCancel: () => stopSelecting(),
  };
  const bulkActions = {
    count: pickedIds.length,
    lists,
    onMove: (listId: string | null) => void bulkMove(listId),
    onDelete: () => setConfirmingBulkDelete(true),
  };
  // 行に渡す: 選択モードなら、行を押すと選ぶ / 外す
  const pickProps = (id: string) =>
    selecting ? { pick: { picked: picked.has(id), onPick: togglePick } } : {};

  const closeDrawer = useCallback(() => setDrawerOpen(false), []);
  const sidebarProps = {
    user,
    lists,
    counts,
    view: searchOpen ? null : view, // 検索中は、サイドバーのどの項目にも印を付けない
    taskCountInList: (listId: string) => tasks.filter((t) => t.listId === listId).length,
    onNavigate: navigate,
    onCreateList: createList,
    onUpdateList: updateList,
    onDeleteList: deleteList,
    onOpenSettings: openSettings,
  };

  const displayName = user.name || user.email;
  const placeholder =
    view.kind === "today"
      ? t.board.placeholderToday
      : view.kind === "list"
        ? t.board.placeholderList(viewName)
        : t.board.placeholderOther; // 「すべて」と「その他」から追加すると「その他」に入る

  return (
    <div className={`${styles.app} ${selected ? styles.hasPanel : ""}`}>
      {/* サイドバー(PC) */}
      <aside className={styles.sidebar}>
        <Sidebar variant="sidebar" {...sidebarProps} />
      </aside>

      {/* スマホのメニュー(☰ で開く) */}
      <Drawer open={drawerOpen} onClose={closeDrawer}>
        <Sidebar variant="drawer" {...sidebarProps} onClose={closeDrawer} />
      </Drawer>

      <main
        className={`${styles.main} ${searchOpen ? styles.searching : ""} ${selecting ? styles.selecting : ""}`}
      >
        {/* スマホの選択中は、上部を「キャンセル / ○件を選択 / すべて選択」にする(検索中も) */}
        {selecting && <BulkTop {...bulkCommon} />}
        {/* スマホの上部バー(サイドバーの代わり)。検索中は、代わりに検索欄を出す */}
        {!searchOpen && !selecting && (
          <header className={styles.mobileTop}>
            <button
              type="button"
              className={styles.menuButton}
              aria-label={t.nav.openMenu}
              aria-haspopup="dialog"
              aria-expanded={drawerOpen}
              onClick={() => setDrawerOpen(true)}
            >
              <MenuIcon />
            </button>
            <div className={styles.topRight}>
              <button
                ref={searchButtonRef}
                type="button"
                className={styles.menuButton}
                aria-label={t.search.label}
                onClick={openMobileSearch}
              >
                <SearchIcon size={22} strokeWidth={1.75} />
              </button>
              <div className={styles.avatar} aria-hidden="true">
                {displayName.slice(0, 1).toUpperCase()}
              </div>
            </div>
          </header>
        )}

        <div className={styles.mainInner}>
          <SearchBar
            inputRef={searchInputRef}
            open={searchOpen}
            value={searchInput}
            onInput={onSearchInput}
            onCompositionEnd={applySearch}
            onStop={stopSearch}
            onClear={clearSearch}
          />

          {searchOpen ? (
            <>
              {/* 結果の件数・見つからないことを、読み上げでも伝える */}
              <p className={styles.srOnly} role="status">
                {hasTerms ? (matches.size > 0 ? t.search.count(matches.size) : t.search.notFound(searchQuery.trim())) : ""}
              </p>
              {!hasTerms ? (
                <SearchBefore />
              ) : matches.size === 0 ? (
                <SearchEmpty query={searchQuery.trim()} />
              ) : (
                <>
                  <SearchHead
                    query={searchQuery.trim()}
                    count={matches.size}
                    action={
                      !selecting && visibleIds.length > 0 ? (
                        <SelectButton buttonRef={selectButtonRef} onClick={startSelecting} />
                      ) : null
                    }
                  />
                  {selecting && (
                    <>
                      <BulkBar {...bulkCommon} {...bulkActions} />
                      <BulkHint />
                    </>
                  )}
                  {searchSections.map((section) => {
                    const collapsed = section.done && searchDoneCollapsed;
                    const sectionId = `search-${section.key}`;
                    return (
                      <section key={section.key} className={styles.section} aria-labelledby={`sec-${sectionId}`}>
                        {section.done ? (
                          <h2 className={styles.secH} id={`sec-${sectionId}`}>
                            <button
                              type="button"
                              className={`${styles.toggle} ${collapsed ? styles.toggleClosed : ""}`}
                              aria-expanded={!collapsed}
                              aria-controls={`rows-${sectionId}`}
                              onClick={() => setSearchDoneCollapsed((v) => !v)}
                            >
                              <ChevronDownIcon className={styles.toggleIcon} />
                              {t.board.sections[section.key]}
                              <span className={styles.n}>{section.tasks.length}</span>
                            </button>
                          </h2>
                        ) : (
                          <h2 className={styles.secH} id={`sec-${sectionId}`}>
                            {t.board.sections[section.key]}
                            <span className={styles.n}>{section.tasks.length}</span>
                          </h2>
                        )}
                        <ul className={styles.rows} id={`rows-${sectionId}`} hidden={collapsed}>
                          {section.tasks.map((task) => (
                            <TaskRow
                              key={task.id}
                              task={task}
                              today={today}
                              showList
                              inTodayView={false}
                              showCreated={sort === "created"}
                              list={task.listId ? lists.find((l) => l.id === task.listId) : undefined}
                              selected={task.id === selectedId}
                              match={matches.get(task.id)}
                              {...pickProps(task.id)}
                              onOpen={openTask}
                              onToggle={(x) =>
                                updateTask(x.id, { status: x.status === "done" ? "todo" : "done" }, "list")
                              }
                            />
                          ))}
                        </ul>
                      </section>
                    );
                  })}
                  {!selecting && <SearchExitHint />}
                </>
              )}
              {listError && (
                <p className={styles.formError} role="alert">
                  <AlertIcon />
                  {errorText(t, listError)}
                </p>
              )}
            </>
          ) : (
          <>
          <header className={styles.pageHead}>
            <div className={styles.titleRow}>
              {view.kind === "all" ? (
                // 「すべて」: 見出しの上に小さく「全リストのタスク」(デザイン v2 の All.html)
                <div>
                  <p className={styles.eyebrow}>{t.board.allEyebrow}</p>
                  <h1>{viewName}</h1>
                </div>
              ) : (
                <h1>{viewName}</h1>
              )}
              {view.kind === "today" && today && <span className={styles.date}>{headingDate(today, lang)}</span>}
            </div>
            {view.kind === "all" ? (
              // 「すべて」はバーを出さず、文字だけ「未完了 ○件・完了 ○件」
              <span className={styles.summary}>{t.board.allSummary(tabCounts.todo, tabCounts.done)}</span>
            ) : tabCounts.all > 0 && (
              <div className={styles.progress}>
                <div
                  className={styles.bar}
                  role="progressbar"
                  aria-valuemin={0}
                  aria-valuemax={tabCounts.all}
                  aria-valuenow={tabCounts.done}
                  aria-label={view.kind === "today" ? t.board.progressToday : t.board.progressAll}
                >
                  <i style={{ width: `${(tabCounts.done / tabCounts.all) * 100}%` }} />
                </div>
                <span className={styles.progressLabel}>
                  {t.board.progress(tabCounts.all, tabCounts.done)}
                </span>
              </div>
            )}
          </header>

          {/* 追加欄(PC は上部、スマホは画面下に固定)。選択中は出さない */}
          {!selecting && (
          <form className={styles.quick} onSubmit={addTask} noValidate>
            <PlusIcon className={styles.quickIcon} />
            <label className={styles.srOnly} htmlFor="quick-add">
              {t.board.newTask}
            </label>
            <input
              id="quick-add"
              className={styles.quickInput}
              placeholder={placeholder}
              autoComplete="off"
              enterKeyHint="done"
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                setTitleError(null);
              }}
              aria-invalid={titleError ? true : undefined}
              aria-describedby={titleError ? "quick-add-err" : undefined}
            />
            <button className={styles.addButton} type="submit" aria-label={t.board.add}>
              <span className={styles.addLabel}>{t.board.add}</span>
              <PlusIcon size={20} className={styles.addIcon} />
            </button>
          </form>
          )}
          {(titleError || listError) && (
            <p className={styles.formError} id="quick-add-err" role="alert">
              <AlertIcon />
              {errorText(t, (titleError ?? listError) as string)}
            </p>
          )}

          {/* 絞り込み(すべて / 未完了 / 完了)と件数。「選択」と並び替えは、PC はタブの右、スマホはタブの下。
              選択中は、代わりに操作バー(PC)を出す */}
          {selecting ? (
            <>
              <BulkBar {...bulkCommon} {...bulkActions} />
              <BulkHint viewName={viewName} />
            </>
          ) : (
          <div className={styles.filterRow}>
            <div className={styles.tabs} role="group" aria-label={t.board.filter}>
              {TABS.map((key) => (
                <button key={key} type="button" aria-pressed={status === key} onClick={() => setStatus(key)}>
                  {t.board.tabs[key]}
                  {!waitingForToday && <span className={styles.tabCount}>{tabCounts[key]}</span>}
                </button>
              ))}
            </div>
            <div className={styles.filterTools}>
              {visibleIds.length > 0 && <SelectButton buttonRef={selectButtonRef} onClick={startSelecting} />}
              <SortMenu sort={sort} onChange={changeSort} />
            </div>
          </div>
          )}

          {waitingForToday ? null : sections.length === 0 ? (
            <p className={styles.empty}>
              {/* 「完了」タブだけは、追加を促さずに「まだない」ことを伝える */}
              {status === "done" ? t.board.emptyDone : t.board.empty}
            </p>
          ) : (
            sections.map((section) => {
              // 「すべて」タブの「完了」は畳める
              const collapsible = section.done && status === "all";
              const collapsed = collapsible && doneCollapsed;
              return (
                <section key={section.key} className={styles.section} aria-labelledby={`sec-${section.key}`}>
                  {collapsible ? (
                    <h2 className={styles.secH} id={`sec-${section.key}`}>
                      <button
                        type="button"
                        className={`${styles.toggle} ${collapsed ? styles.toggleClosed : ""}`}
                        aria-expanded={!collapsed}
                        aria-controls={`rows-${section.key}`}
                        onClick={() => setDoneCollapsed((v) => !v)}
                      >
                        <ChevronDownIcon className={styles.toggleIcon} />
                        {t.board.sections[section.key]}
                        <span className={styles.n}>{section.tasks.length}</span>
                      </button>
                    </h2>
                  ) : (
                    <h2 className={`${styles.secH} ${section.danger ? styles.secDanger : ""}`} id={`sec-${section.key}`}>
                      {t.board.sections[section.key]}
                      <span className={styles.n}>{section.tasks.length}</span>
                    </h2>
                  )}
                  <ul className={styles.rows} id={`rows-${section.key}`} hidden={collapsed}>
                    {section.tasks.map((t) => (
                      <TaskRow
                        key={t.id}
                        task={t}
                        today={today}
                        showList={view.kind === "today" || view.kind === "all"}
                        inTodayView={view.kind === "today"}
                        showCreated={sort === "created"}
                        list={t.listId ? lists.find((l) => l.id === t.listId) : undefined}
                        selected={t.id === selectedId}
                        {...pickProps(t.id)}
                        onOpen={openTask}
                        onToggle={(task) =>
                          updateTask(task.id, { status: task.status === "done" ? "todo" : "done" }, "list")
                        }
                      />
                    ))}
                  </ul>
                </section>
              );
            })
          )}
          </>
          )}
        </div>
      </main>

      {/* 選択中は詳細を開かない */}
      {selected && !selecting && (
        <TaskPanel
          key={selected.id}
          task={selected}
          lists={lists}
          backLabel={searchOpen ? t.search.results : viewName}
          today={today}
          saved={savedTaskId === selected.id}
          error={panelError?.taskId === selected.id ? errorText(t, panelError.message) : null}
          onUpdate={(patch) => updateTask(selected.id, patch, "panel")}
          onDelete={() => deleteTask(selected)}
          onClose={closePanel}
        />
      )}

      {selecting && <BulkDock {...bulkActions} />}
      {confirmingBulkDelete && (
        <ConfirmDialog
          title={t.bulk.deleteTitle(pickedIds.length)}
          message={bulkDeleteMessage()}
          confirmLabel={t.bulk.deleteConfirm(pickedIds.length)}
          onCancel={() => setConfirmingBulkDelete(false)}
          onConfirm={() => void bulkDelete()}
        />
      )}
      <Notice notice={notice} onDone={hideNotice} />

      {settingsOpen && <Settings user={user} onClose={closePanel} onBackToMenu={backToMenu} />}
    </div>
  );
}

// スマホのメニュー(sp-menu.html)。<dialog> の showModal() で開くので、背景は操作できず、Esc でも閉じる
function Drawer({ open, onClose, children }: { open: boolean; onClose: () => void; children: ReactNode }) {
  const { t } = useI18n();
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  // 画面を広げて PC の表示になったら閉じる
  useEffect(() => {
    if (!open) return;
    const mq = window.matchMedia("(min-width: 768px)");
    const onChange = () => {
      if (mq.matches) onClose();
    };
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, [open, onClose]);

  return (
    <dialog
      ref={ref}
      className={styles.drawer}
      aria-label={t.nav.menu}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose(); // メニューの外(暗い所)を押したら閉じる
      }}
    >
      {open && children}
    </dialog>
  );
}

function TaskRow({
  task,
  today,
  showList,
  inTodayView,
  showCreated,
  list,
  selected,
  match,
  pick,
  onOpen,
  onToggle,
}: {
  task: TaskDTO;
  today: string | null;
  showList: boolean; // 「今日」と「すべて」では、行にリスト名を出す(仕様書 第5章)
  inTodayView: boolean;
  showCreated: boolean; // 作成日順のときは、行に作成日を出す(PC は右端、スマホは2段目の最後)
  list: ListDTO | undefined;
  selected: boolean;
  match?: SearchMatch; // 検索結果の行: 一致した所に色を付け、「タイトルに一致 / メモに一致」を出す
  // まとめて操作の選択モード: 丸いチェックの代わりに四角い選択ボックスを出し、行を押すと選ぶ / 外す
  pick?: { picked: boolean; onPick: (id: string) => void };
  onOpen: (id: string) => void;
  onToggle: (task: TaskDTO) => void;
}) {
  const { lang, t } = useI18n();
  const isDone = task.status === "done";
  const isSaving = task.id.startsWith("temp-");
  const isHigh = task.priority === "high";
  const overdue = today !== null && isOverdue(task, today);
  // 「今日」ビューの「今日」の行には、期限の「今日」は出さない(見出しでわかるため)
  const showDue = task.dueDate !== null && today !== null && !(inTodayView && task.dueDate === today);
  // 作成日は端末の日付で出すので、端末の日付がわかってから(today が決まってから)出す
  const created = showCreated && today !== null ? t.panel.created(localMonthDay(task.createdAt, lang)) : null;
  // 検索結果では「メモあり」の代わりに「タイトルに一致 / メモに一致」を出す(デザイン v2 の Search.html)
  const showMemoMark = !match && task.description;
  const hasMeta = showDue || showList || showMemoMark || created || match;

  // 行の本文(タイトル・メモの一致・2段目)。ふだんの行と選択モードの行で同じものを出す
  const body = (
    <>
      <span className={`${styles.taskTitle} ${isHigh && !isDone ? styles.isStrong : ""}`}>
        {match ? <Highlighted text={task.title} ranges={match.titleRanges} /> : task.title}
      </span>
      {/* メモに一致したときは、メモの一致した所の前後を1行で出す */}
      {match?.snippet && (
        <span className={styles.snippet}>
          {t.search.memoPrefix} {match.snippet.cutStart && "…"}
          <Highlighted text={match.snippet.text} ranges={match.snippet.ranges} />
        </span>
      )}
      {hasMeta && (
        <span className={styles.meta}>
          {showDue && task.dueDate && today && (
            <span className={overdue ? styles.overdue : undefined}>
              <CalendarIcon />
              {dueLabel(task.dueDate, today, lang)}
              {overdue && <span className={styles.srOnly}>{t.board.overdueSr}</span>}
            </span>
          )}
          {showList && (
            <span>
              {list && <i className={styles.swatch} style={colorStyle(list.color)} aria-hidden="true" />}
              {list?.name ?? t.common.other}
            </span>
          )}
          {showMemoMark && (
            <span>
              <MemoIcon />
              {t.board.hasMemo}
            </span>
          )}
          {match && <span>{match.field === "title" ? t.search.titleMatch : t.search.memoMatch}</span>}
          {created && <span className={styles.createdMeta}>{created}</span>}
        </span>
      )}
    </>
  );

  const side = (
    <>
      {isHigh && <FlagIcon className={styles.flag} label={t.board.highPriority} />}
      {created && (
        <span className={styles.createdSide} aria-hidden="true">
          {created}
        </span>
      )}
    </>
  );

  // 選択モード: 行全体が1つのチェックボックス(Space で選ぶ / 外す。読み上げでは行の文字が名前になる)
  if (pick) {
    return (
      <li
        className={`${styles.task} ${styles.pickRow} ${isDone ? styles.isDone : ""} ${pick.picked ? styles.isPicked : ""}`}
        aria-busy={isSaving || undefined}
      >
        <label className={styles.pick}>
          <input
            type="checkbox"
            className={styles.pickInput}
            data-pick=""
            checked={pick.picked}
            disabled={isSaving}
            onChange={() => pick.onPick(task.id)}
          />
          <span className={styles.pickBox} aria-hidden="true">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
              <path d="M5 12l5 5 9-10" />
            </svg>
          </span>
          <span className={styles.pickBody}>{body}</span>
        </label>
        {side}
      </li>
    );
  }

  return (
    <li
      className={`${styles.task} ${isDone ? styles.isDone : ""} ${selected ? styles.isSelected : ""}`}
      aria-busy={isSaving || undefined}
    >
      <button
        type="button"
        className={`${styles.check} ${isDone ? styles.checkDone : ""} ${isHigh && !isDone ? styles.checkHigh : ""}`}
        aria-label={isDone ? t.board.markTodo(task.title) : t.board.markDone(task.title)}
        aria-pressed={isDone}
        disabled={isSaving}
        onClick={() => onToggle(task)}
      >
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M5 12l5 5 9-10" />
        </svg>
      </button>
      {/* 行の本文を押すと詳細パネルが開く */}
      <button
        type="button"
        className={styles.rowMain}
        disabled={isSaving}
        aria-current={selected ? "true" : undefined}
        onClick={() => onOpen(task.id)}
      >
        {body}
      </button>
      {side}
    </li>
  );
}

// アカウントの言語に表示をそろえる(仕様書 第8章)。一覧を開いたときに1回だけ行う。
// - 別の端末で言語を変えていて、この端末の cookie と違う → アカウントの言語に切り替える(cookie も書き直す)
// - アカウントにまだ言語が無い(この機能より前からログインしたままの人)→ 今の言語をアカウントに保存する
function useAccountLanguage(accountLang: Lang | null) {
  const { lang, setLang } = useI18n();
  const done = useRef(false);
  useEffect(() => {
    if (done.current) return;
    done.current = true;
    if (accountLang === null) {
      void fetch("/api/me", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ language: lang }),
      }).catch(() => {}); // 失敗しても次のログインで保存されるので、画面には出さない
    } else if (accountLang !== lang) {
      setLang(accountLang);
    }
  }, [accountLang, lang, setLang]);
}
