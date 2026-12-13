"use client";
// まとめて操作(仕様書 F-21)の部品。デザイン v2 の Bulk.html・BulkDelete.html・MobileBulk.html・MobileBulkMove.html。
// - SelectButton: 一覧の「選択」ボタン(PC は絞り込みタブの右、スマホは並び替えの左、検索結果は件数の右)
// - BulkBar: PC の操作バー(○件を選択中 / すべて選択 / リストに移動 / 削除 / キャンセル)
// - BulkTop / BulkDock: スマホの上部(キャンセル / ○件を選択 / すべて選択)と下部(リストに移動 / 削除)
// - Notice: 終わったあとのお知らせ(「3件を「仕事」に移動しました」)
// どのタスクを選んでいるか・移動や削除の処理は task-board.tsx が持つ
import {
  useEffect,
  useId,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type Ref,
} from "react";
import type { ListDTO } from "@/lib/list-types";
import { useI18n } from "@/i18n/client";
import { ChevronDownIcon, FolderIcon, SelectIcon, TrashIcon, TrayIcon } from "./icons";
import styles from "./bulk.module.css";

const colorStyle = (color: string) => ({ "--c": color }) as CSSProperties;

export function SelectButton({ buttonRef, onClick }: { buttonRef: Ref<HTMLButtonElement>; onClick: () => void }) {
  const { t } = useI18n();
  return (
    <button ref={buttonRef} type="button" className={styles.selectButton} onClick={onClick}>
      <SelectIcon />
      {t.bulk.select}
    </button>
  );
}

type Common = {
  count: number; // 選んでいる件数
  allPicked: boolean; // 見えているタスクを全部選んでいるか(「すべて選択」が「選択を解除」になる)
  canPickAll: boolean; // 選べるタスクが1件以上あるか
  onToggleAll: () => void;
  onCancel: () => void;
};

type Actions = {
  count: number;
  lists: ListDTO[];
  onMove: (listId: string | null) => void;
  onDelete: () => void;
};

// --- PC の操作バー(一覧の上) ---
export function BulkBar({ count, allPicked, canPickAll, onToggleAll, onCancel, lists, onMove, onDelete }: Common & Actions) {
  const { t } = useI18n();
  return (
    <div className={styles.bar} role="group" aria-label={t.bulk.toolbar}>
      <span className={styles.count} role="status">
        {t.bulk.countPc(count)}
      </span>
      <button type="button" className={styles.linkButton} disabled={!canPickAll} onClick={onToggleAll}>
        {allPicked ? t.bulk.deselectAll : t.bulk.selectAll}
      </button>
      <span className={styles.spacer} />
      <MoveMenu count={count} lists={lists} onMove={onMove} />
      <button type="button" className={styles.deleteButton} disabled={count === 0} onClick={onDelete}>
        <TrashIcon />
        {t.common.delete}
      </button>
      <button type="button" className={styles.cancelButton} onClick={onCancel}>
        {t.common.cancel}
      </button>
    </div>
  );
}

// PC の「リストに移動」のメニュー。キーボードは並び替えのメニューと同じ
// (↑↓ で移動、Home / End、Enter・Space で選ぶ、Esc で閉じてボタンへ戻る、Tab や外を押すと閉じる)
function MoveMenu({ count, lists, onMove }: Omit<Actions, "onDelete">) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuId = useId();

  useEffect(() => {
    if (!open) return;
    menuRef.current?.querySelector<HTMLElement>("[role=menuitem]")?.focus();
    const onPointerDown = (e: PointerEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [open]);

  // 選んでいるタスクが0件になったら閉じる
  if (open && count === 0) setOpen(false);

  function close(returnFocus = true) {
    setOpen(false);
    if (returnFocus) buttonRef.current?.focus();
  }

  function choose(listId: string | null) {
    setOpen(false);
    onMove(listId);
  }

  function onMenuKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    const items = [...(menuRef.current?.querySelectorAll<HTMLElement>("[role=menuitem]") ?? [])];
    const index = items.indexOf(document.activeElement as HTMLElement);
    let next: number | null = null;
    if (e.key === "ArrowDown") next = index + 1;
    else if (e.key === "ArrowUp") next = index - 1;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = items.length - 1;
    else if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation(); // 選択モードの Esc(やめる)まで届かないように
      close();
      return;
    } else if (e.key === "Tab") {
      close(false);
      return;
    }
    if (next !== null) {
      e.preventDefault();
      items[(next + items.length) % items.length]?.focus();
    }
  }

  return (
    <div className={styles.moveWrap} ref={wrapRef}>
      <button
        ref={buttonRef}
        type="button"
        className={styles.moveButton}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        disabled={count === 0}
        onClick={() => setOpen((v) => !v)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            setOpen(true);
          }
        }}
      >
        <FolderIcon size={16} />
        {t.bulk.move}
        <ChevronDownIcon className={styles.chevron} />
      </button>
      {open && (
        <div className={styles.menu} id={menuId} role="menu" aria-label={t.bulk.moveMenu} ref={menuRef} onKeyDown={onMenuKeyDown}>
          <p className={styles.menuHead} aria-hidden="true">
            {t.bulk.moveHeading(count)}
          </p>
          {lists.map((list) => (
            <button key={list.id} type="button" role="menuitem" className={styles.menuItem} onClick={() => choose(list.id)}>
              <i className={styles.swatch} style={colorStyle(list.color)} aria-hidden="true" />
              <span className={styles.itemName}>{list.name}</span>
            </button>
          ))}
          {lists.length > 0 && <div className={styles.menuRule} role="separator" />}
          <button type="button" role="menuitem" className={`${styles.menuItem} ${styles.otherItem}`} onClick={() => choose(null)}>
            <TrayIcon size={16} />
            <span className={styles.itemName}>{t.common.other}</span>
          </button>
        </div>
      )}
    </div>
  );
}

