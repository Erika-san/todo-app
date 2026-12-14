// F-21 まとめて操作(F-15 の代わりも)/ F-22 メモのリンク
import type { Page } from "@playwright/test";
import { test, expect, gotoTasks, row, rowTitles, panel, dialog, sidebar, main, openTask, type Api } from "./fixtures";

const isSp = (info: { project: { name: string } }) => info.project.name === "sp";
const selectButton = (page: Page) => main(page).getByRole("button", { name: "選択", exact: true });
// PC は操作バー、SP は下の操作バー(どちらも「選択したタスクの操作」)。見えている方
const bar = (page: Page) => page.getByRole("group", { name: "選択したタスクの操作" });
const picked = async (page: Page) =>
  (await main(page).locator("li:has(input[data-pick]:checked) [class*=taskTitle]").allInnerTexts()).map((s) => s.trim());
// 件数の文字(PC は操作バー、SP は上部)
const countText = (page: Page, sp: boolean) =>
  sp ? main(page).locator("header[class*=top] [role=status]") : bar(page).locator("[role=status]");
const selectAllButton = (page: Page, sp: boolean) =>
  (sp ? main(page).locator("header[class*=top]") : bar(page)).getByRole("button", { name: /^(すべて選択|選択を解除)$/ });
const notice = (page: Page) => page.locator("[class*=noticeRegion]");
const pick = (page: Page, title: string) => row(page, title).click();

async function moveTo(page: Page, sp: boolean, listName: string) {
  await bar(page).getByRole("button", { name: "リストに移動" }).click();
  if (sp) await page.locator("dialog[open]").getByRole("button", { name: new RegExp(`^${listName}`) }).click();
  else await page.getByRole("menu", { name: "移動先のリスト" }).getByRole("menuitem", { name: listName }).click();
}

async function threeInWork(api: Api) {
  const work = await api.list("仕事");
  const shop = await api.list("買い物");
  for (const t of ["A", "B", "C"]) await api.task_(t, { listId: work.id });
  return { work, shop };
}

