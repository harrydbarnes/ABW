(() => {
  try {
    __ABW_TASK_PO__
  } catch {}
  window.__abwSpellCleanup?.();
  let enabled = __ABW_SPELL_CHECK_ENABLED__;
  const abwAutoDownload = __ABW_AUTO_DOWNLOAD__;
  const abwIsWrikeHost = () => {
    const host = String(window.location?.hostname || "").toLowerCase();
    return host === "wrike.com" || host.endsWith(".wrike.com");
  };
  const abwIsTopFrame = (() => {
    try {
      return window === window.top;
    } catch {
      return false;
    }
  })();
  let abwSpellApplyTimer = 0;
  const abwIsBlockedTrackerUrl = (raw) => {
    if (!raw) return false;
    try {
      const parsed = new URL(String(raw), window.location?.href || "https://www.wrike.com");
      if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return false;
      if (
        /^(?:.+\.)?(?:googletagmanager\.com|googlesyndication\.com|amplitude\.com)$/i.test(
          parsed.hostname
        )
      ) {
        return true;
      }
      if (/^(?:.+\.)?wrike\.com$/i.test(parsed.hostname)) {
        return (
          /^(?:\/stat\/(?:track|site)|\/metrics\/g\/collect)/i.test(parsed.pathname) ||
          /\/wrikeTracker\.js$/i.test(parsed.pathname)
        );
      }
      return false;
    } catch {
      return false;
    }
  };
  if (abwIsWrikeHost() && !window.__abwTrackerBlockerInstalled) {
    window.__abwTrackerBlockerInstalled = true;
    const isBlockingEnabled = () => window.__abwBlockWrikeTrackers !== false;
    if (typeof window.fetch === "function") {
      const origFetch = window.fetch.bind(window);
      window.fetch = function (input, init) {
        const reqUrl = typeof input === "string" ? input : input?.url;
        if (isBlockingEnabled() && abwIsBlockedTrackerUrl(reqUrl)) {
          return Promise.resolve(new Response("", { status: 204, statusText: "No Content" }));
        }
        return origFetch(input, init);
      };
    }
    if (typeof navigator !== "undefined" && typeof navigator.sendBeacon === "function") {
      const origSendBeacon = navigator.sendBeacon.bind(navigator);
      navigator.sendBeacon = function (url, data) {
        if (isBlockingEnabled() && abwIsBlockedTrackerUrl(url)) {
          return true;
        }
        return origSendBeacon(url, data);
      };
    }
    if (typeof XMLHttpRequest === "function" && XMLHttpRequest.prototype) {
      const origOpen = XMLHttpRequest.prototype.open;
      const origSend = XMLHttpRequest.prototype.send;
      XMLHttpRequest.prototype.open = function (method, url) {
        this.__abwBlockedTracker = abwIsBlockedTrackerUrl(url);
        return origOpen.apply(this, arguments);
      };
      XMLHttpRequest.prototype.send = function () {
        if (this.__abwBlockedTracker && isBlockingEnabled()) {
          window.setTimeout(() => {
            try {
              Object.defineProperty(this, "readyState", { configurable: true, value: 4 });
              Object.defineProperty(this, "status", { configurable: true, value: 204 });
              this.dispatchEvent(new Event("load"));
              this.dispatchEvent(new Event("loadend"));
            } catch {}
          }, 0);
          return;
        }
        return origSend.apply(this, arguments);
      };
    }
    if (typeof Node === "function" && Node.prototype) {
      const shouldBlockScript = (node) =>
        isBlockingEnabled() &&
        node?.nodeType === 1 &&
        node.tagName === "SCRIPT" &&
        abwIsBlockedTrackerUrl(node.src || node.getAttribute?.("src"));
      const neuterScript = (node) => {
        try {
          node.removeAttribute?.("src");
          node.type = "text/abw-blocked";
          window.setTimeout(() => {
            try {
              node.dispatchEvent(new Event("load"));
            } catch {}
          }, 0);
        } catch {}
        return node;
      };
      const origAppendChild = Node.prototype.appendChild;
      Node.prototype.appendChild = function (node) {
        if (shouldBlockScript(node)) return neuterScript(node);
        return origAppendChild.call(this, node);
      };
      const origInsertBefore = Node.prototype.insertBefore;
      Node.prototype.insertBefore = function (node, ref) {
        if (shouldBlockScript(node)) return neuterScript(node);
        return origInsertBefore.call(this, node, ref);
      };
    }
  }
  let abwThemeDetectTimer = 0;
  const abwWrikeThemeCatalog = [
    { id: "default", rgb: [16, 29, 62], patterns: [/\bdark[\s_-]*blue\b/i] },
    { id: "midnight", rgb: [22, 33, 54], patterns: [/\bmidnight\b/i] },
    { id: "aquamarine", rgb: [0, 57, 64], patterns: [/\baquamarine\b/i] },
    { id: "blueberry-pie", rgb: [25, 48, 100], patterns: [/\bblueberry(?:[\s_-]*pie)?\b/i] },
    { id: "blue-steel", rgb: [40, 54, 82], patterns: [/\bblue[\s_-]*steel\b/i] },
    { id: "imperial-purple", rgb: [52, 37, 113], patterns: [/\bimperial[\s_-]*purple\b/i] },
    { id: "velvet-cosmos", rgb: [63, 13, 79], patterns: [/\bvelvet[\s_-]*cosmos\b/i] },
    { id: "cool-confetti", rgb: [63, 13, 79], patterns: [/\bcool[\s_-]*confetti\b/i] },
    { id: "merlot", rgb: [68, 2, 36], patterns: [/\bmerlot\b/i] },
    { id: "halloween", rgb: [68, 2, 36], patterns: [/\bhalloween\b/i] },
    { id: "pumpkin-spice", rgb: [121, 0, 0], patterns: [/\bpumpkin[\s_-]*spice\b/i] },
    { id: "woodland-grass", rgb: [3, 38, 0], patterns: [/\bwoodland[\s_-]*grass\b/i] },
    { id: "blue-skies", rgb: [215, 234, 255], patterns: [/\bblue[\s_-]*skies\b/i] },
    { id: "flamingo", rgb: [255, 223, 247], patterns: [/\bflamingo\b/i] },
    { id: "cappuccino", rgb: [237, 231, 229], patterns: [/\bcappuccino\b/i] },
    { id: "winter-white", rgb: [232, 232, 232], patterns: [/\bwinter[\s_-]*white\b/i] },
    { id: "monochrome", rgb: [232, 232, 232], patterns: [/\bmonochrome\b/i] },
    { id: "winter-holiday", rgb: [255, 254, 255], patterns: [/\bwinter[\s_-]*holiday\b/i] },
    { id: "legendary-leopard", rgb: [40, 54, 82], patterns: [/\blegendary[\s_-]*leopard\b/i] }
  ];
  const abwParseCssColor = (value) => {
    const text = String(value || "").trim();
    if (!text || text === "transparent" || text === "none") return null;
    const rgbMatch = text.match(
      /rgba?\(\s*(\d{1,3})[\s,]+(\d{1,3})[\s,]+(\d{1,3})(?:[\s,/]+([0-9.]+%?))?\s*\)/i
    );
    if (rgbMatch) {
      let alpha = 1;
      if (rgbMatch[4] !== undefined) {
        alpha = rgbMatch[4].endsWith("%")
          ? parseFloat(rgbMatch[4]) / 100
          : parseFloat(rgbMatch[4]);
      }
      if (!(alpha >= 0.82)) return null;
      return {
        r: Number(rgbMatch[1]),
        g: Number(rgbMatch[2]),
        b: Number(rgbMatch[3]),
        a: alpha
      };
    }
    const hexMatch = text.match(/#([0-9a-f]{3,8})\b/i);
    if (hexMatch) {
      const raw = hexMatch[1];
      if (raw.length === 3) {
        return {
          r: parseInt(raw[0] + raw[0], 16),
          g: parseInt(raw[1] + raw[1], 16),
          b: parseInt(raw[2] + raw[2], 16),
          a: 1
        };
      }
      if (raw.length === 6 || raw.length === 8) {
        const alpha = raw.length === 8 ? parseInt(raw.slice(6, 8), 16) / 255 : 1;
        if (!(alpha >= 0.82)) return null;
        return {
          r: parseInt(raw.slice(0, 2), 16),
          g: parseInt(raw.slice(2, 4), 16),
          b: parseInt(raw.slice(4, 6), 16),
          a: alpha
        };
      }
    }
    return null;
  };
  const abwExtractCssColors = (value) => {
    const text = String(value || "");
    if (!text || text === "none" || text === "transparent") return [];
    const tokens =
      text.match(/rgba?\([^)]+\)|#[0-9a-f]{3,8}\b/gi) || [text];
    return tokens.map(abwParseCssColor).filter(Boolean);
  };
  const abwMatchWrikeThemeText = (value) => {
    const text = String(value || "");
    if (!text) return null;
    for (const entry of abwWrikeThemeCatalog) {
      if (entry.patterns.some((pattern) => pattern.test(text))) {
        return entry.id;
      }
    }
    return null;
  };
  const abwMatchWrikeThemeColor = (rgb, allowPureWhite = true) => {
    if (!rgb) return null;
    if (!allowPureWhite && rgb.r >= 253 && rgb.g >= 253 && rgb.b >= 253) {
      return null;
    }
    let bestId = null;
    let bestDistance = Infinity;
    for (const entry of abwWrikeThemeCatalog) {
      const dr = rgb.r - entry.rgb[0];
      const dg = rgb.g - entry.rgb[1];
      const db = rgb.b - entry.rgb[2];
      const distance = Math.hypot(dr, dg, db);
      if (distance < bestDistance) {
        bestDistance = distance;
        bestId = entry.id;
      }
    }
    return bestDistance <= 42 ? bestId : null;
  };
  const abwElementIdentityText = (element) => {
    if (!(element instanceof Element)) return "";
    const parts = [element.className, element.id];
    if (element.attributes) {
      for (let index = 0; index < element.attributes.length; index += 1) {
        const attr = element.attributes[index];
        if (attr && /theme|skin|palette|appearance|background/i.test(attr.name)) {
          parts.push(`${attr.name}=${attr.value}`);
        }
      }
    }
    return parts.filter(Boolean).join(" ");
  };
  const abwDetectWrikeThemeFromDom = () => {
    if (!document.body) return null;
    for (const root of [document.documentElement, document.body]) {
      const directMatch = abwMatchWrikeThemeText(abwElementIdentityText(root));
      if (directMatch) return directMatch;
    }
    const samplePoints = [
      [14, 96],
      [18, 160],
      [24, 240],
      [28, 340],
      [18, 440],
      [72, 120]
    ];
    const candidates = [];
    const seen = new Set();
    const addCandidate = (element) => {
      if (!(element instanceof Element) || seen.has(element)) return;
      seen.add(element);
      candidates.push(element);
    };
    for (const [x, y] of samplePoints) {
      const stack =
        document.elementsFromPoint?.(x, y) ||
        [document.elementFromPoint?.(x, y)].filter(Boolean);
      for (const node of stack) {
        for (
          let current = node;
          current && current instanceof Element;
          current = current.parentElement
        ) {
          addCandidate(current);
        }
      }
    }
    document
      .querySelectorAll(
        'aside, nav, [role="navigation"], [class*="sidebar" i], [class*="navigation" i], [class*="left-panel" i], [class*="workspace" i], [data-theme]'
      )
      .forEach(addCandidate);
    addCandidate(document.body);
    addCandidate(document.documentElement);

    const sidebarCandidates = [];
    const layoutCandidates = [];
    for (const element of candidates) {
      if (element.closest?.('[role="dialog"], [aria-modal="true"]') || element.dataset?.abwNeutralBackdrop === "1") {
        continue;
      }
      const byText = abwMatchWrikeThemeText(abwElementIdentityText(element));
      if (byText) return byText;
      const rect = element.getBoundingClientRect?.();
      if (!rect || rect.width < 28 || rect.height < 110 || rect.left > 32) {
        continue;
      }
      if (rect.width <= 380) {
        sidebarCandidates.push(element);
      } else {
        layoutCandidates.push(element);
      }
    }

    const matchFromElements = (elements, allowPureWhite) => {
      for (const element of elements) {
        const style = window.getComputedStyle(element);
        if (style.visibility === "hidden" || style.display === "none") continue;
        const colors = [
          ...abwExtractCssColors(style.backgroundColor),
          ...abwExtractCssColors(style.backgroundImage)
        ];
        for (const color of colors) {
          const matched = abwMatchWrikeThemeColor(color, allowPureWhite);
          if (matched) return matched;
        }
      }
      return null;
    };

    return (
      matchFromElements(sidebarCandidates, true) ||
      matchFromElements(layoutCandidates, false)
    );
  };
  let abwCornerObservedContent = null;
  let abwCornerObservedSidebar = null;
  let abwCornerLastSidebarColor = "";
  let abwCornerLastSidebarRight = 0;
  let abwCornerResizeObserver = null;
  let abwCornerRafId = 0;
  let abwWakeCornerTimer = 0;
  const abwObserveCornerTargets = (contentEl, sidebarEl) => {
    if (typeof ResizeObserver !== "function") return;
    if (contentEl === abwCornerObservedContent && sidebarEl === abwCornerObservedSidebar) {
      return;
    }
    abwCornerObservedContent = contentEl;
    abwCornerObservedSidebar = sidebarEl;
    if (!abwCornerResizeObserver) {
      abwCornerResizeObserver = new ResizeObserver(() => {
        abwSyncWrikeContentCorner(true);
      });
    } else {
      abwCornerResizeObserver.disconnect();
    }
    if (contentEl instanceof Element) {
      abwCornerResizeObserver.observe(contentEl);
    }
    if (sidebarEl instanceof Element && sidebarEl !== contentEl) {
      abwCornerResizeObserver.observe(sidebarEl);
    }
  };
  const abwScheduleCornerSync = () => {
    if (abwAutoDownload || !abwIsWrikeHost() || document.hidden || abwCornerRafId) return;
    abwCornerRafId = window.requestAnimationFrame(() => {
      abwCornerRafId = 0;
      abwSyncWrikeContentCorner(true);
    });
  };
  let abwLastFullCornerSyncAt = 0;
  let abwCornerDragActive = false;
  const abwSyncWrikeContentCorner = (fast = false) => {
    if (abwAutoDownload || !abwIsWrikeHost() || document.hidden || !document.body) return;
    const cornerId = "abw-wrike-corner";
    const viewportHeight = window.innerHeight || document.documentElement?.clientHeight || 0;
    const viewportWidth = window.innerWidth || document.documentElement?.clientWidth || 0;
    if (viewportHeight < 200 || viewportWidth < 300) return;

    if (fast && abwCornerObservedContent?.isConnected && abwCornerObservedSidebar?.isConnected && abwCornerLastSidebarColor) {
      const existingCorner = document.getElementById(cornerId);
      const rect = abwCornerObservedContent.getBoundingClientRect?.();
      const sidebarRect = abwCornerObservedSidebar.getBoundingClientRect?.();
      const matchesSidebarEdge =
        Boolean(sidebarRect) && Math.abs((rect?.left ?? 0) - sidebarRect.right) <= 12;
      if (
        existingCorner &&
        existingCorner.firstElementChild &&
        rect &&
        matchesSidebarEdge &&
        rect.left >= 44 &&
        rect.left <= Math.min(440, viewportWidth * 0.48) &&
        rect.top >= -4 &&
        rect.top <= 96 &&
        rect.width >= Math.min(260, viewportWidth * 0.28) &&
        rect.height >= viewportHeight * 0.55
      ) {
        const nextLeft = `${Math.round(rect.left) - 3}px`;
        const nextTop = `${Math.floor(Math.max(0, rect.top)) - 1}px`;
        if (existingCorner.style.left !== nextLeft) existingCorner.style.left = nextLeft;
        if (existingCorner.style.top !== nextTop) existingCorner.style.top = nextTop;
        return;
      }
    }

    const now = Date.now();
    if (!fast && (abwCornerDragActive || (now - abwLastFullCornerSyncAt < 500 && abwCornerObservedContent?.isConnected))) {
      return;
    }
    abwLastFullCornerSyncAt = now;

    const parseRgb = (color) => {
      const match = String(color || "").match(
        /rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)(?:[\s,/]+([\d.]+%?))?\s*\)/i
      );
      if (!match) return null;
      let alpha = 1;
      if (match[4] !== undefined) {
        alpha = match[4].endsWith("%") ? parseFloat(match[4]) / 100 : Number(match[4]);
      }
      if (!(alpha > 0.05)) return null;
      return [Number(match[1]), Number(match[2]), Number(match[3])];
    };

    const ownBackgroundColor = (style) => {
      const bg = style.backgroundColor || "";
      if (parseRgb(bg)) {
        return bg;
      }
      const extracted = abwExtractCssColors(style.backgroundImage);
      if (extracted.length > 0) {
        const { r, g, b } = extracted[0];
        return `rgb(${r}, ${g}, ${b})`;
      }
      return "";
    };

    const resolveBackgroundColor = (element) => {
      for (let node = element; node && node instanceof Element; node = node.parentElement) {
        const style = window.getComputedStyle(node);
        if (style.visibility === "hidden" || style.display === "none") continue;
        const own = ownBackgroundColor(style);
        if (own) return own;
      }
      return "";
    };

    const isLightContentColor = (color) => {
      const rgb = parseRgb(color);
      return Boolean(rgb && rgb[0] >= 220 && rgb[1] >= 220 && rgb[2] >= 220);
    };

    const isNearWhite = (color) => {
      const rgb = parseRgb(color);
      return Boolean(rgb && rgb[0] >= 235 && rgb[1] >= 235 && rgb[2] >= 235);
    };

    let cornerLeft = null;
    let cornerTop = 0;
    let matchedContentEl = null;
    let matchedSidebarEl = null;
    let sidebarColor = "";
    let sidebarRight = null;
    let sidebarTop = 0;
    const minContentWidth = Math.min(260, viewportWidth * 0.28);
    const maxSidebarWidth = Math.min(440, viewportWidth * 0.48);

    // 1. Primary: find the outermost colored left sidebar column (avoiding narrower inner scroll wrappers).
    let bestOwnSidebar = null;
    let bestResolvedSidebar = null;
    for (const [px, py] of [[18, 24], [18, 140], [18, Math.round(viewportHeight * 0.45)], [56, 140]]) {
      const stack =
        document.elementsFromPoint?.(px, py) ||
        [document.elementFromPoint?.(px, py)].filter(Boolean);
      for (const node of stack) {
        for (
          let current = node;
          current && current instanceof Element && current !== document.body && current !== document.documentElement;
          current = current.parentElement
        ) {
          if (current.id === cornerId || current.closest?.('[role="dialog"], [aria-modal="true"]')) {
            continue;
          }
          const rect = current.getBoundingClientRect?.();
          if (
            !rect ||
            rect.left > 16 ||
            rect.top > 60 ||
            rect.width < 44 ||
            rect.width > maxSidebarWidth ||
            rect.height < viewportHeight * 0.55
          ) {
            continue;
          }
          const style = window.getComputedStyle(current);
          if (style.visibility === "hidden" || style.display === "none") continue;
          const ownBg = ownBackgroundColor(style);
          if (ownBg && !isNearWhite(ownBg)) {
            if (!bestOwnSidebar || rect.right > bestOwnSidebar.right) {
              bestOwnSidebar = { el: current, bg: ownBg, right: rect.right, top: Math.max(0, rect.top) };
            }
          } else if (!bestOwnSidebar) {
            const bg = resolveBackgroundColor(current);
            if (bg && !isNearWhite(bg) && (!bestResolvedSidebar || rect.right > bestResolvedSidebar.right)) {
              bestResolvedSidebar = { el: current, bg, right: rect.right, top: Math.max(0, rect.top) };
            }
          }
        }
      }
      if (bestOwnSidebar) break;
    }
    const chosenSidebar = bestOwnSidebar || bestResolvedSidebar;
    if (chosenSidebar) {
      sidebarColor = chosenSidebar.bg;
      matchedSidebarEl = chosenSidebar.el;
      sidebarRight = chosenSidebar.right;
      sidebarTop = chosenSidebar.top;
      abwCornerLastSidebarRight = Math.round(sidebarRight);
    }

    // 2. Match the leftmost main content container at or after sidebarRight (never a movable right pane).
    const minContentLeft = sidebarRight !== null ? Math.max(44, sidebarRight - 4) : 44;
    const probeXs =
      sidebarRight !== null && sidebarRight < viewportWidth - 60
        ? [16, 48, 96]
            .map((offset) => Math.min(viewportWidth - 20, Math.round(sidebarRight + offset)))
            .filter((x) => x > sidebarRight)
        : [0.22, 0.35, 0.45, 0.6]
            .map((ratio) => Math.round(viewportWidth * ratio))
            .filter((x) => x > 48 && x < viewportWidth - 20);
    for (const contentProbeX of probeXs) {
      for (const py of [24, 48, 80, 140]) {
        const stack =
          document.elementsFromPoint?.(contentProbeX, py) ||
          [document.elementFromPoint?.(contentProbeX, py)].filter(Boolean);
        for (const node of stack) {
          if (!(node instanceof Element) || node.id === cornerId) continue;
          if (node === document.body || node === document.documentElement) continue;
          if (node.closest?.('[role="dialog"], [aria-modal="true"]')) continue;
          const rect = node.getBoundingClientRect?.();
          if (
            !rect ||
            rect.left < minContentLeft ||
            rect.left > maxSidebarWidth ||
            rect.top < 0 ||
            rect.top > 96 ||
            rect.width < minContentWidth ||
            rect.height < viewportHeight * 0.55
          ) {
            continue;
          }
          const style = window.getComputedStyle(node);
          if (style.visibility === "hidden" || style.display === "none") continue;
          if (
            isLightContentColor(style.backgroundColor) &&
            (cornerLeft === null || rect.left < cornerLeft)
          ) {
            cornerLeft = rect.left;
            cornerTop = Math.max(0, rect.top);
            matchedContentEl = node;
          }
        }
      }
    }
    if (cornerLeft === null && sidebarRight !== null && sidebarRight < viewportWidth - 60) {
      cornerLeft = sidebarRight;
      cornerTop = sidebarTop;
    }

    if (!sidebarColor) {
      for (const [px, py] of [[4, 4], [16, 16]]) {
        const topLeftNode = document.elementFromPoint?.(px, py);
        if (topLeftNode instanceof Element) {
          const bg = resolveBackgroundColor(topLeftNode);
          if (bg && !isNearWhite(bg)) {
            sidebarColor = bg;
            break;
          }
        }
      }
    }

    if (!sidebarColor && window.__abwLastDetectedWrikeTheme) {
      const themeEntry = abwWrikeThemeCatalog.find(
        (entry) => entry.id === window.__abwLastDetectedWrikeTheme
      );
      if (themeEntry) {
        sidebarColor = `rgb(${themeEntry.rgb[0]}, ${themeEntry.rgb[1]}, ${themeEntry.rgb[2]})`;
      }
    }

    abwObserveCornerTargets(matchedContentEl, matchedSidebarEl);

    const existing = document.getElementById(cornerId);
    if (cornerLeft === null || !sidebarColor || cornerLeft <= 0 || cornerLeft >= viewportWidth - 60) {
      existing?.remove();
      return;
    }

    const seamStyleId = "abw-wrike-corner-seam-style";
    if (!document.getElementById(seamStyleId)) {
      const seamStyle = document.createElement("style");
      seamStyle.id = seamStyleId;
      seamStyle.textContent = `
        [data-application="sidebar-container"] .sidebar-splitter .splitter__divider,
        [data-application="sidebar-splitter"] .splitter__divider {
          top: 12px !important;
        }
        html.abw-modal-scrim-active [data-application="sidebar-container"] .sidebar-splitter .splitter__divider,
        html.abw-modal-scrim-active [data-application="sidebar-splitter"] .splitter__divider {
          opacity: 0 !important;
        }
      `;
      (document.head || document.documentElement)?.append?.(seamStyle);
    }

    const corner = existing || document.createElement("div");
    if (!existing) {
      corner.id = cornerId;
      corner.setAttribute("aria-hidden", "true");
      Object.assign(corner.style, {
        position: "fixed",
        width: "15px",
        height: "13px",
        pointerEvents: "none",
        zIndex: "2147483646",
        lineHeight: "0"
      });
    }
    if (!corner.firstElementChild) {
      const svgNs = "http://www.w3.org/2000/svg";
      const svg = document.createElementNS(svgNs, "svg");
      svg.setAttribute("width", "15");
      svg.setAttribute("height", "13");
      svg.setAttribute("viewBox", "-3 -1 15 13");
      svg.setAttribute("fill", "none");
      const path = document.createElementNS(svgNs, "path");
      path.setAttribute("d", "M-3 -1H12V0A12 12 0 0 0 0 12H-3Z");
      path.setAttribute("fill", "currentColor");
      svg.append(path);
      corner.append(svg);
    }
    if (!corner.isConnected) {
      document.body.append(corner);
    }
    abwCornerLastSidebarColor = sidebarColor;
    const nextLeft = `${Math.round(cornerLeft) - 3}px`;
    const nextTop = `${Math.floor(cornerTop) - 1}px`;
    if (corner.style.left !== nextLeft) corner.style.left = nextLeft;
    if (corner.style.top !== nextTop) corner.style.top = nextTop;
    if (corner.style.color !== sidebarColor) corner.style.color = sidebarColor;
  };
  const abwSchemeQueue = [];
  let abwSchemeDrainTimer = 0;
  let abwSchemeLoadHooked = false;
  const abwEmitScheme = (url) => {
    if (!url || !abwIsWrikeHost()) return;
    abwSchemeQueue.push(url);
    if (document.readyState && document.readyState !== "complete") {
      if (!abwSchemeLoadHooked) {
        abwSchemeLoadHooked = true;
        window.addEventListener(
          "load",
          () => {
            abwSchemeLoadHooked = false;
            if (!abwSchemeDrainTimer && abwSchemeQueue.length) {
              abwSchemeDrainTimer = window.setTimeout(drainSchemeQueue, 120);
            }
          },
          { once: true }
        );
      }
      return;
    }
    if (abwSchemeDrainTimer) return;
    abwSchemeDrainTimer = window.setTimeout(drainSchemeQueue, 25);
  };
  const drainSchemeQueue = () => {
    if (document.readyState && document.readyState !== "complete") {
      abwSchemeDrainTimer = 0;
      return;
    }
    const next = abwSchemeQueue.shift();
    if (!next) {
      abwSchemeDrainTimer = 0;
      return;
    }
    window.location.href = next;
    abwSchemeDrainTimer = window.setTimeout(drainSchemeQueue, 75);
  };
  const abwDetectWrikeInboxUnread = () => {
    if (abwAutoDownload || !document.body) return false;
    if (/\binbox\s*\(\s*\d+\+?\s*\)/i.test(document.title || "")) {
      return true;
    }
    const scanRoot = (root) => {
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      while (walker.nextNode()) {
        const node = walker.currentNode;
        const raw = (node.textContent || "").trim();
        if (!/^inbox$/i.test(raw)) continue;
        const parent = node.parentElement;
        if (!parent) continue;
        const rect = parent.getBoundingClientRect?.();
        if (!rect || rect.width === 0 || rect.height === 0 || rect.left > 420) continue;

        let row = parent;
        for (let depth = 0; depth < 6 && row.parentElement; depth += 1) {
          const next = row.parentElement;
          const nextRect = next.getBoundingClientRect?.();
          if (!nextRect || nextRect.height > 76 || nextRect.width > 440 || nextRect.left > 420) {
            break;
          }
          row = next;
          const rowText = (row.textContent || "").replace(/\s+/g, " ").trim();
          const match = rowText.match(/(?:inbox\s*|\b)(\d+)\+?(?:\s|$)/i);
          if (match && Number.parseInt(match[1], 10) > 0) {
            return true;
          }
        }
      }
      return false;
    };
    const sidebarRoots = document.querySelectorAll('nav, aside, [class*="sidebar" i], [class*="navigation" i]');
    if (sidebarRoots.length) {
      let lastScannedRoot = null;
      for (const root of sidebarRoots) {
        // querySelectorAll returns document order. The outer walk already visited these text nodes.
        if (lastScannedRoot?.contains(root)) continue;
        const rect = root.getBoundingClientRect?.();
        if (rect && rect.width > 0 && rect.left < 420) {
          if (scanRoot(root)) return true;
          lastScannedRoot = root;
        }
      }
      return false;
    }
    return scanRoot(document.body);
  };
  const abwDetectActiveTaskTitle = () => {
    if (abwAutoDownload || !document.body) return "";
    const selectors = [
      '[data-testid="task-title"]',
      '[data-testid*="task-title" i]',
      '[data-testid*="item-title" i]',
      'wrike-task-title',
      '[data-application="task-view"] textarea',
      '[data-application="task-view"] [contenteditable="true"]',
      '.task-view-header textarea',
      '.task-view-header [contenteditable="true"]',
      'textarea.title-field',
      '[class*="title-field" i] textarea',
      '[class*="title-field" i] [contenteditable="true"]',
      '[class*="task-title" i] textarea',
      '[class*="task-title" i] [contenteditable="true"]',
      '[class*="item-title" i] textarea',
      '[class*="item-title" i] [contenteditable="true"]',
      '[contenteditable="true"][aria-label*="title" i]',
      '[role="dialog"] textarea',
      '[role="dialog"] [contenteditable="true"]',
      '[role="dialog"] h1',
      '[role="dialog"] h2'
    ];
    for (const selector of selectors) {
      const el = document.querySelector(selector);
      if (!el) continue;
      const rect = el.getBoundingClientRect?.();
      if (!rect || rect.width === 0 || rect.height === 0) continue;
      const raw = (typeof el.value === "string" ? el.value : el.textContent || "").replace(/\s+/g, " ").trim();
      if (raw && raw.length >= 2 && raw.length <= 240 && !/^inbox\b/i.test(raw)) {
        return raw;
      }
    }
    return "";
  };
  let abwLastFullReportAt = 0;
  let abwLastTaskInboxAt = 0;
  let abwTaskInboxTimer = 0;
  let abwLastThemeEmitAt = 0;
  let abwPendingThemeCandidate = null;
  let abwPendingThemeHits = 0;
  const abwReportWrikeTheme = (force = false) => {
    if (abwAutoDownload || !abwIsWrikeHost() || (!force && document.hidden)) return null;
    if (force) abwLastFullCornerSyncAt = 0;
    abwSyncWrikeContentCorner();
    if (document.readyState && document.readyState !== "complete") {
      window.addEventListener(
        "load",
        () => abwReportWrikeTheme(true),
        { once: true }
      );
      return null;
    }
    const now = Date.now();
    if (!force && now - abwLastFullReportAt < 150) {
      return window.__abwLastDetectedWrikeTheme || null;
    }
    abwLastFullReportAt = now;
    abwReportTaskAndInbox(force);
    const detected = abwDetectWrikeThemeFromDom();
    if (!detected) return null;
    abwClearBootThemeTint?.();
    if (window.__abwLastDetectedWrikeTheme === detected) {
      abwPendingThemeCandidate = null;
      abwPendingThemeHits = 0;
      if (!force) {
        return detected;
      }
    } else if (
      !force &&
      typeof window.__abwLastDetectedWrikeTheme === "string" &&
      abwLastThemeEmitAt > 0 &&
      now - abwLastThemeEmitAt < 1500
    ) {
      if (abwPendingThemeCandidate === detected) {
        abwPendingThemeHits += 1;
      } else {
        abwPendingThemeCandidate = detected;
        abwPendingThemeHits = 1;
      }
      if (abwPendingThemeHits < 2 || now - abwLastThemeEmitAt < 1500) {
        abwScheduleThemeDetect(450);
        return window.__abwLastDetectedWrikeTheme;
      }
    }
    abwPendingThemeCandidate = null;
    abwPendingThemeHits = 0;
    abwLastThemeEmitAt = now;
    window.__abwLastDetectedWrikeTheme = detected;
    abwEmitScheme(`abw-theme://detected?theme=${encodeURIComponent(detected)}`);
    return detected;
  };
  let abwBootTintTimer = 0;
  let abwBootTintLoadTimer = 0;
  const abwClearBootThemeTint = () => {
    if (abwBootTintTimer) {
      window.clearTimeout(abwBootTintTimer);
      abwBootTintTimer = 0;
    }
    if (abwBootTintLoadTimer) {
      window.clearTimeout(abwBootTintLoadTimer);
      abwBootTintLoadTimer = 0;
    }
    document.getElementById("abw-boot-theme-tint")?.remove();
    abwLastFullCornerSyncAt = 0;
    abwSyncWrikeContentCorner(false);
    abwScheduleCornerSync();
  };
  if (abwIsTopFrame && abwIsWrikeHost() && !abwAutoDownload) {
    const savedThemeId = typeof window.__abwSavedTheme === "string" ? window.__abwSavedTheme : "";
    const bootTheme = abwWrikeThemeCatalog.find((entry) => entry.id === savedThemeId);
    if (bootTheme && bootTheme.id !== "default") {
      const [r, g, b] = bootTheme.rgb;
      const root = document.head || document.documentElement;
      if (root && !document.getElementById("abw-boot-theme-tint")) {
        const tint = document.createElement("style");
        tint.id = "abw-boot-theme-tint";
        tint.textContent = `html, body, #root, .wrike-splash, [class*="splash" i], [class*="loader-screen" i] { background-color: rgb(${r}, ${g}, ${b}) !important; }`;
        root.appendChild(tint);
        abwBootTintTimer = window.setTimeout(abwClearBootThemeTint, 10000);
        window.addEventListener(
          "load",
          () => {
            if (!abwBootTintLoadTimer) {
              abwBootTintLoadTimer = window.setTimeout(abwClearBootThemeTint, 400);
            }
          },
          { once: true }
        );
      }
    }
  }
  const abwReportTaskAndInbox = (force = false) => {
    if (abwAutoDownload || !abwIsWrikeHost() || (!force && document.hidden)) return;
    if (document.readyState && document.readyState !== "complete") return;
    const now = Date.now();
    if (!force && now - abwLastTaskInboxAt < 150) return;
    abwLastTaskInboxAt = now;
    const activeTaskTitle = abwDetectActiveTaskTitle();
    if (window.__abwLastActiveTaskTitle !== activeTaskTitle) {
      const wasUnset = typeof window.__abwLastActiveTaskTitle === "undefined";
      window.__abwLastActiveTaskTitle = activeTaskTitle;
      if (!wasUnset || activeTaskTitle) {
        abwEmitScheme(`abw-task://active?title=${encodeURIComponent(activeTaskTitle)}&page=${encodeURIComponent(window.location.href)}`);
      }
    }
    const hasUnread = abwDetectWrikeInboxUnread();
    if (window.__abwLastInboxUnread !== hasUnread) {
      const wasUnset = typeof window.__abwLastInboxUnread === "undefined";
      window.__abwLastInboxUnread = hasUnread;
      if (!wasUnset || hasUnread) {
        abwEmitScheme(`abw-inbox://unread?hasUnread=${hasUnread ? "true" : "false"}`);
      }
    }
    if (
      !window.__abwNotificationBridgeInstalled &&
      /(^|\.)wrike\.com$/i.test(window.location.hostname || "")
    ) {
      window.__abwNotificationBridgeInstalled = true;
      const NativeNotification = window.Notification;
      class AbwWrikeNotification extends EventTarget {
        static permission = "granted";
        static requestPermission(cb) {
          if (typeof cb === "function") {
            try {
              cb("granted");
            } catch {}
          }
          return Promise.resolve("granted");
        }
        constructor(title, options = {}) {
          super();
          this.title = String(title || "Wrike").slice(0, 160);
          this.body = String(options?.body || "").slice(0, 320);
          this.tag = options?.tag || "";
          this.data = options?.data ?? null;
          this.onclick = null;
          this.onclose = null;
          this.onerror = null;
          this.onshow = null;
          const params = new URLSearchParams({
            title: this.title,
            body: this.body,
          });
          abwEmitScheme(`abw-notify://show?${params.toString()}`);
          window.setTimeout(() => {
            if (typeof this.onshow === "function") {
              try {
                this.onshow(new Event("show"));
              } catch {}
            }
          }, 0);
        }
        close() {}
      }
      try {
        Object.defineProperty(window, "Notification", {
          configurable: true,
          writable: true,
          value: AbwWrikeNotification,
        });
      } catch {
        if (NativeNotification) {
          window.Notification = AbwWrikeNotification;
        }
      }
    }
  };
  const abwScheduleTaskAndInbox = (delay = 80) => {
    if (abwAutoDownload || !abwIsWrikeHost() || document.hidden || abwTaskInboxTimer) return;
    abwTaskInboxTimer = window.setTimeout(() => {
      abwTaskInboxTimer = 0;
      abwReportTaskAndInbox(false);
    }, delay);
  };
  const abwScheduleThemeDetect = (delay = 80) => {
    if (abwAutoDownload || !abwIsWrikeHost() || document.hidden || abwThemeDetectTimer) return;
    abwThemeDetectTimer = window.setTimeout(() => {
      abwThemeDetectTimer = 0;
      abwReportWrikeTheme(false);
    }, delay);
  };
  window.__abwDetectWrikeTheme = (force = false) => abwReportWrikeTheme(Boolean(force));
  window.__abwOnWrikeWake = () => {
    abwHidePreviewLoading();
    if (!abwIsTopFrame || !abwIsWrikeHost() || abwAutoDownload || document.hidden) return;
    abwLastFullCornerSyncAt = 0;
    abwScheduleCornerSync();
    abwScheduleThemeDetect(80);
    if (abwWakeCornerTimer) window.clearTimeout(abwWakeCornerTimer);
    abwWakeCornerTimer = window.setTimeout(() => {
      abwWakeCornerTimer = 0;
      if (!document.hidden) abwScheduleCornerSync();
    }, 300);
  };
  let abwBackdropRafId = 0;
  const abwEnsureNeutralBackdropStyle = (targetRoot = document) => {
    const isShadow = typeof ShadowRoot === "function" && targetRoot instanceof ShadowRoot;
    const styleId = "abw-neutral-backdrop-style";
    if (isShadow ? targetRoot.getElementById?.(styleId) : document.getElementById(styleId)) return;
    const container = isShadow ? targetRoot : (document.head || document.documentElement);
    if (!container) return;
    const style = document.createElement("style");
    style.id = styleId;
    style.textContent = `
      dialog[data-abw-neutral-backdrop="1"]::backdrop {
        background-color: transparent !important;
        background-image: linear-gradient(
          to right,
          transparent 0 var(--abw-sidebar-right, 0px),
          rgba(0, 0, 0, var(--abw-backdrop-alpha, 0.42)) var(--abw-sidebar-right, 0px)
        ) !important;
        backdrop-filter: none !important;
        -webkit-backdrop-filter: none !important;
        clip-path: inset(0 0 0 var(--abw-sidebar-right, 0px)) !important;
      }
      [data-abw-neutral-backdrop="1"]:not(dialog) {
        background-color: transparent !important;
        background-image: linear-gradient(
          to right,
          transparent 0 var(--abw-sidebar-right, 0px),
          rgba(0, 0, 0, var(--abw-backdrop-alpha, 0.42)) var(--abw-sidebar-right, 0px)
        ) !important;
        backdrop-filter: none !important;
        -webkit-backdrop-filter: none !important;
      }
      [data-abw-neutral-backdrop="1"][data-abw-empty-scrim="1"]:not(dialog) {
        clip-path: inset(0 0 0 var(--abw-sidebar-right, 0px)) !important;
      }
    `;
    (container.appendChild ? container.appendChild(style) : container.append?.(style));
  };
  const abwDetectSidebarRightForBackdrop = (vw, vh) => {
    if (abwCornerObservedSidebar?.isConnected) {
      const rect = abwCornerObservedSidebar.getBoundingClientRect?.();
      if (rect && rect.right >= 44 && rect.right <= Math.min(440, vw * 0.48) && rect.height >= vh * 0.55) {
        abwCornerLastSidebarRight = Math.round(rect.right);
        return abwCornerLastSidebarRight;
      }
    }
    const maxW = Math.min(440, vw * 0.48);
    let bestRight = 0;
    for (const [px, py] of [[18, 24], [18, 140], [18, Math.round(vh * 0.45)], [56, 140]]) {
      const stack = document.elementsFromPoint?.(px, py) || [];
      for (const node of stack) {
        for (
          let cur = node;
          cur && cur instanceof Element && cur !== document.body && cur !== document.documentElement;
          cur = cur.parentElement
        ) {
          if (cur.id === "abw-wrike-corner" || cur.dataset?.abwNeutralBackdrop === "1") continue;
          if (cur.closest?.('[role="dialog"], [aria-modal="true"]')) continue;
          const rect = cur.getBoundingClientRect?.();
          if (!rect || rect.left > 16 || rect.top > 60 || rect.width < 44 || rect.width > maxW || rect.height < vh * 0.55) {
            continue;
          }
          const style = window.getComputedStyle?.(cur);
          if (!style || style.visibility === "hidden" || style.display === "none") continue;
          if (rect.right > bestRight) bestRight = Math.round(rect.right);
        }
      }
      if (bestRight > 0) break;
    }
    if (bestRight > 0) {
      abwCornerLastSidebarRight = bestRight;
    }
    return bestRight || abwCornerLastSidebarRight || 0;
  };
  const abwNeutralizeBackdropScrim = () => {
    if (abwAutoDownload || !abwIsWrikeHost() || !abwIsTopFrame || document.hidden || !document.body) {
      return;
    }
    const vw = window.innerWidth || document.documentElement?.clientWidth || 0;
    const vh = window.innerHeight || document.documentElement?.clientHeight || 0;
    if (vw < 300 || vh < 200) return;

    const parseScrimAlpha = (color, opacityFactor = 1) => {
      const match = String(color || "").match(
        /rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)(?:[\s,/]+([\d.]+%?))?\s*\)/i
      );
      if (!match) return null;
      let alpha = 1;
      if (match[4] !== undefined) {
        alpha = match[4].endsWith("%") ? parseFloat(match[4]) / 100 : Number(match[4]);
      }
      const effectiveAlpha = alpha * opacityFactor;
      if (!(effectiveAlpha > 0.05 && effectiveAlpha < 0.94)) return null;
      return opacityFactor < 0.94 && alpha >= 0.94 ? 1 : alpha;
    };

    const sidebarRightPx = `${abwDetectSidebarRightForBackdrop(vw, vh)}px`;
    const applyScrimNeutralStyle = (el, alpha, isDialog) => {
      const rootNode = el.getRootNode?.();
      abwEnsureNeutralBackdropStyle(rootNode);
      el.dataset.abwNeutralBackdrop = "1";
      el.style.setProperty("--abw-backdrop-alpha", String(alpha));
      el.style.setProperty("--abw-sidebar-right", sidebarRightPx);
      if (!isDialog) {
        const isEmpty = !el.childElementCount;
        if (isEmpty) el.dataset.abwEmptyScrim = "1";
        else delete el.dataset.abwEmptyScrim;
        if (typeof ShadowRoot === "function" && rootNode instanceof ShadowRoot) {
          el.style.setProperty("background-color", "transparent", "important");
          el.style.setProperty(
            "background-image",
            `linear-gradient(to right, transparent 0 ${sidebarRightPx}, rgba(0, 0, 0, ${alpha}) ${sidebarRightPx})`,
            "important"
          );
          el.style.setProperty("backdrop-filter", "none", "important");
          if (isEmpty) {
            el.style.setProperty("clip-path", `inset(0 0 0 ${sidebarRightPx})`, "important");
          }
        }
      }
    };

    const collectDeep = (selector) => {
      const found = [];
      const queue = [document];
      const seenRoots = new Set();
      while (queue.length) {
        const root = queue.shift();
        if (!root || seenRoots.has(root)) continue;
        seenRoots.add(root);
        root.querySelectorAll?.(selector)?.forEach((el) => found.push(el));
        root.querySelectorAll?.("*")?.forEach((el) => {
          if (el.shadowRoot) queue.push(el.shadowRoot);
        });
      }
      return found;
    };

    let applied = false;
    let activeScrimCount = 0;
    for (const dialogEl of collectDeep("dialog")) {
      const rect = dialogEl.getBoundingClientRect?.();
      if (!rect || rect.width <= 0 || rect.height <= 0) continue;
      if (dialogEl.dataset?.abwNeutralBackdrop === "1") {
        dialogEl.style.setProperty("--abw-sidebar-right", sidebarRightPx);
        activeScrimCount += 1;
        continue;
      }
      const backdropStyle = window.getComputedStyle?.(dialogEl, "::backdrop");
      const alpha = parseScrimAlpha(backdropStyle?.backgroundColor);
      if (alpha !== null) {
        applyScrimNeutralStyle(dialogEl, alpha, true);
        activeScrimCount += 1;
        applied = true;
      }
    }

    const overlayCandidates = new Set();
    for (const [px, py] of [[12, 12], [Math.max(12, vw - 12), 12], [12, Math.max(12, vh - 12)]]) {
      const stack = document.elementsFromPoint?.(px, py) || [];
      for (const el of stack) {
        if (el instanceof Element) {
          overlayCandidates.add(el);
          if (el.shadowRoot) {
            el.shadowRoot.elementsFromPoint?.(px, py)?.forEach((inner) => overlayCandidates.add(inner));
          }
        }
      }
    }
    for (const el of collectDeep('.cdk-overlay-backdrop, [class*="backdrop" i], [class*="dimmer" i], [class*="scrim" i], [class*="overlay" i]')) {
      overlayCandidates.add(el);
    }

    for (const el of overlayCandidates) {
      if (
        el === document.body ||
        el === document.documentElement ||
        el.id === "abw-wrike-corner" ||
        el.id === "abw-preview-loading-overlay"
      ) {
        continue;
      }
      if (el.matches?.('aside, nav, main, [role="main"], [class*="sidebar" i], [class*="workspace" i]')) {
        continue;
      }
      const rect = el.getBoundingClientRect?.();
      if (el.dataset?.abwNeutralBackdrop === "1") {
        el.style.setProperty("--abw-sidebar-right", sidebarRightPx);
        if (rect && rect.width >= vw * 0.85 && rect.height >= vh * 0.85) {
          const st = window.getComputedStyle?.(el);
          if (!st || (st.visibility !== "hidden" && st.display !== "none")) {
            activeScrimCount += 1;
          }
        }
        continue;
      }
      if (!rect || rect.left > 8 || rect.top > 8 || rect.width < vw * 0.85 || rect.height < vh * 0.85) {
        continue;
      }
      const style = window.getComputedStyle?.(el);
      if (!style || style.visibility === "hidden" || style.display === "none") continue;
      const isBackdropRole =
        style.position === "fixed" ||
        style.position === "absolute" ||
        el.matches?.('.cdk-overlay-backdrop, [class*="backdrop" i], [class*="dimmer" i], [class*="scrim" i]');
      if (!isBackdropRole) continue;
      const opacity = Number(style.opacity ?? 1);
      const alpha = parseScrimAlpha(style.backgroundColor, Number.isFinite(opacity) ? opacity : 1);
      if (alpha !== null) {
        applyScrimNeutralStyle(el, alpha, false);
        activeScrimCount += 1;
        applied = true;
      }
    }
    document.documentElement?.classList?.toggle("abw-modal-scrim-active", activeScrimCount > 0);
    if (applied) {
      abwScheduleCornerSync();
    }
  };
  const abwScheduleBackdropNeutralize = () => {
    if (abwAutoDownload || !abwIsWrikeHost() || !abwIsTopFrame || document.hidden || abwBackdropRafId) return;
    abwBackdropRafId = window.requestAnimationFrame(() => {
      abwBackdropRafId = 0;
      abwNeutralizeBackdropScrim();
    });
  };
  const abwEditableSelector = 'textarea, input[type="text"], [contenteditable="true"], [role="textbox"]';
  const abwPendingSpellNodes = new Set();
  const applySpellCheckToNode = (root) => {
    if (!root) return;
    if (root instanceof Element && root.matches?.(abwEditableSelector)) {
      if (root.spellcheck !== enabled) root.spellcheck = enabled;
    }
    if (root.childElementCount === 0) return;
    root.querySelectorAll?.(abwEditableSelector).forEach((element) => {
      if (element.spellcheck !== enabled) element.spellcheck = enabled;
    });
  };
  const apply = () => {
    applySpellCheckToNode(document);
    abwScheduleThemeDetect(450);
  };
  window.__abwSetSpellCheck = (nextEnabled) => {
    enabled = Boolean(nextEnabled);
    abwPendingSpellNodes.clear();
    apply();
  };
  const scheduleApply = (mutations) => {
    if (abwIsTopFrame && abwIsWrikeHost() && !abwAutoDownload && !document.hidden) {
      abwScheduleBackdropNeutralize();
      abwScheduleProofingSwitchSync();
      if (!document.getElementById("abw-wrike-corner")) {
        abwScheduleCornerSync();
      }
    }
    if (Array.isArray(mutations)) {
      for (const mutation of mutations) {
        if (!mutation.addedNodes) continue;
        for (const node of mutation.addedNodes) {
          if (node instanceof Element) {
            abwPendingSpellNodes.add(node);
          }
        }
      }
    }
    if (!abwPendingSpellNodes.size || abwSpellApplyTimer) return;
    abwSpellApplyTimer = window.setTimeout(() => {
      abwSpellApplyTimer = 0;
      for (const node of abwPendingSpellNodes) {
        if (!node.isConnected) continue;
        if (abwPendingSpellNodes.size > 1 && node.childElementCount > 0) {
          let ancestor = node.parentElement;
          while (ancestor && !abwPendingSpellNodes.has(ancestor)) ancestor = ancestor.parentElement;
          if (ancestor) continue;
        }
        applySpellCheckToNode(node);
      }
      abwPendingSpellNodes.clear();
    }, 150);
  };
  const findEditable = (element) => {
    const active = document.activeElement;
    for (let current = element; current; current = current.parentElement) {
      if (
        current instanceof HTMLTextAreaElement ||
        current instanceof HTMLInputElement ||
        current.isContentEditable ||
        current.getAttribute('role') === 'textbox'
      ) {
        return current;
      }
    }
    if (
      active instanceof HTMLTextAreaElement ||
      active instanceof HTMLInputElement ||
      active?.isContentEditable ||
      active?.getAttribute?.('role') === 'textbox'
    ) {
      return active;
    }
    return null;
  };
  const selectionIsActive = () => {
    const selection = window.getSelection();
    return Boolean(selection && !selection.isCollapsed && selection.toString().trim());
  };
  const selectedWord = () => {
    const selection = window.getSelection();
    const text = selection && !selection.isCollapsed ? selection.toString() : "";
    return (text.match(/[\p{L}\p{N}][\p{L}\p{N}'-]*/u) || [])[0] || "";
  };
  const wordFromText = (text, offset) => {
    if (!text) return "";
    let start = Math.max(0, Math.min(offset, text.length));
    let end = start;
    while (start > 0 && /[\p{L}\p{N}'-]/u.test(text[start - 1])) start -= 1;
    while (end < text.length && /[\p{L}\p{N}'-]/u.test(text[end])) end += 1;
    return text.slice(start, end);
  };
  const nearestTextWord = (root, event) => {
    if (!root) return "";
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let best = "";
    while (walker.nextNode()) {
      const node = walker.currentNode;
      const text = node.textContent || "";
      if (!/[\p{L}\p{N}]/u.test(text)) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      const rects = Array.from(range.getClientRects());
      range.detach?.();
      const rect = rects.find((candidate) =>
        event.clientX >= candidate.left - 6 &&
        event.clientX <= candidate.right + 6 &&
        event.clientY >= candidate.top - 6 &&
        event.clientY <= candidate.bottom + 6
      );
      if (!rect) continue;
      const ratio = rect.width > 0 ? (event.clientX - rect.left) / rect.width : 0;
      best = wordFromText(text, Math.round(Math.max(0, Math.min(1, ratio)) * text.length));
      if (best) break;
    }
    return best;
  };
  const wordFromPoint = (event, editable) => {
    const selected = selectedWord();
    if (selected) return selected;
    if (editable instanceof HTMLInputElement || editable instanceof HTMLTextAreaElement) {
      return wordFromText(editable.value || "", editable.selectionStart || 0);
    }
    const range =
      document.caretRangeFromPoint?.(event.clientX, event.clientY) ||
      (() => {
        const position = document.caretPositionFromPoint?.(event.clientX, event.clientY);
        if (!position) return null;
        const next = document.createRange();
        next.setStart(position.offsetNode, position.offset);
        return next;
      })();
    if (!range || !range.startContainer || range.startContainer.nodeType !== Node.TEXT_NODE) {
      return nearestTextWord(editable || event.target, event);
    }
    const text = range.startContainer.textContent || "";
    return wordFromText(text, range.startOffset) || nearestTextWord(editable || event.target, event);
  };
  const closeDictionaryMenu = () => {
    document.getElementById("abw-dictionary-menu")?.remove();
    document.getElementById("abw-link-menu")?.remove();
  };
  const abwResolveLinkUrl = (target) => {
    if (!(target instanceof Element)) return null;
    const currentAcc = (() => {
      try {
        return new URLSearchParams(window.location.search).get("acc") || "";
      } catch {
        return "";
      }
    })();
    const toTaskUrl = (rawId) => {
      if (!rawId || rawId === currentAcc) return null;
      return `${window.location.origin}/open.htm?id=${rawId}`;
    };
    const extractIdFromValue = (val) => {
      if (typeof val === "number" && Number.isInteger(val)) {
        const s = String(val);
        return s.length >= 7 && s.length <= 12 && s !== currentAcc ? s : null;
      }
      if (typeof val === "string") {
        const match = val.match(/(?:^|\D)(\d{7,12})(?:\D|$)/);
        if (match && match[1] !== currentAcc) return match[1];
      }
      return null;
    };
    const extractIdFromObject = (obj, depth = 0) => {
      if (!obj || typeof obj !== "object" || depth > 2) return null;
      const directKeys = ["taskId", "itemId", "entityId", "workItemId", "recordId", "rowId", "id"];
      for (const k of directKeys) {
        if (k in obj) {
          const found = extractIdFromValue(obj[k]);
          if (found) return found;
        }
      }
      const nestedKeys = ["task", "item", "entity", "record", "row", "data", "node", "model"];
      for (const k of nestedKeys) {
        if (obj[k] && typeof obj[k] === "object") {
          const found = extractIdFromObject(obj[k], depth + 1);
          if (found) return found;
        }
      }
      return null;
    };
    const resolveRawUrl = (raw) => {
      if (!raw || raw.startsWith("javascript:") || raw === "#") return null;
      try {
        const resolved = new URL(raw, window.location.href);
        if (resolved.protocol === "https:" || resolved.protocol === "http:") {
          return resolved.href;
        }
      } catch {}
      return null;
    };
    const link = target.closest("a[href], [data-href], [data-url]");
    if (link) {
      const resolved = resolveRawUrl(
        link.getAttribute("href") ||
        link.getAttribute("data-href") ||
        link.getAttribute("data-url") ||
        ""
      );
      if (resolved) return resolved;
    }
    for (let current = target, depth = 0; current && current instanceof Element && depth < 14; current = current.parentElement, depth += 1) {
      if (current === document.body || current === document.documentElement) break;
      const nestedLink = current.querySelector?.("a[href]");
      if (nestedLink) {
        const rect = current.getBoundingClientRect?.();
        if (rect && rect.height <= 160) {
          const resolved = resolveRawUrl(nestedLink.getAttribute("href") || "");
          if (resolved) return resolved;
        }
      }
      if (current.attributes) {
        for (let i = 0; i < current.attributes.length; i += 1) {
          const attr = current.attributes[i];
          if (!attr) continue;
          const val = (attr.value || "").trim();
          if (!val) continue;
          const urlMatch = val.match(/https?:\/\/[^\s"'<>]+wrike\.com\/(?:open|workspace)\.htm[^\s"'<>]*/i);
          if (urlMatch) return urlMatch[0];
          if (/(?:id|task|item|entity|row|key)/i.test(attr.name)) {
            const id = extractIdFromValue(val);
            if (id) return toTaskUrl(id);
          }
        }
      }
      try {
        const ownKeys = Object.keys(current);
        for (let i = 0; i < ownKeys.length; i += 1) {
          const key = ownKeys[i];
          if (key.startsWith("__reactProps$") || key.startsWith("__reactFiber$")) {
            const props = current[key];
            const found = extractIdFromObject(props) || extractIdFromObject(props?.memoizedProps);
            if (found) return toTaskUrl(found);
          } else if (key === "__ngContext__" && Array.isArray(current[key])) {
            const ctx = current[key];
            for (let j = 0; j < Math.min(ctx.length, 32); j += 1) {
              const entry = ctx[j];
              if (entry && typeof entry === "object" && !(entry instanceof Node)) {
                const found = extractIdFromObject(entry, 1);
                if (found) return toTaskUrl(found);
              }
            }
          } else if (/^(?:taskId|itemId|entityId|recordId|rowId)$/i.test(key)) {
            const found = extractIdFromValue(current[key]);
            if (found) return toTaskUrl(found);
          }
        }
      } catch {}
    }
    return null;
  };
  const abwIsDarkSurface = () => {
    try {
      const bg = window.getComputedStyle(document.body || document.documentElement).backgroundColor;
      const parsed = abwParseCssColor(bg);
      if (parsed) {
        const luma = 0.2126 * parsed.r + 0.7152 * parsed.g + 0.0722 * parsed.b;
        return luma < 128;
      }
    } catch {}
    return window.matchMedia?.("(prefers-color-scheme: dark)")?.matches || false;
  };
  const abwMenuPalette = () =>
    abwIsDarkSurface()
      ? {
          bg: "#1e2430",
          border: "#343e52",
          text: "#e6ecf7",
          hover: "#2a3344",
          sep: "#313b4f",
          shadow: "0 12px 32px rgba(0, 0, 0, .45)",
        }
      : {
          bg: "#fff",
          border: "#d6dce8",
          text: "#17233a",
          hover: "#f1f5fb",
          sep: "#e5ebf4",
          shadow: "0 12px 32px rgba(17, 29, 59, .18)",
        };
  const abwBuildMenuContainer = (id, event, widthGuess = 210, heightGuess = 210) => {
    const palette = abwMenuPalette();
    const menu = document.createElement("div");
    menu.id = id;
    menu.setAttribute("role", "menu");
    Object.assign(menu.style, {
      position: "fixed",
      left: `${Math.min(window.innerWidth - widthGuess, Math.max(8, event.clientX))}px`,
      top: `${Math.min(window.innerHeight - heightGuess, Math.max(8, event.clientY))}px`,
      zIndex: "2147483647",
      minWidth: "196px",
      padding: "6px",
      border: `1px solid ${palette.border}`,
      borderRadius: "8px",
      background: palette.bg,
      color: palette.text,
      boxShadow: palette.shadow,
      font: "13px Segoe UI, sans-serif",
      display: "flex",
      flexDirection: "column",
      gap: "2px",
    });
    const addMenuItem = (label, onClick, disabled = false) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.textContent = label;
      btn.disabled = disabled;
      Object.assign(btn.style, {
        textAlign: "left",
        padding: "7px 10px",
        border: "0",
        borderRadius: "6px",
        background: "transparent",
        color: palette.text,
        opacity: disabled ? "0.45" : "1",
        font: "13px Segoe UI, sans-serif",
        cursor: disabled ? "default" : "pointer",
      });
      if (!disabled) {
        btn.addEventListener("mouseenter", () => { btn.style.background = palette.hover; });
        btn.addEventListener("mouseleave", () => { btn.style.background = "transparent"; });
        btn.addEventListener("mousedown", (e) => e.preventDefault());
        btn.addEventListener("click", () => {
          closeDictionaryMenu();
          onClick();
        });
      }
      menu.append(btn);
    };
    const addSeparator = () => {
      const sep = document.createElement("div");
      Object.assign(sep.style, { height: "1px", background: palette.sep, margin: "4px 6px" });
      menu.append(sep);
    };
    return { menu, addMenuItem, addSeparator };
  };
  const showLinkContextMenu = (url, event) => {
    closeDictionaryMenu();
    const shareTarget = url || window.location.href;
    const { menu, addMenuItem, addSeparator } = abwBuildMenuContainer("abw-link-menu", event, 210, 210);
    if (url) {
      addMenuItem("Open in new tab", () => {
        abwEmitScheme(`abw-new-tab://open?url=${encodeURIComponent(url)}`);
      });
      addMenuItem("Copy link", () => {
        navigator.clipboard?.writeText(url).catch(() => undefined);
      });
      addSeparator();
    } else {
      addMenuItem("Back", () => window.history.back());
      addMenuItem("Refresh", () => window.location.reload());
      addSeparator();
      addMenuItem("Open current page in new tab", () => {
        abwEmitScheme(`abw-new-tab://open?url=${encodeURIComponent(window.location.href)}`);
      });
      addMenuItem("Copy link", () => {
        navigator.clipboard?.writeText(window.location.href).catch(() => undefined);
      });
      addSeparator();
    }
    addMenuItem("Share", () => {
      abwEmitScheme(`abw-share://open?url=${encodeURIComponent(shareTarget)}`);
    });
    document.body.append(menu);
    window.setTimeout(() => {
      document.addEventListener("click", closeDictionaryMenu, { once: true, capture: true });
      window.addEventListener("blur", closeDictionaryMenu, { once: true });
    }, 0);
  };
  const showDictionaryMenu = (word, event, editable) => {
    closeDictionaryMenu();
    const { menu, addMenuItem, addSeparator } = abwBuildMenuContainer("abw-dictionary-menu", event, 224, 190);
    const hasSelection = selectionIsActive();
    if (word) {
      addMenuItem(`Add "${word}" to dictionary`, () => {
        abwEmitScheme(`abw-dictionary://add?word=${encodeURIComponent(word)}`);
      });
      addSeparator();
    }
    addMenuItem("Cut", () => {
      editable?.focus?.();
      document.execCommand?.("cut");
    }, !hasSelection);
    addMenuItem("Copy", () => {
      const sel = window.getSelection()?.toString() || "";
      if (sel && navigator.clipboard?.writeText) {
        navigator.clipboard.writeText(sel).catch(() => document.execCommand?.("copy"));
      } else {
        document.execCommand?.("copy");
      }
    }, !hasSelection);
    addMenuItem("Paste", () => {
      editable?.focus?.();
      if (navigator.clipboard?.readText) {
        navigator.clipboard.readText().then((text) => {
          if (!text) return;
          if (editable instanceof HTMLInputElement || editable instanceof HTMLTextAreaElement) {
            const startPos = editable.selectionStart ?? editable.value.length;
            const endPos = editable.selectionEnd ?? editable.value.length;
            editable.setRangeText(text, startPos, endPos, "end");
            editable.dispatchEvent(new Event("input", { bubbles: true }));
          } else {
            document.execCommand?.("insertText", false, text);
          }
        }).catch(() => document.execCommand?.("paste"));
      } else {
        document.execCommand?.("paste");
      }
    });
    document.body.append(menu);
    window.setTimeout(() => {
      document.addEventListener("click", closeDictionaryMenu, { once: true, capture: true });
      window.addEventListener("blur", closeDictionaryMenu, { once: true });
    }, 0);
  };
  const keepWrikeEditorToolsVisible = (event) => {
    const editable = findEditable(event.target);
    if (!editable) {
      closeDictionaryMenu();
      return;
    }
    const word = wordFromPoint(event, editable);
    if (word || selectionIsActive()) {
      event.preventDefault();
      showDictionaryMenu(word, event, editable);
    }
  };
  const handleLinkContextMenu = (event) => {
    if (
      window.__abwCustomContextMenuEnabled === false ||
      event.defaultPrevented ||
      findEditable(event.target)
    ) {
      return;
    }
    const linkUrl = abwResolveLinkUrl(event.target);
    event.preventDefault();
    showLinkContextMenu(linkUrl, event);
  };
  const abwSupportedFileName = /[^\r\n]{1,180}[.](pdf|docx|doc|xlsx|xlsm|xlsb|xls|ods|csv|tsv|rtf|txt|png|jpeg|jpg|gif|webp|bmp|svg)(?![a-z0-9])/i;
  const abwImageFileName = /[.](png|jpg|jpeg|gif|webp|bmp|svg)$/i;
  const abwShouldUseNativeImageViewer = (fileName) =>
    window.__abwUseNativeWrikeImageViewer !== false && abwImageFileName.test(String(fileName || "").trim());
  const abwDownloadWord = /download/i;
  const abwIsVisible = (element) => {
    if (!(element instanceof Element)) return false;
    const rect = element.getBoundingClientRect();
    const style = window.getComputedStyle(element);
    return rect.width > 0 && rect.height > 0 && style.visibility !== "hidden" && style.display !== "none";
  };
  const abwControlLabel = (element) =>
    [
      element?.getAttribute?.("aria-label"),
      element?.getAttribute?.("title"),
      element?.getAttribute?.("data-tooltip"),
      element?.getAttribute?.("data-testid"),
      element?.textContent
    ].filter(Boolean).join(" ").trim();
  const abwLooksLikeDownloadUrl = (value) => {
    let text = String(value || "");
    try { text = decodeURIComponent(text); } catch {}
    return /download|attachment|filename|disposition/i.test(text) || abwSupportedFileName.test(text);
  };
  const abwFindSupportedFileName = (element) => {
    const collectSpacedText = (node) => {
      if (!(node instanceof Element)) return "";
      const chunks = [];
      const walk = (cur) => {
        if (!cur) return;
        if (cur.nodeType === 3) {
          const v = String(cur.nodeValue || "").trim();
          if (v) chunks.push(v);
          return;
        }
        if (cur.shadowRoot) walk(cur.shadowRoot);
        const kids = cur.childNodes?.length ? cur.childNodes : cur.children;
        if (kids?.length) {
          for (const ch of kids) walk(ch);
        } else if (cur.textContent) {
          const v = String(cur.textContent).trim();
          if (v) chunks.push(v);
        }
      };
      walk(node);
      return chunks.join(" ").replace(/\s+/g, " ").trim();
    };
    const matchInText = (raw) => {
      const text = String(raw || "").trim();
      if (!text || text.length > 600) return "";
      const match = text.match(abwSupportedFileName);
      return match ? match[0].trim() : "";
    };
    const extractFromNode = (node) => {
      if (!(node instanceof Element)) return "";
      const namedChild = node.querySelector?.(
        'wrike-attachments-filename, .icon-thumbnail__name, .proofing-header__file-name, [class*="filename" i], [class*="file-name" i]'
      );
      if (namedChild) {
        const direct = matchInText(collectSpacedText(namedChild) || namedChild.textContent);
        if (direct) return direct;
      }
      for (const attr of ["title", "aria-label", "data-tooltip", "alt"]) {
        const hit = matchInText(node.getAttribute?.(attr));
        if (hit) return hit;
      }
      if (typeof node.querySelectorAll === "function") {
        for (const tagged of node.querySelectorAll("[title], [aria-label], [data-tooltip], [alt]")) {
          for (const attr of ["title", "aria-label", "data-tooltip", "alt"]) {
            const hit = matchInText(tagged.getAttribute?.(attr));
            if (hit) return hit;
          }
        }
      }
      return matchInText(collectSpacedText(node)) || matchInText(node.textContent);
    };
    const containerBoundary =
      'wrike-attachments-common-list, [data-application="common-attachments-list"], attachments, comment-card, updates-card';
    for (
      let current = element;
      current && current !== document.body;
      current = current.parentElement || current.getRootNode?.()?.host || null
    ) {
      if (current.matches?.(containerBoundary)) {
        break;
      }
      const hit = extractFromNode(current);
      if (hit) return hit;
    }
    return "";
  };
  const abwNormalizeFileName = (value) =>
    String(value || "").trim().replace(/\s+/g, " ").toLocaleLowerCase();
  const abwProofingViewerSelector =
    'wrike-proofing-app, proofing-viewer, [data-application="proofing-dialog-content"]';
  const abwDismissPreviewOverlay = (root) => {
    if (!(root instanceof Element)) return;
    const closeBtn = root.querySelector('button[data-application="proofing-header-close"]');
    if (closeBtn && abwIsVisible(closeBtn)) {
      closeBtn.click();
    }
  };
  let abwPreviewDownloadTimer = 0;
  let abwPreviewDownloadRequest = 0;
  let abwExpectingDownloadUntil = 0;
  let abwPreviewLoadingTimer = 0;
  const abwHidePreviewLoading = () => {
    window.clearTimeout(abwPreviewLoadingTimer);
    abwPreviewLoadingTimer = 0;
    const existing = document.getElementById("abw-preview-loading-overlay");
    if (existing) existing.remove();
  };
  window.__abwHidePreviewLoading = abwHidePreviewLoading;
  const abwShowPreviewLoading = (fileName = "") => {
    if (!document.body || abwAutoDownload) return;
    if (!document.getElementById("abw-preview-loading-style")) {
      const style = document.createElement("style");
      style.id = "abw-preview-loading-style";
      style.textContent = `
        @keyframes abw-preview-spin { to { transform: rotate(360deg); } }
        #abw-preview-loading-overlay {
          position: fixed;
          inset: 0;
          z-index: 2147483646;
          display: flex;
          align-items: center;
          justify-content: center;
          background: rgba(15, 23, 42, 0.36);
          backdrop-filter: blur(2px);
          animation: abw-preview-fade 140ms ease forwards;
        }
        @keyframes abw-preview-fade { from { opacity: 0; } to { opacity: 1; } }
        .abw-preview-loading-toast {
          display: flex;
          align-items: center;
          gap: 12px;
          max-width: min(520px, calc(100vw - 48px));
          padding: 13px 18px;
          border-radius: 10px;
          background: #ffffff;
          color: #13223c;
          border: 1px solid #d8e1ef;
          box-shadow: 0 14px 36px rgba(15, 23, 42, 0.22);
          font: 600 13.5px/1.35 system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
        }
        .abw-preview-loading-spinner {
          width: 18px;
          height: 18px;
          flex: none;
          box-sizing: border-box;
          border: 2.5px solid #d9e2f1;
          border-top-color: #315de8;
          border-radius: 50%;
          animation: abw-preview-spin 700ms linear infinite;
        }
        .abw-preview-loading-meta {
          min-width: 0;
        }
        .abw-preview-loading-name {
          font-size: 12px;
          font-weight: 500;
          color: #596981;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }
      `;
      (document.head || document.documentElement).append(style);
    }
    abwHidePreviewLoading();
    const overlay = document.createElement("div");
    overlay.id = "abw-preview-loading-overlay";
    const toast = document.createElement("div");
    toast.className = "abw-preview-loading-toast";
    const spinner = document.createElement("span");
    spinner.className = "abw-preview-loading-spinner";
    const meta = document.createElement("div");
    meta.className = "abw-preview-loading-meta";
    const title = document.createElement("div");
    title.textContent = "File Preview Loading…";
    meta.append(title);
    if (fileName) {
      const sub = document.createElement("div");
      sub.className = "abw-preview-loading-name";
      sub.textContent = fileName;
      meta.append(sub);
    }
    toast.append(spinner, meta);
    overlay.append(toast);
    document.body.append(overlay);
    abwPreviewLoadingTimer = window.setTimeout(abwHidePreviewLoading, 15000);
  };
  if (!window.__abwPreviewLoadingListeners) {
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) abwHidePreviewLoading();
    });
    window.addEventListener("pagehide", abwHidePreviewLoading);
    window.__abwPreviewLoadingListeners = true;
  }
  let abwPreviewIntentMarkedUntil = 0;
  const abwSendPreviewIntent = (action) => {
    if (abwAutoDownload || !abwIsWrikeHost()) return;
    const url = `abw-preview-intent://${action}`;
    if (document.readyState && document.readyState !== "complete") {
      if (typeof abwEmitScheme === "function") {
        abwEmitScheme(url);
      }
      return;
    }
    window.location.href = url;
  };
  const abwMarkPreviewIntent = () => {
    abwPreviewIntentMarkedUntil = Date.now() + 3000;
    abwSendPreviewIntent("mark");
  };
  const abwClearPreviewIntent = () => {
    if (Date.now() > abwPreviewIntentMarkedUntil) return;
    abwPreviewIntentMarkedUntil = 0;
    abwSendPreviewIntent("clear");
  };
  const abwCancelQueuedPreviewDownload = () => {
    window.clearInterval(abwPreviewDownloadTimer);
    abwPreviewDownloadRequest += 1;
    abwHidePreviewLoading();
  };
  const abwQueuePreviewDownload = (fileName = "") => {
    window.clearInterval(abwPreviewDownloadTimer);
    abwShowPreviewLoading(fileName);
    const request = ++abwPreviewDownloadRequest;
    const expectedFileName = abwNormalizeFileName(fileName);
    const previousDialogs = new Map(
      Array.from(document.querySelectorAll(abwProofingViewerSelector))
        .filter(abwIsVisible)
        .map((root) => [root, abwNormalizeFileName(root.textContent)])
    );
    let attempts = 0;
    abwPreviewDownloadTimer = window.setInterval(() => {
      if (request !== abwPreviewDownloadRequest) {
        window.clearInterval(abwPreviewDownloadTimer);
        return;
      }
      attempts += 1;
      const roots = Array.from(document.querySelectorAll(abwProofingViewerSelector))
        .filter(abwIsVisible)
        .reverse();
      if (abwAutoDownload) roots.push(document);
      for (const root of roots) {
        const rootText = abwNormalizeFileName(root.textContent);
        const matchesExpectedFile = expectedFileName && rootText.includes(expectedFileName);
        const isNewOrChangedDialog =
          !previousDialogs.has(root) || previousDialogs.get(root) !== rootText;
        if (expectedFileName && !matchesExpectedFile && !isNewOrChangedDialog) {
          continue;
        }
        const download = Array.from(root.querySelectorAll('button, a, [role="button"], [role="link"]'))
          .find((control) => {
            if (!abwIsVisible(control)) {
              return false;
            }
            return (
              abwDownloadWord.test(abwControlLabel(control)) ||
              control.hasAttribute("download") ||
              abwLooksLikeDownloadUrl(control.getAttribute("href"))
            );
          });
        if (download) {
          window.clearInterval(abwPreviewDownloadTimer);
          abwExpectingDownloadUntil = Date.now() + 5000;
          if (root !== document) {
            abwMarkPreviewIntent();
          }
          window.setTimeout(() => {
            const downloadLink = download.closest("a") || (download.tagName === "A" ? download : null);
            if (downloadLink) {
              downloadLink.removeAttribute("target");
              downloadLink.setAttribute("download", "");
            }
            download.click();
            if (root !== document) {
              window.setTimeout(() => abwDismissPreviewOverlay(root), 150);
            }
          }, 0);
          return;
        }
      }
      if (attempts >= 120) {
        window.clearInterval(abwPreviewDownloadTimer);
        abwHidePreviewLoading();
      }
    }, 50);
  };
  const abwFindAttachmentDownloadControl = (attachmentItem) => {
    if (!(attachmentItem instanceof Element)) return null;
    const isUsable = (el) =>
      el instanceof Element &&
      !el.disabled &&
      el.getAttribute("aria-disabled") !== "true" &&
      abwIsVisible(el);
    const direct =
      attachmentItem.querySelector(
        'button[data-application="attachment-list-item-download"], a[data-application="attachment-list-item-download"]'
      ) ||
      attachmentItem
        .querySelector('[data-application="attachment-list-item-download"]')
        ?.querySelector('button, a, [role="button"], [role="link"]');
    if (isUsable(direct)) return direct;
    const inlineFallback = Array.from(
      attachmentItem.querySelectorAll('button, a, [role="button"], [role="link"]')
    ).find(
      (control) =>
        isUsable(control) &&
        (abwDownloadWord.test(abwControlLabel(control)) ||
          control.hasAttribute("download") ||
          abwLooksLikeDownloadUrl(control.getAttribute("href")))
    );
    if (inlineFallback) return inlineFallback;
    const listRoot = attachmentItem.closest(
      'wrike-attachments-common-list, [data-application="common-attachments-list"]'
    );
    if (listRoot) {
      const checkedSelector =
        'input[type="checkbox"]:checked, wrike-checkbox-v2[aria-checked="true"], [role="checkbox"][aria-checked="true"]';
      const itemChecked = Boolean(attachmentItem.querySelector(checkedSelector));
      const allChecked = listRoot.querySelectorAll(checkedSelector);
      if (itemChecked && allChecked.length === 1) {
        const bulkDownload = Array.from(
          listRoot.querySelectorAll('button, a, [role="button"], [role="link"]')
        ).find(
          (control) =>
            !control.closest('wrike-attachments-list-item, wrike-attachments-list-item-wrapper') &&
            isUsable(control) &&
            (abwDownloadWord.test(abwControlLabel(control)) ||
              control.hasAttribute("download") ||
              abwLooksLikeDownloadUrl(control.getAttribute("href")))
        );
        if (bulkDownload) return bulkDownload;
      }
    }
    return null;
  };
  const abwNotForApprovalPattern = /\bnot\s+for\s+approval\b/i;
  const abwForApprovalHeaderPattern = /\b(?:files?\s+for\s+approval|for\s+approval|approval)\b/i;
  const abwRowApprovalPattern = /\b(?:pending\s+approval|for\s+approval|changes\s+required|approved)\b/i;
  const abwIsApprovalAttachment = (attachmentItem, target = null) => {
    if (
      target instanceof Element &&
      target.closest?.('[data-application*="approval" i], [class*="approval" i]') &&
      !abwNotForApprovalPattern.test(target.textContent || "")
    ) {
      return true;
    }
    if (!(attachmentItem instanceof Element)) return false;

    const itemText = String(attachmentItem.textContent || "").replace(/\s+/g, " ").trim();
    if (!abwNotForApprovalPattern.test(itemText) && abwRowApprovalPattern.test(itemText)) {
      return true;
    }
    if (attachmentItem.querySelector?.('[data-application*="approval" i], [class*="approval" i]')) {
      return true;
    }

    const listRoot = attachmentItem.closest?.(
      'wrike-attachments-common-list, [data-application="common-attachments-list"]'
    );
    if (!listRoot) {
      return false;
    }
    let current = attachmentItem;
    while (current && current !== document.body) {
      for (let prev = current.previousElementSibling; prev; prev = prev.previousElementSibling) {
        if (prev.matches?.('wrike-attachments-list-item, wrike-attachments-list-item-wrapper')) {
          continue;
        }
        const prevText = String(prev.textContent || "").replace(/\s+/g, " ").trim();
        if (!prevText || prevText.length > 160) continue;
        if (abwNotForApprovalPattern.test(prevText)) {
          return false;
        }
        if (
          !abwSupportedFileName.test(prevText) &&
          !abwFindSupportedFileName(prev) &&
          abwForApprovalHeaderPattern.test(prevText)
        ) {
          return true;
        }
      }
      if (current === listRoot) break;
      const parent = current.parentElement;
      if (!parent || parent === document.body) break;
      if (
        parent.matches?.('[data-application*="approval" i], [class*="approval" i]') &&
        !abwNotForApprovalPattern.test(String(parent.textContent || "").slice(0, 120))
      ) {
        return true;
      }
      current = parent;
    }
    return false;
  };
  const abwTriggerDownloadForPreview = (control, fileName = "") => {
    abwShowPreviewLoading(fileName);
    abwExpectingDownloadUntil = Date.now() + 5000;
    abwMarkPreviewIntent();
    window.setTimeout(() => {
      const downloadLink = control.closest("a") || (control.tagName === "A" ? control : null);
      if (downloadLink) {
        downloadLink.removeAttribute("target");
        downloadLink.setAttribute("download", "");
      }
      control.click();
    }, 0);
  };
  const abwFindProofingDownloadControl = (root) => {
    if (!(root instanceof Element || root === document)) return null;
    return Array.from(root.querySelectorAll('button, a, [role="button"], [role="link"]')).find(
      (control) => {
        if (!abwIsVisible(control) || control.id === "abw-proofing-switch-btn") {
          return false;
        }
        return (
          abwDownloadWord.test(abwControlLabel(control)) ||
          control.hasAttribute("download") ||
          abwLooksLikeDownloadUrl(control.getAttribute("href"))
        );
      }
    );
  };
  let abwProofingRafId = 0;
  const abwSyncProofingSwitchButton = () => {
    if (abwAutoDownload || !abwIsWrikeHost() || !abwIsTopFrame || document.hidden || !document.body) {
      document.getElementById("abw-proofing-switch-btn")?.remove();
      return;
    }
    const btnId = "abw-proofing-switch-btn";
    const activeRoot = Array.from(document.querySelectorAll(abwProofingViewerSelector))
      .filter(abwIsVisible)
      .reverse()[0];
    if (!activeRoot) {
      document.getElementById(btnId)?.remove();
      return;
    }
    const headerRoot = activeRoot.querySelector?.('.proofing-viewer__header, header') || activeRoot;
    const headerName =
      activeRoot.querySelector?.('.proofing-header__file-name')?.textContent?.trim() || "";
    const headerSlice = String(headerRoot.textContent || "").slice(0, 800);
    const matchedFileName =
      headerName.match(abwSupportedFileName)?.[0]?.trim() ||
      abwFindSupportedFileName(headerRoot) ||
      headerSlice.match(abwSupportedFileName)?.[0]?.trim() ||
      "";
    const downloadCtrl = abwFindProofingDownloadControl(activeRoot);
    if (!matchedFileName || !downloadCtrl) {
      document.getElementById(btnId)?.remove();
      return;
    }
    if (!document.getElementById("abw-proofing-switch-style")) {
      const style = document.createElement("style");
      style.id = "abw-proofing-switch-style";
      style.textContent = `
        #${btnId} {
          position: fixed;
          z-index: 2147483646;
          display: inline-flex;
          align-items: center;
          gap: 6px;
          padding: 4px 10px;
          border-radius: 6px;
          border: 1px solid rgba(255, 255, 255, 0.24);
          background: rgba(255, 255, 255, 0.12);
          color: #f4f7fb;
          font: 500 12px/1.25 system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
          cursor: pointer;
          white-space: nowrap;
          transition: background-color 140ms ease, border-color 140ms ease, transform 140ms ease;
        }
        #${btnId}:hover {
          background: rgba(255, 255, 255, 0.22);
          border-color: rgba(255, 255, 255, 0.45);
          transform: translateY(-1px);
        }
        #${btnId}:active { transform: translateY(0); }
        @media (prefers-reduced-motion: reduce) {
          #${btnId} { transition: none; }
          #${btnId}:hover { transform: none; }
        }
      `;
      (document.head || document.documentElement)?.append(style);
    }
    let btn = document.getElementById(btnId);
    if (!btn) {
      btn = document.createElement("button");
      btn.id = btnId;
      btn.type = "button";
      btn.textContent = "ABW Preview";
      btn.title = "Switch to ABW File Previewer";
      btn.setAttribute("aria-label", "Switch to ABW File Previewer");
      btn.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        const currentRoot = Array.from(document.querySelectorAll(abwProofingViewerSelector))
          .filter(abwIsVisible)
          .reverse()[0];
        const currentDownload = currentRoot ? abwFindProofingDownloadControl(currentRoot) : null;
        if (!currentDownload) return;
        const currentHeader =
          currentRoot.querySelector?.('.proofing-viewer__header, header') || currentRoot;
        const currentHeaderName =
          currentRoot.querySelector?.('.proofing-header__file-name')?.textContent?.trim() || "";
        const currentName =
          currentHeaderName.match(abwSupportedFileName)?.[0]?.trim() ||
          abwFindSupportedFileName(currentHeader) ||
          String(currentRoot.textContent || "").slice(0, 800).match(abwSupportedFileName)?.[0]?.trim() ||
          "";
        abwCancelQueuedPreviewDownload();
        abwTriggerDownloadForPreview(currentDownload, currentName);
      });
    }
    const vw = window.innerWidth || document.documentElement?.clientWidth || 1200;
    const closeBtn = activeRoot.querySelector('button[data-application="proofing-header-close"]');
    const closeRect = closeBtn && abwIsVisible(closeBtn) ? closeBtn.getBoundingClientRect() : null;
    const dlRect = downloadCtrl.getBoundingClientRect();
    let topPx = 14;
    let rightPx = 260;
    if (closeRect) {
      topPx = Math.max(6, Math.round(closeRect.top + (closeRect.height - 26) / 2));
      const headerButtons = Array.from(activeRoot.querySelectorAll('button, [role="button"], a'))
        .filter((el) => el !== btn && abwIsVisible(el))
        .map((el) => el.getBoundingClientRect())
        .filter(
          (r) =>
            Math.abs(r.top - closeRect.top) < 20 &&
            r.right <= closeRect.left + 4 &&
            closeRect.left - r.left < 440
        )
        .sort((a, b) => a.left - b.left);
      const anchorLeft = headerButtons.length ? headerButtons[0].left : closeRect.left;
      rightPx = Math.max(12, Math.round(vw - anchorLeft + 12));
    } else if (dlRect && dlRect.top < 120 && dlRect.left > vw * 0.4) {
      topPx = Math.max(6, Math.round(dlRect.top + (dlRect.height - 26) / 2));
      rightPx = Math.max(12, Math.round(vw - dlRect.left + 12));
    }
    btn.style.top = `${topPx}px`;
    btn.style.right = `${rightPx}px`;
    if (btn.parentElement !== document.body) {
      document.body.append(btn);
    }
  };
  const abwScheduleProofingSwitchSync = () => {
    if (abwAutoDownload || !abwIsWrikeHost() || !abwIsTopFrame || document.hidden || abwProofingRafId) {
      return;
    }
    abwProofingRafId = window.requestAnimationFrame(() => {
      abwProofingRafId = 0;
      abwSyncProofingSwitchButton();
    });
  };
  const abwEventPathElements = (event) => {
    const path = typeof event?.composedPath === "function" ? event.composedPath() : [];
    const elements = path.filter((node) => node instanceof Element);
    if (!elements.length && event?.target instanceof Element) {
      for (let current = event.target; current; current = current.parentElement) {
        elements.push(current);
      }
    }
    return elements;
  };
  const abwFindInPath = (elements, selector) => {
    for (const el of elements) {
      if (el.matches?.(selector)) return el;
    }
    for (const el of elements) {
      const closest = el.closest?.(selector);
      if (closest) return closest;
    }
    return null;
  };
  const abwMenuContainerSelector =
    '[role="menu"], [role="menuitem"], [role="menuitemcheckbox"], [role="menuitemradio"], [role="listbox"], wrike-menu, wrike-dropdown-menu, [class*="context-menu" i], [class*="dropdown-menu" i]';
  const abwActionAttrSelector =
    '[aria-haspopup], [data-application*="more" i], [data-application*="menu" i], [data-application*="action" i], [data-application*="edit" i], [data-application*="delete" i], [data-application*="remove" i], [data-application*="upload" i], [data-application*="rename" i]';
  const abwNonPreviewActionLabelPattern =
    /^(?:\.{2,3}|…|⋯|⋮)$|\b(?:more\s*options?|more\s*actions?|options|actions|menu|edit|delete|remove|upload(?:\s+new\s+version)?|rename|approve|reject)\b/i;
  const abwControlActionMetadata = (control) =>
    [
      control?.getAttribute?.("aria-label"),
      control?.getAttribute?.("title"),
      control?.getAttribute?.("data-tooltip"),
      control?.getAttribute?.("data-testid"),
      control?.getAttribute?.("data-application"),
    ]
      .filter(Boolean)
      .join(" ")
      .trim();
  const abwIsExplicitDownloadClick = (elements, target, control, inMenuContainer, attachmentItem) => {
    if (abwFindInPath(elements, '[data-application="attachment-list-item-download"]')) {
      return { isDownload: true, link: target.closest?.("a") || control?.closest?.("a") || control?.querySelector?.("a") || null };
    }
    if (inMenuContainer) {
      const menuItem =
        abwFindInPath(
          elements,
          '[role="menuitem"], [role="menuitemcheckbox"], [role="menuitemradio"], a, button, [role="button"]'
        ) || target;
      const menuLabel = abwControlLabel(menuItem);
      const menuLink = menuItem?.closest?.("a") || menuItem?.querySelector?.("a") || null;
      return {
        isDownload: menuLabel.length <= 120 && /\bdownload\b/i.test(menuLabel),
        link: menuLink,
      };
    }
    const candidate = control;
    if (!candidate) {
      return { isDownload: false, link: null };
    }
    const label = abwControlLabel(candidate);
    const link = candidate.closest?.("a") || candidate.querySelector?.("a") || null;
    const ownMeta = abwControlActionMetadata(candidate);
    const hasDownloadAttr = candidate.hasAttribute?.("download") || link?.hasAttribute?.("download");
    const hasExplicitDownloadLabel =
      /\bdownload\b/i.test(ownMeta) ||
      (candidate !== attachmentItem && !abwSupportedFileName.test(label) && abwDownloadWord.test(label));
    if (hasDownloadAttr || hasExplicitDownloadLabel) {
      return { isDownload: true, link };
    }
    if (!attachmentItem && link && abwLooksLikeDownloadUrl(link.getAttribute?.("href") || link.href)) {
      return { isDownload: true, link };
    }
    return { isDownload: false, link };
  };
  const abwIsNonPreviewActionClick = (elements, target, control, inMenuContainer, attachmentItem) => {
    if (inMenuContainer) {
      return true;
    }
    for (const el of elements) {
      if (el === attachmentItem) break;
      if (el.matches?.(abwActionAttrSelector)) {
        return true;
      }
      if (el === control) break;
    }
    if (!control || control === attachmentItem) {
      return false;
    }
    const combinedLabel = [abwControlLabel(control), target !== control ? abwControlLabel(target) : ""]
      .filter(Boolean)
      .join(" ")
      .trim();
    if (!abwSupportedFileName.test(combinedLabel) && abwNonPreviewActionLabelPattern.test(combinedLabel)) {
      return true;
    }
    const controlText = (control.textContent || "").trim();
    const isIconOnlyActionButton =
      (control.tagName === "BUTTON" || control.getAttribute?.("role") === "button") &&
      !controlText &&
      !abwSupportedFileName.test(combinedLabel) &&
      !control.querySelector?.("img, wrike-attachments-filename");
    return Boolean(isIconOnlyActionButton);
  };
  const abwKeepDownloadsInWebview = (event) => {
    if (!event.isTrusted) return;
    abwScheduleThemeDetect(220);
    const elements = abwEventPathElements(event);
    const target = elements[0] || (event.target instanceof Element ? event.target : null);
    if (!target) return;
    if (target.id === "abw-proofing-switch-btn" || abwFindInPath(elements, "#abw-proofing-switch-btn")) {
      return;
    }
    if (
      abwFindInPath(
        elements,
        '[data-application="file-list-expander"], wrike-checkbox-v2, input[type="checkbox"], [role="checkbox"]'
      )
    ) {
      abwCancelQueuedPreviewDownload();
      return;
    }
    const attachmentItem = abwFindInPath(
      elements,
      "wrike-attachments-list-item, wrike-attachments-list-item-wrapper, icon-thumbnail, attachment-panel"
    );
    const control = abwFindInPath(
      elements,
      'a, button, [role="button"], [role="link"], [role="menuitem"], [role="menuitemcheckbox"], [role="menuitemradio"]'
    );
    const inMenuContainer = Boolean(abwFindInPath(elements, abwMenuContainerSelector));
    const downloadMatch = abwIsExplicitDownloadClick(
      elements,
      target,
      control,
      inMenuContainer,
      attachmentItem
    );
    if (downloadMatch.isDownload) {
      abwCancelQueuedPreviewDownload();
      if (typeof abwClearPreviewIntent === "function") {
        abwClearPreviewIntent();
      }
      abwExpectingDownloadUntil = Date.now() + 5000;
      if (downloadMatch.link) {
        downloadMatch.link.removeAttribute("target");
        const href = (downloadMatch.link.getAttribute?.("href") || "").trim();
        if (href && href !== "#" && !/^javascript:/i.test(href)) {
          downloadMatch.link.setAttribute("download", "");
        }
      }
      return;
    }
    if (abwIsNonPreviewActionClick(elements, target, control, inMenuContainer, attachmentItem)) {
      abwCancelQueuedPreviewDownload();
      return;
    }
    if (attachmentItem) {
      const nameEl = attachmentItem.querySelector?.(
        'wrike-attachments-filename, .icon-thumbnail__name, [class*="filename" i], [class*="file-name" i]'
      );
      const rawName = (nameEl?.textContent || "").trim();
      const matchedName = rawName.match(abwSupportedFileName)?.[0]?.trim() || abwFindSupportedFileName(attachmentItem);
      if (matchedName) {
        if (abwShouldUseNativeImageViewer(matchedName) || abwIsApprovalAttachment(attachmentItem, target)) {
          abwCancelQueuedPreviewDownload();
          return;
        }
        const inlineDownload = abwFindAttachmentDownloadControl(attachmentItem);
        if (inlineDownload) {
          event.preventDefault();
          event.stopPropagation();
          event.stopImmediatePropagation();
          abwCancelQueuedPreviewDownload();
          abwTriggerDownloadForPreview(inlineDownload, matchedName);
        } else {
          abwQueuePreviewDownload(matchedName);
        }
      } else {
        abwCancelQueuedPreviewDownload();
      }
      return;
    }
    if (!control) return;
    if (abwFindInPath(elements, abwProofingViewerSelector)) {
      abwCancelQueuedPreviewDownload();
      return;
    }
    if (abwIsApprovalAttachment(attachmentItem, target)) {
      abwCancelQueuedPreviewDownload();
      return;
    }
    const fileName = abwFindSupportedFileName(target) || abwFindSupportedFileName(control);
    if (fileName && !abwShouldUseNativeImageViewer(fileName)) {
      abwQueuePreviewDownload(fileName);
    } else {
      abwCancelQueuedPreviewDownload();
    }
  };
  const abwPatchWindowOpen = () => {
    if (window.__abwNativeOpen) return;
    window.__abwNativeOpen = window.open.bind(window);
    window.open = (url, target, features) => {
      const rawUrl = typeof url === "string" ? url.trim() : url ? String(url).trim() : "";
      if (
        rawUrl &&
        !/^about:/i.test(rawUrl) &&
        (Date.now() < abwExpectingDownloadUntil || abwLooksLikeDownloadUrl(rawUrl))
      ) {
        abwExpectingDownloadUntil = 0;
        const link = document.createElement("a");
        link.href = rawUrl;
        link.download = "";
        link.style.display = "none";
        document.body.append(link);
        link.click();
        link.remove();
        return null;
      }
      return window.__abwNativeOpen(url, target, features);
    };
  };
  const abwSendShortcut = (action, index = null) => {
    const query = index !== null ? `&index=${index}` : "";
    const url = `abw-shortcut://trigger?action=${encodeURIComponent(action)}${query}`;
    if (typeof abwEmitScheme === "function") {
      abwEmitScheme(url);
    } else {
      window.location.href = url;
    }
  };
  const abwHandleKeyboardShortcuts = (event) => {
    if (event.isComposing || event.metaKey || event.altKey || !event.ctrlKey) {
      return;
    }
    const key = event.key.toLowerCase();
    if (key === "t" && event.shiftKey) {
      event.preventDefault();
      if (!event.repeat) abwSendShortcut("reopen-tab");
    } else if (key === "k" && !event.shiftKey && !findEditable(event.target)) {
      event.preventDefault();
      if (!event.repeat) abwSendShortcut("quick-switch");
    } else if (key === "t" && !event.shiftKey) {
      event.preventDefault();
      abwSendShortcut("new-tab");
    } else if (key === "w" && !event.shiftKey) {
      event.preventDefault();
      abwSendShortcut("close-tab");
    } else if (event.key === "Tab") {
      event.preventDefault();
      abwSendShortcut(event.shiftKey ? "prev-tab" : "next-tab");
    } else if (event.key === "\\" && !event.shiftKey) {
      event.preventDefault();
      abwSendShortcut("toggle-split");
    } else if (!event.shiftKey && /^[1-9]$/.test(event.key)) {
      event.preventDefault();
      abwSendShortcut("select-tab", Number(event.key));
    }
  };
  const start = () => {
    if (abwIsTopFrame && abwIsWrikeHost() && document.head && !document.head.querySelector('link[data-abw-preconnect="1"]')) {
      const origins = ["https://sst.wrike.com", "https://cdn.wrike.com"];
      const host = String(window.location?.hostname || "").toLowerCase();
      if (/^app-[a-z0-9-]+\.wrike\.com$/i.test(host)) {
        origins.push(`https://storage.${host}`);
      }
      for (const origin of origins) {
        const link = document.createElement("link");
        link.rel = "preconnect";
        link.href = origin;
        link.crossOrigin = "anonymous";
        link.dataset.abwPreconnect = "1";
        document.head.appendChild(link);
      }
    }
    apply();
    let observer = null;
    if (document.body) {
      observer = new MutationObserver(scheduleApply);
      observer.observe(document.body, {
        childList: true,
        subtree: true
      });
    }
    let themeObserver = null;
    if (abwIsTopFrame) {
      themeObserver = new MutationObserver(() => abwScheduleThemeDetect(200));
      const themeObserverOptions = {
        attributes: true,
        attributeFilter: ["class", "style", "data-theme"]
      };
      if (document.documentElement) {
        themeObserver.observe(document.documentElement, themeObserverOptions);
      }
      themeObserver.observe(document.body, themeObserverOptions);
    }
    let inboxPollTimer = 0;
    let themePollTimer = 0;
    window.__abwSpellCleanup = () => {
      window.clearTimeout(abwSpellApplyTimer);
      abwSpellApplyTimer = 0;
      abwPendingSpellNodes.clear();
      window.clearTimeout(abwThemeDetectTimer);
      abwThemeDetectTimer = 0;
      window.clearTimeout(abwTaskInboxTimer);
      abwTaskInboxTimer = 0;
      window.clearTimeout(abwSchemeDrainTimer);
      abwSchemeDrainTimer = 0;
      if (inboxPollTimer) window.clearInterval(inboxPollTimer);
      if (themePollTimer) window.clearInterval(themePollTimer);
      if (abwCornerRafId) {
        window.cancelAnimationFrame(abwCornerRafId);
        abwCornerRafId = 0;
      }
      if (abwWakeCornerTimer) {
        window.clearTimeout(abwWakeCornerTimer);
        abwWakeCornerTimer = 0;
      }
      if (abwBackdropRafId) {
        window.cancelAnimationFrame(abwBackdropRafId);
        abwBackdropRafId = 0;
      }
      if (abwProofingRafId) {
        window.cancelAnimationFrame(abwProofingRafId);
        abwProofingRafId = 0;
      }
      observer?.disconnect();
      themeObserver?.disconnect();
      abwCornerResizeObserver?.disconnect();
    };
    if (!window.__abwContextMenuGuard) {
      document.addEventListener('contextmenu', keepWrikeEditorToolsVisible, true);
      document.addEventListener('contextmenu', handleLinkContextMenu, false);
      document.addEventListener('mousedown', (event) => {
        if (event.button === 1 && abwResolveLinkUrl(event.target)) {
          event.preventDefault();
        }
      }, true);
      document.addEventListener('auxclick', (event) => {
        if (event.button !== 1) return;
        const linkUrl = abwResolveLinkUrl(event.target);
        if (!linkUrl) return;
        event.preventDefault();
        event.stopPropagation();
        abwEmitScheme(`abw-new-tab://open?url=${encodeURIComponent(linkUrl)}`);
      }, true);
      document.addEventListener('click', (event) => {
        if (event.button !== 0 || !(event.ctrlKey || event.metaKey) || event.altKey) return;
        const linkUrl = abwResolveLinkUrl(event.target);
        if (!linkUrl) return;
        event.preventDefault();
        event.stopPropagation();
        abwEmitScheme(`abw-new-tab://open?url=${encodeURIComponent(linkUrl)}`);
      }, true);
      window.__abwContextMenuGuard = true;
    }
    if (!window.__abwDownloadBridge) {
      document.addEventListener("click", abwKeepDownloadsInWebview, true);
      abwPatchWindowOpen();
      window.__abwDownloadBridge = true;
    }
    if (!window.__abwShortcutBridge) {
      document.addEventListener("keydown", abwHandleKeyboardShortcuts, true);
      window.__abwShortcutBridge = true;
    }
    const handleResizeCornerSync = () => {
      abwScheduleCornerSync();
      abwScheduleBackdropNeutralize();
      abwScheduleProofingSwitchSync();
      abwScheduleThemeDetect(120);
    };
    abwCornerDragActive = false;
    const handlePointerDownCornerSync = (event) => {
      abwCornerDragActive = event.button === 0 && event.clientX <= 460;
    };
    const handlePointerMoveCornerSync = (event) => {
      if (abwCornerDragActive && (event.buttons & 1)) {
        abwScheduleCornerSync();
      }
    };
    const handlePointerUpCornerSync = () => {
      abwCornerDragActive = false;
    };
    const handleTransitionEndCornerSync = (event) => {
      if (
        event?.propertyName &&
        !/^(?:width|min-width|max-width|left|right|transform|margin-left|flex-basis|grid-template-columns)$/i.test(
          event.propertyName
        )
      ) {
        return;
      }
      abwScheduleCornerSync();
    };
    const handleNavigationTaskSync = () => {
      abwScheduleTaskAndInbox(250);
    };
    const handleVisibilityTaskSync = () => {
      if (!document.hidden) {
        abwScheduleTaskAndInbox(80);
        abwScheduleBackdropNeutralize();
        abwScheduleProofingSwitchSync();
        abwScheduleCornerSync();
        abwScheduleThemeDetect(120);
      }
    };
    const handleLoadThemeDetect = () => abwScheduleThemeDetect(120);
    if (abwIsTopFrame) {
      window.addEventListener("load", handleLoadThemeDetect, { once: true });
      window.addEventListener("resize", handleResizeCornerSync);
      window.addEventListener("hashchange", handleNavigationTaskSync);
      window.addEventListener("popstate", handleNavigationTaskSync);
      window.addEventListener("focus", handleVisibilityTaskSync);
      window.addEventListener("pageshow", handleVisibilityTaskSync);
      document.addEventListener("visibilitychange", handleVisibilityTaskSync);
      document.addEventListener("pointerdown", handlePointerDownCornerSync, { passive: true, capture: true });
      document.addEventListener("pointermove", handlePointerMoveCornerSync, { passive: true, capture: true });
      document.addEventListener("pointerup", handlePointerUpCornerSync, { passive: true, capture: true });
      document.addEventListener("pointercancel", handlePointerUpCornerSync, { passive: true, capture: true });
      document.addEventListener("transitionend", handleTransitionEndCornerSync, true);
      inboxPollTimer = window.setInterval(() => {
        if (!document.hidden) {
          abwScheduleTaskAndInbox(80);
          abwScheduleCornerSync();
        }
      }, 8000);
      themePollTimer = window.setInterval(() => {
        if (!document.hidden) abwScheduleThemeDetect(80);
      }, 60000);
    }
    const handleWindowBlur = () => {
      closeDictionaryMenu();
      const active = document.activeElement;
      if (active && findEditable(active)) {
        return;
      }
      if (active instanceof Element && active.closest('[role="dialog"], dialog')) {
        return;
      }
      const hasOpenMenu = Boolean(
        document.querySelector('[role="menu"], [role="listbox"], [class*="context-menu" i], [class*="dropdown-menu" i]')
      );
      if (!hasOpenMenu) {
        return;
      }
      const target = active || document.body || document;
      try {
        target.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", keyCode: 27, which: 27, bubbles: true, cancelable: true }));
      } catch {}
    };
    window.addEventListener("blur", handleWindowBlur);
    const isLikelyOpenInterstitialPage = () =>
      /open(?:\.htm|-in-app)|\/electron-app\/redirect\.html/i.test(window.location.pathname) ||
      /opening a link in wrike/i.test(document.title || "");
    const isWrikeOpenInterstitial = () =>
      isLikelyOpenInterstitialPage() ||
      /opening a link in wrike app/i.test(document.body?.innerText || "");
    let openHtmHandled = false;
    const resolveInterstitialWebUrl = () => {
      if (!/\/electron-app\/redirect\.html/i.test(window.location.pathname)) {
        return null;
      }
      try {
        let raw = new URLSearchParams(window.location.search).get("originalUrl");
        if (!raw) return null;
        if (!/^https?:/i.test(raw)) {
          raw = decodeURIComponent(raw);
        }
        const resolved = new URL(raw, window.location.href);
        const host = resolved.hostname.toLowerCase();
        if (
          resolved.protocol !== "https:" ||
          (host !== "wrike.com" && !host.endsWith(".wrike.com"))
        ) {
          return null;
        }
        if (resolved.searchParams.has("noredirect")) {
          return null;
        }
        const joiner = resolved.search ? "&" : "?";
        return `${resolved.origin}${resolved.pathname}${resolved.search}${joiner}noredirect${resolved.hash}`;
      } catch {
        return null;
      }
    };
    const clickBrowserLink = () => {
      if (openHtmHandled || !isWrikeOpenInterstitial()) return false;
      const directWebUrl = resolveInterstitialWebUrl();
      if (directWebUrl) {
        openHtmHandled = true;
        window.location.replace(directWebUrl);
        return true;
      }
      const candidates = Array.from(document.querySelectorAll('a[href], button, [role="link"]'));
      const browserLink = candidates.find((el) => {
        const href = (el.getAttribute?.("href") || "").toLowerCase();
        const text = (el.textContent || "").trim().toLowerCase();
        if (text.includes("download wrike app") || text.includes("apps & integrations")) return false;
        return (
          text.includes("open this link in your browser") ||
          text.includes("in your browser") ||
          href.includes("noredirect") ||
          href.includes("workspace.htm") ||
          href.includes("forceweb") ||
          href.includes("openinbrowser")
        );
      });
      if (browserLink) {
        openHtmHandled = true;
        const rawHref = (browserLink.getAttribute?.("href") || "").trim();
        if (rawHref && !rawHref.startsWith("javascript:") && rawHref !== "#") {
          try {
            const resolved = new URL(rawHref, window.location.href);
            if (resolved.protocol === "https:" || resolved.protocol === "http:") {
              window.location.replace(resolved.href);
              return true;
            }
          } catch {}
        }
        browserLink.click();
        return true;
      }
      return false;
    };
    let openHtmObserver = null;
    let openHtmTimer = 0;
    let openHtmStopTimer = 0;
    if (abwIsTopFrame) {
      if (isLikelyOpenInterstitialPage()) {
        try {
          window.close = () => {};
        } catch {}
      }
      if (isLikelyOpenInterstitialPage() && !clickBrowserLink()) {
        openHtmObserver = new MutationObserver(() => {
          if (clickBrowserLink()) {
            openHtmObserver?.disconnect();
            openHtmObserver = null;
            window.clearInterval(openHtmTimer);
            openHtmTimer = 0;
          }
        });
        openHtmObserver.observe(document.documentElement, { childList: true, subtree: true });
        openHtmTimer = window.setInterval(() => {
          if (clickBrowserLink()) {
            window.clearInterval(openHtmTimer);
            openHtmTimer = 0;
            openHtmObserver?.disconnect();
            openHtmObserver = null;
          }
        }, 100);
        openHtmStopTimer = window.setTimeout(() => {
          window.clearInterval(openHtmTimer);
          openHtmTimer = 0;
          openHtmObserver?.disconnect();
          openHtmObserver = null;
        }, 6000);
      }
    }
    let earlyCornerTimer = 0;
    let settleCornerTimer = 0;
    let lateCornerTimer = 0;
    const scheduleFullBootCornerSync = () => {
      if (document.hidden) return;
      abwLastFullCornerSyncAt = 0;
      abwSyncWrikeContentCorner(false);
    };
    if (abwIsTopFrame) {
      earlyCornerTimer = window.setTimeout(scheduleFullBootCornerSync, 900);
      settleCornerTimer = window.setTimeout(scheduleFullBootCornerSync, 2200);
      lateCornerTimer = window.setTimeout(scheduleFullBootCornerSync, 4200);
    }
    const prevCleanup = window.__abwSpellCleanup;
    window.__abwSpellCleanup = () => {
      if (inboxPollTimer) window.clearInterval(inboxPollTimer);
      if (earlyCornerTimer) window.clearTimeout(earlyCornerTimer);
      if (settleCornerTimer) window.clearTimeout(settleCornerTimer);
      if (lateCornerTimer) window.clearTimeout(lateCornerTimer);
      if (abwBootTintTimer) {
        window.clearTimeout(abwBootTintTimer);
        abwBootTintTimer = 0;
      }
      if (abwBootTintLoadTimer) {
        window.clearTimeout(abwBootTintLoadTimer);
        abwBootTintLoadTimer = 0;
      }
      window.clearInterval(openHtmTimer);
      window.clearTimeout(openHtmStopTimer);
      openHtmObserver?.disconnect();
      openHtmObserver = null;
      window.removeEventListener("blur", handleWindowBlur);
      if (abwIsTopFrame) {
        window.removeEventListener("load", handleLoadThemeDetect);
        window.removeEventListener("resize", handleResizeCornerSync);
        window.removeEventListener("hashchange", handleNavigationTaskSync);
        window.removeEventListener("popstate", handleNavigationTaskSync);
        window.removeEventListener("focus", handleVisibilityTaskSync);
        window.removeEventListener("pageshow", handleVisibilityTaskSync);
        document.removeEventListener("visibilitychange", handleVisibilityTaskSync);
        document.removeEventListener("pointerdown", handlePointerDownCornerSync, true);
        document.removeEventListener("pointermove", handlePointerMoveCornerSync, true);
        document.removeEventListener("pointerup", handlePointerUpCornerSync, true);
        document.removeEventListener("pointercancel", handlePointerUpCornerSync, true);
        document.removeEventListener("transitionend", handleTransitionEndCornerSync, true);
      }
      prevCleanup?.();
    };
    if (abwIsTopFrame) {
      abwScheduleCornerSync();
      abwScheduleThemeDetect(350);
    }
    if (abwAutoDownload) {
      window.setTimeout(() => {
        const pageIdentity = `${document.title} ${window.location.href}`;
        if (abwLooksLikeDownloadUrl(pageIdentity) || abwSupportedFileName.test(pageIdentity)) {
          const match = pageIdentity.match(abwSupportedFileName);
          abwQueuePreviewDownload(match?.[0] || "");
        }
      }, 400);
    }
  };
  if (document.body) start(); else document.addEventListener('DOMContentLoaded', start, { once: true });
})();
