import { ADAPTIVE, idleMinutes, summarise, taskId, taskKey } from "./lib/wrikePerformance";
import { memoryPressure, cancelStagedUpdate } from "./lib/desktop";
import { parseWorkspaces, storageKey, validLocation, type Workspace } from "./lib/workspaces";
import {
  lazy,
  Suspense,
  useCallback,
  useDeferredValue,
  useEffect,
  useRef,
  useMemo,
  useState,
  type DragEvent,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { Menu } from "@tauri-apps/api/menu";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { MaterialIcon, NavIcon, WindowControls } from "./components/AppIcons";
import { AbwWordmark } from "./components/AbwWordmark";
import { DEFAULT_SETTINGS } from "./data/demo";
import {
  checkForAppUpdate,
  clearUnpinnedDownloads,
  closeWrikeTab,
  deleteDownload,
  focusWrikeTab,
  getDownloadsStorageStats,
  getStoragePaths,
  installAppUpdate,
  launchWrike,
  hideWrike,
  isDesktopRuntime,
  loadDownloads,
  loadStartupState,
  markWelcomeSeen,
  navigateWrikeTab,
  notifyUpdateAvailable,
  openDownload,
  openDownloadsFolder,
  pickStorageFolder,
  resetApp,
  resizeWrikeTabs,
  resumeWrikeTab,
  revealDownload,
  saveSettings,
  saveWrikeSession,
  sendTestNotification,
  setUpdateTaskbarBadge,
  subscribeToDownloadCompleted,
  subscribeToDownloadDeleted,
  subscribeToDownloadErrors,
  subscribeToDownloads,
  subscribeToOpenDownloadInFiles,
  subscribeToOpenInNewTab,
  subscribeToSettingsUpdates,
  subscribeToShareUrl,
  subscribeToWrikeShortcuts,
  subscribeToWrikeTabUpdates,
  suspendWrikeTab,
  takePendingDeepLink,
  wakeVisibleWrikeTabs,
  wrikeTabAction,
  type WrikeShortcutEvent,
  type WrikeTabAction,
  type WrikeTabLayout,
  type WrikeTabUpdate,
} from "./lib/desktop";
import {
  clearAllPreviewCaches,
  evictPreviewById,
  formatBytes,
  getPreviewCacheStats,
} from "./features/preview/previewCache";
import {
  applyWrikeRegionalHost,
  extractWrikeRegionalHost,
  filterAndSortDownloads,
  nextTabIndexForCycle,
  normalizedStartupUrls as normalizeStartupUrlsShared,
  normalizeUrlInput,
  tabIndexFromShortcutDigit,
} from "./lib/workspaceUtils";
import type {
  AppUpdateState,
  DownloadRecord,
  DownloadsStorageStats,
  FavoriteTicket,
  FileFilter,
  Settings,
  StoragePaths,
  VisitHistoryEntry,
  WrikeSession,
} from "./types";
import type { QuickSwitchItem } from "./features/tickets/QuickSwitcher";

const loadPreviewPanel = () => import("./features/preview/PreviewPanel");
const loadTicketDrawerModal = () => import("./features/tickets/TicketDrawerModal");
const loadFinanceDashboard = () => import("./features/finance/FinanceDashboard");
const loadSettingsPanel = () => import("./features/settings/SettingsPanel");
const loadFilesLibrary = () =>
  import("./features/files/FilesLibrary").then((module) => ({ default: module.FilesLibrary }));
const loadWelcomeModal = () =>
  import("./components/WelcomeModal").then((module) => ({ default: module.WelcomeModal }));

const PreviewPanel = lazy(loadPreviewPanel);
const TicketDrawerModal = lazy(loadTicketDrawerModal);
const FinanceDashboard = lazy(loadFinanceDashboard);
const SettingsPanel = lazy(loadSettingsPanel);
const FilesLibrary = lazy(loadFilesLibrary);
const WelcomeModal = lazy(loadWelcomeModal);
const WRIKE_HOME = "https://www.wrike.com/workspace.htm";
const WRIKE_REGIONAL_HOST_KEY = "abw.wrikeRegionalHost";
const QuickSwitcher = lazy(() => import("./features/tickets/QuickSwitcher"));

function extractWrikeTicketMetadata(title: string, url: string): { client?: string; details?: string } {
  const detailsParts: string[] = [];
  try {
    const parsed = new URL(url);
    const queryId = parsed.searchParams.get("id");
    if (queryId) {
      detailsParts.push(`ID ${queryId}`);
    }
    const hashId = parsed.hash.match(/id=(\d+)/i)?.[1];
    if (hashId && hashId !== queryId) {
      detailsParts.push(`ID ${hashId}`);
    }
    const pathMatch = parsed.hash.match(/path=([^&]+)/i)?.[1];
    if (pathMatch) {
      detailsParts.push(decodeURIComponent(pathMatch).replace(/^[a-z]+/i, (m) => m.toUpperCase()));
    }
  } catch {
    // Ignore URL parse issues
  }
  const cleanTitle = title.trim();
  let client: string | undefined;
  const underscorePrefix = cleanTitle.match(/^([A-Za-z0-9 &'-]{2,24})_/);
  if (underscorePrefix) {
    client = underscorePrefix[1].trim();
  } else {
    const dashPrefix = cleanTitle.match(/^([A-Za-z0-9 &'-]{2,24})\s+-\s+/);
    if (dashPrefix) {
      client = dashPrefix[1].trim();
    }
  }
  return {
    client,
    details: detailsParts.length ? detailsParts.join(" · ") : undefined,
  };
}
const READ_ONLY_URL = "https://login.wrike.com/login/?forceLogin=false&read";
const APP_VERSION = import.meta.env.VITE_APP_VERSION;
const LAUNCH_SPLASH_FALLBACK_MS = 2840;
const PERIODIC_UPDATE_CHECK_MS = 4 * 60 * 60 * 1000;
const FOCUS_UPDATE_CHECK_MIN_AGE_MS = 60 * 60 * 1000;
const TOP_BANNER_HEIGHT = 42;

type Screen = "wrike" | "files" | "finance" | "settings";
type WrikeTabMode = "standard" | "readOnly";
type WrikePaneSide = "left" | "right";
type WrikeSplit = {
  leftTabId: string;
  rightTabId: string;
};
type WrikeTab = {
  id: string;
  title: string;
  url: string | null;
  canGoBack: boolean;
  canGoForward: boolean;
  isTitleLoading: boolean;
  mode: WrikeTabMode;
};

const INITIAL_WRIKE_TAB: WrikeTab = {
  id: "home",
  title: "Wrike",
  url: null,
  canGoBack: false,
  canGoForward: false,
  isTitleLoading: false,
  mode: "standard",
};

function isPrivacyErrorTab(tab: WrikeTab): boolean {
  return (
    tab.title.trim().toLowerCase() === "privacy error" ||
    Boolean(tab.url?.trim().toLowerCase().startsWith("chrome-error://"))
  );
}

function applyWrikeTabUpdate(tabs: WrikeTab[], update: WrikeTabUpdate): WrikeTab[] {
  const index = tabs.findIndex((candidate) => candidate.id === update.tabId);
  if (index === -1) return tabs;
  const tab = tabs[index];
  const nextTitle = update.title.trim();
  const isTitleLoading = tab.mode === "readOnly" ? false : update.isTitleLoading;
  const title =
    tab.mode === "readOnly"
      ? "Read Only Mode"
      : isTitleLoading
        ? tab.title || nextTitle || "Wrike"
        : nextTitle || tab.title || "Wrike";
  if (
    title === tab.title && isTitleLoading === tab.isTitleLoading && update.url === tab.url &&
    update.canGoBack === tab.canGoBack && update.canGoForward === tab.canGoForward
  ) return tabs;
  const next = tabs.slice();
  next[index] = {
    ...tab,
    canGoBack: update.canGoBack,
    canGoForward: update.canGoForward,
    isTitleLoading,
    title,
    url: update.url,
  };
  return next;
}

export function App() {
  const [isLaunchSplashVisible, setIsLaunchSplashVisible] = useState(true);
  const [screen, setScreen] = useState<Screen>("wrike");
  const [financeBadgeCount, setFinanceBadgeCount] = useState(0);
  const [wrikeTabs, setWrikeTabs] = useState<WrikeTab[]>([INITIAL_WRIKE_TAB]);
  const [activeWrikeTabId, setActiveWrikeTabId] = useState(INITIAL_WRIKE_TAB.id);
  const [wrikeSplit, setWrikeSplit] = useState<WrikeSplit | null>(null);
  const [newWrikeTabId, setNewWrikeTabId] = useState<string | null>(null);
  const [downloads, setDownloads] = useState<DownloadRecord[]>([]);
  const [draggedTabId, setDraggedTabId] = useState<string | null>(null);
  const [splitDropSide, setSplitDropSide] = useState<WrikePaneSide | null>(null);
  const [tabMenu, setTabMenu] = useState<{ tabId: string; x: number; y: number } | null>(null);
  const [isTopbarActionsMenuOpen, setIsTopbarActionsMenuOpen] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [compactFilesPane, setCompactFilesPane] = useState<"list" | "preview">("list");
  const [isCompactViewport, setIsCompactViewport] = useState(() =>
    typeof window !== "undefined" && typeof window.matchMedia === "function"
      ? window.matchMedia("(max-width: 960px)").matches
      : false,
  );
  const [startupReadyMs, setStartupReadyMs] = useState<number | null>(null);
  const [diagnosticsVersion, setDiagnosticsVersion] = useState(0);
  const [previewFromWrike, setPreviewFromWrike] = useState(false);
  const samples = useRef({ warm: [] as number[], quick: [] as number[] });
  const pressure = useRef<number | null>(null);
  const quickStart = useRef(0);
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [comparison, setComparison] = useState<[string, string] | null>(null);
  useEffect(() => { if (screen !== "files") setComparison(null); }, [screen]);
  const [quickSwitchOpen, setQuickSwitchOpen] = useState(false);
  const openingQuickSwitchRef = useRef(false);
  const [sidePreview, setSidePreview] = useState<{ record: DownloadRecord; tabId: string } | null>(null);
  const closedTabsRef = useRef<WrikeTab[]>([]);
  const [previewRevealKey, setPreviewRevealKey] = useState(0);
  const [showPreviewedFiles, setShowPreviewedFiles] = useState(false);
  const [search, setSearch] = useState("");
  const deferredSearch = useDeferredValue(search);
  const [filter, setFilter] = useState<FileFilter>("all");
  const [filesSplitPercent, setFilesSplitPercent] = useState<number>(() => {
    try {
      const saved = Number(window.localStorage.getItem("abw.filesSplitPercent"));
      if (Number.isFinite(saved) && saved >= 26 && saved <= 70) {
        return saved;
      }
    } catch {
      // ignore storage errors
    }
    return 45;
  });
  const [isResizingFiles, setIsResizingFiles] = useState(false);
  const [wrikeSplitRatio, setWrikeSplitRatio] = useState<number>(() => {
    try {
      const saved = Number(window.localStorage.getItem("abw.wrikeSplitRatio"));
      if (Number.isFinite(saved) && saved >= 0.25 && saved <= 0.75) {
        return saved;
      }
    } catch {
      // ignore storage errors
    }
    return 0.5;
  });
  const [isResizingWrikeSplit, setIsResizingWrikeSplit] = useState(false);
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [suspendedTabIds, setSuspendedTabIds] = useState<string[]>([]);
  const suspendedTabIdsRef = useRef<Set<string>>(new Set());
  suspendedTabIdsRef.current = new Set(suspendedTabIds);
  const [downloadsStats, setDownloadsStats] = useState<DownloadsStorageStats | null>(null);
  const [storagePaths, setStoragePaths] = useState<StoragePaths | null>(null);
  const [clearingDownloads, setClearingDownloads] = useState(false);
  const [ticketModal, setTicketModal] = useState<"favorites" | "history" | null>(null);
  const [welcomeMode, setWelcomeMode] = useState<"first-launch" | "preview" | null>(null);
  const pendingStartupLinksRef = useRef<string[] | null>([]);
  const [appUpdate, setAppUpdate] = useState<AppUpdateState>({
    phase: "idle",
    latestVersion: null,
    notes: null,
    pubDate: null,
    checkedAt: null,
    downloadedBytes: 0,
    totalBytes: null,
    error: null,
    dismissedPrompt: false,
  });
  const [notice, setNotice] = useState<string | null>(null);
  const [noticeDownload, setNoticeDownload] = useState<DownloadRecord | null>(null);
  const [hasRecentDownload, setHasRecentDownload] = useState(false);
  const [storageWarning, setStorageWarning] = useState<string | null>(null);
  const [dismissedVpnPrompt, setDismissedVpnPrompt] = useState(false);
  const [sessionPrompt, setSessionPrompt] = useState<WrikeSession | null>(null);
  const [isWindowMaximized, setIsWindowMaximized] = useState(false);
  const [reloadingTabId, setReloadingTabId] = useState<string | null>(null);
  const wrikeTabsRef = useRef(wrikeTabs);
  const activeWrikeTabIdRef = useRef(activeWrikeTabId);
  const wrikeSplitRef = useRef(wrikeSplit);
  const wrikeSplitRatioRef = useRef(wrikeSplitRatio);
  wrikeSplitRatioRef.current = wrikeSplitRatio;
  const wrikeSurfaceRef = useRef<HTMLElement>(null);
  const screenRef = useRef(screen);
  screenRef.current = screen;
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const tabLastActiveAtRef = useRef<Map<string, number>>(new Map());
  const initializedTabIdsRef = useRef<Set<string>>(new Set());
  const visibleWrikeTabIdsRef = useRef<Set<string>>(new Set());
  const pendingSuspendTabIdsRef = useRef<Set<string>>(new Set());
  const lastRecordedVisitRef = useRef<Map<string, string>>(new Map());
  const filesDragCleanupRef = useRef<(() => void) | null>(null);
  const wrikeSplitDragCleanupRef = useRef<(() => void) | null>(null);
  const canPersistSessionRef = useRef(false);
  const lastSavedSessionSignatureRef = useRef<string | null>(null);
  const downloadsLoadedRef = useRef(false);
  const splashEndedRef = useRef(false);
  const splashResolverRef = useRef<(() => void) | null>(null);
  const updateRequestInFlightRef = useRef(false);
  const appUpdatePhaseRef = useRef(appUpdate.phase);
  const lastNotifiedUpdateVersionRef = useRef<string | null>(null);
  const lastUpdateCheckAtRef = useRef(0);
  const autoUpdateTimerRef = useRef<number | undefined>(undefined);
  const reloadAnimationTimerRef = useRef<number | undefined>(undefined);
  const sessionSaveTimerRef = useRef<number | undefined>(undefined);
  const closingTabIdsRef = useRef(new Set<string>());
  const tabIdCounterRef = useRef(0);
  const launchBootAtRef = useRef(Date.now());
  const shortcutHandlerRef = useRef<(shortcut: WrikeShortcutEvent) => void>(() => undefined);

  useEffect(() => {
    const onShortcut = (event: globalThis.KeyboardEvent) => {
      if (!event.ctrlKey || event.altKey || event.metaKey || event.isComposing) return;
      const key = event.key.toLowerCase();
      if (key === "t" && event.shiftKey) {
        event.preventDefault();
        if (!event.repeat) shortcutHandlerRef.current({ action: "reopen-tab", index: null });
      } else if (key === "k" && !event.shiftKey &&
        !(event.target instanceof HTMLElement && (event.target.isContentEditable ||
          event.target.closest("input, textarea, select, [role=textbox]")))) {
        event.preventDefault();
        if (!event.repeat) shortcutHandlerRef.current({ action: "quick-switch", index: null });
      }
    };
    window.addEventListener("keydown", onShortcut);
    return () => window.removeEventListener("keydown", onShortcut);
  }, []);

  const showSidePreview = !!sidePreview && screen === "wrike" && !wrikeSplit &&
    !isCompactViewport && sidePreview.tabId === activeWrikeTabId;
  useEffect(() => {
    if (sidePreview && !showSidePreview) setSidePreview(null);
  }, [sidePreview, showSidePreview]);
  useEffect(() => {
    if (screen === "wrike" && visibleWrikeTabIdsRef.current.size > 0) {
      void resizeCurrentWrikeTabs().catch(() => undefined);
    }
  }, [showSidePreview]);

  const visiblePrivacyTabIds =
    screen === "wrike"
      ? wrikeSplit &&
        wrikeTabs.some((tab) => tab.id === wrikeSplit.leftTabId) &&
        wrikeTabs.some((tab) => tab.id === wrikeSplit.rightTabId)
        ? [wrikeSplit.leftTabId, wrikeSplit.rightTabId]
        : [wrikeTabs.find((tab) => tab.id === activeWrikeTabId)?.id ?? wrikeTabs[0]?.id].filter(
            (id): id is string => Boolean(id),
          )
      : [];
  const privacyErrorTabs = visiblePrivacyTabIds
    .map((id) => wrikeTabs.find((tab) => tab.id === id))
    .filter((tab): tab is WrikeTab => Boolean(tab && isPrivacyErrorTab(tab)));
  const showVpnBanner =
    screen === "wrike" && privacyErrorTabs.length > 0 && !dismissedVpnPrompt;

  const showUpdateBanner =
    (appUpdate.phase === "available" ||
      appUpdate.phase === "downloading" ||
      appUpdate.phase === "installing") &&
    !appUpdate.dismissedPrompt;
  const topBannerInset =
    (showUpdateBanner ? TOP_BANNER_HEIGHT : 0) +
    (showVpnBanner ? TOP_BANNER_HEIGHT : 0) +
    (storageWarning ? TOP_BANNER_HEIGHT : 0);
  const topBannerInsetRef = useRef(topBannerInset);
  topBannerInsetRef.current = topBannerInset;
  const screenGenerationRef = useRef(0);
  const wrikeRegionalHostRef = useRef<string | null>(null);
  if (wrikeRegionalHostRef.current === null) {
    try {
      const savedHost = window.localStorage.getItem(WRIKE_REGIONAL_HOST_KEY)?.trim() ?? "";
      wrikeRegionalHostRef.current = savedHost
        ? extractWrikeRegionalHost(`https://${savedHost}`) ?? ""
        : "";
    } catch {
      wrikeRegionalHostRef.current = "";
    }
  }

  function rememberWrikeRegionalHost(rawUrl: string) {
    const regional = extractWrikeRegionalHost(rawUrl);
    if (!regional || wrikeRegionalHostRef.current === regional) {
      return;
    }
    wrikeRegionalHostRef.current = regional;
    try {
      window.localStorage.setItem(WRIKE_REGIONAL_HOST_KEY, regional);
    } catch {
      // ignore storage errors
    }
  }

  function preferredWrikeUrl(rawUrl: string): string {
    return applyWrikeRegionalHost(rawUrl, wrikeRegionalHostRef.current);
  }

  useEffect(() => {
    if (privacyErrorTabs.length === 0) {
      setDismissedVpnPrompt(false);
    }
  }, [privacyErrorTabs.length]);

  useEffect(() => {
    if (storageWarning) setScreen("settings");
  }, [storageWarning]);

  useEffect(() => {
    if (!isDesktopRuntime() || pendingStartupLinksRef.current !== null) {
      return;
    }
    void resizeWrikeTabs(
      currentWrikeLayouts(),
      topBannerInset,
      wrikeSplitRatioRef.current,
    ).catch(() => undefined);
  }, [topBannerInset]);

  useEffect(() => {
    if (!isDesktopRuntime()) {
      return;
    }
    let lastTickAt = Date.now();
    const wakeIfWrikeVisible = () => {
      if (screenRef.current === "wrike" && !document.hidden) {
        void wakeVisibleWrikeTabs().catch(() => undefined);
      }
    };
    const handleVisibility = () => {
      if (!document.hidden) {
        wakeIfWrikeVisible();
      }
    };
    const sleepWatchdogTimer = window.setInterval(() => {
      const now = Date.now();
      const gapMs = now - lastTickAt;
      lastTickAt = now;
      if (gapMs > 45_000) {
        wakeIfWrikeVisible();
      }
    }, 15_000);
    window.addEventListener("focus", wakeIfWrikeVisible);
    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      window.clearInterval(sleepWatchdogTimer);
      window.removeEventListener("focus", wakeIfWrikeVisible);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, []);

  useEffect(() => {
    if (!isDesktopRuntime() || !settings.autoCheckForUpdates) {
      return;
    }
    const intervalId = window.setInterval(() => {
      void runUpdateCheck(false);
    }, PERIODIC_UPDATE_CHECK_MS);
    const handleWindowFocus = () => {
      if (Date.now() - lastUpdateCheckAtRef.current >= FOCUS_UPDATE_CHECK_MIN_AGE_MS) {
        void runUpdateCheck(false);
      }
    };
    window.addEventListener("focus", handleWindowFocus);
    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener("focus", handleWindowFocus);
    };
  }, [settings.autoCheckForUpdates]);

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
      return;
    }
    const media = window.matchMedia("(max-width: 960px)");
    const syncCompact = () => setIsCompactViewport(media.matches);
    syncCompact();
    media.addEventListener("change", syncCompact);
    return () => media.removeEventListener("change", syncCompact);
  }, []);

  useEffect(() => {
    const splashTimer = window.setTimeout(
      () => {
        splashEndedRef.current = true;
        splashResolverRef.current?.();
        splashResolverRef.current = null;
        setIsLaunchSplashVisible(false);
      },
      LAUNCH_SPLASH_FALLBACK_MS + 1500,
    );
    return () => window.clearTimeout(splashTimer);
  }, []);

  useEffect(() => {
    return () => {
      window.clearTimeout(autoUpdateTimerRef.current);
      window.clearTimeout(reloadAnimationTimerRef.current);
      window.clearTimeout(sessionSaveTimerRef.current);
      filesDragCleanupRef.current?.();
      wrikeSplitDragCleanupRef.current?.();
    };
  }, []);

  useEffect(() => {
    appUpdatePhaseRef.current = appUpdate.phase;
    if (isDesktopRuntime()) {
      void setUpdateTaskbarBadge(appUpdate.phase === "available").catch(() => undefined);
    }
  }, [appUpdate.phase]);

  useEffect(() => {
    wrikeTabsRef.current = wrikeTabs;
  }, [wrikeTabs]);

  useEffect(() => {
    activeWrikeTabIdRef.current = activeWrikeTabId;
  }, [activeWrikeTabId]);

  useEffect(() => {
    wrikeSplitRef.current = wrikeSplit;
  }, [wrikeSplit]);

  useEffect(() => {
    if (!canPersistSessionRef.current) {
      return;
    }
    const signature = wrikeSessionSignature(currentWrikeSession());
    if (signature === lastSavedSessionSignatureRef.current) {
      return;
    }
    window.clearTimeout(sessionSaveTimerRef.current);
    sessionSaveTimerRef.current = window.setTimeout(() => {
      void persistWrikeSessionIfChanged().catch((error) =>
        setStorageWarning(`Unable to save your tab session: ${String(error)}`),
      );
    }, 450);
    return () => window.clearTimeout(sessionSaveTimerRef.current);
  }, [activeWrikeTabId, wrikeSplit, wrikeTabs]);

  useEffect(() => {
    if (screen !== "files" || downloadsLoadedRef.current) {
      return;
    }
    let live = true;
    void loadDownloads()
      .then((records) => {
        if (!live) return;
        downloadsLoadedRef.current = true;
        setDownloads(records);
        setSelectedId((current) => current ?? records[0]?.id ?? null);
      })
      .catch((error) => {
        if (live) {
          setStorageWarning(`Unable to load your files: ${String(error)}`);
        }
      });
    return () => {
      live = false;
    };
  }, [screen]);

  useEffect(() => {
    if (!notice) {
      setNoticeDownload(null);
      return;
    }
    const timeoutMs = noticeDownload ? 8000 : 2800;
    const noticeTimer = window.setTimeout(() => {
      setNotice(null);
      setNoticeDownload(null);
    }, timeoutMs);
    return () => window.clearTimeout(noticeTimer);
  }, [notice, noticeDownload]);

  useEffect(() => {
    if (!hasRecentDownload) {
      return;
    }
    if (screen === "files") {
      setHasRecentDownload(false);
      return;
    }
    const dotTimer = window.setTimeout(() => setHasRecentDownload(false), 15000);
    return () => window.clearTimeout(dotTimer);
  }, [hasRecentDownload, screen]);

  async function runUpdateCheck(manual: boolean) {
    if (
      updateRequestInFlightRef.current ||
      appUpdatePhaseRef.current === "staged" ||
      appUpdatePhaseRef.current === "downloading" ||
      appUpdatePhaseRef.current === "installing"
    ) {
      return;
    }
    updateRequestInFlightRef.current = true;
    const checkStartedAt = Date.now();
    lastUpdateCheckAtRef.current = checkStartedAt;
    if (manual) {
      setAppUpdate((current) => ({
        ...current,
        phase: "checking",
        error: null,
      }));
    }
    try {
      const result = await checkForAppUpdate();
      if (manual) {
        const remaining = 750 - (Date.now() - checkStartedAt);
        if (remaining > 0) {
          await new Promise<void>((resolve) => window.setTimeout(resolve, remaining));
        }
      }
      const checkedAt = new Date().toISOString();
      if (result.status === "available" && result.latestVersion) {
        if (lastNotifiedUpdateVersionRef.current !== result.latestVersion) {
          lastNotifiedUpdateVersionRef.current = result.latestVersion;
          void notifyUpdateAvailable(result.latestVersion).catch(() => undefined);
        }
        setAppUpdate((current) => ({
          phase: "available",
          latestVersion: result.latestVersion,
          notes: result.notes,
          pubDate: result.pubDate,
          checkedAt,
          downloadedBytes: 0,
          totalBytes: null,
          error: null,
          dismissedPrompt: manual
            ? false
            : current.dismissedPrompt && current.latestVersion === result.latestVersion,
        }));
      } else if (result.status === "no-release") {
        setAppUpdate({
          phase: manual ? "no-release" : "idle",
          latestVersion: null,
          notes: null,
          pubDate: null,
          checkedAt,
          downloadedBytes: 0,
          totalBytes: null,
          error: null,
          dismissedPrompt: false,
        });
      } else {
        setAppUpdate({
          phase: "up-to-date",
          latestVersion: null,
          notes: null,
          pubDate: null,
          checkedAt,
          downloadedBytes: 0,
          totalBytes: null,
          error: null,
          dismissedPrompt: false,
        });
      }
    } catch (error) {
      if (manual) {
        setAppUpdate((current) => ({
          ...current,
          phase: "error",
          checkedAt: new Date().toISOString(),
          error: String(error),
        }));
      }
    } finally {
      updateRequestInFlightRef.current = false;
    }
  }

  async function cancelQueuedInstall() {
    try {
      await cancelStagedUpdate();
      setAppUpdate(previous => ({ ...previous, phase: "available", dismissedPrompt: true }));
    } catch (error) { setNotice(String(error)); }
  }

  async function startUpdateInstall(onQuit = false) {
    if (
      updateRequestInFlightRef.current ||
      appUpdatePhaseRef.current === "staged" ||
      appUpdatePhaseRef.current === "downloading" ||
      appUpdatePhaseRef.current === "installing"
    ) {
      return;
    }
    updateRequestInFlightRef.current = true;
    setAppUpdate((current) => ({
      ...current,
      phase: "downloading",
      downloadedBytes: 0,
      totalBytes: null,
      error: null,
      dismissedPrompt: false,
    }));
    try {
      if (canPersistSessionRef.current) await persistWrikeSessionIfChanged();
      await installAppUpdate((event) => {
        if (event.event === "started") {
          setAppUpdate((current) => ({
            ...current,
            phase: "downloading",
            downloadedBytes: 0,
            totalBytes: event.data.contentLength,
          }));
        } else if (event.event === "progress") {
          setAppUpdate((current) => ({
            ...current,
            phase: "downloading",
            downloadedBytes: event.data.downloaded,
            totalBytes: event.data.contentLength ?? current.totalBytes,
          }));
        } else if (!onQuit && event.event === "finished") {
          setAppUpdate((current) => ({
            ...current,
            phase: "installing",
          }));
        }
      }, onQuit);
      if (onQuit) {
        setAppUpdate(current => ({ ...current, phase: "staged" }));
        setNotice("Update ready. Quit ABW to install, or cancel in Settings.");
      }
    } catch (error) {
      setAppUpdate((current) => ({
        ...current,
        phase: "error",
        error: String(error),
      }));
      setNotice(`Update failed: ${String(error)}`);
    } finally {
      updateRequestInFlightRef.current = false;
    }
  }

  function dismissUpdatePrompt() {
    setAppUpdate((current) => ({
      ...current,
      dismissedPrompt: true,
    }));
  }

  useEffect(() => {
    let cancelled = false;
    const openIncomingTab = (url: string) => {
      const resolvedUrl = preferredWrikeUrl(url);
      const pending = pendingStartupLinksRef.current;
      if (pending) {
        pending.push(resolvedUrl);
      } else {
        void addWrikeTab(resolvedUrl);
      }
    };
    const refresh = () => {
      if (!downloadsLoadedRef.current && screenRef.current !== "files") {
        return;
      }
      void loadDownloads().then((records) => {
        downloadsLoadedRef.current = true;
        setDownloads(records);
        setSelectedId((current) => current ?? records[0]?.id ?? null);
      }).catch((error) => setStorageWarning(`Unable to load your files: ${String(error)}`));
    };
    void Promise.all([loadStartupState(), takePendingDeepLink()]).then(
      async ([{ settings: next, warnings }, initialDeepLink]) => {
        if (cancelled) return;
        if (initialDeepLink) {
          openIncomingTab(initialDeepLink);
        }
        settingsRef.current = next;
        setSettings(next);
        if (next.lastWrikeSession) {
          lastSavedSessionSignatureRef.current = wrikeSessionSignature(next.lastWrikeSession);
        }
        const shouldShowWelcome = !next.hasSeenWelcome;
        const finishStartup = () => {
          if (shouldShowWelcome) {
            setWelcomeMode("first-launch");
            void markWelcomeSeen().then(() => {
              setSettings((current) => ({ ...current, hasSeenWelcome: true }));
            }).catch((error) => setNotice(`Unable to record onboarding: ${String(error)}`));
          } else {
            void openPendingStartupLinks();
          }
          setStartupReadyMs(Date.now() - launchBootAtRef.current);
          setIsLaunchSplashVisible(false);
        };
        if (warnings.length) {
          setStorageWarning(warnings.join(" "));
          setScreen("settings");
          finishStartup();
          return;
        }
        if (isDesktopRuntime() && next.autoCheckForUpdates) {
          window.clearTimeout(autoUpdateTimerRef.current);
          autoUpdateTimerRef.current = window.setTimeout(() => {
            void runUpdateCheck(false);
          }, 3500);
        }
        const canRestoreSession = hasRestorableSession(
          next.lastWrikeSession,
          next.startupTabUrls,
          next.launchWrikeOnStart,
        );
        if (canRestoreSession) {
          setSessionPrompt(next.lastWrikeSession);
        }
        const prefersReducedMotion =
          typeof window.matchMedia === "function" &&
          window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        const runBackgroundLaunch =
          next.launchWrikeOnStart && (shouldShowWelcome || (next.showLaunchSplash && !prefersReducedMotion));
        const firstColdLink =
          next.launchWrikeOnStart && !shouldShowWelcome
            ? pendingStartupLinksRef.current?.shift()
            : undefined;
        let startupLaunchPromise: Promise<void> | null = null;
        if (next.launchWrikeOnStart) {
          startupLaunchPromise = openStartupTabs(
            next.startupTabUrls,
            runBackgroundLaunch,
            firstColdLink,
          );
        } else {
          setScreen("files");
        }
        if (next.showLaunchSplash && !prefersReducedMotion && !splashEndedRef.current) {
          await new Promise<void>((resolve) => {
            const remainingFallbackMs = Math.max(
              0,
              LAUNCH_SPLASH_FALLBACK_MS + 100 - (Date.now() - launchBootAtRef.current),
            );
            if (remainingFallbackMs === 0 || splashEndedRef.current) {
              resolve();
              return;
            }
            let settled = false;
            const finishWait = () => {
              if (settled) return;
              settled = true;
              window.clearTimeout(fallbackTimer);
              splashResolverRef.current = null;
              resolve();
            };
            const fallbackTimer = window.setTimeout(finishWait, remainingFallbackMs);
            splashResolverRef.current = finishWait;
          });
        }
        if (cancelled) return;
        if (startupLaunchPromise) {
          await startupLaunchPromise;
        }
        if (cancelled) return;
        if (next.launchWrikeOnStart && runBackgroundLaunch && !shouldShowWelcome) {
          await revealActiveStartupWrikeView();
        }
        if (cancelled) return;
        if (!canRestoreSession) {
          canPersistSessionRef.current = true;
        }
        finishStartup();
      },
    ).catch((error) => {
      if (cancelled) return;
      void openPendingStartupLinks();
      setIsLaunchSplashVisible(false);
      setStorageWarning(`Unable to load preferences: ${String(error)}`);
    });
    const unsubscribers: Array<() => void> = [];
    const registerUnsubscriber = (promise: Promise<() => void>) => {
      void promise.then((unsubscribe) => {
        if (cancelled) {
          unsubscribe();
        } else {
          unsubscribers.push(unsubscribe);
        }
      });
    };
    registerUnsubscriber(subscribeToDownloads(refresh));
    registerUnsubscriber(
      subscribeToDownloadCompleted((record) => {
        setDownloads((current) =>
          current.some((item) => item.id === record.id) ? current : [record, ...current],
        );
        setSelectedId(record.id);
        if (
          record.previewed &&
          (record.kind === "pdf" || record.kind === "spreadsheet" || record.kind === "image")
        ) {
          setIsTopbarActionsMenuOpen(false);
          setTicketModal(null);
          setCompactFilesPane("preview");
          setPreviewFromWrike(true);
          setPreviewRevealKey((current) => current + 1);
          setScreen("files");
          window.requestAnimationFrame(() => {
            window.requestAnimationFrame(() => {
              void hideOnlyVisibleWrikeTabs([]);
            });
          });
        } else if (!record.previewed) {
          setNoticeDownload(record);
          setNotice(`Downloaded ${record.fileName}`);
          setHasRecentDownload(true);
        }
      }),
    );
    registerUnsubscriber(
      subscribeToOpenDownloadInFiles((downloadId) => {
        setSelectedId(downloadId);
        setHasRecentDownload(false);
        setIsTopbarActionsMenuOpen(false);
        setTicketModal(null);
        setCompactFilesPane("list");
        setScreen("files");
        window.requestAnimationFrame(() => {
          window.requestAnimationFrame(() => {
            void hideOnlyVisibleWrikeTabs([]);
          });
        });
      }),
    );
    registerUnsubscriber(
      subscribeToDownloadDeleted((id) => {
        evictPreviewById(id);
      }),
    );
    registerUnsubscriber(
      subscribeToDownloadErrors((message) => {
        setNotice(`Download was not added to Files: ${message}`);
      }),
    );
    registerUnsubscriber(
      subscribeToWrikeTabUpdates((update) => {
        setWrikeTabs((current) => applyWrikeTabUpdate(current, update));
        const cleanTitle = update.title.trim();
        const targetUrl = update.url?.trim() ?? "";
        if (targetUrl) {
          rememberWrikeRegionalHost(targetUrl);
        }
        if (
          targetUrl &&
          targetUrl !== "about:blank" &&
          !update.isTitleLoading &&
          cleanTitle &&
          cleanTitle !== "Wrike" &&
          cleanTitle !== "Read Only Mode" &&
          cleanTitle.toLowerCase() !== "privacy error"
        ) {
          const signature = `${targetUrl}::${cleanTitle}`;
          if (lastRecordedVisitRef.current.get(update.tabId) !== signature) {
            lastRecordedVisitRef.current.set(update.tabId, signature);
            const currentSettings = settingsRef.current;
            const now = new Date().toISOString();
            const { client, details } = extractWrikeTicketMetadata(cleanTitle, targetUrl);
            const existingIndex = currentSettings.visitHistory.findIndex(
              (entry) => entry.url === targetUrl,
            );
            let nextHistory: VisitHistoryEntry[];
            if (existingIndex >= 0) {
              const existing = currentSettings.visitHistory[existingIndex];
              const updated: VisitHistoryEntry = {
                ...existing,
                title: cleanTitle,
                client: client ?? existing.client,
                details: details ?? existing.details,
                lastVisitedAt: now,
                visitCount: existing.visitCount + 1,
              };
              nextHistory = [
                updated,
                ...currentSettings.visitHistory.filter((_, idx) => idx !== existingIndex),
              ];
            } else {
              nextHistory = [
                {
                  id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
                  title: cleanTitle,
                  url: targetUrl,
                  client,
                  details,
                  lastVisitedAt: now,
                  visitCount: 1,
                },
                ...currentSettings.visitHistory,
              ].slice(0, 250);
            }
            const nextSettings = { ...currentSettings, visitHistory: nextHistory };
            settingsRef.current = nextSettings;
            setSettings(nextSettings);
            void saveSettings(nextSettings).catch(() => undefined);
          }
        }
      }),
    );
    registerUnsubscriber(
      subscribeToSettingsUpdates((next) => {
        settingsRef.current = next;
        setSettings(next);
      }),
    );
    registerUnsubscriber(
      subscribeToOpenInNewTab(openIncomingTab),
    );
    registerUnsubscriber(
      subscribeToShareUrl((url) => {
        if (navigator.share) {
          void navigator.share({ title: "Wrike", url }).catch(() => undefined);
        } else {
          void navigator.clipboard
            ?.writeText(url)
            .then(() => {
              setNotice("Link copied to clipboard for sharing.");
            })
            .catch(() => undefined);
        }
      }),
    );
    registerUnsubscriber(
      subscribeToWrikeShortcuts((shortcut) => {
        shortcutHandlerRef.current(shortcut);
      }),
    );
    return () => {
      cancelled = true;
      for (const unsubscribe of unsubscribers) {
        unsubscribe();
      }
    };
  }, []);

  const pinnedDownloadIdsKey = useMemo(
    () => settings.pinnedDownloadIds.join(","),
    [settings.pinnedDownloadIds],
  );

  useEffect(() => {
    if (screen !== "settings") {
      return;
    }
    let live = true;
    void getDownloadsStorageStats()
      .then((stats) => {
        if (live) {
          setDownloadsStats(stats);
        }
      })
      .catch(() => undefined);
    void getStoragePaths()
      .then((paths) => {
        if (live) {
          setStoragePaths(paths);
        }
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [screen, downloads, pinnedDownloadIdsKey]);

  useEffect(() => {
    const now = Date.now();
    if (settings.suspendSelectedTabOnLocalScreens && (screen === "files" || screen === "finance")) {
      tabLastActiveAtRef.current.set(activeWrikeTabId, now);
      return;
    }
    const visibleIds =
      screen === "wrike" ? visibleWrikeTabIds(wrikeSplit, activeWrikeTabId) : [activeWrikeTabId];
    for (const tabId of visibleIds) {
      if (tabId) {
        tabLastActiveAtRef.current.set(tabId, now);
        if (suspendedTabIdsRef.current.has(tabId) || pendingSuspendTabIdsRef.current.has(tabId)) {
          void resumeWrikeTab(tabId).catch(() => undefined);
        }
      }
    }
    if (visibleIds.length) {
      setSuspendedTabIds((current) =>
        current.some((id) => visibleIds.includes(id))
          ? current.filter((id) => !visibleIds.includes(id))
          : current,
      );
    }
    // Measure inactivity from leaving a visible pane, even after a long read.
    const activity = tabLastActiveAtRef.current;
    return () => {
      const leftAt = Date.now();
      for (const id of visibleIds) {
        if (activity.has(id)) activity.set(id, leftAt);
      }
    };
  }, [activeWrikeTabId, screen, wrikeSplit, settings.suspendSelectedTabOnLocalScreens]);

  useEffect(() => {
    if (!isDesktopRuntime() || settings.suspendInactiveTabsMinutes <= 0) {
      return;
    }
    const preference = settings.suspendInactiveTabsMinutes;
    let live = true;
    let sampling = false;
    const protectedTabIds = () => {
      const currentScreen = screenRef.current;
      if (currentScreen === "wrike") return visibleWrikeTabIds();
      if (settingsRef.current.suspendSelectedTabOnLocalScreens && (currentScreen === "files" || currentScreen === "finance")) {
        return [];
      }
      return [activeWrikeTabIdRef.current];
    };
    const checkIdle = async () => {
      if (sampling) return;
      if (preference === ADAPTIVE) {
        sampling = true;
        pressure.current = await memoryPressure().catch(() => null);
        sampling = false;
        if (!live) return;
        if ((pressure.current ?? 0) >= 85 && screenRef.current === "wrike" && !sidePreview) {
          clearAllPreviewCaches();
        }
      }
      const thresholdMs = idleMinutes(preference, pressure.current) * 60_000;
      const now = Date.now();
      const activeIds = new Set(protectedTabIds());
      const alreadySuspended = suspendedTabIdsRef.current;
      const toSuspend: string[] = [];
      for (const tab of wrikeTabsRef.current) {
        if (
          !initializedTabIdsRef.current.has(tab.id) ||
          activeIds.has(tab.id) ||
          alreadySuspended.has(tab.id) ||
          pendingSuspendTabIdsRef.current.has(tab.id)
        ) {
          continue;
        }
        const lastActiveAt = tabLastActiveAtRef.current.get(tab.id);
        if (lastActiveAt === undefined) {
          tabLastActiveAtRef.current.set(tab.id, now);
          continue;
        }
        if (now - lastActiveAt >= thresholdMs) {
          toSuspend.push(tab.id);
        }
      }
      if (!toSuspend.length) {
        return;
      }
      for (const tabId of toSuspend) {
        pendingSuspendTabIdsRef.current.add(tabId);
        void suspendWrikeTab(tabId)
          .then((didSuspend) => {
            pendingSuspendTabIdsRef.current.delete(tabId);
            if (!didSuspend) {
              return;
            }
            if (protectedTabIds().includes(tabId)) {
              void resumeWrikeTab(tabId).catch(() => undefined);
              return;
            }
            setSuspendedTabIds((current) =>
              current.includes(tabId) ? current : [...current, tabId],
            );
          })
          .catch(() => {
            pendingSuspendTabIdsRef.current.delete(tabId);
          });
      }
    };
    void checkIdle();
    const timer = window.setInterval(() => void checkIdle(), 30_000);
    return () => { live = false; window.clearInterval(timer); };
  }, [settings.suspendInactiveTabsMinutes, settings.suspendSelectedTabOnLocalScreens, sidePreview]);

  useEffect(() => {
    if (screen !== "wrike" || sidePreview) return;
    const timer = window.setTimeout(clearAllPreviewCaches, 5 * 60_000);
    return () => window.clearTimeout(timer);
  }, [screen, sidePreview]);

  useEffect(() => {
    const closeMenu = () => {
      setTabMenu(null);
      void closeTopbarActionsMenu();
    };
    const closeOnEscape = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") {
        closeMenu();
      }
    };
    window.addEventListener("click", closeMenu);
    window.addEventListener("resize", closeMenu);
    window.addEventListener("keydown", closeOnEscape);
    return () => {
      window.removeEventListener("click", closeMenu);
      window.removeEventListener("resize", closeMenu);
      window.removeEventListener("keydown", closeOnEscape);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    let resizeTimer: number | undefined;
    let maxCheckTimer: number | undefined;
    let unlistenResize: (() => void) | undefined;
    const syncWrikeBounds = () => {
      if (!isDesktopRuntime() || pendingStartupLinksRef.current !== null) {
        return;
      }
      window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(() => void resizeCurrentWrikeTabs().catch(() => undefined), 80);
    };
    if (isDesktopRuntime()) {
      const appWindow = getCurrentWindow();
      void appWindow.isMaximized().then(setIsWindowMaximized).catch(() => undefined);
      void appWindow
        .onResized(() => {
          window.clearTimeout(maxCheckTimer);
          maxCheckTimer = window.setTimeout(() => {
            void appWindow.isMaximized().then(setIsWindowMaximized).catch(() => undefined);
          }, 80);
        })
        .then((dispose) => {
          if (cancelled) {
            dispose();
          } else {
            unlistenResize = dispose;
          }
        });
    }
    window.addEventListener("resize", syncWrikeBounds);
    return () => {
      cancelled = true;
      window.clearTimeout(resizeTimer);
      window.clearTimeout(maxCheckTimer);
      unlistenResize?.();
      window.removeEventListener("resize", syncWrikeBounds);
    };
  }, []);

  const visibleDownloads = useMemo(
    () =>
      filterAndSortDownloads(
        downloads,
        filter,
        deferredSearch,
        settings.pinnedDownloadIds,
        showPreviewedFiles,
      ),
    [deferredSearch, downloads, filter, settings.pinnedDownloadIds, showPreviewedFiles],
  );

  const comparable = useMemo(() => screen === "files"
    ? downloads.filter(file => file.kind === "pdf" || file.kind === "spreadsheet") : [], [screen, downloads]);
  const pair = comparison?.map(id => comparable.find(file => file.id === id));
  const selectedRecord =
    (previewFromWrike ? downloads.find((record) => record.id === selectedId) : undefined) ??
    visibleDownloads.find((record) => record.id === selectedId) ??
    visibleDownloads[0] ??
    null;

  function normalizedStartupUrls(urls = settingsRef.current.startupTabUrls) {
    return normalizeStartupUrlsShared(urls).map((url) => preferredWrikeUrl(url));
  }

  function isWrikeHomepageUrl(rawUrl: string): boolean {
    try {
      const parsed = new URL(rawUrl);
      const isWrikeHost =
        parsed.hostname === "wrike.com" || parsed.hostname.endsWith(".wrike.com");
      if (!isWrikeHost || !parsed.pathname.endsWith("/workspace.htm")) {
        return false;
      }
      if (parsed.searchParams.has("id") || /\bid=\d+/i.test(parsed.hash)) {
        return false;
      }
      return true;
    } catch {
      return false;
    }
  }

  function hasRestorableSession(
    session: WrikeSession | null,
    startupUrls = settings.startupTabUrls,
    launchOnStart = settings.launchWrikeOnStart,
  ): session is WrikeSession {
    if (!session?.tabs.some((tab) => normalizeUrlInput(tab.url ?? ""))) {
      return false;
    }
    if (launchOnStart && !session.split) {
      const expected = normalizedStartupUrls(startupUrls);
      if (
        session.tabs.length === expected.length &&
        session.tabs.every((tab, index) => {
          if (tab.mode !== "standard") {
            return false;
          }
          const actualUrl = normalizeUrlInput(tab.url ?? "");
          if (!actualUrl) {
            return false;
          }
          if (actualUrl.replace(/\/$/, "") === expected[index].replace(/\/$/, "")) {
            return true;
          }
          return isWrikeHomepageUrl(expected[index]) && isWrikeHomepageUrl(actualUrl);
        })
      ) {
        return false;
      }
    }
    return true;
  }

  function wrikeModeForUrl(url: string): WrikeTabMode {
    return url === READ_ONLY_URL ? "readOnly" : "standard";
  }

  function createWrikeTab(tabId: string, title: string, url: string, mode = wrikeModeForUrl(url)): WrikeTab {
    return {
      id: tabId,
      title,
      url,
      canGoBack: false,
      canGoForward: false,
      isTitleLoading: mode === "standard",
      mode,
    };
  }

  function createTabId(prefix: string) {
    tabIdCounterRef.current += 1;
    return `${prefix}-${Date.now().toString(36)}-${tabIdCounterRef.current.toString(36)}`;
  }

  function wrikeSessionSignature(session: {
    tabs: Array<{ id: string; title: string; url: string | null; mode: string }>;
    activeTabId: string;
    split: WrikeSplit | null;
  }): string {
    return JSON.stringify({
      tabs: session.tabs.map((tab) => ({
        id: tab.id,
        title: tab.title,
        url: tab.url,
        mode: tab.mode,
      })),
      activeTabId: session.activeTabId,
      split: session.split,
    });
  }

  function currentWrikeSession(): WrikeSession {
    return {
      tabs: wrikeTabsRef.current.map((tab) => ({
        id: tab.id,
        title: tab.title,
        url: tab.url ?? normalizedStartupUrls()[0],
        mode: tab.mode,
      })),
      activeTabId: activeWrikeTabIdRef.current,
      split: wrikeSplitRef.current,
      savedAt: new Date().toISOString(),
    };
  }

  async function persistWrikeSessionIfChanged() {
    const session = currentWrikeSession();
    const signature = wrikeSessionSignature(session);
    if (signature === lastSavedSessionSignatureRef.current) {
      return;
    }
    await saveWrikeSession(session);
    lastSavedSessionSignatureRef.current = signature;
  }

  async function hideOnlyVisibleWrikeTabs(keepIds: string[] = []) {
    const keepSet = new Set(keepIds);
    const toHide = Array.from(visibleWrikeTabIdsRef.current).filter((id) => !keepSet.has(id));
    visibleWrikeTabIdsRef.current = new Set(
      Array.from(visibleWrikeTabIdsRef.current).filter((id) => keepSet.has(id)),
    );
    if (toHide.length) {
      await hideWrike(toHide);
    }
  }

  async function revealActiveStartupWrikeView() {
    const activeId = activeWrikeTabIdRef.current;
    if (!activeId) return;
    await resizeWrikeTabs(
      currentWrikeLayouts(null, activeId),
      topBannerInsetRef.current,
      wrikeSplitRatioRef.current,
    ).catch(() => undefined);
    await launchWrike(activeId, undefined, false);
    visibleWrikeTabIdsRef.current.add(activeId);
    await hideOnlyVisibleWrikeTabs([activeId]);
  }

  async function openWrikeTabSet(
    nextTabs: WrikeTab[],
    nextActiveTabId: string,
    nextSplit: WrikeSplit | null,
    background = false,
  ) {
    const nextIds = new Set(nextTabs.map((tab) => tab.id));
    const oldTabs = wrikeTabsRef.current.filter((tab) => !nextIds.has(tab.id));
    await Promise.all(oldTabs.map((tab) => closeWrikeTab(tab.id).catch(() => undefined)));
    for (const oldTab of oldTabs) {
      initializedTabIdsRef.current.delete(oldTab.id);
      visibleWrikeTabIdsRef.current.delete(oldTab.id);
      pendingSuspendTabIdsRef.current.delete(oldTab.id);
      tabLastActiveAtRef.current.delete(oldTab.id);
    }
    const visibleIds =
      nextSplit && nextIds.has(nextSplit.leftTabId) && nextIds.has(nextSplit.rightTabId)
        ? [nextSplit.leftTabId, nextSplit.rightTabId]
        : [nextActiveTabId];
    const visibleIdSet = new Set(visibleIds);
    const preparedTabs = nextTabs.map((tab) =>
      visibleIdSet.has(tab.id) ? tab : { ...tab, isTitleLoading: false },
    );
    wrikeTabsRef.current = preparedTabs;
    syncWrikeSplitRef(nextSplit);
    syncActiveWrikeTabId(nextActiveTabId);
    setWrikeTabs(preparedTabs);
    setScreen("wrike");
    const visibleTabs = preparedTabs.filter((tab) => visibleIdSet.has(tab.id));
    const launchOrder = [
      ...visibleTabs.filter((tab) => tab.id === nextActiveTabId),
      ...visibleTabs.filter((tab) => tab.id !== nextActiveTabId),
    ];
    await Promise.all(
      launchOrder.map(async (tab) => {
        await launchWrike(
          tab.id,
          tab.mode === "readOnly" ? READ_ONLY_URL : preferredWrikeUrl(tab.url ?? WRIKE_HOME),
          background,
        );
        initializedTabIdsRef.current.add(tab.id);
        tabLastActiveAtRef.current.set(tab.id, Date.now());
        if (!background) {
          visibleWrikeTabIdsRef.current.add(tab.id);
        }
      }),
    );
    if (background) return;
    const currentVisibleIds = visibleWrikeTabIds();
    await resizeWrikeTabs(
      currentWrikeLayouts(),
      topBannerInsetRef.current,
      wrikeSplitRatioRef.current,
    ).catch(() => undefined);
    await hideOnlyVisibleWrikeTabs(currentVisibleIds);
    if (
      currentVisibleIds.includes(activeWrikeTabIdRef.current) &&
      initializedTabIdsRef.current.has(activeWrikeTabIdRef.current)
    ) {
      await focusWrikeTab(activeWrikeTabIdRef.current).catch(() => undefined);
    }
  }

  async function openStartupTabs(
    urls = settings.startupTabUrls,
    background = false,
    coldLinkUrl?: string,
  ) {
    const nextTabs = normalizedStartupUrls(urls).map((url, index) =>
      createWrikeTab(
        index === 0 ? "home" : `startup-${Date.now().toString(36)}-${index}`,
        index === 0 ? "Wrike" : `Startup tab ${index + 1}`,
        url,
      ),
    );
    if (coldLinkUrl) {
      const id = taskId(coldLinkUrl);
      const matching = id && nextTabs.find(tab => taskId(tab.url) === id);
      if (matching) return openWrikeTabSet(nextTabs, matching.id, null, background);
      const linkTab = createWrikeTab(
        createTabId("tab"),
        `New tab ${nextTabs.length + 1}`,
        coldLinkUrl,
      );
      nextTabs.push(linkTab);
      await openWrikeTabSet(nextTabs, linkTab.id, null, background);
      return;
    }
    await openWrikeTabSet(nextTabs, nextTabs[0].id, null, background);
  }

  async function restorePreviousSession(session: WrikeSession) {
    const seen = new Set<string>();
    const nextTabs = session.tabs
      .map((tab, index) => {
        const url = preferredWrikeUrl(normalizeUrlInput(tab.url ?? "") ?? WRIKE_HOME);
        const fallbackId = index === 0 ? "home" : `restored-${Date.now().toString(36)}-${index}`;
        const candidateId = /^[a-zA-Z0-9-]+$/.test(tab.id) ? tab.id : fallbackId;
        const id = seen.has(candidateId) ? fallbackId : candidateId;
        seen.add(id);
        return createWrikeTab(id, tab.title || (index === 0 ? "Wrike" : `Restored tab ${index + 1}`), url, tab.mode);
      })
      .filter((tab) => tab.url);
    if (!nextTabs.length) {
      setSessionPrompt(null);
      canPersistSessionRef.current = true;
      return;
    }
    const tabIds = new Set(nextTabs.map((tab) => tab.id));
    const nextActiveTabId = tabIds.has(session.activeTabId) ? session.activeTabId : nextTabs[0].id;
    const nextSplit =
      session.split &&
      tabIds.has(session.split.leftTabId) &&
      tabIds.has(session.split.rightTabId) &&
      session.split.leftTabId !== session.split.rightTabId
        ? session.split
        : null;
    setSessionPrompt(null);
    canPersistSessionRef.current = false;
    await openWrikeTabSet(nextTabs, nextActiveTabId, nextSplit);
    canPersistSessionRef.current = true;
    await persistWrikeSessionIfChanged().catch(() => undefined);
  }

  function dismissSessionPrompt() {
    setSessionPrompt(null);
    canPersistSessionRef.current = true;
    void persistWrikeSessionIfChanged().catch(() => undefined);
  }

  function syncWrikeSplitRef(next: WrikeSplit | null) {
    wrikeSplitRef.current = next;
    setWrikeSplit(next);
  }

  function syncActiveWrikeTabId(next: string) {
    activeWrikeTabIdRef.current = next;
    setActiveWrikeTabId(next);
  }

  function wrikeTabExists(tabId: string) {
    return wrikeTabsRef.current.some((tab) => tab.id === tabId);
  }

  function visibleWrikeTabIds(split = wrikeSplitRef.current, activeTabId = activeWrikeTabIdRef.current) {
    if (split && wrikeTabExists(split.leftTabId) && wrikeTabExists(split.rightTabId)) {
      return [split.leftTabId, split.rightTabId];
    }
    return wrikeTabExists(activeTabId) ? [activeTabId] : [wrikeTabsRef.current[0]?.id].filter(Boolean);
  }

  function currentWrikeLayouts(
    split = wrikeSplitRef.current,
    activeTabId = activeWrikeTabIdRef.current,
  ): WrikeTabLayout[] {
    if (split && wrikeTabExists(split.leftTabId) && wrikeTabExists(split.rightTabId)) {
      return [
        { tabId: split.leftTabId, pane: "left" },
        { tabId: split.rightTabId, pane: "right" },
      ];
    }
    return visibleWrikeTabIds(null, activeTabId).map((tabId) => ({
      tabId,
      pane: showSidePreview && tabId === sidePreview?.tabId ? "previewLeft" : "full",
    }));
  }

  async function resizeCurrentWrikeTabs() {
    await resizeWrikeTabs(
      currentWrikeLayouts(),
      topBannerInsetRef.current,
      wrikeSplitRatioRef.current,
    );
  }

  function companionTabId(tabId: string, preferred?: string | null) {
    if (preferred && preferred !== tabId && wrikeTabExists(preferred)) {
      return preferred;
    }
    const split = wrikeSplitRef.current;
    const splitCompanion =
      split?.leftTabId === tabId
        ? split.rightTabId
        : split?.rightTabId === tabId
          ? split.leftTabId
          : null;
    if (splitCompanion && wrikeTabExists(splitCompanion)) {
      return splitCompanion;
    }
    return wrikeTabsRef.current.find((tab) => tab.id !== tabId)?.id ?? null;
  }

  async function showWrikeSplit(nextSplit: WrikeSplit, focusTabId: string) {
    const gen = ++screenGenerationRef.current;
    syncWrikeSplitRef(nextSplit);
    syncActiveWrikeTabId(focusTabId);
    setScreen("wrike");
    const visibleIds = [nextSplit.leftTabId, nextSplit.rightTabId];
    const launchOrder =
      focusTabId === nextSplit.leftTabId
        ? [nextSplit.leftTabId, nextSplit.rightTabId]
        : [nextSplit.rightTabId, nextSplit.leftTabId];
    await Promise.all(
      launchOrder.map(async (tabId) => {
        const tab = wrikeTabsRef.current.find((candidate) => candidate.id === tabId);
        const needsInit = !initializedTabIdsRef.current.has(tabId);
        const launchUrl =
          tab?.mode === "readOnly"
            ? READ_ONLY_URL
            : needsInit
              ? preferredWrikeUrl(tab?.url ?? WRIKE_HOME)
              : undefined;
        if (needsInit && tab?.mode === "standard") {
          setWrikeTabs((current) =>
            current.map((item) => (item.id === tabId ? { ...item, isTitleLoading: true } : item)),
          );
        }
        await launchWrike(tabId, launchUrl);
        initializedTabIdsRef.current.add(tabId);
        visibleWrikeTabIdsRef.current.add(tabId);
        tabLastActiveAtRef.current.set(tabId, Date.now());
      }),
    );
    await resizeWrikeTabs(
      currentWrikeLayouts(nextSplit, focusTabId),
      topBannerInsetRef.current,
      wrikeSplitRatioRef.current,
    ).catch(() => undefined);
    await hideOnlyVisibleWrikeTabs(visibleIds);
    if (screenGenerationRef.current !== gen) {
      await hideOnlyVisibleWrikeTabs([]).catch(() => undefined);
      return;
    }
    await focusWrikeTab(focusTabId).catch(() => undefined);
  }

  async function restoreWrikeView() {
    setPreviewFromWrike(false);
    const split = wrikeSplitRef.current;
    if (split && wrikeTabExists(split.leftTabId) && wrikeTabExists(split.rightTabId)) {
      await showWrikeSplit(split, activeWrikeTabIdRef.current);
      return;
    }
    await showWrike(activeWrikeTabIdRef.current);
  }

  const favoriteUrls = useMemo(
    () => new Set(settings.favoriteTickets.map((item) => item.url)),
    [settings.favoriteTickets],
  );

  function isTabFavorited(tab: WrikeTab): boolean {
    const targetUrl = tab.url ?? "";
    return Boolean(targetUrl && favoriteUrls.has(targetUrl));
  }

  function toggleFavoriteTab(tab: WrikeTab) {
    const current = settingsRef.current;
    const targetUrl = tab.url ?? normalizedStartupUrls()[0];
    if (!targetUrl) {
      return;
    }
    const exists = current.favoriteTickets.some((item) => item.url === targetUrl);
    let nextFavorites: FavoriteTicket[];
    if (exists) {
      nextFavorites = current.favoriteTickets.filter((item) => item.url !== targetUrl);
    } else {
      const cleanTitle = tab.title.trim() || "Wrike";
      const { client, details } = extractWrikeTicketMetadata(cleanTitle, targetUrl);
      nextFavorites = [
        {
          id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
          title: cleanTitle,
          url: targetUrl,
          client,
          details,
          addedAt: new Date().toISOString(),
        },
        ...current.favoriteTickets,
      ];
    }
    void updateSettings({ ...current, favoriteTickets: nextFavorites }, { silent: true });
  }

  async function openTicketModal(mode: "favorites" | "history") {
    setIsTopbarActionsMenuOpen(false);
    setTabMenu(null);
    if (ticketModal === mode) {
      await closeTicketModal();
      return;
    }
    if (screen === "wrike") {
      await hideOnlyVisibleWrikeTabs([]);
    }
    setTicketModal(mode);
  }

  async function closeTicketModal() {
    setTicketModal(null);
    if (screen === "wrike") {
      await restoreWrikeView();
    }
  }

  async function openPendingStartupLinks() {
    const pending = pendingStartupLinksRef.current ?? [];
    pendingStartupLinksRef.current = null;
    for (const url of pending) {
      await addWrikeTab(url).catch((error) => setNotice(`Unable to open Wrike link: ${String(error)}`));
    }
  }

  async function dismissWelcomeModal(openSettings: boolean) {
    setWelcomeMode(null);
    if (welcomeMode === "preview") return;
    try {
      if (openSettings) {
        await showLocalScreen("settings");
      } else if (screen === "wrike") {
        await restoreWrikeView();
      }
    } catch (error) {
      setNotice(`Unable to open the workspace: ${String(error)}`);
    } finally {
      await openPendingStartupLinks();
    }
  }

  async function openTicketUrl(url: string, title?: string) {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:" ||
      !(parsed.hostname === "wrike.com" || parsed.hostname.endsWith(".wrike.com"))) {
      throw new Error("Choose an HTTPS Wrike ticket link.");
    }
    setTicketModal(null);
    const tabs = wrikeTabsRef.current;
    const key = taskKey(url);
    const existing = tabs.find((tab) => tab.mode === "standard" && taskKey(tab.url) === key);
    if (existing) {
      await showWrike(existing.id);
      return;
    }
    const currentActive = tabs.find((tab) => tab.id === activeWrikeTabIdRef.current);
    const targetTab =
      (currentActive && currentActive.mode === "standard" ? currentActive : null) ??
      tabs.find((tab) => tab.id === "home" && tab.mode === "standard") ??
      tabs.find((tab) => tab.mode === "standard") ??
      tabs[0] ??
      INITIAL_WRIKE_TAB;
    syncWrikeSplitRef(null);
    syncActiveWrikeTabId(targetTab.id);
    setScreen("wrike");
    setWrikeTabs((current) =>
      current.map((tab) =>
        tab.id === targetTab.id
          ? {
              ...tab,
              title: title?.trim() || tab.title,
              url,
              isTitleLoading: true,
              mode: "standard",
            }
          : tab,
      ),
    );
    await resizeWrikeTabs(
      currentWrikeLayouts(null, targetTab.id),
      topBannerInsetRef.current,
      wrikeSplitRatioRef.current,
    ).catch(() => undefined);
    await navigateWrikeTab(url, targetTab.id);
    initializedTabIdsRef.current.add(targetTab.id);
    visibleWrikeTabIdsRef.current.add(targetTab.id);
    tabLastActiveAtRef.current.set(targetTab.id, Date.now());
    await hideOnlyVisibleWrikeTabs([targetTab.id]);
  }

  function removeFavoriteUrl(url: string) {
    const current = settingsRef.current;
    void updateSettings(
      {
        ...current,
        favoriteTickets: current.favoriteTickets.filter((item) => item.url !== url),
      },
      { silent: true },
    );
  }

  function clearVisitHistory() {
    lastRecordedVisitRef.current.clear();
    const current = settingsRef.current;
    void updateSettings(
      {
        ...current,
        visitHistory: [],
      },
      { silent: true },
    );
  }

  async function handleResetApp() {
    try {
      const defaults = await resetApp();
      settingsRef.current = defaults;
      setSettings(defaults);
      setSessionPrompt(null);
      setTicketModal(null);
      lastRecordedVisitRef.current.clear();
      tabLastActiveAtRef.current.clear();
      pendingSuspendTabIdsRef.current.clear();
      for (const id of [...initializedTabIdsRef.current]) {
        if (id !== INITIAL_WRIKE_TAB.id) {
          initializedTabIdsRef.current.delete(id);
        }
      }
      setSuspendedTabIds([]);
      setSearch("");
      setFilter("all");
      for (const tab of wrikeTabsRef.current) {
        if (tab.id !== INITIAL_WRIKE_TAB.id) {
          await closeWrikeTab(tab.id).catch(() => undefined);
        }
      }
      syncWrikeSplitRef(null);
      wrikeTabsRef.current = [INITIAL_WRIKE_TAB];
      setWrikeTabs([INITIAL_WRIKE_TAB]);
      syncActiveWrikeTabId(INITIAL_WRIKE_TAB.id);
      setNotice("ABW has been reset to default settings.");
    } catch (error) {
      setStorageWarning(`Unable to reset ABW: ${String(error)}`);
    }
  }

  async function splitWrikeTab(tabId: string, side: WrikePaneSide) {
    const otherTabId = companionTabId(tabId, activeWrikeTabIdRef.current);
    if (!otherTabId) {
      setNotice("Open another tab to use split view.");
      return;
    }
    const nextSplit =
      side === "left"
        ? { leftTabId: tabId, rightTabId: otherTabId }
        : { leftTabId: otherTabId, rightTabId: tabId };
    setTabMenu(null);
    await closeTopbarActionsMenu();
    await showWrikeSplit(nextSplit, tabId);
  }

  async function exitSplitView(focusTabId = activeWrikeTabIdRef.current) {
    syncWrikeSplitRef(null);
    await showWrike(focusTabId);
  }

  async function swapWrikeSplit() {
    const split = wrikeSplitRef.current;
    if (!split) {
      return;
    }
    const nextSplit: WrikeSplit = {
      leftTabId: split.rightTabId,
      rightTabId: split.leftTabId,
    };
    await showWrikeSplit(nextSplit, activeWrikeTabIdRef.current);
  }

  async function resetWrikeSplitRatio() {
    wrikeSplitRatioRef.current = 0.5;
    setWrikeSplitRatio(0.5);
    wrikeSurfaceRef.current?.style.setProperty("--wrike-split-ratio", "0.5");
    try {
      window.localStorage.setItem("abw.wrikeSplitRatio", "0.5");
    } catch {
      // ignore storage errors
    }
    if (isDesktopRuntime()) {
      await resizeWrikeTabs(currentWrikeLayouts(), topBannerInsetRef.current, 0.5).catch(
        () => undefined,
      );
    }
  }

  function startWrikeSplitResize(event: ReactPointerEvent<HTMLDivElement>) {
    if (event.button !== 0 || !wrikeSplitRef.current) {
      return;
    }
    event.preventDefault();
    wrikeSplitDragCleanupRef.current?.();
    const divider = event.currentTarget;
    const pointerId = event.pointerId;
    try {
      divider.setPointerCapture(pointerId);
    } catch {
      // ignore if capture is unavailable
    }
    let latest = wrikeSplitRatioRef.current;
    let rafId = 0;
    setIsResizingWrikeSplit(true);

    const applyRatio = (ratio: number) => {
      if (isDesktopRuntime()) {
        void resizeWrikeTabs(currentWrikeLayouts(), topBannerInsetRef.current, ratio).catch(
          () => undefined,
        );
      }
    };

    const onMove = (moveEvent: PointerEvent) => {
      const usableWidth = Math.max(200, window.innerWidth - 8);
      const raw = (moveEvent.clientX - 4) / usableWidth;
      latest = Math.round(Math.min(0.75, Math.max(0.25, raw)) * 10000) / 10000;
      wrikeSplitRatioRef.current = latest;
      wrikeSurfaceRef.current?.style.setProperty("--wrike-split-ratio", String(latest));
      if (!rafId) {
        rafId = window.requestAnimationFrame(() => {
          rafId = 0;
          applyRatio(latest);
        });
      }
    };

    const cleanup = () => {
      if (rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", finish);
      window.removeEventListener("pointercancel", finish);
      try {
        if (divider.hasPointerCapture(pointerId)) {
          divider.releasePointerCapture(pointerId);
        }
      } catch {
        // ignore release failures
      }
      wrikeSplitDragCleanupRef.current = null;
    };

    const finish = () => {
      cleanup();
      setIsResizingWrikeSplit(false);
      setWrikeSplitRatio(latest);
      wrikeSplitRatioRef.current = latest;
      try {
        window.localStorage.setItem("abw.wrikeSplitRatio", String(latest));
      } catch {
        // ignore storage errors
      }
      applyRatio(latest);
    };

    wrikeSplitDragCleanupRef.current = cleanup;
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", finish);
    window.addEventListener("pointercancel", finish);
  }

  function recordLatency(kind: "warm" | "quick", started: number) {
    const list = samples.current[kind];
    list.push(performance.now() - started);
    if (list.length > 64) list.shift();
  }

  async function showWrike(tabId = activeWrikeTabId) {
    const started = performance.now();
    const warm = initializedTabIdsRef.current.has(tabId) && !suspendedTabIdsRef.current.has(tabId);
    await switchWrike(tabId);
    if (warm && activeWrikeTabIdRef.current === tabId) recordLatency("warm", started);
  }

  async function switchWrike(tabId: string) {
    const gen = ++screenGenerationRef.current;
    const tabs = wrikeTabsRef.current;
    const tab = tabs.find((candidate) => candidate.id === tabId);
    const split = wrikeSplitRef.current;
    if (split && (split.leftTabId === tabId || split.rightTabId === tabId)) {
      if (
        !visibleWrikeTabIdsRef.current.has(split.leftTabId) ||
        !visibleWrikeTabIdsRef.current.has(split.rightTabId)
      ) {
        await showWrikeSplit(split, tabId);
        return;
      }
      syncActiveWrikeTabId(tabId);
      setScreen("wrike");
      await focusWrikeTab(tabId);
      await hideOnlyVisibleWrikeTabs([split.leftTabId, split.rightTabId]);
      return;
    }
    syncWrikeSplitRef(null);
    syncActiveWrikeTabId(tabId);
    setScreen("wrike");
    const needsInit = !initializedTabIdsRef.current.has(tabId);
    const launchUrl =
      tab?.mode === "readOnly"
        ? READ_ONLY_URL
        : needsInit
          ? preferredWrikeUrl(tab?.url ?? WRIKE_HOME)
          : undefined;
    if (needsInit && tab?.mode === "standard") {
      setWrikeTabs((current) =>
        current.map((item) => (item.id === tabId ? { ...item, isTitleLoading: true } : item)),
      );
    }
    await resizeWrikeTabs(
      currentWrikeLayouts(null, tabId),
      topBannerInsetRef.current,
      wrikeSplitRatioRef.current,
    ).catch(() => undefined);
    await Promise.all([
      launchWrike(tabId, launchUrl),
      hideOnlyVisibleWrikeTabs([tabId]),
    ]);
    initializedTabIdsRef.current.add(tabId);
    visibleWrikeTabIdsRef.current.add(tabId);
    tabLastActiveAtRef.current.set(tabId, Date.now());
    if (screenGenerationRef.current !== gen) {
      await hideOnlyVisibleWrikeTabs([]).catch(() => undefined);
    }
  }

  async function showWrikeHome() {
    const gen = ++screenGenerationRef.current;
    const tabId = activeWrikeTabId;
    setIsTopbarActionsMenuOpen(false);
    syncWrikeSplitRef(null);
    syncActiveWrikeTabId(tabId);
    setScreen("wrike");
    setWrikeTabs((current) =>
      current.map((tab) => (tab.id === tabId ? { ...tab, mode: "standard" } : tab)),
    );
    await resizeWrikeTabs(
      currentWrikeLayouts(null, tabId),
      topBannerInsetRef.current,
      wrikeSplitRatioRef.current,
    ).catch(() => undefined);
    try {
      await navigateWrikeTab(preferredWrikeUrl(WRIKE_HOME), tabId);
    } catch {
      await wakeVisibleWrikeTabs();
    }
    initializedTabIdsRef.current.add(tabId);
    visibleWrikeTabIdsRef.current.add(tabId);
    tabLastActiveAtRef.current.set(tabId, Date.now());
    await hideOnlyVisibleWrikeTabs([tabId]);
    if (screenGenerationRef.current !== gen) {
      await hideOnlyVisibleWrikeTabs([]).catch(() => undefined);
    }
  }

  async function showLocalScreen(next: Exclude<Screen, "wrike">) {
    const gen = ++screenGenerationRef.current;
    setIsTopbarActionsMenuOpen(false);
    setTicketModal(null);
    setPreviewFromWrike(false);
    if (next === "files") {
      setCompactFilesPane("list");
    }
    setScreen(next);
    await new Promise<void>((resolve) => window.requestAnimationFrame(() => resolve()));
    if (screenGenerationRef.current === gen) {
      await hideOnlyVisibleWrikeTabs([]);
    }
  }

  async function openRecordSourceTask(record: DownloadRecord) {
    setIsTopbarActionsMenuOpen(false);
    if (record.sourceUrl) {
      await openTicketUrl(record.sourceUrl);
    } else {
      await restoreWrikeView();
    }
  }

  async function previewBesideTask(record: DownloadRecord) {
    try {
      await openRecordSourceTask(record);
      syncWrikeSplitRef(null);
      await hideOnlyVisibleWrikeTabs([activeWrikeTabIdRef.current]);
      setSidePreview({ record, tabId: activeWrikeTabIdRef.current });
    } catch (error) {
      setNotice(`Unable to open task preview: ${String(error)}`);
    }
  }

  async function addWrikeTab(initialUrl?: string, restoredTab?: WrikeTab, duplicate = false) {
    const tabs = wrikeTabsRef.current;
    const id = !duplicate && !restoredTab && initialUrl && taskId(initialUrl);
    const existing = id && tabs.find(tab => tab.mode === "standard" && taskId(tab.url) === id);
    if (existing) return showWrike(existing.id);
    const nextTabNumber = tabs.length + 1;
    const url = initialUrl || normalizedStartupUrls()[0];
    const next: WrikeTab = {
      id: createTabId("tab"),
      title: restoredTab?.title ?? (nextTabNumber === 1 ? "Wrike" : `New tab ${nextTabNumber}`),
      url,
      canGoBack: false,
      canGoForward: false,
      isTitleLoading: true,
      mode: restoredTab?.mode ?? wrikeModeForUrl(url),
    };
    const nextTabs = [...tabs, next];
    syncWrikeSplitRef(null);
    wrikeTabsRef.current = nextTabs;
    setWrikeTabs(nextTabs);
    syncActiveWrikeTabId(next.id);
    setScreen("wrike");
    setNewWrikeTabId(next.id);
    window.setTimeout(() => setNewWrikeTabId(null), 520);
    await launchWrike(next.id, next.mode === "readOnly" ? READ_ONLY_URL : url);
    initializedTabIdsRef.current.add(next.id);
    visibleWrikeTabIdsRef.current.add(next.id);
    tabLastActiveAtRef.current.set(next.id, Date.now());
    await hideOnlyVisibleWrikeTabs([next.id]);
  }

  async function addReadOnlyTab() {
    const tabs = wrikeTabsRef.current;
    const next: WrikeTab = {
      id: createTabId("read-only"),
      title: "Read Only Mode",
      url: READ_ONLY_URL,
      canGoBack: false,
      canGoForward: false,
      isTitleLoading: false,
      mode: "readOnly",
    };
    const nextTabs = [...tabs, next];
    syncWrikeSplitRef(null);
    wrikeTabsRef.current = nextTabs;
    setWrikeTabs(nextTabs);
    syncActiveWrikeTabId(next.id);
    setScreen("wrike");
    setNewWrikeTabId(next.id);
    window.setTimeout(() => setNewWrikeTabId(null), 520);
    await launchWrike(next.id, READ_ONLY_URL);
    initializedTabIdsRef.current.add(next.id);
    visibleWrikeTabIdsRef.current.add(next.id);
    tabLastActiveAtRef.current.set(next.id, Date.now());
    await hideOnlyVisibleWrikeTabs([next.id]);
  }

  async function runWrikeTabAction(tabId: string, action: WrikeTabAction) {
    setTabMenu(null);
    await closeTopbarActionsMenu();
    if (action === "reload") {
      window.clearTimeout(reloadAnimationTimerRef.current);
      setReloadingTabId(tabId);
      reloadAnimationTimerRef.current = window.setTimeout(() => {
        setReloadingTabId((current) => (current === tabId ? null : current));
      }, 900);
    }
    await wrikeTabAction(tabId, action);
  }

  async function closeTab(tabId: string) {
    const tabs = wrikeTabsRef.current;
    if (tabs.length <= 1 || closingTabIdsRef.current.has(tabId)) {
      return;
    }
    closingTabIdsRef.current.add(tabId);
    const wasActive = activeWrikeTabIdRef.current === tabId;
    const closingIndex = tabs.findIndex((tab) => tab.id === tabId);
    if (closingIndex >= 0) {
      closedTabsRef.current = [tabs[closingIndex], ...closedTabsRef.current].slice(0, 10);
    }
    const remaining = tabs.filter((tab) => tab.id !== tabId);
    const fallbackTab = remaining[Math.min(Math.max(closingIndex, 0), remaining.length - 1)];
    const split = wrikeSplitRef.current;
    const survivingSplitTabId =
      split?.leftTabId === tabId
        ? split.rightTabId
        : split?.rightTabId === tabId
          ? split.leftTabId
          : null;
    setTabMenu(null);
    wrikeTabsRef.current = remaining;
    setWrikeTabs(remaining);
    const nextActiveTabId =
      survivingSplitTabId ??
      (wasActive ? fallbackTab?.id ?? remaining[0]?.id : activeWrikeTabIdRef.current);
    if (nextActiveTabId) {
      syncActiveWrikeTabId(nextActiveTabId);
    }
    if (survivingSplitTabId) {
      syncWrikeSplitRef(null);
    }
    try {
      await closeWrikeTab(tabId).catch(() => undefined);
      if (
        survivingSplitTabId &&
        activeWrikeTabIdRef.current === survivingSplitTabId &&
        wrikeTabExists(survivingSplitTabId)
      ) {
        await showWrike(survivingSplitTabId);
        return;
      }
      if (
        wasActive &&
        fallbackTab &&
        activeWrikeTabIdRef.current === fallbackTab.id &&
        wrikeTabExists(fallbackTab.id)
      ) {
        await showWrike(fallbackTab.id);
      }
    } finally {
      closingTabIdsRef.current.delete(tabId);
      initializedTabIdsRef.current.delete(tabId);
      visibleWrikeTabIdsRef.current.delete(tabId);
      pendingSuspendTabIdsRef.current.delete(tabId);
      tabLastActiveAtRef.current.delete(tabId);
      lastRecordedVisitRef.current.delete(tabId);
      setSuspendedTabIds((current) =>
        current.includes(tabId) ? current.filter((id) => id !== tabId) : current,
      );
    }
  }

  function reorderTabs(sourceId: string, targetId: string) {
    if (sourceId === targetId) {
      return;
    }
    setWrikeTabs((current) => {
      const sourceIndex = current.findIndex((tab) => tab.id === sourceId);
      const targetIndex = current.findIndex((tab) => tab.id === targetId);
      if (sourceIndex < 0 || targetIndex < 0) {
        return current;
      }
      const next = [...current];
      const [moved] = next.splice(sourceIndex, 1);
      next.splice(targetIndex, 0, moved);
      return next;
    });
  }

  async function copyTextToClipboard(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      const textarea = document.createElement("textarea");
      textarea.value = text;
      textarea.setAttribute("readonly", "");
      textarea.style.position = "fixed";
      textarea.style.left = "-9999px";
      document.body.append(textarea);
      textarea.select();
      const copied = document.execCommand("copy");
      textarea.remove();
      return copied;
    }
  }

  async function copySmartLink(tab: WrikeTab) {
    setTabMenu(null);
    if (!validLocation(tab.url)) return setNotice("Choose a Wrike task first.");
    const link = document.createElement("a");
    link.href = tab.url;
    link.textContent = tab.title || tab.url;
    const text = link.textContent + " · " + tab.url;
    try {
      await navigator.clipboard.write([new ClipboardItem({
        "text/plain": new Blob([text], { type: "text/plain" }),
        "text/html": new Blob([link.outerHTML], { type: "text/html" }),
      })]);
      setNotice("Copied linked title");
    } catch {
      setNotice(await copyTextToClipboard(text) ? "Copied title and URL" : "Unable to copy link");
    }
  }

  async function copyTabLink(tab: WrikeTab) {
    setTabMenu(null);
    const url = tab.url ?? "https://www.wrike.com/workspace.htm";
    setNotice((await copyTextToClipboard(url)) ? "Copied to Clipboard" : "Unable to copy link");
  }

  async function shareTab(tab: WrikeTab) {
    setTabMenu(null);
    const url = tab.url ?? "https://www.wrike.com/workspace.htm";
    const share = (navigator as Navigator & {
      share?: (data: { title: string; url: string }) => Promise<void>;
    }).share;
    if (share) {
      try {
        await share({ title: tab.title, url });
        setNotice("Wrike link shared.");
        return;
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") {
          return;
        }
      }
    }
    setNotice((await copyTextToClipboard(url)) ? "Copied to Clipboard" : "Unable to copy link");
  }

  async function runWindowAction(action: "minimize" | "toggleMaximize" | "close") {
    if (!isDesktopRuntime()) {
      return;
    }
    const appWindow = getCurrentWindow();
    if (action === "minimize") {
      await appWindow.minimize();
    } else if (action === "toggleMaximize") {
      await appWindow.toggleMaximize();
      setIsWindowMaximized(await appWindow.isMaximized());
    } else {
      await appWindow.close();
    }
  }

  function isTitlebarInteractionTarget(target: EventTarget | null) {
    return (
      target instanceof Element &&
      target.closest(
        "button, .workspace-tab, .browser-controls, .brand, .topbar-actions, .topbar-actions-overflow, .window-controls, .tab-context-menu",
      )
    );
  }

  function handleTabKeyDown(event: KeyboardEvent<HTMLDivElement>, tabId: string) {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      void showWrike(tabId);
    }
  }

  function handleTitlebarDoubleClick(event: MouseEvent<HTMLElement>) {
    if (isTitlebarInteractionTarget(event.target)) {
      return;
    }
    void runWindowAction("toggleMaximize");
  }

  function handleTitlebarMouseDown(event: MouseEvent<HTMLElement>) {
    if (event.button !== 0 || event.detail !== 1 || !isDesktopRuntime()) {
      return;
    }
    if (isTitlebarInteractionTarget(event.target)) {
      return;
    }
    void getCurrentWindow().startDragging();
  }

  function handleTabDragStart(event: DragEvent<HTMLDivElement>, tabId: string) {
    setDraggedTabId(tabId);
    setSplitDropSide(null);
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/plain", tabId);
    if (screen === "wrike") {
      void hideOnlyVisibleWrikeTabs([]);
    }
  }

  function handleTabDrop(event: DragEvent<HTMLDivElement>, targetId: string) {
    event.preventDefault();
    const sourceId = event.dataTransfer.getData("text/plain") || draggedTabId;
    if (sourceId) {
      reorderTabs(sourceId, targetId);
    }
    setDraggedTabId(null);
    setSplitDropSide(null);
  }

  function handleTabDragEnd() {
    setDraggedTabId(null);
    setSplitDropSide(null);
    if (screen === "wrike") {
      void restoreWrikeView();
    }
  }

  function sideFromPointer(clientX: number): WrikePaneSide {
    return clientX < window.innerWidth / 2 ? "left" : "right";
  }

  function handleSplitDragOver(event: DragEvent<HTMLElement>) {
    if (!draggedTabId || wrikeTabsRef.current.length <= 1) {
      return;
    }
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
    setSplitDropSide(sideFromPointer(event.clientX));
  }

  function handleSplitDragLeave(event: DragEvent<HTMLElement>) {
    if (event.currentTarget.contains(event.relatedTarget as Node | null)) {
      return;
    }
    setSplitDropSide(null);
  }

  function handleSplitDrop(event: DragEvent<HTMLElement>) {
    if (!draggedTabId) {
      return;
    }
    event.preventDefault();
    const tabId = draggedTabId;
    const side = sideFromPointer(event.clientX);
    setDraggedTabId(null);
    setSplitDropSide(null);
    void splitWrikeTab(tabId, side);
  }

  async function showTabContextMenu(event: MouseEvent<HTMLDivElement>, tab: WrikeTab) {
    event.preventDefault();
    event.stopPropagation();
    if (!isDesktopRuntime()) {
      setTabMenu({ tabId: tab.id, x: event.clientX, y: event.clientY });
      return;
    }
    try {
      const menu = await Menu.new({
        items: [
          {
            text: "Back",
            enabled: tab.canGoBack,
            action: () => void runWrikeTabAction(tab.id, "back"),
          },
          {
            text: "Forward",
            enabled: tab.canGoForward,
            action: () => void runWrikeTabAction(tab.id, "forward"),
          },
          {
            text: "Refresh",
            action: () => void runWrikeTabAction(tab.id, "reload"),
          },
          { item: "Separator" },
          {
            text: "Show tab on left",
            enabled: wrikeTabsRef.current.length > 1,
            action: () => void splitWrikeTab(tab.id, "left"),
          },
          {
            text: "Show tab on right",
            enabled: wrikeTabsRef.current.length > 1,
            action: () => void splitWrikeTab(tab.id, "right"),
          },
          {
            text: "Exit split view",
            enabled: Boolean(wrikeSplitRef.current),
            action: () => void exitSplitView(tab.id),
          },
          { item: "Separator" },
          {
            text: "Copy linked title",
            action: () => void copySmartLink(tab),
          },
          {
            text: "Copy link",
            action: () => void copyTabLink(tab),
          },
          {
            text: "Share",
            action: () => void shareTab(tab),
          },
          { item: "Separator" },
          {
            text: "Close tab",
            enabled: wrikeTabsRef.current.length > 1,
            action: () => void closeTab(tab.id),
          },
        ],
      });
      await menu.popup();
    } catch {
      setTabMenu({ tabId: tab.id, x: event.clientX, y: event.clientY });
    }
  }

  const menuTab = tabMenu ? wrikeTabs.find((tab) => tab.id === tabMenu.tabId) ?? null : null;
  const activeWrikeTab =
    wrikeTabs.find((tab) => tab.id === activeWrikeTabId) ?? wrikeTabs[0] ?? null;

  const updateSettings = useCallback(
    async (next: Settings, options?: { silent?: boolean }) => {
      try {
        const persisted = await saveSettings(next);
        settingsRef.current = persisted;
        setSettings(persisted);
        if (!options?.silent) {
          setNotice("Preferences saved.");
        }
      } catch (error) {
        setStorageWarning(`Unable to save preferences: ${String(error)}`);
      }
    },
    [],
  );

  const togglePinnedDownload = useCallback(
    (id: string) => {
      const current = settingsRef.current;
      const pinned = new Set(current.pinnedDownloadIds);
      if (pinned.has(id)) {
        pinned.delete(id);
      } else {
        pinned.add(id);
      }
      void updateSettings({ ...current, pinnedDownloadIds: [...pinned] }, { silent: true });
    },
    [updateSettings],
  );

  const revealDownloadedFile = useCallback((id: string) => {
    void revealDownload(id).catch((error) =>
      setNotice(`Unable to reveal file in folder: ${String(error)}`),
    );
  }, []);

  const removeDownloadedFile = useCallback((record: DownloadRecord) => {
    if (record.demo) {
      return;
    }
    evictPreviewById(record.id);
    void deleteDownload(record.id)
      .then(() => {
        setDownloads((current) => current.filter((item) => item.id !== record.id));
        setNotice(`Deleted ${record.fileName} from your computer.`);
      })
      .catch((error) => setNotice(`Unable to delete ${record.fileName}: ${String(error)}`));
  }, []);

  const handleOpenDownloadsFolder = useCallback((target?: "downloads" | "previews" | "abw") => {
    void openDownloadsFolder(target).catch((error) =>
      setNotice(`Unable to open folder: ${String(error)}`),
    );
  }, []);

  const handlePickStorageFolder = useCallback((initialPath?: string | null) => {
    return pickStorageFolder(initialPath).catch((error) => {
      setNotice(`Unable to choose folder: ${String(error)}`);
      return null;
    });
  }, []);

  const handleClearUnpinnedDownloads = useCallback(() => {
    setClearingDownloads((busy) => {
      if (busy) {
        return busy;
      }
      void clearUnpinnedDownloads()
        .then((result) => {
          if (result.removedCount === 0) {
            setNotice("No unpinned downloads to remove.");
          } else {
            setNotice(
              `Removed ${result.removedCount} unpinned ${result.removedCount === 1 ? "file" : "files"} (${formatBytes(result.freedBytes)} freed).`,
            );
          }
          return Promise.all([loadDownloads(), getDownloadsStorageStats()]).then(([items, stats]) => {
            setDownloads(items);
            setDownloadsStats(stats);
          });
        })
        .catch((error) => setNotice(`Unable to clean up downloads: ${String(error)}`))
        .finally(() => setClearingDownloads(false));
      return true;
    });
  }, []);

  async function toggleSpellCheck() {
    await closeTopbarActionsMenu();
    const current = settingsRef.current;
    const spellCheck = !current.spellCheck;
    try {
      const persisted = await saveSettings({ ...current, spellCheck });
      settingsRef.current = persisted;
      setSettings(persisted);
      setNotice(`Spell check ${persisted.spellCheck ? "enabled" : "disabled"}.`);
    } catch (error) {
      setStorageWarning(`Unable to save spell-check preference: ${String(error)}`);
    }
  }

  const testNotification = useCallback(async () => {
    try {
      await sendTestNotification();
      setNotice("Test notification sent.");
    } catch {
      setNotice("Unable to send a notification. Check Windows notification permissions.");
    }
  }, []);

  async function openTopbarActionsMenu() {
    setIsTopbarActionsMenuOpen(true);
  }

  async function closeTopbarActionsMenu() {
    setIsTopbarActionsMenuOpen(false);
  }

  async function toggleTopbarActionsMenu() {
    if (isTopbarActionsMenuOpen) {
      await closeTopbarActionsMenu();
    } else {
      await openTopbarActionsMenu();
    }
  }

  async function openQuickSwitch() {
    if (quickSwitchOpen || openingQuickSwitchRef.current || welcomeMode || isLaunchSplashVisible) return;
    openingQuickSwitchRef.current = true;
    quickStart.current = performance.now();
    void import("./features/tickets/QuickSwitcher");
    try { setWorkspaces(parseWorkspaces(localStorage.getItem(storageKey))); }
    catch { setNotice("Saved workspaces unavailable"); }
    setIsTopbarActionsMenuOpen(false);
    setTabMenu(null);
    setTicketModal(null);
    try {
      await hideOnlyVisibleWrikeTabs([]);
      if (isDesktopRuntime()) await getCurrentWebview().setFocus();
      setQuickSwitchOpen(true);
    } catch (error) {
      if (screen === "wrike") await restoreWrikeView();
      throw error;
    } finally {
      openingQuickSwitchRef.current = false;
    }
    if (!downloadsLoadedRef.current) {
      try {
        const records = await loadDownloads();
        downloadsLoadedRef.current = true;
        setDownloads((current) => {
          const ids = new Set(records.map((record) => record.id));
          return [...current.filter((record) => !ids.has(record.id)), ...records];
        });
      } catch (error) {
        setNotice(`Unable to search downloaded files: ${String(error)}`);
      }
    }
  }

  function storeGroups(next: Workspace[]) {
    localStorage.setItem(storageKey, JSON.stringify(next));
    setWorkspaces(next);
  }

  function saveGroup(name: string) {
    const session = currentWrikeSession();
    session.tabs = session.tabs.filter(tab => tab.mode === "standard" && validLocation(tab.url));
    if (!session.tabs.length) throw Error("Open a Wrike workspace or task first.");
    if (workspaces.some(group => group.name.toLowerCase() === name.toLowerCase())) {
      throw Error("Choose a different group name.");
    }
    storeGroups([{ name, session }, ...workspaces]);
  }

  async function openGroup({ session }: Workspace) {
    const tabs = [...wrikeTabsRef.current];
    const aliases = new Map<string, string>();
    for (const saved of session.tabs) {
      if (!validLocation(saved.url)) continue;
      const key = taskKey(saved.url);
      let tab = tabs.find(candidate => candidate.mode === "standard" &&
        taskKey(candidate.url) === key && !Array.from(aliases.values()).includes(candidate.id));
      if (!tab) {
        tab = { ...createWrikeTab(createTabId("group"), saved.title, saved.url), isTitleLoading: false };
        tabs.push(tab);
      }
      aliases.set(saved.id, tab.id);
    }
    wrikeTabsRef.current = tabs;
    setWrikeTabs(tabs);
    const focus = aliases.get(session.activeTabId) ?? aliases.values().next().value;
    if (!focus) return restoreWrikeView();
    const left = session.split && aliases.get(session.split.leftTabId);
    const right = session.split && aliases.get(session.split.rightTabId);
    if (left && right && left !== right) {
      return showWrikeSplit({ leftTabId: left, rightTabId: right }, focus === right ? right : left);
    }
    syncWrikeSplitRef(null);
    await showWrike(focus);
  }

  function quickSwitchItems(): QuickSwitchItem[] {
    function act(action: () => Promise<void>) {
      return () => {
        setQuickSwitchOpen(false);
        void action().catch((error) => setNotice(`Unable to open selection: ${String(error)}`));
      };
    }
    const openUrls = new Set(wrikeTabs.map((tab) => taskKey(tab.url)));
    const items: QuickSwitchItem[] = wrikeTabs.map((tab) => ({
      id: tab.id,
      label: tab.title,
      details: tab.url ?? "",
      kind: "Open tab",
      activate: act(() => showWrike(tab.id)),
      openNew: tab.url ? act(() => addWrikeTab(tab.url!, undefined, true)) : undefined,
    }));
    for (const group of workspaces) {
      items.push({
        id: "group:" + group.name, kind: "Workspace", label: group.name,
        details: group.session.tabs.map(tab => tab.title).join(" "),
        activate: act(() => openGroup(group)),
        remove: () => storeGroups(workspaces.filter(item => item !== group)),
        count: group.session.tabs.length,
      });
    }
    for (const [kind, tickets] of [
      ["Favourite", settings.favoriteTickets],
      ["Recent ticket", settings.visitHistory],
    ] as const) {
      for (const ticket of tickets) {
        if (openUrls.has(taskKey(ticket.url))) continue;
        openUrls.add(taskKey(ticket.url));
        items.push({
          id: `${kind}-${ticket.id}`,
          label: ticket.title,
          details: [ticket.client, ticket.details, ticket.url].filter(Boolean).join(" "),
          kind,
          activate: act(() => openTicketUrl(ticket.url, ticket.title)),
          openNew: act(() => addWrikeTab(ticket.url, undefined, true)),
        });
      }
    }
    for (const file of downloads) {
      items.push({
        id: `file-${file.id}`,
        label: file.fileName,
        details: file.sourceLabel,
        kind: "File",
        activate: act(async () => {
          await showLocalScreen("files");
          setSelectedId(file.id);
          setPreviewFromWrike(true);
          setCompactFilesPane("preview");
        }),
      });
    }
    return items;
  }

  shortcutHandlerRef.current = (shortcut) => {
    const tabs = wrikeTabsRef.current;
    if (shortcut.action === "quick-switch") {
      void openQuickSwitch().catch((error) => setNotice(String(error)));
      return;
    }
    if (shortcut.action === "reopen-tab") {
      const closed = closedTabsRef.current.shift();
      if (closed) {
        setQuickSwitchOpen(false);
        setTicketModal(null);
        void addWrikeTab(closed.url ?? undefined, closed).catch((error) => {
          closedTabsRef.current.unshift(closed);
          setNotice(`Unable to reopen tab: ${String(error)}`);
        });
      }
      return;
    }
    if (shortcut.action === "new-tab") {
      void addWrikeTab();
      return;
    }
    if (shortcut.action === "open-url" && shortcut.url) {
      void addWrikeTab(shortcut.url);
      return;
    }
    if (shortcut.action === "close-tab") {
      if (tabs.length > 1) {
        void closeTab(activeWrikeTabIdRef.current);
      }
      return;
    }
    if (shortcut.action === "next-tab" || shortcut.action === "prev-tab") {
      if (tabs.length <= 1) {
        return;
      }
      const currentIndex = tabs.findIndex((tab) => tab.id === activeWrikeTabIdRef.current);
      const nextIndex = nextTabIndexForCycle(
        currentIndex,
        tabs.length,
        shortcut.action === "next-tab" ? 1 : -1,
      );
      const target = tabs[nextIndex];
      if (target) {
        void showWrike(target.id);
      }
      return;
    }
    if (shortcut.action === "select-tab" && shortcut.index !== null) {
      const targetIndex = tabIndexFromShortcutDigit(shortcut.index, tabs.length);
      const target = targetIndex !== null ? tabs[targetIndex] : null;
      if (target) {
        void showWrike(target.id);
      }
      return;
    }
    if (shortcut.action === "toggle-split") {
      if (wrikeSplitRef.current) {
        void exitSplitView(activeWrikeTabIdRef.current);
      } else if (tabs.length > 1) {
        void splitWrikeTab(activeWrikeTabIdRef.current, "left");
      } else {
        setNotice("Open another tab to use split view.");
      }
    }
  };

  const cacheStats = useMemo(
    () => getPreviewCacheStats(),
    // Recompute when switching to Settings, downloads change, or caches are cleared.
    [diagnosticsVersion, downloads.length, screen, selectedId],
  );

  return (
    <>
    <div
      className={`app-shell ${isLaunchSplashVisible ? "" : "is-ready"}`}
      data-theme={settings.theme}
      spellCheck={settings.spellCheck}
    >
      <header
        className={`taskbar ${wrikeTabs.length >= 4 ? "is-tab-crowded" : ""}`}
        onDoubleClick={handleTitlebarDoubleClick}
        onMouseDown={handleTitlebarMouseDown}
      >
        <button
          aria-label="Open Wrike home in current tab"
          className="brand"
          onClick={() => void showWrikeHome()}
          title="Open Wrike home"
        >
          <img className="brand-wordmark" src="/abw-wordmark.svg" alt="ABW" />
        </button>
        {activeWrikeTab ? (
          <div className="browser-controls" aria-label={`${activeWrikeTab.title} browser controls`}>
            <button
              aria-label={`Go back in ${activeWrikeTab.title}`}
              disabled={!activeWrikeTab.canGoBack}
              onClick={() => void runWrikeTabAction(activeWrikeTab.id, "back")}
              title="Back"
            >
              <MaterialIcon kind="arrow_back" />
            </button>
            <button
              aria-label={`Go forward in ${activeWrikeTab.title}`}
              disabled={!activeWrikeTab.canGoForward}
              onClick={() => void runWrikeTabAction(activeWrikeTab.id, "forward")}
              title="Forward"
            >
              <MaterialIcon kind="arrow_forward" />
            </button>
            <button
              aria-label={`Reload ${activeWrikeTab.title}`}
              className={reloadingTabId === activeWrikeTab.id ? "is-reloading" : undefined}
              onClick={() => void runWrikeTabAction(activeWrikeTab.id, "reload")}
              title="Reload"
            >
              <MaterialIcon kind="refresh" />
            </button>
          </div>
        ) : null}
        <div className="workspace-tabs" role="tablist" aria-label="Wrike tabs">
          {wrikeTabs.map((tab, index) => {
            const selected = screen === "wrike" && activeWrikeTabId === tab.id;
            const suspended = suspendedTabIds.includes(tab.id);
            const splitSide =
              wrikeSplit?.leftTabId === tab.id
                ? "left"
                : wrikeSplit?.rightTabId === tab.id
                  ? "right"
                  : null;
            const splitHint =
              splitSide === "left"
                ? "Left pane"
                : splitSide === "right"
                  ? "Right pane"
                  : null;
            const tabTitleParts = [
              tab.title,
              splitHint ? `(${splitHint})` : null,
              suspended ? "(suspended to save memory)" : null,
            ].filter(Boolean);
            return (
              <div
                aria-selected={selected}
                className={[
                  "workspace-tab",
                  selected ? "selected" : "",
                  suspended ? "suspended" : "",
                  tab.mode === "readOnly" ? "read-only" : "",
                  splitSide === "left" ? "split-left" : "",
                  splitSide === "right" ? "split-right" : "",
                  newWrikeTabId === tab.id ? "entering" : "",
                  draggedTabId === tab.id ? "dragging" : "",
                ].join(" ")}
                draggable
                key={tab.id}
                onClick={() => void showWrike(tab.id)}
                onContextMenu={(event) => void showTabContextMenu(event, tab)}
                onDragEnd={handleTabDragEnd}
                onDragOver={(event) => {
                  event.preventDefault();
                  event.dataTransfer.dropEffect = "move";
                }}
                onDragStart={(event) => handleTabDragStart(event, tab.id)}
                onDrop={(event) => handleTabDrop(event, tab.id)}
                onKeyDown={(event) => handleTabKeyDown(event, tab.id)}
                role="tab"
                tabIndex={0}
                title={tabTitleParts.join(" ")}
              >
                {splitSide ? (
                  <span
                    aria-label={splitSide === "left" ? "Left split pane" : "Right split pane"}
                    className={`tab-split-badge ${splitSide}`}
                  >
                    {splitSide === "left" ? "L" : "R"}
                  </span>
                ) : null}
                <span className={`tab-title ${tab.isTitleLoading ? "loading" : ""}`}>{tab.title}</span>
                {index === 0 ? <span className="external-dot" /> : null}
                <span className="tab-actions" aria-label={`${tab.title} controls`}>
                  <button
                    aria-label={isTabFavorited(tab) ? `Remove ${tab.title} from favourites` : `Add ${tab.title} to favourites`}
                    aria-pressed={isTabFavorited(tab)}
                    className={`tab-star ${isTabFavorited(tab) ? "favorited" : ""}`}
                    draggable={false}
                    onClick={(event) => {
                      event.stopPropagation();
                      toggleFavoriteTab(tab);
                    }}
                    onPointerDown={(event) => event.stopPropagation()}
                    title={isTabFavorited(tab) ? "Remove from favourites" : "Add to favourites"}
                  >
                    <MaterialIcon kind={isTabFavorited(tab) ? "star" : "star_outline"} />
                  </button>
                  <button
                    aria-label={`Close ${tab.title}`}
                    disabled={wrikeTabs.length <= 1}
                    draggable={false}
                    onClick={(event) => {
                      event.stopPropagation();
                      void closeTab(tab.id);
                    }}
                    onPointerDown={(event) => event.stopPropagation()}
                    title="Close"
                  >
                    <MaterialIcon kind="close" />
                  </button>
                </span>
              </div>
            );
          })}
          <span className="new-tab-cluster">
            <button
              aria-label="New Wrike tab"
              className="new-tab"
              onClick={() => void addWrikeTab()}
              onPointerDown={(event) => event.stopPropagation()}
              title="New Wrike tab"
            >
              <MaterialIcon kind="add" />
            </button>
            <button
              aria-label="New read only Wrike tab"
              className="read-only-launcher"
              onClick={() => void addReadOnlyTab()}
              onPointerDown={(event) => event.stopPropagation()}
              title="Read Only Mode"
            >
              <MaterialIcon kind="description" />
              <span>Read Only</span>
            </button>
          </span>
          {screen === "wrike" && wrikeSplit ? (
            <div
              className="split-controls"
              onPointerDown={(event) => event.stopPropagation()}
              role="group"
              aria-label="Split view controls"
            >
              <button
                className="split-ratio-btn"
                onClick={() => void resetWrikeSplitRatio()}
                title="Reset split ratio to 50/50"
                type="button"
              >
                {Math.round(wrikeSplitRatio * 100)}/{Math.round((1 - wrikeSplitRatio) * 100)}
              </button>
              <button
                aria-label="Swap left and right tabs"
                className="split-icon-btn"
                onClick={() => void swapWrikeSplit()}
                title="Swap left and right tabs"
                type="button"
              >
                ⇄
              </button>
              <button
                aria-label="Exit split view"
                className="split-icon-btn"
                onClick={() => void exitSplitView()}
                title="Exit split view"
                type="button"
              >
                <MaterialIcon kind="close" />
              </button>
            </div>
          ) : null}
          <span className="tab-space" aria-hidden="true" />
        </div>
        <div className="titlebar-session-slot" aria-live="polite">
          {appUpdate.phase === "downloading" || appUpdate.phase === "installing" ? (
            <div className="titlebar-session-toast titlebar-update-toast" role="status">
              <span>
                {appUpdate.phase === "installing"
                  ? `Installing v${appUpdate.latestVersion ?? ""} and restarting...`
                  : appUpdate.totalBytes && appUpdate.totalBytes > 0
                    ? `Downloading v${appUpdate.latestVersion ?? ""}... ${Math.min(100, Math.round((appUpdate.downloadedBytes / appUpdate.totalBytes) * 100))}%`
                    : `Downloading v${appUpdate.latestVersion ?? ""}...`}
              </span>
            </div>
          ) : sessionPrompt ? (
            <div className="titlebar-session-toast" role="status">
              <span>
                Reopen previous session with {sessionPrompt.tabs.length}{" "}
                {sessionPrompt.tabs.length === 1 ? "tab" : "tabs"}?
              </span>
              <span className="toast-actions">
                <button onClick={() => void restorePreviousSession(sessionPrompt)}>Reopen</button>
                <button onClick={dismissSessionPrompt}>Skip</button>
              </span>
            </div>
          ) : appUpdate.phase === "available" &&
            appUpdate.latestVersion &&
            !appUpdate.dismissedPrompt &&
            !showUpdateBanner ? (
            <div className="titlebar-session-toast titlebar-update-toast" role="status">
              <span>Update v{appUpdate.latestVersion} available</span>
              <span className="toast-actions">
                <button onClick={() => void startUpdateInstall()}>Update</button>
                <button onClick={dismissUpdatePrompt}>Later</button>
              </span>
            </div>
          ) : null}
        </div>
        <div className="topbar-actions">
          {settings.showSpellCheckInTopbar ? (
            <button
              aria-label={`Turn spell check ${settings.spellCheck ? "off" : "on"}`}
              aria-pressed={settings.spellCheck}
              className={`spell-state ${settings.spellCheck ? "enabled" : ""}`}
              onClick={() => void toggleSpellCheck()}
              title={`Turn spell check ${settings.spellCheck ? "off" : "on"}`}
            >
              <span className="icon-wrap">
                <NavIcon kind="spell" />
              </span>
              Spell check {settings.spellCheck ? "on" : "off"}
            </button>
          ) : null}
          <nav className="task-navigation" aria-label="ABW navigation">
            {settings.favoriteTickets.length > 0 ? (
              <button
                className={`nav-item ${ticketModal === "favorites" ? "selected" : ""}`}
                onClick={() => void openTicketModal("favorites")}
                onFocus={() => void loadTicketDrawerModal()}
                onPointerEnter={() => void loadTicketDrawerModal()}
                title="Favourited tickets"
              >
                <MaterialIcon kind="star" />
                Favourites
              </button>
            ) : null}
            <button
              className={`nav-item ${ticketModal === "history" ? "selected" : ""}`}
              onClick={() => void openTicketModal("history")}
              onFocus={() => void loadTicketDrawerModal()}
              onPointerEnter={() => void loadTicketDrawerModal()}
              title="Ticket visit history"
            >
              <MaterialIcon kind="history" />
              History
            </button>
            <button
              className={`nav-item ${!ticketModal && screen === "files" ? "selected" : ""}`}
              onClick={() => void showLocalScreen("files")}
              onFocus={() => {
                void loadFilesLibrary();
                void loadPreviewPanel();
              }}
              onPointerEnter={() => {
                void loadFilesLibrary();
                void loadPreviewPanel();
              }}
            >
              <MaterialIcon kind="description" />
              Files
            </button>
            {settings.enableFinanceTab ? (
              <button
                className={`nav-item ${!ticketModal && screen === "finance" ? "selected" : ""}`}
                onClick={() => void showLocalScreen("finance")}
                onFocus={() => void loadFinanceDashboard()}
                onPointerEnter={() => void loadFinanceDashboard()}
                title="MQS Invoice Queries & Prisma Orders"
              >
                <MaterialIcon kind="finance" />
                Finance
                {financeBadgeCount > 0 ? (
                  <span className="finance-nav-badge">{financeBadgeCount}</span>
                ) : null}
              </button>
            ) : null}
            <button
              className={`nav-item ${!ticketModal && screen === "settings" ? "selected" : ""}`}
              onClick={() => void showLocalScreen("settings")}
              onFocus={() => void loadSettingsPanel()}
              onPointerEnter={() => void loadSettingsPanel()}
              title={
                appUpdate.phase === "available" && appUpdate.latestVersion
                  ? `Settings (Update v${appUpdate.latestVersion} available)`
                  : undefined
              }
            >
              <MaterialIcon kind="settings" />
              Settings
              {appUpdate.phase === "available" ? (
                <span className="settings-update-dot" aria-hidden="true" />
              ) : null}
            </button>
          </nav>
        </div>
        <div
          className="topbar-actions-overflow"
          onClick={(event) => event.stopPropagation()}
        >
          <button
            aria-controls="topbar-actions-menu"
            aria-expanded={isTopbarActionsMenuOpen}
            aria-label="Show ABW actions"
            className={`topbar-actions-toggle ${isTopbarActionsMenuOpen ? "open" : ""}`}
            onClick={() => void toggleTopbarActionsMenu()}
            onPointerDown={(event) => event.stopPropagation()}
            title="Show ABW actions"
          >
            <MaterialIcon kind={isTopbarActionsMenuOpen ? "keyboard_arrow_right" : "keyboard_arrow_left"} />
          </button>
          <div
            className={`topbar-actions-menu ${isTopbarActionsMenuOpen ? "open" : ""}`}
            id="topbar-actions-menu"
          >
            <button className="topbar-menu-item" onClick={() => void openQuickSwitch()}>
              <MaterialIcon kind="search" />
              <span>Quick switch</span>
            </button>
            {settings.showSpellCheckInTopbar ? (
              <button
                aria-pressed={settings.spellCheck}
                className="topbar-menu-item"
                onClick={() => void toggleSpellCheck()}
              >
                <NavIcon kind="spell" />
                <span>Spell check {settings.spellCheck ? "on" : "off"}</span>
              </button>
            ) : null}
            {settings.favoriteTickets.length > 0 ? (
              <button
                className={`topbar-menu-item ${ticketModal === "favorites" ? "selected" : ""}`}
                onClick={() => void openTicketModal("favorites")}
                onFocus={() => void loadTicketDrawerModal()}
                onPointerEnter={() => void loadTicketDrawerModal()}
              >
                <MaterialIcon kind="star" />
                <span>Favourites</span>
              </button>
            ) : null}
            <button
              className={`topbar-menu-item ${ticketModal === "history" ? "selected" : ""}`}
              onClick={() => void openTicketModal("history")}
              onFocus={() => void loadTicketDrawerModal()}
              onPointerEnter={() => void loadTicketDrawerModal()}
            >
              <MaterialIcon kind="history" />
              <span>History</span>
            </button>
            <button
              className={`topbar-menu-item ${!ticketModal && screen === "files" ? "selected" : ""}`}
              onClick={() => void showLocalScreen("files")}
              onFocus={() => {
                void loadFilesLibrary();
                void loadPreviewPanel();
              }}
              onPointerEnter={() => {
                void loadFilesLibrary();
                void loadPreviewPanel();
              }}
            >
              <MaterialIcon kind="description" />
              <span>Files</span>
              {hasRecentDownload ? (
                <span className="settings-update-dot" aria-hidden="true" />
              ) : null}
            </button>
            {settings.enableFinanceTab ? (
              <button
                className={`topbar-menu-item ${!ticketModal && screen === "finance" ? "selected" : ""}`}
                onClick={() => void showLocalScreen("finance")}
                onFocus={() => void loadFinanceDashboard()}
                onPointerEnter={() => void loadFinanceDashboard()}
              >
                <MaterialIcon kind="finance" />
                <span>Finance</span>
                {financeBadgeCount > 0 ? (
                  <span className="finance-nav-badge">{financeBadgeCount}</span>
                ) : null}
              </button>
            ) : null}
            <button
              className={`topbar-menu-item ${!ticketModal && screen === "settings" ? "selected" : ""}`}
              onClick={() => void showLocalScreen("settings")}
              onFocus={() => void loadSettingsPanel()}
              onPointerEnter={() => void loadSettingsPanel()}
            >
              <MaterialIcon kind="settings" />
              <span>Settings</span>
              {appUpdate.phase === "available" ? (
                <span className="settings-update-dot" aria-hidden="true" />
              ) : null}
            </button>
          </div>
        </div>
        <div className="topbar-notice-slot" aria-live="polite">
          {notice ? (
            <div
              className={`topbar-toast${noticeDownload ? " has-actions" : ""}`}
              role="status"
            >
              <span className="topbar-toast-label">{notice}</span>
              {noticeDownload ? (
                <div className="toast-actions">
                  <button
                    type="button"
                    onClick={() => {
                      void openDownload(noticeDownload.id);
                      setNotice(null);
                      setNoticeDownload(null);
                    }}
                  >
                    Open
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      void revealDownload(noticeDownload.id);
                      setNotice(null);
                      setNoticeDownload(null);
                    }}
                  >
                    Show in folder
                  </button>
                </div>
              ) : null}
              <button
                aria-label="Dismiss"
                type="button"
                onClick={() => {
                  setNotice(null);
                  setNoticeDownload(null);
                }}
              >
                <NavIcon kind="close" />
              </button>
            </div>
          ) : null}
        </div>
        <WindowControls
          isMaximized={isWindowMaximized}
          onAction={(action) => void runWindowAction(action)}
        />
      </header>
      {showUpdateBanner ? (
        <div className="update-banner" role="status" aria-live="polite">
          <div className="update-banner-copy">
            <strong>
              {appUpdate.phase === "downloading"
                ? `Downloading ABW v${appUpdate.latestVersion ?? ""}...`
                : appUpdate.phase === "installing"
                  ? `Installing ABW v${appUpdate.latestVersion ?? ""}...`
                  : `ABW v${appUpdate.latestVersion ?? ""} is available`}
            </strong>
            <span>
              {appUpdate.phase === "downloading"
                ? appUpdate.totalBytes
                  ? `${Math.min(100, Math.round((appUpdate.downloadedBytes / appUpdate.totalBytes) * 100))}% downloaded`
                  : "Downloading update package..."
                : appUpdate.phase === "installing"
                  ? "ABW will restart automatically once installation finishes."
                  : "Update now to get the latest fixes and improvements."}
            </span>
          </div>
          <div className="update-banner-actions">
            {appUpdate.phase === "available" && (
              <button className="update-banner-secondary" onClick={() => void startUpdateInstall(true)}>Install on quit</button>
            )}
            {appUpdate.phase === "available" ? (
              <button
                className="update-banner-primary"
                onClick={() => void startUpdateInstall()}
                type="button"
              >
                Update now
              </button>
            ) : null}
            <button
              className="update-banner-secondary"
              onClick={() => void showLocalScreen("settings")}
              type="button"
            >
              View details
            </button>
            {appUpdate.phase === "available" ? (
              <button
                aria-label="Dismiss update banner"
                className="update-banner-dismiss"
                onClick={dismissUpdatePrompt}
                type="button"
              >
                <NavIcon kind="close" />
              </button>
            ) : null}
          </div>
        </div>
      ) : null}
      {showVpnBanner ? (
        <div className="vpn-banner" role="alert" aria-live="assertive">
          <div className="vpn-banner-copy">
            <strong>Connection blocked — Connect to Cisco VPN</strong>
            <span>
              If you aren&apos;t connected to Cisco VPN yet, connect now and reload this tab.
            </span>
          </div>
          <div className="vpn-banner-actions">
            <button
              className="vpn-banner-primary"
              onClick={() => {
                for (const tab of privacyErrorTabs) {
                  void runWrikeTabAction(tab.id, "reload");
                }
              }}
              type="button"
            >
              Reload tab
            </button>
            <button
              aria-label="Dismiss Cisco VPN reminder"
              className="vpn-banner-dismiss"
              onClick={() => setDismissedVpnPrompt(true)}
              type="button"
            >
              <NavIcon kind="close" />
            </button>
          </div>
        </div>
      ) : null}
      {storageWarning ? (
        <div className="storage-warning" role="alert">
          <span>{storageWarning}</span>
          <button aria-label="Dismiss data warning" onClick={() => setStorageWarning(null)}>
            <NavIcon kind="close" />
          </button>
        </div>
      ) : null}
      {tabMenu && menuTab ? (
        <div
          className="tab-context-menu"
          onClick={(event) => event.stopPropagation()}
          role="menu"
          style={{ left: tabMenu.x, top: tabMenu.y }}
        >
          <button
            disabled={!menuTab.canGoBack}
            onClick={() => void runWrikeTabAction(menuTab.id, "back")}
            role="menuitem"
          >
            <MaterialIcon kind="arrow_back" />
            Back
          </button>
          <button
            disabled={!menuTab.canGoForward}
            onClick={() => void runWrikeTabAction(menuTab.id, "forward")}
            role="menuitem"
          >
            <MaterialIcon kind="arrow_forward" />
            Forward
          </button>
          <button onClick={() => void runWrikeTabAction(menuTab.id, "reload")} role="menuitem">
            <MaterialIcon kind="refresh" />
            Refresh
          </button>
          <span className="menu-separator" />
          <button
            disabled={wrikeTabs.length <= 1}
            onClick={() => void splitWrikeTab(menuTab.id, "left")}
            role="menuitem"
          >
            <MaterialIcon kind="view_column" />
            Show tab on left
          </button>
          <button
            disabled={wrikeTabs.length <= 1}
            onClick={() => void splitWrikeTab(menuTab.id, "right")}
            role="menuitem"
          >
            <MaterialIcon kind="view_column" />
            Show tab on right
          </button>
          <button
            disabled={!wrikeSplit}
            onClick={() => void exitSplitView(menuTab.id)}
            role="menuitem"
          >
            <MaterialIcon kind="tab" />
            Exit split view
          </button>
          <span className="menu-separator" />
          <button onClick={() => void copySmartLink(menuTab)} role="menuitem">Copy linked title</button>
          <button onClick={() => void copyTabLink(menuTab)} role="menuitem">
            <MaterialIcon kind="link" />
            Copy link
          </button>
          <span className="menu-separator" />
          <button onClick={() => void shareTab(menuTab)} role="menuitem">
            <MaterialIcon kind="share" />
            Share
          </button>
          <span className="menu-separator" />
          <button
            disabled={wrikeTabs.length <= 1}
            onClick={() => void closeTab(menuTab.id)}
            role="menuitem"
          >
            <MaterialIcon kind="close" />
            Close tab
          </button>
        </div>
      ) : null}
      <main
        className={`content ${draggedTabId ? "tab-side-dragging" : ""}`}
        onDragLeave={handleSplitDragLeave}
        onDragOver={handleSplitDragOver}
        onDrop={handleSplitDrop}
      >
        {screen === "wrike" ? (
          <section
            aria-label="Wrike workspace"
            className={`wrike-surface ${draggedTabId ? "split-drop-active" : ""}`}
            ref={wrikeSurfaceRef}
            style={
              wrikeSplit
                ? ({ "--wrike-split-ratio": String(wrikeSplitRatio) } as React.CSSProperties)
                : undefined
            }
          >
            {showSidePreview && sidePreview ? (
              <aside className="task-side-preview" aria-label="Attachment beside task">
                <Suspense fallback={<div className="preview-panel loading">Loading preview…</div>}>
                  <PreviewPanel
                    record={sidePreview.record}
                    onOpenSourceTask={() => void focusWrikeTab(activeWrikeTabIdRef.current)}
                    onClosePreview={() => {
                      setSidePreview(null);
                      void focusWrikeTab(activeWrikeTabIdRef.current).catch(() => undefined);
                    }}
                  />
                </Suspense>
              </aside>
            ) : null}
            {wrikeSplit && !draggedTabId ? (
              <div
                aria-label="Resize split view"
                aria-orientation="vertical"
                aria-valuemax={75}
                aria-valuemin={25}
                aria-valuenow={Math.round(wrikeSplitRatio * 100)}
                className={`wrike-split-divider ${isResizingWrikeSplit ? "dragging" : ""}`}
                onDoubleClick={() => void resetWrikeSplitRatio()}
                onPointerDown={startWrikeSplitResize}
                role="separator"
                title="Drag to resize split · Double-click to reset 50/50"
              />
            ) : null}
            {draggedTabId && wrikeTabs.length > 1 ? (
              <div className="split-drop-zones" aria-hidden="true">
                <span className={`split-drop-zone left ${splitDropSide === "left" ? "active" : ""}`}>
                  <MaterialIcon kind="view_column" />
                </span>
                <span className={`split-drop-zone right ${splitDropSide === "right" ? "active" : ""}`}>
                  <MaterialIcon kind="view_column" />
                </span>
              </div>
            ) : null}
            {!isLaunchSplashVisible && !ticketModal && !quickSwitchOpen ? (
              <>
                <NavIcon kind="home" />
                <h1>Wrike</h1>
                <p>
                  {isDesktopRuntime()
                    ? "Loading your live workspace..."
                    : "Your live Wrike workspace displays here in the desktop app."}
                </p>
              </>
            ) : null}
          </section>
        ) : screen === "files" && pair?.[0] && pair[1] ? (
          <section className="compare-files" aria-label="Compare attachments">
            <header>
              <strong>Compare files</strong>
              <button className="secondary-action" onClick={() => setComparison(null)}>Back to files</button>
            </header>
            {pair.map((file, index) => (
              <section key={index}>
                <select aria-label={index ? "Second file" : "First file"} value={file!.id}
                  onChange={event => setComparison(index ? [pair[0]!.id, event.target.value] : [event.target.value, pair[1]!.id])}>
                  {comparable.map(option => <option key={option.id} value={option.id} disabled={option.id === pair[1-index]?.id}>
                    {option.fileName} · {new Date(option.downloadedAt).toLocaleString("en-GB")}
                  </option>)}
                </select>
                <Suspense fallback={<p>Opening file…</p>}>
                  <PreviewPanel key={file!.id} record={file!} onOpenSourceTask={record => void openRecordSourceTask(record)} />
                </Suspense>
              </section>
            ))}
          </section>
        ) : screen === "files" ? (
          <div
            className={`files-screen ${previewFromWrike ? "preview-entering" : ""} compact-pane-${compactFilesPane}`}
            key={previewFromWrike ? `wrike-preview-${previewRevealKey}` : "files-screen"}
            style={{ "--files-split-percent": `${filesSplitPercent}%` } as React.CSSProperties}
          >
            <div className="files-compact-bar" role="tablist" aria-label="Files view">
              <button
                aria-selected={compactFilesPane === "list"}
                className={compactFilesPane === "list" ? "active" : undefined}
                onClick={() => setCompactFilesPane("list")}
                role="tab"
                type="button"
              >
                Files ({visibleDownloads.length})
              </button>
              <button
                aria-selected={compactFilesPane === "preview"}
                className={compactFilesPane === "preview" ? "active" : undefined}
                disabled={!selectedRecord}
                onClick={() => setCompactFilesPane("preview")}
                role="tab"
                type="button"
              >
                {selectedRecord ? `Preview: ${selectedRecord.fileName}` : "Preview"}
              </button>
            </div>
            <Suspense fallback={<div className="files-library loading">Loading files…</div>}>
              <FilesLibrary
                downloads={visibleDownloads}
                filter={filter}
                onActivate={(id) => {
                  setSelectedId(id);
                  setCompactFilesPane("preview");
                }}
                onDelete={removeDownloadedFile}
                onFilterChange={setFilter}
                onOpenSourceTask={(record) => void openRecordSourceTask(record)}
                onReveal={revealDownloadedFile}
                onSearchChange={setSearch}
                onSelect={setSelectedId}
                onShowPreviewedChange={setShowPreviewedFiles}
                onTogglePin={togglePinnedDownload}
                pinnedIds={settings.pinnedDownloadIds}
                search={search}
                selectedId={selectedRecord?.id ?? null}
                showPreviewed={showPreviewedFiles}
              />
            </Suspense>
            <div
              aria-label="Resize file list and preview pane"
              aria-orientation="vertical"
              className={`files-resizer ${isResizingFiles ? "dragging" : ""}`}
              onPointerDown={(event) => {
                const container = event.currentTarget.parentElement;
                if (!container) return;
                event.preventDefault();
                filesDragCleanupRef.current?.();
                setIsResizingFiles(true);
                const rect = container.getBoundingClientRect();
                let latestPct = filesSplitPercent;
                const onMove = (moveEvent: PointerEvent) => {
                  const pct = ((moveEvent.clientX - rect.left) / rect.width) * 100;
                  latestPct = Math.max(26, Math.min(70, pct));
                  container.style.setProperty("--files-split-percent", `${latestPct}%`);
                };
                const finish = () => {
                  window.removeEventListener("pointermove", onMove);
                  window.removeEventListener("pointerup", finish);
                  window.removeEventListener("pointercancel", finish);
                  filesDragCleanupRef.current = null;
                  setIsResizingFiles(false);
                  setFilesSplitPercent(latestPct);
                  try {
                    window.localStorage.setItem("abw.filesSplitPercent", String(latestPct));
                  } catch {
                    // ignore storage errors
                  }
                };
                filesDragCleanupRef.current = () => {
                  window.removeEventListener("pointermove", onMove);
                  window.removeEventListener("pointerup", finish);
                  window.removeEventListener("pointercancel", finish);
                  filesDragCleanupRef.current = null;
                };
                window.addEventListener("pointermove", onMove);
                window.addEventListener("pointerup", finish);
                window.addEventListener("pointercancel", finish);
              }}
              role="separator"
            />
            {!isCompactViewport || compactFilesPane === "preview" ? (
              <Suspense fallback={<div className="preview-panel loading">Loading preview...</div>}>
                <PreviewPanel
                  onClosePreview={previewFromWrike ? () => void restoreWrikeView() : undefined}
                  onDeleteDownload={removeDownloadedFile}
                  onOpenSourceTask={(record) => void openRecordSourceTask(record)}
                  onPreviewBesideTask={isDesktopRuntime() && !isCompactViewport
                    ? (record) => void previewBesideTask(record) : undefined}
                  onRevealDownload={revealDownloadedFile}
                  onCompare={selectedRecord && comparable.length > 1 && comparable.includes(selectedRecord)
                    ? () => {
                        const others = comparable.filter(file => file.id !== selectedRecord.id);
                        const second = others.find(file => file.fileName === selectedRecord.fileName)
                          ?? others.find(file => file.kind === selectedRecord.kind) ?? others[0];
                        setComparison([selectedRecord.id, second.id]);
                      } : undefined}
                  record={selectedRecord}
                />
              </Suspense>
            ) : null}
          </div>
        ) : screen === "finance" && settings.enableFinanceTab ? (
          <Suspense
            fallback={
              <div className="finance-screen finance-loading-shell">
                <div className="finance-loading-spinner" />
                <span>Opening Finance workspace…</span>
              </div>
            }
          >
            <FinanceDashboard
              onBadgeCountChange={setFinanceBadgeCount}
              onNotify={setNotice}
            />
          </Suspense>
        ) : (
          <div className="settings-screen">
            <Suspense fallback={<p role="status">Opening settings…</p>}>
              <SettingsPanel
                appVersion={APP_VERSION}
                clearingDownloads={clearingDownloads}
                diagnostics={{
                  totalTabs: wrikeTabs.length,
                  initializedTabs: wrikeTabs.filter((tab) => initializedTabIdsRef.current.has(tab.id)).length,
                  suspendedTabs: suspendedTabIds.length,
                  startupReadyMs,
                  warmSwitch: summarise(samples.current.warm),
                  quickOpen: summarise(samples.current.quick),
                  memory: settings.suspendInactiveTabsMinutes === ADAPTIVE
                    ? (pressure.current ?? "?") + "% used · " + idleMinutes(ADAPTIVE, pressure.current) + " min"
                    : settings.suspendInactiveTabsMinutes ? settings.suspendInactiveTabsMinutes + " min" : "Off",
                  activeWrikeTabId: isDesktopRuntime() && initializedTabIdsRef.current.has(activeWrikeTabId)
                    ? activeWrikeTabId
                    : null,
                  pdfCacheEntries: cacheStats.pdfEntries,
                  pdfCacheBytes: cacheStats.pdfBytes,
                  spreadsheetCacheEntries: cacheStats.spreadsheetEntries,
                  spreadsheetCacheBytes: cacheStats.spreadsheetBytes,
                  onClearPreviewCaches: () => {
                    clearAllPreviewCaches();
                    setDiagnosticsVersion((current) => current + 1);
                    setNotice("In-memory preview caches cleared.");
                  },
                }}
                downloadsStats={downloadsStats}
                settings={settings}
                storagePaths={storagePaths}
                updateState={appUpdate}
                onChange={(next) => void updateSettings(next)}
                onCheckForUpdates={() => void (appUpdate.phase === "staged" ? cancelQueuedInstall() : runUpdateCheck(true))}
                onClearUnpinnedDownloads={handleClearUnpinnedDownloads}
                onInstallUpdate={(later) => void startUpdateInstall(later)}
                onOpenDownloadsFolder={handleOpenDownloadsFolder}
                onPickStorageFolder={handlePickStorageFolder}
                onPreviewOnboarding={() => setWelcomeMode("preview")}
                onResetApp={() => void handleResetApp()}
                onTestNotification={() => void testNotification()}
              />
            </Suspense>
          </div>
        )}
      </main>
      {ticketModal ? (
        <Suspense fallback={null}>
          <TicketDrawerModal
            favorites={settings.favoriteTickets}
            history={settings.visitHistory}
            mode={ticketModal}
            onClearHistory={clearVisitHistory}
            onClose={() => void closeTicketModal()}
            onOpenUrl={(url, title) => void openTicketUrl(url, title)
              .catch((error) => setNotice(`Unable to open ticket: ${String(error)}`))}
            onRemoveFavorite={removeFavoriteUrl}
          />
        </Suspense>
      ) : null}
      {quickSwitchOpen ? (
        <Suspense fallback={null}>
          <QuickSwitcher items={quickSwitchItems()} onSave={saveGroup}
            onReady={() => recordLatency("quick", quickStart.current)}
            onTask={(id, duplicate) => {
              setQuickSwitchOpen(false);
              void addWrikeTab(preferredWrikeUrl("https://www.wrike.com/open.htm?id=" + id), undefined, duplicate)
                .catch(error => setNotice(String(error)));
            }} onClose={() => {
            setQuickSwitchOpen(false);
            if (screen === "wrike") void restoreWrikeView().catch((error) => setNotice(String(error)));
          }} />
        </Suspense>
      ) : null}
      {welcomeMode && !isLaunchSplashVisible ? (
        <Suspense fallback={null}>
          <WelcomeModal onContinue={(openSettings) => void dismissWelcomeModal(openSettings)} />
        </Suspense>
      ) : null}
    </div>
    {isLaunchSplashVisible ? (
      <div
        className="launch-splash"
        aria-label="Opening ABW"
        onAnimationEnd={(event) => {
          if (event.animationName === "launch-splash-away") {
            splashEndedRef.current = true;
            splashResolverRef.current?.();
            splashResolverRef.current = null;
          }
        }}
        role="status"
      >
        <div className="launch-splash-stack">
          <div className="launch-splash-mark">
            <img src="/abw.svg" alt="" />
          </div>
          <div className="launch-splash-title-clip">
            <AbwWordmark className="launch-splash-brand-title" />
          </div>
        </div>
      </div>
    ) : null}
    </>
  );
}

