// F-01 新規登録 / F-02 ログイン・ログアウト / F-19 のログイン前の部分 / TC-ERR-10・11
import { test, expect } from "./fixtures";
import { AUTH_EMAIL, checkEmail, loginViaForm, password } from "./helpers/accounts";

// ログインしていないブラウザ。表示言語の cookie だけ日本語にする
const JA_ANON = {
  cookies: [{ name: "lang", value: "ja", domain: "localhost", path: "/", expires: -1, httpOnly: false, secure: false, sameSite: "Lax" as const }],
  origins: [],
};
const stamp = () => new Date().toISOString().replace(/\D/g, "").slice(0, 14);

test.describe("F-01 新規登録", () => {
  test.use({ storageState: JA_ANON });

  async function fill(page: import("@playwright/test").Page, v: { name?: string; email?: string; pw?: string }) {
    await page.goto("/signup");
    await page.locator("#su-name").fill(v.name ?? "E2E");
    await page.locator("#su-email").fill(v.email ?? "e2e-x-nobody@example.com");
    await page.locator("#su-pw").fill(v.pw ?? "abcdefgh");
    await page.locator("form button[type=submit]").click();
  }

  test("TC-F01-01 登録できる(名前50文字・パスワード8文字の境目) @both @high", async ({ page }, info) => {
    const email = checkEmail(`e2e-signup-${stamp()}${info.project.name}@example.com`);
    const name = "あ".repeat(50);
    await page.goto("/signup");
    await page.locator("#su-name").fill(name);
    await page.locator("#su-email").fill(email);
    await page.locator("#su-pw").fill(password().slice(0, 8).padEnd(8, "x"));
    await page.locator("form button[type=submit]").click();
    await expect(page).toHaveURL(/\/tasks$/, { timeout: 30_000 });
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("今日");
    const nav = info.project.name === "sp" ? null : page.locator("aside nav").first();
    if (nav) {
      await expect(nav).toContainText(name);
      await expect(nav).toContainText(email);
    } else {
      await page.getByRole("button", { name: "メニューを開く" }).click();
      await expect(page.locator("dialog[open] nav")).toContainText(name);
      await expect(page.locator("dialog[open] nav")).toContainText(email);
    }
  });

  test("TC-F01-02 名前が空", async ({ page }) => {
    await fill(page, { name: "" });
    await expect(page.locator("#su-name-err")).toHaveText("名前を入力してください");
    await expect(page).toHaveURL(/\/signup/);
  });

  test("TC-F01-03 名前が空白だけ", async ({ page }) => {
    await fill(page, { name: "   " });
    await expect(page.locator("#su-name-err")).toHaveText("名前を入力してください");
  });

  test("TC-F01-04 名前が51文字", async ({ page }) => {
    await fill(page, { name: "あ".repeat(51) });
    await expect(page.locator("#su-name-err")).toHaveText("50文字以内で入力してください");
  });

  test("TC-F01-05 メールが空", async ({ page }) => {
    await fill(page, { email: "" });
    await expect(page.locator("#su-email-err")).toHaveText("メールアドレスを入力してください");
  });

  test("TC-F01-06 メールの形が違う", async ({ page }) => {
    await fill(page, { email: "abc@" });
    await expect(page.locator("#su-email-err")).toHaveText("メールアドレスの形式が正しくありません");
  });

  test("TC-F01-07 パスワードが7文字", async ({ page }) => {
    await fill(page, { pw: "abcdefg" });
    await expect(page.locator("#su-pw-hint")).toHaveText("8文字以上で入力してください");
    await expect(page).toHaveURL(/\/signup/);
  });

  test("TC-F01-08 パスワードの残り文字数", async ({ page }) => {
    await page.goto("/signup");
    await page.locator("#su-pw").fill("abcde");
    await expect(page.locator("#su-pw-hint")).toHaveText("あと3文字(8文字以上)");
    await page.locator("#su-pw").fill("abcdefgh");
    await expect(page.locator("#su-pw-hint")).toHaveText("8文字以上");
  });

  test("TC-F01-09 登録済みのメール @high", async ({ page, api }) => {
    await fill(page, { email: api.email, pw: password() });
    await expect(page.locator("form [role=alert]").first()).toHaveText("このメールアドレスはすでに登録されています");
    await expect(page).toHaveURL(/\/signup/);
  });

  test("TC-F01-10 送信中の表示", async ({ page, api }) => {
    await page.route("**/signup", async (route) => {
      if (route.request().method() === "POST") await new Promise((r) => setTimeout(r, 2000));
      await route.continue();
    });
    await fill(page, { email: api.email, pw: password() });
    const button = page.locator("form button[type=submit]");
    await expect(button).toHaveText("登録中…");
    await expect(button).toBeDisabled();
    await expect(page.locator("form [role=alert]").first()).toBeVisible({ timeout: 15_000 });
  });

  test("TC-F01-11 ログイン画面へのリンク", async ({ page }) => {
    await page.goto("/signup");
    await page.getByRole("link", { name: "ログイン" }).click();
    await expect(page).toHaveURL(/\/login$/);
  });
});

