// Preserve links to a specific comment, attachment or approval. Only ignore
// parameters known to affect tracking or the desktop redirect.
export function taskId(raw: string | null): string | null {
  if (!raw) return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:" || url.username || url.password || url.port ||
        !/^(?:(?:www|app(?:-[a-z0-9-]+)?)\.)?wrike\.com$/i.test(url.hostname)) return null;
    const ids: string[] = [];
    const pathId = url.pathname.match(/^\/(?:tasks?|work-items)\/(\d+)\/?$/i)?.[1];
    if (pathId) ids.push(pathId);
    else if (!/^\/(?:open|workspace|openworkspace)\.htm$|^\/$/i.test(url.pathname)) return null;
    for (const params of [url.searchParams, new URLSearchParams(url.hash.slice(1))]) {
      for (const [key, value] of params) {
        if (/^(?:noredirect|utm_\w+)$/i.test(key)) continue;
        if (/^(?:IE|taskId|workItemId)$/i.test(key) ||
            (key === "id" && url.pathname === "/open.htm")) ids.push(value);
        else return null;
      }
    }
    return ids.length && /^\d+$/.test(ids[0]) && ids.every(id => id === ids[0]) ? ids[0] : null;
  } catch { return null; }
}

export function taskKey(url: string | null) {
  const id = taskId(url);
  return id ? "task:" + id : url;
}

// Existing settings store a u32 minute count. Reserve an option outside the fixed presets.
export const ADAPTIVE = 999;

export function idleMinutes(preference: number, pressure: number | null) {
  if (preference !== ADAPTIVE) return preference;
  if (pressure === null) return 15;
  return pressure >= 85 ? 2 : pressure >= 75 ? 5 : pressure >= 60 ? 15 : 30;
}

export function matchesFor<T extends { label: string; details: string; kind: string }>(
  items: T[], query: string,
) {
  const words = query.trim().toLowerCase().replace(/^#(?=\d)/, "").split(/\s+/);
  const matches: T[] = [];
  for (const item of items) {
    const text = (item.label + " " + item.details + " " + item.kind).toLowerCase();
    if (words.every(word => text.includes(word))) matches.push(item);
    if (matches.length === 30) break;
  }
  return matches;
}

export function summarise(samples: number[]) {
  if (!samples.length) return "No samples";
  const sorted = [...samples].sort((a,b) => a - b);
  const percentile = (p: number) => Math.round(sorted[Math.ceil(p * sorted.length) - 1]);
  return percentile(.5) + " ms median · " + percentile(.95) + " ms p95 · " + samples.length + " samples";
}
