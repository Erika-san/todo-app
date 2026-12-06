"use client";
// 一番外側のレイアウト([lang]/layout.tsx)でエラーが起きたときのページ。
// レイアウトの代わりに表示されるので、<html> と <body> から自分で書き、CSS も読み込む。
// 言語を決めるしくみ(レイアウト)ごと動いていないので、英語と日本語を並べて出す
import "./[lang]/globals.css";
import { getMessages } from "@/i18n/messages";
import { AuthShell } from "./[lang]/(auth)/parts";
import styles from "./[lang]/(auth)/auth.module.css";

const en = getMessages("en").pages;
const ja = getMessages("ja").pages;

export default function GlobalError() {
  return (
    <html lang="en" data-theme="blue">
      <body>
        <AuthShell title={en.errorTitle} lead={en.errorLead}>
          <button className={styles.primary} type="button" onClick={() => window.location.reload()}>
            {en.reload} / <span lang="ja">{ja.reload}</span>
          </button>
          <p className={styles.switch} lang="ja">
            {ja.errorTitle}。{ja.errorLead}
          </p>
        </AuthShell>
      </body>
    </html>
  );
}