test.describe("F-02 ログイン / ログアウト", () => {
  test.use({ storageState: JA_ANON });

  test("TC-F02-01 ログインできる @both @high", async ({ page }) => {
    expect(await loginViaForm(page, AUTH_EMAIL)).toBe(true);
    await expect(page).toHaveURL(/\/tasks$/);
    // 認証用のアカウントの言語は英語(TC-F19-06 のため)。「今日」ビューで、絞り込みは「すべて」
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(/^(Today|今日)$/);
    await expect(page.getByRole("main").getByRole("group", { name: /Filter|絞り込み/ }).locator("button").first()).toHaveAttribute("aria-pressed", "true");
  });

  test("TC-F02-02 パスワードが違う @high", async ({ page }) => {
    expect(await loginViaForm(page, AUTH_EMAIL, "wrong-password-1")).toBe(false);
    await expect(page.locator("form [role=alert]").first()).toHaveText("メールアドレスまたはパスワードが違います");
    await expect(page).toHaveURL(/\/login/);
  });

  test("TC-F02-03 登録されていないメール", async ({ page }) => {
    expect(await loginViaForm(page, "e2e-nouser-x@example.com", "abcdefgh")).toBe(false);
    await expect(page.locator("form [role=alert]").first()).toHaveText("メールアドレスまたはパスワードが違います");
  });

  test("TC-F02-04 入力チェック(送る前に止める)", async ({ page }) => {
    const posts: string[] = [];
    page.on("request", (r) => r.method() === "POST" && posts.push(r.url()));
    await page.goto("/login");
    await page.locator("#login-pw").fill("abcdefgh");
    await page.locator("form button[type=submit]").click();
    await expect(page.locator("#login-email-err")).toHaveText("メールアドレスを入力してください");
    await page.locator("#login-email").fill("e2e-x@example.com");
    await page.locator("#login-pw").fill("abcdefg");
    await page.locator("form button[type=submit]").click();
    await expect(page.locator("#login-pw-err")).toHaveText("8文字以上で入力してください");
    expect(posts).toEqual([]);
  });

  test("TC-F02-05 / TC-F02-06 ログアウトと、そのあとの「戻る」 @high", async ({ page }) => {
    expect(await loginViaForm(page, AUTH_EMAIL)).toBe(true);
    await page.locator("aside nav").first().getByRole("button", { name: /Settings|設定/ }).click();
    await page.getByRole("button", { name: /Log out|ログアウト/ }).click();
    await expect(page).toHaveURL(/\/login$/, { timeout: 30_000 });
    await page.goto("/tasks");
    await expect(page).toHaveURL(/\/login$/);
    // TC-F02-06: 「戻る」でもタスクの一覧は見えない
    await page.goBack();
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole("main").getByRole("group", { name: /Filter|絞り込み/ })).toHaveCount(0);
  });

  test("TC-F02-07 / TC-SEC-16 ログインしていないときの振り分け @high", async ({ page, api }) => {
    const t = await api.task_("F02-07 ひみつのタスク");
    for (const path of ["/", "/tasks", "/tasks?view=all", `/tasks/${t.id}`, "/tasks/settings"]) {
      await page.goto(path);
      await expect(page, path).toHaveURL(/\/login$/);
      expect(await page.content(), path).not.toContain("F02-07 ひみつのタスク");
    }
  });

  test("TC-F02-09 送信中の表示", async ({ page, api }) => {
    await page.route("**/login", async (route) => {
      if (route.request().method() === "POST") await new Promise((r) => setTimeout(r, 2000));
      await route.continue();
    });
    await page.goto("/login");
    await page.locator("#login-email").fill(api.email);
    await page.locator("#login-pw").fill("wrong-password-1");
    await page.locator("form button[type=submit]").click();
    await expect(page.locator("form button[type=submit]")).toHaveText("ログイン中…");
    await expect(page.locator("form [role=alert]").first()).toBeVisible({ timeout: 15_000 });
  });

  test("TC-F02-10 新規登録へのリンク、パスワードを忘れた方のリンクが無い", async ({ page }) => {
    // メモ: パスワード再設定(次のステップの予定)を作るときに、この前半を書き換える
    await page.goto("/login");
    await expect(page.getByRole("link", { name: /パスワード.*忘れ/ })).toHaveCount(0);
    await page.getByRole("link", { name: "新規登録" }).click();
    await expect(page).toHaveURL(/\/signup$/);
  });
});