test.describe("F-21 まとめて操作", () => {
  test("TC-F21-01 / TC-F21-02 選択モードに入る、0件では押せない @both @high", async ({ page, api }, info) => {
    const { work } = await threeInWork(api);
    await gotoTasks(page, `/tasks?list=${work.id}`);
    await selectButton(page).click();
    const sp = isSp(info);
    await expect(countText(page, sp)).toHaveText(sp ? "タスクを選択" : "タスクを選んでください");
    await expect(bar(page).getByRole("button", { name: "リストに移動" })).toBeDisabled();
    await expect(bar(page).getByRole("button", { name: "削除" })).toBeDisabled();
    await expect(main(page).locator("input[data-pick]")).toHaveCount(3);
    await expect(page.locator("#quick-add")).toHaveCount(0);
    if (sp) {
      await expect(main(page).locator("header[class*=top]").getByRole("button", { name: "キャンセル" })).toBeVisible();
      await expect(selectAllButton(page, sp)).toBeVisible();
    } else {
      await expect(bar(page).getByRole("button", { name: "すべて選択" })).toBeVisible();
      await expect(bar(page).getByRole("button", { name: "キャンセル" })).toBeVisible();
      await expect(main(page)).toContainText("行を押すと選ぶ / 外す。選択中は詳細を開きません");
    }
  });

  test("TC-F21-03 行を押すと選ぶ / 外す @high", async ({ page, api }) => {
    const { work } = await threeInWork(api);
    await gotoTasks(page, `/tasks?list=${work.id}`);
    await selectButton(page).click();
    await pick(page, "A");
    await pick(page, "B");
    await expect(countText(page, false)).toHaveText("2件を選択中");
    await expect(row(page, "A")).toHaveClass(/isPicked/);
    await pick(page, "B");
    await expect(countText(page, false)).toHaveText("1件を選択中");
    await expect(panel(page)).toHaveCount(0);
    expect((await api.tasks()).every((t) => t.status === "todo")).toBe(true);
  });

  test("TC-F21-04 すべて選択・選択を解除", async ({ page, api }) => {
    const { work } = await threeInWork(api);
    await gotoTasks(page, `/tasks?list=${work.id}`);
    await selectButton(page).click();
    await selectAllButton(page, false).click();
    await expect(countText(page, false)).toHaveText("3件を選択中");
    await expect(selectAllButton(page, false)).toHaveText("選択を解除");
    await selectAllButton(page, false).click();
    await expect(countText(page, false)).toHaveText("タスクを選んでください");
  });

  test("TC-F21-05 すべて選択は畳んだ「完了」を選ばない @high", async ({ page, api }) => {
    await api.task_("未1");
    await api.task_("未2");
    await api.task_("済1", { status: "done" });
    await api.task_("済2", { status: "done" });
    await gotoTasks(page, "/tasks?view=other");
    await main(page).locator("section h2 button[aria-expanded]").click();
    await selectButton(page).click();
    await selectAllButton(page, false).click();
    await expect(countText(page, false)).toHaveText("2件を選択中");
    expect((await picked(page)).sort()).toEqual(["未1", "未2"]);
  });

  test("TC-F21-06 すべて選択は今のタブの中だけ", async ({ page, api }) => {
    await api.task_("未1");
    await api.task_("未2");
    await api.task_("済1", { status: "done" });
    await gotoTasks(page, "/tasks?view=other&status=todo");
    await selectButton(page).click();
    await selectAllButton(page, false).click();
    await expect(countText(page, false)).toHaveText("2件を選択中");
  });

  test("TC-F21-07 リストに移動 @both @high", async ({ page, api }, info) => {
    const { work, shop } = await threeInWork(api);
    await gotoTasks(page, `/tasks?list=${work.id}`);
    await selectButton(page).click();
    await pick(page, "A");
    await pick(page, "B");
    await moveTo(page, isSp(info), "買い物");
    await expect(notice(page)).toHaveText("2件を「買い物」に移動しました");
    await expect(bar(page)).toHaveCount(0);
    expect(await rowTitles(page)).toEqual(["C"]);
    await expect.poll(async () => (await api.tasks()).filter((t) => t.listId === shop.id).map((t) => t.title).sort()).toEqual(["A", "B"]);
    await page.reload();
    await gotoTasks(page, `/tasks?list=${shop.id}`);
    expect((await rowTitles(page)).sort()).toEqual(["A", "B"]);
  });

  test("TC-F21-08 移動先の並び @both", async ({ page, api }, info) => {
    const { work } = await threeInWork(api);
    await gotoTasks(page, `/tasks?list=${work.id}`);
    await selectButton(page).click();
    await pick(page, "A");
    await pick(page, "B");
    await bar(page).getByRole("button", { name: "リストに移動" }).click();
    if (isSp(info)) {
      const sheet = page.locator("dialog[open]");
      await expect(sheet.locator("h2")).toHaveText("2件をどのリストに移動しますか?");
      expect((await sheet.getByRole("button").allInnerTexts()).map((s) => s.trim())).toEqual(["仕事", "買い物", "その他", "キャンセル"]);
    } else {
      const menu = page.getByRole("menu", { name: "移動先のリスト" });
      await expect(menu.locator("p[class*=menuHead]")).toHaveText("2件の移動先");
      expect((await menu.getByRole("menuitem").allInnerTexts()).map((s) => s.trim())).toEqual(["仕事", "買い物", "その他"]);
      await expect(menu.getByRole("separator")).toHaveCount(1);
    }
  });

  test("TC-F21-09 「その他」へ移す", async ({ page, api }) => {
    const { work } = await threeInWork(api);
    await gotoTasks(page, `/tasks?list=${work.id}`);
    await selectButton(page).click();
    await pick(page, "A");
    await moveTo(page, false, "その他");
    await expect(notice(page)).toHaveText("1件を「その他」に移動しました");
    await expect.poll(async () => (await api.tasks()).find((t) => t.title === "A")?.listId).toBeNull();
  });

  test("TC-F21-10 完了のまま移る", async ({ page, api }) => {
    const { work, shop } = await threeInWork(api);
    const done = await api.task_("済み", { listId: work.id, status: "done" });
    await gotoTasks(page, `/tasks?list=${work.id}`);
    await selectButton(page).click();
    await pick(page, "済み");
    await moveTo(page, false, "買い物");
    await expect(notice(page)).toBeVisible();
    await expect.poll(async () => (await api.tasks()).find((t) => t.id === done.id)?.listId).toBe(shop.id);
    const after = (await api.tasks()).find((t) => t.id === done.id)!;
    expect([after.status, after.completedAt]).toEqual(["done", done.completedAt]);
  });

  test("TC-F21-11 「すべて」では移した行が残る", async ({ page, api }) => {
    await threeInWork(api);
    await gotoTasks(page, "/tasks?view=all");
    await selectButton(page).click();
    await pick(page, "A");
    await moveTo(page, false, "買い物");
    await expect(notice(page)).toBeVisible();
    await expect(row(page, "A").locator("[class*=meta]")).toContainText("買い物");
  });

  test("TC-F21-12 まとめて削除(3件まで) @both @high", async ({ page, api }, info) => {
    const { work } = await threeInWork(api);
    await gotoTasks(page, `/tasks?list=${work.id}`);
    await selectButton(page).click();
    for (const t of ["A", "B", "C"]) await pick(page, t);
    await bar(page).getByRole("button", { name: "削除" }).click();
    await expect(dialog(page).locator("h2")).toHaveText("3件のタスクを削除しますか?");
    await expect(dialog(page).locator("p")).toHaveText("「A」「B」「C」を削除します。元に戻せません。");
    await expect(dialog(page).getByRole("button", { name: "キャンセル" })).toBeFocused();
    await dialog(page).getByRole("button", { name: "3件を削除" }).click();
    await expect(notice(page)).toHaveText("3件を削除しました");
    await expect.poll(async () => (await api.tasks()).length).toBe(0);
    void info;
  });

  test("TC-F21-13 まとめて削除(4件以上・長いタイトル)", async ({ page, api }) => {
    const long = "長".repeat(40);
    for (const t of ["一", "二", "三", "四", long]) await api.task_(t);
    await gotoTasks(page, "/tasks?view=other");
    await selectButton(page).click();
    await selectAllButton(page, false).click();
    await bar(page).getByRole("button", { name: "削除" }).click();
    await expect(dialog(page).locator("p")).toHaveText("選んだ 5件のタスクを削除します。元に戻せません。");
    await dialog(page).getByRole("button", { name: "キャンセル" }).click();
    await selectAllButton(page, false).click(); // 選択を解除
    for (const t of ["一", "二", long]) await pick(page, t);
    await bar(page).getByRole("button", { name: "削除" }).click();
    await expect(dialog(page).locator("p")).toContainText(`「${"長".repeat(30)}…」`);
  });

  test("TC-F21-14 完了したものをまとめて消す(F-15 の代わり)", async ({ page, api }) => {
    const work = await api.list("仕事");
    for (const t of ["未1", "未2"]) await api.task_(t, { listId: work.id });
    for (const t of ["済1", "済2", "済3"]) await api.task_(t, { listId: work.id, status: "done" });
    await gotoTasks(page, `/tasks?list=${work.id}&status=done`);
    await selectButton(page).click();
    await selectAllButton(page, false).click();
    await bar(page).getByRole("button", { name: "削除" }).click();
    await dialog(page).getByRole("button", { name: "3件を削除" }).click();
    await expect.poll(async () => (await api.tasks()).map((t) => t.title).sort()).toEqual(["未1", "未2"]);
  });

  test("TC-F21-15 キャンセルと削除のキャンセル", async ({ page, api }) => {
    const { work } = await threeInWork(api);
    await gotoTasks(page, `/tasks?list=${work.id}`);
    await selectButton(page).click();
    await pick(page, "A");
    await pick(page, "B");
    await bar(page).getByRole("button", { name: "削除" }).click();
    await dialog(page).getByRole("button", { name: "キャンセル" }).click();
    expect((await picked(page)).sort()).toEqual(["A", "B"]);
    expect(await api.tasks()).toHaveLength(3);
    await bar(page).getByRole("button", { name: "キャンセル" }).click();
    await expect(bar(page)).toHaveCount(0);
    await expect(selectButton(page)).toBeFocused();
  });

  test("TC-F21-16 抜けるとき", async ({ page, api }) => {
    const { work } = await threeInWork(api);
    await gotoTasks(page, `/tasks?list=${work.id}`);
    const enterAndPick = async () => {
      await selectButton(page).click();
      await pick(page, "A");
      await expect(countText(page, false)).toHaveText("1件を選択中");
    };
    await enterAndPick();
    // 手順①(絞り込みタブを変える)は、選択中は絞り込みタブが出ないため、画面からは行えない(報告に書く)。
    // ここでは ②サイドバーで別のビュー ③再読み込み を確かめる
    await sidebar(page).getByRole("link", { name: /^すべて/ }).click();
    await expect(bar(page)).toHaveCount(0);
    await sidebar(page).getByRole("link", { name: /^仕事/ }).click();
    await enterAndPick();
    await page.reload();
    await expect(bar(page)).toHaveCount(0);
    await expect(selectButton(page)).toBeVisible();
  });

  test("TC-F21-17 0件のビューでは「選択」を出さない", async ({ page, api }) => {
    const empty = await api.list("空");
    await gotoTasks(page, `/tasks?list=${empty.id}`);
    await expect(selectButton(page)).toHaveCount(0);
  });

  test("TC-F21-18 詳細を開いたまま「選択」", async ({ page, api }) => {
    const { work } = await threeInWork(api);
    await gotoTasks(page, `/tasks?list=${work.id}`);
    await openTask(page, "A");
    await selectButton(page).click();
    await expect(panel(page)).toHaveCount(0);
  });
});

