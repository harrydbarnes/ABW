import { useEffect, useRef, useState } from "react";

export interface QuickSwitchItem {
  id: string;
  label: string;
  details: string;
  kind: "Open tab" | "Favourite" | "Recent ticket" | "File";
  activate: () => void;
  openNew?: () => void;
}

export default function QuickSwitcher({ items, onClose }: {
  items: QuickSwitchItem[];
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [cursor, setCursor] = useState(0);
  const words = query.trim().toLowerCase().split(/\s+/);
  const results = items.filter((item) => {
    const text = `${item.label} ${item.details} ${item.kind}`.toLowerCase();
    return words.every((word) => text.includes(word));
  }).slice(0, 30);
  const index = Math.min(cursor, results.length - 1);

  useEffect(() => {
    dialog.current?.showModal();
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
        <h2 id="quick-switch-title">Quick switch</h2>
        <button type="button" onClick={onClose} aria-label="Close quick switch">×</button>
      </header>
      <input
        ref={searchInput}
        aria-label="Search tabs, tickets and files"
        placeholder="Search tabs, tickets and files"
        value={query}
        onChange={(event) => { setQuery(event.target.value); setCursor(0); }}
        onKeyDown={(event) => {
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
      <ul>
        {results.map((item, i) => (
          <li key={item.id} data-result-index={i} className={i === index ? "current" : undefined}>
            <button type="button" onClick={item.activate}>
              <span>{item.label}</span><small>{item.kind}</small>
            </button>
            {item.openNew && (
              <button type="button" onClick={item.openNew} aria-label={`Open ${item.label} in new tab`} title="Open in new tab (Shift+Enter)">↗</button>
            )}
          </li>
        ))}
      </ul>
      {results.length === 0 && <p role="status">No matching tabs, tickets or files.</p>}
    </dialog>
  );
}
