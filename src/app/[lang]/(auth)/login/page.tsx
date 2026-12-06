// S-01 ログイン(/login)。ログイン中ならここに来る前に proxy が /tasks へ移す
import { pageMetadata } from "@/i18n/server";
import { LoginForm } from "./login-form";

export function generateMetadata({ params }: PageProps<"/[lang]/login">) {
  return pageMetadata(params, "login");
}

export default function LoginPage() {
  // 文言は言語を切り替えたときにその場で変わるよう、画面側(LoginForm)で辞書から引く
  return <LoginForm />;
}
