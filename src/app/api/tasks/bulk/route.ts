// POST /api/tasks/bulk … 選んだタスクを、まとめてリストに移す / 削除する(仕様書 F-21・第7章)
// 全部変えるか、何も変えないか。1件でも他人のタスク・存在しない ID が混ざっていたら、全体を 404 で断る
// (1件ずつの API と同じく「その ID が存在すること」自体を教えない)。移す先が他人のリストなら 404「リストが見つかりません」
import { bulkDeleteTasks, bulkMoveTasks } from "@/lib/tasks";
import { errorResponse, listNotFound, parseJson, requireApiUser } from "@/lib/api";
import { bulkTaskSchema } from "@/lib/validation/task";

export async function POST(request: Request) {
  const auth = await requireApiUser();
  if ("response" in auth) return auth.response;

  const input = await parseJson(request, bulkTaskSchema, auth.lang);
  if ("response" in input) return input.response;

  const { data } = input;
  const result =
    data.action === "move"
      ? await bulkMoveTasks(auth.user.id, data.ids, data.listId)
      : await bulkDeleteTasks(auth.user.id, data.ids);

  if ("error" in result) {
    return result.error === "list-not-found" ? listNotFound(auth.lang) : errorResponse(auth.lang, 404, "bulkNotFound");
  }
  return Response.json(result);
}
