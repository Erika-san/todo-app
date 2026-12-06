// 表示言語の決まり(画面・サーバー・proxy のどこからでも使う。秘密の値は無い)
// 仕様書 第8章: ログイン中はアカウントの値、ログイン前は cookie、どちらも無ければ英語

export const LANGS = ["en", "ja"] as const;
export type Lang = (typeof LANGS)[number];

// はじめは英語
export const DEFAULT_LANG: Lang = "en";

// 言語を覚えておく cookie の名前
export const LANG_COOKIE = "lang";

// cookie は1年もつようにする(ブラウザを閉じても残る)
export const LANG_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

// ドロップダウンに出す名前(どちらの言語の画面でも、その言語自身の名前で出す)
export const LANG_NAMES: Record<Lang, string> = { en: "English", ja: "日本語" };

export function isLang(value: unknown): value is Lang {
  return typeof value === "string" && (LANGS as readonly string[]).includes(value);
}

// cookie などの値を言語に直す。知らない値なら英語
export function toLang(value: unknown): Lang {
  return isLang(value) ? value : DEFAULT_LANG;
}