test("TC-F02-08 ログイン中のトップ", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/tasks$/);
});

test.describe("F-19 ログイン前の表示言語", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("TC-F19-01 はじめは英語", async ({ page }) => {
    await page.goto("/login");
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await expect(page.locator("form button[type=submit]")).toHaveText("Log in");
  });

  test("TC-F19-02 ログイン前に切り替える", async ({ page }) => {
    await page.goto("/login");
    let reloaded = false;
    page.on("load", () => (reloaded = true));
    await page.locator("select").first().selectOption("ja");
    await expect(page.locator("form button[type=submit]")).toHaveText("ログイン");
    expect(reloaded, "読み直さずに切り替わる").toBe(false);
    await page.reload();
    await expect(page.locator("form button[type=submit]")).toHaveText("ログイン");
    await expect(page.locator("html")).toHaveAttribute("lang", "ja");
    await page.goto("/signup");
    await expect(page.locator("form button[type=submit]")).toHaveText("登録してはじめる");
  });

  test("TC-F19-06 ログインしたとき、アカウントの言語が勝つ", async ({ page, context }) => {
    await context.addCookies([{ name: "lang", value: "ja", url: "http://localhost:3100" }]);
    expect(await loginViaForm(page, AUTH_EMAIL)).toBe(true);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Today");
    const lang = (await context.cookies()).find((c) => c.name === "lang");
    expect(lang?.value).toBe("en");
  });
});

test.describe("エラーのとき(ログイン)", () => {
  // ログインは画面の中のサーバーの処理(Server Action)から Supabase に送っているため、
  // ブラウザの通信の差し替え(route)では「Supabase につながらない」「回数制限」を作れない。手動に変えるか相談する
  test("TC-ERR-10 ログインで Supabase につながらない", async () => {
    test.skip(true, "ブラウザの通信の差し替えでは作れない(サーバーから Supabase に送っているため)");
  });
  test("TC-ERR-11 ログインの回数制限", async () => {
    test.skip(true, "ブラウザの通信の差し替えでは作れない(サーバーから Supabase に送っているため)");
  });
});

