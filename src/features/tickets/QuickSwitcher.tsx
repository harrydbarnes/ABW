import { matchesFor, taskId } from "../../lib/wrikePerformance";
import { useEffect, useRef, useState } from "react";

export interface QuickSwitchItem {
  id: string;
  label: string;
  details: string;
  kind: "Open tab" | "Favourite" | "Recent ticket" | "File" | "Workspace";
  count?: number;
  remove?: () => void;
  activate: () => void;
  openNew?: () => void;
}

export default function QuickSwitcher({ items, onClose, onSave, onReady, onTask }: {
  onReady: () => void;
  onSave: (name: string) => void;
  onTask: (id: string, duplicate: boolean) => void;
  items: QuickSwitchItem[];
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [cursor, setCursor] = useState(0);
  const [saving, setSaving] = useState(false);
  const [groups, setGroups] = useState(false);
  const [error, setError] = useState("");
  const [confirm, setConfirm] = useState("");
  const id = query.trim().match(/^#?(\d+)$/)?.[1] ?? taskId(query.trim());
  const results = matchesFor(groups ? items.filter(item => item.kind === "Workspace") : items, query);
  if (id && !groups) {
    results.unshift({
      id: "task:" + id, kind: "Open tab", label: "Go to task #" + id, details: "",
      activate: () => onTask(id, false), openNew: () => onTask(id, true),
    });
  }
  function reset() {
    setQuery("");
    setCursor(0);
    setError("");
    setConfirm("");
    searchInput.current?.focus();
  }
  function save() {
    if (!query.trim()) return setError("Enter a workspace name.");
    try {
      onSave(query.trim());
      reset();
      setSaving(false);
      setGroups(true);
    } catch (err) { setError(String(err)); }
  }
  const index = Math.min(cursor, results.length - 1);

  useEffect(() => {
    dialog.current?.showModal();
    onReady();
    searchInput.current?.focus();
  }, []);

  useEffect(() => {
    if (index >= 0) dialog.current?.querySelector(`[data-result-index="${index}"]`)
      ?.scrollIntoView({ block: "nearest" });
  }, [index, query]);

  return (
    <dialog
      ref={dialog}
      className="quick-switch"
      aria-labelledby="quick-switch-title"
      onCancel={(event) => { event.preventDefault(); onClose(); }}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          onClose();
        }
      }}
    >
      <header>
        <h2 id="quick-switch-title">{saving ? "Save tab group" : groups ? "Workspaces" : "Quick switch"}</h2>
        <button onClick={() => { reset(); setSaving(false); setGroups(!groups); }}>{groups ? "Search all" : "Workspaces"}</button>
        <button type="button" onClick={onClose} aria-label="Close quick switch">×</button>
      </header>
      <input
        ref={searchInput}
        aria-label={saving ? "Workspace name" : "Search tabs, tickets and files"}
        placeholder={saving ? "Name this group" : groups ? "Find a saved workspace" : "Search tabs, tickets and files or paste a task ID"}
        maxLength={saving ? 60 : undefined}
        value={query}
        onChange={(event) => { setQuery(event.target.value); setCursor(0); }}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing) return;
          if (saving) {
            if (event.key === "Enter") { event.preventDefault(); save(); }
            return;
          }
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            setCursor(Math.max(0, Math.min(index + (event.key === "ArrowDown" ? 1 : -1), results.length - 1)));
          } else if (event.key === "Enter" && index >= 0) {
            event.preventDefault();
            const item = results[index];
            (event.shiftKey && item.openNew ? item.openNew : item.activate)();
          }
        }}
      />
      {error && <p role="alert">{error}</p>}
      {saving ? <p>Save current Wrike tabs and split view on this device. Sign-in and external pages are excluded.</p> : <>
      <ul>
        {results.map((item, i) => (
          <li key={item.id} data-result-index={i} className={i === index ? "current" : undefined}>
            <button type="button" onClick={item.activate}>
              <span>{item.label}</span><small>{item.kind}{item.count ? " · " + item.count + " tabs" : ""}</small>
            </button>
            {item.remove && <button onClick={() => {
              if (confirm !== item.id) return setConfirm(item.id);
              try { item.remove?.(); reset(); } catch (err) { setError(String(err)); }
            }}>{confirm === item.id ? "Confirm removal" : "Remove"}</button>}
            {item.openNew && (
              <button type="button" onClick={item.openNew} aria-label={`Open ${item.label} in new tab`} title="Open in new tab (Shift+Enter)">↗</button>
            )}
          </li>
        ))}
      </ul>
      {results.length === 0 && <p role="status">{groups ? "No matching workspaces. Save your current tabs below." : "No matching tabs, tickets or files."}</p>}
      </>}
      <footer>
        <small>{saving ? "Enter to save" : groups ? "Opens alongside existing tabs" : "Shift + Enter opens a separate tab for links"}</small>
        <button onClick={() => {
          if (saving) save();
          else { reset(); setSaving(true); }
        }}>{saving ? "Save workspace" : "Save tab group"}</button>
      </footer>
    </dialog>
  );
}
