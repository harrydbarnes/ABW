import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { execFileSync } from 'node:child_process';
import { runInNewContext } from 'node:vm';

const source = readFileSync(new URL('../src-tauri/src/wrike-injected.js', import.meta.url), 'utf8');
const start = source.indexOf('const selectedWord = () => {');
const end = source.indexOf('const nearestTextWord =', start);
assert.ok(start >= 0 && end > start, 'Dictionary helpers must exist in the injected script');
const helpers = new Function('window', `${source.slice(start, end)}; return { selectedWord, wordFromText };`);

const themeStart = source.indexOf('const abwWrikeThemeCatalog = [');
const themeEnd = source.indexOf('const abwReportWrikeTheme =', themeStart);
assert.ok(themeStart >= 0 && themeEnd > themeStart, 'Wrike theme detector helpers must exist in the injected script');
const themeHelpers = new Function(
  'window',
  'document',
  'Element',
  `${source.slice(themeStart, themeEnd)}; return { abwWrikeThemeCatalog, abwParseCssColor, abwExtractCssColors, abwMatchWrikeThemeText, abwMatchWrikeThemeColor, abwDetectWrikeThemeFromDom };`,
);

test('injected dictionary extracts complete Unicode words', () => {
  for (const word of ['Harry', 'campaign', 'Wrike', 'café', 'Client123', "O'Neill", 'follow-up']) {
    const { selectedWord, wordFromText } = helpers({
      getSelection: () => ({ isCollapsed: false, toString: () => word }),
    });
    assert.equal(selectedWord(), word);
    assert.equal(wordFromText(` ${word} `, 2), word);
  }
});

test('dictionary ignores collapsed and empty selections', () => {
  assert.equal(helpers({ getSelection: () => null }).selectedWord(), '');
  const { selectedWord, wordFromText } = helpers({
    getSelection: () => ({ isCollapsed: true, toString: () => 'Harry' }),
  });
  assert.equal(selectedWord(), '');
  assert.equal(wordFromText('', 0), '');
  assert.equal(wordFromText('Wrike', 999), 'Wrike');
});

test('Wrike theme detector matches sidebar colors and ignores modal overlays', () => {
  class MockElement {
    constructor({
      className = '',
      id = '',
      attributes = [],
      rect = { left: 0, top: 0, width: 160, height: 700 },
      style = { backgroundColor: 'transparent', backgroundImage: 'none', visibility: 'visible', display: 'block' },
      parentElement = null,
      inDialog = false,
    } = {}) {
      this.className = className;
      this.id = id;
      this.attributes = attributes;
      this._rect = rect;
      this._style = style;
      this.parentElement = parentElement;
      this._inDialog = inDialog;
    }
    getBoundingClientRect() {
      return this._rect;
    }
    closest(selector) {
      if (this._inDialog && selector.includes('dialog')) return this;
      return this.parentElement?.closest?.(selector) ?? null;
    }
  }

  const body = new MockElement({
    rect: { left: 0, top: 0, width: 1440, height: 900 },
    style: { backgroundColor: 'rgb(255, 255, 255)', backgroundImage: 'none', visibility: 'visible', display: 'block' },
  });
  const docEl = new MockElement({
    rect: { left: 0, top: 0, width: 1440, height: 900 },
    style: { backgroundColor: 'transparent', backgroundImage: 'none', visibility: 'visible', display: 'block' },
  });
  const sidebar = new MockElement({
    className: 'wrike-left-navigation',
    rect: { left: 0, top: 0, width: 160, height: 880 },
    style: { backgroundColor: 'rgb(0, 57, 64)', backgroundImage: 'none', visibility: 'visible', display: 'block' },
    parentElement: body,
  });
  const modalBackdrop = new MockElement({
    className: 'modal-backdrop',
    rect: { left: 0, top: 0, width: 1440, height: 900 },
    style: { backgroundColor: 'rgba(12, 37, 41, 0.56)', backgroundImage: 'none', visibility: 'visible', display: 'block' },
    parentElement: body,
  });
  const modalDialog = new MockElement({
    className: 'task-modal',
    rect: { left: 10, top: 20, width: 220, height: 700 },
    style: { backgroundColor: 'rgb(255, 255, 255)', backgroundImage: 'none', visibility: 'visible', display: 'block' },
    parentElement: body,
    inDialog: true,
  });

  const mockDocument = {
    documentElement: docEl,
    body,
    elementsFromPoint: () => [modalDialog, modalBackdrop, sidebar, body],
    querySelectorAll: () => [sidebar],
  };
  const mockWindow = {
    getComputedStyle: (el) => el._style,
  };

  const {
    abwParseCssColor,
    abwMatchWrikeThemeColor,
    abwMatchWrikeThemeText,
    abwDetectWrikeThemeFromDom,
  } = themeHelpers(mockWindow, mockDocument, MockElement);

  assert.equal(abwParseCssColor('rgba(12, 37, 41, 0.56)'), null);
  assert.deepEqual(abwParseCssColor('rgb(0, 57, 64)'), { r: 0, g: 57, b: 64, a: 1 });
  assert.equal(abwMatchWrikeThemeColor({ r: 0, g: 57, b: 64 }), 'aquamarine');
  assert.equal(abwMatchWrikeThemeColor({ r: 16, g: 29, b: 62 }), 'default');
  assert.equal(abwMatchWrikeThemeColor({ r: 52, g: 37, b: 113 }), 'imperial-purple');
  assert.equal(abwMatchWrikeThemeText('wrike-theme-woodland-grass'), 'woodland-grass');
  assert.equal(abwDetectWrikeThemeFromDom(), 'aquamarine');
});

test('release checks accept matching versions and reject mismatched tags', () => {
  const version = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version;
  const environment = { ...process.env, GITHUB_REF_TYPE: 'tag', GITHUB_REF_NAME: `v${version}` };
  assert.match(execFileSync(process.execPath, ['scripts/release-version.mjs', '--check'], {
    encoding: 'utf8', env: environment,
  }), /is consistent/);
  assert.throws(() => execFileSync(process.execPath, ['scripts/release-version.mjs', '--check'], {
    env: { ...environment, GITHUB_REF_NAME: 'v0.0.0' }, stdio: 'pipe',
  }), /does not match version/);
});

test('tauri updater config specifies valid minisign key, HTTPS GitHub endpoint, and passive install mode', () => {
  const tauriConf = JSON.parse(readFileSync(new URL('../src-tauri/tauri.conf.json', import.meta.url), 'utf8'));
  assert.equal(tauriConf.bundle?.createUpdaterArtifacts, true);
  const updater = tauriConf.plugins?.updater;
  assert.ok(updater, 'plugins.updater must be configured');
  const decodedKey = Buffer.from(updater.pubkey, 'base64').toString('utf8');
  assert.match(decodedKey, /^untrusted comment: minisign public key:/);
  assert.deepEqual(updater.endpoints, [
    'https://github.com/harrydbarnes/ABW/releases/latest/download/latest.json',
  ]);
  assert.equal(updater.windows?.installMode, 'passive');
});

test('injected download detector recognizes supported extensions including csv and tsv', () => {
  const fnStart = source.indexOf('const abwSupportedFileName =');
  const fnEnd = source.indexOf('const abwFindSupportedFileName =', fnStart);
  assert.ok(fnStart >= 0 && fnEnd > fnStart, 'Download matcher helpers must exist in the injected script');
  const { abwSupportedFileName, abwLooksLikeDownloadUrl } = new Function(
    `${source.slice(fnStart, fnEnd)}; return { abwSupportedFileName, abwLooksLikeDownloadUrl };`,
  )();

  for (const name of [
    'report.pdf',
    'budget.xlsx',
    'Nuffield Health_Hospitals_Youtube Media Plan_Jul-Oct 26_V9.xlsx',
    'export.csv',
    'data.tsv',
    'notes.docx',
    'Picture1.png',
    'photo.jpg',
    'banner.webp',
    'anim.gif',
  ]) {
    assert.match(name, abwSupportedFileName);
    assert.equal(name.match(abwSupportedFileName)?.[0], name);
    assert.equal(abwLooksLikeDownloadUrl(`https://www.wrike.com/files/${encodeURIComponent(name)}`), true);
  }
  assert.doesNotMatch('archive.zip', abwSupportedFileName);
  assert.equal(abwLooksLikeDownloadUrl('https://www.wrike.com/workspace.htm'), false);
});

test('injected keyboard shortcut handler emits expected abw-shortcut URLs', () => {
  const shortcutStart = source.indexOf('const abwSendShortcut =');
  const shortcutEnd = source.indexOf('const start = () => {', shortcutStart);
  assert.ok(shortcutStart >= 0 && shortcutEnd > shortcutStart, 'Shortcut helpers must exist in the injected script');

  const navigated = [];
  const handle = new Function(
    'window',
    'findEditable',
    `${source.slice(shortcutStart, shortcutEnd)}; return abwHandleKeyboardShortcuts;`,
  )({
    location: {
      set href(value) {
        navigated.push(value);
      },
    },
  }, target => target?.editable);

  const makeEvent = (overrides) => ({
    isComposing: false,
    metaKey: false,
    altKey: false,
    ctrlKey: true,
    shiftKey: false,
    preventDefaultCalled: false,
    preventDefault() {
      this.preventDefaultCalled = true;
    },
    ...overrides,
  });

  const newTab = makeEvent({ key: 't' });
  handle(newTab);
  assert.equal(newTab.preventDefaultCalled, true);

  const prevTab = makeEvent({ key: 'Tab', shiftKey: true });
  handle(prevTab);

  const tabThree = makeEvent({ key: '3' });
  handle(tabThree);

  const nonCtrl = makeEvent({ key: 't', ctrlKey: false });
  handle(nonCtrl);
  assert.equal(nonCtrl.preventDefaultCalled, false);
  handle(makeEvent({ key: 'T', shiftKey: true }));
  handle(makeEvent({ key: 'k' }));
  const editorShortcut = makeEvent({ key: 'k', target: { editable: true } });
  handle(editorShortcut);
  assert.equal(editorShortcut.preventDefaultCalled, false);

  assert.deepEqual(navigated, [
    'abw-shortcut://trigger?action=new-tab',
    'abw-shortcut://trigger?action=prev-tab',
    'abw-shortcut://trigger?action=select-tab&index=3',
    'abw-shortcut://trigger?action=reopen-tab',
    'abw-shortcut://trigger?action=quick-switch',
  ]);
});

test('installer hooks guard startup prompt during passive/update installs and clean up preference key on full uninstall', () => {
  const hooks = readFileSync(new URL('../src-tauri/assets/installer-hooks.nsh', import.meta.url), 'utf8');
  assert.match(hooks, /StrCmp \$UpdateMode 1 abw_startup_apply/);
  assert.match(hooks, /StrCmp \$PassiveMode 1 abw_startup_apply/);
  assert.match(hooks, /DeleteRegKey HKCU "\$\{ABW_PREF_KEY\}"/);
  assert.match(hooks, /Sysnative\\WindowsPowerShell\\v1\.0\\powershell\.exe/);
  assert.match(hooks, /Rename "\$LOCALAPPDATA\\ABW\\po-check\\native-host\.json\.updating" "\$LOCALAPPDATA\\ABW\\po-check\\native-host\.json"/);
  assert.match(hooks, /Delete "\$LOCALAPPDATA\\ABW\\po-check\\native-host\.json\.updating"/);

  const stopHost = readFileSync(new URL('../src-tauri/assets/stop-native-po-host.ps1', import.meta.url), 'utf8');
  assert.doesNotMatch(stopHost, /\$process\.Path/);
  assert.match(stopHost, /\$_\.ExecutablePath/);
  assert.match(stopHost, /native-host\.json\.updating/);
  assert.match(stopHost, /Stop-Process -Id \$hostProcess\.ProcessId -Force/);
});

