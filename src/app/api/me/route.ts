// PATCH /api/me … 自分のアカウントの設定を変える(いまは表示言語だけ)。本文: { "language": "en" | "ja" }
// 変えられるのはログイン中の本人の行だけ(ID は Cookie のログイン情報から決め、本文では受け取らない)
import { getPrisma } from "@/lib/prisma";
import { parseJson, requireApiUser } from "@/lib/api";
import { updateMeSchema } from "@/lib/validation/me";

export async function PATCH(request: Request) {
  const auth = await requireApiUser();
  if ("response" in auth) return auth.response;

  const input = await parseJson(request, updateMeSchema, auth.lang);
  if ("response" in input) return input.response;

  // users の行が無い(トリガーが失敗した等)ときは何もしない(updateMany は0件でもエラーにならない)
  await getPrisma().user.updateMany({ where: { id: auth.user.id }, data: { language: input.data.language } });
  return Response.json({ language: input.data.language });
}
