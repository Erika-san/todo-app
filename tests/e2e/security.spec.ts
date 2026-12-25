// 守り(TC-SEC): 他人のデータは 404、ログインしていないときは 401、入力の形のチェック、HTML の形の文字
import type { Page } from "@playwright/test";
import { test, expect, gotoTasks, row, panel, dialog, openTask, main, recordBodies, ready, type Api } from "./fixtures";

const RANDOM = "00000000-0000-4000-8000-000000000000";

async function seedB(apiB: Api) {
  const list = await apiB.list("Bのリスト");
  const inList = await apiB.task_("Bのタスク", { listId: list.id });
  const other = await apiB.task_("Bのその他");
  return { list, inList, other };
}
const err = async (res: import("@playwright/test").APIResponse) => (await res.json()).error;

test.describe("他人のデータ", () => {
  test("TC-SEC-01 他人のタスクを読む @high", async ({ api, apiB }) => {
    const b = await seedB(apiB);
    for (const id of [b.inList.id, b.other.id]) {
      const res = await api.req.get(`/api/tasks/${id}`);
      expect(res.status()).toBe(404);
      expect(await err(res)).toBe("タスクが見つかりません");
    }
  });

  test("TC-SEC-02 他人のタスクを変える @high", async ({ api, apiB }) => {
    const b = await seedB(apiB);
    const res = await api.req.patch(`/api/tasks/${b.inList.id}`, { data: { title: "x" } });
    expect(res.status()).toBe(404);
    expect(((await apiB.task(b.inList.id)) as { title: string }).title).toBe("Bのタスク");
  });

  test("TC-SEC-03 他人のタスクを消す @high", async ({ api, apiB }) => {
    const b = await seedB(apiB);
    expect((await api.req.delete(`/api/tasks/${b.other.id}`)).status()).toBe(404);
    expect(typeof (await apiB.task(b.other.id))).toBe("object");
  });

  test("TC-SEC-04 自分のタスクを他人のリストへ移す @high", async ({ api, apiB }) => {
    const b = await seedB(apiB);
    const mine = await api.task_("Aのタスク");
    const res = await api.req.patch(`/api/tasks/${mine.id}`, { data: { listId: b.list.id } });
    expect(res.status()).toBe(404);
    expect(await err(res)).toBe("リストが見つかりません");
    expect(((await api.task(mine.id)) as { listId: string | null }).listId).toBeNull();
  });

  test("TC-SEC-05 他人のリストにタスクを作る @high", async ({ api, apiB }) => {
    const b = await seedB(apiB);
    const res = await api.req.post("/api/tasks", { data: { title: "x", listId: b.list.id } });
    expect(res.status()).toBe(404);
    expect((await apiB.tasks()).filter((t) => t.listId === b.list.id)).toHaveLength(1);
    expect(await api.tasks()).toHaveLength(0);
  });

  test("TC-SEC-06 他人のリストの一覧を読む @high", async ({ api, apiB }) => {
    const b = await seedB(apiB);
    expect((await api.req.get(`/api/tasks?listId=${b.list.id}`)).status()).toBe(404);
  });

  test("TC-SEC-07 他人のリストの名前を変える・消す @high", async ({ api, apiB }) => {
    const b = await seedB(apiB);
    expect((await api.req.patch(`/api/lists/${b.list.id}`, { data: { name: "乗っ取り" } })).status()).toBe(404);
    expect((await api.req.delete(`/api/lists/${b.list.id}`)).status()).toBe(404);
    expect((await apiB.lists()).map((l) => l.name)).toEqual(["Bのリスト"]);
  });

  test("TC-SEC-08 一覧に他人のデータが混ざらない @high", async ({ api, apiB }) => {
    await seedB(apiB);
    await api.task_("Aのタスク");
    await api.list("Aのリスト");
    expect((await api.tasks()).map((t) => t.title)).toEqual(["Aのタスク"]);
    expect((await api.lists()).map((l) => l.name)).toEqual(["Aのリスト"]);
  });

  test("TC-SEC-09 まとめて移動に他人のタスクが1件混ざる @high", async ({ api, apiB }) => {
    const b = await seedB(apiB);
    const a1 = await api.task_("A1");
    const a2 = await api.task_("A2");
    const aList = await api.list("Aのリスト");
    const res = await api.req.post("/api/tasks/bulk", { data: { action: "move", ids: [a1.id, a2.id, b.other.id], listId: aList.id } });
    expect(res.status()).toBe(404);
    expect(await err(res)).toBe("見つからないタスクがありました。画面を読み直してから、もう一度お試しください");
    expect((await api.tasks()).map((t) => t.listId)).toEqual([null, null]);
    expect(((await apiB.task(b.other.id)) as { listId: string | null }).listId).toBeNull();
  });

  test("TC-SEC-10 まとめて削除に他人のタスクが1件混ざる @high", async ({ api, apiB }) => {
    const b = await seedB(apiB);
    const a1 = await api.task_("A1");
    const a2 = await api.task_("A2");
    const res = await api.req.post("/api/tasks/bulk", { data: { action: "delete", ids: [a1.id, a2.id, b.other.id] } });
    expect(res.status()).toBe(404);
    expect(await api.tasks()).toHaveLength(2);
    expect(typeof (await apiB.task(b.other.id))).toBe("object");
  });

  test("TC-SEC-11 まとめて移動の先が他人のリスト @high", async ({ api, apiB }) => {
    const b = await seedB(apiB);
    const a1 = await api.task_("A1");
    const res = await api.req.post("/api/tasks/bulk", { data: { action: "move", ids: [a1.id], listId: b.list.id } });
    expect(res.status()).toBe(404);
    expect(await err(res)).toBe("リストが見つかりません");
    expect((await api.tasks())[0].listId).toBeNull();
  });

  test("TC-SEC-12 存在しない ID が混ざる", async ({ api }) => {
    const a1 = await api.task_("A1");
    const res = await api.req.post("/api/tasks/bulk", { data: { action: "delete", ids: [a1.id, RANDOM] } });
    expect(res.status()).toBe(404);
    expect(await api.tasks()).toHaveLength(1);
  });

  test("TC-SEC-13 ids の数の境目", async ({ api }) => {
    const a1 = await api.task_("A1");
    const bulk = (ids: string[]) => api.req.post("/api/tasks/bulk", { data: { action: "move", ids, listId: null } });
    let res = await bulk([]);
    expect([res.status(), await err(res)]).toEqual([400, "タスクを1件以上選んでください"]);
    res = await bulk([a1.id, a1.id]);
    expect([res.status(), await res.json()]).toEqual([200, { count: 1 }]);
    const uuids = (n: number) => Array.from({ length: n }, (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`);
    res = await bulk(uuids(1000));
    expect(res.status()).toBe(404);
    res = await bulk(uuids(1001));
    expect([res.status(), await err(res)]).toEqual([400, "一度に操作できるのは1,000件までです"]);
  });

  test("TC-SEC-14 bulk の形の誤り", async ({ api }) => {
    const a1 = await api.task_("A1");
    for (const data of [
      { action: "archive", ids: [a1.id] },
      { action: "move", ids: [a1.id] },
      { action: "delete", ids: ["abc"] },
      { action: "delete", ids: [a1.id], extra: 1 },
    ]) {
      expect((await api.req.post("/api/tasks/bulk", { data })).status(), JSON.stringify(data)).toBe(400);
    }
  });

  test("TC-SEC-15 ログインしていないときの API @high", async ({ anon }) => {
    const headers = { cookie: "lang=ja" };
    const calls: [string, string, unknown?][] = [
      ["GET", "/api/tasks"],
      ["POST", "/api/tasks", { title: "x" }],
      ["GET", `/api/tasks/${RANDOM}`],
      ["PATCH", `/api/tasks/${RANDOM}`, { title: "x" }],
      ["DELETE", `/api/tasks/${RANDOM}`],
      ["POST", "/api/tasks/bulk", { action: "delete", ids: [RANDOM] }],
      ["GET", "/api/lists"],
      ["POST", "/api/lists", { name: "x" }],
      ["PATCH", `/api/lists/${RANDOM}`, { name: "x" }],
      ["DELETE", `/api/lists/${RANDOM}`],
      ["PATCH", "/api/me", { language: "ja" }],
    ];
    for (const [method, url, data] of calls) {
      const res = await anon.fetch(url, { method, data, headers });
      expect(res.status(), `${method} ${url}`).toBe(401);
      expect(await err(res), `${method} ${url}`).toBe("ログインしてください");
    }
  });

  test("TC-SEC-17 他人のタスクの詳細の URL @high", async ({ page, apiB }) => {
    const secret = `B-secret-${Date.now()}`;
    const b = await apiB.task_(secret, { description: `メモ ${secret}` });
    const bodies = recordBodies(page);
    await gotoTasks(page, `/tasks/${b.id}?view=all`);
    await expect(page).toHaveURL(/\/tasks\?view=all$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("すべて");
    await expect(panel(page)).toHaveCount(0);
    expect(await page.content()).not.toContain(secret);
    await gotoTasks(page, `/tasks/${b.id}`);
    await expect(page).toHaveURL(/\/tasks$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("今日");
    expect(await page.content()).not.toContain(secret);
    await page.waitForTimeout(500);
    expect(bodies.length).toBeGreaterThan(0);
    expect(bodies.filter((b) => b.text.includes(secret)).map((b) => b.url)).toEqual([]);
  });

  test("TC-SEC-18 PATCH の形の誤り", async ({ api }) => {
    const t = await api.task_("A");
    let res = await api.req.patch(`/api/tasks/${t.id}`, { data: {} });
    expect([res.status(), await err(res)]).toEqual([400, "変更する項目を指定してください"]);
    res = await api.req.patch(`/api/tasks/${t.id}`, { data: { userId: RANDOM } });
    expect([res.status(), await err(res)]).toEqual([400, "リクエストの形式が正しくありません"]);
  });

  test("TC-SEC-19 ID の形でない", async ({ api }) => {
    const res = await api.req.get("/api/tasks/abc");
    expect([400, 404]).toContain(res.status());
  });

  test("TC-SEC-20 GET /api/tasks の知らない項目", async ({ api }) => {
    expect((await api.req.get("/api/tasks?foo=1")).status()).toBe(400);
    expect((await api.req.get("/api/tasks?status=xxx")).status()).toBe(400);
  });

  test("TC-SEC-21 エラーの言語", async ({ api }) => {
    await api.setLanguage("en");
    const res = await api.req.get(`/api/tasks/${RANDOM}`);
    expect([res.status(), await err(res)]).toEqual([404, "Task not found"]);
  });

  test("TC-SEC-22 /api/me は自分の行だけ変える", async ({ api, apiB }) => {
    await apiB.setLanguage("ja");
    await api.setLanguage("en");
    // B のエラーの文が日本語のまま = B のアカウントの言語は変わっていない
    const res = await apiB.req.get(`/api/tasks/${RANDOM}`);
    expect(await err(res)).toBe("タスクが見つかりません");
  });
});

test.describe("HTML の形の文字", () => {
  const BOLD = "<b>太字</b>";
  const IMG = "<img src=x onerror=alert(1)>";
  const LINK = '<a href="javascript:alert(1)">x</a>';

  async function noInjected(page: Page) {
    const found = await page.evaluate(() => ({
      img: document.querySelectorAll("img").length,
      b: document.querySelectorAll("main b, aside b, dialog b").length,
      js: document.querySelectorAll('a[href^="javascript"]').length,
    }));
    expect(found).toEqual({ img: 0, b: 0, js: 0 });
  }

  test("TC-SEC-23 HTML の形の文字を書いても、文字のまま出て何も実行されない @high", async ({ page, api }) => {
    const alerts: string[] = [];
    const xRequests: string[] = [];
    page.on("dialog", async (d) => {
      alerts.push(d.message());
      await d.dismiss();
    });
    page.on("request", (r) => /\/x$/.test(new URL(r.url()).pathname) && xRequests.push(r.url()));
    const list = await api.list(IMG);
    await api.task_(BOLD, { listId: list.id });
    await api.task_(IMG, { listId: list.id, description: `${IMG} ${LINK} https://example.com` });
    await api.task_("ふつう", { listId: list.id });

    // ① 一覧(リストと「すべて」)とサイドバー
    await gotoTasks(page, `/tasks?list=${list.id}`);
    await expect(row(page, BOLD)).toBeVisible();
    await expect(row(page, IMG)).toBeVisible();
    await expect(page.locator("aside nav").first()).toContainText(IMG);
    await noInjected(page);
    await gotoTasks(page, "/tasks?view=all");
    await expect(row(page, IMG).locator("[class*=meta]")).toContainText(IMG);
    await noInjected(page);
    // ② 詳細(タイトルの入力欄とメモの読む表示)
    await openTask(page, IMG);
    await expect(page.locator("#detail-title")).toHaveValue(IMG);
    await expect(panel(page).locator("[class*=memoText]")).toContainText(`${IMG} ${LINK}`);
    await expect(panel(page).locator("[class*=memoText] a")).toHaveCount(1); // https://example.com だけ
    await noInjected(page);
    await panel(page).getByRole("button", { name: "閉じる" }).click();
    // ③ 検索(黄色の印)
    await page.locator("[role=search] input").fill("img");
    await expect(row(page, IMG).locator("mark")).toHaveText("img");
    await expect(row(page, IMG)).toContainText(IMG);
    await noInjected(page);
    await page.getByRole("button", { name: "検索をやめる" }).click();
    // ④ タスクの削除の確認、まとめて削除の確認、リストの削除の確認
    await openTask(page, BOLD);
    await panel(page).getByRole("button", { name: "削除", exact: true }).click();
    await expect(dialog(page).locator("p")).toHaveText(`『${BOLD}』を削除します。元に戻せません。`);
    await noInjected(page);
    await dialog(page).getByRole("button", { name: "キャンセル" }).click();
    await panel(page).getByRole("button", { name: "閉じる" }).click();
    await main(page).getByRole("button", { name: "選択", exact: true }).click();
    await row(page, BOLD).click();
    await row(page, IMG).click();
    await page.getByRole("group", { name: "選択したタスクの操作" }).getByRole("button", { name: "削除" }).click();
    await expect(dialog(page).locator("p")).toContainText(`「${BOLD}」`);
    await expect(dialog(page).locator("p")).toContainText(`「${IMG}」`);
    await noInjected(page);
    await dialog(page).getByRole("button", { name: "キャンセル" }).click();
    await page.keyboard.press("Escape");
    await page.locator("aside nav").first().getByRole("button", { name: `「${IMG}」のメニュー` }).click();
    await page.getByRole("menuitem", { name: "削除" }).click();
    await expect(dialog(page).locator("p")).toContainText(`『${IMG}』を削除します。`);
    await noInjected(page);
    await dialog(page).getByRole("button", { name: "キャンセル" }).click();
    expect(alerts).toEqual([]);
    expect(xRequests).toEqual([]);
    void ready;
  });
});
