"use client";
// 設定(S-05)。PC(768px 以上)は画面の中央に出るモーダル、スマホは全画面の「設定画面」(デザイン v2 の Settings.html / MobileSettings.html)。
// 開いているあいだは URL が /tasks/settings になる(再読み込みしても開いたまま)。
// 中身: 表示 … 表示言語(選んだ瞬間に保存。保存ボタンなし)、アカウント … 名前・メール・ログアウト
import { useEffect, useId, useRef, useState } from "react";
import { useFormStatus } from "react-dom";
import { LANGS, LANG_NAMES, isLang, type Lang } from "@/i18n/config";
import { useI18n } from "@/i18n/client";
import { errorText, type ErrorKey } from "@/i18n/messages";
import { logout } from "../(auth)/actions";
import { AlertIcon, BackIcon, CheckIcon, ChevronDownIcon, CloseIcon } from "./icons";
import styles from "./settings.module.css";

type Props = {
  user: { name: string; email: string };
  onClose: () => void;
  onBackToMenu: () => void; // スマホの「‹ メニュー」: 設定を閉じて、メニューを開き直す
};

// 選んだ言語をアカウントに保存する(cookie は切り替えたときに画面側で書いている)
async function saveLanguage(language: Lang) {
  const res = await fetch("/api/me", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ language }),
  });
  if (!res.ok) throw new Error(`PATCH /api/me ${res.status}`);
}

export function Settings({ user, onClose, onBackToMenu }: Props) {
  const { lang, t, setLang } = useI18n();
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const hintId = useId();
  const [error, setError] = useState<ErrorKey | null>(null);
  const displayName = user.name || user.email;

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  // 先に画面の言語を変え、裏でアカウントに保存する。保存できなかったら元の言語に戻してエラーを出す
  async function changeLanguage(next: Lang) {
    if (next === lang) return;
    const prev = lang;
    setError(null);
    setLang(next);
    try {
      await saveLanguage(next);
    } catch {
      setLang(prev);
      setError("saveFailed");
    }
  }

  return (
    <dialog
      ref={ref}
      className={styles.dialog}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault(); // Esc で閉じるときも、URL をそろえるため onClose を通す
        onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose(); // PC: モーダルの外(暗い所)を押したら閉じる
      }}
    >
      <div className={styles.box}>
        {/* スマホ: 上部の「‹ メニュー」 */}
        <div className={styles.mobileTop}>
          <button type="button" className={styles.back} onClick={onBackToMenu}>
            <BackIcon />
            {t.settings.back}
          </button>
        </div>

        <header className={styles.head}>
          <h2 id={titleId} className={styles.title}>
            {t.settings.title}
          </h2>
          <button type="button" className={styles.close} aria-label={t.common.close} onClick={onClose}>
            <CloseIcon />
          </button>
        </header>

        <div className={styles.body}>
          <section>
            <h3 className={styles.groupLabel}>{t.settings.display}</h3>
            <div className={`${styles.card} ${styles.langCard}`}>
              <div className={styles.langText}>
                <label htmlFor="settings-lang" className={styles.langLabel}>
                  {t.language.label}
                </label>
                <p id={hintId} className={styles.hint}>
                  {t.language.hint}
                </p>
              </div>
              <div className={styles.selectWrap}>
                <select
                  id="settings-lang"
                  className={styles.select}
                  value={lang}
                  aria-describedby={error ? `${hintId} settings-lang-err` : hintId}
                  aria-invalid={error ? true : undefined}
                  onChange={(e) => {
                    if (isLang(e.target.value)) void changeLanguage(e.target.value);
                  }}
                >
                  {LANGS.map((l) => (
                    <option key={l} value={l} lang={l}>
                      {LANG_NAMES[l]}
                    </option>
                  ))}
                </select>
                <ChevronDownIcon size={16} className={styles.chevron} />
              </div>
            </div>
            {error && (
              <p className={styles.error} id="settings-lang-err" role="alert">
                <AlertIcon />
                {errorText(t, error)}
              </p>
            )}
          </section>

          <section>
            <h3 className={styles.groupLabel}>{t.settings.account}</h3>
            <div className={`${styles.card} ${styles.accountCard}`}>
              <div className={styles.avatar} aria-hidden="true">
                {displayName.slice(0, 1).toUpperCase()}
              </div>
              <div className={styles.who}>
                <div className={styles.name}>{displayName}</div>
                {user.name && <div className={styles.mail}>{user.email}</div>}
              </div>
              <form action={logout}>
                <LogoutButton />
              </form>
            </div>
          </section>
        </div>

        <footer className={styles.foot}>
          <span className={styles.savedNote}>
            <CheckIcon size={14} strokeWidth={2.5} className={styles.savedIcon} />
            {t.settings.savedNote}
          </span>
          <button type="button" className={styles.done} onClick={onClose}>
            {t.common.close}
          </button>
        </footer>
      </div>
    </dialog>
  );
}

// 送信中は「ログアウト中…」にして、押したことがわかるようにする
function LogoutButton() {
  const { t } = useI18n();
  const { pending } = useFormStatus();
  return (
    <button className={styles.logout} type="submit" disabled={pending} aria-busy={pending || undefined}>
      {pending ? t.settings.loggingOut : t.settings.logout}
    </button>
  );
}
