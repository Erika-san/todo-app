// S-03 タスク一覧(/tasks)
import { Suspense } from "react";
import { TasksContent } from "./tasks-content";
import { LoadingText } from "./loading-text";

export default function TasksPage() {
  return (
    // ログイン確認とタスクの読み込みはリクエストごとに行うので Suspense の中で動かす(Cache Components の決まり)
    <Suspense fallback={<LoadingText />}>
      <TasksContent />
    </Suspense>
  );
}
