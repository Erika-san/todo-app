// 画面幅・言語・キーボード(TC-UI)
import type { Locator, Page } from "@playwright/test";
import { test, expect, gotoTasks, row, panel, dialog, sidebar, main, openTask, addViaForm, ready } from "./fixtures";

const selectButton = (page: Page) => main(page).getByRole("button", { name: "選択", exact: true });
const size = async (l: Locator) => {
  const b = await l.boundingBox();
  if (!b) throw new Error("見えていない");
  return { w: Math.round(b.width), h: Math.round(b.height) };
};
const focusedText = (page: Page) => page.evaluate(() => (document.activeElement as HTMLElement | null)?.innerText?.trim() ?? "");

test.describe("画面幅", () => {
  test("TC-UI-01 主な流れを SP で通す @sp-only @high", async ({ page, api }) => {
    await gotoTasks(page);
    await page.getByRole("button", { name: "メニューを開く" }).click();
    const drawer = page.locator("dialog[open] nav");
    await drawer.getByRole("button", { name: "リストを追加" }).click();
    await drawer.getByLabel("新しいリストの名前").fill("スマホ");
    await drawer.getByLabel("新しいリストの名前").press("Enter");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("スマホ");
    await addViaForm(page, "スマホで追加");
    await expect(main(page).locator("li[aria-busy]")).toHaveCount(0);
    await openTask(page, "スマホで追加");
    await panel(page).getByRole("button", { name: "完了にする" }).click();
    await expect.poll(async () => (await api.tasks())[0]?.status).toBe("done");
    await panel(page).getByRole("button", { name: "削除", exact: true }).click();
    await dialog(page).getByRole("button", { name: "削除" }).click();
    await expect.poll(async () => (await api.tasks()).length).toBe(0);
    const width = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(width).toBeLessThanOrEqual(390);
  });

  test("TC-UI-02 押せる範囲 44px 以上(SP) @sp-only", async ({ page, api }) => {
    await api.list("仕事");
    for (const t of ["a", "b"]) await api.task_(t);
    await gotoTasks(page, "/tasks?view=other");
    expect((await size(page.getByRole("button", { name: "メニューを開く" }))).h).toBeGreaterThanOrEqual(44);
    expect((await size(page.getByRole("button", { name: "タスクを検索" }))).h).toBeGreaterThanOrEqual(44);
    const sort = main(page).getByRole("button", { name: /^並び替え:/ });
    expect((await size(sort)).h).toBeGreaterThanOrEqual(44);
    await sort.click();
    for (const item of await page.getByRole("menuitemradio").all()) expect((await size(item)).h).toBeGreaterThanOrEqual(52);
    await page.keyboard.press("Escape");
    expect((await size(selectButton(page))).h).toBeGreaterThanOrEqual(44);
    await selectButton(page).click();
    const top = main(page).locator("header[class*=top]");
    for (const b of await top.getByRole("button").all()) expect((await size(b)).h).toBeGreaterThanOrEqual(44);
    await row(page, "a").click();
    const dock = page.getByRole("group", { name: "選択したタスクの操作" });
    for (const b of await dock.getByRole("button").all()) expect((await size(b)).h).toBeGreaterThanOrEqual(48);
    await dock.getByRole("button", { name: "リストに移動" }).click();
    const sheetButtons = page.locator("dialog[open]").getByRole("button");
    // シートの項目(移動先)は 52px 以上、下の「キャンセル」も含めて押せる範囲は 44px 以上
    for (const b of await sheetButtons.all()) {
      const h = (await size(b)).h;
      expect(h).toBeGreaterThanOrEqual((await b.innerText()).trim() === "キャンセル" ? 44 : 52);
    }
    await page.keyboard.press("Escape");
    await top.getByRole("button", { name: "キャンセル" }).click();
    await page.getByRole("button", { name: "タスクを検索" }).click();
    expect((await size(page.getByRole("button", { name: "検索をやめて戻る" }))).h).toBeGreaterThanOrEqual(44);
    // 入力欄(見えている枠)は 44px、中の × は 36px
    expect((await size(page.locator("[role=search] [class*=field]"))).h).toBeGreaterThanOrEqual(44);
    await page.locator("[role=search] input").fill("a");
    expect((await size(page.getByRole("button", { name: "入力を消す" }))).h).toBeGreaterThanOrEqual(36);
  });

  for (const [width, kind] of [[1280, "右に並ぶ"], [900, "上に重なる"], [390, "全画面"]] as const) {
    test(`TC-UI-03 画面幅ごとの詳細の出し方(${width}px: ${kind})`, async ({ page, api }) => {
      await page.setViewportSize({ width, height: 800 });
      await api.task_("幅");
      await gotoTasks(page, "/tasks?view=other");
      const before = await main(page).boundingBox();
      await openTask(page, "幅");
      const p = (await panel(page).boundingBox())!;
      const m = (await main(page).boundingBox())!;
      if (width === 1280) {
        expect(Math.round(p.width)).toBe(380);
        expect(Math.round(m.x + m.width)).toBeLessThanOrEqual(Math.round(p.x) + 1); // 一覧の右に並ぶ
      } else if (width === 900) {
        expect(Math.round(p.x + p.width)).toBe(900);
        expect(Math.round(m.width)).toBe(Math.round(before!.width)); // 一覧は細くならない(上に重なる)
      } else {
        expect(Math.round(p.width)).toBe(390);
      }
    });
  }
});

