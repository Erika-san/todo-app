import type { Metadata } from "next";
import { Inter, Noto_Sans_JP } from "next/font/google";
import { notFound } from "next/navigation";
import { LANGS, isLang, toLang } from "@/i18n/config";
import { getMessages } from "@/i18n/messages";
import { I18nProvider } from "@/i18n/client";
import "./globals.css";

// お手本と同じ書体。CSS変数として <html> に付け、globals.css のフォントトークンから参照する
const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
});

// 日本語フォントは大きいので先読み(preload)はしない。必要な文字の分だけ自動で読み込まれる
const notoSansJp = Noto_Sans_JP({
  variable: "--font-noto-sans-jp",
  subsets: ["latin"],
  preload: false,
});

// [lang] は proxy が cookie から決めて、内部でだけ付ける(アドレスバーの URL には出ない)。
// en と ja の2通りを先に作っておけることを Next.js に伝える
export function generateStaticParams() {
  return LANGS.map((lang) => ({ lang }));
}

// タブの題名。各ページは「ログイン」などの左側だけを決め、ここで「 | シンプルTodo」を付ける
export async function generateMetadata({ params }: LayoutProps<"/[lang]">): Promise<Metadata> {
  const t = getMessages(toLang((await params).lang));
  return {
    title: { template: `%s | ${t.appName}`, default: t.appName },
    description: t.meta.description,
  };
}

export default async function RootLayout({ children, params }: LayoutProps<"/[lang]">) {
  const { lang } = await params;
  if (!isLang(lang)) notFound();
  return (
    <html lang={lang} data-theme="blue" className={`${inter.variable} ${notoSansJp.variable}`}>
      <body>
        <I18nProvider initialLang={lang}>{children}</I18nProvider>
      </body>
    </html>
  );
}
