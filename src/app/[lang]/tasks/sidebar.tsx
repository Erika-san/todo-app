"use client";
// サイドバー(PC は左に常に表示、スマホは ☰ で開くメニューの中身)。
// 今日・すべて・リスト一覧・その他(それぞれ未完了数)と、リストの追加・名前変更・色・削除(仕様書 F-10)。
// 「その他」(どのリストにも入っていないタスク)はリストではないので、いつもリスト欄の一番下に置き、「…」メニューは付けない。
// 下には「設定」とアカウント(名前・メール)。ログアウトは設定の中にある
import { useEffect, useId, useRef, useState, type CSSProperties, type FormEvent, type KeyboardEvent, type MouseEvent } from "react";
import { LIST_COLORS, type ListDTO } from "@/lib/list-types";
import { isDuplicateListName, listName, DUPLICATE_LIST_NAME } from "@/lib/validation/list";
import { sameView, viewSearch, type View } from "@/lib/views";
import { useI18n } from "@/i18n/client";
import { errorText } from "@/i18n/messages";
import { ConfirmDialog } from "./confirm-dialog";
import { AlertIcon, CheckIcon, CloseIcon, DotsIcon, GearIcon, ListLinesIcon, PencilIcon, PlusIcon, SunIcon, TrashIcon, TrayIcon } from "./icons";
import styles from "./sidebar.module.css";

type Props = {
  variant: "sidebar" | "drawer";
  user: { name: string; email: string };
  lists: ListDTO[];
  counts: { today: number | null; all: number; other: number; byList: Map<string, number> };
  taskCountInList: (listId: string) => number;
  view: View | null; // 今いるビュー(検索中は null で、どの項目にも印を付けない)
  onNavigate: (view: View) => void;
  onClose?: () => void; // スマホのメニューを閉じる
  onCreateList: (name: string) => Promise<string | null>; // 失敗したらエラー文言を返す
  onUpdateList: (id: string, patch: { name?: string; color?: string }) => Promise<string | null>;
  onDeleteList: (list: ListDTO) => void;
  onOpenSettings: () => void;
};

// リスト名のチェック(画面側)。だめならエラーのキー(表示するときに今の言語の文に直す)
function checkName(raw: string, lists: ListDTO[], exceptId?: string): { name: string } | { error: string } {
  const parsed = listName.safeParse(raw);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "listNameRequired" };
  if (isDuplicateListName(parsed.data, lists, exceptId)) return { error: DUPLICATE_LIST_NAME };
  return { name: parsed.data };
}

const colorStyle = (color: string) => ({ "--c": color }) as CSSProperties;

