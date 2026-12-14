// F-03〜F-09、F-11、F-12、F-20(タスクの追加・一覧・完了・編集・削除・期限・優先度・絞り込み・「今日」・「すべて」)
import type { Page } from "@playwright/test";
import {
  test, expect, gotoTasks, addViaForm, row, rowTitles, sectionTitles, panel, checkOf, dialog, openTask, sidebar, main,
  fixToday, tokyoToday, addDays, FIXED_TODAY, ready,
} from "./fixtures";

const waitSaved = (page: Page) => expect(main(page).locator("li[aria-busy]")).toHaveCount(0);
const sideCount = (page: Page, name: string | RegExp) =>
  sidebar(page).getByRole("link", { name }).first().locator("[class*=count]");
const tab = (page: Page, name: string) =>
  main(page).getByRole("group", { name: "絞り込み" }).getByRole("button", { name: new RegExp(`^${name}`) });
const isSp = (info: { project: { name: string } }) => info.project.name === "sp";
// 詳細を閉じる(PC は ×、SP は「‹ 元のビュー」)
async function closePanel(page: Page, sp: boolean) {
  if (sp) await panel(page).locator("button[class*=back]").click();
  else await panel(page).getByRole("button", { name: "閉じる" }).click();
  await expect(panel(page)).toHaveCount(0);
}
const memoPatches = (page: Page) => {
  const list: string[] = [];
  page.on("request", (r) => {
    if (r.method() === "PATCH" && r.url().includes("/api/tasks/") && (r.postData() ?? "").includes("description")) list.push(r.postData() ?? "");
  });
  return list;
};

test.describe("F-03 タスク追加", () => {
  test("TC-F03-01 リストで追加 @both @high", async ({ page, api }, info) => {
    const work = await api.list("仕事");
    await gotoTasks(page, `/tasks?list=${work.id}`);
    await addViaForm(page, "請求書を送る");
    await expect(row(page, "請求書を送る")).toBeVisible();
    await expect(page.locator("#quick-add")).toHaveValue("");
    await waitSaved(page);
    if (!isSp(info)) await expect(sideCount(page, /^仕事/)).toHaveText("1");
    await page.reload();
    await ready(page);
    await expect(sectionTitles(page, "未完了")).resolves.toEqual(["請求書を送る"]);
    expect((await api.tasks())[0].listId).toBe(work.id);
  });

  test("TC-F03-02 「今日」で追加すると期限が今日 @high", async ({ page, api }) => {
    await fixToday(page);
    await gotoTasks(page);
    await addViaForm(page, "電話する");
    await waitSaved(page);
    expect(await sectionTitles(page, /^今日/)).toEqual(["電話する"]);
    await expect(row(page, "電話する").locator("[class*=meta]")).toContainText("その他");
    await openTask(page, "電話する");
    await expect(panel(page).locator("[class*=dueText]")).toHaveText("11/19(木)");
    const [t] = await api.tasks();
    expect([t.dueDate, t.listId]).toEqual([FIXED_TODAY, null]);
  });

  test("TC-F03-03 「すべて」で追加すると「その他」に入る", async ({ page, api }) => {
    await gotoTasks(page, "/tasks?view=all");
    await addViaForm(page, "すべてから");
    await waitSaved(page);
    const [t] = await api.tasks();
    expect([t.listId, t.dueDate]).toEqual([null, null]);
    await gotoTasks(page, "/tasks?view=other");
    await expect(row(page, "すべてから")).toBeVisible();
  });

  test("TC-F03-04 「その他」で追加", async ({ page, api }) => {
    await gotoTasks(page, "/tasks?view=other");
    await addViaForm(page, "その他から");
    await waitSaved(page);
    const [t] = await api.tasks();
    expect([t.listId, t.dueDate]).toEqual([null, null]);
  });

  test("TC-F03-05 追加欄の案内文", async ({ page, api }) => {
    const work = await api.list("仕事");
    const expectations: [string, string][] = [
      ["/tasks", "今日やることを追加"],
      ["/tasks?view=all", "「その他」に追加"],
      ["/tasks?view=other", "「その他」に追加"],
      [`/tasks?list=${work.id}`, "『仕事』に追加"],
    ];
    for (const [path, text] of expectations) {
      await gotoTasks(page, path);
      await expect(page.locator("#quick-add"), path).toHaveAttribute("placeholder", text);
    }
  });

  for (const [id, label, input] of [
    ["TC-F03-06", "タイトルが空", ""],
    ["TC-F03-07", "タイトルが空白だけ", "   "],
  ] as const) {
    test(`${id} ${label}`, async ({ page, api }) => {
      await gotoTasks(page);
      await addViaForm(page, input);
      await expect(page.locator("#quick-add-err")).toHaveText("タイトルを入力してください");
      await page.waitForTimeout(500);
      expect(await api.tasks()).toHaveLength(0);
    });
  }

  test("TC-F03-08 タイトル100文字ちょうど", async ({ page, api }) => {
    await gotoTasks(page, "/tasks?view=other");
    await addViaForm(page, "あ".repeat(100));
    await waitSaved(page);
    await expect.poll(async () => (await api.tasks())[0]?.title.length).toBe(100);
  });

  test("TC-F03-09 タイトル101文字", async ({ page, api }) => {
    await gotoTasks(page, "/tasks?view=other");
    await addViaForm(page, "あ".repeat(101));
    await expect(page.locator("#quick-add-err")).toHaveText("100文字以内で入力してください");
    expect(await api.tasks()).toHaveLength(0);
  });

  test("TC-F03-10 前後の空白を取る", async ({ page, api }) => {
    await gotoTasks(page, "/tasks?view=other");
    await addViaForm(page, " 牛乳 ");
    await waitSaved(page);
    await expect.poll(async () => (await api.tasks())[0]?.title).toBe("牛乳");
  });
});