test('nested Inbox scans still send unread, clear, and unread when the badge moves to another sidebar', () => {
  const detector = source.slice(source.indexOf('const abwDetectWrikeInboxUnread ='), source.indexOf('const abwDetectActiveTaskTitle ='));
  const reporter = source.slice(source.indexOf('const abwReportTaskAndInbox ='), source.indexOf('const abwScheduleTaskAndInbox ='));
  const rect = { width: 100, height: 24, left: 0 };
  const makeRow = () => {
    const row = { textContent: 'Inbox', getBoundingClientRect: () => rect };
    const label = { textContent: 'Inbox', parentElement: { parentElement: row, getBoundingClientRect: () => rect } };
    return { row, label };
  };
  const first = makeRow();
  const second = makeRow();
  let walks = 0;
  const inner = { label: first.label, getBoundingClientRect: () => rect };
  const roots = [
    { ...inner, contains: (node) => node === inner },
    inner,
    { label: second.label, getBoundingClientRect: () => rect },
  ];
  const document = {
    body: {}, readyState: 'complete', title: 'Wrike',
    querySelectorAll: () => roots,
    createTreeWalker: (root) => {
      walks++;
      let visited = false;
      return { currentNode: root.label, nextNode: () => visited ? false : (visited = true) };
    },
  };
  const sent = [];
  const check = new Function('document', 'window', 'abwEmitScheme', `
    const abwAutoDownload = false, abwIsWrikeHost = () => true, abwDetectActiveTaskTitle = () => "";
    const NodeFilter = { SHOW_TEXT: 4 };
    let abwLastTaskInboxAt = 0;
    ${detector}
    ${reporter}
    return abwReportTaskAndInbox;
  `)(document, { __abwNotificationBridgeInstalled: true }, event => sent.push(event));
  check(true);
  assert.equal(walks, 2);
  first.row.textContent = 'Inbox 7';
  check(true);
  check(true);
  first.row.textContent = 'Inbox 0';
  check(true);
  second.row.textContent = 'Inbox 2';
  check(true);
  assert.deepEqual(sent, [true, false, true].map(value => `abw-inbox://unread?hasUnread=${value}`));
});

test('injected script exposes instant spellcheck toggle and gates open.htm observer', () => {
  assert.match(source, /window\.__abwSetSpellCheck\s*=/);
  assert.match(source, /if \(isLikelyOpenInterstitialPage\(\) && !clickBrowserLink\(\)\)/);
  assert.match(source, /document\.readyState && document\.readyState !== "complete"/);
});

test('injected theme, corner, and custom-scheme IPC are gated to wrike.com hosts', () => {
  const hostStart = source.indexOf('const abwIsWrikeHost = () => {');
  const hostEnd = source.indexOf('let abwSpellApplyTimer = 0;', hostStart);
  assert.ok(hostStart >= 0 && hostEnd > hostStart, 'abwIsWrikeHost must exist in the injected script');

  const schemeStart = source.indexOf('const abwSchemeQueue = [];');
  const schemeEnd = source.indexOf('const abwDetectWrikeInboxUnread =', schemeStart);
  assert.ok(schemeStart >= 0 && schemeEnd > schemeStart, 'abwEmitScheme must exist in the injected script');

  const makeSandbox = (hostname) => {
    const navigated = [];
    const mockWindow = {
      location: {
        hostname,
        set href(value) {
          navigated.push(value);
        },
      },
      setTimeout: (fn) => {
        fn();
        return 1;
      },
      addEventListener: () => {},
    };
    const mockDocument = { readyState: 'complete' };
    const { abwIsWrikeHost, abwEmitScheme } = new Function(
      'window',
      'document',
      `${source.slice(hostStart, hostEnd)}; ${source.slice(schemeStart, schemeEnd)}; return { abwIsWrikeHost, abwEmitScheme };`,
    )(mockWindow, mockDocument);
    return { abwIsWrikeHost, abwEmitScheme, navigated };
  };

  const okta = makeSandbox('wppmedia.okta.com');
  assert.equal(okta.abwIsWrikeHost(), false);
  okta.abwEmitScheme('abw-theme://detected?theme=default');
  assert.deepEqual(okta.navigated, []);

  assert.equal(makeSandbox('evilwrike.com').abwIsWrikeHost(), false);
  assert.equal(makeSandbox('').abwIsWrikeHost(), false);

  const wrike = makeSandbox('www.wrike.com');
  assert.equal(wrike.abwIsWrikeHost(), true);
  wrike.abwEmitScheme('abw-theme://detected?theme=default');
  assert.deepEqual(wrike.navigated, ['abw-theme://detected?theme=default']);

  assert.equal(makeSandbox('wrike.com').abwIsWrikeHost(), true);
  assert.equal(makeSandbox('app-eu.wrike.com').abwIsWrikeHost(), true);

  for (const fnMarker of [
    'const abwScheduleCornerSync = () => {\n    if (abwAutoDownload || !abwIsWrikeHost()',
    'const abwSyncWrikeContentCorner = (fast = false) => {\n    if (abwAutoDownload || !abwIsWrikeHost()',
    'const abwReportWrikeTheme = (force = false) => {\n    if (abwAutoDownload || !abwIsWrikeHost()',
    'const abwScheduleThemeDetect = (delay = 80) => {\n    if (abwAutoDownload || !abwIsWrikeHost()',
  ]) {
    const normalizedSource = source.replace(/\r\n/g, '\n');
    assert.ok(normalizedSource.includes(fnMarker), `Expected host gate in: ${fnMarker}`);
  }
});

