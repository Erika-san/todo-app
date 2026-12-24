// エラーのとき(TC-ERR)。どれも Playwright の通信の差し替え(route)で作る。アプリのコードは変えない。
// TC-ERR-10(ログイン)は手動、TC-ERR-11 は対象外(docs/test/test-cases.md の注2)
import type { Page, Route } from "@playwright/test";
import { test, expect, gotoTasks, row, rowTitles, panel, dialog, main, openTask, checkOf, addViaForm, sidebar } from "./fixtures";

const SAVE = "保存できませんでした。通信状況を確かめて、もう一度お試しください";
const DELETE = "削除できませんでした。通信状況を確かめて、もう一度お試しください";
const MOVE = "移動できませんでした。通信状況を確かめて、もう一度お試しください";
const alertWith = (page: Page, text: string | RegExp) => page.getByRole("alert").filter({ hasText: text });
const bar = (page: Page) => page.getByRole("group", { name: "選択したタスクの操作" });
const picked = async (page: Page) => main(page).locator("li:has(input[data-pick]:checked)").count();
const fail500 = (route: Route) => route.fulfill({ status: 500, contentType: "application/json", body: "{}" });
// 指定したメソッドの通信だけを差し替える(ほかはそのまま通す)
function only(method: string, handler: (route: Route) => Promise<void> | void) {
  return async (route: Route) => (route.request().method() === method ? handler(route) : route.continue());
}

