// S-05 設定(/tasks/settings)。一覧の上に設定(PC はモーダル、スマホは全画面)を開いた状態で表示する。
// 一覧から「設定」を押したときは画面側が URL だけを変えるので、このページはこの URL を直接開いた・再読み込みしたときに使われる
import { Suspense } from "react";
import { TasksContent } from "../tasks-content";
import { LoadingText } from "../loading-text";

export default function SettingsPage() {
  return (
    <Suspense fallback={<LoadingText />}>
      <TasksContent />
    </Suspense>
  );
}
