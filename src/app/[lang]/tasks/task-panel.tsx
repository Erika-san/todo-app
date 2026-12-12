"use client";
// S-04 詳細パネル。PC は右側、スマホ(768px 未満)は全画面。
// タイトルとメモは入力欄から離れたら自動保存、期限・優先度・完了は押したらすぐ保存する(仕様書 第5章)
import { useState, type CSSProperties } from "react";
import type { TaskDTO, TaskPriority, TaskStatus } from "@/lib/task-types";
import type { ListDTO } from "@/lib/list-types";
import { DESCRIPTION_MAX, taskDescription, taskTitle } from "@/lib/validation/task";
import { addDays, dueWithWeekday, isOverdue, localMonthDay } from "@/lib/dates";
import { useI18n } from "@/i18n/client";
import { errorText } from "@/i18n/messages";
import { AlertIcon, BackIcon, CalendarIcon, CheckIcon, ChevronDownIcon, CloseIcon, FlagIcon, FolderIcon, MemoIcon, TrashIcon } from "./icons";
import { ConfirmDialog } from "./confirm-dialog";
import styles from "./task-panel.module.css";

// 詳細パネルから変えられる項目
export type TaskPatch = Partial<{
  title: string;
  description: string | null;
  dueDate: string | null;
  priority: TaskPriority;
  status: TaskStatus;
  listId: string | null;
}>;

type Props = {
  task: TaskDTO;
  lists: ListDTO[];
  backLabel: string; // スマホの「‹ 今日」など、閉じると戻る先のビューの名前
  today: string | null;
  saved: boolean;
  error: string | null; // 表示する文(今の言語に直したもの)
  onUpdate: (patch: TaskPatch) => Promise<boolean>;
  onDelete: () => void;
  onClose: () => void;
};

const PRIORITIES: TaskPriority[] = ["high", "medium", "low"];

