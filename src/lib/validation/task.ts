// タスクの入力チェック(仕様書 第8章)。画面と API の両方でこのスキーマを使う。
// エラーは辞書のキー(src/i18n/messages.ts の errors)で返し、表示するときにその言語の文に直す
import { z } from "zod";
import { err } from "@/i18n/messages";

export const TITLE_MAX = 100;
export const DESCRIPTION_MAX = 1000;

// 本文が { ... } の形でないときのメッセージ(Zod の英語の既定文言を出さないため)
const BODY_ERROR = err("badBody");

// タイトル: 必須、1〜100文字、前後の空白は削除
export const taskTitle = z
  .string(err("titleRequired"))
  .trim()
  .min(1, err("titleRequired"))
  .max(TITLE_MAX, err("titleMax"));

// メモ: 任意、1,000文字まで。空なら「メモなし」(null)として保存する
export const taskDescription = z
  .string(err("memoMax"))
  .max(DESCRIPTION_MAX, err("memoMax"))
  .nullable()
  .transform((v) => (v === null || v.trim() === "" ? null : v));

// 期限: 任意、日付形式("YYYY-MM-DD")。過去の日付も可。null で「期限なし」
export const taskDueDate = z.iso.date(err("dueDateInvalid")).nullable();

export const taskPriority = z.enum(["high", "medium", "low"], err("priorityInvalid"));

export const taskStatus = z.enum(["todo", "done"], err("statusInvalid"));

// リスト: リストの ID。null で「その他」(どのリストにも入れない)
export const taskListId = z.uuid(err("listNotFound")).nullable();

// POST /api/tasks … タイトルは必須。リスト(無ければ「その他」)と期限は、開いているビューに合わせて画面が送る
export const createTaskSchema = z
  .object({ title: taskTitle, listId: taskListId.optional(), dueDate: taskDueDate.optional() }, BODY_ERROR)
  .strict();

// PATCH /api/tasks/:id … 送った項目だけを変える(一部更新)。何も送らない・知らない項目は 400
export const updateTaskSchema = z
  .object(
    {
      title: taskTitle.optional(),
      description: taskDescription.optional(),
      dueDate: taskDueDate.optional(),
      priority: taskPriority.optional(),
      status: taskStatus.optional(),
      listId: taskListId.optional(),
    },
    BODY_ERROR,
  )
  .strict()
  .refine((v) => Object.keys(v).length > 0, err("noFields"));

// GET /api/tasks の絞り込み(仕様書 第7章)
//   ?listId=<リストの ID> または ?listId=inbox … そのリスト / 「その他」のタスク(inbox はステップ8までの呼び名。API の名前は変えない)
//   ?view=today&today=YYYY-MM-DD … 期限が今日以前の未完了タスク(全リスト横断)。
//     「今日」は利用者の端末の日付で決める(仕様書 第8章 ルール5)ので、画面が端末の日付を today で渡す
//   ?status=todo|done … 未完了 / 完了だけ
export const taskQuerySchema = z
  .strictObject(
    {
      listId: z.union([z.literal("inbox"), z.uuid()], err("listIdInvalid")).optional(),
      view: z.literal("today", err("viewInvalid")).optional(),
      today: z.iso.date(err("todayInvalid")).optional(),
      status: taskStatus.optional(),
    },
    err("unknownQueryKey"),
  )
  .refine((v) => v.view !== "today" || v.today !== undefined, err("todayRequired"));

export type TaskQuery = z.infer<typeof taskQuerySchema>;
export type CreateTaskInput = z.infer<typeof createTaskSchema>;
export type UpdateTaskInput = z.infer<typeof updateTaskSchema>;

// POST /api/tasks/bulk … まとめて操作(仕様書 F-21)。選んだタスクを、まとめてリストに移す / 削除する
//   { "action": "move", "ids": [...], "listId": "<リストの ID>" | null }  … null は「その他」
//   { "action": "delete", "ids": [...] }
// ids は 1〜1,000件のタスクの ID。同じ ID が2回あれば1つにまとめる
export const BULK_MAX = 1000;

const bulkIds = z
  .array(z.uuid(err("bulkIdsInvalid")), err("bulkIdsInvalid"))
  .min(1, err("bulkIdsEmpty"))
  .max(BULK_MAX, err("bulkIdsMax"))
  .transform((ids) => [...new Set(ids)]);

export const bulkTaskSchema = z.discriminatedUnion(
  "action",
  [
    z.strictObject(
      {
        action: z.literal("move"),
        ids: bulkIds,
        // 移す先。書き忘れ(undefined)も 400 にする(「その他」へは null をはっきり送る)
        listId: z.union([z.uuid(), z.null()], err("bulkListIdInvalid")),
      },
      BODY_ERROR,
    ),
    z.strictObject({ action: z.literal("delete"), ids: bulkIds }, BODY_ERROR),
  ],
  err("bulkActionInvalid"),
);

export type BulkTaskInput = z.infer<typeof bulkTaskSchema>;
