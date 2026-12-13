"use client";
// 詳細パネルのメモ(仕様書 F-22。デザイン v2 の MobileDetailLink.html)。PC のパネルもスマホの詳細も、この部品を使う。
// - ふだんは「読む表示」: 改行はそのまま、http:// と https:// はリンク(別のタブで開く)
// - 文字の部分(リンク以外)を押すと、今までの入力欄に切り替わる。入力欄から離れたら保存して、読む表示に戻る
// - キーボード: Tab で最初に止まる「メモを書き直す」(フォーカスしたときだけ枠に輪が出る)で Enter → 入力欄。
//   入力欄で Esc → 保存して「メモを書き直す」に戻る(もう一度 Esc でパネルが閉じる)
// - メモが空のときと、文字数のエラーが出ているときは、入力欄のまま
// 押せる箱の中にリンクを入れる形(デザインの HTML の形)は読み上げで扱いにくいので、箱そのものは押せる部品にしない
import { useEffect, useRef, useState, type MouseEvent } from "react";
import { flushSync } from "react-dom";
import { linkify } from "@/lib/linkify";
import { DESCRIPTION_MAX, taskDescription } from "@/lib/validation/task";
import { useI18n } from "@/i18n/client";
import { errorText } from "@/i18n/messages";
import { AlertIcon, ExternalLinkIcon, MemoIcon } from "./icons";
import styles from "./task-panel.module.css";

type Props = {
  description: string | null;
  onSave: (description: string | null) => void;
};

export function Memo({ description, onSave }: Props) {
  const { t } = useI18n();
  const [draft, setDraft] = useState(description ?? "");
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const editButtonRef = useRef<HTMLButtonElement>(null);
  // 最後に保存を頼んだ値(Esc と、入力欄が消えるときの blur で、同じ保存を2回送らないため)
  const savedRef = useRef(description);
  useEffect(() => {
    savedRef.current = description; // 保存に失敗して元に戻ったときは、次に離れたときにもう一度送る
  }, [description]);

  // 入力欄を出す: 空のとき・エラーのとき・書き直しているとき
  const showEditor = editing || draft.trim() === "" || error !== null;
  const parts = showEditor ? [] : linkify(draft);
  const hasLinks = parts.some((p) => p.kind === "link");

  // 保存する(入力欄から離れたとき)。保存できたら true
  function save(): boolean {
    const parsed = taskDescription.safeParse(draft);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "memoMax");
      return false;
    }
    setError(null);
    if (parsed.data !== savedRef.current) {
      savedRef.current = parsed.data;
      onSave(parsed.data);
    }
    return true;
  }

  // 入力欄に切り替えて、カーソルを最後に入れる(iPhone でキーボードを開くため、押した処理の中で行う)
  function startEditing() {
    flushSync(() => setEditing(true));
    const el = textareaRef.current;
    if (!el) return;
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
  }

  // 読む表示の文字の部分を押したとき。リンクを押したとき・文字を選んでいるとき(コピーしたいとき)は切り替えない
  function onReadClick(e: MouseEvent<HTMLDivElement>) {
    if ((e.target as HTMLElement).closest("a")) return;
    const selection = window.getSelection();
    if (selection && !selection.isCollapsed && e.currentTarget.contains(selection.anchorNode)) return;
    startEditing();
  }

  return (
    <>
      {showEditor ? (
        <label className={styles.memoLabel} htmlFor="detail-memo">
          <MemoIcon size={16} className={styles.propIcon} />
          {t.panel.memo}
        </label>
      ) : (
        <p className={styles.memoLabel} id="detail-memo-label">
          <MemoIcon size={16} className={styles.propIcon} />
          {t.panel.memo}
        </p>
      )}

      {showEditor ? (
        <textarea
          ref={textareaRef}
          id="detail-memo"
          className={styles.memo}
          rows={6}
          value={draft}
          // 空のメモの入力欄に入ったときも「書き直し中」にする。こうしないと、1文字目(貼り付けも)で
          // 「空ではない」になって読む表示に切り替わり、離れたときの保存が送られない
          onFocus={() => setEditing(true)}
          onChange={(e) => {
            setDraft(e.target.value);
            setError(null);
          }}
          onBlur={() => {
            // 別のアプリに切り替えただけ(画面からフォーカスが外れた)なら、保存だけして入力欄のままにする
            const ok = save();
            if (ok && document.hasFocus()) setEditing(false);
          }}
          onKeyDown={(e) => {
            if (e.key !== "Escape" || e.nativeEvent.isComposing) return;
            // Esc: 書き直しを終える(パネルは閉じない)。読む表示に戻れたら「メモを書き直す」にフォーカスを戻す
            e.preventDefault();
            const ok = save();
            if (!ok) return;
            flushSync(() => setEditing(false));
            if (editButtonRef.current) editButtonRef.current.focus();
            else e.currentTarget.blur();
          }}
          aria-invalid={error ? true : undefined}
          aria-describedby="detail-memo-count"
        />
      ) : (
        <div className={styles.memoRead} role="group" aria-labelledby="detail-memo-label" onClick={onReadClick}>
          <button ref={editButtonRef} type="button" className={styles.memoEdit} onClick={startEditing}>
            {t.panel.memoEdit}
          </button>
          <div className={styles.memoText}>
            {parts.map((part, i) =>
              part.kind === "link" ? (
                <a key={i} className={styles.memoLink} href={part.href} target="_blank" rel="noopener noreferrer">
                  {part.text.slice(0, -1)}
                  {/* 印だけが次の行に行かないように、最後の1文字と印をつなげる */}
                  <span className={styles.memoLinkEnd}>
                    {part.text.slice(-1)}
                    <ExternalLinkIcon className={styles.memoLinkIcon} />
                  </span>
                  <span className={styles.srOnly}>{t.panel.newTab}</span>
                </a>
              ) : (
                <span key={i}>{part.text}</span>
              ),
            )}
          </div>
        </div>
      )}

      <div className={styles.memoFoot}>
        {error ? (
          <p className={styles.fieldError} role="alert">
            <AlertIcon />
            {errorText(t, error)}
          </p>
        ) : !showEditor && hasLinks ? (
          <p className={styles.memoHint}>{t.panel.memoLinkHint}</p>
        ) : (
          <span />
        )}
        {showEditor && (
          <span
            id="detail-memo-count"
            className={`${styles.counter} ${draft.length > DESCRIPTION_MAX ? styles.counterOver : ""}`}
          >
            {draft.length} / {DESCRIPTION_MAX}
          </span>
        )}
      </div>
    </>
  );
}
