"use client";
// タスクを読み込んでいるあいだに出す「読み込み中…」(言語に合わせるため画面側で辞書を引く)
import { useI18n } from "@/i18n/client";
import styles from "./tasks.module.css";

export function LoadingText() {
  const { t } = useI18n();
  return <p className={styles.loading}>{t.common.loading}</p>;
}
