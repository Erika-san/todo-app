"use client";

// 並び替えのボタンとメニュー(仕様書 F-14)。締切日順 / 作成日順 の2つから選ぶ。
// キーボード: ボタンで Enter・Space・↓ を押すと開いて、今選んでいる項目へ移る。
// ↑↓ で移動(端まで行くと反対側へ)、Home / End で最初 / 最後、Enter・Space で選ぶ、
// Esc で閉じてボタンへ戻る、Tab やメニューの外を押しても閉じる
import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { useI18n } from "@/i18n/client";
import { SORTS } from "@/lib/sort";
import type { SortKey } from "@/lib/task-types";
import { CheckIcon, ChevronDownIcon, SortIcon } from "./icons";
import styles from "./sort-menu.module.css";

export function SortMenu({ sort, onChange }: { sort: SortKey; onChange: (sort: SortKey) => void }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuId = useId();

  // 開いたら今選んでいる項目にフォーカス。メニューの外を押したら閉じる
  useEffect(() => {
    if (!open) return;
    menuRef.current?.querySelector<HTMLElement>("[aria-checked=true]")?.focus();
    const onPointerDown = (e: PointerEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [open]);

  function close(returnFocus = true) {
    setOpen(false);
    if (returnFocus) buttonRef.current?.focus();
  }

  function choose(next: SortKey) {
    close();
    if (next !== sort) onChange(next);
  }

  function onButtonKeyDown(e: KeyboardEvent<HTMLButtonElement>) {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      setOpen(true);
    }
  }

  function onMenuKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    const items = [...(menuRef.current?.querySelectorAll<HTMLElement>("[role=menuitemradio]") ?? [])];
    const index = items.indexOf(document.activeElement as HTMLElement);
    let next: number | null = null;
    if (e.key === "ArrowDown") next = index + 1;
    else if (e.key === "ArrowUp") next = index - 1;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = items.length - 1;
    else if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation(); // 詳細パネルの Esc(閉じる)まで届かないように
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
    <div className={styles.wrap} ref={wrapRef}>
      <button
        ref={buttonRef}
        type="button"
        className={styles.button}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => setOpen((v) => !v)}
        onKeyDown={onButtonKeyDown}
      >
        <SortIcon />
        <span>{t.board.sort.button(t.board.sort[sort].name)}</span>
        <ChevronDownIcon className={styles.chevron} />
      </button>
      {open && (
        <div className={styles.menu} id={menuId} role="menu" aria-label={t.board.sort.menu} ref={menuRef} onKeyDown={onMenuKeyDown}>
          {SORTS.map((key) => (
            <button
              key={key}
              type="button"
              role="menuitemradio"
              aria-checked={key === sort}
              className={styles.item}
              onClick={() => choose(key)}
            >
              <span className={styles.check}>{key === sort && <CheckIcon size={16} />}</span>
              <span className={styles.text}>
                <span className={styles.name}>{t.board.sort[key].name}</span>
                <span className={styles.hint}>{t.board.sort[key].hint}</span>
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
