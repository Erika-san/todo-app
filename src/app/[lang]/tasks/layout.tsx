// /tasks の下(一覧・詳細・設定)で共通のレイアウト。タブの題名(「タスク | シンプルTodo」)を言語に合わせるためだけに置く。
// 題名は各ページではなくここで決める(/tasks/[id] のページで決めると、ID のせいで事前に作れなくなるため)
import { pageMetadata } from "@/i18n/server";

export function generateMetadata({ params }: LayoutProps<"/[lang]/tasks">) {
  return pageMetadata(params, "tasks");
}

export default function TasksLayout({ children }: LayoutProps<"/[lang]/tasks">) {
  return children;
}