test.describe("エラーのとき", () => {
  test("TC-ERR-01 追加の失敗(500) @high", async ({ page, api }) => {
    await gotoTasks(page, "/tasks?view=other");
    await page.route("**/api/tasks", only("POST", fail500));
    await addViaForm(page, "失敗する追加");
    await expect(alertWith(page, SAVE)).toBeVisible();
    await expect(row(page, "失敗する追加")).toHaveCount(0);
    expect(await api.tasks()).toHaveLength(0);
  });

  test("TC-ERR-02 完了の失敗(通信の切断) @high", async ({ page, api }) => {
    await api.task_("切れる");
    await gotoTasks(page, "/tasks?view=other");
    await page.route("**/api/tasks/*", only("PATCH", (r) => r.abort("internetdisconnected")));
    await checkOf(page, "切れる").click();
    await expect(alertWith(page, SAVE)).toBeVisible();
    await expect(checkOf(page, "切れる")).toHaveAttribute("aria-pressed", "false");
    expect((await api.tasks())[0].status).toBe("todo");
  });

  test("TC-ERR-03 タイトル・優先度の保存の失敗 @high", async ({ page, api }) => {
    await api.task_("元の題");
    await gotoTasks(page, "/tasks?view=other");
    await openTask(page, "元の題");
    await page.route("**/api/tasks/*", only("PATCH", fail500));
    await page.locator("#detail-title").fill("変えた題");
    await page.locator("#detail-title").press("Enter");
    await expect(alertWith(page, SAVE)).toBeVisible();
    await expect.soft(page.locator("#detail-title")).toHaveValue("元の題"); // soft: 失敗しても残りを確かめる
    await expect(row(page, "元の題")).toBeVisible();
    await panel(page).getByRole("group", { name: "優先度" }).getByRole("button", { name: "高" }).click();
    await expect(panel(page).getByRole("group", { name: "優先度" }).getByRole("button", { name: "中" })).toHaveAttribute("aria-pressed", "true");
    const t = (await api.tasks())[0];
    expect([t.title, t.priority]).toEqual(["元の題", "medium"]);
  });

  test("TC-ERR-04 メモの自動保存の失敗 @high", async ({ page, api }) => {
    await api.task_("メモ失敗");
    await gotoTasks(page, "/tasks?view=other");
    await openTask(page, "メモ失敗");
    await page.route("**/api/tasks/*", only("PATCH", fail500));
    await page.locator("#detail-memo").pressSequentially("消えないでほしい文");
    await expect(alertWith(page, SAVE)).toBeVisible({ timeout: 5000 });
    await expect(page.locator("#detail-memo")).toHaveValue("消えないでほしい文");
  });

  test("TC-ERR-05 削除の失敗 @high", async ({ page, api }) => {
    await api.task_("消えない");
    await gotoTasks(page, "/tasks?view=other");
    await openTask(page, "消えない");
    await page.route("**/api/tasks/*", only("DELETE", fail500));
    await panel(page).getByRole("button", { name: "削除", exact: true }).click();
    await dialog(page).getByRole("button", { name: "削除" }).click();
    await expect(alertWith(page, DELETE)).toBeVisible();
    await expect(row(page, "消えない")).toBeVisible();
    expect(await api.tasks()).toHaveLength(1);
  });

  test("TC-ERR-06 まとめて移動の失敗 @high", async ({ page, api }) => {
    const work = await api.list("仕事");
    await api.list("買い物");
    for (const t of ["A", "B", "C"]) await api.task_(t, { listId: work.id });
    await gotoTasks(page, `/tasks?list=${work.id}`);
    await main(page).getByRole("button", { name: "選択", exact: true }).click();
    await row(page, "A").click();
    await row(page, "B").click();
    await page.route("**/api/tasks/bulk", fail500);
    const move = async () => {
      await bar(page).getByRole("button", { name: "リストに移動" }).click();
      await page.getByRole("menu").getByRole("menuitem", { name: "買い物" }).click();
    };
    await move();
    await expect(alertWith(page, MOVE)).toBeVisible();
    expect((await rowTitles(page)).sort()).toEqual(["A", "B", "C"]);
    await expect(bar(page)).toBeVisible();
    expect(await picked(page)).toBe(2);
    await page.unroute("**/api/tasks/bulk");
    await move(); // そのままもう一度押せる
    await expect(page.locator("[class*=noticeRegion]")).toHaveText("2件を「買い物」に移動しました");
  });

  test("TC-ERR-07 まとめて削除の失敗(切断) @high", async ({ page, api }) => {
    for (const t of ["A", "B"]) await api.task_(t);
    await gotoTasks(page, "/tasks?view=other");
    await main(page).getByRole("button", { name: "選択", exact: true }).click();
    await bar(page).getByRole("button", { name: "すべて選択" }).click();
    await page.route("**/api/tasks/bulk", (r) => r.abort("internetdisconnected"));
    await bar(page).getByRole("button", { name: "削除" }).click();
    await dialog(page).getByRole("button", { name: "2件を削除" }).click();
    await expect(alertWith(page, DELETE)).toBeVisible();
    expect((await rowTitles(page)).sort()).toEqual(["A", "B"]);
    await expect(bar(page)).toBeVisible();
    expect(await picked(page)).toBe(2);
    expect(await api.tasks()).toHaveLength(2);
  });

  test("TC-ERR-08 まとめて操作で見つからないタスク", async ({ page, api }) => {
    await api.list("仕事");
    for (const t of ["A", "B"]) await api.task_(t);
    await gotoTasks(page, "/tasks?view=other");
    await main(page).getByRole("button", { name: "選択", exact: true }).click();
    await row(page, "A").click();
    const message = "見つからないタスクがありました。画面を読み直してから、もう一度お試しください";
    await page.route("**/api/tasks/bulk", (r) => r.fulfill({ status: 404, contentType: "application/json", body: JSON.stringify({ error: message }) }));
    await bar(page).getByRole("button", { name: "リストに移動" }).click();
    await page.getByRole("menu").getByRole("menuitem", { name: "仕事" }).click();
    await expect(alertWith(page, message)).toBeVisible();
    expect((await rowTitles(page)).sort()).toEqual(["A", "B"]);
    expect((await api.tasks()).every((t) => t.listId === null)).toBe(true);
  });

  test("TC-ERR-09 リストの作成の失敗", async ({ page, api }) => {
    await gotoTasks(page);
    await page.route("**/api/lists", only("POST", fail500));
    await sidebar(page).getByRole("button", { name: "リストを追加" }).click();
    await sidebar(page).getByLabel("新しいリストの名前").fill("作れない");
    await sidebar(page).getByLabel("新しいリストの名前").press("Enter");
    await expect(sidebar(page).getByRole("alert").filter({ hasText: /\S/ })).toBeVisible();
    await expect(sidebar(page).getByRole("link", { name: /^作れない/ })).toHaveCount(0);
    expect(await api.lists()).toHaveLength(0);
  });

  test("TC-ERR-12 遅い通信で続けて操作", async ({ page, api }) => {
    await api.task_("遅い");
    await gotoTasks(page, "/tasks?view=other");
    await openTask(page, "遅い");
    await page.route("**/api/tasks/*", only("PATCH", async (r) => {
      await new Promise((res) => setTimeout(res, 2000));
      await r.continue();
    }));
    const prio = panel(page).getByRole("group", { name: "優先度" });
    await prio.getByRole("button", { name: "高" }).click();
    await prio.getByRole("button", { name: "低" }).click();
    await page.waitForTimeout(5000);
    await expect(prio.getByRole("button", { name: "低" })).toHaveAttribute("aria-pressed", "true");
    expect((await api.tasks())[0].priority).toBe("low");
  });

  test("TC-ERR-13 使っている途中でログインが切れたとき", async ({ page, api }) => {
    await api.task_("切れたとき");
    await gotoTasks(page, "/tasks?view=other");
    await page.context().clearCookies(); // ログアウトはしない(使い回しのログイン状態を壊さないため)
    // ① 行のチェック
    await checkOf(page, "切れたとき").click();
    await expect(alertWith(page, /ログインしてください|Please log in/)).toBeVisible();
    await expect(checkOf(page, "切れたとき")).toHaveAttribute("aria-pressed", "false");
    await expect(page).toHaveURL(/\/tasks\?view=other$/);
    // ② 詳細のメモに打って1秒待つ(書きかけのメモは入力欄に残る)
    await openTask(page, "切れたとき");
    await page.locator("#detail-memo").pressSequentially("書きかけ");
    await expect(panel(page).getByRole("alert").filter({ hasText: /ログインしてください|Please log in/ })).toBeVisible({ timeout: 5000 });
    await expect(page.locator("#detail-memo")).toHaveValue("書きかけ");
    await expect(page).toHaveURL(/\/tasks\/[0-9a-f-]{36}/);
    const t = (await api.tasks())[0];
    expect([t.status, t.description]).toEqual(["todo", null]);
    // ③ 読み直すとログイン画面へ
    await page.reload();
    await expect(page).toHaveURL(/\/login$/);
  });

  test("TC-ERR-14 別のタブで消したタスクを操作する(1件ずつ)", async ({ page, api }) => {
    const gone = await api.task_("消されたもの");
    await api.task_("残るもの");
    await gotoTasks(page, "/tasks?view=other");
    await openTask(page, "消されたもの");
    expect((await api.req.delete(`/api/tasks/${gone.id}`)).status()).toBe(204); // タブ2 で消した
    // ① 行のチェック
    await checkOf(page, "消されたもの").click();
    await expect(page.getByRole("alert").filter({ hasText: "タスクが見つかりません" }).first()).toBeVisible();
    await expect(checkOf(page, "消されたもの")).toHaveAttribute("aria-pressed", "false");
    // ② メモに打って1秒待つ
    await page.locator("#detail-memo").pressSequentially("メモ");
    await expect(panel(page).getByRole("alert").filter({ hasText: "タスクが見つかりません" })).toBeVisible({ timeout: 5000 });
    // ③ タイトルを変えて離れる
    await page.locator("#detail-title").fill("新しい題");
    await page.locator("#detail-title").press("Enter");
    await expect(panel(page).getByRole("alert").filter({ hasText: "タスクが見つかりません" })).toBeVisible();
    // 画面は動き続けていて、ほかのタスクはそのまま操作できる
    await expect(page.locator("body")).not.toBeEmpty();
    await checkOf(page, "残るもの").click();
    await expect.poll(async () => (await api.tasks()).find((t) => t.title === "残るもの")?.status).toBe("done");
  });
});
