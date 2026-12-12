// 自分のアカウントの設定(PATCH /api/me)の入力チェック。いまは表示言語だけ
import { z } from "zod";
import { LANGS } from "@/i18n/config";
import { err } from "@/i18n/messages";

export const updateMeSchema = z.strictObject({ language: z.enum(LANGS, err("languageInvalid")) }, err("badBody"));

export type UpdateMeInput = z.infer<typeof updateMeSchema>;
