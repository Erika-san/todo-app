// テストの共通の部品。
// - 使い回しのログイン状態(auth.setup.ts で作ったもの)で始める
// - テストの最初に、自分(A)のリストとタスクをアプリの API で全部消し、表示言語を日本語に戻す
//   (アプリの API を通すので、ほかの人のデータには触れない)
import { test as base, expect, request, type APIRequestContext, type Locator, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { BASE_URL } from "../../playwright.config";
import { statePath, workerEmail } from "./helpers/accounts";

export type Task = {
  id: string;
  title: string;
  description: string | null;
  status: "todo" | "done";
  priority: "high" | "medium" | "low";
  dueDate: string | null;
  completedAt: string | null;
  createdAt: string;
  listId: string | null;
};
export type List = { id: string; name: string; color: string; todoCount: number };

export class Api {
  constructor(readonly req: APIRequestContext, readonly email: string) {}

  async lists(): Promise<List[]> {
    const res = await this.req.get("/api/lists");
    expect(res.status(), "GET /api/lists").toBe(200);
    return res.json();
  }
  async tasks(): Promise<Task[]> {
    const res = await this.req.get("/api/tasks");
    expect(res.status(), "GET /api/tasks").toBe(200);
    return res.json();
  }
  async task(id: string): Promise<Task | number> {
    const res = await this.req.get(`/api/tasks/${id}`);
    return res.status() === 200 ? res.json() : res.status();
  }
  async list(name: string): Promise<List> {
    const res = await this.req.post("/api/lists", { data: { name } });
    expect(res.status(), `POST /api/lists ${name}`).toBe(201);
    return res.json();
  }
  // タスクを作る。優先度・メモ・状態は作ったあとに PATCH で変える(API の決まり)
  async task_(
    title: string,
    opts: { listId?: string | null; dueDate?: string | null; priority?: Task["priority"]; status?: Task["status"]; description?: string } = {},
  ): Promise<Task> {
    const res = await this.req.post("/api/tasks", {
      data: { title, listId: opts.listId ?? null, dueDate: opts.dueDate ?? null },
    });
    expect(res.status(), `POST /api/tasks ${title}`).toBe(201);
    let task: Task = await res.json();
    const patch: Record<string, unknown> = {};
    if (opts.priority) patch.priority = opts.priority;
    if (opts.status) patch.status = opts.status;
    if (opts.description !== undefined) patch.description = opts.description;
    if (Object.keys(patch).length) {
      const p = await this.req.patch(`/api/tasks/${task.id}`, { data: patch });
      expect(p.status(), `PATCH ${title}`).toBe(200);
      task = await p.json();
    }
    return task;
  }
  async setLanguage(language: "ja" | "en") {
    const res = await this.req.patch("/api/me", { data: { language } });
    expect(res.status(), "PATCH /api/me").toBe(200);
  }
  // 自分のタスクとリストを全部消す(試験の最初に使う)
  async reset() {
    const tasks = await this.tasks();
    if (tasks.length) {
      const res = await this.req.post("/api/tasks/bulk", { data: { action: "delete", ids: tasks.map((t) => t.id) } });
      expect(res.status(), "reset tasks").toBe(200);
    }
    for (const l of await this.lists()) {
      const res = await this.req.delete(`/api/lists/${l.id}`);
      expect(res.status(), "reset lists").toBe(204);
    }
  }
}

async function apiFor(index: number, role: "a" | "b") {
  const path = statePath(index, role);
  JSON.parse(readFileSync(path, "utf8")); // 無ければここで止まる
  const req = await request.newContext({ baseURL: BASE_URL, storageState: path });
  return new Api(req, workerEmail(index, role));
}

type Fixtures = { api: Api; apiB: Api; anon: APIRequestContext };

export const test = base.extend<Fixtures>({
  // 画面は A のログイン状態で始める
  storageState: async ({}, provide, testInfo) => {
    await provide(statePath(testInfo.parallelIndex, "a"));
  },
  api: [
    async ({}, provide, testInfo) => {
      const api = await apiFor(testInfo.parallelIndex, "a");
      await api.reset();
      await api.setLanguage("ja");
      await provide(api);
      await api.req.dispose();
    },
    { auto: true },
  ],
  apiB: async ({}, provide, testInfo) => {
    const api = await apiFor(testInfo.parallelIndex, "b");
    await api.reset();
    await provide(api);
    await api.req.dispose();
  },
  // ログインしていない API の呼び出し
  anon: async ({}, provide) => {
    const req = await request.newContext({ baseURL: BASE_URL });
    await provide(req);
    await req.dispose();
  },
});

export { expect };

// --- 日付 ---
// 東京の今日(YYYY-MM-DD)。テストは timezoneId: Asia/Tokyo で動かす
export function tokyoToday(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tokyo" }).format(new Date());
}
export function addDays(date: string, n: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
// ブラウザの時計を 2026-11-19(木)の昼(東京)に固定する。日付の文字を確かめるケースで使う。
// サーバーの時計は変わらないので、「今日完了にした」を作るケースでは使わない
export const FIXED_TODAY = "2026-11-19";
export async function fixToday(page: Page, date = FIXED_TODAY, time = "12:00:00+09:00") {
  await page.clock.setFixedTime(new Date(`${date}T${time}`));
}

// --- 画面の部品 ---
export const main = (page: Page) => page.getByRole("main");
export const sidebar = (page: Page) => page.locator("aside nav").first();
// 一覧の行(タイトルで探す)。ふつうの行と選択モードの行の両方
export const row = (page: Page, title: string | RegExp) =>
  main(page)
    .locator("li")
    .filter({ has: page.locator("[class*=taskTitle]", { hasText: typeof title === "string" ? new RegExp("^" + escapeRe(title) + "$") : title }) });
export const rowTitles = async (page: Page) =>
  (await main(page).locator("li [class*=taskTitle]").allInnerTexts()).map((s) => s.trim());
// 区切り(「未完了」「完了」など)の中の行のタイトル。見出しは「完了 2」の形なので、名前と件数だけの見出しを探す
// (「完了」で「未完了」が当たらないように)
export const sectionTitles = async (page: Page, section: string | RegExp) =>
  (
    await main(page)
      .locator("section")
      .filter({ has: page.locator("h2", { hasText: typeof section === "string" ? new RegExp("^" + escapeRe(section) + "\\s*\\d*$") : section }) })
      .locator("li [class*=taskTitle]")
      .allInnerTexts()
  ).map((s) => s.trim());
export const panel = (page: Page) => page.getByRole("complementary", { name: /タスク詳細|Task details/ });
export const checkOf = (page: Page, title: string) =>
  page.getByRole("button", { name: new RegExp(`^「${escapeRe(title)}」を(完了にする|未完了に戻す)$`) });
export const dialog = (page: Page) => page.locator("dialog[open]");

export function escapeRe(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// サイドバー(SP はメニュー)のリンクを押してビューを開く
export async function openView(page: Page, name: string | RegExp, isMobile = false) {
  if (isMobile) {
    await page.getByRole("button", { name: /メニューを開く|Open menu/ }).click();
    await page.locator("dialog[open] nav").getByRole("link", { name }).first().click();
  } else {
    await sidebar(page).getByRole("link", { name }).first().click();
  }
}

// 一覧が読み込まれて、端末の「今日」が決まるまで待つ
export async function ready(page: Page) {
  await expect(page.locator("#quick-add, [role=search] input").first()).toBeAttached();
  await expect(main(page).getByRole("group", { name: /絞り込み|Filter/ }).locator("button").first()).toContainText(/\d/);
}

export async function gotoTasks(page: Page, path = "/tasks") {
  await page.goto(path);
  await ready(page);
}

// 追加欄でタスクを足す
export async function addViaForm(page: Page, title: string) {
  await page.locator("#quick-add").fill(title);
  await page.locator("#quick-add").press("Enter");
}

// 行を押して詳細を開く
export async function openTask(page: Page, title: string) {
  await row(page, title).locator("button[class*=rowMain]").click();
  await expect(panel(page)).toBeVisible();
}

// 本文を全部記録する(通信の中身に他人のデータが入っていないかを見るため)
export function recordBodies(page: Page) {
  const bodies: { url: string; text: string }[] = [];
  page.on("response", async (r) => {
    try {
      bodies.push({ url: r.url(), text: await r.text() });
    } catch {
      /* 本文の無い答え(リダイレクト等) */
    }
  });
  return bodies;
}

export const locatorText = async (l: Locator) => (await l.innerText()).replace(/\s+/g, " ").trim();
