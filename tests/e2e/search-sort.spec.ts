// F-13 キーワード検索 / F-14 並び替え切替
import type { Page } from "@playwright/test";
import { test, expect, gotoTasks, row, rowTitles, sectionTitles, panel, checkOf, sidebar, main, tokyoToday, addDays, ready, openTask } from "./fixtures";

const box = (page: Page) => page.locator("[role=search] input");
const results = (page: Page) => main(page).locator("li [class*=taskTitle]");
async function search(page: Page, q: string) {
  await box(page).fill(q);
  await expect(page).toHaveURL(/[?&]q=/);
}
const decoded = (page: Page) => decodeURIComponent(page.url());

test.describe("F-13 キーワード検索", () => {
  test("TC-F13-01 タイトルとメモを、全リスト・その他・完了まで探す @both @high", async ({ page, api }, info) => {
    const work = await api.list("仕事");
    await api.task_("資料を送る", { listId: work.id });
    await api.task_("請求書", { status: "done", description: "参考の資料はここ" });
    await api.task_("関係ない");
    await gotoTasks(page, `/tasks?list=${work.id}`);
    if (info.project.name === "sp") await page.getByRole("button", { name: "タスクを検索" }).click();
    await search(page, "資料");
    await expect(main(page).locator("p[class*=count]").first()).toHaveText("2件見つかりました");
    expect(await sectionTitles(page, "未完了")).toEqual(["資料を送る"]);
    expect(await sectionTitles(page, "完了")).toEqual(["請求書"]);
    await expect(row(page, "資料を送る").locator("mark")).toHaveText("資料");
    await expect(row(page, "資料を送る")).toContainText("タイトルに一致");
    await expect(row(page, "請求書")).toContainText("メモに一致");
    await expect(row(page, "請求書").locator("[class*=snippet]")).toContainText("メモ:");
    await expect(row(page, "請求書").locator("[class*=snippet] mark")).toHaveText("資料");
  });

  test("TC-F13-02 大文字小文字・全角半角・ひらがなカタカナ", async ({ page, api }) => {
    await api.task_("Report");
    await api.task_("ﾚﾎﾟｰﾄ確認");
    await api.task_("りんご");
    await gotoTasks(page);
    for (const [q, title] of [["report", "Report"], ["レポート", "ﾚﾎﾟｰﾄ確認"], ["リンゴ", "りんご"]]) {
      await search(page, q);
      await expect.poll(() => rowTitles(page), q).toEqual([title]);
    }
  });

  test("TC-F13-03 空白で区切ると AND", async ({ page, api }) => {
    await api.task_("資料 送る");
    await api.task_("資料 作る");
    await gotoTasks(page);
    for (const q of ["資料 送る", "資料　送る"]) {
      await search(page, q);
      await expect.poll(() => rowTitles(page), q).toEqual(["資料 送る"]);
    }
  });

  test("TC-F13-04 見つからない", async ({ page, api }) => {
    await api.task_("何か");
    await gotoTasks(page);
    await search(page, "請求書の控え");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("「請求書の控え」は見つかりませんでした");
    await expect(main(page)).toContainText("タイトルとメモを、全リストと完了済みまで探しました。短い言葉や、別の言い方で試してみてください。");
  });

  test("TC-F13-05 空白だけでは探さない、100文字まで", async ({ page, api }) => {
    await api.task_("何か");
    await gotoTasks(page);
    await box(page).fill("   ");
    await page.waitForTimeout(800);
    await expect(results(page)).toHaveCount(0);
    await expect(main(page).getByText(/件見つかりました|は見つかりませんでした/)).toHaveCount(0);
    await box(page).fill("");
    await box(page).pressSequentially("a".repeat(101));
    await expect(box(page)).toHaveValue("a".repeat(100));
  });

  test("TC-F13-06 URL・再読み込み・「戻る」", async ({ page, api }) => {
    const work = await api.list("仕事");
    await api.task_("資料", { listId: work.id });
    await gotoTasks(page, `/tasks?list=${work.id}`);
    await box(page).pressSequentially("資料", { delay: 100 });
    await expect.poll(() => decoded(page)).toContain("q=資料");
    await page.reload();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("「資料」の検索結果");
    await page.goBack();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("仕事");
    expect(decoded(page)).not.toContain("q=");
  });

  test("TC-F13-07 やめ方(PC)", async ({ page, api }) => {
    const work = await api.list("仕事");
    await api.task_("資料", { listId: work.id });
    await gotoTasks(page, `/tasks?list=${work.id}`);
    const heading = page.getByRole("heading", { level: 1 });
    await search(page, "資料");
    await page.getByRole("button", { name: "検索をやめる" }).click();
    await expect(heading).toHaveText("仕事");
    await search(page, "資料");
    await box(page).press("Escape");
    await expect(heading).toHaveText("仕事");
    await search(page, "資料");
    await box(page).fill("");
    await expect(heading).toHaveText("仕事");
    await search(page, "資料");
    await sidebar(page).getByRole("link", { name: /^すべて/ }).click();
    await expect(heading).toHaveText("すべて");
  });

  test("TC-F13-08 やめ方(SP) @sp-only", async ({ page, api }) => {
    await api.task_("資料");
    await gotoTasks(page, "/tasks?view=all");
    await page.getByRole("button", { name: "タスクを検索" }).click();
    await expect(box(page)).toBeFocused();
    await expect(main(page)).toContainText("タイトルとメモを、全リストと完了済みまで探します");
    await box(page).fill("資料");
    await expect(results(page)).toHaveCount(1);
    await page.getByRole("button", { name: "入力を消す" }).click();
    await expect(box(page)).toHaveValue("");
    await expect(box(page)).toBeVisible();
    await page.getByRole("button", { name: "検索をやめて戻る" }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("すべて");
  });

  test("TC-F13-09 結果から詳細を開いて戻る", async ({ page, api }) => {
    await api.task_("資料");
    await gotoTasks(page);
    await search(page, "資料");
    await openTask(page, "資料");
    await expect(panel(page).locator("button[class*=back]")).toHaveText("検索結果");
    await panel(page).getByRole("button", { name: "閉じる" }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("「資料」の検索結果");
  });

  test("TC-F13-10 結果で完了にしても消えない", async ({ page, api }) => {
    await api.task_("資料");
    await gotoTasks(page);
    await search(page, "資料");
    await checkOf(page, "資料").click();
    await expect.poll(() => sectionTitles(page, "完了")).toEqual(["資料"]);
  });

  test("TC-F13-11 検索中に出さないもの", async ({ page, api }) => {
    await api.task_("資料", { dueDate: tokyoToday() });
    await gotoTasks(page);
    await search(page, "資料");
    await expect(results(page)).toHaveCount(1);
    await expect(main(page).getByRole("group", { name: "絞り込み" })).toHaveCount(0);
    await expect(main(page).getByRole("button", { name: /並び替え/ })).toHaveCount(0);
    await expect(page.locator("#quick-add")).toHaveCount(0);
    await expect(main(page).getByRole("progressbar")).toHaveCount(0);
    await expect(sidebar(page).locator("[aria-current=page]")).toHaveCount(0);
  });

  test("TC-F13-12 記号で探しても壊れず、その文字のまま探す", async ({ page, api }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
    for (const t of ["a.c", "abc", "1*2", "12", "(メモ)", "[重要]", "C:\\temp"]) await api.task_(t);
    await gotoTasks(page);
    for (const [q, expected] of [
      [".", ["a.c"]],
      ["a.c", ["a.c"]],
      ["*", ["1*2"]],
      ["(", ["(メモ)"]],
      ["[", ["[重要]"]],
      ["\\", ["C:\\temp"]],
    ] as const) {
      await search(page, q);
      await expect.poll(() => rowTitles(page), q).toEqual(expected);
    }
    expect(errors).toEqual([]);
  });
});

test.describe("F-14 並び替え切替", () => {
  const sortButton = (page: Page) => main(page).getByRole("button", { name: /^並び替え:/ });

  async function seed(api: import("./fixtures").Api) {
    const work = await api.list("仕事");
    const today = tokyoToday();
    // 作る順: 25日(中) → 20日(低) → 20日(高) → 期限なし
    await api.task_("25日・中", { listId: work.id, dueDate: addDays(today, 11) });
    await api.task_("20日・低", { listId: work.id, dueDate: addDays(today, 6), priority: "low" });
    await api.task_("20日・高", { listId: work.id, dueDate: addDays(today, 6), priority: "high" });
    await api.task_("期限なし", { listId: work.id });
    return work;
  }

  test("TC-F14-01 締切日順(はじめ) @high", async ({ page, api }) => {
    const work = await seed(api);
    await gotoTasks(page, `/tasks?list=${work.id}`);
    expect(await rowTitles(page)).toEqual(["20日・高", "20日・低", "25日・中", "期限なし"]);
    await expect(sortButton(page)).toHaveText("並び替え: 締切日順");
  });

  test("TC-F14-02 作成日順 @high", async ({ page, api }) => {
    const work = await seed(api);
    await gotoTasks(page, `/tasks?list=${work.id}`);
    await sortButton(page).click();
    await page.getByRole("menuitemradio", { name: /作成日順/ }).click();
    await expect(page.getByRole("menu")).toHaveCount(0);
    await expect.poll(() => rowTitles(page)).toEqual(["期限なし", "20日・高", "20日・低", "25日・中"]);
    await expect(row(page, "期限なし")).toContainText(/\d{1,2}\/\d{1,2} 作成/);
  });

  test("TC-F14-03 覚える(cookie・全ビュー共通)", async ({ page, api }) => {
    const work = await seed(api);
    await gotoTasks(page, `/tasks?list=${work.id}`);
    await sortButton(page).click();
    await page.getByRole("menuitemradio", { name: /作成日順/ }).click();
    await page.getByRole("link", { name: /^すべて/ }).first().click();
    await expect(sortButton(page)).toHaveText("並び替え: 作成日順");
    expect(page.url()).not.toMatch(/sort=/);
    // 再読み込みしたときの最初の HTML(サーバーが作ったもの)から作成日順になっている
    const html = await (await page.request.get("/tasks?view=all")).text();
    const order = ["期限なし", "20日・高", "20日・低", "25日・中"].map((t) => html.indexOf(`>${t}<`));
    expect(order.every((i) => i > 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    await page.reload();
    await ready(page);
    expect(await rowTitles(page)).toEqual(["期限なし", "20日・高", "20日・低", "25日・中"]);
  });

  test("TC-F14-04 作成日順で追加すると一番上", async ({ page, api }) => {
    const work = await seed(api);
    await page.context().addCookies([{ name: "sort", value: "created", url: "http://localhost:3100" }]);
    await gotoTasks(page, `/tasks?list=${work.id}`);
    await page.locator("#quick-add").fill("いま足した");
    await page.locator("#quick-add").press("Enter");
    await expect.poll(async () => (await sectionTitles(page, "未完了"))[0]).toBe("いま足した");
  });

  test("TC-F14-05 「今日」の区切りは崩さない", async ({ page, api }) => {
    const today = tokyoToday();
    await api.task_("過ぎた1", { dueDate: addDays(today, -3) });
    await api.task_("過ぎた2", { dueDate: addDays(today, -1) });
    await api.task_("今日1", { dueDate: today, priority: "high" });
    await api.task_("今日2", { dueDate: today });
    await page.context().addCookies([{ name: "sort", value: "created", url: "http://localhost:3100" }]);
    await gotoTasks(page, "/tasks");
    expect(await sectionTitles(page, "期限切れ")).toEqual(["過ぎた2", "過ぎた1"]);
    expect(await sectionTitles(page, /^今日/)).toEqual(["今日2", "今日1"]);
  });

  test("TC-F14-06 完了は下にまとめる", async ({ page, api }) => {
    await api.task_("済み", { status: "done" });
    await api.task_("未完了");
    for (const sort of ["due", "created"]) {
      await page.context().addCookies([{ name: "sort", value: sort, url: "http://localhost:3100" }]);
      await gotoTasks(page, "/tasks?view=other");
      expect(await rowTitles(page), sort).toEqual(["未完了", "済み"]);
    }
  });
});
