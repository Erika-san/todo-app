// ログイン・新規登録の入力チェック(仕様書 第8章)。画面とサーバーの両方でこのスキーマを使う。
// エラーは辞書のキー(src/i18n/messages.ts の errors)で返し、表示するときにその言語の文に直す
import { z } from "zod";
import { err } from "@/i18n/messages";

export const PASSWORD_MIN = 8;
export const NAME_MAX = 50;

const email = z
  .string()
  .trim()
  .min(1, err("emailRequired"))
  .pipe(z.email(err("emailInvalid")));

const password = z.string().min(PASSWORD_MIN, err("passwordMin"));

export const loginSchema = z.object({ email, password });

export const signupSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, err("nameRequired"))
    .max(NAME_MAX, err("nameMax")),
  email,
  password,
});

export type LoginInput = z.infer<typeof loginSchema>;
export type SignupInput = z.infer<typeof signupSchema>;

// 項目ごとのエラー(各項目の最初のメッセージのキーだけ)
export type FieldErrors<T> = Partial<Record<keyof T, string>>;

export function toFieldErrors<T>(error: z.ZodError<T>): FieldErrors<T> {
  const flat = z.flattenError(error).fieldErrors as Record<string, string[] | undefined>;
  const result: Record<string, string> = {};
  for (const [key, messages] of Object.entries(flat)) {
    if (messages?.[0]) result[key] = messages[0];
  }
  return result as FieldErrors<T>;
}
