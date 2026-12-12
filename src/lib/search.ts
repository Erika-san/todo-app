// キーワード検索(仕様書 F-13)。ブラウザの中で、読み込み済みの全タスクから探す(API・DB は使わない)。
// 一致の決まり(仕様書 第2章):
// - 大文字と小文字、全角と半角、ひらがなとカタカナは区別しない(比べる前に同じ形にそろえる)
// - スペース(全角も)で区切った言葉は、すべてがタイトルかメモのどこかにあるタスクだけを出す(AND)
// 画面には元の文字を出し、一致した所に色を付けるため、そろえた文字と元の文字の位置の対応も持っておく
import type { TaskDTO } from "@/lib/task-types";

export const SEARCH_MAX = 100; // 検索の言葉は100文字まで(仕様書 第8章)

// 文字の範囲 [start, end)(元の文字での位置)
export type Range = [number, number];

export type SearchMatch = {
  field: "title" | "memo"; // 「タイトルに一致」か「メモに一致」か
  titleRanges: Range[];
  // メモの一致した所の前後を1行で出す(タイトルに無い言葉がメモで見つかったときだけ)
  snippet: { text: string; ranges: Range[]; cutStart: boolean } | null;
};

// 1文字をそろえる: NFKC(全角英数→半角、半角カナ→全角)→ 小文字 → カタカナをひらがなに
function foldChar(ch: string): string {
  let s = ch.normalize("NFKC").toLowerCase();
  s = s.replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));
  return s;
}

const VOICED_MARKS = /^[゙゚]$/; // 半角カナの濁点・半濁点は、NFKC で「結合用の」濁点になる

// 文字列をそろえ、そろえた後の各文字が元のどの位置から来たか(map)も返す
function fold(text: string): { folded: string; map: number[]; ends: number[] } {
  const chars: string[] = [];
  const map: number[] = []; // そろえた文字 i の元の開始位置
  const ends: number[] = []; // そろえた文字 i の元の終了位置
  let i = 0;
  for (const ch of text) {
    const start = i;
    i += ch.length;
    const f = foldChar(ch);
    // 「ｶﾞ」のように2文字で1文字になるもの: 濁点を前の文字にくっつける(カ + ゛ → が)
    if (VOICED_MARKS.test(f) && chars.length > 0) {
      const merged = (chars[chars.length - 1] + f).normalize("NFC");
      if (merged.length === 1) {
        chars[chars.length - 1] = merged;
        ends[ends.length - 1] = i;
        continue;
      }
    }
    for (const c of f) {
      chars.push(c);
      map.push(start);
      ends.push(i);
    }
  }
  return { folded: chars.join(""), map, ends };
}

// そろえた文字列の中の位置(コードポイント単位)を、文字列の位置に直すための配列
function codePoints(s: string): string[] {
  return Array.from(s);
}

// 検索の言葉を、そろえた言葉の一覧にする(空白で区切る。同じ言葉は1つに)
export function parseTerms(query: string): string[] {
  const folded = fold(query.slice(0, SEARCH_MAX)).folded;
  const terms = folded.split(/\s+/).filter((w) => w.length > 0);
  return [...new Set(terms)];
}

type Folded = ReturnType<typeof fold> & { points: string[] };

function prepare(text: string): Folded {
  const f = fold(text);
  return { ...f, points: codePoints(f.folded) };
}

// そろえた文字列の中で term が出てくる所をすべて探し、元の文字の範囲で返す
function findAll(target: Folded, term: string): Range[] {
  const termLen = codePoints(term).length;
  const ranges: Range[] = [];
  const hay = target.points;
  const needle = codePoints(term);
  outer: for (let i = 0; i + termLen <= hay.length; i++) {
    for (let j = 0; j < termLen; j++) if (hay[i + j] !== needle[j]) continue outer;
    ranges.push([target.map[i], target.ends[i + termLen - 1]]);
  }
  return ranges;
}