// --- スマホの上部(上部バーの代わり) ---
export function BulkTop({ count, allPicked, canPickAll, onToggleAll, onCancel }: Common) {
  const { t } = useI18n();
  return (
    <header className={styles.top}>
      <button type="button" className={styles.topButton} onClick={onCancel}>
        {t.common.cancel}
      </button>
      <span className={styles.topTitle} role="status">
        {t.bulk.countSp(count)}
      </span>
      <button
        type="button"
        className={`${styles.topButton} ${styles.topAccent}`}
        disabled={!canPickAll}
        onClick={onToggleAll}
      >
        {allPicked ? t.bulk.deselectAll : t.bulk.selectAll}
      </button>
    </header>
  );
}

// --- スマホの下部(追加バーの代わり)と、移動先を選ぶシート ---
export function BulkDock({ count, lists, onMove, onDelete }: Actions) {
  const { t } = useI18n();
  const [sheetOpen, setSheetOpen] = useState(false);
  const moveRef = useRef<HTMLButtonElement>(null);
  if (sheetOpen && count === 0) setSheetOpen(false);
  return (
    <>
      <div className={styles.dock} role="group" aria-label={t.bulk.toolbar}>
        <button
          ref={moveRef}
          type="button"
          className={styles.dockMove}
          aria-haspopup="dialog"
          disabled={count === 0}
          onClick={() => setSheetOpen(true)}
        >
          <FolderIcon size={18} />
          {t.bulk.move}
        </button>
        <button type="button" className={styles.dockDelete} disabled={count === 0} onClick={onDelete}>
          <TrashIcon size={18} />
          {t.common.delete}
        </button>
      </div>
      {sheetOpen && (
        <MoveSheet
          count={count}
          lists={lists}
          onClose={() => {
            setSheetOpen(false);
            moveRef.current?.focus();
          }}
          onMove={(listId) => {
            setSheetOpen(false);
            onMove(listId);
          }}
        />
      )}
    </>
  );
}

// 下から出るシート。<dialog> の showModal() で開くので、背景は操作できず、Esc や外側を押すと閉じる
function MoveSheet({
  count,
  lists,
  onClose,
  onMove,
}: {
  count: number;
  lists: ListDTO[];
  onClose: () => void;
  onMove: (listId: string | null) => void;
}) {
  const { t } = useI18n();
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  return (
    <dialog
      ref={ref}
      className={styles.sheet}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className={styles.sheetBox}>
        <div className={styles.grabber} aria-hidden="true" />
        <h2 id={titleId} className={styles.sheetTitle}>
          {t.bulk.moveSheetTitle(count)}
        </h2>
        <div className={styles.sheetItems}>
          {lists.map((list) => (
            <button key={list.id} type="button" className={styles.sheetItem} onClick={() => onMove(list.id)}>
              <i className={styles.sheetSwatch} style={colorStyle(list.color)} aria-hidden="true" />
              <span className={styles.itemName}>{list.name}</span>
            </button>
          ))}
          {lists.length > 0 && <div className={styles.sheetRule} />}
          <button type="button" className={`${styles.sheetItem} ${styles.otherItem}`} onClick={() => onMove(null)}>
            <TrayIcon size={18} />
            <span className={styles.itemName}>{t.common.other}</span>
          </button>
        </div>
        <button type="button" className={styles.sheetCancel} onClick={onClose}>
          {t.common.cancel}
        </button>
      </div>
    </dialog>
  );
}

// --- 終わったあとのお知らせ。5秒で消える。読み上げでも伝える ---
const NOTICE_MS = 5000;

export function Notice({ notice, onDone }: { notice: { id: number; text: string } | null; onDone: () => void }) {
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(onDone, NOTICE_MS);
    return () => window.clearTimeout(timer);
  }, [notice, onDone]);

  // 読み上げの場所(role="status")は、いつも置いておく(中身が変わったときに読まれる)
  return (
    <div className={styles.noticeRegion} role="status">
      {notice && (
        <p key={notice.id} className={styles.notice}>
          {notice.text}
        </p>
      )}
    </div>
  );
}

// 選択中の案内(PC: 操作バーの下の1行。スマホ: 小さなビューの名前と1行。MobileBulk.html)
export function BulkHint({ viewName }: { viewName?: string }) {
  const { t } = useI18n();
  return (
    <div className={styles.hint}>
      {viewName && <p className={styles.hintView}>{viewName}</p>}
      <p className={styles.hintText}>
        <span className={styles.hintPc}>{t.bulk.hintPc}</span>
        <span className={styles.hintSp}>{t.bulk.hintSp}</span>
      </p>
    </div>
  );
}
