import { ADAPTIVE } from "../../lib/wrikePerformance";
import { memo, useEffect, useMemo, useState, type ReactNode } from "react";
import { normalizedStartupUrls, normalizeUrlInput } from "../../lib/workspaceUtils";
import { readWrikePageTiming, type WrikePageTiming } from "../../lib/desktop";
import {
  APP_THEMES,
  type AppThemeId,
  type AppUpdateState,
  type DownloadsStorageStats,
  type Settings,
  type StorageLocationPreset,
  type StoragePaths,
} from "../../types";

export interface WorkspaceDiagnostics {
  totalTabs: number;
  initializedTabs: number;
  suspendedTabs: number;
  startupReadyMs: number | null;
  warmSwitch: string;
  quickOpen: string;
  memory: string;
  activeWrikeTabId: string | null;
  pdfCacheEntries: number;
  pdfCacheBytes: number;
  spreadsheetCacheEntries: number;
  spreadsheetCacheBytes: number;
  onClearPreviewCaches: () => void;
}

interface Props {
  appVersion: string;
  clearingDownloads: boolean;
  diagnostics?: WorkspaceDiagnostics;
  downloadsStats: DownloadsStorageStats | null;
  settings: Settings;
  storagePaths: StoragePaths | null;
  updateState: AppUpdateState;
  onChange: (next: Settings) => void;
  onCheckForUpdates: () => void;
  onClearUnpinnedDownloads: () => void;
  onInstallUpdate: (onQuit?: boolean) => void;
  onOpenDownloadsFolder: (target?: "downloads" | "previews" | "abw") => void;
  onPickStorageFolder: (initialPath?: string | null) => Promise<string | null>;
  onPreviewOnboarding: () => void;
  onResetApp: () => void;
  onTestNotification: () => void;
}