// 重なる範囲をまとめて、前から順に並べる
function mergeRanges(ranges: Range[]): Range[] {
  const sorted = [...ranges].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const out: Range[] = [];
  for (const r of sorted) {
    const last = out[out.length - 1];
    if (last && r[0] <= last[1]) last[1] = Math.max(last[1], r[1]);
    else out.push([r[0], r[1]]);
  }
  return out;
}

const SNIPPET_BEFORE = 12; // メモの抜き出しで、一致した所より前に出す文字数
const SNIPPET_LENGTH = 120; // 抜き出す長さ(はみ出す分は画面で「…」にする)

// タスクが検索に当たるか。当たらなければ null
export function matchTask(task: TaskDTO, terms: string[]): SearchMatch | null {
  if (terms.length === 0) return null;
  const title = prepare(task.title);
  // メモの改行やタブは、1行で出すために空白にする(文字の位置は変わらない)
  const memoText = (task.description ?? "").replace(/[\r\n\t]/g, " ");
  const memo = prepare(memoText);

  const titleRanges: Range[] = [];
  const memoRanges: Range[] = [];
  let memoOnly = false; // タイトルに無く、メモにだけある言葉があるか
  let firstMemoOnlyHit = Infinity;
  let titleHit = false;
  for (const term of terms) {
    const inTitle = findAll(title, term);
    const inMemo = findAll(memo, term);
    if (inTitle.length === 0 && inMemo.length === 0) return null; // AND: 1つでも無ければ当たらない
    if (inTitle.length > 0) titleHit = true;
    titleRanges.push(...inTitle);
    memoRanges.push(...inMemo);
    if (inTitle.length === 0) {
      memoOnly = true;
      firstMemoOnlyHit = Math.min(firstMemoOnlyHit, inMemo[0][0]);
    }
  }

  let snippet: SearchMatch["snippet"] = null;
  if (memoOnly) {
    // 一致した所の少し前から切り出す。サロゲートペア(絵文字など)の途中で切らない
    let start = Math.max(0, firstMemoOnlyHit - SNIPPET_BEFORE);
    if (start > 0 && /[\udc00-\udfff]/.test(memoText[start])) start -= 1;
    // 先頭の空白は詰める
    while (start < firstMemoOnlyHit && memoText[start] === " ") start += 1;
    let end = Math.min(memoText.length, start + SNIPPET_LENGTH);
    if (end < memoText.length && /[\udc00-\udfff]/.test(memoText[end])) end += 1;
    const ranges = mergeRanges(memoRanges)
      .filter(([s, e]) => e > start && s < end)
      .map(([s, e]) => [Math.max(s, start) - start, Math.min(e, end) - start] as Range);
    snippet = { text: memoText.slice(start, end), ranges, cutStart: start > 0 };
  }

  return { field: titleHit ? "title" : "memo", titleRanges: mergeRanges(titleRanges), snippet };
}

// 全タスクから探す。返すのは当たったタスクと、その一致の情報
export function searchTasks(tasks: TaskDTO[], query: string): Map<string, SearchMatch> {
  const terms = parseTerms(query);
  const result = new Map<string, SearchMatch>();
  if (terms.length === 0) return result;
  for (const task of tasks) {
    const m = matchTask(task, terms);
    if (m) result.set(task.id, m);
  }
  return result;
}

// 文字を「ふつうの部分」と「一致した部分」に分ける(画面で <mark> を付けるため)
export function splitByRanges(text: string, ranges: Range[]): { text: string; hit: boolean }[] {
  const parts: { text: string; hit: boolean }[] = [];
  let pos = 0;
  for (const [s, e] of ranges) {
    if (s > pos) parts.push({ text: text.slice(pos, s), hit: false });
    parts.push({ text: text.slice(s, e), hit: true });
    pos = e;
  }
  if (pos < text.length) parts.push({ text: text.slice(pos), hit: false });
  return parts;
}
