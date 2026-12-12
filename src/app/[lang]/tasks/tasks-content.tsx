// /tasks・/tasks/[id]・/tasks/settings で共通のサーバー側の処理: ログイン確認と、その人のタスク・リストの読み込み
import { cookies } from "next/headers";
import { requireUser } from "@/lib/auth";
import { SORT_COOKIE, toSortKey } from "@/lib/sort";
import { listAllTasks } from "@/lib/tasks";
import { listLists } from "@/lib/lists";
import { TaskBoard } from "./task-board";

export async function TasksContent() {
  // 署名を検証してログイン中のユーザーを確かめ、その人のタスクとリストだけを読む
  const user = await requireUser();
  const [tasks, lists, cookieStore] = await Promise.all([listAllTasks(user.id), listLists(user.id), cookies()]);
  // この端末で選んだ並び順(cookie)。最初の表示からその並び順で出すため、サーバーで読む
  const sort = toSortKey(cookieStore.get(SORT_COOKIE)?.value);
  // どのビュー・どのタスクの詳細を開くかは、画面側が URL から決める
  // アカウントの言語も渡す(この端末の cookie と違えば、画面側でアカウントの言語に切り替える)
  return (
    <TaskBoard
      user={{ name: user.name, email: user.email }}
      initialTasks={tasks}
      initialLists={lists}
      accountLang={user.language}
      initialSort={sort}
    />
  );
}
