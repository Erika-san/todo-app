"use server";
// ログイン・新規登録・ログアウトの処理(サーバーで動く)。
// 画面側でもチェックしているが、画面を通らない送信に備えてここでも同じスキーマで確かめる。
// エラーは辞書のキー(src/i18n/messages.ts の errors)で返し、画面がその言語の文に直す
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getPrisma } from "@/lib/prisma";
import { isLang } from "@/i18n/config";
import { cookieLang, setLangCookie } from "@/i18n/server";
import type { ErrorKey } from "@/i18n/messages";
import {
  loginSchema,
  signupSchema,
  toFieldErrors,
  type FieldErrors,
  type LoginInput,
  type SignupInput,
} from "@/lib/validation/auth";

export type FormState<T> = {
  fieldErrors?: FieldErrors<T>;
  formError?: ErrorKey;
} | null;

// ログイン・登録のあとの言語(仕様書 第8章)。
// アカウントにまだ言語が無ければ cookie の値を保存し、あればアカウントの値を cookie にも書く
async function syncLanguage(userId: string) {
  const fromCookie = await cookieLang();
  const prisma = getPrisma();
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { language: true } });
  if (user && isLang(user.language)) {
    if (user.language !== fromCookie) await setLangCookie(user.language);
  } else {
    // 行が無い(トリガーが失敗した等)ときは何もしない(updateMany は0件でもエラーにならない)
    await prisma.user.updateMany({ where: { id: userId }, data: { language: fromCookie } });
  }
}

// Supabase につながらない・止まっている(通信エラーや 500 番台)。パスワード違いと区別する
function isServiceError(error: { name?: string; status?: number }) {
  return error.name === "AuthRetryableFetchError" || error.status === 0 || (error.status ?? 0) >= 500;
}

function text(formData: FormData, key: string) {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
}

export async function login(_prev: FormState<LoginInput>, formData: FormData): Promise<FormState<LoginInput>> {
  const parsed = loginSchema.safeParse({
    email: text(formData, "email"),
    password: text(formData, "password"),
  });
  if (!parsed.success) return { fieldErrors: toFieldErrors(parsed.error) };

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) {
    if (isServiceError(error)) return { formError: "network" };
    if (error.code === "over_request_rate_limit") return { formError: "rateLimit" };
    // どちらが違うかは教えない(登録済みのメールアドレスを探られないため)
    return { formError: "wrongCredentials" };
  }
  await syncLanguage(data.user.id);
  redirect("/tasks");
}

export async function signup(_prev: FormState<SignupInput>, formData: FormData): Promise<FormState<SignupInput>> {
  const parsed = signupSchema.safeParse({
    name: text(formData, "name"),
    email: text(formData, "email"),
    password: text(formData, "password"),
  });
  if (!parsed.success) return { fieldErrors: toFieldErrors(parsed.error) };

  const { name, email, password } = parsed.data;
  const supabase = await createClient();
  // 名前は Auth の登録データとして渡す。DB のトリガーが users テーブルにコピーする
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: { data: { name } },
  });

  if (error) {
    if (error.code === "user_already_exists" || error.code === "email_exists") {
      return { fieldErrors: { email: "emailTaken" } };
    }
    if (error.code === "over_email_send_rate_limit" || error.code === "over_request_rate_limit") {
      return { formError: "rateLimit" };
    }
    if (isServiceError(error)) return { formError: "network" };
    return { formError: "signupFailed" };
  }
  // 確認メールが有効な設定だとここでログインされない(Supabase の Confirm email をオフにしておく)
  if (!data.session) {
    return { formError: "signupNoSession" };
  }
  // users の行はトリガーが登録と同時に作っている。登録画面で選んでいた言語(cookie)をアカウントに保存する
  await syncLanguage(data.session.user.id);
  redirect("/tasks");
}

export async function logout() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}