test('task-po script detects task panels without URL id gate and waits for the Show more fields control', () => {
  const poSource = readFileSync(new URL('../src-tauri/src/task-po.js', import.meta.url), 'utf8');
  assert.doesNotMatch(poSource, /\(\?:[?&#]\(\?:id\|taskId/);
  assert.match(poSource, /function expandMoreIfNeeded\(/);
  assert.match(poSource, /expandedMoreFor/);
  assert.match(poSource, /\/\^show more fields\$\/i\.test/);
  assert.match(poSource, /hasCampaignDates\(values\) \|\| Date.now\(\) >= pendingManualCheck.deadline/);
  assert.match(poSource, /if \(document\.hidden\) return;/);
  assert.match(poSource, /panel\.textContent/);
});

test('startup starts loading Wrike during splash and reveals it without re-navigating', () => {
  const app = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');
  const native = readFileSync(new URL('../src-tauri/src/lib.rs', import.meta.url), 'utf8');
  assert.match(app, /if \(next\.showLaunchSplash/);
  assert.match(app, /startupLaunchPromise = openStartupTabs\(/);
  assert.match(app, /await revealActiveStartupWrikeView\(\)/);
  assert.doesNotMatch(app, /waitForLaunchSplash/);
  assert.doesNotMatch(native, /start_hidden/);
});

test('page timing separates cached, transferred and opaque entries without exposing URLs', () => {
  const script = readFileSync(new URL('../src-tauri/src/wrike-page-timing.js', import.meta.url), 'utf8');
  const resources = [
    { transferSize: 300 }, // revalidated with the server
    { transferSize: 0, decodedBodySize: 50, workerStart: 0 },
    { transferSize: 0, deliveryType: 'cache' },
    { transferSize: 0, decodedBodySize: 0 }, // cross-origin timing unavailable
    { transferSize: 0, decodedBodySize: 50, workerStart: 5 }, // service worker
  ].map(entry => ({ name: 'https://cdn.example/script', ...entry }));
  resources.push({ name: 'blob:local', transferSize: 0 });
  const context = {
    location: { hostname: 'www.wrike.com', protocol: 'https:' },
    performance: { getEntriesByType: type => type === 'navigation'
      ? [{ responseStart: 104.2, loadEventEnd: 0 }] : resources },
  };
  assert.deepEqual({ ...runInNewContext(script, context) },
    { firstByteMs: 104, loadMs: null, cached: 2, transferred: 1, unknown: 2 });
  context.location.hostname = 'example.com';
  assert.equal(runInNewContext(script, context), null);
});

test('PO field extraction keeps the first matching label, value limit and handoff order', () => {
  const po = readFileSync(new URL('../src-tauri/src/task-po.js', import.meta.url), 'utf8');
  const labels = po.slice(po.indexOf('  const labels ='), po.indexOf('  const actionSelector'));
  const reader = po.slice(po.indexOf('  function bookingValues()'), po.indexOf('  function hasRequiredValues'));
  const bookingValues = new Function('panel',
    `let lastPanelEl, lastPanelFingerprint, lastValues; ${labels}\n${reader}\nreturn bookingValues;`)({
    innerText: ['PO Number:', 'First', 'PO Number', 'Second', 'CLIENT CODE *:', 'C'.repeat(105), 'Media code'].join('\n'),
    textContent: 'test',
  });
  assert.deepEqual([...bookingValues()], [['client', 'C'.repeat(100)], ['po', 'First']]);
});

test('PO anchor visibility is checked once per frame and a hidden anchor triggers rediscovery', () => {
  const po = readFileSync(new URL('../src-tauri/src/task-po.js', import.meta.url), 'utf8');
  const observer = po.slice(po.indexOf('  let anchorVisibilityFrame'), po.indexOf('  function start()'));
  let reads = 0;
  let syncs = 0;
  let width = 42;
  const frames = [];
  const anchor = { isConnected: true, getBoundingClientRect: () => { reads++; return { width }; } };
  const changed = new Function('cachedAnchor', 'requestAnimationFrame', 'schedule', `
    const document = { hidden: false }, cachedPanel = cachedAnchor, location = { href: 'task' };
    const lastHref = location.href, scheduleTimer = 0, rafId = 0;
    ${observer}
    return handleDocumentMutations;
  `)(anchor, callback => frames.push(callback), () => syncs++);
  for (let i = 0; i < 10; i++) changed([]);
  assert.equal(reads, 0);
  assert.equal(frames.length, 1);
  frames.shift()();
  assert.equal(reads, 1);
  assert.equal(syncs, 0);
  width = 0;
  changed([]);
  frames.shift()();
  assert.equal(syncs, 1);
});

test('PO button shows busy while connecting and checking and clears it while waiting for Prisma', () => {
  const poSource = readFileSync(new URL('../src-tauri/src/task-po.js', import.meta.url), 'utf8');
  const start = poSource.indexOf('  function setStatus(status)');
  const end = poSource.indexOf('  window.__abwReceivePoStatus', start);
  assert.ok(start >= 0 && end > start);
  const attributes = new Map();
  const button = {
    style: {},
    dataset: {},
    setAttribute: (name, value) => attributes.set(name, value),
    removeAttribute: name => attributes.delete(name),
  };
  const setStatus = new Function('button', poSource.slice(start, end) + 'return setStatus;')(button);

  for (const [status, label] of [
    ['checked', '✓ PO Checked'], ['review', 'Review PO'],
    ['signin', 'Sign in to Prisma'], ['unavailable', 'Check PO'],
  ]) {
    setStatus('connecting');
    assert.equal(button.textContent, 'Connecting to Prisma…');
    assert.equal(attributes.get('aria-busy'), 'true');
    setStatus('checking');
    assert.equal(button.textContent, 'Checking PO…');
    assert.equal(attributes.get('aria-busy'), 'true');
    setStatus(status);
    assert.equal(button.textContent, label);
    assert.equal(attributes.has('aria-busy'), false);
  }
  assert.match(poSource, /function clearPending\(cancel = false\)/);
  assert.match(poSource, /pendingTimer = setTimeout/);
});

test('automatic PO wait explains the Prisma requirement once, keeps the pending ID and resumes', () => {
  const code = readFileSync(new URL('../src-tauri/src/task-po.js', import.meta.url), 'utf8');
  const start = code.indexOf('  const handoff =');
  const end = code.indexOf('  const labels =', start);
  const clickStart = code.indexOf('  button.onclick = event =>');
  const clickEnd = code.indexOf('  let scheduleTimer', clickStart);
  const storage = new Map();
  const window = {};
  const button = { style: {}, dataset: {}, setAttribute() {}, removeAttribute() {} };
  const navigations = [];
  let callback;
  const explainSlowConnection = new Function('window', 'button', 'localStorage', 'clearTimeout', 'setTimeout', 'location', `
    let pendingId = 'first', pendingTimer, nextCheck;
    const panel = {}, pendingManualCheck = false;
    ${code.slice(start, end)}
    ${code.slice(clickStart, clickEnd)}
    return explainSlowConnection;
  `)(window, button, { getItem: (k) => storage.get(k), setItem: (k,v) => storage.set(k,v) }, () => {}, (fn) => {
    callback = fn;
    return 1;
  }, { assign: url => navigations.push(url) });
  explainSlowConnection('stale');
  callback();
  assert.equal(button.dataset.abwTip, undefined);
  explainSlowConnection('first');
  callback();
  assert.match(button.dataset.abwTip, /Keep Prisma.*open in Chrome/);
  window.__abwReceivePoProgress('first', 'needs_prisma');
  assert.equal(button.textContent, 'Needs Prisma 🙁');
  assert.match(button.dataset.abwTip, /Keep Prisma.*open in Chrome/);
  window.__abwReceivePoProgress('first', 'checking');
  assert.equal(button.textContent, 'Checking PO…');
  assert.equal(button.dataset.abwTip, undefined);
  window.__abwReceivePoProgress('first', 'needs_prisma');
  assert.equal(button.dataset.abwTip, undefined);
  window.__abwReceivePoProgress('first', 'signin');
  assert.equal(button.textContent, 'Sign in to Prisma');
  button.onclick({ preventDefault() {}, stopPropagation() {} });
  assert.equal(navigations.length, 1);
  assert.match(navigations[0], /automaticSignIn=first$/);
  window.__abwReceivePoStatus('first', 'checked');
  assert.match(button.textContent, /PO Checked/);
});

test('preview installer hooks target abw.exe and injected script gates hidden tabs and drag corner sync', () => {
  const previewHooks = readFileSync(new URL('../src-tauri/assets/installer-hooks-preview.nsh', import.meta.url), 'utf8');
  assert.match(previewHooks, /\$INSTDIR\\abw\.exe/);
  assert.doesNotMatch(previewHooks, /ABW Preview\.exe/);

  assert.match(source, /document\.hidden/);
  assert.match(source, /abwCornerDragActive/);
  const dragDecl = source.indexOf('let abwCornerDragActive = false;');
  const cornerFn = source.indexOf('const abwSyncWrikeContentCorner =');
  assert.ok(dragDecl >= 0 && cornerFn > dragDecl, 'abwCornerDragActive must be declared before abwSyncWrikeContentCorner');
});

test('injected file preview dismissal targets Wrike proofing viewer only and ignores Show more', () => {
  const fnStart = source.indexOf('const abwProofingViewerSelector =');
  const fnEnd = source.indexOf('const abwPatchWindowOpen =', fnStart);
  assert.ok(fnStart >= 0 && fnEnd > fnStart, 'Proofing viewer download helpers must exist');
  const snippet = source.slice(fnStart, fnEnd);
  assert.match(snippet, /wrike-proofing-app/);
  assert.match(snippet, /proofing-header-close/);
  assert.match(snippet, /file-list-expander/);
  assert.match(snippet, /wrike-attachments-list-item/);
  assert.match(snippet, /attachment-list-item-download/);
  assert.match(snippet, /abwShowPreviewLoading/);
  assert.doesNotMatch(snippet, /\[role="dialog"\]/);
  assert.doesNotMatch(snippet, /KeyboardEvent\(["']keydown["']/);

  const poSource = readFileSync(new URL('../src-tauri/src/task-po.js', import.meta.url), 'utf8');
  assert.match(poSource, /wrike-proofing-app,\s*proofing-viewer,\s*#abw-preview-loading-overlay/);
  assert.match(poSource, /button\.style\.zIndex\s*=\s*String\(baseZ\)/);
  assert.match(poSource, /syncMenuOcclusion\(panel\)/);

  const appSource = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');
  const dlStart = appSource.indexOf('subscribeToDownloadCompleted(');
  const dlEnd = appSource.indexOf('subscribeToDownloadDeleted(', dlStart);
  assert.ok(dlStart >= 0 && dlEnd > dlStart);
  const dlSnippet = appSource.slice(dlStart, dlEnd);
  assert.match(dlSnippet, /setScreen\("files"\)/);
  assert.match(dlSnippet, /hideOnlyVisibleWrikeTabs\(/);
});

test('injected script gates theme, inbox, and corner polling/listeners to the top frame', () => {
  assert.match(source, /const abwIsTopFrame =/);
  const startIdx = source.indexOf('const start = () => {');
  assert.ok(startIdx >= 0);
  const startBody = source.slice(startIdx);
  assert.match(startBody, /if \(abwIsTopFrame\)\s*\{\s*themeObserver = new MutationObserver/);
  assert.match(startBody, /if \(abwIsTopFrame\)\s*\{\s*window\.addEventListener\("load", handleLoadThemeDetect/);
  assert.match(startBody, /inboxPollTimer = window\.setInterval/);
  assert.match(startBody, /themePollTimer = window\.setInterval/);
  assert.match(startBody, /if \(abwIsTopFrame\)\s*\{\s*abwScheduleCornerSync\(\);\s*abwScheduleThemeDetect\(350\);\s*\}/);
});

test('Open in Prisma appears to the left of top-right link icon including across Shadow DOM', () => {
  const po = readFileSync(new URL('../src-tauri/src/task-po.js', import.meta.url), 'utf8');
  const nameLine = po.slice(po.indexOf('  const actionSelector ='), po.indexOf('  const panelObserver ='));
  const fnStart = po.indexOf('  function parentAcrossShadow(node)');
  const fnEnd = po.indexOf('  function sync()', fnStart);
  assert.ok(fnStart >= 0 && fnEnd > fnStart);

  function makeNode({ tag = 'div', text = '', href = '', attrs = {}, rect = { top: 10, left: 0, right: 0, width: 20, height: 24 }, children = [], shadowChildren = null } = {}) {
    const node = {
      tagName: tag.toUpperCase(),
      textContent: text,
      href,
      parentElement: null,
      children,
      nextElementSibling: null,
      shadowRoot: null,
      getRootNode: () => node._root || node,
      getAttribute: (k) => attrs[k] ?? null,
      matches: (sel) => (sel.includes('button') && (tag === 'button' || attrs.role === 'button')),
      contains: (other) => other === node || children.some((c) => c.contains(other)),
      getBoundingClientRect: () => rect,
      querySelectorAll: (sel) => {
        const all = [];
        const walk = (cur) => {
          for (const ch of cur.children) {
            all.push(ch);
            walk(ch);
          }
        };
        walk(node);
        if (sel === '*') return all;
        if (sel.includes('a[href^="https://"]')) return all.filter((n) => n.href && n.href.startsWith('https://'));
        return all.filter((n) => n.tagName === 'BUTTON' || n.getAttribute('role') === 'button');
      },
    };
    for (const ch of children) ch.parentElement = node;
    if (shadowChildren) {
      const sr = {
        host: node,
        children: shadowChildren,
        querySelectorAll: (sel) => {
          const all = [];
          const walk = (cur) => {
            for (const ch of cur.children) {
              all.push(ch);
              walk(ch);
            }
          };
          walk(sr);
          if (sel === '*') return all;
          if (sel.includes('a[href^="https://"]')) return all.filter((n) => n.href && n.href.startsWith('https://'));
          return all.filter((n) => n.tagName === 'BUTTON' || n.getAttribute('role') === 'button');
        },
      };
      for (const ch of shadowChildren) ch._root = sr;
      node.shadowRoot = sr;
    }
    return node;
  }

  for (const url of [
    'https://go.mediaocean.com/campaign-management/?_ctx=abc#campaign-id=CP3M939',
    'https://groupmuk-my.sharepoint.com/prisma',
  ]) {
    const appended = [];
    const prismaButton = {
      href: '',
      style: {},
      parentElement: null,
      remove: () => { prismaButton.parentElement = null; },
    };
    const host = { append: (el) => { el.parentElement = host; appended.push(el); } };
    const linkIcon = makeNode({ tag: 'button', attrs: {}, rect: { top: 12, left: 800, right: 824, width: 24, height: 24 } });
    const moreBtn = makeNode({ tag: 'button', attrs: {}, rect: { top: 12, left: 830, right: 854, width: 24, height: 24 } });
    const closeBtn = makeNode({ tag: 'button', attrs: { 'aria-label': 'Close' }, rect: { top: 12, left: 860, right: 884, width: 24, height: 24 } });
    const header = makeNode({ rect: { top: 8, left: 0, right: 900, width: 900, height: 48 }, children: [linkIcon, moreBtn, closeBtn] });
    const labelInner = makeNode({ tag: 'span', text: 'Prisma Link' });
    const linkEl = makeNode({ tag: 'a', href: url, text: 'Prisma Media - prsm-cm...' });
    const shadowRowHost = makeNode({
      tag: 'wrike-custom-field',
      rect: { top: 200, left: 0, right: 500, width: 500, height: 36 },
      shadowChildren: [labelInner, linkEl],
    });
    const panel = makeNode({ rect: { top: 0, left: 0, right: 900, width: 900, height: 700 }, children: [header, shadowRowHost] });

    const syncPrismaLink = new Function('prismaButton', 'document', 'innerWidth', 'clearReservedTitle', 'reserveTitleSpace', `${nameLine}\n${po.slice(fnStart, fnEnd)}\nreturn syncPrismaLink;`)(
      prismaButton,
      { getElementById: () => null },
      1000,
      () => {},
      () => {},
    );
    syncPrismaLink(panel, closeBtn, host);
    assert.equal(prismaButton.href, url);
    assert.equal(appended.length, 1);
    assert.equal(prismaButton.style.right, '208px');
    assert.equal(prismaButton.style.top, '12px');
  }

  assert.match(po, /\.abw-open-prisma:hover\s*\{[^}]*transform:\s*translateY\(-1px\)/);
  assert.match(po, /\.abw-copy-toast/);
  assert.match(po, /function onPanelTitleClick\(event\)/);
  assert.match(po, /function reserveTitleSpace\(/);
});

test('injected Wrike performance guards block only configured trackers, add preconnects, and narrow PO/transition work', () => {
  const fnStart = source.indexOf('const abwIsBlockedTrackerUrl =');
  const fnEnd = source.indexOf('if (abwIsWrikeHost() && !window.__abwTrackerBlockerInstalled)', fnStart);
  assert.ok(fnStart >= 0 && fnEnd > fnStart);
  const abwIsBlockedTrackerUrl = new Function('window', `${source.slice(fnStart, fnEnd)}; return abwIsBlockedTrackerUrl;`)({
    location: { href: 'https://app-eu.wrike.com/workspace.htm' },
  });

  assert.equal(abwIsBlockedTrackerUrl('https://www.googletagmanager.com/gtm.js?id=1'), true);
  assert.equal(abwIsBlockedTrackerUrl('https://pagead2.googlesyndication.com/ccm/collect'), true);
  assert.equal(abwIsBlockedTrackerUrl('https://api2.amplitude.com/2/httpapi'), true);
  assert.equal(abwIsBlockedTrackerUrl('https://gs.amplitude.com/sdk/v1/decide'), true);
  assert.equal(abwIsBlockedTrackerUrl('https://app-eu.wrike.com/stat/track'), true);
  assert.equal(abwIsBlockedTrackerUrl('https://www.wrike.com/stat/site'), true);
  assert.equal(abwIsBlockedTrackerUrl('https://www.wrike.com/metrics/g/collect'), true);
  assert.equal(abwIsBlockedTrackerUrl('https://lst.wrike.com/frontend/legacy/wrikeTracker.js'), true);

  assert.equal(abwIsBlockedTrackerUrl('https://sst.wrike.com/frontend/app.js'), false);
  assert.equal(abwIsBlockedTrackerUrl('https://app-eu.wrike.com/ui/table_view'), false);
  assert.equal(abwIsBlockedTrackerUrl('https://app-eu.wrike.com/workspace.htm'), false);
  assert.equal(abwIsBlockedTrackerUrl('https://go.mediaocean.com/campaign-management/'), false);
  assert.equal(abwIsBlockedTrackerUrl('https://static.ada.support/embed2.js'), false);

  assert.match(source, /window\.__abwBlockWrikeTrackers !== false/);
  assert.match(source, /https:\/\/sst\.wrike\.com/);
  assert.match(source, /https:\/\/cdn\.wrike\.com/);
  assert.match(source, /handleTransitionEndCornerSync = \(event\) =>/);

  const poSource = readFileSync(new URL('../src-tauri/src/task-po.js', import.meta.url), 'utf8');
  assert.match(poSource, /const closeSelector =/);
  assert.match(poSource, /querySelectorAll\(closeSelector\)/);
  assert.match(poSource, /needs_prisma:\s*\['Needs Prisma 🙁'/);

  assert.match(source, /window\.__abwSavedTheme/);
  assert.match(source, /abw-boot-theme-tint/);
  assert.match(source, /abwClearBootThemeTint/);
});

test('deep links force web redirect and prevent open.htm from closing ABW tab webviews', () => {
  const native = readFileSync(new URL('../src-tauri/src/lib.rs', import.meta.url), 'utf8');
  const fnStart = native.indexOf('fn parse_wrike_deep_link(');
  const fnEnd = native.indexOf('#[tauri::command]', fnStart);
  assert.ok(fnStart >= 0 && fnEnd > fnStart);
  const deepLinkFn = native.slice(fnStart, fnEnd);
  assert.match(deepLinkFn, /is_wrike_redirect_interstitial/);
  assert.match(deepLinkFn, /unwrap_wrike_redirect_url/);
  assert.match(deepLinkFn, /append_noredirect_param/);
  assert.match(native, /append_key_only\("noredirect"\)/);
  assert.match(native, /fn rewrite_wrike_interstitial_url\(/);

  assert.match(source, /\/electron-app\\\/redirect\\\.html/);
  assert.match(source, /const resolveInterstitialWebUrl = \(\) =>/);
  assert.match(source, /if \(isLikelyOpenInterstitialPage\(\)\)\s*\{\s*try\s*\{\s*window\.close = \(\) => \{\};/);
});

test('wake recovery resumes visible WebViews, installs ProcessFailed recovery, and restores corner radius', () => {
  const native = readFileSync(new URL('../src-tauri/src/lib.rs', import.meta.url), 'utf8');
  assert.match(native, /fn wake_wrike_tab\(/);
  assert.match(native, /fn wake_visible_wrike_tabs\(/);
  assert.match(native, /fn nudge_native_webview_repaint\(/);
  assert.match(native, /fn schedule_wrike_wake_health_probe\(/);
  assert.match(native, /fn recover_blank_wrike_tab_on_main\(/);
  assert.match(native, /WindowEvent::Focused\(true\) if label == "main" => \{\s*wake_visible_wrike_tabs\(app,\s*false\);/);
  assert.match(native, /resume_native_webview\(webview\);\s*webview\s*\.show\(\)/);
  assert.match(native, /NotifyParentWindowPositionChanged\(\)/);
  assert.match(native, /ProcessFailedEventHandler::create/);
  assert.match(native, /FocusChangedEventHandler::create/);
  assert.match(native, /window\.__abwOnWrikeWake\?\.\(\)/);

  const appSource = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');
  assert.match(appSource, /wakeVisibleWrikeTabs/);
  assert.match(appSource, /gapMs > 45_000/);

  assert.match(source, /window\.__abwOnWrikeWake = \(\) =>/);
  assert.match(source, /window\.addEventListener\("pageshow",\s*handleVisibilityTaskSync\)/);
  assert.match(source, /handleVisibilityTaskSync = \(\) => \{\s*if \(!document\.hidden\) \{\s*abwScheduleTaskAndInbox\(80\);\s*abwScheduleBackdropNeutralize\(\);\s*abwScheduleProofingSwitchSync\(\);\s*abwScheduleCornerSync\(\);\s*abwScheduleThemeDetect\(120\);/);
  assert.match(source, /!document\.getElementById\("abw-wrike-corner"\)\s*\)\s*\{\s*abwScheduleCornerSync\(\);/);
  assert.match(source, /scheduleFullBootCornerSync[\s\S]*4200/);
  assert.match(native, /window\.__abwOnWrikeWake\?\.\(\);\s*window\.__abwDetectWrikeTheme\?\.\(true\)/);
  assert.match(native, /fn recreate_wrike_tab\(/);
  assert.match(native, /fn create_and_attach_wrike_webview\(/);
  assert.match(native, /fn schedule_delayed_wrike_health_probe\(/);
  assert.match(native, /let needs_recreate = kind == COREWEBVIEW2_PROCESS_FAILED_KIND_BROWSER_PROCESS_EXITED;/);
  assert.match(native, /needs_recreate_tabs/);
  assert.match(native, /needs_repaint_tabs/);
  assert.match(native, /stuck-loading/);
  assert.match(native, /SetIsVisible\(true\)/);
  assert.match(native, /CoreWebView2\(\)\.is_err\(\)/);
  assert.match(native, /Arc::ptr_eq\(&current_context,\s*&expected_context\)/);
  assert.match(appSource, /try\s*\{\s*await navigateWrikeTab\(preferredWrikeUrl\(WRIKE_HOME\),\s*tabId\);\s*\}\s*catch\s*\{\s*await wakeVisibleWrikeTabs\(\);\s*\}/);

  const poSmoke = readFileSync(new URL('./po-bridge-smoke.mjs', import.meta.url), 'utf8');
  assert.match(poSmoke, /timeout:\s*30000/);
  assert.match(poSmoke, /assert\.ifError\(rejected\.error\)/);
});

test('task-po adds a "To Me" button anchored inside Assignee card and assigns both Assignee and team field cleanly', async () => {
  const po = readFileSync(new URL('../src-tauri/src/task-po.js', import.meta.url), 'utf8');
  assert.match(po, /toMeButton\.textContent = 'To Me'/);
  assert.match(po, /toMeButton\.title = 'To You!'/);
  assert.match(po, /findCustomFieldRow\(panel,\s*'Assigned within the team'\)/);

  const shadowFns = po.slice(po.indexOf('  function parentAcrossShadow(node)'), po.indexOf('  function syncPrismaLink('));
  const menuFnStart = po.indexOf('  const menuOverlaySelector =');
  const menuFnEnd = po.indexOf('  function sync()', menuFnStart);
  assert.ok(menuFnStart >= 0 && menuFnEnd > menuFnStart);
  const menuHelpersSource = po.slice(menuFnStart, menuFnEnd);
  const assigneeFnStart = po.indexOf('  function positionToMeButton(section)');
  const assigneeFnEnd = po.indexOf('  function isMenuOverlayElement(node)', assigneeFnStart);
  assert.ok(assigneeFnStart >= 0 && assigneeFnEnd > assigneeFnStart);
  const helpersSource = po.slice(assigneeFnStart, assigneeFnEnd);

  function makeEl({ tag = 'div', text = '', attrs = {}, rect = { top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0 }, children = [], onClick } = {}) {
    const classSet = new Set(String(attrs.class || '').split(/\s+/).filter(Boolean));
    const el = {
      tagName: tag.toUpperCase(),
      textContent: text,
      innerText: text,
      value: attrs.value ?? '',
      type: attrs.type ?? '',
      className: String(attrs.class || ''),
      isConnected: true,
      parentElement: null,
      children,
      style: {},
      shadowRoot: null,
      classList: {
        contains: (name) => classSet.has(name),
        add: (name) => classSet.add(name),
        remove: (name) => classSet.delete(name),
        toggle: (name, force) => {
          const next = force === undefined ? !classSet.has(name) : Boolean(force);
          if (next) classSet.add(name);
          else classSet.delete(name);
          return next;
        },
      },
      getRootNode: () => el,
      getAttribute: (k) => (k === 'class' ? Array.from(classSet).join(' ') : attrs[k] ?? null),
      setAttribute: (k, v) => { attrs[k] = v; },
      removeAttribute: (k) => { delete attrs[k]; },
      closest: () => null,
      focus: () => {},
      scrollIntoView: () => {},
      dispatchEvent: () => true,
      click: () => onClick?.(el),
      matches: (sel) => {
        if (sel.includes('profile') && attrs['data-application'] === 'profile') return true;
        if (sel.includes('.cdk-overlay-container') && classSet.has('cdk-overlay-container')) return true;
        if (sel.includes('.cdk-overlay-pane') && classSet.has('cdk-overlay-pane')) return true;
        if (sel.includes('[role="menu"]') && attrs.role === 'menu') return true;
        if (sel.includes('[role="listbox"]') && attrs.role === 'listbox') return true;
        if (sel.includes('[role="option"]') && attrs.role === 'option') return true;
        if (sel.includes('button') && (tag === 'button' || attrs.role === 'button')) return true;
        if (sel.includes('input') && tag === 'input') return true;
        return false;
      },
      contains: (other) => other === el || children.some((c) => c.contains(other)),
      getBoundingClientRect: () => rect,
      remove: () => {
        if (el.parentElement?.children) {
          el.parentElement.children = el.parentElement.children.filter((c) => c !== el);
        }
        el.parentElement = null;
        el.isConnected = false;
      },
      querySelector: () => null,
      querySelectorAll: (sel) => {
        const all = [];
        const walk = (cur) => {
          for (const ch of cur.children) {
            all.push(ch);
            walk(ch);
          }
        };
        walk(el);
        if (sel === '*') return all;
        return all.filter((n) => n.matches(sel) || (sel.includes('[aria-label]') && n.getAttribute('aria-label')));
      },
    };
    for (const ch of children) ch.parentElement = el;
    return el;
  }

  let docBody;
  let assigneeDropdown = null;
  let teamDropdown = null;
  const labelEl = makeEl({ tag: 'div', text: 'Assignee', rect: { top: 120, left: 320, right: 380, bottom: 136, width: 60, height: 16 } });
  const assigneeEmpty = makeEl({
    tag: 'button',
    text: 'Empty',
    rect: { top: 140, left: 320, right: 440, bottom: 158, width: 120, height: 18 },
    onClick: () => {
      if (teamDropdown) teamDropdown.remove();
      if (!assigneeDropdown.parentElement) {
        docBody.children.push(assigneeDropdown);
        assigneeDropdown.parentElement = docBody;
        assigneeDropdown.isConnected = true;
      }
    },
  });
  const assigneeCard = makeEl({
    tag: 'div',
    text: 'Assignee\nEmpty',
    rect: { top: 114, left: 312, right: 540, bottom: 164, width: 228, height: 50 },
    children: [labelEl, assigneeEmpty],
  });
  const fieldLabelText = makeEl({ tag: 'span', text: 'Assigned within the team', rect: { top: 320, left: 260, right: 410, bottom: 342, width: 150, height: 22 } });
  const labelInfoIcon = makeEl({ tag: 'span', text: '?', rect: { top: 322, left: 414, right: 428, bottom: 336, width: 14, height: 14 } });
  const fieldLabelCol = makeEl({
    tag: 'div',
    rect: { top: 318, left: 256, right: 454, bottom: 344, width: 198, height: 26 },
    children: [fieldLabelText, labelInfoIcon],
  });
  const fieldEmpty = makeEl({
    tag: 'button',
    text: 'Empty',
    rect: { top: 318, left: 460, right: 700, bottom: 344, width: 240, height: 26 },
    onClick: () => {
      if (assigneeDropdown) assigneeDropdown.remove();
      if (!teamDropdown.parentElement) {
        docBody.children.push(teamDropdown);
        teamDropdown.parentElement = docBody;
        teamDropdown.isConnected = true;
      }
    },
  });
  const fieldRow = makeEl({
    tag: 'div',
    text: 'Assigned within the team Empty',
    rect: { top: 316, left: 256, right: 710, bottom: 348, width: 454, height: 32 },
    children: [fieldLabelCol, fieldEmpty],
  });
  const panel = makeEl({
    tag: 'div',
    rect: { top: 40, left: 240, right: 900, bottom: 800, width: 660, height: 760 },
    children: [assigneeCard, fieldRow],
  });
  let assigneePicked = false;
  let teamPicked = false;
  const assigneeOption = makeEl({
    tag: 'div',
    attrs: { role: 'option' },
    text: 'Harry Barnes',
    rect: { top: 170, left: 320, right: 520, bottom: 200, width: 200, height: 30 },
    onClick: () => {
      assigneePicked = true;
      assigneeEmpty.textContent = 'Harry Barnes';
      assigneeCard.textContent = 'Assignee\nHarry Barnes';
      assigneeDropdown.remove();
    },
  });
  assigneeDropdown = makeEl({
    tag: 'div',
    attrs: { role: 'listbox', class: 'cdk-overlay-pane' },
    rect: { top: 165, left: 315, right: 525, bottom: 240, width: 210, height: 75 },
    children: [assigneeOption],
  });
  assigneeDropdown.isConnected = false;

  const teamOption = makeEl({
    tag: 'div',
    attrs: { role: 'option' },
    text: 'Harry Barnes',
    rect: { top: 360, left: 450, right: 680, bottom: 390, width: 230, height: 30 },
    onClick: () => {
      teamPicked = true;
      fieldEmpty.textContent = 'Harry Barnes';
      teamDropdown.remove();
    },
  });
  teamDropdown = makeEl({
    tag: 'div',
    attrs: { role: 'listbox' },
    rect: { top: 350, left: 445, right: 690, bottom: 440, width: 245, height: 90 },
    children: [teamOption],
  });
  teamDropdown.isConnected = false;

  const sidebarProfile = makeEl({
    tag: 'div',
    attrs: { 'aria-label': 'Harry Barnes' },
    attrs2: {},
    rect: { top: 40, left: 20, right: 60, bottom: 80, width: 40, height: 40 },
  });
  sidebarProfile.setAttribute('data-application', 'profile');
  docBody = makeEl({ tag: 'body', children: [sidebarProfile, panel] });
  const toMeButton = makeEl({ tag: 'button', text: 'To Me', rect: { top: 119, left: 488, right: 534, bottom: 137, width: 46, height: 18 } });
  const button = makeEl({ tag: 'button', text: 'Review PO', rect: { top: 76, left: 780, right: 868, bottom: 102, width: 88, height: 26 } });
  const prismaButton = makeEl({ tag: 'a', text: 'Open in Prisma', rect: { top: 44, left: 660, right: 760, bottom: 68, width: 100, height: 24 } });
  const host = { append: (el) => { el.parentElement = host; el.isConnected = true; } };
  host.append(prismaButton);
  host.append(button);

  const helpers = new Function('document', 'location', 'localStorage', 'sessionStorage', 'innerWidth', 'getComputedStyle', 'requestAnimationFrame', 'Element', 'MouseEvent', 'KeyboardEvent', 'toMeButton', 'button', 'prismaButton', `
    let panel = null;
    let cachedAnchor = null;
    let toMePosRaf = 0;
    let toMeResetTimer = 0;
    let assignToMeRunId = 0;
    let cachedAssigneeSection = null;
    const copyToast = {};
    ${shadowFns}
    ${menuHelpersSource}
    ${helpersSource}
    return {
      setPanel: (p) => { panel = p; },
      resolveCurrentUserName,
      syncAssignToMe,
      setToMeFeedback,
      findCustomFieldRow,
      findMatchingUserOption,
      handleAssignToMeClick,
      computeButtonZIndex,
      syncMenuOcclusion,
    };
  `)(
    { body: docBody, documentElement: docBody, querySelector: () => null, activeElement: null },
    { hostname: 'app-eu.wrike.com' },
    { length: 0, getItem: () => null, setItem: () => {} },
    { length: 0, getItem: () => null },
    1200,
    (el) => ({ display: 'block', visibility: 'visible', opacity: '1', zIndex: el === docBody ? 'auto' : (el.getAttribute('data-z') || 'auto') }),
    () => 0,
    function FakeElement() {},
    function FakeMouseEvent() {},
    function FakeKeyboardEvent() {},
    toMeButton,
    button,
    prismaButton,
  );

  helpers.setPanel(panel);
  helpers.syncAssignToMe(panel, null, host);
  assert.equal(toMeButton.parentElement, host);
  assert.equal(toMeButton.style.top, '119px');
  assert.equal(toMeButton.style.right, '666px');
  assert.equal(toMeButton.style.left, '');
  assert.equal(toMeButton.style.maxWidth, '216px');
  helpers.setToMeFeedback('✓ Assigned', '#176640', false, 0);
  assert.equal(toMeButton.style.right, '666px');
  assert.equal(helpers.resolveCurrentUserName(panel, assigneeCard), 'Harry Barnes');

  const foundField = helpers.findCustomFieldRow(panel, 'Assigned within the team');
  assert.equal(foundField.row, fieldRow);

  await helpers.handleAssignToMeClick();
  assert.equal(assigneePicked, true);
  assert.equal(teamPicked, true);
  assert.equal(toMeButton.textContent, '✓ To Me');

  const cdkContainer = makeEl({ tag: 'div', attrs: { class: 'cdk-overlay-container', 'data-z': '1000' }, rect: { top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0 } });
  const nativeMenu = makeEl({ tag: 'div', attrs: { role: 'menu', 'data-z': '1000' }, text: 'Open in new tab', rect: { top: 70, left: 720, right: 890, bottom: 260, width: 170, height: 190 } });
  docBody.children.push(cdkContainer, nativeMenu);
  assert.ok(helpers.computeButtonZIndex(labelEl, docBody) < 1000);
  helpers.syncMenuOcclusion(panel);
  assert.equal(button.classList.contains('abw-menu-occluded'), true);
  assert.equal(prismaButton.classList.contains('abw-menu-occluded'), false);
});

test('corner radius anchors to the main content edge next to the sidebar even when a right task pane is moved left', () => {
  const fnStart = source.indexOf('  let abwCornerObservedContent = null;');
  const fnEnd = source.indexOf('  const abwDetectActiveTaskTitle =', fnStart);
  assert.ok(fnStart >= 0 && fnEnd > fnStart);
  const cornerSlice = source.slice(fnStart, fnEnd);

  class FakeElement {
    constructor(rect, bg) {
      this.rect = rect;
      this.bg = bg;
      this.id = '';
      this.parentElement = null;
      this.style = {};
      this.children = [];
      this.isConnected = true;
    }
    get firstElementChild() { return this.children[0] || null; }
    closest() { return null; }
    getBoundingClientRect() { return this.rect; }
    setAttribute() {}
    append(child) { this.children.push(child); child.isConnected = true; }
    remove() { this.isConnected = false; }
  }

  const sidebar = new FakeElement({ left: 0, right: 220, top: 0, width: 220, height: 800 }, 'rgb(0, 62, 60)');
  const sidebarScrollInner = new FakeElement({ left: 0, right: 202, top: 0, width: 202, height: 800 }, 'rgba(0, 0, 0, 0)');
  sidebarScrollInner.parentElement = sidebar;
  const mainContent = new FakeElement({ left: 220, right: 1200, top: 0, width: 980, height: 800 }, 'rgb(255, 255, 255)');
  const movableTaskPane = new FakeElement({ left: 360, right: 1200, top: 0, width: 840, height: 800 }, 'rgb(255, 255, 255)');
  const body = new FakeElement({ left: 0, right: 1200, top: 0, width: 1200, height: 800 }, 'rgb(255, 255, 255)');
  let cornerNode = null;

  const appendedNodes = [];
  const doc = {
    hidden: false,
    body: {
      append(node) { cornerNode = node; node.isConnected = true; },
    },
    documentElement: {
      clientWidth: 1200,
      clientHeight: 800,
      append(node) { appendedNodes.push(node); node.isConnected = true; },
    },
    getElementById: (id) => {
      if (cornerNode && cornerNode.id === id) return cornerNode;
      return appendedNodes.find((n) => n.id === id) || null;
    },
    createElement: () => {
      const el = new FakeElement({ left: 0, right: 15, top: 0, width: 15, height: 13 }, '');
      el.isConnected = false;
      el.attrs = {};
      el.setAttribute = (k, v) => { el.attrs[k] = v; };
      return el;
    },
    createElementNS: () => {
      const el = new FakeElement({ left: 0, right: 15, top: 0, width: 15, height: 13 }, '');
      el.attrs = {};
      el.setAttribute = (k, v) => { el.attrs[k] = v; };
      return el;
    },
    elementsFromPoint: (x) => {
      if (x <= 202) return [sidebarScrollInner, sidebar, body];
      if (x <= 220) return [sidebar, body];
      if (x < 360) return [mainContent, body];
      return [movableTaskPane, mainContent, body];
    },
  };
  doc.body.parentElement = null;

  const win = {
    innerWidth: 1200,
    innerHeight: 800,
    getComputedStyle: (el) => ({ visibility: 'visible', display: 'block', backgroundColor: el.bg, backgroundImage: 'none' }),
  };

  const syncCorner = new Function(
    'window', 'document', 'Element', 'abwAutoDownload', 'abwIsWrikeHost', 'abwExtractCssColors',
    `${cornerSlice}; return abwSyncWrikeContentCorner;`
  )(win, doc, FakeElement, false, () => true, () => []);

  syncCorner(false);
  assert.ok(cornerNode, 'corner overlay should be created');
  assert.equal(cornerNode.style.left, '217px');
  assert.equal(cornerNode.style.top, '-1px');
  const svgNode = cornerNode.children[0];
  assert.equal(svgNode.attrs.width, '15');
  assert.equal(svgNode.attrs.viewBox, '-3 -1 15 13');
  const seamStyle = appendedNodes.find((n) => n.id === 'abw-wrike-corner-seam-style');
  assert.ok(seamStyle, 'corner seam stylesheet should be injected');
  assert.match(seamStyle.textContent, /\.splitter__divider\s*\{[^}]*top:\s*12px\s*!important/);
  assert.match(seamStyle.textContent, /html\.abw-modal-scrim-active[^}]*opacity:\s*0\s*!important/);

  const appSource = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');
  assert.match(appSource, /draggable=\{wrikeTabs\.length > 1\}/);
  assert.match(appSource, /if \(wrikeTabsRef\.current\.length <= 1\)\s*\{\s*event\.preventDefault\(\);\s*return;/);
  assert.match(appSource, /tabDropHandledRef\.current = true;/);
  assert.match(appSource, /if \(screen === "wrike" && !handledDrop\)/);
  assert.doesNotMatch(
    appSource.slice(appSource.indexOf('async function showWrikeSplit('), appSource.indexOf('async function restoreWrikeView(')),
    /if \(screenGenerationRef\.current !== gen\)\s*\{\s*await hideOnlyVisibleWrikeTabs/,
  );
  assert.doesNotMatch(
    appSource.slice(appSource.indexOf('async function showWrike('), appSource.indexOf('async function showWrikeHome(')),
    /if \(screenGenerationRef\.current !== gen\)\s*\{\s*await hideOnlyVisibleWrikeTabs/,
  );
});

test('tinted modal backdrop scrims are neutralized without shifting the user sidebar theme color', () => {
  const fnStart = source.indexOf('  let abwBackdropRafId = 0;');
  const fnEnd = source.indexOf('  const abwEditableSelector =', fnStart);
  assert.ok(fnStart >= 0 && fnEnd > fnStart);
  const backdropSlice = source.slice(fnStart, fnEnd);

  const makeMockEl = ({ tag = 'DIV', rect, bg, opacity = '1', matchesFn = () => false, backdropBg = '' } = {}) => {
    const props = {};
    return {
      tagName: tag,
      id: '',
      dataset: {},
      style: {
        setProperty(k, v) { props[k] = v; },
        getPropertyValue(k) { return props[k] || ''; },
      },
      _bg: bg,
      _opacity: opacity,
      _backdropBg: backdropBg,
      matches: matchesFn,
      closest: () => null,
      getBoundingClientRect: () => rect,
    };
  };

  const sidebarEl = makeMockEl({
    tag: 'ASIDE',
    rect: { left: 0, right: 220, top: 0, width: 220, height: 800 },
    bg: 'rgb(0, 62, 60)',
    matchesFn: (sel) => sel.includes('aside'),
  });
  sidebarEl.isConnected = true;
  const blueScrimEl = makeMockEl({
    rect: { left: 0, right: 1200, top: 0, width: 1200, height: 800 },
    bg: 'rgba(15, 38, 92, 0.45)',
  });
  const dialogEl = makeMockEl({
    tag: 'DIALOG',
    rect: { left: 40, right: 940, top: 40, width: 900, height: 700 },
    bg: 'rgb(255, 255, 255)',
    backdropBg: 'rgba(18, 40, 88, 0.5)',
  });
  const appendedStyles = [];
  let cornerScheduled = 0;

  const doc = {
    hidden: false,
    head: { appendChild: (s) => appendedStyles.push(s) },
    body: { appendChild: () => {} },
    documentElement: { clientWidth: 1200, clientHeight: 800 },
    getElementById: (id) => appendedStyles.find((s) => s.id === id) || null,
    createElement: () => ({ id: '', textContent: '' }),
    elementsFromPoint: () => [blueScrimEl, sidebarEl],
    querySelectorAll: (sel) => (sel === 'dialog' ? [dialogEl] : sel.includes('*') ? [] : [blueScrimEl]),
  };
  const win = {
    innerWidth: 1200,
    innerHeight: 800,
    getComputedStyle: (el, pseudo) => {
      if (pseudo === '::backdrop') {
        return { backgroundColor: el._backdropBg, visibility: 'visible', display: 'block', opacity: '1', position: 'fixed' };
      }
      return { backgroundColor: el._bg, visibility: 'visible', display: 'block', opacity: el._opacity, position: 'fixed' };
    },
  };

  const neutralize = new Function(
    'window', 'document', 'Element', 'abwAutoDownload', 'abwIsWrikeHost', 'abwIsTopFrame', 'abwScheduleCornerSync', 'abwCornerObservedSidebar', 'abwCornerLastSidebarRight',
    `${backdropSlice}; return abwNeutralizeBackdropScrim;`
  )(win, doc, Object, false, () => true, true, () => { cornerScheduled += 1; }, sidebarEl, 0);

  neutralize();
  assert.equal(blueScrimEl.dataset.abwNeutralBackdrop, '1');
  assert.equal(blueScrimEl.style.getPropertyValue('--abw-backdrop-alpha'), '0.45');
  assert.equal(blueScrimEl.style.getPropertyValue('--abw-sidebar-right'), '220px');
  assert.equal(dialogEl.dataset.abwNeutralBackdrop, '1');
  assert.equal(dialogEl.style.getPropertyValue('--abw-backdrop-alpha'), '0.5');
  assert.equal(dialogEl.style.getPropertyValue('--abw-sidebar-right'), '220px');
  assert.equal(sidebarEl.dataset.abwNeutralBackdrop, undefined);
  assert.equal(cornerScheduled, 1);
  assert.equal(appendedStyles.length, 1);
  assert.match(appendedStyles[0].textContent, /linear-gradient\([\s\S]*var\(--abw-sidebar-right[\s\S]*rgba\(0,\s*0,\s*0,\s*var\(--abw-backdrop-alpha/);
  assert.match(appendedStyles[0].textContent, /clip-path:\s*inset\(0 0 0 var\(--abw-sidebar-right/);
});

test('approval attachments stay in Wrike native proofing viewer with an ABW Preview switch button', () => {
  const start = source.indexOf('  const abwNotForApprovalPattern =');
  const end = source.indexOf('  const abwPatchWindowOpen =', start);
  assert.ok(start >= 0 && end > start);
  const block = source.slice(start, end);

  const mkNode = ({ tag = 'div', text = '', attrs = {}, children = [], rect = { top: 20, left: 400, right: 430, bottom: 44, width: 30, height: 24 } } = {}) => {
    const node = {
      tagName: tag.toUpperCase(),
      id: attrs.id || '',
      textContent: text,
      parentElement: null,
      children,
      previousElementSibling: null,
      style: {},
      disabled: false,
      getAttribute: (k) => attrs[k] ?? null,
      setAttribute: (k, v) => { attrs[k] = v; },
      removeAttribute: (k) => { delete attrs[k]; },
      hasAttribute: (k) => Object.prototype.hasOwnProperty.call(attrs, k),
      getBoundingClientRect: () => rect,
      matches: (sel) => sel.split(',').some((s) => s.trim().toLowerCase() === tag.toLowerCase()),
      closest: (sel) => {
        for (let cur = node; cur; cur = cur.parentElement) {
          if (sel.split(',').some((s) => {
            const trimmed = s.trim().toLowerCase();
            if (trimmed === cur.tagName.toLowerCase()) return true;
            if (trimmed.includes('data-application*="approval"') && (cur.getAttribute?.('data-application') || '').includes('approval')) return true;
            if (trimmed.includes('#abw-proofing-switch-btn') && cur.id === 'abw-proofing-switch-btn') return true;
            return false;
          })) return cur;
        }
        return null;
      },
      querySelector: (sel) => node.querySelectorAll(sel)[0] || null,
      querySelectorAll: (sel) => {
        const all = [];
        const walk = (cur) => {
          for (const ch of cur.children) {
            all.push(ch);
            walk(ch);
          }
        };
        walk(node);
        return all.filter((n) => {
          if (sel.includes('data-application="proofing-header-close"') && n.getAttribute('data-application') === 'proofing-header-close') return true;
          if (sel.includes('button') && (n.tagName === 'BUTTON' || n.tagName === 'A' || n.getAttribute('role') === 'button')) return true;
          if (sel.includes('approval') && ((n.getAttribute('data-application') || '').includes('approval') || (n.getAttribute('class') || '').includes('approval'))) return true;
          return false;
        });
      },
      click: () => { node._clicked = (node._clicked || 0) + 1; },
      remove: () => { node.parentElement = null; },
      append: (ch) => { node.children.push(ch); ch.parentElement = node; },
    };
    for (let i = 0; i < children.length; i++) {
      children[i].parentElement = node;
      children[i].previousElementSibling = i > 0 ? children[i - 1] : null;
    }
    return node;
  };

  const approvalHeader = mkNode({ tag: 'div', text: '1 of 2 files for approval' });
  const approvalItem = mkNode({
    tag: 'wrike-attachments-list-item',
    text: 'ias_non_standard_FY27Boots.xlsx 10:29 Pending Approval: 2',
  });
  const notApprovalHeader = mkNode({ tag: 'div', text: '1 file not for approval' });
  const normalItem = mkNode({
    tag: 'wrike-attachments-list-item',
    text: 'standard_media_plan.xlsx 10:25',
  });
  const listContainer = mkNode({
    tag: 'wrike-attachments-common-list',
    children: [approvalHeader, approvalItem, notApprovalHeader, normalItem],
  });
  const proofDownload = mkNode({
    tag: 'button',
    attrs: { 'aria-label': 'Download' },
    rect: { top: 12, left: 980, right: 1004, bottom: 36, width: 24, height: 24 },
  });
  const proofClose = mkNode({
    tag: 'button',
    attrs: { 'data-application': 'proofing-header-close', 'aria-label': 'Close' },
    rect: { top: 12, left: 1060, right: 1084, bottom: 36, width: 24, height: 24 },
  });
  const proofViewer = mkNode({
    tag: 'wrike-proofing-app',
    text: 'ias_non_standard_FY27Boots.xlsx Preview may show incorrect info',
    rect: { top: 0, left: 0, right: 1200, bottom: 800, width: 1200, height: 800 },
    children: [proofDownload, proofClose],
  });
  const head = mkNode({ tag: 'head' });
  const body = mkNode({ tag: 'body', children: [listContainer, proofViewer] });
  const createdNodes = [];
  const doc = {
    hidden: false,
    head,
    body,
    documentElement: { clientWidth: 1200, clientHeight: 800 },
    getElementById: (id) => createdNodes.find((n) => n.id === id) || null,
    createElement: (tag) => {
      const n = mkNode({ tag });
      n.listeners = {};
      n.addEventListener = (type, fn) => { n.listeners[type] = fn; };
      createdNodes.push(n);
      return n;
    },
    querySelectorAll: (sel) => (sel.includes('wrike-proofing-app') ? [proofViewer] : []),
  };
  const win = {
    innerWidth: 1200,
    setTimeout: () => 1,
    clearTimeout: () => {},
    getComputedStyle: () => ({ visibility: 'visible', display: 'block' }),
  };

  let previewQueued = [];
  let previewMarked = 0;
  const fns = new Function(
    'window', 'document', 'Element', 'abwAutoDownload', 'abwIsWrikeHost', 'abwIsTopFrame',
    'abwSupportedFileName', 'abwShouldUseNativeImageViewer', 'abwDownloadWord', 'abwIsVisible',
    'abwControlLabel', 'abwLooksLikeDownloadUrl', 'abwFindSupportedFileName',
    'abwProofingViewerSelector', 'abwCancelQueuedPreviewDownload', 'abwQueuePreviewDownload',
    'abwFindAttachmentDownloadControl', 'abwShowPreviewLoading', 'abwMarkPreviewIntent', 'abwScheduleThemeDetect',
    `${block}; return { abwIsApprovalAttachment, abwSyncProofingSwitchButton };`
  )(
    win, doc, Object, false, () => true, true,
    /[^\r\n]{1,180}[.](pdf|xlsx|docx)(?![a-z0-9])/i, () => false, /download/i, () => true,
    (el) => el.getAttribute?.('aria-label') || el.textContent || '',
    () => false, () => '',
    'wrike-proofing-app', () => {}, (name) => previewQueued.push(name),
    () => null, () => {}, () => { previewMarked += 1; }, () => {},
  );

  assert.equal(fns.abwIsApprovalAttachment(approvalItem), true);
  assert.equal(fns.abwIsApprovalAttachment(normalItem), false);

  fns.abwSyncProofingSwitchButton();
  const switchBtn = doc.getElementById('abw-proofing-switch-btn');
  assert.ok(switchBtn, 'ABW Preview switch button should mount in proofing header');
  assert.equal(switchBtn.textContent, 'ABW Preview');
  switchBtn.listeners.click({ preventDefault() {}, stopPropagation() {} });
  assert.equal(previewMarked, 1);
  assert.equal(previewQueued.length, 0);
});

test('three-dots menu and explicit Download skip ABW preview and clear preview intent while card clicks still preview', () => {
  const fnStart = source.indexOf('  const abwEventPathElements =');
  const fnEnd = source.indexOf('  const abwPatchWindowOpen =', fnStart);
  assert.ok(fnStart >= 0 && fnEnd > fnStart, 'Download vs preview click handler helpers must exist');
  const handlerBlock = source.slice(fnStart, fnEnd);

  class MockEl {
    constructor({ tag = 'div', text = '', attrs = {}, children = [], shadowHost = null } = {}) {
      this.tagName = tag.toUpperCase();
      this.id = attrs.id || '';
      this.textContent = text;
      this.attrs = { ...attrs };
      this.parentElement = null;
      this.children = children;
      this.shadowHost = shadowHost;
      for (const ch of children) ch.parentElement = this;
    }
    getAttribute(k) { return this.attrs[k] ?? null; }
    setAttribute(k, v) { this.attrs[k] = v; }
    removeAttribute(k) { delete this.attrs[k]; }
    hasAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attrs, k); }
    matches(sel) {
      return sel.split(',').map((s) => s.trim()).some((part) => {
        if (part === '#abw-proofing-switch-btn') return this.id === 'abw-proofing-switch-btn';
        if (part === 'a' || part === 'button') return this.tagName === part.toUpperCase();
        if (part === '[role="button"]' || part === '[role="link"]' || part === '[role="menuitem"]' || part === '[role="menu"]') {
          return this.attrs.role === part.match(/"([^"]+)"/)?.[1];
        }
        if (part === '[aria-haspopup]') return Boolean(this.attrs['aria-haspopup']);
        if (part === 'wrike-attachments-list-item' || part === 'wrike-attachments-list-item-wrapper') {
          return this.tagName === part.toUpperCase();
        }
        if (part === '[data-application="attachment-list-item-download"]') {
          return this.attrs['data-application'] === 'attachment-list-item-download';
        }
        if (part === '[data-application="file-list-expander"]') {
          return this.attrs['data-application'] === 'file-list-expander';
        }
        return false;
      });
    }
    closest(sel) {
      for (let cur = this; cur; cur = cur.parentElement) {
        if (cur.matches(sel)) return cur;
      }
      return null;
    }
    querySelector(sel) {
      for (const ch of this.children) {
        if (ch.matches(sel) || (sel.includes('wrike-attachments-filename') && ch.tagName === 'WRIKE-ATTACHMENTS-FILENAME')) {
          return ch;
        }
        const nested = ch.querySelector?.(sel);
        if (nested) return nested;
      }
      return null;
    }
  }

  let previewTriggered = 0;
  let previewQueued = 0;
  let cancelled = 0;
  let cleared = 0;

  const keepDownloads = new Function(
    'Element',
    'abwScheduleThemeDetect',
    'abwCancelQueuedPreviewDownload',
    'abwClearPreviewIntent',
    'abwControlLabel',
    'abwSupportedFileName',
    'abwDownloadWord',
    'abwLooksLikeDownloadUrl',
    'abwFindSupportedFileName',
    'abwShouldUseNativeImageViewer',
    'abwIsApprovalAttachment',
    'abwFindAttachmentDownloadControl',
    'abwTriggerDownloadForPreview',
    'abwQueuePreviewDownload',
    'abwProofingViewerSelector',
    `let abwExpectingDownloadUntil = 0; ${handlerBlock}; return abwKeepDownloadsInWebview;`,
  )(
    MockEl,
    () => {},
    () => { cancelled += 1; },
    () => { cleared += 1; },
    (el) => [el?.getAttribute?.('aria-label'), el?.getAttribute?.('title'), el?.textContent].filter(Boolean).join(' ').trim(),
    /[^\r\n]{1,180}[.](pdf|xlsx|docx)(?![a-z0-9])/i,
    /download/i,
    () => false,
    (el) => (el?.textContent?.match(/[^\r\n]{1,180}[.](pdf|xlsx|docx)/i)?.[0] || ''),
    () => false,
    () => false,
    (item) => item?.children?.find((c) => c.getAttribute?.('data-application') === 'attachment-list-item-download') || null,
    () => { previewTriggered += 1; },
    () => { previewQueued += 1; },
    'wrike-proofing-app',
  );

  const taskActionsPanel = new MockEl({
    tag: 'div',
    attrs: { 'data-application': 'task-actions-panel' },
  });
  const fileNameSpan = new MockEl({
    tag: 'wrike-attachments-filename',
    text: 'ias_non_standard_Boots.xlsx',
  });
  const moreOptionsBtn = new MockEl({
    tag: 'button',
    attrs: { 'aria-label': 'More options', 'aria-haspopup': 'menu' },
    text: '',
  });
  const attachmentItem = new MockEl({
    tag: 'wrike-attachments-list-item',
    text: 'ias_non_standard_Boots.xlsx',
    children: [fileNameSpan, moreOptionsBtn],
  });
  taskActionsPanel.children.push(attachmentItem);
  attachmentItem.parentElement = taskActionsPanel;

  const menuDownloadBtn = new MockEl({ tag: 'button', attrs: { role: 'menuitem' }, text: 'Download' });
  const menuEditBtn = new MockEl({ tag: 'button', attrs: { role: 'menuitem' }, text: 'Edit' });
  const dropdownMenu = new MockEl({
    tag: 'div',
    attrs: { role: 'menu' },
    children: [menuDownloadBtn, menuEditBtn],
  });

  // 1. Clicking three dots ("More options") via Shadow DOM path skips preview without clearing/marking
  keepDownloads({
    isTrusted: true,
    target: attachmentItem,
    composedPath: () => [moreOptionsBtn, attachmentItem, taskActionsPanel],
    preventDefault() {},
    stopPropagation() {},
    stopImmediatePropagation() {},
  });
  assert.equal(previewTriggered, 0);
  assert.equal(previewQueued, 0);
  assert.equal(cancelled, 1);

  // 2. Clicking "Download" inside the three-dots menu clears preview intent and does NOT preview
  keepDownloads({
    isTrusted: true,
    target: menuDownloadBtn,
    composedPath: () => [menuDownloadBtn, dropdownMenu],
    preventDefault() {},
    stopPropagation() {},
    stopImmediatePropagation() {},
  });
  assert.equal(previewTriggered, 0);
  assert.equal(previewQueued, 0);
  assert.equal(cleared, 1);

  // 3. Clicking "Edit" inside menu skips preview
  keepDownloads({
    isTrusted: true,
    target: menuEditBtn,
    composedPath: () => [menuEditBtn, dropdownMenu],
    preventDefault() {},
    stopPropagation() {},
    stopImmediatePropagation() {},
  });
  assert.equal(previewTriggered, 0);
  assert.equal(previewQueued, 0);

  // 4. Clicking the filename/card still opens ABW preview even when outer panel has data-application="task-actions-panel"
  keepDownloads({
    isTrusted: true,
    target: fileNameSpan,
    composedPath: () => [fileNameSpan, attachmentItem, taskActionsPanel],
    preventDefault() {},
    stopPropagation() {},
    stopImmediatePropagation() {},
  });
  assert.equal(previewQueued, 1);

  // Check App.tsx gates PreviewPanel on record.previewed, and Settings/Rust wire both storage locations
  const appSource = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');
  assert.match(appSource, /record\.previewed\s*&&\s*\(record\.kind === "pdf"/);

  const rustSource = readFileSync(new URL('../src-tauri/src/lib.rs', import.meta.url), 'utf8');
  assert.match(rustSource, /enum StorageLocationPreset/);
  assert.match(rustSource, /fn default_download_location\(\) -> StorageLocationPreset \{\s*StorageLocationPreset::WindowsDownloads/);
  assert.match(rustSource, /fn default_preview_location\(\) -> StorageLocationPreset \{\s*StorageLocationPreset::AbwFolder/);
  assert.match(rustSource, /url\.host_str\(\) == Some\("clear"\)/);
  assert.match(rustSource, /fn resolve_save_dir\(/);
  assert.match(rustSource, /async fn get_storage_paths\(/);
  assert.match(rustSource, /async fn pick_storage_folder\(/);

  const settingsSource = readFileSync(new URL('../src/features/settings/SettingsPanel.tsx', import.meta.url), 'utf8');
  assert.match(settingsSource, /Downloaded files folder/);
  assert.match(settingsSource, /Previewed files folder/);
  assert.match(settingsSource, /Windows Downloads/);
  assert.match(settingsSource, /ABW folder/);
  assert.match(settingsSource, /Browse…/);

  // Explicit menu Download skips location.href clear unless a preview intent was actually armed
  assert.match(source, /let abwPreviewIntentMarkedUntil = 0;[\s\S]*const abwClearPreviewIntent = \(\) => \{\s*if \(Date\.now\(\) > abwPreviewIntentMarkedUntil\) return;/);

  // Interactive Windows download notifications register Open + Show in folder buttons and handle taps
  assert.match(rustSource, /const DOWNLOAD_READY_ACTION_TYPE: &str = "abw-download-ready";/);
  assert.match(rustSource, /Action::builder\(NOTIFICATION_ACTION_OPEN,\s*"Open"\)/);
  assert.match(rustSource, /Action::builder\(\s*NOTIFICATION_ACTION_SHOW_IN_FOLDER,\s*"Show in folder"/);
  assert.match(rustSource, /fn handle_notification_action\(/);
  assert.match(rustSource, /fn reveal_path_in_os\(/);
  assert.match(rustSource, /\.title\("Download ready"\)[\s\S]*\.sound\("Default"\)[\s\S]*\.action_type_id\(DOWNLOAD_READY_ACTION_TYPE\)/);
  assert.match(rustSource, /"open-download-in-files"/);
  assert.match(appSource, /subscribeToOpenDownloadInFiles/);
  assert.match(appSource, /openDownload\(noticeDownload\.id\)/);
  assert.match(appSource, /revealDownload\(noticeDownload\.id\)/);
  assert.match(appSource, /hasRecentDownload/);
});

test('comment attachment icon-thumbnail cards and concatenated proofing headers trigger ABW preview reliably', () => {
  const fnStart = source.indexOf('const abwSupportedFileName =');
  const findStart = source.indexOf('const abwFindSupportedFileName =', fnStart);
  const findEnd = source.indexOf('const abwNormalizeFileName =', findStart);
  const approvalStart = source.indexOf('const abwFindAttachmentDownloadControl =', findEnd);
  const approvalEnd = source.indexOf('const abwTriggerDownloadForPreview =', approvalStart);
  const switchStart = source.indexOf('const abwFindProofingDownloadControl =', approvalEnd);
  const switchEnd = source.indexOf('const abwScheduleProofingSwitchSync =', switchStart);
  const handlerStart = source.indexOf('const abwEventPathElements =', switchEnd);
  const handlerEnd = source.indexOf('const abwPatchWindowOpen =', handlerStart);
  assert.ok(fnStart >= 0 && findStart > fnStart && findEnd > findStart);
  assert.ok(approvalStart >= 0 && approvalEnd > approvalStart);
  assert.ok(switchStart >= 0 && switchEnd > switchStart);
  assert.ok(handlerStart >= 0 && handlerEnd > handlerStart);

  class DomNode {
    constructor({ tag = 'div', nodeType = 1, nodeValue = '', text = '', attrs = {}, children = [], rect = { top: 20, left: 400, right: 500, bottom: 50, width: 100, height: 30 } } = {}) {
      this.tagName = nodeType === 1 ? tag.toUpperCase() : '';
      this.nodeType = nodeType;
      this.nodeValue = nodeValue;
      this.id = attrs.id || '';
      this.className = String(attrs.class || '');
      this._text = text;
      this.attrs = { ...attrs };
      this.children = children;
      this.childNodes = children;
      this.parentElement = null;
      this.previousElementSibling = null;
      this.rect = rect;
      this.style = {};
      this.listeners = {};
      for (let i = 0; i < children.length; i++) {
        children[i].parentElement = this;
        if (i > 0) children[i].previousElementSibling = children[i - 1];
      }
    }
    get textContent() {
      if (this.nodeType === 3) return this.nodeValue;
      if (this.children.length) return this.children.map((c) => c.textContent).join('');
      return this._text;
    }
    set textContent(v) {
      this._text = String(v ?? '');
    }
    getAttribute(k) {
      return k === 'class' ? (this.className || null) : (this.attrs[k] ?? null);
    }
    setAttribute(k, v) { this.attrs[k] = v; }
    removeAttribute(k) { delete this.attrs[k]; }
    hasAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attrs, k); }
    getBoundingClientRect() { return this.rect; }
    addEventListener(type, fn) { this.listeners[type] = fn; }
    remove() { this.parentElement = null; }
    append(...nodes) {
      for (const n of nodes) {
        this.children.push(n);
        n.parentElement = this;
      }
    }
    matches(sel) {
      return sel.split(',').map((s) => s.trim()).some((part) => {
        if (part === '#abw-proofing-switch-btn') return this.id === 'abw-proofing-switch-btn';
        if (part.startsWith('.')) {
          return this.className.split(/\s+/).includes(part.slice(1));
        }
        if (part === '[aria-haspopup]') return Boolean(this.attrs['aria-haspopup']);
        if (part === '[aria-label="More options"]') return this.attrs['aria-label'] === 'More options';
        const attrStar = part.match(/^\[([a-z0-9-]+)\*="([^"]+)"(?:\s+i)?\]$/i);
        if (attrStar) {
          return String(this.getAttribute(attrStar[1]) || '').toLowerCase().includes(attrStar[2].toLowerCase());
        }
        const attrExact = part.match(/^([a-z0-9_-]*)\[([a-z0-9-]+)="([^"]+)"\]$/i);
        if (attrExact) {
          const [, tagPart, attrName, attrVal] = attrExact;
          if (tagPart && this.tagName !== tagPart.toUpperCase()) return false;
          return this.getAttribute(attrName) === attrVal;
        }
        const roleMatch = part.match(/^\[role="([^"]+)"\]$/);
        if (roleMatch) return this.attrs.role === roleMatch[1];
        if (part.startsWith('[')) {
          const bareAttr = part.slice(1, -1);
          return this.hasAttribute(bareAttr);
        }
        return this.tagName === part.toUpperCase();
      });
    }
    closest(sel) {
      for (let cur = this; cur; cur = cur.parentElement) {
        if (cur.matches(sel)) return cur;
      }
      return null;
    }
    querySelector(sel) {
      for (const ch of this.children) {
        if (ch.nodeType === 1 && ch.matches(sel)) return ch;
        const nested = ch.querySelector?.(sel);
        if (nested) return nested;
      }
      return null;
    }
    querySelectorAll(sel) {
      const out = [];
      for (const ch of this.children) {
        if (ch.nodeType === 1 && ch.matches(sel)) out.push(ch);
        if (ch.querySelectorAll) out.push(...ch.querySelectorAll(sel));
      }
      return out;
    }
  }

  const iconSvg = new DomNode({ tag: 'wrike-attachment-icon' });
  const nameSpan = new DomNode({
    tag: 'span',
    attrs: { class: 'icon-thumbnail__name' },
    children: [new DomNode({ nodeType: 3, nodeValue: 'Le Shuttle Paid Social Q125 - Jan - UK-14.xlsx' })],
  });
  const extSpan = new DomNode({
    tag: 'span',
    attrs: { class: 'icon-thumbnail__extension' },
    children: [new DomNode({ nodeType: 3, nodeValue: 'XLSX' })],
  });
  const thumbLink = new DomNode({
    tag: 'a',
    attrs: {
      class: 'icon-thumbnail__link',
      href: 'https://storage-gcp.app-eu.wrike.com/filemeta/boxpdfpreview/F826705176.A3128883',
    },
    children: [iconSvg, nameSpan, extSpan],
  });
  const attachmentPanel = new DomNode({ tag: 'attachment-panel', children: [thumbLink] });
  const moreBtn = new DomNode({ tag: 'button', attrs: { 'aria-label': 'More options' } });
  const menuHost = new DomNode({ tag: 'attachment-menu-button', children: [moreBtn] });
  const iconThumbnail = new DomNode({ tag: 'icon-thumbnail', children: [attachmentPanel, menuHost] });
  const attachmentsWrap = new DomNode({ tag: 'attachments', children: [iconThumbnail] });
  const priorApprovalComment = new DomNode({
    tag: 'comment-card',
    text: 'Approval',
  });
  const targetComment = new DomNode({
    tag: 'comment-card',
    children: [attachmentsWrap],
  });

  const proofHeaderFile = new DomNode({
    tag: 'div',
    attrs: { class: 'proofing-header__file-name' },
    children: [new DomNode({ nodeType: 3, nodeValue: 'Le Shuttle Paid Social Q125 - Jan - UK-14.xlsx' })],
  });
  const proofWarningTag = new DomNode({
    tag: 'wrike-tag',
    children: [new DomNode({ nodeType: 3, nodeValue: 'Preview may show incorrect info' })],
  });
  const proofDlBtn = new DomNode({
    tag: 'button',
    attrs: { 'aria-label': 'Download' },
    rect: { top: 12, left: 980, right: 1004, bottom: 36, width: 24, height: 24 },
  });
  const proofCloseBtn = new DomNode({
    tag: 'button',
    attrs: { 'data-application': 'proofing-header-close' },
    rect: { top: 12, left: 1060, right: 1084, bottom: 36, width: 24, height: 24 },
  });
  const proofHeader = new DomNode({
    tag: 'header',
    attrs: { class: 'proofing-viewer__header proofing-header' },
    children: [proofHeaderFile, proofWarningTag, proofDlBtn, proofCloseBtn],
  });
  const proofViewer = new DomNode({
    tag: 'wrike-proofing-app',
    children: [proofHeader],
  });

  const head = new DomNode({ tag: 'head' });
  const body = new DomNode({
    tag: 'body',
    children: [priorApprovalComment, targetComment, proofViewer],
  });
  const created = [];
  const doc = {
    hidden: false,
    head,
    body,
    documentElement: { clientWidth: 1200, clientHeight: 800 },
    getElementById: (id) => created.find((n) => n.id === id) || null,
    createElement: (tag) => {
      const n = new DomNode({ tag });
      created.push(n);
      return n;
    },
    querySelectorAll: (sel) => (sel.includes('wrike-proofing-app') ? [proofViewer] : []),
  };
  const win = {
    innerWidth: 1200,
    setTimeout: () => 1,
    clearTimeout: () => {},
    getComputedStyle: () => ({ visibility: 'visible', display: 'block' }),
  };

  const queuedFiles = [];
  let cancelled = 0;
  const setupCode = [
    source.slice(fnStart, findEnd),
    source.slice(approvalStart, approvalEnd),
    source.slice(switchStart, switchEnd),
    source.slice(handlerStart, handlerEnd),
  ].join('\n');

  const api = new Function(
    'window', 'document', 'Element', 'abwAutoDownload', 'abwIsWrikeHost', 'abwIsTopFrame',
    'abwProofingViewerSelector', 'abwScheduleThemeDetect', 'abwShowPreviewLoading',
    'abwMarkPreviewIntent', 'abwClearPreviewIntent',
    'abwCancelQueuedPreviewDownload', 'abwQueuePreviewDownload',
    `let abwExpectingDownloadUntil = 0; ${setupCode}; return { abwFindSupportedFileName, abwIsApprovalAttachment, abwSyncProofingSwitchButton, abwKeepDownloadsInWebview };`
  )(
    win, doc, DomNode, false, () => true, true,
    'wrike-proofing-app, proofing-viewer, [data-application="proofing-dialog-content"]',
    () => {}, () => {}, () => {}, () => {},
    () => { cancelled += 1; }, (name) => { queuedFiles.push(name); }
  );

  // Even though thumbLink.textContent concatenates ".xlsxXLSX", spaced traversal + name selector extracts cleanly
  assert.equal(thumbLink.textContent, 'Le Shuttle Paid Social Q125 - Jan - UK-14.xlsxXLSX');
  assert.equal(api.abwFindSupportedFileName(iconSvg), 'Le Shuttle Paid Social Q125 - Jan - UK-14.xlsx');
  assert.equal(api.abwIsApprovalAttachment(iconThumbnail, iconSvg), false);

  // Proofing viewer header concatenates ".xlsxPreview may show incorrect info", yet switch button still mounts
  assert.equal(proofHeader.textContent, 'Le Shuttle Paid Social Q125 - Jan - UK-14.xlsxPreview may show incorrect info');
  api.abwSyncProofingSwitchButton();
  assert.ok(doc.getElementById('abw-proofing-switch-btn'));

  // Clicking the Excel card in comment queues ABW preview; clicking More options cancels it
  api.abwKeepDownloadsInWebview({
    isTrusted: true,
    target: iconSvg,
    composedPath: () => [iconSvg, thumbLink, attachmentPanel, iconThumbnail, attachmentsWrap, targetComment, body],
    preventDefault() {},
    stopPropagation() {},
    stopImmediatePropagation() {},
  });
  assert.deepEqual(queuedFiles, ['Le Shuttle Paid Social Q125 - Jan - UK-14.xlsx']);

  api.abwKeepDownloadsInWebview({
    isTrusted: true,
    target: moreBtn,
    composedPath: () => [moreBtn, menuHost, iconThumbnail, attachmentsWrap, targetComment, body],
    preventDefault() {},
    stopPropagation() {},
    stopImmediatePropagation() {},
  });
  assert.equal(cancelled, 1);
});



