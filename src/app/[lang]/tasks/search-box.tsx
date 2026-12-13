"use client";
// 検索(仕様書 F-13)の部品。デザイン v2 の Main.html・Search.html・MobileSearch.html・MobileSearchEmpty.html。
// - SearchBar: PC は一覧の右上の検索欄。スマホは検索中だけ画面の上に出る(‹ と入力欄と ×)
// - SearchHead / SearchEmpty / SearchBefore: 結果の見出し、見つからないとき、言葉を入れる前
// - Highlighted: 一致した所に <mark> を付けて文字を出す
// 検索の状態(開いているか、言葉、URL)は task-board.tsx が持つ
import type { ChangeEvent, CompositionEvent, KeyboardEvent, ReactNode, RefObject } from "react";
import { useI18n } from "@/i18n/client";
import { SEARCH_MAX, splitByRanges, type Range } from "@/lib/search";
import { BackIcon, CloseIcon, SearchIcon } from "./icons";
import styles from "./search.module.css";

type BarProps = {
  inputRef: RefObject<HTMLInputElement | null>;
  open: boolean; // 検索の画面を開いているか
  value: string;
  onInput: (value: string, composing: boolean) => void;
  onCompositionEnd: (value: string) => void;
  onStop: () => void; // PC の ×・スマホの ‹: 検索をやめて元の画面へ
  onClear: () => void; // スマホの ×: 入力だけを消す
};

export function SearchBar({ inputRef, open, value, onInput, onCompositionEnd, onStop, onClear }: BarProps) {
  const { t } = useI18n();
  const hasText = value !== "";
  return (
    <div role="search" className={`${styles.bar} ${open ? styles.open : ""}`}>
      <button type="button" className={styles.back} aria-label={t.search.back} onClick={onStop}>
        <BackIcon />
      </button>
      {/* 入力欄の名前は aria-label で付ける(label で囲むと × ボタンの名前まで混ざるため) */}
      <div className={styles.field}>
        <SearchIcon className={styles.icon} />
        <input
          ref={inputRef}
          className={styles.input}
          type="search"
          aria-label={t.search.label}
          placeholder={t.search.label}
          autoComplete="off"
          enterKeyHint="search"
          maxLength={SEARCH_MAX}
          value={value}
          onChange={(e: ChangeEvent<HTMLInputElement>) =>
            onInput(e.target.value, (e.nativeEvent as InputEvent).isComposing === true)
          }
          onCompositionEnd={(e: CompositionEvent<HTMLInputElement>) => onCompositionEnd(e.currentTarget.value)}
          onKeyDown={(e: KeyboardEvent<HTMLInputElement>) => {
            // Enter: スマホではキーボードを閉じて結果を見やすくする(PC では何もしない)
            if (e.key === "Enter" && !e.nativeEvent.isComposing) {
              e.preventDefault();
              if (window.matchMedia("(max-width: 767px)").matches) e.currentTarget.blur();
            }
          }}
        />
        {/* PC の ×: 検索をやめる(検索中か、文字が入っているときだけ) */}
        {(open || hasText) && (
          <button type="button" className={`${styles.clear} ${styles.clearPc}`} aria-label={t.search.stop} onClick={onStop}>
            <CloseIcon size={16} />
          </button>
        )}
        {/* スマホの ×: 入力だけを消す(文字が入っているときだけ) */}
        {hasText && (
          <button type="button" className={`${styles.clear} ${styles.clearSp}`} aria-label={t.search.clear} onClick={onClear}>
            <CloseIcon size={18} />
          </button>
        )}
      </div>
    </div>
  );
}

// 結果の見出し: 「全リストのタイトルとメモから検索(完了も含む)」「「資料」の検索結果」「2件見つかりました」
// action: 件数の右に置くボタン(まとめて操作の「選択」)
export function SearchHead({ query, count, action }: { query: string; count: number; action?: ReactNode }) {
  const { t } = useI18n();
  return (
    <header className={styles.head}>
      <p className={styles.scope}>{t.search.scope}</p>
      <h1 className={styles.heading}>{t.search.heading(query)}</h1>
      <div className={styles.countRow}>
        <p className={styles.count}>{t.search.count(count)}</p>
        {action}
      </div>
    </header>
  );
}

// 見つからないとき(MobileSearchEmpty.html。PC も同じ)
export function SearchEmpty({ query }: { query: string }) {
  const { t } = useI18n();
  return (
    <div className={styles.empty}>
      <div className={styles.emptyIcon} aria-hidden="true">
        <SearchIcon size={26} strokeWidth={1.75} />
      </div>
      <h1 className={styles.emptyTitle}>{t.search.notFound(query)}</h1>
      <p className={styles.emptyHint}>{t.search.notFoundHint}</p>
    </div>
  );
}

// 言葉を入れる前(スマホで虫眼鏡を押した直後など)
export function SearchBefore() {
  const { t } = useI18n();
  return <p className={styles.before}>{t.search.before}</p>;
}

// 検索をやめる方法の案内(PC は × と Esc、スマホは ‹)
export function SearchExitHint() {
  const { t } = useI18n();
  return (
    <p className={styles.exit}>
      <span className={styles.exitPc}>{t.search.exitPc}</span>
      <span className={styles.exitSp}>{t.search.exitSp}</span>
    </p>
  );
}

// 一致した所に色を付けて出す
export function Highlighted({ text, ranges }: { text: string; ranges: Range[] }) {
  if (ranges.length === 0) return <>{text}</>;
  return (
    <>
      {splitByRanges(text, ranges).map((part, i) =>
        part.hit ? (
          <mark key={i} className={styles.mark}>
            {part.text}
          </mark>
        ) : (
          part.text
        ),
      )}
    </>
  );
}
