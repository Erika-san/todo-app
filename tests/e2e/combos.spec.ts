// 機能をまたぐ組み合わせ(TC-CMB)
import type { Page } from "@playwright/test";
import {
  test, expect, gotoTasks, row, rowTitles, sectionTitles, panel, dialog, sidebar, main, openTask, checkOf,
  tokyoToday, addDays, fixToday, FIXED_TODAY, ready,
} from "./fixtures";

const isSp = (info: { project: { name: string } }) => info.project.name === "sp";
const bar = (page: Page) => page.getByRole("group", { name: /選択したタスクの操作|Actions for selected tasks/ });
const notice = (page: Page) => page.locator("[class*=noticeRegion]");
const selectButton = (page: Page, name = "選択") => main(page).getByRole("button", { name, exact: true });
const searchBox = (page: Page) => page.locator("[role=search] input");
const sideCount = (page: Page, name: RegExp) => sidebar(page).getByRole("link", { name }).first().locator("[class*=count]");

test.describe("組み合わせ", () => {
  test("TC-CMB-01 英語で検索 → 結果からまとめて削除 @both @high", async ({ page, api }, info) => {
    await api.setLanguage("en");
    await page.context().addCookies([{ name: "lang", value: "en", url: "http://localhost:3100" }]);
    await api.task_("Report A");
    await api.task_("Report B", { status: "done" });
    await api.task_("Lunch");
    await gotoTasks(page, "/tasks?view=all");
    if (isSp(info)) await page.getByRole("button", { name: "Search tasks" }).click();
    await searchBox(page).fill("report");
    await expect(main(page).locator("p[class*=count]").first()).toHaveText("2 tasks found");
    await selectButton(page, "Select").click();
    await page.getByRole("button", { name: "Select all" }).first().click();
    await bar(page).getByRole("button", { name: "Delete" }).click();
    await expect(dialog(page).locator("h2")).toHaveText("Delete 2 tasks?");
    await dialog(page).getByRole("button", { name: "Delete 2" }).click();
    await expect(notice(page)).toHaveText("Deleted 2 tasks");
    await expect(searchBox(page)).toHaveValue("report");
    await expect.poll(async () => (await api.tasks()).map((t) => t.title)).toEqual(["Lunch"]);
  });

  test("TC-CMB-02 作成日順の「すべて」→ まとめて移動 @high", async ({ page, api }) => {
    const work = await api.list("仕事");
    const shop = await api.list("買い物");
    await api.task_("1番目", { listId: work.id, dueDate: addDays(tokyoToday(), 1) });
    await api.task_("2番目");
    await api.task_("3番目", { listId: work.id });
    await api.task_("4番目", { listId: shop.id, dueDate: addDays(tokyoToday(), 2) });
    await page.context().addCookies([{ name: "sort", value: "created", url: "http://localhost:3100" }]);
    await gotoTasks(page, "/tasks?view=all");
    const titles = await rowTitles(page);
    expect(titles).toEqual(["4番目", "3番目", "2番目", "1番目"]);
    await selectButton(page).click();
    await row(page, titles[0]).click();
    await row(page, titles[1]).click();
    await bar(page).getByRole("button", { name: "リストに移動" }).click();
    await page.getByRole("menu").getByRole("menuitem", { name: "買い物" }).click();
    await expect(notice(page)).toHaveText("2件を「買い物」に移動しました");
    await expect.poll(async () => (await api.tasks()).filter((t) => t.listId === shop.id).map((t) => t.title).sort()).toEqual(["3番目", "4番目"]);
    await expect(row(page, "3番目").locator("[class*=meta]")).toContainText("買い物");
  });

  test("TC-CMB-03 「今日」で完了にする", async ({ page, api }) => {
    await api.task_("今日やる", { dueDate: tokyoToday() });
    await gotoTasks(page);
    await expect(sideCount(page, /^今日/)).toHaveText("1");
    await checkOf(page, "今日やる").click();
    await expect.poll(() => sectionTitles(page, "完了")).toEqual(["今日やる"]);
    await expect(sideCount(page, /^今日/)).toHaveText("0");
  });

  test("TC-CMB-04 リストを消したあとの「すべて」と検索", async ({ page, api }) => {
    const work = await api.list("仕事");
    await api.task_("資料", { listId: work.id });
    await gotoTasks(page, "/tasks?view=all");
    await sidebar(page).getByRole("button", { name: "「仕事」のメニュー" }).click();
    await page.getByRole("menuitem", { name: "削除" }).click();
    await dialog(page).getByRole("button", { name: "削除" }).click();
    await sidebar(page).getByRole("link", { name: /^すべて/ }).click();
    await expect(row(page, "資料").locator("[class*=meta]")).toContainText("その他");
    await searchBox(page).fill("資料");
    await expect(row(page, "資料").locator("[class*=meta]")).toContainText("その他");
  });

  test("TC-CMB-05 詳細で直すと検索結果にすぐ出る", async ({ page, api }) => {
    await api.task_("資料");
    await api.task_("資料 2");
    await gotoTasks(page);
    await searchBox(page).fill("資料");
    await expect(main(page).locator("p[class*=count]").first()).toHaveText("2件見つかりました");
    await openTask(page, "資料");
    await page.locator("#detail-title").fill("書類");
    await page.locator("#detail-title").press("Enter");
    await panel(page).getByRole("button", { name: "閉じる" }).click();
    await expect(main(page).locator("p[class*=count]").first()).toHaveText("1件見つかりました");
    await expect(row(page, "書類")).toHaveCount(0);
  });

  test("TC-CMB-06 メモに URL を貼り付けてすぐ別のタスク @high", async ({ page, api, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await api.task_("一つ目");
    await api.task_("二つ目");
    await gotoTasks(page, "/tasks?view=other");
    await openTask(page, "一つ目");
    await page.evaluate(() => navigator.clipboard.writeText("https://example.com"));
    await page.locator("#detail-memo").focus();
    await page.keyboard.press("ControlOrMeta+V");
    await row(page, "二つ目").locator("button[class*=rowMain]").click();
    await expect(page.locator("#detail-title")).toHaveValue("二つ目");
    await row(page, "一つ目").locator("button[class*=rowMain]").click();
    await expect(panel(page).locator("[class*=memoText] a")).toHaveAttribute("href", /^https:\/\/example\.com\/?$/);
    await expect.poll(async () => (await api.tasks()).find((t) => t.title === "一つ目")?.description).toBe("https://example.com");
  });

  test("TC-CMB-07 「未完了」タブで選んで移す", async ({ page, api }) => {
    const work = await api.list("仕事");
    const shop = await api.list("買い物");
    await api.task_("未1", { listId: work.id });
    await api.task_("未2", { listId: work.id });
    await api.task_("済1", { listId: work.id, status: "done" });
    await gotoTasks(page, `/tasks?list=${work.id}&status=todo`);
    await selectButton(page).click();
    await bar(page).getByRole("button", { name: "すべて選択" }).click();
    await bar(page).getByRole("button", { name: "リストに移動" }).click();
    await page.getByRole("menu").getByRole("menuitem", { name: "買い物" }).click();
    await expect(notice(page)).toHaveText("2件を「買い物」に移動しました");
    const tasks = await api.tasks();
    expect(tasks.filter((t) => t.listId === shop.id).map((t) => t.title).sort()).toEqual(["未1", "未2"]);
    expect(tasks.find((t) => t.title === "済1")?.listId).toBe(work.id);
  });

  test("TC-CMB-08 英語の「今日」の日付", async ({ page, api }) => {
    await fixToday(page);
    await api.setLanguage("en");
    await page.context().addCookies([{ name: "lang", value: "en", url: "http://localhost:3100" }]);
    await api.task_("Call", { dueDate: FIXED_TODAY });
    await gotoTasks(page);
    await expect(main(page).locator("[class*=date]").first()).toHaveText("Thu, Nov 19");
    await openTask(page, "Call");
    await expect(panel(page).locator("[class*=dueText]")).toHaveText("Thu, Nov 19");
    await expect(panel(page)).toContainText(/Created [A-Z][a-z]{2} \d{1,2}/);
  });

  test("TC-CMB-09 英語のまとめて操作のお知らせ", async ({ page, api }) => {
    await api.setLanguage("en");
    await page.context().addCookies([{ name: "lang", value: "en", url: "http://localhost:3100" }]);
    await api.list("Work");
    await api.task_("a");
    await api.task_("b");
    await gotoTasks(page, "/tasks?view=other");
    await selectButton(page, "Select").click();
    await bar(page).getByRole("button", { name: "Select all" }).click();
    await bar(page).getByRole("button", { name: "Move to list" }).click();
    await page.getByRole("menu").getByRole("menuitem", { name: "Work" }).click();
    await expect(notice(page)).toHaveText('Moved 2 tasks to "Work"');
  });

  test("TC-CMB-10 検索中の Esc の順番", async ({ page, api }) => {
    await api.task_("資料");
    await gotoTasks(page);
    await searchBox(page).fill("資料");
    await selectButton(page).click();
    await expect(bar(page)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(bar(page)).toHaveCount(0);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("「資料」の検索結果");
    await page.keyboard.press("Escape");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("今日");
  });

  test("TC-CMB-11 検索の言葉を変えると選択を抜ける", async ({ page, api }) => {
    await api.task_("資料を送る");
    await gotoTasks(page);
    await searchBox(page).fill("資料");
    await selectButton(page).click();
    await expect(bar(page)).toBeVisible();
    await searchBox(page).fill("資料を");
    await expect(bar(page)).toHaveCount(0);
  });

  test("TC-CMB-12 締切日順で今日に追加すると正しい位置", async ({ page, api }) => {
    const today = tokyoToday();
    await api.task_("今日・高", { dueDate: today, priority: "high" });
    await api.task_("今日・低", { dueDate: today, priority: "low" });
    await gotoTasks(page);
    await page.locator("#quick-add").fill("今日・中(新)");
    await page.locator("#quick-add").press("Enter");
    await expect.poll(() => sectionTitles(page, /^今日/)).toEqual(["今日・高", "今日・中(新)", "今日・低"]);
  });

  test("TC-CMB-13 移動のメニューに作ったばかりのリスト", async ({ page, api }) => {
    await api.task_("a");
    await gotoTasks(page, "/tasks?view=other");
    await sidebar(page).getByRole("button", { name: "リストを追加" }).click();
    await sidebar(page).getByLabel("新しいリストの名前").fill("新");
    await sidebar(page).getByLabel("新しいリストの名前").press("Enter");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("新");
    await sidebar(page).getByRole("link", { name: /^その他/ }).click();
    await selectButton(page).click();
    await row(page, "a").click();
    await bar(page).getByRole("button", { name: "リストに移動" }).click();
    await expect(page.getByRole("menu").getByRole("menuitem", { name: "新" })).toBeVisible();
  });

  test("TC-CMB-14 「今日」で詳細から削除", async ({ page, api }) => {
    await api.task_("今日消す", { dueDate: tokyoToday() });
    await gotoTasks(page);
    await expect(sideCount(page, /^今日/)).toHaveText("1");
    await openTask(page, "今日消す");
    await panel(page).getByRole("button", { name: "削除", exact: true }).click();
    await dialog(page).getByRole("button", { name: "削除" }).click();
    await expect(row(page, "今日消す")).toHaveCount(0);
    await expect(sideCount(page, /^今日/)).toHaveText("0");
    void ready;
  });
});