test.describe("F-04 タスク一覧表示", () => {
  test("TC-F04-01 / TC-F04-02 リストを切り替える、再読み込みと「戻る」 @high", async ({ page, api }) => {
    const work = await api.list("仕事");
    const shop = await api.list("買い物");
    await api.task_("仕事1", { listId: work.id });
    await api.task_("仕事2", { listId: work.id });
    await api.task_("買い物1", { listId: shop.id });
    await gotoTasks(page);
    let loads = 0;
    page.on("load", () => loads++);
    await sidebar(page).getByRole("link", { name: /^仕事/ }).click();
    await expect(page).toHaveURL(new RegExp(`list=${work.id}`));
    expect((await rowTitles(page)).sort()).toEqual(["仕事1", "仕事2"]);
    await sidebar(page).getByRole("link", { name: /^買い物/ }).click();
    await expect(page).toHaveURL(new RegExp(`list=${shop.id}`));
    expect(await rowTitles(page)).toEqual(["買い物1"]);
    expect(loads, "ページを読み直さない").toBe(0);
    // TC-F04-02
    await page.reload();
    await ready(page);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("買い物");
    await page.goBack();
    await expect(page).toHaveURL(new RegExp(`list=${work.id}`));
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("仕事");
  });

  test("TC-F04-03 0件のとき", async ({ page, api }) => {
    const empty = await api.list("空");
    await gotoTasks(page, `/tasks?list=${empty.id}`);
    await expect(main(page).locator("p[class*=empty]")).toHaveText("タスクはありません。入力欄から追加しましょう");
    await tab(page, "完了").click();
    await expect(main(page).locator("p[class*=empty]")).toHaveText("完了したタスクはまだありません");
  });

  test("TC-F04-04 行の見た目", async ({ page, api }) => {
    const work = await api.list("仕事");
    const today = tokyoToday();
    await api.task_("期限切れ", { listId: work.id, dueDate: addDays(today, -2) });
    await api.task_("大事", { listId: work.id, priority: "high" });
    await api.task_("メモつき", { listId: work.id, description: "メモ" });
    await api.task_("済んだ大事", { listId: work.id, priority: "high", status: "done" });
    await gotoTasks(page, `/tasks?list=${work.id}`);
    await expect(row(page, "期限切れ").locator("[class*=overdue]")).toBeVisible();
    await expect(row(page, "大事").getByLabel("優先度 高")).toBeVisible();
    await expect(row(page, "メモつき")).toContainText("メモあり");
    await expect(row(page, "済んだ大事")).toHaveClass(/isDone/);
    await expect(row(page, "済んだ大事").getByLabel("優先度 高")).toBeVisible();
  });

  test("TC-F04-05 進み具合", async ({ page, api }) => {
    const work = await api.list("仕事");
    await api.task_("a", { listId: work.id });
    await api.task_("b", { listId: work.id });
    await api.task_("c", { listId: work.id, status: "done" });
    await gotoTasks(page, `/tasks?list=${work.id}`);
    await expect(main(page).locator("[class*=progressLabel]")).toHaveText(/^3件中\s?1件完了$/);
  });

  test("TC-F04-06 他人のリスト・存在しないリストの URL @high", async ({ page, apiB }) => {
    const bList = await apiB.list("Bのリスト");
    await apiB.task_("Bのタスク F04-06", { listId: bList.id });
    for (const id of [bList.id, "00000000-0000-4000-8000-000000000000"]) {
      await gotoTasks(page, `/tasks?list=${id}`);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("今日");
      expect(await page.content()).not.toContain("Bのタスク F04-06");
    }
  });
});

