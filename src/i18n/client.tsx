"use client";
// 画面側で文言を引くしくみ。一番外側のレイアウトで <I18nProvider> を置き、各部品は useI18n() で今の言語の辞書を使う。
// 言語を切り替えたときは、ページを読み直さずにその場で文言を差し替える(設定モーダルなども開いたまま)
import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from "react";
import { LANG_COOKIE, LANG_COOKIE_MAX_AGE, type Lang } from "./config";
import { getMessages, pageTitle, type Messages, type PageKey } from "./messages";

type I18n = {
  lang: Lang;
  t: Messages;
  // 表示を切り替え、cookie にも書く(アカウントへの保存は呼ぶ側が API で行う)
  setLang: (next: Lang) => void;
};

const I18nContext = createContext<I18n | null>(null);

// cookie は画面側で書く(Server Action で書くと Next.js が画面を作り直し、ページ全体が読み直されるため)。
// 中身は秘密ではないので、JavaScript から読み書きできてよい
function writeLangCookie(lang: Lang) {
  const secure = window.location.protocol === "https:" ? "; secure" : "";
  document.cookie = `${LANG_COOKIE}=${lang}; path=/; max-age=${LANG_COOKIE_MAX_AGE}; samesite=lax${secure}`;
}

const PAGE_KEYS: (PageKey | null)[] = ["login", "signup", "tasks", "notFound", null];

export function I18nProvider({ initialLang, children }: { initialLang: Lang; children: ReactNode }) {
  const [lang, setLangState] = useState(initialLang);
  // 今の言語を ref でも持つ。setLang を続けて呼んだとき(保存に失敗して元に戻すときなど)、
  // 古い描画のときの lang を見て「同じ言語だから何もしない」と誤らないようにするため
  const langRef = useRef(initialLang);

  const setLang = useCallback((next: Lang) => {
    writeLangCookie(next);
    const current = langRef.current;
    if (next === current) return;
    langRef.current = next;
    // <html lang> とタブの題名も、新しい言語に付け直す
    document.documentElement.lang = next;
    const page = PAGE_KEYS.find((key) => document.title === pageTitle(getMessages(current), key));
    if (page !== undefined) document.title = pageTitle(getMessages(next), page);
    setLangState(next);
  }, []);

  const value = useMemo(() => ({ lang, t: getMessages(lang), setLang }), [lang, setLang]);
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18n {
  const value = useContext(I18nContext);
  if (!value) throw new Error("useI18n は <I18nProvider> の中で使ってください");
  return value;
}
