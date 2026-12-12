import type {
  AppUpdateCheckResult,
  AppUpdateDownloadEvent,
  ClearDownloadsResult,
  DownloadRecord,
  DownloadsStorageStats,
  Settings,
  StoragePaths,
  WorkbookImage,
  WorkbookPreview,
  WorkbookSheet,
  WrikeSession,
} from "../types";
import { DEFAULT_SETTINGS, DEMO_DOWNLOADS } from "../data/demo";
import { Channel, invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";

const desktopRuntime = "__TAURI_INTERNALS__" in window;
const welcomeSeenKey = "abw.welcomeSeen";

export type WrikeTabAction = "back" | "forward" | "reload";
export type WrikePane = "full" | "left" | "right" | "previewLeft";
export type WrikeTabLayout = {
  tabId: string;
  pane: WrikePane;
};

export type WrikeTabUpdate = {
  tabId: string;
  title: string;
  url: string | null;
  canGoBack: boolean;
  canGoForward: boolean;
  isTitleLoading: boolean;
};

export type WrikeShortcutAction =
  | "new-tab"
  | "close-tab"
  | "reopen-tab"
  | "quick-switch"
  | "next-tab"
  | "prev-tab"
  | "select-tab"
  | "toggle-split"
  | "open-url";

export type WrikeShortcutEvent = {
  action: WrikeShortcutAction;
  index: number | null;
  url?: string | null;
};

export interface PdfHeadResult {
  totalSize: number;
  initialChunk: Uint8Array;
  tailOffset?: number;
  tailChunk?: Uint8Array;
  complete: boolean;
}

export function isDesktopRuntime(): boolean {
  return desktopRuntime;
}

function invokeDesktop<T>(command: string, payload?: Record<string, unknown>) {
  return invoke<T>(command, payload);
}

export interface WrikePageTiming {
  firstByteMs: number | null;
  loadMs: number | null;
  cached: number;
  transferred: number;
  unknown: number;
  lastTaskTitleMs?: number | null;
}

export function readWrikePageTiming(tabId: string): Promise<WrikePageTiming> {
  return invokeDesktop<WrikePageTiming>("read_wrike_page_timing", { tabId });
}

export async function loadDownloads(): Promise<DownloadRecord[]> {
  return desktopRuntime
    ? invokeDesktop<DownloadRecord[]>("list_downloads")
    : Promise.resolve(DEMO_DOWNLOADS);
}

export interface StartupState {
  settings: Settings;
  warnings: string[];
}

export async function loadStartupState(): Promise<StartupState> {
  if (!desktopRuntime) {
    return {
      settings: {
        ...DEFAULT_SETTINGS,
        hasSeenWelcome: localStorage.getItem(welcomeSeenKey) === "true",
      },
      warnings: [],
    };
  }
  return invokeDesktop<StartupState>("load_startup_state");
}

export async function loadSettings(): Promise<Settings> {
  return desktopRuntime
    ? invokeDesktop<Settings>("get_settings")
    : { ...DEFAULT_SETTINGS, hasSeenWelcome: localStorage.getItem(welcomeSeenKey) === "true" };
}

export async function markWelcomeSeen(): Promise<void> {
  if (desktopRuntime) {
    await invokeDesktop("mark_welcome_seen");
  } else {
    localStorage.setItem(welcomeSeenKey, "true");
  }
}

export async function openFeedback(channel: "teams" | "email"): Promise<void> {
  if (desktopRuntime) {
    await invokeDesktop("open_feedback", { channel });
  } else if (channel === "teams") {
    window.open("https://teams.microsoft.com/l/chat/0/0?users=harry.barnes%40wppmedia.com", "_blank", "noopener,noreferrer");
  } else {
    window.location.href = "mailto:harry.barnes@wppmedia.com?subject=ABW%20feedback";
  }
}

export async function loadStorageHealth(): Promise<string[]> {
  return desktopRuntime ? invokeDesktop<string[]>("storage_health") : [];
}

export async function saveSettings(settings: Settings): Promise<Settings> {
  if (!desktopRuntime) {
    return {
      ...settings,
      customDictionary: normalizeDictionary(settings.customDictionary),
    };
  }
  return invokeDesktop<Settings>("update_settings", { settings });
}

export async function resetApp(): Promise<Settings> {
  if (!desktopRuntime) {
    return DEFAULT_SETTINGS;
  }
  return invokeDesktop<Settings>("reset_app");
}

export async function saveWrikeSession(session: WrikeSession): Promise<void> {
  if (desktopRuntime) {
    await invokeDesktop("update_last_wrike_session", { session });
  }
}

export async function readDownloadHead(id: string): Promise<PdfHeadResult | null> {
  if (!desktopRuntime) {
    return null;
  }
  const buffer = await invokeDesktop<ArrayBuffer>("read_download_head", { id });
  if (buffer.byteLength < 20) {
    throw new Error("Invalid PDF header response.");
  }
  const view = new DataView(buffer);
  const totalLow = view.getUint32(0, true);
  const totalHigh = view.getUint32(4, true);
  const totalSize = totalHigh * 0x1_0000_0000 + totalLow;
  const headLen = view.getUint32(8, true);
  const tailLow = view.getUint32(12, true);
  const tailHigh = view.getUint32(16, true);
  const tailOffset = tailHigh * 0x1_0000_0000 + tailLow;
  if (20 + headLen > buffer.byteLength) {
    throw new Error("Invalid PDF header chunk length.");
  }
  const initialChunk = new Uint8Array(buffer, 20, headLen);
  const tailLen = buffer.byteLength - (20 + headLen);
  const tailChunk = tailLen > 0 ? new Uint8Array(buffer, 20 + headLen, tailLen) : undefined;
  return {
    totalSize,
    initialChunk,
    tailOffset: tailChunk ? tailOffset : undefined,
    tailChunk,
    complete: initialChunk.byteLength >= totalSize,
  };
}

export async function readDownloadRange(
  id: string,
  start: number,
  end: number,
): Promise<Uint8Array> {
  if (!desktopRuntime) {
    return new Uint8Array(0);
  }
  const buffer = await invokeDesktop<ArrayBuffer>("read_download_range", { id, start, end });
  return new Uint8Array(buffer);
}

export async function readDownloadImage(id: string): Promise<ArrayBuffer | null> {
  if (!desktopRuntime) {
    return null;
  }
  return invokeDesktop<ArrayBuffer>("read_download_image", { id });
}

export async function previewSpreadsheet(id: string): Promise<WorkbookPreview | null> {
  if (!desktopRuntime) {
    return null;
  }
  return invokeDesktop<WorkbookPreview>("preview_spreadsheet", { id });
}

export async function loadSpreadsheetSheet(
  id: string,
  sheetIndex: number,
): Promise<WorkbookSheet | null> {
  if (!desktopRuntime) {
    return null;
  }
  return invokeDesktop<WorkbookSheet>("load_spreadsheet_sheet", { id, sheetIndex });
}

export async function loadSpreadsheetImages(
  id: string,
  sheetIndex: number,
): Promise<WorkbookImage[]> {
  if (!desktopRuntime) {
    return [];
  }
  return invokeDesktop<WorkbookImage[]>("load_spreadsheet_images", { id, sheetIndex });
}

export async function openDownload(id: string): Promise<void> {
  if (desktopRuntime) {
    await invokeDesktop("open_download", { id });
  }
}

export async function openDownloadsFolder(
  target?: "downloads" | "previews" | "abw",
): Promise<void> {
  if (desktopRuntime) {
    await invokeDesktop("open_downloads_folder", { target: target ?? null });
  }
}

export async function getStoragePaths(): Promise<StoragePaths> {
  if (!desktopRuntime) {
    return {
      windowsDownloadsDir: "C:\\Users\\Demo\\Downloads",
      abwFolderDir: "C:\\Users\\Demo\\AppData\\Roaming\\ABW\\downloads",
    };
  }
  return invokeDesktop<StoragePaths>("get_storage_paths");
}

export async function pickStorageFolder(initialPath?: string | null): Promise<string | null> {
  if (!desktopRuntime) {
    return null;
  }
  return invokeDesktop<string | null>("pick_storage_folder", {
    initialPath: initialPath ?? null,
  });
}

export async function revealDownload(id: string): Promise<void> {
  if (desktopRuntime) {
    await invokeDesktop("reveal_download", { id });
  }
}

export async function deleteDownload(id: string): Promise<void> {
  if (desktopRuntime) {
    await invokeDesktop("delete_download", { id });
  }
}

export async function getDownloadsStorageStats(): Promise<DownloadsStorageStats> {
  if (!desktopRuntime) {
    const totalBytes = DEMO_DOWNLOADS.reduce((sum, item) => sum + item.sizeBytes, 0);
    return {
      totalFiles: DEMO_DOWNLOADS.length,
      pinnedFiles: 0,
      totalBytes,
      unpinnedBytes: totalBytes,
    };
  }
  return invokeDesktop<DownloadsStorageStats>("downloads_storage_stats");
}

export async function clearUnpinnedDownloads(): Promise<ClearDownloadsResult> {
  if (!desktopRuntime) {
    return { removedCount: 0, freedBytes: 0 };
  }
  return invokeDesktop<ClearDownloadsResult>("clear_unpinned_downloads");
}

export async function sendTestNotification(): Promise<void> {
  if (desktopRuntime) {
    await invokeDesktop("send_test_notification");
  }
}

export async function notifyUpdateAvailable(version: string): Promise<void> {
  if (desktopRuntime) {
    await invokeDesktop("notify_update_available", { version });
  }
}

export async function setUpdateTaskbarBadge(available: boolean): Promise<void> {
  if (desktopRuntime) {
    await invokeDesktop("set_update_badge", { available });
  }
}

export async function checkForAppUpdate(): Promise<AppUpdateCheckResult> {
  if (!desktopRuntime) {
    return {
      status: "up-to-date",
      currentVersion: import.meta.env.VITE_APP_VERSION ?? "0.0.0",
      latestVersion: null,
      notes: null,
      pubDate: null,
    };
  }
  return invokeDesktop<AppUpdateCheckResult>("check_for_update");
}

export async function installAppUpdate(
  onEvent: (event: AppUpdateDownloadEvent) => void,
  onQuit = false,
): Promise<void> {
  if (!desktopRuntime) {
    return;
  }
  const channel = new Channel<AppUpdateDownloadEvent>();
  channel.onmessage = onEvent;
  await invokeDesktop("install_update", { onEvent: channel, onQuit });
}

export async function openSourceTask(record: DownloadRecord, tabId?: string): Promise<void> {
  if (record.sourceUrl) await navigateWrikeTab(record.sourceUrl, tabId);
}

export async function navigateWrikeTab(url: string, tabId?: string): Promise<void> {
  if (desktopRuntime) {
    await invokeDesktop("open_source_task", { url, tabId: tabId ?? null });
  } else {
    window.open(url, "_blank", "noopener,noreferrer");
  }
}

export async function launchWrike(tabId: string, url?: string, background = false): Promise<void> {
  if (desktopRuntime) {
    await invokeDesktop("launch_wrike", {
      tabId,
      url: url ?? null,
      background,
    });
  }
}

export async function suspendWrikeTab(tabId: string): Promise<boolean> {
  if (!desktopRuntime) {
    return false;
  }
  return invokeDesktop<boolean>("suspend_wrike_tab", { tabId });
}

export async function resumeWrikeTab(tabId: string): Promise<boolean> {
  if (!desktopRuntime) {
    return false;
  }
  return invokeDesktop<boolean>("resume_wrike_tab", { tabId });
}

export async function wakeVisibleWrikeTabs(): Promise<void> {
  if (desktopRuntime) {
    await invokeDesktop("wake_visible_wrike_tabs_cmd");
  }
}

export async function resizeWrikeTabs(
  layouts?: WrikeTabLayout[],
  topInset?: number,
  splitRatio?: number,
): Promise<void> {
  if (desktopRuntime) {
    await invokeDesktop("resize_wrike_tabs", {
      layouts: layouts ?? null,
      topInset: topInset ?? null,
      splitRatio: splitRatio ?? null,
    });
  }
}

export async function hideWrike(tabIds: string[]): Promise<void> {
  if (desktopRuntime) {
    await invokeDesktop("hide_wrike_tabs", { tabIds });
  }
}

export async function closeWrikeTab(tabId: string): Promise<void> {
  if (desktopRuntime) {
    await invokeDesktop("close_wrike_tab", { tabId });
  }
}

export async function focusWrikeTab(tabId: string): Promise<void> {
  if (desktopRuntime) {
    await invokeDesktop("focus_wrike_tab", { tabId });
  }
}

export async function wrikeTabAction(tabId: string, action: WrikeTabAction): Promise<void> {
  if (desktopRuntime) {
    await invokeDesktop("wrike_tab_action", { tabId, action });
  }
}

export async function getWrikeTabState(tabId: string): Promise<WrikeTabUpdate | null> {
  if (!desktopRuntime) {
    return null;
  }
  return invokeDesktop<WrikeTabUpdate | null>("get_wrike_tab_state", { tabId });
}

export async function subscribeToWrikeTabUpdates(
  notify: (update: WrikeTabUpdate) => void,
): Promise<() => void> {
  if (!desktopRuntime) {
    return () => undefined;
  }
  return listen<WrikeTabUpdate>("wrike-tab-updated", (event) => notify(event.payload));
}

export async function subscribeToSettingsUpdates(
  notify: (settings: Settings) => void,
): Promise<() => void> {
  if (!desktopRuntime) {
    return () => undefined;
  }
  return listen<Settings>("settings-updated", (event) => notify(event.payload));
}

export async function subscribeToDownloads(refresh: () => void): Promise<() => void> {
  if (!desktopRuntime) {
    return () => undefined;
  }
  return listen("downloads-updated", refresh);
}

export async function subscribeToDownloadCompleted(
  notify: (record: DownloadRecord) => void,
): Promise<() => void> {
  if (!desktopRuntime) {
    return () => undefined;
  }
  return listen<DownloadRecord>("download-completed", (event) => notify(event.payload));
}

export async function subscribeToOpenDownloadInFiles(
  notify: (id: string) => void,
): Promise<() => void> {
  if (!desktopRuntime) {
    return () => undefined;
  }
  return listen<string>("open-download-in-files", (event) => notify(event.payload));
}

export async function subscribeToDownloadDeleted(
  notify: (id: string) => void,
): Promise<() => void> {
  if (!desktopRuntime) {
    return () => undefined;
  }
  return listen<string>("download-deleted", (event) => notify(event.payload));
}

export async function subscribeToDownloadErrors(notify: (message: string) => void): Promise<() => void> {
  if (!desktopRuntime) {
    return () => undefined;
  }
  return listen<string>("download-capture-error", (event) => notify(event.payload));
}

export async function subscribeToOpenInNewTab(notify: (url: string) => void): Promise<() => void> {
  if (!desktopRuntime) {
    return () => undefined;
  }
  return listen<string>("wrike-open-in-new-tab", (event) => notify(event.payload));
}

export async function takePendingDeepLink(): Promise<string | null> {
  if (!desktopRuntime) {
    return null;
  }
  return invokeDesktop<string | null>("take_pending_deep_link");
}

export async function subscribeToShareUrl(notify: (url: string) => void): Promise<() => void> {
  if (!desktopRuntime) {
    return () => undefined;
  }
  return listen<string>("wrike-share-url", (event) => notify(event.payload));
}

export async function subscribeToWrikeShortcuts(
  notify: (shortcut: WrikeShortcutEvent) => void,
): Promise<() => void> {
  if (!desktopRuntime) {
    return () => undefined;
  }
  return listen<WrikeShortcutEvent>("wrike-shortcut", (event) => notify(event.payload));
}

function normalizeDictionary(words: string[]): string[] {
  return [...new Set(words.map((word) => word.trim()).filter(Boolean))]
    .sort((first, second) => first.localeCompare(second, undefined, { sensitivity: "base" }));
}

import type {
  FinanceFavouriteFilter,
  FinanceSnapshot,
  MqsActionRequest,
  MqsActionResult,
  MqsSource,
  MxBuyerEntry,
  PrismaOrderActionRequest,
  PrismaOrderActionResult,
} from "../types";

const EMPTY_FINANCE_SNAPSHOT: FinanceSnapshot = {
  tickets: [],
  orders: [],
  favourites: [
    { id: "all", name: "Whole Company", buyers: [], clients: [], agencies: [], notify: false, builtIn: true },
    { id: "me", name: "Me", buyers: [], clients: [], agencies: [], notify: true, builtIn: true },
    { id: "my-team", name: "My Team", buyers: [], clients: [], agencies: [], notify: true, builtIn: true },
  ],
  activeFavouriteId: "all",
  digestFolder: null,
  syncStatus: {
    mxRunning: false,
    mxLastSyncAt: null,
    mxLastSource: null,
    mxEnvironment: null,
    prismaPaired: false,
    prismaLastSyncAt: null,
    digestFolder: null,
    lastError: null,
  },
  notifyBadgeCount: 0,
};

export async function financeLoadState(): Promise<FinanceSnapshot> {
  if (!desktopRuntime) return EMPTY_FINANCE_SNAPSHOT;
  return invokeDesktop<FinanceSnapshot>("finance_load_state");
}

export async function financeSaveFavourites(
  favourites: FinanceFavouriteFilter[],
  activeFavouriteId: string,
  digestFolder?: string | null,
): Promise<FinanceSnapshot> {
  if (!desktopRuntime) {
    return { ...EMPTY_FINANCE_SNAPSHOT, favourites, activeFavouriteId, digestFolder: digestFolder ?? null };
  }
  return invokeDesktop<FinanceSnapshot>("finance_save_favourites", {
    favourites,
    activeFavouriteId,
    digestFolder: digestFolder ?? null,
  });
}

export async function financeUpdateTicketNote(
  ticketNo: string,
  notes: string,
): Promise<FinanceSnapshot> {
  if (!desktopRuntime) return EMPTY_FINANCE_SNAPSHOT;
  return invokeDesktop<FinanceSnapshot>("finance_update_ticket_note", { ticketNo, notes });
}

export async function financeListMxBuyers(limit = 5000): Promise<MxBuyerEntry[]> {
  if (!desktopRuntime) return [];
  return invokeDesktop<MxBuyerEntry[]>("finance_list_mx_buyers", { limit });
}

export async function financeSyncMx(): Promise<FinanceSnapshot> {
  if (!desktopRuntime) return EMPTY_FINANCE_SNAPSHOT;
  return invokeDesktop<FinanceSnapshot>("finance_sync_mx");
}

export async function financeImportMqsText(
  rawText: string,
  source: MqsSource = "manualImport",
): Promise<FinanceSnapshot> {
  if (!desktopRuntime) return EMPTY_FINANCE_SNAPSHOT;
  return invokeDesktop<FinanceSnapshot>("finance_import_mqs_text", { rawText, source });
}

export async function financeImportMqsFile(filePath?: string): Promise<FinanceSnapshot> {
  if (!desktopRuntime) return EMPTY_FINANCE_SNAPSHOT;
  return invokeDesktop<FinanceSnapshot>("finance_import_mqs_file", { filePath: filePath ?? null });
}

export async function financePickDigestFolder(): Promise<FinanceSnapshot> {
  if (!desktopRuntime) return EMPTY_FINANCE_SNAPSHOT;
  return invokeDesktop<FinanceSnapshot>("finance_pick_digest_folder");
}

export async function financeSyncPrisma(): Promise<FinanceSnapshot> {
  if (!desktopRuntime) return EMPTY_FINANCE_SNAPSHOT;
  return invokeDesktop<FinanceSnapshot>("finance_sync_prisma");
}

export async function financeFocusMx(): Promise<string> {
  if (!desktopRuntime) return "";
  return invokeDesktop<string>("finance_focus_mx");
}

export async function financeRunMxAction(request: MqsActionRequest): Promise<MqsActionResult> {
  if (!desktopRuntime) {
    return { ok: false, submitted: false, message: "Desktop runtime required for MX actions." };
  }
  return invokeDesktop<MqsActionResult>("finance_run_mx_action", { request });
}

export async function financeRunPrismaAction(
  request: PrismaOrderActionRequest,
): Promise<PrismaOrderActionResult> {
  if (!desktopRuntime) {
    return { ok: false, status: "unavailable", message: "Desktop runtime required for Prisma actions." };
  }
  return invokeDesktop<PrismaOrderActionResult>("finance_run_prisma_action", { request });
}

export async function financeExportXlsx(favouriteId: string): Promise<string | null> {
  if (!desktopRuntime) return null;
  return invokeDesktop<string | null>("finance_export_xlsx", { favouriteId });
}

export async function memoryPressure(): Promise<number | null> {
  return desktopRuntime ? invokeDesktop<number | null>("memory_pressure") : null;
}

export async function cancelStagedUpdate() {
  if (desktopRuntime) await invokeDesktop("cancel_staged_update");
}