test.describe("F-05 完了 / 未完了に戻す", () => {
  test("TC-F05-01 完了にする @both @high", async ({ page, api }, info) => {
    const work = await api.list("仕事");
    await api.task_("洗濯", { listId: work.id });
    await gotoTasks(page, `/tasks?list=${work.id}`);
    await checkOf(page, "洗濯").click();
    await expect.poll(() => sectionTitles(page, "完了")).toEqual(["洗濯"]);
    await expect(row(page, "洗濯")).toHaveClass(/isDone/);
    if (!isSp(info)) await expect(sideCount(page, /^仕事/)).toHaveText("0");
    await expect.poll(async () => (await api.tasks())[0].status).toBe("done");
    await page.reload();
    await ready(page);
    expect(await sectionTitles(page, "完了")).toEqual(["洗濯"]);
  });

  test("TC-F05-02 未完了に戻す @high", async ({ page, api }) => {
    const work = await api.list("仕事");
    await api.task_("洗濯", { listId: work.id, status: "done" });
    await gotoTasks(page, `/tasks?list=${work.id}`);
    await checkOf(page, "洗濯").click();
    await expect.poll(() => sectionTitles(page, "未完了")).toEqual(["洗濯"]);
    await expect(sideCount(page, /^仕事/)).toHaveText("1");
    await expect.poll(async () => (await api.tasks())[0].status).toBe("todo");
  });

  test("TC-F05-03 チェックで詳細は開かない", async ({ page, api }) => {
    await api.task_("洗濯");
    await gotoTasks(page, "/tasks?view=other");
    await checkOf(page, "洗濯").click();
    await waitSaved(page);
    await expect(panel(page)).toHaveCount(0);
    await expect(page).toHaveURL(/\/tasks\?view=other$/);
  });

  test("TC-F05-04 「完了」の区切りを畳む", async ({ page, api }) => {
    await api.task_("済1", { status: "done" });
    await api.task_("済2", { status: "done" });
    await gotoTasks(page, "/tasks?view=other");
    const toggle = main(page).locator("section h2 button[aria-expanded]");
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await expect(row(page, "済1")).toBeHidden();
    await toggle.click();
    await expect(row(page, "済1")).toBeVisible();
  });

  test("TC-F05-05 完了した期限切れは赤くしない", async ({ page, api }) => {
    await api.task_("昨日の済み", { dueDate: addDays(tokyoToday(), -1), status: "done" });
    await gotoTasks(page, "/tasks?view=other");
    await expect(row(page, "昨日の済み")).toContainText("昨日");
    await expect(row(page, "昨日の済み").locator("[class*=overdue]")).toHaveCount(0);
  });
});

