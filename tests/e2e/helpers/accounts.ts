// テスト用アカウント。形は CLAUDE.md の決まり(<内容>-<記号>@example.com)。パスワードは .env.local の E2E_PASSWORD
import type { Page } from "@playwright/test";

const EMAIL_RULE = /^e2e-[a-z0-9-]+@example\.com$/;

export function password(): string {
  const pw = process.env.E2E_PASSWORD;
  if (!pw) throw new Error(".env.local に E2E_PASSWORD を書いてください");
  return pw;
}

// 本物のアカウントに触らないための止め: e2e-…@example.com の形でなければ止める
export function checkEmail(email: string): string {
  if (!EMAIL_RULE.test(email)) throw new Error(`テスト用ではないメールアドレスです: ${email}`);
  return email;
}

// 同時に動かす番号(parallelIndex)ごとに、自分(a)と他人(b)のアカウントを分ける
export const workerEmail = (index: number, role: "a" | "b") => checkEmail(`e2e-w${index}-${role}@example.com`);
// ログイン・ログアウトの試験だけに使う(ログアウトするとログイン状態が全部切れるため、a・b とは分ける)
export const AUTH_EMAIL = checkEmail("e2e-auth-a@example.com");

export const statePath = (index: number, role: "a" | "b") => `test-results/.auth/w${index}-${role}.json`;

// 画面からログインする。成功したら true、メールアドレスかパスワードが違えば false
export async function loginViaForm(page: Page, email: string, pw = password()): Promise<boolean> {
  checkEmail(email);
  await page.goto("/login");
  await page.locator("#login-email").fill(email);
  await page.locator("#login-pw").fill(pw);
  await page.locator("form button[type=submit]").click();
  const result = await Promise.race([
    page.waitForURL(/\/tasks/, { timeout: 30_000 }).then(() => true),
    page.locator("form [role=alert]").first().waitFor({ timeout: 30_000 }).then(() => false),
  ]);
  return result;
}

// 画面から新規登録する(アカウントがまだ無いときだけ使う)
export async function signupViaForm(page: Page, name: string, email: string, pw = password()) {
  checkEmail(email);
  await page.goto("/signup");
  await page.locator("#su-name").fill(name);
  await page.locator("#su-email").fill(email);
  await page.locator("#su-pw").fill(pw);
  await page.locator("form button[type=submit]").click();
  await page.waitForURL(/\/tasks/, { timeout: 30_000 });
}
