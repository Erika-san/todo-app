// API(Route Handler)の共通処理: ログイン確認とエラーの返し方(仕様書 第7章)
// エラーの本文は { "error": "メッセージ" }。メッセージは、ログイン中の人の言語(アカウントの値、無ければ cookie)で返す
import { z } from "zod";
import { getCurrentUser, type CurrentUser } from "@/lib/auth";
import { cookieLang } from "@/i18n/server";
import { errorText, getMessages, type ErrorKey } from "@/i18n/messages";
import type { Lang } from "@/i18n/config";

// key は辞書のキー。Zod のメッセージ(これもキー)をそのまま渡してもよい
export function errorResponse(lang: Lang, status: 400 | 401 | 404 | 500, key: ErrorKey | string) {
  return Response.json({ error: errorText(getMessages(lang), key) }, { status });
}

export const notFound = (lang: Lang) => errorResponse(lang, 404, "taskNotFound");
export const listNotFound = (lang: Lang) => errorResponse(lang, 404, "listNotFound");

// ログイン中のユーザーと、エラーを返すときの言語を返す。未ログインなら 401 のレスポンスを返す
export async function requireApiUser(): Promise<{ user: CurrentUser; lang: Lang } | { response: Response }> {
  const user = await getCurrentUser();
  if (!user) return { response: errorResponse(await cookieLang(), 401, "loginRequired") };
  return { user, lang: user.language ?? (await cookieLang()) };
}

// リクエスト本文(JSON)を読んで Zod でチェックする。だめなら 400 のレスポンスを返す
export async function parseJson<T>(
  request: Request,
  schema: z.ZodType<T>,
  lang: Lang,
): Promise<{ data: T } | { response: Response }> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return { response: errorResponse(lang, 400, "badBody") };
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return { response: errorResponse(lang, 400, parsed.error.issues[0]?.message ?? "invalidInput") };
  }
  return { data: parsed.data };
}

// URL の ID が uuid の形か(形が違えば「存在しない ID」として 404 にする)
export function isUuid(value: string) {
  return z.uuid().safeParse(value).success;
}
