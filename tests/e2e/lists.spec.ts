// F-10 リストの作成・名前変更・削除
import type { Page } from "@playwright/test";
import { test, expect, gotoTasks, sidebar, dialog, rowTitles, ready } from "./fixtures";

const isSp = (info: { project: { name: string } }) => info.project.name === "sp";
// PC はサイドバー、SP はメニュー(☰)の中
async function nav(page: Page, sp: boolean) {
  if (!sp) return sidebar(page);
  await page.getByRole("button", { name: "メニューを開く" }).click();
  return page.locator("dialog[open] nav");
}
async function createList(page: Page, name: string, sp = false) {
  const n = await nav(page, sp);
  await n.getByRole("button", { name: "リストを追加" }).click();
  await n.getByLabel("新しいリストの名前").fill(name);
  await n.getByLabel("新しいリストの名前").press("Enter");
  return n;
}
async function openListMenu(page: Page, name: string) {
  await sidebar(page).getByRole("button", { name: `「${name}」のメニュー` }).click();
  return page.getByRole("menu", { name: `「${name}」のメニュー` });
}

test.describe("F-10 リスト", () => {
  test("TC-F10-01 リストを作る @both @high", async ({ page, api }, info) => {
    await gotoTasks(page);
    let saw = false;
    const n = await createList(page, "仕事", isSp(info));
    // 「作成中…」は短いので、出ていれば記録する(出なくても失敗にはしない)
    saw = await n.getByText("作成中…").isVisible().catch(() => false);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("仕事");
    await expect.poll(async () => (await api.lists()).map((l) => l.name)).toEqual(["仕事"]);
    const [list] = await api.lists();
    expect(list.color).toMatch(/^#[0-9A-Fa-f]{6}$/);
    await expect(page).toHaveURL(new RegExp(`list=${list.id}`));
    test.info().annotations.push({ type: "note", description: `「作成中…」が見えた: ${saw}` });
  });

  test("TC-F10-02 作るのを Esc でやめる", async ({ page, api }) => {
    await gotoTasks(page);
    await sidebar(page).getByRole("button", { name: "リストを追加" }).click();
    await sidebar(page).getByLabel("新しいリストの名前").fill("やめる");
    await sidebar(page).getByLabel("新しいリストの名前").press("Escape");
    await expect(sidebar(page).getByLabel("新しいリストの名前")).toHaveCount(0);
    expect(await api.lists()).toHaveLength(0);
  });

  test("TC-F10-03 名前が空・空白だけ", async ({ page, api }) => {
    await gotoTasks(page);
    for (const name of ["", "   "]) {
      const n = await createList(page, name);
      await expect(n.getByRole("alert")).toHaveText("リスト名を入力してください");
      await n.getByLabel("新しいリストの名前").press("Escape");
    }
    expect(await api.lists()).toHaveLength(0);
  });

  test("TC-F10-04 30文字ちょうど / 31文字", async ({ page, api }) => {
    await gotoTasks(page);
    const n = await createList(page, "a".repeat(31));
    await expect(n.getByRole("alert")).toHaveText("30文字以内で入力してください");
    await n.getByLabel("新しいリストの名前").press("Escape");
    await createList(page, "b".repeat(30));
    await expect.poll(async () => (await api.lists()).map((l) => l.name)).toEqual(["b".repeat(30)]);
  });

  test("TC-F10-05 同じ名前・前後の空白・大文字小文字", async ({ page, api }) => {
    await api.list("Work");
    await gotoTasks(page);
    for (const name of ["Work", " Work "]) {
      const n = await createList(page, name);
      await expect(n.getByRole("alert")).toHaveText("同じ名前のリストがあります");
      await n.getByLabel("新しいリストの名前").press("Escape");
    }
    await createList(page, "work");
    await expect.poll(async () => (await api.lists()).map((l) => l.name).sort()).toEqual(["Work", "work"]);
  });

  test("TC-F10-06 名前を変える @high", async ({ page, api }) => {
    await api.list("仕事");
    await gotoTasks(page);
    const menu = await openListMenu(page, "仕事");
    await menu.getByRole("menuitem", { name: "名前を変更" }).click();
    const input = sidebar(page).getByLabel("「仕事」の新しい名前");
    await input.fill("仕事2");
    await input.press("Enter");
    await expect(sidebar(page).getByRole("link", { name: /^仕事2/ })).toBeVisible();
    await expect.poll(async () => (await api.lists())[0].name).toBe("仕事2");
    await page.reload();
    await ready(page);
    await expect(sidebar(page).getByRole("link", { name: /^仕事2/ })).toBeVisible();
  });

  test("TC-F10-07 名前の変更を Esc でやめる", async ({ page, api }) => {
    await api.list("仕事");
    await gotoTasks(page);
    const menu = await openListMenu(page, "仕事");
    await menu.getByRole("menuitem", { name: "名前を変更" }).click();
    await sidebar(page).getByLabel("「仕事」の新しい名前").fill("変えない");
    await sidebar(page).getByLabel("「仕事」の新しい名前").press("Escape");
    await expect(sidebar(page).getByRole("link", { name: /^仕事/ })).toBeVisible();
    expect((await api.lists())[0].name).toBe("仕事");
  });

  test("TC-F10-08 名前の変更で重複", async ({ page, api }) => {
    await api.list("仕事");
    await api.list("買い物");
    await gotoTasks(page);
    const menu = await openListMenu(page, "買い物");
    await menu.getByRole("menuitem", { name: "名前を変更" }).click();
    const input = sidebar(page).getByLabel("「買い物」の新しい名前");
    await input.fill("仕事");
    await input.press("Enter");
    await expect(sidebar(page).getByRole("alert")).toHaveText("同じ名前のリストがあります");
    expect((await api.lists()).map((l) => l.name).sort()).toEqual(["仕事", "買い物"].sort());
  });

  test("TC-F10-09 色を変える", async ({ page, api }) => {
    const list = await api.list("仕事");
    await gotoTasks(page);
    const menu = await openListMenu(page, "仕事");
    const other = menu.getByRole("menuitemradio", { checked: false }).first();
    await other.click();
    await expect.poll(async () => (await api.lists())[0].color).not.toBe(list.color);
    const newColor = (await api.lists())[0].color;
    await page.reload();
    await ready(page);
    const dot = sidebar(page).getByRole("link", { name: /^仕事/ }).locator("[class*=listDot]");
    const style = await dot.getAttribute("style");
    expect(style?.toLowerCase()).toContain(newColor.toLowerCase());
  });

  test("TC-F10-10 リストを消すと中のタスクは「その他」へ @high", async ({ page, api }) => {
    const work = await api.list("仕事");
    await api.task_("中身1", { listId: work.id });
    await api.task_("中身2", { listId: work.id });
    await gotoTasks(page, `/tasks?list=${work.id}`);
    const menu = await openListMenu(page, "仕事");
    await menu.getByRole("menuitem", { name: "削除" }).click();
    await expect(dialog(page).locator("p")).toHaveText("『仕事』を削除します。2件のタスクは「その他」へ移ります。");
    await dialog(page).getByRole("button", { name: "削除" }).click();
    await expect(sidebar(page).getByRole("link", { name: /^仕事/ })).toHaveCount(0);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("その他");
    expect((await rowTitles(page)).sort()).toEqual(["中身1", "中身2"]);
    await expect.poll(async () => (await api.tasks()).map((t) => t.listId)).toEqual([null, null]);
  });

  test("TC-F10-11 空のリストを消す", async ({ page, api }) => {
    await api.list("空");
    await gotoTasks(page);
    const menu = await openListMenu(page, "空");
    await menu.getByRole("menuitem", { name: "削除" }).click();
    await expect(dialog(page).locator("p")).toHaveText("『空』を削除します。中にタスクはありません。");
  });

  test("TC-F10-12 開いていないリストを消す", async ({ page, api }) => {
    await api.list("仕事");
    await gotoTasks(page);
    const menu = await openListMenu(page, "仕事");
    await menu.getByRole("menuitem", { name: "削除" }).click();
    await dialog(page).getByRole("button", { name: "削除" }).click();
    await expect.poll(async () => (await api.lists()).length).toBe(0);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("今日");
  });

  test("TC-F10-13 「…」の出し方 @both", async ({ page, api }, info) => {
    await api.list("仕事");
    await gotoTasks(page);
    const opacity = (l: import("@playwright/test").Locator) => l.evaluate((el) => getComputedStyle(el).opacity);
    if (isSp(info)) {
      const n = await nav(page, true);
      const more = n.getByRole("button", { name: "「仕事」のメニュー" });
      expect(await opacity(more)).toBe("1");
      await expect(n.getByRole("button", { name: "「その他」のメニュー" })).toHaveCount(0);
    } else {
      const more = sidebar(page).getByRole("button", { name: "「仕事」のメニュー" });
      expect(await opacity(more)).toBe("0");
      await sidebar(page).getByRole("link", { name: /^仕事/ }).hover();
      await expect.poll(() => opacity(more)).toBe("1");
      await page.mouse.move(900, 600);
      await expect.poll(() => opacity(more)).toBe("0");
      await more.focus();
      await expect.poll(() => opacity(more)).toBe("1");
      await expect(sidebar(page).getByRole("button", { name: "「その他」のメニュー" })).toHaveCount(0);
    }
  });

  test("TC-F10-14 決まった8色以外(API)", async ({ api }) => {
    const list = await api.list("仕事");
    const res = await api.req.patch(`/api/lists/${list.id}`, { data: { color: "#000000" } });
    expect(res.status()).toBe(400);
  });
});