function PageTimingDiagnostic({ tabId }: { tabId: string }) {
  const [timing, setTiming] = useState<WrikePageTiming | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function measure() {
    setBusy(true);
    setError("");
    try {
      setTiming(await readWrikePageTiming(tabId));
    } catch (reason) {
      setTiming(null);
      setError(String(reason));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <button type="button" className="secondary-action" disabled={busy} onClick={measure}>
        {busy ? "Reading timings…" : "Measure Wrike page load"}
      </button>
      <div role="status">
        {error && <p>{error}</p>}
        {timing && (
          <>
            <p>Last full navigation · First byte {timing.firstByteMs === null ? "pending" : `${timing.firstByteMs} ms`} · Document load {timing.loadMs === null ? "pending" : `${timing.loadMs} ms`}</p>
            <p>Buffered HTTP resource timings · {timing.cached} cached · {timing.transferred} with network transfer · {timing.unknown} undetermined</p>
            {timing.lastTaskTitleMs != null && <p>Last matching ABW ticket open · Task title detected after {timing.lastTaskTitleMs} ms</p>}
          </>
        )}
      </div>
    </div>
  );
}

function matchesSearch(query: string, ...fields: Array<string | undefined>): boolean {
  const normalized = query.trim().toLowerCase();
  if (!normalized) {
    return true;
  }
  return fields.some((field) => (field ?? "").toLowerCase().includes(normalized));
}

function HighlightText({ text, query }: { text: string; query: string }) {
  const normalized = query.trim();
  if (!normalized) {
    return <>{text}</>;
  }
  const escaped = normalized.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const parts = text.split(new RegExp(`(${escaped})`, "gi"));
  return (
    <>
      {parts.map((part, index) =>
        part.toLowerCase() === normalized.toLowerCase() ? (
          <mark className="setting-highlight" key={index}>
            {part}
          </mark>
        ) : (
          <span key={index}>{part}</span>
        ),
      )}
    </>
  );
}

function AnimatedSettingItem({
  visible,
  children,
  className = "",
}: {
  visible: boolean;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      aria-hidden={!visible}
      className={`setting-filter-item ${visible ? "is-visible" : "is-hidden"} ${className}`.trim()}
      inert={!visible ? true : undefined}
    >
      <div className="setting-filter-inner">{children}</div>
    </div>
  );
}

function resolveLocationDisplayPath(
  preset: StorageLocationPreset,
  customFolder: string | null,
  storagePaths: StoragePaths | null,
  defaultLabel: string,
): string {
  if (preset === "windowsDownloads") {
    return storagePaths?.windowsDownloadsDir || "Windows Downloads folder";
  }
  if (preset === "abwFolder") {
    return storagePaths?.abwFolderDir || "ABW folder";
  }
  return customFolder?.trim() || defaultLabel;
}

function normalizeFolderCompare(path: string | null | undefined): string {
  return String(path ?? "")
    .trim()
    .replace(/\//g, "\\")
    .replace(/\\+$/, (match, offset, full) => (offset > 0 && full[offset - 1] === ":" ? match : ""))
    .toLowerCase();
}

export default memo(function SettingsPanel({
  appVersion,
  clearingDownloads,
  diagnostics,
  downloadsStats,
  settings,
  storagePaths,
  updateState,
  onChange,
  onCheckForUpdates,
  onClearUnpinnedDownloads,
  onInstallUpdate,
  onOpenDownloadsFolder,
  onPickStorageFolder,
  onPreviewOnboarding,
  onResetApp,
  onTestNotification,
}: Props) {
  const [searchQuery, setSearchQuery] = useState("");
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [confirmCleanupOpen, setConfirmCleanupOpen] = useState(false);
  const [browsingKind, setBrowsingKind] = useState<"download" | "preview" | null>(null);
  const query = searchQuery.trim();

  useEffect(() => {
    if (!confirmResetOpen && !confirmCleanupOpen) {
      return;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setConfirmResetOpen(false);
        setConfirmCleanupOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [confirmCleanupOpen, confirmResetOpen]);

  const showUpdatesHeader = matchesSearch(query, "App updates", "version", "GitHub Releases", "install");
  const showAutoUpdateToggle = matchesSearch(
    query,
    "Check for updates automatically",
    "Check GitHub Releases quietly when ABW opens and periodically in the background.",
  );
  const showUpdatesSection = showUpdatesHeader || showAutoUpdateToggle;

  const showLaunchWrike = matchesSearch(
    query,
    "Show Wrike workspace on launch",
    "Open your startup tabs whenever ABW starts. You can still reopen the previous session from the launch toast.",
  );
  const showLaunchSplash = matchesSearch(
    query,
    "Show launch splash screen",
    "Play the ABW startup splash animation when opening the app. Turn off to open your workspace immediately.",
  );
  const showSystemStartup = matchesSearch(
    query,
    "Open ABW app at system startup",
    "Start ABW automatically when you sign in to Windows.",
  );
  const showStartMinimized = matchesSearch(
    query,
    "Start minimized to notification area",
    "Launch ABW quietly in the Windows notification area when opened at system startup.",
  );
  const showCloseToTray = matchesSearch(
    query,
    "Close app to notification area (higher memory usage)",
    "Keep ABW running in the notification area when its window is closed so it can reopen quickly. This uses more memory.",
  );
  const showSuspendOnTrayHide = matchesSearch(
    query,
    "Suspend tabs when minimized to notification area",
    "Suspend Wrike tabs when ABW hides to the notification area to reclaim WebView2 memory while minimized.",
  );
  const showConfirmClose = matchesSearch(
    query,
    "Confirm before closing with multiple tabs open",
    "Ask before quitting when more than one Wrike tab is open. Closing to the notification area keeps your tabs running.",
  );
  const showExternalLinks = matchesSearch(
    query,
    "Open external links in default browser",
    "Open non-Wrike links in your default Windows browser instead of opening them inside ABW.",
  );
  const showCustomContextMenu = matchesSearch(
    query,
    "Custom right-click menu",
    "Show ABW's custom right-click menu in Wrike with Open in new tab and Share shortcuts. Turn off to use the default browser menu.",
  );
  const showNativeImageViewer = matchesSearch(
    query,
    "Use native Wrike viewer for images",
    "Open image attachments in Wrike's built-in viewer instead of downloading them into ABW's file preview.",
  );
  const showBlockWrikeTrackers = matchesSearch(
    query,
    "Block Wrike analytics & ad trackers",
    "Google Tag Manager",
    "Google Ads",
    "Amplitude",
    "Block third-party Google Tag Manager, Google Ads, and Amplitude requests inside Wrike tabs for faster loading. Reload open tabs to apply to scripts already loaded.",
  );
  const showSuspendInactiveTabs = matchesSearch(
    query,
    "Suspend inactive background tabs",
    "Suspend hidden Wrike tabs after inactivity to reclaim WebView2 memory (~600 MB per tab) while keeping your place intact.",
  );
  const showSuspendSelectedTab = matchesSearch(query, "Suspend Wrike while using Files or Finance");
  const showStartupTabs = matchesSearch(
    query,
    "Startup and new tabs",
    "The first URL is the new tab default. All URLs open together on launch.",
    ...settings.startupTabUrls,
  );
  const showStartupWindowHeader = matchesSearch(
    query,
    "Startup & Window",
    "Control how ABW launches, opens startup tabs, and behaves when closing.",
  );
  const showStartupWindowSection =
    showStartupWindowHeader ||
    showLaunchWrike ||
    showLaunchSplash ||
    showSystemStartup ||
    showStartMinimized ||
    showCloseToTray ||
    showConfirmClose ||
    showStartupTabs;

  const showWrikeBehaviorHeader = matchesSearch(
    query,
    "Wrike Behavior",
    "Choose how links, menus, and file attachments open inside Wrike tabs.",
  );
  const showWrikeBehaviorSection =
    showWrikeBehaviorHeader ||
    showExternalLinks ||
    showCustomContextMenu ||
    showNativeImageViewer;

  const showPerformanceHeader = matchesSearch(
    query,
    "Performance & Memory",
    "Control tracker blocking and background tab suspension to keep ABW fast and lean.",
  );
  const showPerformanceSection =
    showPerformanceHeader ||
    showBlockWrikeTrackers ||
    showSuspendOnTrayHide ||
    showSuspendInactiveTabs ||
    showSuspendSelectedTab;

  const showDownloadNotifications = matchesSearch(
    query,
    "Download complete notifications",
    "Show a Windows notification when a file downloaded from Wrike finishes saving.",
  );
  const showWrikeNotifications = matchesSearch(
    query,
    "Wrike notifications",
    "Comments, mentions and assignments use Wrike notifications in your live workspace tabs. Keep Wrike open and enable notifications when prompted.",
    "Send test notification",
  );
  const showNotificationsHeader = matchesSearch(
    query,
    "Notifications",
    "Configure Windows alerts for downloads and Wrike activity.",
  );
  const showNotificationsSection =
    showNotificationsHeader || showDownloadNotifications || showWrikeNotifications;

  const resolvedDownloadPath = resolveLocationDisplayPath(
    settings.downloadLocation,
    settings.downloadCustomFolder,
    storagePaths,
    "Windows Downloads folder",
  );
  const resolvedPreviewPath = resolveLocationDisplayPath(
    settings.previewLocation,
    settings.previewCustomFolder,
    storagePaths,
    "ABW folder",
  );

  const showDownloadLocation = matchesSearch(
    query,
    "Downloaded files folder",
    "Where files are saved when downloaded from Wrike (such as More options -> Download).",
    "Windows Downloads",
    "ABW folder",
    "Browse",
    resolvedDownloadPath,
  );
  const showPreviewLocation = matchesSearch(
    query,
    "Previewed files folder",
    "Where files are stored when opened directly in ABW's file previewer.",
    "ABW folder",
    "Windows Downloads",
    "Browse",
    resolvedPreviewPath,
  );
  const showOpenDownloaded = matchesSearch(
    query,
    "Open downloaded files automatically",
    "Automatically open each downloaded file in its default Windows application as soon as it finishes downloading.",
  );
  const showDownloadsCleanup = matchesSearch(
    query,
    "ABW folder storage",
    "Downloads storage",
    "Open ABW folder",
    "Clean up unpinned files",
    "Clean up unpinned downloads",
    "Pinned files are kept during cleanup.",
  );
  const showFileManagementHeader = matchesSearch(
    query,
    "File management",
    "Choose where downloaded and previewed files are saved, and manage ABW's internal storage.",
  );
  const showFileManagementSection =
    showFileManagementHeader ||
    showDownloadLocation ||
    showPreviewLocation ||
    showOpenDownloaded ||
    showDownloadsCleanup;

  async function browseFolder(kind: "download" | "preview") {
    if (browsingKind) return;
    setBrowsingKind(kind);
    try {
      const initialPath = kind === "download" ? resolvedDownloadPath : resolvedPreviewPath;
      const picked = await onPickStorageFolder(initialPath);
      if (!picked) {
        return;
      }
      const normalizedPicked = normalizeFolderCompare(picked);
      let nextPreset: StorageLocationPreset = "custom";
      let nextCustom: string | null = picked;
      if (
        storagePaths?.windowsDownloadsDir &&
        normalizedPicked === normalizeFolderCompare(storagePaths.windowsDownloadsDir)
      ) {
        nextPreset = "windowsDownloads";
        nextCustom = null;
      } else if (
        storagePaths?.abwFolderDir &&
        normalizedPicked === normalizeFolderCompare(storagePaths.abwFolderDir)
      ) {
        nextPreset = "abwFolder";
        nextCustom = null;
      }
      if (kind === "download") {
        onChange({
          ...settings,
          downloadLocation: nextPreset,
          downloadCustomFolder: nextCustom,
        });
      } else {
        onChange({
          ...settings,
          previewLocation: nextPreset,
          previewCustomFolder: nextCustom,
        });
      }
    } finally {
      setBrowsingKind(null);
    }
  }

  const showThemeSection = matchesSearch(
    query,
    "Theme",
    "Match ABW's title bar to a Wrike-inspired workspace colour.",
    "Automatically match Wrike theme",
    "Automatically match the top window bar to the theme selected in your Wrike workspace sidebar. Choosing a theme below switches to manual selection.",
    ...APP_THEMES.map((theme) => theme.label),
  );

  const showSpellCheckToggle = matchesSearch(
    query,
    "Spell check",
    "Mark misspellings in Wrike editors and ABW search fields using WebView2 spell checking.",
  );
  const showSpellCheckTopbar = matchesSearch(
    query,
    "Show spell check in topbar",
    "Show a quick spell check toggle button in the top window bar.",
  );
  const showDictionary = matchesSearch(
    query,
    "Custom dictionary",
    "Add campaign names, client names and abbreviations that ABW should accept.",
    ...settings.customDictionary,
  );
  const showSpellHeader = matchesSearch(
    query,
    "Spell check",
    "Manage spell checking in Wrike editors and your custom dictionary.",
  );
  const showSpellSection =
    showSpellHeader || showSpellCheckToggle || showSpellCheckTopbar || showDictionary;

  const showAdvancedSection = matchesSearch(
    query,
    "Advanced",
    "Finance tab",
    "MQS",
    "Prisma",
    "Beta",
    "Preview onboarding",
    "View the first-launch welcome dialog.",
  );

  const showDiagnosticsSection =
    Boolean(diagnostics) &&
    matchesSearch(
      query,
      "Workspace diagnostics",
      "Startup time",
      "Wrike page load",
      "Resource cache",
      "Wrike tabs",
      "Preview caches",
      "Clear preview caches",
    );

  const hasAnyMatches =
    showUpdatesSection ||
    showStartupWindowSection ||
    showWrikeBehaviorSection ||
    showPerformanceSection ||
    showNotificationsSection ||
    showFileManagementSection ||
    showThemeSection ||
    showSpellSection;

  const unpinnedCount = downloadsStats
    ? Math.max(0, downloadsStats.totalFiles - downloadsStats.pinnedFiles)
    : 0;

  return (
    <section className="settings-panel">
      <header className="settings-header-row">
        <div>
          <h1>Settings</h1>
          <p>Preferences apply to ABW and your live Wrike workspace tabs.</p>
        </div>
        <div className="settings-search-box">
          <input
            aria-label="Search settings"
            onChange={(event) => setSearchQuery(event.target.value)}
            placeholder="Search settings..."
            type="search"
            value={searchQuery}
          />
          {searchQuery ? (
            <button
              aria-label="Clear settings search"
              className="settings-search-clear"
              onClick={() => setSearchQuery("")}
              type="button"
            >
              ×
            </button>
          ) : null}
        </div>
      </header>

      {!hasAnyMatches ? (
        <div className="settings-no-results">
          <strong>No matching settings</strong>
          <p>Try searching for updates, theme, notifications, spell check, or tabs.</p>
        </div>
      ) : null}

      <AnimatedSettingItem className="setting-section-item" visible={showUpdatesSection}>
        <AppUpdateSettings
          appVersion={appVersion}
          autoCheckForUpdates={settings.autoCheckForUpdates}
          onAutoCheckChange={(autoCheckForUpdates) => onChange({ ...settings, autoCheckForUpdates })}
          onCheckForUpdates={onCheckForUpdates}
          onInstallUpdate={onInstallUpdate}
          query={query}
          showAutoUpdateToggle={showAutoUpdateToggle || showUpdatesHeader}
          updateState={updateState}
        />
      </AnimatedSettingItem>

      <AnimatedSettingItem className="setting-section-item" visible={showStartupWindowSection}>
        <div className="setting-group">
          <div className="setting-group-header">
            <h2><HighlightText query={query} text="Startup & Window" /></h2>
            <p><HighlightText query={query} text="Control how ABW launches, opens startup tabs, and behaves when closing." /></p>
          </div>
          <AnimatedSettingItem visible={showLaunchWrike || showStartupWindowHeader}>
            <SettingToggle
              checked={settings.launchWrikeOnStart}
              description="Open your startup tabs whenever ABW starts. You can still reopen the previous session from the launch toast."
              label="Show Wrike workspace on launch"
              onChange={(launchWrikeOnStart) => onChange({ ...settings, launchWrikeOnStart })}
              query={query}
            />
          </AnimatedSettingItem>
          <AnimatedSettingItem visible={showLaunchSplash || showStartupWindowHeader}>
            <SettingToggle
              checked={settings.showLaunchSplash}
              description="Play the ABW startup splash animation when opening the app. Turn off to open your workspace immediately."
              label="Show launch splash screen"
              onChange={(showLaunchSplash) => onChange({ ...settings, showLaunchSplash })}
              query={query}
            />
          </AnimatedSettingItem>
          <AnimatedSettingItem visible={showSystemStartup || showStartupWindowHeader}>
            <SettingToggle
              checked={settings.openAbwAtSystemStartup}
              description="Start ABW automatically when you sign in to Windows."
              label="Open ABW app at system startup"
              onChange={(openAbwAtSystemStartup) => onChange({ ...settings, openAbwAtSystemStartup })}
              query={query}
            />
          </AnimatedSettingItem>
          <AnimatedSettingItem visible={showStartMinimized || showStartupWindowHeader}>
            <SettingToggle
              checked={settings.startMinimizedToTray}
              description="Launch ABW quietly in the Windows notification area when opened at system startup."
              label="Start minimized to notification area"
              onChange={(startMinimizedToTray) => onChange({ ...settings, startMinimizedToTray })}
              query={query}
            />
          </AnimatedSettingItem>
          <AnimatedSettingItem visible={showCloseToTray || showStartupWindowHeader}>
            <SettingToggle
              checked={settings.closeToNotificationArea}
              description="Keep ABW running in the notification area when its window is closed so it can reopen quickly. This uses more memory."
              label="Close app to notification area (higher memory usage)"
              onChange={(closeToNotificationArea) => onChange({ ...settings, closeToNotificationArea })}
              query={query}
            />
          </AnimatedSettingItem>
          <AnimatedSettingItem visible={showConfirmClose || showStartupWindowHeader}>
            <SettingToggle
              checked={settings.confirmBeforeClosingTabs}
              description="Ask before quitting when more than one Wrike tab is open. Applies when quitting directly or when Close to notification area is off."
              label="Confirm before closing with multiple tabs open"
              onChange={(confirmBeforeClosingTabs) => onChange({ ...settings, confirmBeforeClosingTabs })}
              query={query}
            />
          </AnimatedSettingItem>
          <AnimatedSettingItem visible={showStartupTabs || showStartupWindowHeader}>
            <StartupTabsSettings
              onChange={(startupTabUrls) => onChange({ ...settings, startupTabUrls })}
              query={query}
              urls={settings.startupTabUrls}
            />
          </AnimatedSettingItem>
        </div>
      </AnimatedSettingItem>

      <AnimatedSettingItem className="setting-section-item" visible={showWrikeBehaviorSection}>
        <div className="setting-group">
          <div className="setting-group-header">
            <h2><HighlightText query={query} text="Wrike Behavior" /></h2>
            <p><HighlightText query={query} text="Choose how links, menus, and file attachments open inside Wrike tabs." /></p>
          </div>
          <AnimatedSettingItem visible={showExternalLinks || showWrikeBehaviorHeader}>
            <SettingToggle
              checked={settings.openExternalLinksInBrowser}
              description="Open non-Wrike links in your default Windows browser instead of opening them inside ABW."
              label="Open external links in default browser"
              onChange={(openExternalLinksInBrowser) =>
                onChange({ ...settings, openExternalLinksInBrowser })
              }
              query={query}
            />
          </AnimatedSettingItem>
          <AnimatedSettingItem visible={showCustomContextMenu || showWrikeBehaviorHeader}>
            <SettingToggle
              checked={settings.customContextMenu}
              description="Show ABW's custom right-click menu in Wrike with Open in new tab and Share shortcuts. Turn off to use the default browser menu."
              label="Custom right-click menu"
              onChange={(customContextMenu) => onChange({ ...settings, customContextMenu })}
              query={query}
            />
          </AnimatedSettingItem>
          <AnimatedSettingItem visible={showNativeImageViewer || showWrikeBehaviorHeader}>
            <SettingToggle
              checked={settings.useNativeWrikeImageViewer}
              description="Open image and PDF attachments in Wrike's built-in viewer instead of downloading them into ABW's file preview."
              label="Use native Wrike viewer for images & PDFs"
              onChange={(useNativeWrikeImageViewer) =>
                onChange({ ...settings, useNativeWrikeImageViewer })
              }
              query={query}
            />
          </AnimatedSettingItem>
        </div>
      </AnimatedSettingItem>

      <AnimatedSettingItem className="setting-section-item" visible={showPerformanceSection}>
        <div className="setting-group">
          <div className="setting-group-header">
            <h2><HighlightText query={query} text="Performance & Memory" /></h2>
            <p><HighlightText query={query} text="Control tracker blocking and background tab suspension to keep ABW fast and lean." /></p>
          </div>
          <AnimatedSettingItem visible={showBlockWrikeTrackers || showPerformanceHeader}>
            <SettingToggle
              checked={settings.blockWrikeTrackers}
              description="Block third-party Google Tag Manager, Google Ads, and Amplitude requests inside Wrike tabs for faster loading. Reload open tabs to apply to scripts already loaded."
              label="Block Wrike analytics & ad trackers"
              onChange={(blockWrikeTrackers) => onChange({ ...settings, blockWrikeTrackers })}
              query={query}
            />
          </AnimatedSettingItem>
          <AnimatedSettingItem visible={showSuspendOnTrayHide || showPerformanceHeader}>
            <SettingToggle
              checked={settings.closeToNotificationArea && settings.suspendTabsOnTrayHide}
              description="Suspend Wrike tabs when ABW hides to the notification area to reclaim WebView2 memory while minimized."
              label="Suspend tabs when minimized to notification area"
              onChange={(suspendTabsOnTrayHide) => onChange({ ...settings, suspendTabsOnTrayHide })}
              query={query}
            />
          </AnimatedSettingItem>
          <AnimatedSettingItem visible={showSuspendInactiveTabs || showPerformanceHeader}>
            <label className="setting">
              <span>
                <strong>
                  <HighlightText query={query} text="Suspend inactive background tabs" />
                </strong>
                <small>
                  <HighlightText
                    query={query}
                    text="Suspend hidden Wrike tabs after inactivity to reduce CPU and memory use while keeping your place. Adaptive shortens the delay as Windows memory use rises."
                  />
                </small>
              </span>
              <select
                aria-label="Suspend inactive background tabs"
                className="setting-select"
                onChange={(event) =>
                  onChange({
                    ...settings,
                    suspendInactiveTabsMinutes: Number(event.target.value),
                  })
                }
                value={settings.suspendInactiveTabsMinutes}
              >
                <option value={0}>Off</option>
                <option value={ADAPTIVE}>Adaptive (2 to 30 minutes)</option>
                <option value={5}>5 minutes</option>
                <option value={15}>15 minutes (Recommended)</option>
                <option value={30}>30 minutes</option>
                <option value={60}>60 minutes</option>
              </select>
            </label>
          </AnimatedSettingItem>
          <AnimatedSettingItem visible={showSuspendSelectedTab || showPerformanceHeader}>
            <SettingToggle
              checked={settings.suspendSelectedTabOnLocalScreens}
              label="Suspend Wrike while using Files or Finance"
              description="Apply the background tab timeout to the selected Wrike tab while Files or Finance is open. Wrike activity in that tab pauses until you return."
              onChange={(suspendSelectedTabOnLocalScreens) => onChange({ ...settings, suspendSelectedTabOnLocalScreens })}
              query={query}
            />
          </AnimatedSettingItem>
        </div>
      </AnimatedSettingItem>

      <AnimatedSettingItem className="setting-section-item" visible={showNotificationsSection}>
        <div className="setting-group">
          <div className="setting-group-header">
            <h2><HighlightText query={query} text="Notifications" /></h2>
            <p><HighlightText query={query} text="Configure Windows alerts for downloads and Wrike activity." /></p>
          </div>
          <AnimatedSettingItem visible={showDownloadNotifications || showNotificationsHeader}>
            <SettingToggle
              checked={settings.downloadNotifications}
              description="Show a Windows notification when a file downloaded from Wrike finishes saving."
              label="Download complete notifications"
              onChange={(downloadNotifications) => onChange({ ...settings, downloadNotifications })}
              query={query}
            />
          </AnimatedSettingItem>
          <AnimatedSettingItem visible={showWrikeNotifications || showNotificationsHeader}>
            <SettingToggle
              checked={settings.wrikeNotifications}
              description="Show native Windows notifications when Wrike sends @mentions, Inbox updates, or task alerts."
              label="Wrike Inbox & @mention notifications"
              onChange={(wrikeNotifications) => onChange({ ...settings, wrikeNotifications })}
              query={query}
            />
          </AnimatedSettingItem>
          <AnimatedSettingItem visible={showWrikeNotifications || showNotificationsHeader}>
            <div className="notification-note">
              <div>
                <h3><HighlightText query={query} text="Wrike notifications" /></h3>
                <p>
                  <HighlightText
                    query={query}
                    text="Comments, mentions and assignments use Wrike notifications in your live workspace tabs. Keep Wrike open and enable notifications when prompted."
                  />
                </p>
              </div>
              <button className="secondary-action" onClick={onTestNotification} type="button">
                <HighlightText query={query} text="Send test notification" />
              </button>
            </div>
          </AnimatedSettingItem>
        </div>
      </AnimatedSettingItem>

      <AnimatedSettingItem className="setting-section-item" visible={showFileManagementSection}>
        <div className="setting-group">
          <div className="setting-group-header">
            <h2><HighlightText query={query} text="File management" /></h2>
            <p>
              <HighlightText
                query={query}
                text="Choose where downloaded and previewed files are saved, and manage ABW's internal storage."
              />
            </p>
          </div>
          <AnimatedSettingItem visible={showDownloadLocation || showFileManagementHeader}>
            <FolderLocationSetting
              browsing={browsingKind === "download"}
              description="Where files are saved when downloaded from Wrike (such as More options -> Download)."
              label="Downloaded files folder"
              location={settings.downloadLocation}
              onBrowse={() => void browseFolder("download")}
              onOpenFolder={() => onOpenDownloadsFolder("downloads")}
              onSelectPreset={(preset) =>
                onChange({
                  ...settings,
                  downloadLocation: preset,
                  downloadCustomFolder:
                    preset === "custom" ? settings.downloadCustomFolder : null,
                })
              }
              presets={[
                { id: "windowsDownloads", label: "Windows Downloads" },
                { id: "abwFolder", label: "ABW folder" },
              ]}
              query={query}
              resolvedPath={resolvedDownloadPath}
            />
          </AnimatedSettingItem>
          <AnimatedSettingItem visible={showPreviewLocation || showFileManagementHeader}>
            <FolderLocationSetting
              browsing={browsingKind === "preview"}
              description="Where files are stored when opened directly in ABW's file previewer."
              label="Previewed files folder"
              location={settings.previewLocation}
              onBrowse={() => void browseFolder("preview")}
              onOpenFolder={() => onOpenDownloadsFolder("previews")}
              onSelectPreset={(preset) =>
                onChange({
                  ...settings,
                  previewLocation: preset,
                  previewCustomFolder:
                    preset === "custom" ? settings.previewCustomFolder : null,
                })
              }
              presets={[
                { id: "abwFolder", label: "ABW folder" },
                { id: "windowsDownloads", label: "Windows Downloads" },
              ]}
              query={query}
              resolvedPath={resolvedPreviewPath}
            />
          </AnimatedSettingItem>
          <AnimatedSettingItem visible={showOpenDownloaded || showFileManagementHeader}>
            <SettingToggle
              checked={settings.openDownloadedFilesAutomatically}
              description="Automatically open each downloaded file in its default Windows application as soon as it finishes downloading."
              label="Open downloaded files automatically"
              onChange={(openDownloadedFilesAutomatically) =>
                onChange({ ...settings, openDownloadedFilesAutomatically })
              }
              query={query}
            />
          </AnimatedSettingItem>
          <AnimatedSettingItem visible={showDownloadsCleanup || showFileManagementHeader}>
            <div className="notification-note">
              <div>
                <h3><HighlightText query={query} text="ABW folder storage" /></h3>
                <p>
                  {downloadsStats
                    ? `${downloadsStats.totalFiles} ${downloadsStats.totalFiles === 1 ? "file" : "files"} (${formatStorageBytes(downloadsStats.totalBytes)}) stored in ABW's folder · ${downloadsStats.pinnedFiles} pinned · ${formatStorageBytes(downloadsStats.unpinnedBytes)} unpinned.`
                    : "Files stored in ABW's internal folder. Pinned files are kept during cleanup."}
                </p>
              </div>
              <div className="storage-actions">
                <button
                  className="secondary-action"
                  onClick={() => onOpenDownloadsFolder("abw")}
                  type="button"
                >
                  <HighlightText query={query} text="Open ABW folder" />
                </button>
                <button
                  className="secondary-action"
                  disabled={clearingDownloads || unpinnedCount === 0}
                  onClick={() => setConfirmCleanupOpen(true)}
                  type="button"
                >
                  <HighlightText
                    query={query}
                    text={clearingDownloads ? "Cleaning up..." : "Clean up unpinned files"}
                  />
                </button>
              </div>
            </div>
          </AnimatedSettingItem>
        </div>
      </AnimatedSettingItem>

      <AnimatedSettingItem className="setting-section-item" visible={showThemeSection}>
        <ThemeSettings
          autoMatch={settings.autoMatchWrikeTheme}
          onAutoMatchChange={(autoMatchWrikeTheme) =>
            onChange({ ...settings, autoMatchWrikeTheme })
          }
          onChange={(theme) =>
            onChange({ ...settings, theme, autoMatchWrikeTheme: false })
          }
          query={query}
          selected={settings.theme}
        />
      </AnimatedSettingItem>

      <AnimatedSettingItem className="setting-section-item" visible={showSpellSection}>
        <div className="setting-group">
          <div className="setting-group-header">
            <h2><HighlightText query={query} text="Spell check" /></h2>
            <p><HighlightText query={query} text="Manage spell checking in Wrike editors and your custom dictionary." /></p>
          </div>
          <AnimatedSettingItem visible={showSpellCheckToggle || showSpellHeader}>
            <SettingToggle
              checked={settings.spellCheck}
              description="Mark misspellings in Wrike editors and ABW search fields using WebView2 spell checking."
              label="Spell check"
              onChange={(spellCheck) => onChange({ ...settings, spellCheck })}
              query={query}
            />
          </AnimatedSettingItem>
          <AnimatedSettingItem visible={showSpellCheckTopbar || showSpellHeader}>
            <SettingToggle
              checked={settings.showSpellCheckInTopbar}
              description="Show a quick spell check toggle button in the top window bar."
              label="Show spell check in topbar"
              onChange={(showSpellCheckInTopbar) => onChange({ ...settings, showSpellCheckInTopbar })}
              query={query}
            />
          </AnimatedSettingItem>
          <AnimatedSettingItem visible={showDictionary || showSpellHeader}>
            <DictionarySettings
              onChange={(customDictionary) => onChange({ ...settings, customDictionary })}
              query={query}
              words={settings.customDictionary}
            />
          </AnimatedSettingItem>
        </div>
      </AnimatedSettingItem>

      <AnimatedSettingItem className="setting-section-item" visible={showAdvancedSection}>
        <div className="setting-group">
          <div className="setting-group-header">
            <h2><HighlightText query={query} text="Advanced" /></h2>
            <p><HighlightText query={query} text="Experimental and opt-in workspace features." /></p>
          </div>
          <SettingToggle
            checked={settings.enableFinanceTab}
            description="Show the Finance tab for MX MQS invoice queries, Prisma Orders risk tracking, and Excel exports."
            label="Finance tab (Beta)"
            onChange={(enableFinanceTab) => onChange({ ...settings, enableFinanceTab })}
            query={query}
          />
          <div className="setting">
            <span>
              <strong><HighlightText query={query} text="Onboarding" /></strong>
              <small><HighlightText query={query} text="View the first-launch welcome dialog." /></small>
            </span>
            <button className="secondary-action" onClick={onPreviewOnboarding} type="button">
              <HighlightText query={query} text="Preview onboarding" />
            </button>
          </div>
        </div>
      </AnimatedSettingItem>

      {diagnostics ? (
        <AnimatedSettingItem className="setting-section-item" visible={showDiagnosticsSection}>
          <div className="setting-group">
            <div className="setting-group-header">
              <h2><HighlightText query={query} text="Workspace diagnostics" /></h2>
              <p><HighlightText query={query} text="Local tab lifecycle, startup timing, and in-memory preview cache telemetry." /></p>
            </div>
            <div className="notification-note">
              <div className="diagnostics-grid">
                <div>
                  <strong><HighlightText query={query} text="Startup time" /></strong>
                  <span>{diagnostics.startupReadyMs !== null ? `${diagnostics.startupReadyMs} ms` : "Pending"}</span>
                </div>
                <div>
                  <strong><HighlightText query={query} text="Wrike tabs" /></strong>
                  <span>
                    {diagnostics.totalTabs} total · {diagnostics.initializedTabs} initialized ·{" "}
                    {Math.max(0, diagnostics.totalTabs - diagnostics.initializedTabs)} lazy ·{" "}
                    {diagnostics.suspendedTabs} suspended
                  </span>
                </div>
                <div>
                  <strong><HighlightText query={query} text="Preview caches" /></strong>
                  <span>
                    PDF: {diagnostics.pdfCacheEntries} ({formatStorageBytes(diagnostics.pdfCacheBytes)}) ·
                    Spreadsheets: {diagnostics.spreadsheetCacheEntries} ({formatStorageBytes(diagnostics.spreadsheetCacheBytes)})
                  </span>
                </div>
                <div><strong>Warm tab switch</strong><span>{diagnostics.warmSwitch}</span></div>
                <div><strong>Quick switch</strong><span>{diagnostics.quickOpen}</span></div>
                <div><strong>Memory policy</strong><span>{diagnostics.memory}</span></div>
              </div>
              {diagnostics.activeWrikeTabId && (
                <PageTimingDiagnostic key={diagnostics.activeWrikeTabId} tabId={diagnostics.activeWrikeTabId} />
              )}
              <button
                className="secondary-action"
                disabled={diagnostics.pdfCacheEntries === 0 && diagnostics.spreadsheetCacheEntries === 0}
                onClick={diagnostics.onClearPreviewCaches}
                type="button"
              >
                <HighlightText query={query} text="Clear preview caches" />
              </button>
            </div>
          </div>
        </AnimatedSettingItem>
      ) : null}

      <footer className="settings-footer">
        <span className="settings-footer-meta">
          ABW v{appVersion} · Questions or support: Harry Barnes
        </span>
        <button
          className="settings-reset-btn"
          onClick={() => setConfirmResetOpen(true)}
          title="Reset ABW to default settings"
          type="button"
        >
          Reset
        </button>
      </footer>
      {confirmCleanupOpen ? (
        <div
          className="reset-confirm-backdrop"
          onClick={() => setConfirmCleanupOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label="Confirm downloads cleanup"
        >
          <div className="reset-confirm-modal" onClick={(event) => event.stopPropagation()}>
            <h2>Clean up unpinned files in ABW&apos;s folder?</h2>
            <p>
              This will permanently remove {unpinnedCount}{" "}
              {unpinnedCount === 1 ? "unpinned file" : "unpinned files"} (
              {formatStorageBytes(downloadsStats?.unpinnedBytes ?? 0)}) from ABW&apos;s internal
              folder. Pinned files and files saved to Windows Downloads or custom folders are kept.
            </p>
            <div className="reset-confirm-actions">
              <button
                className="secondary-action"
                onClick={() => setConfirmCleanupOpen(false)}
                type="button"
              >
                Cancel
              </button>
              <button
                className="reset-confirm-danger"
                onClick={() => {
                  setConfirmCleanupOpen(false);
                  onClearUnpinnedDownloads();
                }}
                type="button"
              >
                Clean up
              </button>
            </div>
          </div>
        </div>
      ) : null}
      {confirmResetOpen ? (
        <div
          className="reset-confirm-backdrop"
          onClick={() => setConfirmResetOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label="Confirm app reset"
        >
          <div className="reset-confirm-modal" onClick={(event) => event.stopPropagation()}>
            <h2>Reset ABW?</h2>
            <p>
              This will restore all settings to their defaults and clear your custom dictionary,
              startup tabs, favourites, and ticket history. Your downloaded files will not be
              deleted.
            </p>
            <div className="reset-confirm-actions">
              <button
                className="secondary-action"
                onClick={() => setConfirmResetOpen(false)}
                type="button"
              >
                Cancel
              </button>
              <button
                className="reset-confirm-danger"
                onClick={() => {
                  setConfirmResetOpen(false);
                  onResetApp();
                }}
                type="button"
              >
                Reset app
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
});

function formatStorageBytes(bytes: number): string {
  if (bytes <= 0) {
    return "0 B";
  }
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatUpdateDate(value: string | null): string | null {
  if (!value) {
    return null;
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return null;
  }
  return date.toLocaleString(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

type ReleaseNoteCategory = "new" | "fix" | "speed" | "polish" | "update";

interface ReleaseNoteItem {
  category: ReleaseNoteCategory;
  icon: string;
  label: string;
  text: string;
}

interface ReleaseVersionSection {
  version: string;
  items: ReleaseNoteItem[];
}

function compareSemver(a: string, b: string): number {
  const pa = a.replace(/^v/i, "").split(".").map((n) => Number.parseInt(n, 10) || 0);
  const pb = b.replace(/^v/i, "").split(".").map((n) => Number.parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i += 1) {
    const diff = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

function parseReleaseNoteItem(rawLine: string): ReleaseNoteItem | null {
  let text = rawLine.trim();
  if (!text) return null;
  if (/^#{1,6}\s+what'?s changed/i.test(text)) return null;
  if (/^\*\*full changelog\*\*/i.test(text) || /^full changelog:/i.test(text)) return null;
  if (/^---+$/.test(text)) return null;

  text = text.replace(/^[-*•]\s+/, "").trim();
  text = text.replace(/\s+by\s+@[\w-]+\s+in\s+https?:\/\/\S+$/i, "");
  text = text.replace(/\s*\(#\d+\)\s*$/, "");

  // Match structured emoji + bold label format: "✨ **New:** ..."
  const structured = text.match(/^([✨🐛⚡🎨🔧🚀])\s+\*\*(New|Fix|Speed|Polish|Update):\*\*\s*(.+)$/iu);
  if (structured) {
    const label = structured[2];
    const lower = label.toLowerCase();
    const category: ReleaseNoteCategory =
      lower === "new" || lower === "fix" || lower === "speed" || lower === "polish"
        ? lower
        : "update";
    return {
      category,
      icon: structured[1],
      label: label.charAt(0).toUpperCase() + label.slice(1).toLowerCase(),
      text: structured[3].trim(),
    };
  }

  const prefixMatch = text.match(/^(feat|fix|style|chore|ci|perf|refactor|docs)(?:\([^)]+\))?:\s*(.+)$/i);
  const prefix = prefixMatch ? prefixMatch[1].toLowerCase() : "";
  if (prefixMatch) {
    text = prefixMatch[2].trim();
  }
  text = text.replace(/[;,]\s*(?:and\s+)?bump\s+(?:version\s+)?to\s+v?[\d.]+$/i, "").trim();
  if (!text) return null;

  text = text.charAt(0).toUpperCase() + text.slice(1);
  if (!/[.!?]$/.test(text)) {
    text += ".";
  }

  if (prefix === "fix" || /\b(?:fix|fixed|crash|bug|prevent|restore)\b/i.test(text)) {
    return { category: "fix", icon: "🐛", label: "Fix", text };
  }
  if (prefix === "perf" || /\b(?:faster|speed|memory|cache|suspend|stream|smaller)\b/i.test(text)) {
    return { category: "speed", icon: "⚡", label: "Speed", text };
  }
  if (prefix === "style" || /\b(?:hover|animation|corner|theme|dark|polish|align|layout)\b/i.test(text)) {
    return { category: "polish", icon: "🎨", label: "Polish", text };
  }
  return { category: "new", icon: "✨", label: "New", text };
}

function parseReleaseSections(
  raw: string | null,
  fallbackVersion: string | null
): ReleaseVersionSection[] {
  if (!raw) return [];
  const sections: ReleaseVersionSection[] = [];
  let current: ReleaseVersionSection | null = null;

  for (const line of raw.split(/\r?\n/)) {
    const headingMatch = line.trim().match(/^#{2,3}\s+(?:what'?s new in\s+)?v?(\d+\.\d+\.\d+)\b/i);
    if (headingMatch) {
      current = { version: headingMatch[1], items: [] };
      sections.push(current);
      continue;
    }
    const item = parseReleaseNoteItem(line);
    if (!item) continue;
    if (!current) {
      current = { version: fallbackVersion || "", items: [] };
      sections.push(current);
    }
    if (!current.items.some((existing) => existing.text.toLowerCase() === item.text.toLowerCase())) {
      current.items.push(item);
    }
  }

  return sections.filter((section) => section.items.length > 0);
}

function AppUpdateSettings({
  appVersion,
  autoCheckForUpdates,
  query,
  showAutoUpdateToggle,
  updateState,
  onAutoCheckChange,
  onCheckForUpdates,
  onInstallUpdate,
}: {
  appVersion: string;
  autoCheckForUpdates: boolean;
  query: string;
  showAutoUpdateToggle: boolean;
  updateState: AppUpdateState;
  onAutoCheckChange: (checked: boolean) => void;
  onCheckForUpdates: () => void;
  onInstallUpdate: (onQuit?: boolean) => void;
}) {
  const { phase, latestVersion, notes, pubDate, checkedAt, downloadedBytes, totalBytes, error } =
    updateState;
  const isBusy = phase === "checking" || phase === "downloading" || phase === "installing";
  const progressPercent =
    totalBytes && totalBytes > 0
      ? Math.min(100, Math.round((downloadedBytes / totalBytes) * 100))
      : null;
  const releaseDate = formatUpdateDate(pubDate);
  const checkedTime = checkedAt
    ? new Date(checkedAt).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })
    : null;
  const { upcomingSections, currentSection } = useMemo(() => {
    const all = parseReleaseSections(notes, latestVersion);
    const upcoming: ReleaseVersionSection[] = [];
    let current: ReleaseVersionSection | null = null;
    for (const section of all) {
      if (!section.version) {
        upcoming.push(section);
      } else if (compareSemver(section.version, appVersion) > 0) {
        upcoming.push(section);
      } else if (compareSemver(section.version, appVersion) === 0 && !current) {
        current = section;
      }
    }
    return { upcomingSections: upcoming, currentSection: current };
  }, [notes, latestVersion, appVersion]);

  let summary = `Running ABW v${appVersion}.`;
  if (phase === "checking") {
    summary = `Checking GitHub Releases for a newer version than v${appVersion}...`;
  } else if (phase === "available" && latestVersion) {
    summary = `ABW v${latestVersion} is ready to install${releaseDate ? ` (released ${releaseDate})` : ""}.`;
  } else if (phase === "downloading") {
    summary =
      progressPercent !== null && totalBytes
        ? `Downloading ABW v${latestVersion ?? ""}: ${formatStorageBytes(downloadedBytes)} of ${formatStorageBytes(totalBytes)} (${progressPercent}%).`
        : `Downloading ABW v${latestVersion ?? ""} (${formatStorageBytes(downloadedBytes)})...`;
  } else if (phase === "installing") {
    summary = `Verifying signature and installing ABW v${latestVersion ?? ""}. ABW will restart automatically.`;
  } else if (phase === "staged") {
    summary = "Update ready. Quit ABW to install it. Hiding in the tray keeps it pending.";
  } else if (phase === "up-to-date") {
    summary = `You're up to date on ABW v${appVersion}${checkedTime ? ` · Last checked at ${checkedTime}` : ""}.`;
  } else if (phase === "no-release") {
    summary = `Running ABW v${appVersion}. No published release was found on GitHub Releases yet.`;
  } else if (phase === "error") {
    summary = error || "Unable to check for updates right now.";
  }

  return (
    <div className="setting-group">
      <div className="setting-group-header update-panel-header">
        <div>
          <h2><HighlightText query={query} text="App updates" /></h2>
          <div className="update-summary-clip">
            <p
              className={`update-summary-text ${
                phase === "checking"
                  ? "is-checking"
                  : phase === "idle"
                    ? ""
                    : "is-result"
              } ${phase === "error" ? "update-error" : ""}`.trim()}
              key={phase}
            >
              <HighlightText query={query} text={summary} />
            </p>
          </div>
        </div>
        <div className="update-actions">
          {(phase === "available" || (phase === "error" && latestVersion)) && latestVersion ? (
            <button
              className="primary-action"
              disabled={isBusy}
              onClick={() => onInstallUpdate()}
            >
              Install v{latestVersion}
            </button>
          ) : null}
          {phase === "available" && <button className="secondary-action" onClick={() => onInstallUpdate(true)}>Install on quit</button>}
          <button className="secondary-action" disabled={isBusy} onClick={onCheckForUpdates}>
            {phase === "staged" ? "Cancel scheduled update" : phase === "checking" ? "Checking..." : "Check for updates"}
          </button>
        </div>
      </div>
      {phase === "downloading" || phase === "installing" ? (
        <div className="update-progress-wrap">
          <div
            aria-label="Update download progress"
            aria-valuemax={100}
            aria-valuemin={0}
            aria-valuenow={phase === "installing" ? 100 : progressPercent ?? undefined}
            className="update-progress"
            role="progressbar"
          >
            <div
              className={`update-progress-fill ${progressPercent === null && phase === "downloading" ? "indeterminate" : ""}`}
              style={{ width: `${phase === "installing" ? 100 : progressPercent ?? 35}%` }}
            />
          </div>
        </div>
      ) : null}
      {upcomingSections.length > 0 &&
      (phase === "available" || phase === "downloading" || phase === "installing") ? (
        <div className="update-notes-card">
          <div className="update-notes-header">
            <strong>What's new</strong>
            {upcomingSections.length > 1 ? (
              <span className="update-notes-span">
                Includes {upcomingSections.length} releases since v{appVersion}
              </span>
            ) : null}
          </div>
          <div className="update-notes-sections">
            {upcomingSections.map((section, sectionIndex) => (
              <div className="update-version-block" key={section.version || sectionIndex}>
                {section.version ? (
                  <div className="update-version-heading">
                    <span className="update-version-pill">v{section.version}</span>
                    {sectionIndex === 0 ? (
                      <span className="update-version-badge">Latest</span>
                    ) : null}
                  </div>
                ) : null}
                <ul className="update-notes-list">
                  {section.items.map((item, itemIndex) => (
                    <li key={itemIndex}>
                      <span className={`update-note-tag is-${item.category}`}>
                        <span aria-hidden="true">{item.icon}</span> {item.label}
                      </span>
                      <span className="update-note-text">{item.text}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
          {currentSection ? (
            <details className="update-current-notes">
              <summary>Currently installed (v{currentSection.version})</summary>
              <ul className="update-notes-list">
                {currentSection.items.map((item, itemIndex) => (
                  <li key={itemIndex}>
                    <span className={`update-note-tag is-${item.category}`}>
                      <span aria-hidden="true">{item.icon}</span> {item.label}
                    </span>
                    <span className="update-note-text">{item.text}</span>
                  </li>
                ))}
              </ul>
            </details>
          ) : null}
        </div>
      ) : null}
      <AnimatedSettingItem visible={showAutoUpdateToggle}>
        <SettingToggle
          checked={autoCheckForUpdates}
          description="Check GitHub Releases quietly when ABW opens and periodically in the background."
          label="Check for updates automatically"
          onChange={onAutoCheckChange}
          query={query}
        />
      </AnimatedSettingItem>
    </div>
  );
}

function StartupTabsSettings({
  urls,
  query,
  onChange,
}: {
  urls: string[];
  query: string;
  onChange: (urls: string[]) => void;
}) {
  const [draft, setDraft] = useState("");
  const [validationError, setValidationError] = useState<string | null>(null);
  const normalizedUrls = useMemo(() => normalizedStartupUrls(urls), [urls]);

  function addUrl() {
    const next = normalizeUrlInput(draft);
    if (!next) {
      setValidationError("Enter a valid https:// or http:// URL.");
      return;
    }
    setValidationError(null);
    onChange(normalizedStartupUrls([...normalizedUrls, next]));
    setDraft("");
  }

  function commitUrl(index: number, value: string, input: HTMLInputElement) {
    const trimmed = value.trim();
    if (!trimmed) {
      if (normalizedUrls.length > 1) {
        setValidationError(null);
        onChange(normalizedStartupUrls(normalizedUrls.filter((_, i) => i !== index)));
      } else {
        input.value = normalizedUrls[index];
        setValidationError("At least one startup tab URL is required.");
      }
      return;
    }
    const next = normalizeUrlInput(trimmed);
    if (!next) {
      input.value = normalizedUrls[index];
      setValidationError("Invalid URL — reverted to previous value.");
      return;
    }
    setValidationError(null);
    const updated = [...normalizedUrls];
    updated[index] = next;
    onChange(normalizedStartupUrls(updated));
  }

  function moveUrl(index: number, delta: -1 | 1) {
    const target = index + delta;
    if (target < 0 || target >= normalizedUrls.length) {
      return;
    }
    const updated = [...normalizedUrls];
    [updated[index], updated[target]] = [updated[target], updated[index]];
    setValidationError(null);
    onChange(updated);
  }

  return (
    <div className="startup-tabs-panel">
      <div>
        <h2><HighlightText query={query} text="Startup and new tabs" /></h2>
        <p><HighlightText query={query} text="The first URL is the new tab default. All URLs open together on launch." /></p>
      </div>
      <div className="startup-url-list">
        {normalizedUrls.map((url, index) => (
          <div className="startup-url-row" key={index}>
            <span className="startup-url-badge">{index === 0 ? "New tab" : `Tab ${index + 1}`}</span>
            <input
              aria-label={index === 0 ? "New tab default URL" : `Startup tab ${index + 1} URL`}
              defaultValue={url}
              key={`${index}:${url}`}
              onBlur={(event) => commitUrl(index, event.target.value, event.currentTarget)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  commitUrl(index, event.currentTarget.value, event.currentTarget);
                }
              }}
            />
            {normalizedUrls.length > 1 ? (
              <div className="startup-url-reorder">
                <button
                  aria-label={`Move tab ${index + 1} up`}
                  disabled={index === 0}
                  onClick={() => moveUrl(index, -1)}
                  title="Move up"
                  type="button"
                >
                  ↑
                </button>
                <button
                  aria-label={`Move tab ${index + 1} down`}
                  disabled={index === normalizedUrls.length - 1}
                  onClick={() => moveUrl(index, 1)}
                  title="Move down"
                  type="button"
                >
                  ↓
                </button>
              </div>
            ) : null}
            <button
              disabled={normalizedUrls.length <= 1}
              onClick={() => {
                setValidationError(null);
                onChange(
                  normalizedStartupUrls(
                    normalizedUrls.filter((_, candidateIndex) => candidateIndex !== index),
                  ),
                );
              }}
              type="button"
            >
              Remove
            </button>
          </div>
        ))}
      </div>
      {validationError ? (
        <p className="startup-url-error" role="alert">
          {validationError}
        </p>
      ) : null}
      <div className="startup-url-add">
        <input
          aria-label="Add startup tab URL"
          onChange={(event) => {
            setDraft(event.target.value);
            if (validationError) setValidationError(null);
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              addUrl();
            }
          }}
          placeholder="Paste a URL"
          value={draft}
        />
        <button className="secondary-action" onClick={addUrl} type="button">
          Add tab
        </button>
      </div>
    </div>
  );
}

function ThemeSettings({
  autoMatch,
  query,
  selected,
  onAutoMatchChange,
  onChange,
}: {
  autoMatch: boolean;
  query: string;
  selected: AppThemeId;
  onAutoMatchChange: (autoMatch: boolean) => void;
  onChange: (theme: AppThemeId) => void;
}) {
  return (
    <div className="theme-panel">
      <div>
        <h2><HighlightText query={query} text="Theme" /></h2>
        <p><HighlightText query={query} text="Match ABW's title bar to a Wrike-inspired workspace colour." /></p>
      </div>
      <div className="theme-auto-toggle">
        <SettingToggle
          checked={autoMatch}
          description="Automatically match the top window bar to the theme selected in your Wrike workspace sidebar. Choosing a theme below switches to manual selection."
          label="Automatically match Wrike theme"
          onChange={onAutoMatchChange}
          query={query}
        />
      </div>
      <div className="theme-grid" role="radiogroup" aria-label="ABW theme">
        {APP_THEMES.map((theme) => (
          <button
            aria-checked={selected === theme.id}
            className={`theme-choice ${selected === theme.id ? "selected" : ""}`}
            data-theme-preview={theme.id}
            key={theme.id}
            onClick={() => onChange(theme.id)}
            role="radio"
          >
            <span className="theme-swatch" aria-hidden="true">
              <span />
              <span />
              <span />
            </span>
            <span><HighlightText query={query} text={theme.label} /></span>
          </button>
        ))}
      </div>
    </div>
  );
}

function DictionarySettings({
  words,
  query,
  onChange,
}: {
  words: string[];
  query: string;
  onChange: (words: string[]) => void;
}) {
  const [draft, setDraft] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState("");

  function normalize(nextWords: string[]) {
    return [...new Set(nextWords.map((word) => word.trim()).filter(Boolean))].sort((first, second) =>
      first.localeCompare(second, undefined, { sensitivity: "base" }),
    );
  }

  function addWord() {
    const word = draft.trim();
    if (!word) {
      return;
    }
    onChange(normalize([...words, word]));
    setDraft("");
  }

  function startEdit(word: string) {
    setEditing(word);
    setEditDraft(word);
  }

  function saveEdit(original: string) {
    const next = editDraft.trim();
    onChange(normalize(words.map((word) => (word === original ? next : word))));
    setEditing(null);
    setEditDraft("");
  }

  return (
    <div className="dictionary-panel">
      <div>
        <h2><HighlightText query={query} text="Custom dictionary" /></h2>
        <p><HighlightText query={query} text="Add campaign names, client names and abbreviations that ABW should accept." /></p>
      </div>
      <div className="dictionary-add">
        <input
          aria-label="Dictionary word"
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              addWord();
            }
          }}
          placeholder="Add a word"
          value={draft}
        />
        <button className="secondary-action" onClick={addWord}>
          Add word
        </button>
      </div>
      {words.length ? (
        <div className="dictionary-list">
          {words.map((word) => (
            <div className="dictionary-row" key={word}>
              {editing === word ? (
                <input
                  aria-label={`Edit ${word}`}
                  autoFocus
                  onChange={(event) => setEditDraft(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      saveEdit(word);
                    } else if (event.key === "Escape") {
                      setEditing(null);
                    }
                  }}
                  value={editDraft}
                />
              ) : (
                <strong><HighlightText query={query} text={word} /></strong>
              )}
              <span>
                {editing === word ? (
                  <button onClick={() => saveEdit(word)}>Save</button>
                ) : (
                  <button onClick={() => startEdit(word)}>Edit</button>
                )}
                <button onClick={() => onChange(words.filter((entry) => entry !== word))}>
                  Remove
                </button>
              </span>
            </div>
          ))}
        </div>
      ) : (
        <p className="dictionary-empty">No custom words yet.</p>
      )}
    </div>
  );
}

function FolderLocationSetting({
  browsing,
  description,
  label,
  location,
  presets,
  query = "",
  resolvedPath,
  onBrowse,
  onOpenFolder,
  onSelectPreset,
}: {
  browsing: boolean;
  description: string;
  label: string;
  location: StorageLocationPreset;
  presets: Array<{ id: Exclude<StorageLocationPreset, "custom">; label: string }>;
  query?: string;
  resolvedPath: string;
  onBrowse: () => void;
  onOpenFolder: () => void;
  onSelectPreset: (preset: StorageLocationPreset) => void;
}) {
  return (
    <div className="setting-folder-location">
      <div className="setting-folder-info">
        <strong>
          <HighlightText query={query} text={label} />
        </strong>
        <small>
          <HighlightText query={query} text={description} />
        </small>
        <div className="setting-folder-path" title={resolvedPath}>
          <span className="setting-folder-path-label">Saving to:</span>
          <code>
            <HighlightText query={query} text={resolvedPath} />
          </code>
        </div>
      </div>
      <div className="setting-folder-controls" role="group" aria-label={label}>
        <div className="setting-folder-presets">
          {presets.map((preset) => (
            <button
              key={preset.id}
              aria-pressed={location === preset.id}
              className={`folder-preset-btn ${location === preset.id ? "active" : ""}`}
              onClick={() => onSelectPreset(preset.id)}
              type="button"
            >
              <HighlightText query={query} text={preset.label} />
            </button>
          ))}
          <button
            aria-pressed={location === "custom"}
            className={`folder-preset-btn ${location === "custom" ? "active" : ""}`}
            disabled={browsing}
            onClick={onBrowse}
            type="button"
          >
            <HighlightText query={query} text={browsing ? "Choosing…" : "Browse…"} />
          </button>
        </div>
        <button
          className="folder-open-btn"
          onClick={onOpenFolder}
          title="Open current folder in Explorer"
          type="button"
        >
          Open folder
        </button>
      </div>
    </div>
  );
}

function SettingToggle({
  checked,
  description,
  label,
  query = "",
  onChange,
}: {
  checked: boolean;
  description: string;
  label: string;
  query?: string;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="setting">
      <span>
        <strong><HighlightText query={query} text={label} /></strong>
        <small><HighlightText query={query} text={description} /></small>
      </span>
      <input
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        type="checkbox"
      />
      <span className="toggle" aria-hidden="true" />
    </label>
  );
}
