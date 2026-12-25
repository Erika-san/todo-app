// 最初に1回だけ: テスト用アカウントでログインし、ログイン状態(storageState)を保存する。
// 以後のテストはこの状態を使い回すので、Supabase のログインの回数の制限にかからない。
// アカウントがまだ無ければ、画面から新規登録する(開発用の DB にだけ作る)
import { test as setup, expect } from "@playwright/test";
import { AUTH_EMAIL, loginViaForm, signupViaForm, statePath, workerEmail } from "./helpers/accounts";
import { WORKERS, BASE_URL } from "../../playwright.config";

async function ensure(page: import("@playwright/test").Page, email: string, name: string) {
  if (!(await loginViaForm(page, email))) await signupViaForm(page, name, email);
  await expect(page).toHaveURL(/\/tasks/);
}

for (let i = 0; i < WORKERS; i++) {
  for (const role of ["a", "b"] as const) {
    setup(`ログイン状態を作る w${i}-${role}`, async ({ browser }) => {
      const context = await browser.newContext({ baseURL: BASE_URL });
      const page = await context.newPage();
      await ensure(page, workerEmail(i, role), `E2E ${role.toUpperCase()}`);
      // 表示言語は日本語にそろえる(アカウントと cookie の両方)
      const res = await page.request.patch("/api/me", { data: { language: "ja" } });
      expect(res.status()).toBe(200);
      await context.addCookies([{ name: "lang", value: "ja", url: BASE_URL }]);
      await context.storageState({ path: statePath(i, role) });
      await context.close();
    });
  }
}

// ログイン・ログアウトの試験用。アカウントがあることだけ確かめ、言語は英語にしておく(TC-F19-06 のため)。
// ログイン状態は保存しない(試験の中でその場でログインする)
setup("ログイン・ログアウトの試験用アカウントを用意する", async ({ browser }) => {
  const context = await browser.newContext({ baseURL: BASE_URL });
  const page = await context.newPage();
  await ensure(page, AUTH_EMAIL, "E2E Auth");
  await page.request.patch("/api/me", { data: { language: "en" } });
  await context.close(); // ログアウトはしない(ログアウトするとほかの端末のログイン状態まで切れるため)
});
