// リストの入力チェック(仕様書 第8章)。画面と API の両方でこのスキーマを使う。
// エラーは辞書のキー(src/i18n/messages.ts の errors)で返し、表示するときにその言語の文に直す
import { z } from "zod";
import { LIST_COLOR_VALUES } from "@/lib/list-types";
import { err, type ErrorKey } from "@/i18n/messages";

export const LIST_NAME_MAX = 30;
export const DUPLICATE_LIST_NAME: ErrorKey = "listNameDuplicate";

const BODY_ERROR = err("badBody");

// リスト名: 必須、1〜30文字、前後の空白は削除(同じ名前かどうかは、DB の中身と比べて別に確かめる)
export const listName = z
  .string(err("listNameRequired"))
  .trim()
  .min(1, err("listNameRequired"))
  .max(LIST_NAME_MAX, err("listNameMax"));

// 色: 決まった8色のどれか
export const listColor = z.enum(LIST_COLOR_VALUES, err("listColorInvalid"));

// POST /api/lists(色は自動で付けるので名前だけ)
export const createListSchema = z.strictObject({ name: listName }, BODY_ERROR);

// PATCH /api/lists/:id … 名前・色の変更(送った項目だけ)
export const updateListSchema = z
  .strictObject({ name: listName.optional(), color: listColor.optional() }, BODY_ERROR)
  .refine((v) => Object.keys(v).length > 0, err("noFields"));

// 画面側の重複チェック(大文字・小文字は区別する。DB の一意制約と同じ)
export function isDuplicateListName(name: string, lists: { id: string; name: string }[], exceptId?: string) {
  return lists.some((l) => l.name === name && l.id !== exceptId);
}

export type CreateListInput = z.infer<typeof createListSchema>;
export type UpdateListInput = z.infer<typeof updateListSchema>;