export function Sidebar(props: Props) {
  const { variant, user, lists, counts, view, onNavigate, onClose } = props;
  const { t } = useI18n();
  const [adding, setAdding] = useState(false);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [menuId, setMenuId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<ListDTO | null>(null);
  const displayName = user.name || user.email;

  // リンクは普通の <a>(新しいタブでも開ける)。ふつうに押したときはページを読み直さずにビューを切り替える
  function link(target: View) {
    return {
      href: `/tasks${viewSearch(target)}`,
      "aria-current": view && sameView(view, target) ? ("page" as const) : undefined,
      onClick: (e: MouseEvent<HTMLAnchorElement>) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
        e.preventDefault();
        onNavigate(target);
      },
    };
  }

  return (
    <nav className={`${styles.nav} ${variant === "drawer" ? styles.drawer : ""}`} aria-label={t.nav.mainMenu}>
      <div className={styles.brandRow}>
        <div className={styles.brand}>
          <div className={styles.logoSm}>
            <CheckIcon size={16} strokeWidth={2.5} />
          </div>
          <span className={styles.brandName}>{t.appName}</span>
        </div>
        {onClose && (
          <button type="button" className={styles.iconBtn} aria-label={t.nav.closeMenu} onClick={onClose}>
            <CloseIcon size={20} />
          </button>
        )}
      </div>

      <div className={styles.scroll}>
        <ul className={styles.items}>
          <li>
            <a className={styles.navItem} {...link({ kind: "today" })}>
              <SunIcon className={styles.navIcon} />
              <span className={styles.label}>{t.common.today}</span>
              {counts.today !== null && <span className={styles.count}>{counts.today}</span>}
            </a>
          </li>
          <li>
            <a className={styles.navItem} {...link({ kind: "all" })}>
              <ListLinesIcon className={styles.navIcon} />
              <span className={styles.label}>{t.common.all}</span>
              <span className={styles.count}>{counts.all}</span>
            </a>
          </li>
        </ul>

        <h2 className={styles.groupLabel} id={`${variant}-lists`}>
          {t.nav.lists}
        </h2>
        <ul className={styles.items} aria-labelledby={`${variant}-lists`}>
          {lists.map((l) =>
            renamingId === l.id ? (
              <li key={l.id}>
                <NameForm
                  initial={l.name}
                  label={t.nav.renameLabel(l.name)}
                  color={l.color}
                  validate={(raw) => checkName(raw, lists, l.id)}
                  onSubmit={async (name) => {
                    if (name === l.name) return null;
                    return props.onUpdateList(l.id, { name });
                  }}
                  onDone={() => setRenamingId(null)}
                />
              </li>
            ) : (
              <li key={l.id} className={`${styles.row} ${menuId === l.id ? styles.rowMenuOpen : ""}`}>
                <a className={styles.navItem} {...link({ kind: "list", listId: l.id })}>
                  <span className={styles.listDot} style={colorStyle(l.color)} aria-hidden="true" />
                  <span className={styles.label}>{l.name}</span>
                  <span className={styles.count}>{counts.byList.get(l.id) ?? 0}</span>
                </a>
                <ListMenu
                  list={l}
                  open={menuId === l.id}
                  onOpenChange={(open) => setMenuId(open ? l.id : null)}
                  onRename={() => setRenamingId(l.id)}
                  onColor={(color) => void props.onUpdateList(l.id, { color })}
                  onDelete={() => setDeleting(l)}
                />
              </li>
            ),
          )}
          <li>
            <a className={styles.navItem} {...link({ kind: "other" })}>
              <TrayIcon className={styles.navIcon} />
              <span className={styles.label}>{t.common.other}</span>
              <span className={styles.count}>{counts.other}</span>
            </a>
          </li>
          <li>
            {adding ? (
              <NameForm
                initial=""
                label={t.nav.newListName}
                placeholder={t.nav.listNamePlaceholder}
                validate={(raw) => checkName(raw, lists)}
                onSubmit={props.onCreateList}
                onDone={() => setAdding(false)}
              />
            ) : (
              <button type="button" className={`${styles.navItem} ${styles.muted}`} onClick={() => setAdding(true)}>
                <PlusIcon className={styles.navIcon} />
                <span className={styles.label}>{t.nav.addList}</span>
              </button>
            )}
          </li>
        </ul>
      </div>

      <div className={styles.bottom}>
        <button type="button" className={`${styles.navItem} ${styles.settingsItem}`} onClick={props.onOpenSettings}>
          <GearIcon className={styles.navIcon} />
          <span className={styles.label}>{t.nav.settings}</span>
        </button>
        <div className={styles.account}>
          <div className={styles.avatar} aria-hidden="true">
            {displayName.slice(0, 1).toUpperCase()}
          </div>
          <div className={styles.who}>
            <div className={styles.name}>{displayName}</div>
            {user.name && <div className={styles.mail}>{user.email}</div>}
          </div>
        </div>
      </div>

      {deleting && (
        <ConfirmDialog
          title={t.nav.deleteListTitle}
          message={t.nav.deleteListMessage(deleting.name, props.taskCountInList(deleting.id))}
          onCancel={() => setDeleting(null)}
          onConfirm={() => {
            setDeleting(null);
            props.onDeleteList(deleting);
          }}
        />
      )}
    </nav>
  );
}

