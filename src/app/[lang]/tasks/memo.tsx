"use client";
// 詳細パネルのメモ(仕様書 F-22。デザイン v2 の MobileDetailLink.html)。PC のパネルもスマホの詳細も、この部品を使う。
// - ふだんは「読む表示」: 改行はそのまま、http:// と https:// はリンク(別のタブで開く)
// - 文字の部分(リンク以外)を押すと、今までの入力欄に切り替わる。入力欄から離れたら保存して、読む表示に戻る
// - 書いている途中も、打つ・貼り付けるのを止めて1秒たったら保存する(入力欄のまま)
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
  // 保存を頼む。保存できたら true(終わるまで次の保存を送らないために、終わりを待てる形で受け取る)
  onSave: (description: string | null) => Promise<boolean>;
};

// 打つ・貼り付けるのを止めてから保存するまでの時間
const AUTOSAVE_MS = 1000;

export function Memo({ description, onSave }: Props) {
  const { t } = useI18n();
  const [draft, setDraft] = useState(description ?? "");
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const editButtonRef = useRef<HTMLButtonElement>(null);
  // 最後に保存を頼んだ値(同じ保存を2回送らないため)
  const savedRef = useRef(description);
  useEffect(() => {
    savedRef.current = description; // 保存に失敗して元に戻ったときは、次の保存でもう一度送る
  }, [description]);
  // 書いている途中の自動保存のための値。画面を作り直さずに、いつでも最新を読めるよう ref に持つ
  const draftRef = useRef(draft);
  const onSaveRef = useRef(onSave);
  useEffect(() => {
    onSaveRef.current = onSave;
  });
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // 保存は1つずつ送る(前の保存の返事が後から届いて、新しい文が古い文で上書きされないように)
  const sendingRef = useRef(false);
  const queuedRef = useRef(false);

  // 入力欄を出す: 空のとき・エラーのとき・書き直しているとき
  const showEditor = editing || draft.trim() === "" || error !== null;
  const parts = showEditor ? [] : linkify(draft);
  const hasLinks = parts.some((p) => p.kind === "link");

  // 今の文を保存する。showError が false(書いている途中の自動保存)なら、文字数のエラーは出さずに保存だけ見送る。
  // 文に問題がなければ true(Esc で読む表示に戻ってよいか)
  function save(showError: boolean): boolean {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = null;
    const parsed = taskDescription.safeParse(draftRef.current);
    if (!parsed.success) {
      if (showError) setError(parsed.error.issues[0]?.message ?? "memoMax");
      return false;
    }
    if (showError) setError(null);
    if (sendingRef.current) queuedRef.current = true; // 送っている保存が終わってから、最新の文を送る
    else if (parsed.data !== savedRef.current) void send(parsed.data);
    return true;
  }

  async function send(value: string | null) {
    sendingRef.current = true;
    savedRef.current = value;
    await onSaveRef.current(value);
    sendingRef.current = false;
    if (queuedRef.current) {
      queuedRef.current = false;
      save(false);
    }
  }

  // 書いている途中の自動保存: 止めてから AUTOSAVE_MS 後に保存する
  function scheduleSave() {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => save(false), AUTOSAVE_MS);
  }

  // パネルが閉じる・別のタスクに移るなどで、入力欄から離れる前に消えたときも、待っている保存は送る
  const saveRef = useRef(save);
  useEffect(() => {
    saveRef.current = save;
  });
  useEffect(() => {
    return () => {
      if (timerRef.current) saveRef.current(false);
    };
  }, []);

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
            draftRef.current = e.target.value;
            setDraft(e.target.value);
            setError(null);
            scheduleSave();
          }}
          onBlur={() => {
            // 別のアプリに切り替えただけ(画面からフォーカスが外れた)なら、保存だけして入力欄のままにする
            const ok = save(true);
            if (ok && document.hasFocus()) setEditing(false);
          }}
          onKeyDown={(e) => {
            if (e.key !== "Escape" || e.nativeEvent.isComposing) return;
            // Esc: 書き直しを終える(パネルは閉じない)。読む表示に戻れたら「メモを書き直す」にフォーカスを戻す
            e.preventDefault();
            const ok = save(true);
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
