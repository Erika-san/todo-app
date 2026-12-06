"use client";
// ログイン・新規登録の画面の右上に置く「表示言語」のドロップダウン。
// ログイン前なので、選んだ言語はブラウザ(cookie)にだけ覚える(ログインしたときにアカウントへ移す)
import { LANGS, LANG_NAMES, isLang } from "@/i18n/config";
import { useI18n } from "@/i18n/client";
import { GlobeIcon } from "../tasks/icons";
import styles from "./auth.module.css";

export function LanguageSelect() {
  const { lang, t, setLang } = useI18n();
  return (
    <label className={styles.langSelect}>
      <GlobeIcon className={styles.langIcon} />
      <span className={styles.srOnly}>{t.language.label}</span>
      <select
        value={lang}
        onChange={(e) => {
          if (isLang(e.target.value)) setLang(e.target.value);
        }}
      >
        {LANGS.map((l) => (
          <option key={l} value={l} lang={l}>
            {LANG_NAMES[l]}
          </option>
        ))}
      </select>
    </label>
  );
}
