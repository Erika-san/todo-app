// F-19 表示言語の切り替え(ログイン後)
import type { Page } from "@playwright/test";
import { test, expect, gotoTasks, sidebar, ready } from "./fixtures";
import { BASE_URL } from "../../playwright.config";

async function openSettings(page: Page) {
  await sidebar(page).getByRole("button", { name: /^(設定|Settings)$/ }).click();
  await expect(page.locator("#settings-lang")).toBeVisible();
}

test.describe("F-19 表示言語の切り替え", () => {
  test("TC-F19-03 設定で切り替えてアカウントに覚える @high", async ({ page, api, browser }) => {
    await gotoTasks(page);
    await openSettings(page);
    let loads = 0;
    page.on("load", () => loads++);
    // アカウントへの保存(PATCH /api/me)が終わるのを待つ(終わる前に読み直すと、アカウントの言語に戻るため。報告に書く)
    const saved = page.waitForResponse((r) => r.url().endsWith("/api/me") && r.request().method() === "PATCH");
    await page.locator("#settings-lang").selectOption("en");
    expect((await saved).status()).toBe(200);
    await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    expect(loads).toBe(0);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Today");
    await page.reload();
    await ready(page);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Today");
    // cookie の言語(ja)が残っている別のブラウザでも、アカウントの言語(en)になる
    const state = await page.context().storageState();
    const other = await browser.newContext({
      baseURL: BASE_URL,
      storageState: { ...state, cookies: [...state.cookies.filter((c) => c.name !== "lang"), { name: "lang", value: "ja", domain: "localhost", path: "/", expires: -1, httpOnly: false, secure: false, sameSite: "Lax" }] },
    });
    const p2 = await other.newPage();
    await p2.goto("/tasks");
    await expect(p2.getByRole("heading", { level: 1 })).toHaveText("Today");
    await other.close();
    await api.setLanguage("ja"); // 戻す
  });

  test("TC-F19-04 ドロップダウンの選び肢の名前", async ({ page }) => {
    await gotoTasks(page);
    await openSettings(page);
    expect(await page.locator("#settings-lang option").allInnerTexts()).toEqual(["English", "日本語"]);
    await page.locator("#settings-lang").selectOption("en");
    await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();
    expect(await page.locator("#settings-lang option").allInnerTexts()).toEqual(["English", "日本語"]);
  });

  test("TC-F19-05 言語を保存できなかった", async ({ page, api }) => {
    await gotoTasks(page);
    await openSettings(page);
    await page.route("**/api/me", (r) => r.fulfill({ status: 500, contentType: "application/json", body: "{}" }));
    await page.locator("#settings-lang").selectOption("en");
    await expect(page.locator("#settings-lang-err")).toContainText("保存できませんでした");
    await expect(page.locator("#settings-lang")).toHaveValue("ja");
    await expect(page.locator("html")).toHaveAttribute("lang", "ja");
    void api;
  });

  test("TC-F19-07 表示中のエラーもその場で訳す", async ({ page }) => {
    await gotoTasks(page);
    await page.locator("#quick-add").press("Enter");
    await expect(page.locator("#quick-add-err")).toHaveText("タイトルを入力してください");
    await openSettings(page);
    await page.locator("#settings-lang").selectOption("en");
    await page.keyboard.press("Escape");
    await expect(page.locator("#quick-add-err")).toHaveText("Enter a title");
  });

  test("TC-F19-08 /api/me の入力チェック", async ({ api }) => {
    expect((await api.req.patch("/api/me", { data: { language: "fr" } })).status()).toBe(400);
    expect((await api.req.patch("/api/me", { data: { language: "ja", name: "x" } })).status()).toBe(400);
  });
});