// リスト名の入力欄(追加と名前変更で使う)。Enter で保存、Esc でやめる
function NameForm({
  initial,
  label,
  placeholder,
  color,
  validate,
  onSubmit,
  onDone,
}: {
  initial: string;
  label: string;
  placeholder?: string;
  color?: string;
  validate: (raw: string) => { name: string } | { error: string };
  onSubmit: (name: string) => Promise<string | null>;
  onDone: () => void;
}) {
  const { t } = useI18n();
  const [value, setValue] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const errorId = useId();

  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
  }, []);

  async function submit(e?: FormEvent) {
    e?.preventDefault();
    if (saving) return;
    const checked = validate(value);
    if ("error" in checked) {
      setError(checked.error);
      inputRef.current?.focus();
      return;
    }
    setSaving(true);
    const failed = await onSubmit(checked.name);
    setSaving(false);
    if (failed) {
      setError(failed);
      inputRef.current?.focus();
    } else {
      onDone();
    }
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Escape" && !e.nativeEvent.isComposing) {
      e.preventDefault();
      e.stopPropagation(); // スマホのメニュー(dialog)まで閉じないように
      onDone();
    }
  }

  return (
    <form className={styles.nameForm} onSubmit={submit} noValidate>
      <div className={`${styles.nameField} ${error ? styles.nameFieldError : ""}`}>
        {color ? (
          <span className={styles.listDot} style={colorStyle(color)} aria-hidden="true" />
        ) : (
          <PlusIcon className={styles.navIcon} />
        )}
        <input
          ref={inputRef}
          className={styles.nameInput}
          aria-label={label}
          placeholder={placeholder}
          value={value}
          autoComplete="off"
          enterKeyHint="done"
          disabled={saving}
          onChange={(e) => {
            setValue(e.target.value);
            setError(null);
          }}
          onKeyDown={onKeyDown}
          onBlur={() => {
            // 何も変えずに欄から離れたら閉じる(入力途中の名前は消さずに残す)
            if (!saving && value.trim() === initial) onDone();
          }}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
        />
      </div>
      {saving && (
        <p className={styles.nameSaving} role="status">
          {initial ? t.nav.saving : t.nav.creating}
        </p>
      )}
      {error && (
        <p className={styles.nameError} id={errorId} role="alert">
          <AlertIcon />
          {errorText(t, error)}
        </p>
      )}
    </form>
  );
}

// 各リストの「…」メニュー: 名前を変更 / 色 / 削除
function ListMenu({
  list,
  open,
  onOpenChange,
  onRename,
  onColor,
  onDelete,
}: {
  list: ListDTO;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onRename: () => void;
  onColor: (color: string) => void;
  onDelete: () => void;
}) {
  const { t } = useI18n();
  const wrapRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuId = `list-menu-${list.id}`;

  // 開いたら最初の項目にフォーカス。メニューの外を押したら閉じる
  useEffect(() => {
    if (!open) return;
    menuRef.current?.querySelector<HTMLElement>("[role^=menuitem]")?.focus();
    const onPointerDown = (e: PointerEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) onOpenChange(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [open, onOpenChange]);

  function close(returnFocus = true) {
    onOpenChange(false);
    if (returnFocus) buttonRef.current?.focus();
  }

  // ↑↓ で項目を移動、Esc で閉じる、Tab でメニューから出たら閉じる
  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    const items = [...(menuRef.current?.querySelectorAll<HTMLElement>("[role^=menuitem]") ?? [])];
    const index = items.indexOf(document.activeElement as HTMLElement);
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const next = e.key === "ArrowDown" ? index + 1 : index - 1;
      items[(next + items.length) % items.length]?.focus();
    } else if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      close();
    } else if (e.key === "Tab") {
      close(false);
    }
  }

  return (
    <div className={styles.menuWrap} ref={wrapRef}>
      <button
        ref={buttonRef}
        type="button"
        className={styles.more}
        aria-label={t.nav.listMenu(list.name)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => onOpenChange(!open)}
      >
        <DotsIcon />
      </button>
      {open && (
        <div className={styles.menu} id={menuId} role="menu" aria-label={t.nav.listMenu(list.name)} ref={menuRef} onKeyDown={onKeyDown}>
          <button
            type="button"
            role="menuitem"
            className={styles.menuItem}
            onClick={() => {
              close(false);
              onRename();
            }}
          >
            <PencilIcon />
            {t.nav.rename}
          </button>
          <div className={styles.menuColors} role="group" aria-label={t.nav.color}>
            {LIST_COLORS.map((c) => (
              <button
                key={c.value}
                type="button"
                role="menuitemradio"
                aria-checked={list.color === c.value}
                aria-label={t.colors[c.name]}
                title={t.colors[c.name]}
                className={styles.colorBtn}
                style={colorStyle(c.value)}
                onClick={() => {
                  if (list.color !== c.value) onColor(c.value);
                }}
              >
                {list.color === c.value && <CheckIcon size={12} strokeWidth={3} />}
              </button>
            ))}
          </div>
          <button
            type="button"
            role="menuitem"
            className={`${styles.menuItem} ${styles.menuDanger}`}
            onClick={() => {
              close(false);
              onDelete();
            }}
          >
            <TrashIcon />
            {t.common.delete}
          </button>
        </div>
      )}
    </div>
  );
}
