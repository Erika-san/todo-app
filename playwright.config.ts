// 自動テスト(E2E)の設定。テストケースの一覧は docs/test/test-cases.md
// - 手元でアプリを作り直して(next build)ポート 3100 で動かし、開発用の DB(.env.local)に対して流す。本番では流さない
// - テスト用のパスワードは .env.local の E2E_PASSWORD から読む(コードには書かない)
import { defineConfig, devices } from "@playwright/test";
import { existsSync } from "node:fs";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

export const BASE_URL = "http://localhost:3100";
// 本番に向けて流さないための止め(開く先は手元だけ)
if (!/^http:\/\/localhost:\d+$/.test(BASE_URL)) throw new Error("E2E は手元(localhost)でだけ流せます");
if (!process.env.E2E_PASSWORD) throw new Error(".env.local に E2E_PASSWORD を書いてください");

// 同時に動かす数。番号ごとにテスト用アカウントを分ける(e2e-w0-a / e2e-w1-a …)
export const WORKERS = 2;

export default defineConfig({
  testDir: "./tests/e2e",
  outputDir: "./test-results",
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: WORKERS,
  retries: 0,
  reporter: [["list"], ["html", { open: "never" }], ["json", { outputFile: "test-results/results.json" }]],
  use: {
    baseURL: BASE_URL,
    channel: "chrome", // パソコンに入っている Chrome を使う(ブラウザをダウンロードしない)
    locale: "ja-JP",
    timezoneId: "Asia/Tokyo",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    // 最初に1回だけ、テスト用アカウントでログインして、そのログイン状態を保存する
    { name: "setup", testMatch: /auth\.setup\.ts/ },
    {
      name: "pc",
      dependencies: ["setup"],
      use: { ...devices["Desktop Chrome"], channel: "chrome", viewport: { width: 1280, height: 800 } },
      grepInvert: /@sp-only/,
    },
    {
      name: "sp",
      dependencies: ["setup"],
      use: {
        viewport: { width: 390, height: 844 },
        deviceScaleFactor: 3,
        isMobile: true,
        hasTouch: true,
        userAgent: devices["iPhone 13"].userAgent,
      },
      grep: /@both|@sp-only/,
    },
  ],
  webServer: {
    command: "npm run build && npx next start -p 3100",
    url: `${BASE_URL}/login`,
    // E2E_REUSE=1 のときは、もう動いているサーバーを使う(テストを作っている途中で、作り直しを省くため)
    reuseExistingServer: process.env.E2E_REUSE === "1",
    timeout: 300_000,
    stdout: "ignore",
  },
});