test.describe("F-22 メモのリンク", () => {
  const MEMO = "資料は https://example.com/a と http://example.org を見る";
  const linksIn = (page: Page) => panel(page).locator("[class*=memoText] a");
  // リンク先は、ブラウザの URL の仕組みで整えた形(例: http://example.org → http://example.org/)で比べる
  const hrefs = (page: Page) => linksIn(page).evaluateAll((as) => as.map((a) => (a as HTMLAnchorElement).href));
  const norm = (urls: string[]) => urls.map((u) => new URL(u).href);

  test("TC-F22-01 http・https がリンクになる @both @high", async ({ page, api }) => {
    await api.task_("リンク", { description: MEMO });
    await gotoTasks(page, "/tasks?view=other");
    await openTask(page, "リンク");
    await expect(linksIn(page)).toHaveCount(2);
    expect(await hrefs(page)).toEqual(norm(["https://example.com/a", "http://example.org"]));
    await expect(linksIn(page).first().locator("svg")).toHaveCount(1);
    await expect(panel(page)).toContainText("リンクは別のタブで開きます。文字の部分を押すと書き直せます");
  });

  test("TC-F22-02 別のタブで開く", async ({ page, api, context }) => {
    await context.route(/https?:\/\/example\.(com|org)\/?.*/, (r) => r.fulfill({ body: "ok", contentType: "text/plain" }));
    await api.task_("リンク", { description: MEMO });
    await gotoTasks(page, "/tasks?view=other");
    await openTask(page, "リンク");
    const [popup] = await Promise.all([context.waitForEvent("page"), linksIn(page).first().click()]);
    expect(popup.url()).toBe("https://example.com/a");
    await expect(page.locator("#detail-memo")).toHaveCount(0); // 入力欄にならない
  });

  test("TC-F22-03 URL の終わり方 @high", async ({ page, api }) => {
    const memo = [
      "https://example.com/a.",
      "(https://example.com/b)",
      "https://example.com/c_(d)",
      "https://example.com/e。続き",
      "xhttps://example.com/f",
      "javascript:alert(1)",
      "https://",
    ].join("\n");
    await api.task_("決まり", { description: memo });
    await gotoTasks(page, "/tasks?view=other");
    await openTask(page, "決まり");
    expect(await hrefs(page)).toEqual(
      norm(["https://example.com/a", "https://example.com/b", "https://example.com/c_(d)", "https://example.com/e"]),
    );
  });

  test("TC-F22-04 文字の部分を押すと入力欄", async ({ page, api }) => {
    await api.task_("リンク", { description: MEMO });
    await gotoTasks(page, "/tasks?view=other");
    await openTask(page, "リンク");
    await panel(page).locator("[class*=memoText] span").first().click();
    const memo = page.locator("#detail-memo");
    await expect(memo).toBeFocused();
    const caret = await memo.evaluate((el: HTMLTextAreaElement) => [el.selectionStart, el.value.length]);
    expect(caret[0]).toBe(caret[1]);
    await expect(page.locator("#detail-memo-count")).toContainText(`${MEMO.length} / 1000`);
  });

  test("TC-F22-05 文字を選んでいるときは切り替えない", async ({ page, api }) => {
    await api.task_("リンク", { description: "ここはコピーしたい文です" });
    await gotoTasks(page, "/tasks?view=other");
    await openTask(page, "リンク");
    const text = panel(page).locator("[class*=memoText]");
    const b = (await text.boundingBox())!;
    await page.mouse.move(b.x + 2, b.y + b.height / 2);
    await page.mouse.down();
    await page.mouse.move(b.x + Math.min(b.width - 2, 120), b.y + b.height / 2, { steps: 5 });
    await page.mouse.up();
    await expect(page.locator("#detail-memo")).toHaveCount(0);
  });

  test("TC-F22-06 離れると読む表示に戻る", async ({ page, api }) => {
    await api.task_("リンク", { description: MEMO });
    await gotoTasks(page, "/tasks?view=other");
    await openTask(page, "リンク");
    await panel(page).locator("[class*=memoText] span").first().click();
    await page.locator("#detail-memo").press("End");
    await page.locator("#detail-memo").pressSequentially(" 追記");
    await page.getByRole("heading", { level: 1 }).click();
    await expect(page.locator("#detail-memo")).toHaveCount(0);
    await expect(linksIn(page)).toHaveCount(2);
    await expect.poll(async () => (await api.tasks())[0].description).toBe(MEMO + " 追記");
  });

  test("TC-F22-07 / TC-F22-08 DB には書いたままの文字、一覧は「メモあり」のまま", async ({ page, api }) => {
    const t = await api.task_("リンク", { description: MEMO });
    const got = await api.task(t.id);
    expect(typeof got === "object" && got.description).toBe(MEMO);
    await gotoTasks(page, "/tasks?view=other");
    await expect(row(page, "リンク")).toContainText("メモあり");
    await expect(row(page, "リンク").locator("a")).toHaveCount(0);
  });
});

