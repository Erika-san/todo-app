"use client";
// 画面の表示中に思わぬエラーが起きたときのページ(Next.js の英語のエラー画面の代わり)。
// 通信が切れた状態でログアウトなどを押したときもここに来る
import { useI18n } from "@/i18n/client";
import { AuthShell } from "./(auth)/parts";
import styles from "./(auth)/auth.module.css";

export default function ErrorPage() {
  const { t } = useI18n();
  return (
    <AuthShell title={t.pages.errorTitle} lead={t.pages.errorLead}>
      <button className={styles.primary} type="button" onClick={() => window.location.reload()}>
        {t.pages.reload}
      </button>
    </AuthShell>
  );
}
