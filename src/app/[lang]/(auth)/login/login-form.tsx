"use client";
import Link from "next/link";
import { useActionState, useEffect, useState } from "react";
import { login, type FormState } from "../actions";
import { loginSchema, type LoginInput } from "@/lib/validation/auth";
import { useFormErrors } from "../use-form-errors";
import { AuthShell, ErrorMessage } from "../parts";
import { LanguageSelect } from "../language-select";
import { useI18n } from "@/i18n/client";
import { errorText } from "@/i18n/messages";
import styles from "../auth.module.css";

export function LoginForm() {
  const { t } = useI18n();
  const [state, formAction, pending] = useActionState<FormState<LoginInput>, FormData>(login, null);
  const [values, setValues] = useState<LoginInput>({ email: "", password: "" });
  const { errorOf, onEdit, onSubmit } = useFormErrors(loginSchema, state?.fieldErrors);
  const [formErrorHidden, setFormErrorHidden] = useState(false);

  // 画面を離れても Next.js は入力内容を残す(戻ったときのため)。パスワードだけは残さず消す
  useEffect(() => () => setValues((v) => ({ ...v, password: "" })), []);

  // エラーは辞書のキーで届くので、今の言語の文に直す
  const emailKey = errorOf("email");
  // パスワード欄の下には「項目のエラー」か「ログイン失敗」のどちらかを出す
  const passwordKey = errorOf("password") ?? (formErrorHidden ? undefined : state?.formError);
  const emailError = emailKey && errorText(t, emailKey);
  const passwordError = passwordKey && errorText(t, passwordKey);

  function change(field: keyof LoginInput, value: string) {
    setValues((v) => ({ ...v, [field]: value }));
    onEdit(field);
    setFormErrorHidden(true);
  }

  return (
    <AuthShell title={t.auth.loginTitle} lead={t.auth.loginLead} topRight={<LanguageSelect />}>
      <form
        className={styles.card}
        action={formAction}
        noValidate
        onSubmit={(e) => {
          setFormErrorHidden(false);
          onSubmit(e, values);
        }}
      >
        <div className={styles.field}>
          <label className={styles.label} htmlFor="login-email">{t.auth.email}</label>
          <input
            className={styles.input}
            id="login-email"
            name="email"
            type="email"
            autoComplete="email"
            placeholder="you@example.com"
            value={values.email}
            onChange={(e) => change("email", e.target.value)}
            aria-invalid={emailError ? true : undefined}
            aria-describedby={emailError ? "login-email-err" : undefined}
          />
          {emailError && <ErrorMessage id="login-email-err">{emailError}</ErrorMessage>}
        </div>
        <div className={styles.field}>
          <label className={styles.label} htmlFor="login-pw">{t.auth.password}</label>
          <input
            className={styles.input}
            id="login-pw"
            name="password"
            type="password"
            autoComplete="current-password"
            value={values.password}
            onChange={(e) => change("password", e.target.value)}
            aria-invalid={passwordError ? true : undefined}
            aria-describedby={passwordError ? "login-pw-err" : undefined}
          />
          {passwordError && <ErrorMessage id="login-pw-err">{passwordError}</ErrorMessage>}
        </div>
        <button className={styles.primary} type="submit" disabled={pending} aria-busy={pending}>
          {pending ? t.auth.loggingIn : t.auth.login}
        </button>
      </form>
      <p className={styles.switch}>
        {t.auth.noAccount} <Link href="/signup">{t.auth.toSignup}</Link>
      </p>
    </AuthShell>
  );
}