test.describe("言語", () => {
  async function collect(page: Page, lang: "ja" | "en") {
    const texts: string[] = [];
    const grab = async (label: string) => texts.push(`[${label}] ` + (await page.locator("body").innerText()));
    await gotoTasks(page);
    await grab("today");
    await gotoTasks(page, "/tasks?view=all");
    await grab("all");
    await sidebar(page).getByRole("link", { name: /^Work/ }).click();
    await grab("list");
    await openTask(page, "Alpha");
    await grab("detail");
    await panel(page).getByRole("button", { name: lang === "ja" ? "削除" : "Delete", exact: true }).click();
    await grab("confirm");
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    await sidebar(page).getByRole("button", { name: lang === "ja" ? "設定" : "Settings" }).click();
    await grab("settings");
    await page.keyboard.press("Escape");
    await page.locator("[role=search] input").fill("alpha");
    await grab("search");
    await main(page).getByRole("button", { name: lang === "ja" ? "選択" : "Select", exact: true }).click();
    await grab("select");
    return texts.join("\n");
  }

  test("TC-UI-04 辞書のキーがそのまま出ていない", async ({ page, api, browser }) => {
    const work = await api.list("Work");
    await api.task_("Alpha", { listId: work.id, description: "note" });
    await api.task_("Beta", { listId: work.id, status: "done" });
    // 日本語
    const ja = await collect(page, "ja");
    expect(ja).not.toMatch(/\b[a-z]+[A-Z][A-Za-z]+\b/); // titleRequired のような形
    // 英語
    await api.setLanguage("en");
    await page.context().addCookies([{ name: "lang", value: "en", url: "http://localhost:3100" }]);
    const en = await collect(page, "en");
    expect(en).not.toMatch(/\b[a-z]+[A-Z][A-Za-z]+\b/);
    expect(en.match(/[぀-ヿ一-龯]+/g) ?? []).toEqual(["日本語"]); // 言語の選び肢の名前だけ
    // ログイン前の画面
    // 新しいブラウザもテストの設定(ログイン状態)を引き継ぐので、cookie なしをはっきり指定する
    const anon = await browser.newContext({ baseURL: "http://localhost:3100", storageState: { cookies: [], origins: [] } });
    const p = await anon.newPage();
    for (const path of ["/login", "/signup"]) {
      await p.goto(path);
      const text = await p.locator("body").innerText();
      expect(text).not.toMatch(/\b[a-z]+[A-Z][A-Za-z]+\b/);
      // 日本語の文字は、言語の選び肢の「日本語」だけ(選んでいない選び肢は画面の文字に入らないこともある)
      expect((text.match(/[぀-ヿ一-龯]+/g) ?? []).filter((w) => w !== "日本語"), `${path} ${p.url()}`).toEqual([]);
    }
    await anon.close();
  });
});

