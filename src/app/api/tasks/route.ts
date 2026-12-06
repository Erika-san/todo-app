// GET /api/tasks … 自分のタスク一覧(?listId= ?view=today&today= ?status= で絞る) / POST /api/tasks … タスクを追加
import { createTask, listTasks } from "@/lib/tasks";
import { errorResponse, listNotFound, parseJson, requireApiUser } from "@/lib/api";
import { createTaskSchema, taskQuerySchema } from "@/lib/validation/task";

export async function GET(request: Request) {
  const auth = await requireApiUser();
  if ("response" in auth) return auth.response;

  const params = Object.fromEntries(new URL(request.url).searchParams);
  const query = taskQuerySchema.safeParse(params);
  if (!query.success) return errorResponse(auth.lang, 400, query.error.issues[0]?.message ?? "badQuery");

  const tasks = await listTasks(auth.user.id, query.data);
  return "error" in tasks ? listNotFound(auth.lang) : Response.json(tasks);
}

export async function POST(request: Request) {
  const auth = await requireApiUser();
  if ("response" in auth) return auth.response;

  const input = await parseJson(request, createTaskSchema, auth.lang);
  if ("response" in input) return input.response;

  const task = await createTask(auth.user.id, input.data);
  return "error" in task ? listNotFound(auth.lang) : Response.json(task, { status: 201 });
}