test.describe("F-06 タスク編集", () => {
  test("TC-F06-01 詳細を開く・閉じる @both @high", async ({ page, api }, info) => {
    const t = await api.task_("開閉");
    await gotoTasks(page, "/tasks?view=all");
    await openTask(page, "開閉");
    await expect(page).toHaveURL(new RegExp(`/tasks/${t.id}\\?view=all$`));
    if (!isSp(info)) {
      const box = await panel(page).boundingBox();
      expect(box!.x).toBeGreaterThan(600); // PC は右に並ぶ
    } else {
      const box = await panel(page).boundingBox();
      expect(box!.width).toBeGreaterThanOrEqual(389); // SP は全画面
    }
    await closePanel(page, isSp(info));
    await expect(page).toHaveURL(/\/tasks\?view=all$/);
    await openTask(page, "開閉");
    await page.keyboard.press("Escape");
    await expect(panel(page)).toHaveCount(0);
    await expect(page).toHaveURL(/\/tasks\?view=all$/);
    await openTask(page, "開閉");
    await page.goBack();
    await expect(panel(page)).toHaveCount(0);
    await expect(page).toHaveURL(/\/tasks\?view=all$/);
  });

  test("TC-F06-02 タイトルを変えて離れると保存 @high", async ({ page, api }) => {
    await api.task_("古い題");
    await gotoTasks(page, "/tasks?view=other");
    await openTask(page, "古い題");
    await page.locator("#detail-title").fill("新しい題");
    await page.getByRole("heading", { level: 1 }).click();
    await expect(panel(page).getByRole("status").first()).toHaveText("保存しました");
    await expect(row(page, "新しい題")).toBeVisible();
    await page.reload();
    await ready(page);
    await expect(row(page, "新しい題")).toBeVisible();
  });

  test("TC-F06-03 タイトルは Enter でも保存", async ({ page, api }) => {
    await api.task_("古い題");
    await gotoTasks(page, "/tasks?view=other");
    await openTask(page, "古い題");
    await page.locator("#detail-title").fill("Enterで保存");
    await page.locator("#detail-title").press("Enter");
    await expect.poll(async () => (await api.tasks())[0].title).toBe("Enterで保存");
  });

  for (const [id, label, value, message] of [
    ["TC-F06-04", "タイトルを空にする", "", "タイトルを入力してください"],
    ["TC-F06-05", "タイトル101文字", "あ".repeat(101), "100文字以内で入力してください"],
  ] as const) {
    test(`${id} ${label}`, async ({ page, api }) => {
      await api.task_("元の題");
      await gotoTasks(page, "/tasks?view=other");
      await openTask(page, "元の題");
      await page.locator("#detail-title").fill(value);
      await page.getByRole("heading", { level: 1 }).click();
      await expect(page.locator("#detail-title-err")).toHaveText(message);
      await page.waitForTimeout(500);
      expect((await api.tasks())[0].title).toBe("元の題");
    });
  }

  test("TC-F06-06 メモは打つのを止めて1秒で保存 @high", async ({ page, api }) => {
    await api.task_("メモ1");
    await gotoTasks(page, "/tasks?view=other");
    await openTask(page, "メモ1");
    const patches = memoPatches(page);
    await page.locator("#detail-memo").pressSequentially("abc");
    await page.waitForTimeout(1800);
    expect(patches).toHaveLength(1);
    await expect(page.locator("#detail-memo")).toBeVisible(); // 入力欄のまま
    await expect(row(page, "メモ1")).toContainText("メモあり");
    await page.reload();
    await ready(page);
    expect((await api.tasks())[0].description).toBe("abc");
  });

  test("TC-F06-07 メモを貼り付けても保存 @high", async ({ page, api, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await api.task_("メモ2");
    await gotoTasks(page, "/tasks?view=other");
    await openTask(page, "メモ2");
    await page.evaluate(() => navigator.clipboard.writeText("貼り付けた文"));
    await page.locator("#detail-memo").focus();
    await page.keyboard.press("ControlOrMeta+V");
    await expect(page.locator("#detail-memo")).toBeVisible(); // 1文字目で読む表示に変わらない
    await expect.poll(async () => (await api.tasks())[0].description, { timeout: 5000 }).toBe("貼り付けた文");
    await page.reload();
    await ready(page);
    expect((await api.tasks())[0].description).toBe("貼り付けた文");
  });

  test("TC-F06-08 打っている途中は送らない", async ({ page, api }) => {
    await api.task_("ゆっくり");
    await gotoTasks(page, "/tasks?view=other");
    await openTask(page, "ゆっくり");
    const patches = memoPatches(page);
    await page.locator("#detail-memo").pressSequentially("abcde", { delay: 500 });
    expect(patches, "打っている間").toHaveLength(0);
    await page.waitForTimeout(1800);
    expect(patches).toHaveLength(1);
  });

  test("TC-F06-09 保存中に続けて打つと最新の文が残る @high", async ({ page, api }) => {
    await api.task_("順番");
    await gotoTasks(page, "/tasks?view=other");
    await openTask(page, "順番");
    await page.route("**/api/tasks/*", async (route) => {
      if (route.request().method() === "PATCH") await new Promise((r) => setTimeout(r, 1500));
      await route.continue();
    });
    const patches = memoPatches(page);
    await page.locator("#detail-memo").pressSequentially("first");
    await page.waitForTimeout(1100);
    await page.locator("#detail-memo").pressSequentially(" second");
    await page.waitForTimeout(4500);
    expect(patches).toHaveLength(2);
    await page.unrouteAll();
    await page.reload();
    await ready(page);
    expect((await api.tasks())[0].description).toBe("first second");
  });

  test("TC-F06-10 閉じる・別のタスクへ移る直前の分も保存 @high", async ({ page, api }, info) => {
    await api.task_("タスクA");
    await api.task_("タスクB");
    await gotoTasks(page, "/tasks?view=other");
    await openTask(page, "タスクA");
    await page.locator("#detail-memo").pressSequentially("Aのメモ");
    await closePanel(page, isSp(info));
    await openTask(page, "タスクB");
    await page.locator("#detail-memo").pressSequentially("Bのメモ");
    await row(page, "タスクA").locator("button[class*=rowMain]").click();
    await page.waitForTimeout(1500);
    await page.reload();
    await ready(page);
    const memos = Object.fromEntries((await api.tasks()).map((t) => [t.title, t.description]));
    expect(memos).toEqual({ タスクA: "Aのメモ", タスクB: "Bのメモ" });
  });

  test("TC-F06-11 メモ1000文字ちょうど", async ({ page, api }) => {
    await api.task_("長いメモ");
    await gotoTasks(page, "/tasks?view=other");
    await openTask(page, "長いメモ");
    await page.locator("#detail-memo").fill("あ".repeat(1000));
    await expect(page.locator("#detail-memo-count")).toContainText("1000 / 1000");
    await page.getByRole("heading", { level: 1 }).click();
    await page.reload();
    await ready(page);
    await expect.poll(async () => (await api.tasks())[0].description?.length).toBe(1000);
  });

  test("TC-F06-12 メモ1001文字", async ({ page, api }) => {
    await api.task_("長すぎるメモ");
    await gotoTasks(page, "/tasks?view=other");
    await openTask(page, "長すぎるメモ");
    const patches = memoPatches(page);
    await page.locator("#detail-memo").fill("あ".repeat(1001));
    await expect(page.locator("#detail-memo-count")).toContainText("1001 / 1000");
    await page.waitForTimeout(1800);
    expect(patches).toHaveLength(0);
    await expect(panel(page).getByRole("alert").filter({ hasText: /\S/ })).toHaveCount(0);
    await page.getByRole("heading", { level: 1 }).click();
    await expect(panel(page).getByRole("alert").filter({ hasText: /\S/ })).toHaveText("1,000文字以内で入力してください");
    await expect(page.locator("#detail-memo")).toBeVisible();
    expect(patches).toHaveLength(0);
    expect((await api.tasks())[0].description).toBeNull();
  });

  test("TC-F06-13 メモを空にする", async ({ page, api }) => {
    await api.task_("空にする", { description: "消すメモ" });
    await gotoTasks(page, "/tasks?view=other");
    await expect(row(page, "空にする")).toContainText("メモあり");
    await openTask(page, "空にする");
    await panel(page).locator("[class*=memoText]").click();
    await page.locator("#detail-memo").fill("");
    await page.getByRole("heading", { level: 1 }).click();
    await expect.poll(async () => (await api.tasks())[0].description).toBeNull();
    await expect(row(page, "空にする")).not.toContainText("メモあり");
  });

  test("TC-F06-14 リストを変える @high", async ({ page, api }) => {
    const work = await api.list("仕事");
    const shop = await api.list("買い物");
    await api.task_("移すもの", { listId: work.id });
    await gotoTasks(page, `/tasks?list=${work.id}`);
    await openTask(page, "移すもの");
    await page.locator("#detail-list").selectOption({ label: "買い物" });
    await expect(panel(page).locator("[class*=crumb]")).toHaveText("買い物");
    await expect(row(page, "移すもの")).toHaveCount(0);
    await expect.poll(async () => (await api.tasks())[0].listId).toBe(shop.id);
    await gotoTasks(page, `/tasks?list=${shop.id}`);
    await expect(row(page, "移すもの")).toBeVisible();
  });

  test("TC-F06-15 リストの選び先に「その他」(一番下)", async ({ page, api }) => {
    const work = await api.list("仕事");
    await api.list("買い物");
    await api.task_("移すもの", { listId: work.id });
    await gotoTasks(page, `/tasks?list=${work.id}`);
    await openTask(page, "移すもの");
    expect(await page.locator("#detail-list option").allInnerTexts()).toEqual(["仕事", "買い物", "その他"]);
    await page.locator("#detail-list").selectOption({ label: "その他" });
    await expect.poll(async () => (await api.tasks())[0].listId).toBeNull();
  });

  test("TC-F06-16 作成日の表示", async ({ page, api }) => {
    await api.task_("作成日");
    await gotoTasks(page, "/tasks?view=other");
    await openTask(page, "作成日");
    await expect(panel(page)).toContainText(/\d{1,2}\/\d{1,2} 作成/);
  });
});

test.describe("F-07 タスク削除", () => {
  test("TC-F07-01 確認してから消す @both @high", async ({ page, api }) => {
    await api.task_("牛乳");
    await gotoTasks(page, "/tasks?view=other");
    await openTask(page, "牛乳");
    await panel(page).getByRole("button", { name: "削除", exact: true }).click();
    await expect(dialog(page).locator("h2")).toHaveText("タスクを削除");
    await expect(dialog(page).locator("p")).toHaveText("『牛乳』を削除します。元に戻せません。");
    await expect(dialog(page).getByRole("button", { name: "キャンセル" })).toBeFocused();
    await dialog(page).getByRole("button", { name: "削除" }).click();
    await expect(panel(page)).toHaveCount(0);
    await expect(row(page, "牛乳")).toHaveCount(0);
    await expect.poll(async () => (await api.tasks()).length).toBe(0);
    await page.reload();
    await ready(page);
    await expect(row(page, "牛乳")).toHaveCount(0);
  });

  test("TC-F07-02 キャンセル・Esc・外側 @high", async ({ page, api }) => {
    await api.task_("牛乳");
    await gotoTasks(page, "/tasks?view=other");
    await openTask(page, "牛乳");
    const del = panel(page).getByRole("button", { name: "削除", exact: true });
    await del.click();
    await dialog(page).getByRole("button", { name: "キャンセル" }).click();
    await expect(dialog(page)).toHaveCount(0);
    await del.click();
    await page.keyboard.press("Escape");
    await expect(dialog(page)).toHaveCount(0);
    await del.click();
    await page.mouse.click(5, 5);
    await expect(dialog(page)).toHaveCount(0);
    await expect(panel(page)).toBeVisible();
    expect(await api.tasks()).toHaveLength(1);
  });
});

test.describe("F-08 期限の設定", () => {
  test("TC-F08-01 「今日 / 明日 / なし」 @high", async ({ page, api }) => {
    await fixToday(page);
    await api.task_("期限");
    await gotoTasks(page, "/tasks?view=other");
    await openTask(page, "期限");
    const quick = panel(page).getByRole("group", { name: "期限をすぐ選ぶ" });
    await quick.getByRole("button", { name: "明日" }).click();
    await expect(panel(page).locator("[class*=dueText]")).toHaveText("11/20(金)");
    await expect(row(page, "期限")).toContainText("明日");
    await expect.poll(async () => (await api.tasks())[0].dueDate).toBe("2026-11-20");
    await quick.getByRole("button", { name: "今日" }).click();
    await expect(panel(page).locator("[class*=dueText]")).toHaveText("11/19(木)");
    await expect(row(page, "期限")).toContainText("今日");
    await expect.poll(async () => (await api.tasks())[0].dueDate).toBe(FIXED_TODAY);
    await quick.getByRole("button", { name: "なし" }).click();
    await expect(panel(page).locator("[class*=dueText]")).toHaveCount(0);
    await expect.poll(async () => (await api.tasks())[0].dueDate).toBeNull();
  });

  test("TC-F08-02 日付の入力欄で選ぶ", async ({ page, api }) => {
    await fixToday(page);
    await api.task_("期限");
    await gotoTasks(page, "/tasks?view=other");
    await openTask(page, "期限");
    await page.locator("#detail-due").fill("2026-11-16");
    await expect(panel(page).locator("[class*=dueText]")).toHaveText("11/16(月)・期限切れ");
    await expect(panel(page).locator("[class*=dueTextOverdue]")).toBeVisible();
    await expect(row(page, "期限").locator("[class*=overdue]")).toContainText("11/16");
  });

  test("TC-F08-03 一覧の期限の出し方", async ({ page, api }) => {
    await fixToday(page);
    const work = await api.list("仕事");
    for (const [title, d] of [["昨日のもの", "2026-11-18"], ["今日のもの", "2026-11-19"], ["明日のもの", "2026-11-20"], ["来週のもの", "2026-11-25"]]) {
      await api.task_(title, { listId: work.id, dueDate: d });
    }
    await gotoTasks(page, `/tasks?list=${work.id}`);
    const meta = (t: string) => row(page, t).locator("[class*=meta]");
    await expect(meta("昨日のもの")).toContainText("昨日");
    await expect(row(page, "昨日のもの").locator("[class*=overdue]")).toBeVisible();
    await expect(meta("今日のもの")).toContainText("今日");
    await expect(meta("明日のもの")).toContainText("明日");
    await expect(meta("来週のもの")).toContainText("11/25");
  });

  test("TC-F08-04 正しくない日付(API)", async ({ api }) => {
    const t = await api.task_("期限");
    const res = await api.req.patch(`/api/tasks/${t.id}`, { data: { dueDate: "2026-13-40" } });
    expect(res.status()).toBe(400);
    expect((await res.json()).error).toBe("正しい日付を選んでください");
  });
});

test.describe("F-09 優先度の設定", () => {
  test("TC-F09-01 高・中・低を選ぶ @high", async ({ page, api }) => {
    await api.task_("優先度");
    await gotoTasks(page, "/tasks?view=other");
    await openTask(page, "優先度");
    const prio = panel(page).getByRole("group", { name: "優先度" });
    await prio.getByRole("button", { name: "高" }).click();
    await expect(row(page, "優先度").getByLabel("優先度 高")).toBeVisible();
    await expect.poll(async () => (await api.tasks())[0].priority).toBe("high");
    await page.reload();
    await ready(page);
    await expect(prio.getByRole("button", { name: "高" })).toHaveAttribute("aria-pressed", "true");
    await prio.getByRole("button", { name: "低" }).click();
    await expect(row(page, "優先度").getByLabel("優先度 高")).toHaveCount(0);
    await expect.poll(async () => (await api.tasks())[0].priority).toBe("low");
  });

  test("TC-F09-02 はじめは中", async ({ page }) => {
    await gotoTasks(page, "/tasks?view=other");
    await addViaForm(page, "新しい");
    await waitSaved(page);
    await openTask(page, "新しい");
    await expect(panel(page).getByRole("group", { name: "優先度" }).getByRole("button", { name: "中" })).toHaveAttribute("aria-pressed", "true");
  });

  test("TC-F09-03 決まった値以外(API)", async ({ api }) => {
    const t = await api.task_("優先度");
    const res = await api.req.patch(`/api/tasks/${t.id}`, { data: { priority: "urgent" } });
    expect(res.status()).toBe(400);
    expect((await res.json()).error).toBe("優先度は high / medium / low のどれかを指定してください");
  });
});

test.describe("F-11 絞り込み", () => {
  test("TC-F11-01 すべて / 未完了 / 完了 @high", async ({ page, api }) => {
    const work = await api.list("仕事");
    await api.task_("未1", { listId: work.id });
    await api.task_("未2", { listId: work.id });
    await api.task_("済1", { listId: work.id, status: "done" });
    await gotoTasks(page, `/tasks?list=${work.id}`);
    await tab(page, "未完了").click();
    await expect(page).toHaveURL(/status=todo/);
    expect((await rowTitles(page)).sort()).toEqual(["未1", "未2"]);
    await tab(page, "完了").click();
    await expect(page).toHaveURL(/status=done/);
    expect(await rowTitles(page)).toEqual(["済1"]);
    await tab(page, "すべて").click();
    await expect(page).not.toHaveURL(/status=/);
    expect(await rowTitles(page)).toHaveLength(3);
  });

  test("TC-F11-02 タブの切り替えは「戻る」の履歴に積まない", async ({ page, api }) => {
    await api.list("仕事");
    await gotoTasks(page, "/tasks");
    await sidebar(page).getByRole("link", { name: /^仕事/ }).click();
    await tab(page, "未完了").click();
    await tab(page, "完了").click();
    await page.goBack();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("今日");
  });

  test("TC-F11-03 再読み込みで同じタブ", async ({ page, api }) => {
    await api.task_("済1", { status: "done" });
    await gotoTasks(page, "/tasks?view=other");
    await tab(page, "完了").click();
    await page.reload();
    await ready(page);
    await expect(tab(page, "完了")).toHaveAttribute("aria-pressed", "true");
  });
});

test.describe("F-12 「今日」ビュー", () => {
  test("TC-F12-01 出すもの・出さないもの @high", async ({ page, api }) => {
    const today = tokyoToday();
    const work = await api.list("仕事");
    await api.task_("過ぎた仕事", { listId: work.id, dueDate: addDays(today, -1) });
    await api.task_("今日のその他", { dueDate: today });
    await api.task_("明日のもの", { listId: work.id, dueDate: addDays(today, 1) });
    await api.task_("期限なし", { listId: work.id });
    await api.task_("今日済ませた", { listId: work.id, dueDate: addDays(today, -1), status: "done" });
    await gotoTasks(page, "/tasks");
    expect(await sectionTitles(page, "期限切れ")).toEqual(["過ぎた仕事"]);
    expect(await sectionTitles(page, /^今日/)).toEqual(["今日のその他"]);
    expect(await sectionTitles(page, "完了")).toEqual(["今日済ませた"]);
    expect((await rowTitles(page)).sort()).toEqual(["今日のその他", "今日済ませた", "過ぎた仕事"].sort());
    await expect(row(page, "過ぎた仕事").locator("[class*=meta]")).toContainText("仕事");
    await expect(row(page, "今日のその他").locator("[class*=meta]")).toContainText("その他");
  });

  test("TC-F12-02 見出しと進み具合", async ({ page, api }) => {
    await fixToday(page);
    await api.task_("今日のもの", { dueDate: FIXED_TODAY });
    await gotoTasks(page, "/tasks");
    await expect(main(page).locator("[class*=date]").first()).toHaveText("11月19日(木)");
    await expect(main(page).locator("[class*=progressLabel]")).toHaveText(/^1件中\s?0件完了$/);
  });

  test("TC-F12-03 「今日」の区切りでは期限の「今日」を省く", async ({ page, api }) => {
    await fixToday(page);
    await api.task_("今日のもの", { dueDate: FIXED_TODAY });
    await gotoTasks(page, "/tasks");
    await expect(row(page, "今日のもの").locator("[class*=meta]")).not.toContainText("今日");
  });

  test("TC-F12-04 サイドバーの「今日」の数", async ({ page, api }) => {
    const today = tokyoToday();
    await api.task_("過ぎた", { dueDate: addDays(today, -1) });
    await api.task_("今日", { dueDate: today });
    await api.task_("明日", { dueDate: addDays(today, 1) });
    await api.task_("済み", { dueDate: today, status: "done" });
    await gotoTasks(page, "/tasks?view=all");
    await expect(sideCount(page, /^今日/)).toHaveText("2");
  });

  test.describe("TC-F12-05", () => {
    test.use({ timezoneId: "America/Los_Angeles" });
    test("TC-F12-05 端末の地域の日付で判定する", async ({ page, api }) => {
      await fixToday(page, "2026-11-19", "20:00:00-08:00");
      await api.task_("20日のもの", { dueDate: "2026-11-20" });
      await api.task_("19日のもの", { dueDate: "2026-11-19" });
      await gotoTasks(page, "/tasks");
      await expect(row(page, "19日のもの")).toBeVisible();
      await expect(row(page, "20日のもの")).toHaveCount(0);
    });
  });

  test("TC-F12-06 today を付けない(API)", async ({ api }) => {
    const res = await api.req.get("/api/tasks?view=today");
    expect(res.status()).toBe(400);
  });
});

test.describe("F-20 「すべて」ページ", () => {
  test("TC-F20-01 全リストと「その他」を1つの一覧に @high", async ({ page, api }) => {
    const work = await api.list("仕事");
    const shop = await api.list("買い物");
    await api.task_("仕事のもの", { listId: work.id });
    await api.task_("買い物のもの", { listId: shop.id });
    await api.task_("その他のもの");
    await gotoTasks(page, "/tasks?view=all");
    expect((await rowTitles(page)).sort()).toEqual(["その他のもの", "仕事のもの", "買い物のもの"].sort());
    await expect(row(page, "仕事のもの").locator("[class*=meta] [class*=swatch]")).toHaveCount(1);
    await expect(row(page, "仕事のもの").locator("[class*=meta]")).toContainText("仕事");
    await expect(row(page, "その他のもの").locator("[class*=meta] [class*=swatch]")).toHaveCount(0);
    await expect(row(page, "その他のもの").locator("[class*=meta]")).toContainText("その他");
    await expect(main(page).locator("[class*=eyebrow]")).toHaveText("全リストのタスク");
    await expect(main(page).locator("[class*=summary]")).toHaveText("未完了 3件・完了 0件");
  });

  test("TC-F20-02 サイドバーの「すべて」の数", async ({ page, api }) => {
    for (const t of ["a", "b", "c"]) await api.task_(t);
    await api.task_("d", { status: "done" });
    await gotoTasks(page, "/tasks");
    await expect(sideCount(page, /^すべて/)).toHaveText("3");
  });

  test("TC-F20-03 古い URL", async ({ page }) => {
    await gotoTasks(page, "/tasks?view=inbox");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("その他");
    await expect(page).toHaveURL(/\/tasks\?view=other$/);
  });

  test("TC-F20-04 絞り込みタブも使える", async ({ page, api }) => {
    await api.task_("未");
    await api.task_("済", { status: "done" });
    await gotoTasks(page, "/tasks?view=all");
    await tab(page, "完了").click();
    expect(await rowTitles(page)).toEqual(["済"]);
  });
});
