"use client";
// 存在しない URL を開いたときのページ(Next.js の英語の 404 ページの代わり)。
// 404 のページは URL の言語([lang])を受け取れないので、画面側で辞書から文言を引く
import { useEffect } from "react";
import Link from "next/link";
import { useI18n } from "@/i18n/client";
import { pageTitle } from "@/i18n/messages";
import { AuthShell } from "./(auth)/parts";
import styles from "./(auth)/auth.module.css";

export default function NotFound() {
  const { t } = useI18n();

  // タブの題名(「ページが見つかりません | シンプルTodo」)
  useEffect(() => {
    document.title = pageTitle(t, "notFound");
  }, [t]);

  return (
    <AuthShell title={t.pages.notFoundTitle} lead={t.pages.notFoundLead}>
      {/* ログインしていなければ、/tasks を開くとログイン画面に移る */}
      <Link className={`${styles.primary} ${styles.linkButton}`} href="/tasks">
        {t.pages.toTasks}
      </Link>
    </AuthShell>
  );
}
