// S-02 新規登録(/signup)。ログイン中ならここに来る前に proxy が /tasks へ移す
import { pageMetadata } from "@/i18n/server";
import { SignupForm } from "./signup-form";

export function generateMetadata({ params }: PageProps<"/[lang]/signup">) {
  return pageMetadata(params, "signup");
}

export default function SignupPage() {
  // 文言は言語を切り替えたときにその場で変わるよう、画面側(SignupForm)で辞書から引く
  return <SignupForm />;
}
