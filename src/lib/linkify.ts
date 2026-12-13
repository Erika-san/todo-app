// メモの文を「ただの文字」と「リンク」に分ける(仕様書 F-22・第2章)。画面と試験の両方で使う。
// - リンクにするのは http:// と https:// で始まる部分だけ(javascript: などはリンクにしない)
// - 前が英数字のとき(xhttps://… など)はリンクにしない
// - URL の終わりは、空白・改行・ASCII 以外の文字(日本語や全角の「。」「)」など)・< > " ` が来た所
// - 最後に付いた半角の . , : ; ! ? ' * は外す。) ] } は、URL の中で開き括弧と対になっていなければ外す
// - 最後に、ブラウザの URL の仕組みで読めて、ホスト名があるものだけをリンクにする
// 表示は React の普通の文字として出す(HTML として読み込ませない)ので、メモに書いたタグが動くことはない

export type MemoPart = { kind: "text"; text: string } | { kind: "link"; text: string; href: string };

const URL_START = /(?<![A-Za-z0-9])https?:\/\//giu;
// URL に入れてよい文字: ASCII の見える文字のうち < > " ` 以外
const URL_CHAR = /[!#-;=?-_a-z{-~]/iu;
const TRAILING_PUNCT = ".,:;!?'*";
const PAIRS: Record<string, string> = { ")": "(", "]": "[", "}": "{" };

function count(text: string, ch: string) {
  let n = 0;
  for (const c of text) if (c === ch) n++;
  return n;
}

// 最後に付いた句読点や、対になっていない閉じ括弧を外す
function trimEnd(url: string) {
  let end = url.length;
  for (;;) {
    const last = url[end - 1];
    if (last === undefined) break;
    if (TRAILING_PUNCT.includes(last)) {
      end--;
      continue;
    }
    const open = PAIRS[last];
    if (open && count(url.slice(0, end), open) < count(url.slice(0, end), last)) {
      end--;
      continue;
    }
    break;
  }
  return url.slice(0, end);
}

// リンクとして使える URL なら、ブラウザが読んだ形(href)を返す
function toHref(candidate: string): string | null {
  let url: URL;
  try {
    url = new URL(candidate);
  } catch {
    return null;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return null;
  if (url.hostname === "") return null;
  return url.href;
}

export function linkify(text: string): MemoPart[] {
  const parts: MemoPart[] = [];
  let cursor = 0; // ここまでを parts に入れた
  URL_START.lastIndex = 0;
  for (let m = URL_START.exec(text); m !== null; m = URL_START.exec(text)) {
    const start = m.index;
    let end = start + m[0].length;
    while (end < text.length && URL_CHAR.test(text[end])) end++;
    const candidate = trimEnd(text.slice(start, end));
    const href = toHref(candidate);
    if (href === null) continue; // リンクにできない(ホスト名が無い等)。そのまま文字として残す
    if (start > cursor) parts.push({ kind: "text", text: text.slice(cursor, start) });
    parts.push({ kind: "link", text: candidate, href });
    cursor = start + candidate.length;
    URL_START.lastIndex = cursor;
  }
  if (cursor < text.length) parts.push({ kind: "text", text: text.slice(cursor) });
  return parts;
}

export function hasLink(text: string | null): boolean {
  return text !== null && linkify(text).some((p) => p.kind === "link");
}
