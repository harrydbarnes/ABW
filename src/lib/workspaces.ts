import type { WrikeSession } from "../types";

export interface Workspace {
  name: string;
  session: WrikeSession;
}

export const storageKey = "abw.workspaces.v1";

export function validLocation(raw: unknown): raw is string {
  if (typeof raw !== "string") return false;
  try {
    const u = new URL(raw);
    return u.protocol === "https:" && /^(?:www|app(?:-[a-z0-9-]+)?)\.wrike\.com$|^wrike\.com$/.test(u.hostname)
      && !u.username && !u.password && !u.port && !/auth|login|token|saml/i.test(u.pathname + u.search);
  } catch { return false; }
}

export function parseWorkspaces(value: string | null): Workspace[] {
  const parsed: unknown = JSON.parse(value ?? "[]");
  if (!Array.isArray(parsed)) return [];
  return parsed.filter((entry: Workspace) => {
    const session = entry?.session;
    return typeof entry?.name === "string" && entry.name.trim() &&
      Array.isArray(session?.tabs) && session.tabs.length &&
      session.tabs.every(tab => tab && tab.mode === "standard" && typeof tab.title === "string" &&
        typeof tab.id === "string" && validLocation(tab.url));
  });
}