test.describe("キーボード", () => {
  test("TC-UI-05 並び替えのキーボード操作", async ({ page, api }) => {
    await api.task_("a");
    await gotoTasks(page, "/tasks?view=other");
    const button = main(page).getByRole("button", { name: /^並び替え:/ });
    await button.focus();
    await page.keyboard.press("Enter");
    const due = page.getByRole("menuitemradio", { name: /締切日順/ });
    const created = page.getByRole("menuitemradio", { name: /作成日順/ });
    await expect(due).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(created).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(due).toBeFocused(); // 端で反対側へ
    await page.keyboard.press("ArrowUp");
    await expect(created).toBeFocused();
    await page.keyboard.press("Home");
    await expect(due).toBeFocused();
    await page.keyboard.press("End");
    await expect(created).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("menu")).toHaveCount(0);
    await expect(button).toHaveText(/作成日順/);
    await page.keyboard.press("Enter"); // フォーカスはボタンに戻っている
    await expect(page.getByRole("menu")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("menu")).toHaveCount(0);
    await expect(button).toBeFocused();
  });

  test("TC-UI-06 まとめて操作のキーボード操作", async ({ page, api }) => {
    for (const t of ["一", "二"]) await api.task_(t);
    await gotoTasks(page, "/tasks?view=other");
    await selectButton(page).focus();
    await page.keyboard.press("Enter");
    const first = main(page).locator("input[data-pick]").first();
    await expect(first).toBeFocused();
    await page.keyboard.press("Space");
    await expect(first).toBeChecked();
    await page.keyboard.press("Tab");
    await expect(main(page).locator("input[data-pick]").nth(1)).toBeFocused();
    await page.keyboard.press("Space");
    await expect(page.getByRole("group", { name: "選択したタスクの操作" }).locator("[role=status]")).toHaveText("2件を選択中");
    await page.keyboard.press("Escape");
    await expect(selectButton(page)).toBeFocused();
  });

  test("TC-UI-07 メモのキーボード操作", async ({ page, api }) => {
    await api.task_("メモ", { description: "見る https://example.com/a と https://example.com/b" });
    await gotoTasks(page, "/tasks?view=other");
    await openTask(page, "メモ");
    await page.locator("#detail-list").focus();
    await page.keyboard.press("Tab");
    const edit = panel(page).getByRole("button", { name: "メモを書き直す" });
    await expect(edit).toBeFocused();
    const outline = await panel(page).locator("[class*=memoRead]").evaluate((el) => getComputedStyle(el).boxShadow + getComputedStyle(el).outlineStyle);
    expect(outline).not.toBe("nonenone"); // 青い輪が出ている
    await page.keyboard.press("Tab");
    await expect(panel(page).locator("[class*=memoText] a").first()).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(panel(page).locator("[class*=memoText] a").nth(1)).toBeFocused();
    await edit.focus();
    await page.keyboard.press("Enter");
    await expect(page.locator("#detail-memo")).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(page.locator("#detail-memo")).toHaveCount(0);
    await expect(edit).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(panel(page)).toHaveCount(0);
  });

  test("TC-UI-08 リストの「…」メニューのキーボード", async ({ page, api }) => {
    await api.list("仕事");
    await gotoTasks(page);
    const more = sidebar(page).getByRole("button", { name: "「仕事」のメニュー" });
    await more.focus();
    await page.keyboard.press("Enter");
    const menu = page.getByRole("menu", { name: "「仕事」のメニュー" });
    await expect(menu).toBeVisible();
    const before = await focusedText(page);
    await page.keyboard.press("ArrowDown");
    const after = await page.evaluate(() => document.activeElement?.getAttribute("aria-label") ?? (document.activeElement as HTMLElement).innerText);
    expect(after).not.toBe(before);
    await page.keyboard.press("Escape");
    await expect(menu).toHaveCount(0);
    await expect(more).toBeFocused();
  });

  test("TC-UI-09 確認ダイアログのフォーカス", async ({ page, api }) => {
    await api.list("仕事");
    await api.task_("消す");
    await gotoTasks(page, "/tasks?view=other");
    await openTask(page, "消す");
    await panel(page).getByRole("button", { name: "削除", exact: true }).click();
    await expect(dialog(page).getByRole("button", { name: "キャンセル" })).toBeFocused();
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    await sidebar(page).getByRole("button", { name: "「仕事」のメニュー" }).click();
    await page.getByRole("menuitem", { name: "削除" }).click();
    await expect(dialog(page).getByRole("button", { name: "キャンセル" })).toBeFocused();
    await page.keyboard.press("Escape");
    await selectButton(page).click();
    await row(page, "消す").click();
    await page.getByRole("group", { name: "選択したタスクの操作" }).getByRole("button", { name: "削除" }).click();
    await expect(dialog(page).getByRole("button", { name: "キャンセル" })).toBeFocused();
  });

  test("TC-UI-10 設定の開き方・閉じ方 @both", async ({ page }, info) => {
    await gotoTasks(page);
    const settings = page.locator("dialog[open]").filter({ has: page.locator("#settings-lang") });
    if (info.project.name === "sp") {
      await page.getByRole("button", { name: "メニューを開く" }).click();
      await page.locator("dialog[open] nav").getByRole("button", { name: "設定" }).click();
      await expect(settings).toBeVisible();
      await settings.getByRole("button", { name: "メニュー" }).click();
      await expect(settings).toHaveCount(0);
      await expect(page.locator("dialog[open] nav")).toBeVisible();
      return;
    }
    const open = async () => {
      await sidebar(page).getByRole("button", { name: "設定" }).click();
      await expect(settings).toBeVisible();
    };
    await open();
    await settings.locator("header").getByRole("button", { name: "閉じる" }).click();
    await expect(settings).toHaveCount(0);
    await open();
    await settings.getByRole("button", { name: "閉じる" }).last().click();
    await expect(settings).toHaveCount(0);
    await open();
    await page.keyboard.press("Escape");
    await expect(settings).toHaveCount(0);
    await open();
    await page.mouse.click(5, 5);
    await expect(settings).toHaveCount(0);
    await open();
    await page.goBack();
    await expect(settings).toHaveCount(0);
  });

  test("TC-UI-11 存在しない URL", async ({ page }) => {
    await page.goto("/tasks/abc/def");
    await expect(page.getByText("ページが見つかりません").first()).toBeVisible();
    await expect(page.getByRole("link", { name: "タスク一覧へ" })).toBeVisible();
  });

  test("TC-UI-12 読み上げで伝えるもの", async ({ page, api }) => {
    await api.list("仕事");
    await api.task_("資料");
    await gotoTasks(page, "/tasks?view=other");
    await page.locator("[role=search] input").fill("資料");
    await expect(main(page).locator("[role=status]").filter({ hasText: "1件見つかりました" })).toHaveCount(1);
    await page.locator("[role=search] input").press("Escape");
    await selectButton(page).click();
    await row(page, "資料").click();
    await page.getByRole("group", { name: "選択したタスクの操作" }).getByRole("button", { name: "リストに移動" }).click();
    await page.getByRole("menuitem", { name: "仕事" }).click();
    await expect(page.locator("[role=status]").filter({ hasText: "1件を「仕事」に移動しました" })).toHaveCount(1);
    void ready;
  });

  test("TC-UI-13 読み上げでの「新しいタブ」", async ({ page, api }) => {
    await api.task_("リンク", { description: "https://example.com" });
    await gotoTasks(page, "/tasks?view=other");
    await openTask(page, "リンク");
    await expect(panel(page).getByRole("link")).toHaveAccessibleName(/(新しいタブで開きます)/);
  });
});
