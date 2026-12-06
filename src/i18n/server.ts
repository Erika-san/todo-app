// サーバー側で言語を扱う道具(ページの題名、cookie の言語)。画面側のコードからは読み込まない
import type { Metadata } from "next";
import { cookies } from "next/headers";
import { LANG_COOKIE, LANG_COOKIE_MAX_AGE, toLang, type Lang } from "./config";
import { getMessages, type PageKey } from "./messages";

// 各ページの generateMetadata で使う。題名の左側(「ログイン」など)を、その言語で返す
export async function pageMetadata(params: Promise<{ lang: string }>, page: PageKey): Promise<Metadata> {
  return { title: getMessages(toLang((await params).lang)).meta[page] };
}

// ブラウザの cookie に覚えている言語(無ければ英語)。ログイン・登録の処理と API で使う
export async function cookieLang(): Promise<Lang> {
  return toLang((await cookies()).get(LANG_COOKIE)?.value);
}

// cookie に言語を書く(ログイン・登録のあと、アカウントの言語にそろえるとき)
export async function setLangCookie(lang: Lang) {
  (await cookies()).set(LANG_COOKIE, lang, {
    path: "/",
    maxAge: LANG_COOKIE_MAX_AGE,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
  });
}