export function TaskPanel({ task, lists, backLabel, today, saved, error, onUpdate, onDelete, onClose }: Props) {
  const { lang, t } = useI18n();
  // 入力中の文字(保存するまでは画面の中だけ)。別のタスクを開くとパネルごと作り直される(key)
  const [titleDraft, setTitleDraft] = useState(task.title);
  const [titleError, setTitleError] = useState<string | null>(null);
  const [memoDraft, setMemoDraft] = useState(task.description ?? "");
  const [memoError, setMemoError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);

  const isDone = task.status === "done";
  const overdue = today !== null && isOverdue(task, today);
  const list = task.listId ? lists.find((l) => l.id === task.listId) : undefined;

  function saveTitle() {
    const parsed = taskTitle.safeParse(titleDraft);
    if (!parsed.success) {
      setTitleError(parsed.error.issues[0]?.message ?? "titleRequired");
      return;
    }
    setTitleError(null);
    setTitleDraft(parsed.data);
    if (parsed.data !== task.title) void onUpdate({ title: parsed.data });
  }

  function saveMemo() {
    const parsed = taskDescription.safeParse(memoDraft);
    if (!parsed.success) {
      setMemoError(parsed.error.issues[0]?.message ?? "memoMax");
      return;
    }
    setMemoError(null);
    if (parsed.data !== task.description) void onUpdate({ description: parsed.data });
  }

  function setDue(value: string | null) {
    if (value !== task.dueDate) void onUpdate({ dueDate: value });
  }

  const memoLength = memoDraft.length;
  const status = saved ? (
    <span className={styles.saved} role="status">
      <CheckIcon size={14} />
      {t.panel.saved}
    </span>
  ) : (
    <span role="status" />
  );

  return (
    <aside className={styles.panel} aria-label={t.panel.label}>
      {/* 上部: PC は入っているリストの名前と ×、スマホは「‹ 今日」などで閉じる */}
      <div className={styles.head}>
        <span className={styles.crumb}>
          {list ? <i className={styles.swatch} style={{ "--c": list.color } as CSSProperties} /> : null}
          {list?.name ?? t.common.other}
        </span>
        <button type="button" className={styles.back} onClick={onClose}>
          <BackIcon />
          {backLabel}
        </button>
        <span className={styles.mobileStatus}>{status}</span>
        <button type="button" className={styles.close} aria-label={t.common.close} onClick={onClose}>
          <CloseIcon />
        </button>
      </div>

      <div className={styles.body}>
        <div className={styles.titleWrap}>
          <button
            type="button"
            className={`${styles.check} ${isDone ? styles.checkDone : ""} ${task.priority === "high" && !isDone ? styles.checkHigh : ""}`}
            aria-label={isDone ? t.panel.markTodo : t.panel.markDone}
            aria-pressed={isDone}
            onClick={() => void onUpdate({ status: isDone ? "todo" : "done" })}
          >
            <CheckIcon size={13} strokeWidth={3} />
          </button>
          <div className={styles.titleField}>
            <label className={styles.srOnly} htmlFor="detail-title">{t.panel.title}</label>
            <input
              id="detail-title"
              className={`${styles.titleInput} ${isDone ? styles.titleDone : ""}`}
              value={titleDraft}
              autoComplete="off"
              enterKeyHint="done"
              onChange={(e) => {
                setTitleDraft(e.target.value);
                setTitleError(null);
              }}
              onBlur={saveTitle}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.nativeEvent.isComposing) e.currentTarget.blur();
              }}
              aria-invalid={titleError ? true : undefined}
              aria-describedby={titleError ? "detail-title-err" : undefined}
            />
            {titleError && (
              <p className={styles.fieldError} id="detail-title-err" role="alert">
                <AlertIcon />
                {errorText(t, titleError)}
              </p>
            )}
          </div>
        </div>

        <dl className={styles.props}>
          {/* 期限 */}
          <dt>
            <CalendarIcon size={18} className={styles.propIcon} />
            {t.panel.due}
          </dt>
          <dd>
            <div className={styles.dueRow}>
              <label className={styles.srOnly} htmlFor="detail-due">{t.panel.dueDate}</label>
              <input
                id="detail-due"
                type="date"
                className={`${styles.dateInput} ${overdue ? styles.dateOverdue : ""}`}
                value={task.dueDate ?? ""}
                onChange={(e) => setDue(e.target.value || null)}
              />
              <div className={styles.seg} role="group" aria-label={t.panel.dueQuick}>
                <button type="button" disabled={!today} aria-pressed={today !== null && task.dueDate === today} onClick={() => today && setDue(today)}>
                  {t.common.today}
                </button>
                <button type="button" disabled={!today} aria-pressed={today !== null && task.dueDate === addDays(today, 1)} onClick={() => today && setDue(addDays(today, 1))}>
                  {t.panel.tomorrow}
                </button>
                <button type="button" aria-pressed={task.dueDate === null} onClick={() => setDue(null)}>
                  {t.panel.none}
                </button>
              </div>
            </div>
            {task.dueDate && (
              <p className={`${styles.dueText} ${overdue ? styles.dueTextOverdue : ""}`}>
                {dueWithWeekday(task.dueDate, lang)}
                {overdue && t.panel.overdue}
              </p>
            )}
          </dd>

          {/* 優先度 */}
          <dt>
            <FlagIcon size={18} className={styles.propIcon} />
            {t.panel.priority}
          </dt>
          <dd>
            <div className={`${styles.seg} ${styles.prio}`} role="group" aria-label={t.panel.priority}>
              {PRIORITIES.map((p) => (
                <button
                  key={p}
                  type="button"
                  className={p === "high" ? styles.high : undefined}
                  aria-pressed={task.priority === p}
                  onClick={() => task.priority !== p && void onUpdate({ priority: p })}
                >
                  {t.panel.priorities[p]}
                </button>
              ))}
            </div>
          </dd>

          {/* リスト(どれか1つのリストか「その他」) */}
          <dt>
            <FolderIcon size={18} className={styles.propIcon} />
            <label htmlFor="detail-list">{t.panel.list}</label>
          </dt>
          <dd>
            <div className={styles.selectWrap}>
              {list ? (
                <i className={styles.swatch} style={{ "--c": list.color } as CSSProperties} aria-hidden="true" />
              ) : null}
              <select
                id="detail-list"
                className={`${styles.select} ${list ? styles.selectHasSwatch : ""}`}
                value={task.listId ?? ""}
                onChange={(e) => void onUpdate({ listId: e.target.value || null })}
              >
                {lists.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name}
                  </option>
                ))}
                {/* 「その他」はサイドバーと同じく一番下 */}
                <option value="">{t.common.other}</option>
              </select>
              <ChevronDownIcon className={styles.selectChevron} />
            </div>
          </dd>
        </dl>

        {/* メモ */}
        <label className={styles.memoLabel} htmlFor="detail-memo">
          <MemoIcon size={16} className={styles.propIcon} />
          {t.panel.memo}
        </label>
        <textarea
          id="detail-memo"
          className={styles.memo}
          rows={6}
          value={memoDraft}
          onChange={(e) => {
            setMemoDraft(e.target.value);
            setMemoError(null);
          }}
          onBlur={saveMemo}
          aria-invalid={memoError ? true : undefined}
          aria-describedby="detail-memo-count"
        />
        <div className={styles.memoFoot}>
          {memoError ? (
            <p className={styles.fieldError} role="alert">
              <AlertIcon />
              {errorText(t, memoError)}
            </p>
          ) : (
            <span />
          )}
          <span
            id="detail-memo-count"
            className={`${styles.counter} ${memoLength > DESCRIPTION_MAX ? styles.counterOver : ""}`}
          >
            {memoLength} / {DESCRIPTION_MAX}
          </span>
        </div>

        {error && (
          <p className={styles.saveError} role="alert">
            <AlertIcon />
            {error}
          </p>
        )}
      </div>

      <div className={styles.foot}>
        <span className={styles.footInfo}>
          <span className={styles.pcStatus}>{status}</span>
          {today !== null && <span>{t.panel.created(localMonthDay(task.createdAt, lang))}</span>}
        </span>
        <button type="button" className={styles.delete} onClick={() => setConfirming(true)}>
          <TrashIcon />
          {t.common.delete}
        </button>
      </div>

      {confirming && (
        <ConfirmDialog
          title={t.panel.deleteTitle}
          message={t.panel.deleteMessage(task.title)}
          onCancel={() => setConfirming(false)}
          onConfirm={() => {
            setConfirming(false);
            onDelete();
          }}
        />
      )}
    </aside>
  );
}
