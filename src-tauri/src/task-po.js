(() => {
  if (window !== window.top || !/(^|\.)wrike\.com$/.test(location.hostname) || window.__abwPoObserver) return;
  const style = document.createElement('style');
  style.textContent = `
    .abw-open-prisma {
      position: fixed;
      z-index: 2147483645;
      display: inline-flex;
      align-items: center;
      white-space: nowrap;
      padding: 3px 9px;
      border: 1px solid #aab4c5;
      border-radius: 6px;
      background: Canvas;
      color: CanvasText;
      font: 500 12px/1.25 system-ui;
      text-decoration: none;
      cursor: pointer;
      transition: transform 140ms ease, background-color 140ms ease, border-color 140ms ease, box-shadow 140ms ease;
    }
    .abw-open-prisma:hover {
      transform: translateY(-1px);
      background: #f3f6fc;
      border-color: #7d95c4;
      box-shadow: 0 3px 10px rgba(16, 29, 53, .12);
    }
    .abw-open-prisma:active { transform: translateY(0); box-shadow: none; }
    .abw-to-me-btn {
      position: fixed;
      z-index: 2147483644;
      display: inline-flex;
      align-items: center;
      gap: 4px;
      white-space: nowrap;
      padding: 1px 7px;
      border: 1px solid #c3ccd9;
      border-radius: 5px;
      background: rgba(255, 255, 255, .94);
      color: #2f3b52;
      font: 500 11px/1.3 system-ui;
      cursor: pointer;
      transition: transform 140ms ease, background-color 140ms ease, border-color 140ms ease, box-shadow 140ms ease, color 140ms ease;
    }
    .abw-to-me-btn:hover {
      transform: translateY(-1px);
      background: #f3f6fc;
      border-color: #7d95c4;
      box-shadow: 0 2px 8px rgba(16, 29, 53, .12);
    }
    .abw-to-me-btn:active { transform: translateY(0); box-shadow: none; }
    .abw-to-me-btn[aria-busy="true"] { opacity: .82; cursor: wait; }
    .abw-copy-toast {
      position: fixed;
      z-index: 2147483646;
      padding: 4px 10px;
      border-radius: 6px;
      background: #176640;
      color: #fff;
      font: 500 12px/1.3 system-ui;
      box-shadow: 0 4px 14px rgba(16, 29, 53, .18);
      pointer-events: none;
      opacity: 0;
      transform: translateY(4px);
      transition: opacity 150ms ease, transform 150ms ease;
    }
    .abw-copy-toast.visible {
      opacity: 1;
      transform: translateY(0);
    }
    .abw-check-po-btn {
      position: fixed;
      z-index: 1000;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 4px 12px;
      border: 1px solid #aab4c5;
      border-radius: 6px;
      background: Canvas;
      color: CanvasText;
      font: 500 13px system-ui;
      cursor: pointer;
      transition: transform 140ms ease, background-color 140ms ease, border-color 140ms ease, box-shadow 140ms ease, color 140ms ease;
    }
    .abw-check-po-btn:hover {
      transform: translateY(-1px);
      background: #f3f6fc;
      border-color: #7d95c4;
      box-shadow: 0 3px 10px rgba(16, 29, 53, .12);
    }
    .abw-check-po-btn:active { transform: translateY(0); box-shadow: none; }
    .abw-check-po-btn[aria-busy="true"] {
      --abw-po-accent: #7355d9;
      background: color-mix(in srgb, var(--abw-po-accent) 9%, Canvas);
      border-color: color-mix(in srgb, var(--abw-po-accent) 35%, Canvas);
    }
    .abw-check-po-btn[aria-busy="true"]::before {
      content: '';
      width: 11px;
      height: 11px;
      box-sizing: border-box;
      border: 2px solid color-mix(in srgb, var(--abw-po-accent) 35%, Canvas);
      border-top-color: var(--abw-po-accent);
      border-radius: 50%;
      animation: abw-po-check-spin .8s linear infinite;
    }
    .abw-check-po-btn[data-abw-tip]::after {
      content: attr(data-abw-tip);
      position: absolute;
      z-index: 1;
      top: calc(100% + 8px);
      right: 0;
      width: min(220px, 70vw);
      padding: 8px 10px;
      border: 1px solid #aab4c5;
      border-radius: 6px;
      background: Canvas;
      color: CanvasText;
      text-align: left;
      pointer-events: none;
    }
    @keyframes abw-po-check-spin { to { transform: rotate(360deg); } }
    @media (prefers-reduced-motion: reduce) {
      .abw-open-prisma, .abw-to-me-btn, .abw-check-po-btn, .abw-copy-toast { transition: none; }
      .abw-open-prisma:hover, .abw-to-me-btn:hover, .abw-check-po-btn:hover { transform: none; }
      .abw-check-po-btn[aria-busy="true"]::before { animation: none; }
    }
  `;
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'abw-check-po-btn';
  button.textContent = 'Check PO';
  let panel;
  let cachedAnchor = null;
  let cachedPanel = null;
  let lastHref = '';
  let panelCleanup = null;
  let lastBooking = '';
  let pendingId;
  let pendingTimer = 0;
  let nextCheck = 0;
  let expandedMoreFor = '';
  let pendingManualCheck;
  let lastPanelEl = null;
  let lastPanelFingerprint = '';
  let lastValues = null;
  let basePageTitle = '';
  let appliedTaskTitle = '';
  function extractTaskTitle(el) {
    if (!el) return '';
    if (typeof el.querySelector === 'function') {
      const titleEl = el.querySelector(
        'textarea[aria-label*="title" i], [data-test-id*="title" i], [data-testid*="title" i], h1, [role="heading"], textarea'
      );
      const raw = titleEl ? (titleEl.value ?? titleEl.textContent ?? '') : '';
      const clean = String(raw).replace(/\s+/g, ' ').trim();
      if (clean.length >= 2 && clean.length <= 200) return clean;
    }
    const firstLine = String(el.innerText || '').split(/\n/).map(s => s.trim()).find(Boolean) || '';
    return firstLine.length >= 2 && firstLine.length <= 200 ? firstLine : '';
  }
  function syncTaskTitle(activePanel) {
    if (!activePanel) {
      if (appliedTaskTitle && basePageTitle && document.title === appliedTaskTitle) {
        document.title = basePageTitle;
      }
      appliedTaskTitle = '';
      return;
    }
    const title = extractTaskTitle(activePanel);
    if (!title) return;
    const nextDocTitle = `${title} - Wrike`;
    if (document.title !== nextDocTitle) {
      if (!appliedTaskTitle || document.title !== appliedTaskTitle) {
        basePageTitle = document.title;
      }
      appliedTaskTitle = nextDocTitle;
      document.title = nextDocTitle;
    }
  }
  const requiredKeys = ['client', 'po', 'start', 'end', 'total', 'plan'];
  const handoff = 'https://go.mediaocean.com/robots.txt#abw-check-po?';
  const prismaTip = 'Keep Prisma’s Campaign Management page open in Chrome for automatic PO checks.';
  let tipShown = false;
  let tipTimer = 0;
  let waitingTipTimer = 0;
  function clearPrismaTip() {
    clearTimeout(waitingTipTimer);
    clearTimeout(tipTimer);
    delete button.dataset.abwTip;
    button.removeAttribute('aria-description');
    button.removeAttribute('title');
  }
  function showPrismaTip() {
    clearTimeout(waitingTipTimer);
    button.title = prismaTip;
    button.setAttribute('aria-description', prismaTip);
    if (tipShown) return;
    tipShown = true;
    try {
      if (localStorage.getItem('abw-po-prisma-tip-seen')) return;
      localStorage.setItem('abw-po-prisma-tip-seen', '1');
    } catch {}
    button.dataset.abwTip = prismaTip;
    tipTimer = setTimeout(() => { delete button.dataset.abwTip; }, 8000);
  }
  function explainSlowConnection(id) {
    waitingTipTimer = setTimeout(() => {
      if (pendingId === id) showPrismaTip();
    }, 1200);
  }
  function clearPending(cancel = false) {
    clearTimeout(pendingTimer);
    pendingTimer = 0;
    const id = pendingId;
    pendingId = undefined;
    clearPrismaTip();
    if (cancel && id) location.assign(handoff + new URLSearchParams({ automaticCancel: id }));
  }
  function setStatus(status) {
    const states = {
      checking: ['Checking PO…', 'CanvasText'],
      connecting: ['Connecting to Prisma…', 'CanvasText'],
      needs_prisma: ['Needs Prisma 🙁', '#854b16'],
      checked: ['✓ PO Checked', '#176640'],
      review: ['Review PO', '#854b16'],
      signin: ['Sign in to Prisma', '#854b16'],
      unavailable: ['Check PO', 'CanvasText'],
    };
    const [label, color] = states[status] || states.unavailable;
    button.dataset.abwPoStatus = status;
    if (status === 'checking' || status === 'connecting') button.setAttribute('aria-busy', 'true');
    else button.removeAttribute('aria-busy');
    if (button.textContent !== label) button.textContent = label;
    button.style.color = color;
  }
  window.__abwReceivePoStatus = (id, status) => {
    if (id !== pendingId) return;
    clearPending();
    nextCheck = Date.now() + (status === 'checked' || status === 'review' ? 300000 : 60000);
    setStatus(status);
  };
  function armPendingTimeout(id, milliseconds) {
    clearTimeout(pendingTimer);
    pendingTimer = setTimeout(() => {
      if (pendingId !== id) return;
      clearPending(true);
      nextCheck = Date.now() + 60000;
      setStatus('unavailable');
    }, milliseconds);
  }
  window.__abwReceivePoProgress = (id, status) => {
    if (id !== pendingId) return;
    if (status === 'needs_prisma' || status === 'signin') {
      setStatus(status === 'signin' ? 'signin' : 'needs_prisma');
      showPrismaTip();
      armPendingTimeout(id, 305000);
    } else if (status === 'checking') {
      clearPrismaTip();
      setStatus('checking');
      armPendingTimeout(id, 26000);
    }
  };
  const labels = {client:'Client Code', product:'Product Code', po:'PO Number', total:'Total PO value', plan:'Media plan budget (Total cost to client)', start:'Campaign Start Date', end:'Campaign End Date', media:'Media code', channel:'Channel-GRM-GBR-MCM-Digital Ops'};
  const fieldKeys = new Map(Object.entries(labels).map(([key, label]) => [label.toLowerCase(), key]));
  const actionSelector = 'button,[role="button"],[title],[aria-label],[data-test-id],[data-testid]';
  const closeSelector = '[aria-label*="close" i],[title*="close" i],[data-test-id*="close" i],[data-testid*="close" i]';
  const name = el => ['aria-label','title','data-test-id','data-testid'].map(a => el.getAttribute(a) || '').concat((el.getAttribute('aria-labelledby') || '').split(/\s+/).map(id => document.getElementById(id)?.textContent || '')).join(' ');
  const panelObserver = new MutationObserver(() => {
    if (cachedPanel?.isConnected) {
      schedule();
    }
  });
  function onPanelFieldChange() {
    lastPanelFingerprint = '';
    schedule();
  }
  const titleSelector = 'textarea[aria-label*="title" i], [data-test-id*="title" i], [data-testid*="title" i], h1, [role="heading"], textarea';
  let reservedTitleEls = [];
  let copyToastTimer = 0;
  const copyToast = document.createElement('div');
  copyToast.className = 'abw-copy-toast';
  copyToast.setAttribute('role', 'status');
  copyToast.textContent = 'Copied task title';

  function clearReservedTitle() {
    for (const el of reservedTitleEls) {
      el.style.maxWidth = el.dataset?.abwPrevMaxWidth ?? '';
      el.style.boxSizing = el.dataset?.abwPrevBoxSizing ?? '';
      if (el.dataset) {
        delete el.dataset.abwPrevMaxWidth;
        delete el.dataset.abwPrevBoxSizing;
      }
    }
    reservedTitleEls = [];
  }

  function clampElementMaxWidth(el, maxWidth) {
    if (!el) return;
    const next = maxWidth + 'px';
    if (el.style.maxWidth === next && el.style.boxSizing === 'border-box') {
      if (!reservedTitleEls.includes(el)) reservedTitleEls.push(el);
      return;
    }
    if (el.dataset && el.dataset.abwPrevMaxWidth === undefined) {
      el.dataset.abwPrevMaxWidth = el.style.maxWidth || '';
      el.dataset.abwPrevBoxSizing = el.style.boxSizing || '';
    }
    el.style.boxSizing = 'border-box';
    el.style.maxWidth = next;
    if (!reservedTitleEls.includes(el)) reservedTitleEls.push(el);
  }

  function reserveTitleSpace(activePanel, rightLimit) {
    const titleEl = queryAllDeep(activePanel, titleSelector).find(el => el.getBoundingClientRect?.().width > 0);
    if (!titleEl) {
      clearReservedTitle();
      return;
    }
    const titleRect = titleEl.getBoundingClientRect();
    const parent = parentAcrossShadow(titleEl);
    const parentRect = parent?.getBoundingClientRect?.();
    const targets = [titleEl];
    if (parent && parent !== activePanel && parentRect && parentRect.height < 140) {
      targets.push(parent);
    }
    for (const prev of reservedTitleEls) {
      if (!targets.includes(prev)) {
        clearReservedTitle();
        break;
      }
    }
    clampElementMaxWidth(titleEl, Math.max(120, Math.floor(rightLimit - titleRect.left)));
    if (targets.length > 1 && parentRect) {
      clampElementMaxWidth(parent, Math.max(120, Math.floor(rightLimit - parentRect.left)));
    }
  }

  function showCopiedTitleToast(targetEl) {
    clearTimeout(copyToastTimer);
    const rect = targetEl.getBoundingClientRect();
    copyToast.style.top = Math.max(6, Math.round(rect.top - 28)) + 'px';
    copyToast.style.left = Math.max(8, Math.round(rect.left)) + 'px';
    if (!copyToast.isConnected) document.body?.append(copyToast);
    copyToast.classList.add('visible');
    copyToastTimer = setTimeout(() => copyToast.classList.remove('visible'), 1500);
  }

  function onPanelTitleClick(event) {
    const target = event.target instanceof Element ? event.target.closest?.(titleSelector) : null;
    if (!target || !cachedPanel?.contains(target)) return;
    const selection = window.getSelection?.();
    if (selection && !selection.isCollapsed && String(selection).trim()) return;
    const raw = target.value ?? target.textContent ?? '';
    const clean = String(raw).replace(/\s+/g, ' ').trim();
    if (clean.length < 2) return;
    navigator.clipboard?.writeText?.(clean).then(() => showCopiedTitleToast(target)).catch(() => {});
  }

  function bindCachedPanel(nextAnchor, nextPanel) {
    if (cachedAnchor === nextAnchor && cachedPanel === nextPanel && lastHref === location.href) {
      return;
    }
    panelCleanup?.();
    panelCleanup = null;
    clearReservedTitle();
    cachedAnchor = nextAnchor;
    cachedPanel = nextPanel;
    lastHref = nextPanel ? location.href : '';
    if (!nextPanel) return;
    panelObserver.observe(nextPanel, { childList: true, subtree: true, characterData: true, attributeFilter: ['href'] });
    nextPanel.addEventListener('input', onPanelFieldChange, true);
    nextPanel.addEventListener('change', onPanelFieldChange, true);
    nextPanel.addEventListener('click', onPanelTitleClick, true);
    panelCleanup = () => {
      panelObserver.disconnect();
      nextPanel.removeEventListener('input', onPanelFieldChange, true);
      nextPanel.removeEventListener('change', onPanelFieldChange, true);
      nextPanel.removeEventListener('click', onPanelTitleClick, true);
      nextPanel.removeEventListener('scroll', scheduleToMePosition, true);
    };
    nextPanel.addEventListener('scroll', scheduleToMePosition, true);
  }
  const prismaButton = document.createElement('a');
  prismaButton.className = 'abw-open-prisma';
  prismaButton.textContent = 'Open in Prisma';
  prismaButton.target = '_blank';
  prismaButton.rel = 'noopener noreferrer';
  prismaButton.addEventListener('click', event => event.stopPropagation());
  const toMeButton = document.createElement('button');
  toMeButton.type = 'button';
  toMeButton.className = 'abw-to-me-btn';
  toMeButton.textContent = 'To Me';
  toMeButton.title = 'To You!';
  toMeButton.setAttribute('aria-label', 'To You!');
  for (const evt of ['pointerdown', 'mousedown']) {
    toMeButton.addEventListener(evt, event => {
      event.preventDefault();
      event.stopPropagation();
    });
  }
  toMeButton.addEventListener('click', event => {
    event.preventDefault();
    event.stopPropagation();
    void handleAssignToMeClick();
  });

  function parentAcrossShadow(node) {
    if (!node) return null;
    if (node.parentElement) return node.parentElement;
    const root = node.getRootNode?.();
    return root && root !== node && root.host ? root.host : null;
  }

  function queryAllDeep(root, selector) {
    const out = [];
    if (!root?.querySelectorAll) return out;
    const queue = [root];
    const seen = new Set();
    while (queue.length) {
      const current = queue.shift();
      if (!current || seen.has(current)) continue;
      seen.add(current);
      if (current.shadowRoot) queue.push(current.shadowRoot);
      if (current.querySelectorAll) {
        for (const match of current.querySelectorAll(selector)) out.push(match);
        for (const el of current.querySelectorAll('*')) {
          if (el.shadowRoot) queue.push(el.shadowRoot);
        }
      }
    }
    return out;
  }

  function syncPrismaLink(panel, close, host) {
    const links = queryAllDeep(panel, 'a[href^="https://"]:not(.abw-open-prisma)');
    const fieldLink = links.find(link => {
      for (let row = parentAcrossShadow(link), depth = 0; row && row !== panel && depth < 12; row = parentAcrossShadow(row), depth++) {
        if (queryAllDeep(row, 'a[href^="https://"]').length > 1 || row.getBoundingClientRect().height > 140) break;
        const text = String(row.innerText || row.textContent || '');
        if (/^\s*prisma link[\s*:]*$/im.test(text)) return true;
        for (const node of queryAllDeep(row, '*')) {
          if (!node.contains?.(link) && !link.contains?.(node) && /^prisma link[\s*:]*$/i.test(String(node.textContent || '').trim())) {
            return true;
          }
        }
      }
      return false;
    });
    if (!fieldLink) {
      prismaButton.remove();
      clearReservedTitle();
      return;
    }
    let copyLink;
    const closeRect = close.getBoundingClientRect();
    for (let header = parentAcrossShadow(close); header && header !== panel && header.getBoundingClientRect().height < 160; header = parentAcrossShadow(header)) {
      const actions = queryAllDeep(header, actionSelector).filter(
        el => el !== close && el !== prismaButton && !el.contains?.(close) && el.getBoundingClientRect().width
      );
      copyLink = actions.find(el => /permalink|copy.{0,12}link|get.{0,8}link|share.{0,8}link|\blink\b/i.test(name(el).trim()));
      if (copyLink) break;
      const leftRowButtons = actions
        .filter(el => el.matches?.('button, [role="button"]'))
        .map(el => ({ el, rect: el.getBoundingClientRect() }))
        .filter(({ rect }) => Math.abs(rect.top - closeRect.top) < 20 && rect.right <= closeRect.left + 4 && closeRect.left - rect.right < 140)
        .sort((a, b) => a.rect.left - b.rect.left);
      if (leftRowButtons.length) {
        copyLink = leftRowButtons[0].el;
        break;
      }
    }
    if (prismaButton.href !== fieldLink.href) prismaButton.href = fieldLink.href;
    const anchorRect = copyLink ? copyLink.getBoundingClientRect() : closeRect;
    const rightPx = Math.max(8, Math.round(innerWidth - (copyLink ? anchorRect.left - 8 : anchorRect.left - 68)));
    prismaButton.style.top = Math.max(4, Math.round(anchorRect.top + (anchorRect.height - 24) / 2)) + 'px';
    prismaButton.style.right = rightPx + 'px';
    if (prismaButton.parentElement !== host) host.append(prismaButton);
    const btnWidth = prismaButton.getBoundingClientRect?.().width || 104;
    reserveTitleSpace(panel, innerWidth - rightPx - btnWidth - 10);
  }

  function sync() {
    if (document.hidden) return;
    if (document.querySelector('wrike-proofing-app, proofing-viewer, #abw-preview-loading-overlay')) {
      button.style.display = 'none';
      prismaButton.remove();
      return;
    }
    button.style.display = '';
    let anchor = null;
    panel = null;
    if (
      cachedAnchor?.isConnected &&
      cachedPanel?.isConnected &&
      location.href === lastHref &&
      cachedAnchor.getBoundingClientRect().width > 0
    ) {
      const activeModal = document.querySelector('dialog:modal');
      if (!activeModal || activeModal.contains(cachedAnchor)) {
        anchor = cachedAnchor;
        panel = cachedPanel;
      }
    }
    if (!anchor) {
      let candidates = [...document.querySelectorAll(closeSelector)].reverse();
      if (!candidates.length) candidates = [...document.querySelectorAll('[aria-labelledby]')].reverse();
      for (const close of candidates) {
        if (!/close/i.test(name(close)) || !close.getBoundingClientRect().width) continue;
        for (let header=close.parentElement; header && header !== document.body && header.getBoundingClientRect().height < 160; header=header.parentElement) {
          if (![...header.querySelectorAll(actionSelector)].some(el => /permalink|copy.{0,12}link|share/i.test(name(el)))) continue;
          panel=header;
          while (panel.parentElement && panel.getBoundingClientRect().height < 300) panel=panel.parentElement;
          anchor=close;
          break;
        }
        if (anchor) break;
      }
      bindCachedPanel(anchor, panel);
    }
    if (!anchor) {bindCachedPanel(null, null); button.remove(); prismaButton.remove(); toMeButton.remove(); syncTaskTitle(null); lastBooking = ''; clearPending(true); pendingManualCheck = undefined; expandedMoreFor = ''; lastPanelEl = null; lastPanelFingerprint = ''; lastValues = null; return;}
    syncTaskTitle(panel);
    const host = anchor.closest('dialog:modal') || document.body;
    syncPrismaLink(panel, anchor, host);
    syncAssignToMe(panel, anchor, host);
    const r = anchor.getBoundingClientRect();
    button.style.zIndex = '2147483645';
    button.style.top = (r.bottom + 8) + 'px';
    button.style.right = Math.max(8, innerWidth-r.right) + 'px';
    if (button.parentElement !== host) host.append(button);
    const values = bookingValues();
    if (pendingManualCheck) {
      if (pendingManualCheck.task !== taskKey()) {
        pendingManualCheck = undefined;
      } else if (hasCampaignDates(values) || Date.now() >= pendingManualCheck.deadline) {
        pendingManualCheck = undefined;
        location.assign(handoff + values);
        return;
      } else {
        return;
      }
    }
    queueCheck(values);
  }
  function bookingValues() {
    const fingerprint = panel ? `${panel.childElementCount}:${panel.textContent || ''}` : '';
    if (panel === lastPanelEl && fingerprint === lastPanelFingerprint && lastValues) {
      return new URLSearchParams(lastValues);
    }
    const lines = panel.innerText.split(/\n/).map(line => line.trim()).filter(Boolean);
    const fields = new Map();
    for (let i = 0; i + 1 < lines.length; i++) {
      const key = fieldKeys.get(lines[i].replace(/[\s*:]+$/, '').toLowerCase());
      if (key && !fields.has(key)) fields.set(key, lines[i + 1].slice(0, 100));
      if (fields.size === fieldKeys.size) break;
    }
    const values = new URLSearchParams();
    for (const key of Object.keys(labels)) {
      if (fields.has(key)) values.set(key, fields.get(key));
    }
    lastPanelEl = panel;
    lastPanelFingerprint = fingerprint;
    lastValues = new URLSearchParams(values);
    return values;
  }
  function hasRequiredValues(values) {
    return hasCampaignDates(values) && requiredKeys.every(key => values.get(key));
  }
  function hasCampaignDates(values) {
    return ['start', 'end'].every(key => /^(?:\d{2}\/\d{2}\/\d{4}|\d{4}-\d{2}-\d{2})$/.test(values.get(key) || ''));
  }
  function taskKey() {
    return location.href + ' ' + (panel.innerText.split(/\n/)[0] || '').trim();
  }
  function expandMoreIfNeeded(values) {
    if (!panel || hasCampaignDates(values)) return false;
    const task = taskKey();
    if (expandedMoreFor === task) return false;
    const moreBtn = [...panel.querySelectorAll('button,[role="button"]')].find(el => {
      const label = el.getAttribute('aria-label') || el.getAttribute('title') ||
        (el.getAttribute('aria-labelledby') || '').split(/\s+/)
          .map(id => document.getElementById(id)?.textContent || '').join(' ');
      return /^show more fields$/i.test(label.trim()) &&
        el.getAttribute('aria-expanded') !== 'true' && el.getBoundingClientRect().width > 0;
    });
    if (!moreBtn) return false;
    expandedMoreFor = task;
    moreBtn.click();
    schedule();
    return true;
  }
  function queueCheck(values) {
    const booking = location.href + ' ' + values.toString();
    if (booking !== lastBooking) {
      lastBooking = booking;
      clearPending(true);
      nextCheck = Date.now() + 750;
      setStatus('unavailable');
      setTimeout(schedule, 750);
    }
    if (pendingId || Date.now() < nextCheck) return;
    if (!hasRequiredValues(values)) {
      expandMoreIfNeeded(values);
      return;
    }
    const id = crypto.randomUUID();
    pendingId = id;
    armPendingTimeout(id, 37000);
    values.set('automatic', id);
    setStatus('connecting');
    explainSlowConnection(id);
    location.assign(handoff + values);
  }
  button.onclick = event => {
    event.preventDefault();
    event.stopPropagation();
    if (!panel || pendingManualCheck) return;
    if (pendingId && button.dataset.abwPoStatus === 'signin') {
      location.assign(handoff + new URLSearchParams({ automaticSignIn: pendingId }));
      return;
    }
    if (pendingId) {
      clearPending(true);
      setStatus('unavailable');
    }
    const values = bookingValues();
    if (expandMoreIfNeeded(values)) {
      pendingManualCheck = { task: taskKey(), deadline: Date.now() + 3000 };
      setTimeout(schedule, 3000);
      return;
    }
    location.assign(handoff + values);
  };
  let scheduleTimer = 0;
  let rafId = 0;
  function schedule() {
    if (scheduleTimer || rafId) return;
    scheduleTimer = setTimeout(() => {
      scheduleTimer = 0;
      rafId = requestAnimationFrame(() => {
        rafId = 0;
        sync();
      });
    }, 180);
  }
  let toMePosRaf = 0;
  let cachedAssigneeSection = null;
  let toMeResetTimer = 0;
  let assignToMeRunId = 0;
  function scheduleToMePosition() {
    if (toMePosRaf || !panel || !cachedAnchor) return;
    toMePosRaf = requestAnimationFrame(() => {
      toMePosRaf = 0;
      if (!panel || !cachedAnchor) return;
      const host = cachedAnchor.closest('dialog:modal') || document.body;
      syncAssignToMe(panel, cachedAnchor, host);
    });
  }
  function setToMeFeedback(label, color = '#2f3b52', busy = false, restoreAfterMs = 0) {
    clearTimeout(toMeResetTimer);
    toMeButton.textContent = label;
    toMeButton.style.color = color;
    toMeButton.title = 'To You!';
    if (busy) toMeButton.setAttribute('aria-busy', 'true');
    else toMeButton.removeAttribute('aria-busy');
    if (restoreAfterMs > 0) {
      toMeResetTimer = setTimeout(() => {
        toMeButton.textContent = 'To Me';
        toMeButton.style.color = '#2f3b52';
        toMeButton.removeAttribute('aria-busy');
      }, restoreAfterMs);
    }
  }
  function cleanPersonName(raw) {
    const cleaned = String(raw || '')
      .replace(/^(?:open|view|my)\s+(?:profile|account)\s*(?:for|:|-)?\s*/i, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (!cleaned || cleaned.length < 3 || cleaned.length > 80) return '';
    if (/^(?:empty|unassigned|none|assignee|assignees|me|you|profile|account|settings|wrike|help|home|inbox|search|notifications|more fields|show more fields|automation|copilot|close|copy|link|date|status)$/i.test(cleaned)) {
      return '';
    }
    if (/^[A-Z0-9]{1,3}$/.test(cleaned) || /^\d/.test(cleaned)) return '';
    return /\p{L}/u.test(cleaned) ? cleaned : '';
  }
  function findAssigneeSection(activePanel) {
    if (!activePanel) return null;
    const isCardBox = el => {
      const rect = el.getBoundingClientRect?.();
      return rect && rect.width >= 90 && rect.width <= 460 && rect.height >= 34 && rect.height <= 135;
    };
    const labelNodes = queryAllDeep(activePanel, '*').filter(el => {
      if (el === toMeButton || toMeButton.contains?.(el)) return false;
      const rect = el.getBoundingClientRect?.();
      if (!rect || rect.width <= 0 || rect.height <= 0 || rect.height > 32) return false;
      const text = String(el.textContent || '').trim();
      return /^assignees?$/i.test(text);
    });
    for (const labelEl of labelNodes) {
      let bestCard = null;
      for (let cur = parentAcrossShadow(labelEl), depth = 0; cur && cur !== activePanel && depth < 8; cur = parentAcrossShadow(cur), depth++) {
        if (!isCardBox(cur)) continue;
        const txt = String(cur.textContent || '');
        if (/\bstatus\b/i.test(txt) && /\bdate\b/i.test(txt)) break;
        bestCard = cur;
      }
      if (bestCard) return bestCard;
    }
    const attrNodes = queryAllDeep(
      activePanel,
      '[data-application*="assignee" i], [data-test-id*="assignee" i], [data-testid*="assignee" i], [aria-label*="assignee" i]'
    );
    for (const node of attrNodes) {
      if (isCardBox(node)) return node;
      for (let cur = parentAcrossShadow(node), depth = 0; cur && cur !== activePanel && depth < 4; cur = parentAcrossShadow(cur), depth++) {
        if (isCardBox(cur)) return cur;
      }
    }
    return null;
  }
  function extractNameFromAssigneeSection(section) {
    if (!section) return '';
    const seen = new Set();
    const candidates = [];
    const addCandidate = raw => {
      const parsed = cleanPersonName(raw);
      if (!parsed || seen.has(parsed.toLowerCase())) return;
      seen.add(parsed.toLowerCase());
      candidates.push(parsed);
    };
    for (const el of queryAllDeep(section, 'img[alt], [aria-label], [title]')) {
      addCandidate(el.getAttribute('alt') || el.getAttribute('aria-label') || el.getAttribute('title'));
    }
    for (const line of String(section.innerText || section.textContent || '').split(/\n/)) {
      addCandidate(line);
    }
    return candidates.length === 1 ? candidates[0] : (candidates.find(c => /\s/.test(c)) && candidates.length <= 1 ? candidates[0] : '');
  }
  function resolveCurrentUserName(activePanel, assigneeSection) {
    const cacheKey = `abw.wrikeUserName:${location.hostname}`;
    const selectors = [
      '[data-application*="profile" i]',
      '[data-application*="user-menu" i]',
      '[data-application*="account" i]',
      '[data-test-id*="profile" i]',
      '[data-test-id*="user-menu" i]',
      '[aria-label*="profile" i]',
      '[aria-label*="account" i]',
      'wrike-avatar',
      '[class*="user-menu" i]',
      '[class*="profile" i]',
    ].join(', ');
    for (const el of queryAllDeep(document.body, selectors)) {
      if (activePanel && activePanel.contains?.(el)) continue;
      for (const candidate of [
        el.getAttribute?.('data-user-name'),
        el.getAttribute?.('aria-label'),
        el.getAttribute?.('title'),
        el.querySelector?.('img[alt]')?.getAttribute('alt'),
      ]) {
        const parsed = cleanPersonName(candidate);
        if (parsed && /\s/.test(parsed)) {
          try { localStorage.setItem(cacheKey, parsed); } catch {}
          return parsed;
        }
      }
    }
    try {
      for (const store of [localStorage, sessionStorage]) {
        for (let i = 0; i < store.length; i++) {
          const k = store.key(i) || '';
          if (!/(?:user|profile|account|contact|me)/i.test(k) || k.startsWith('abw.')) continue;
          const raw = store.getItem(k) || '';
          if (!raw || raw.length > 32768 || !raw.includes('{')) continue;
          try {
            const parsed = JSON.parse(raw);
            const full = cleanPersonName(
              parsed?.fullName ||
              parsed?.userName ||
              parsed?.displayName ||
              (parsed?.firstName && parsed?.lastName ? `${parsed.firstName} ${parsed.lastName}` : '')
            );
            if (full && /\s/.test(full)) {
              try { localStorage.setItem(cacheKey, full); } catch {}
              return full;
            }
          } catch {}
        }
      }
      const cached = cleanPersonName(localStorage.getItem(cacheKey));
      if (cached) return cached;
    } catch {}
    return extractNameFromAssigneeSection(assigneeSection);
  }
  function syncAssignToMe(activePanel, close, host) {
    if (document.querySelector('wrike-proofing-app, proofing-viewer, #abw-preview-loading-overlay')) {
      toMeButton.remove();
      cachedAssigneeSection = null;
      return;
    }
    const section = findAssigneeSection(activePanel);
    cachedAssigneeSection = section;
    if (!section) {
      toMeButton.remove();
      return;
    }
    const rect = section.getBoundingClientRect?.();
    const panelRect = activePanel.getBoundingClientRect?.();
    if (
      !rect ||
      !panelRect ||
      rect.width <= 0 ||
      rect.height <= 0 ||
      rect.top < panelRect.top + 28 ||
      rect.bottom > panelRect.bottom - 4 ||
      rect.right > innerWidth
    ) {
      toMeButton.remove();
      return;
    }
    if (toMeButton.parentElement !== host) host.append(toMeButton);
    const btnWidth = toMeButton.getBoundingClientRect?.().width || 48;
    toMeButton.style.top = `${Math.max(4, Math.round(rect.top + 5))}px`;
    toMeButton.style.left = `${Math.max(4, Math.round(rect.right - btnWidth - 6))}px`;
  }
  function findCustomFieldRow(activePanel, targetLabel) {
    const normalizedTarget = targetLabel.trim().toLowerCase();
    const allNodes = queryAllDeep(activePanel, '*');
    const labelEl = allNodes.find(el => {
      const rect = el.getBoundingClientRect?.();
      if (!rect || rect.width <= 0 || rect.height <= 0 || rect.height > 48) return false;
      const text = String(el.textContent || '').replace(/[\s*:]+$/, '').trim().toLowerCase();
      return text === normalizedTarget;
    });
    if (!labelEl) return null;
    const labelRect = labelEl.getBoundingClientRect();
    let bestRow = null;
    for (let cur = parentAcrossShadow(labelEl), depth = 0; cur && cur !== activePanel && depth < 8; cur = parentAcrossShadow(cur), depth++) {
      const rect = cur.getBoundingClientRect?.();
      if (!rect || rect.height <= 0 || rect.height > 140) break;
      if (rect.width >= labelRect.width + 48) {
        bestRow = cur;
        if (queryAllDeep(cur, '*').some(n => {
          if (n === labelEl || n.contains?.(labelEl) || labelEl.contains?.(n)) return false;
          const nr = n.getBoundingClientRect?.();
          return nr && nr.width > 12 && nr.height > 10 && nr.left >= labelRect.right - 8;
        })) {
          break;
        }
      }
    }
    return bestRow ? { row: bestRow, labelEl, labelRect } : null;
  }
  function expandCollapsedMoreFields(activePanel) {
    const buttons = queryAllDeep(activePanel, 'button, [role="button"]');
    const moreBtn = buttons.find(el => {
      const rect = el.getBoundingClientRect?.();
      if (!rect || rect.width <= 0 || rect.height <= 0) return false;
      if (el.getAttribute?.('aria-expanded') === 'true') return false;
      const label = [
        el.getAttribute?.('aria-label') || '',
        el.getAttribute?.('title') || '',
        el.textContent || '',
      ].join(' ').trim();
      return /^(?:show\s+)?more\s+fields$/i.test(label) || /\bmore\s+fields\b/i.test(el.textContent?.trim() || '');
    });
    if (!moreBtn) return false;
    moreBtn.click?.();
    return true;
  }
  function setFieldInputValue(input, value) {
    input.focus?.();
    if (input instanceof HTMLInputElement || input instanceof HTMLTextAreaElement) {
      const proto = input instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
      if (setter) setter.call(input, value);
      else input.value = value;
    } else if (input?.isContentEditable) {
      input.textContent = value;
    } else {
      input.value = value;
    }
    try {
      input.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true, inputType: 'insertText', data: value }));
    } catch {
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }
    input.dispatchEvent(new Event('change', { bubbles: true }));
    try {
      input.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true, key: value.slice(-1) || 'a' }));
    } catch {}
  }
  function deepActiveElement() {
    let cur = document.activeElement;
    while (cur?.shadowRoot?.activeElement) cur = cur.shadowRoot.activeElement;
    return cur;
  }
  function findActiveUserPickerInput(fieldRow) {
    const active = deepActiveElement();
    const isUsableInput = el => {
      if (!el) return false;
      const rect = el.getBoundingClientRect?.();
      if (!rect || rect.width <= 0 || rect.height <= 0) return false;
      if (el.matches?.('textarea[aria-label*="title" i]')) return false;
      return (
        (el.tagName === 'INPUT' && !/^(?:checkbox|radio|hidden|button|submit)$/i.test(el.type || '')) ||
        el.tagName === 'TEXTAREA' ||
        el.isContentEditable ||
        el.getAttribute?.('role') === 'combobox' ||
        el.getAttribute?.('role') === 'textbox'
      );
    };
    if (isUsableInput(active)) return active;
    for (const el of queryAllDeep(fieldRow, 'input, textarea, [contenteditable="true"], [role="combobox"]')) {
      if (isUsableInput(el)) return el;
    }
    for (const overlay of queryAllDeep(document.body, '.cdk-overlay-pane, [role="listbox"], [role="menu"], [role="dialog"], [class*="dropdown" i], [class*="popup" i], [class*="popover" i], [class*="picker" i], [class*="overlay" i], wrike-popover, wrike-popup, wrike-dropdown')) {
      for (const el of queryAllDeep(overlay, 'input, textarea, [contenteditable="true"], [role="combobox"]')) {
        if (isUsableInput(el)) return el;
      }
    }
    return null;
  }
  function findMatchingUserOption(userName, fieldRow) {
    const target = userName.trim().toLowerCase();
    const searchRoots = [
      ...queryAllDeep(
        document.body,
        '.cdk-overlay-pane, .cdk-overlay-container, [role="listbox"], [role="menu"], [class*="dropdown" i], [class*="popup" i], [class*="popover" i], [class*="picker" i], [class*="suggest" i], wrike-popover, wrike-popup, wrike-dropdown'
      ),
      fieldRow,
    ].filter(Boolean);
    const candidates = [];
    for (const root of searchRoots) {
      for (const el of queryAllDeep(root, '[role="option"], [role="menuitem"], [role="listitem"], [role="checkbox"], li, button, [role="button"], [class*="option" i], [class*="item" i], [class*="user" i]')) {
        if (el === toMeButton || el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') continue;
        const rect = el.getBoundingClientRect?.();
        if (!rect || rect.width <= 0 || rect.height <= 0 || rect.height > 96) continue;
        const text = String(el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim();
        const lower = text.toLowerCase();
        if (!lower || !lower.includes(target)) continue;
        const score = lower === target ? 0 : lower.startsWith(target) ? 1 : 2;
        candidates.push({ el, score, len: lower.length });
      }
    }
    candidates.sort((a, b) => a.score - b.score || a.len - b.len);
    return candidates[0]?.el || null;
  }
  function waitForCondition(checkFn, timeoutMs = 1500, intervalMs = 60) {
    return new Promise(resolve => {
      const immediate = checkFn();
      if (immediate) {
        resolve(immediate);
        return;
      }
      const deadline = Date.now() + timeoutMs;
      const timer = setInterval(() => {
        const hit = checkFn();
        if (hit || Date.now() >= deadline) {
          clearInterval(timer);
          resolve(hit || null);
        }
      }, intervalMs);
    });
  }
  async function handleAssignToMeClick() {
    if (!panel) return;
    const runId = ++assignToMeRunId;
    const userName = resolveCurrentUserName(panel, cachedAssigneeSection || findAssigneeSection(panel));
    if (!userName) {
      setToMeFeedback('No user', '#854b16', false, 2000);
      return;
    }
    setToMeFeedback('To Me…', '#2f3b52', true);
    let field = findCustomFieldRow(panel, 'Assigned within the team');
    if (!field && expandCollapsedMoreFields(panel)) {
      field = await waitForCondition(() => findCustomFieldRow(panel, 'Assigned within the team'), 1200, 70);
      if (runId !== assignToMeRunId) return;
    }
    if (!field) {
      setToMeFeedback('No field', '#854b16', false, 2000);
      return;
    }
    const { row, labelEl, labelRect } = field;
    const rightNodes = queryAllDeep(row, '*').filter(node => {
      if (node === labelEl || node.contains?.(labelEl) || labelEl.contains?.(node)) return false;
      const rect = node.getBoundingClientRect?.();
      return rect && rect.width > 8 && rect.height > 8 && rect.left >= labelRect.right - 8;
    });
    const currentValueText = rightNodes.map(n => String(n.innerText || n.textContent || '')).join(' ').replace(/\s+/g, ' ').trim();
    if (new RegExp(`\\b${userName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(currentValueText)) {
      setToMeFeedback('✓ Assigned', '#176640', false, 1600);
      return;
    }
    const trigger = rightNodes.find(n =>
      n.matches?.('button, [role="button"], input, [tabindex], [contenteditable="true"], [class*="value" i], [class*="empty" i], [class*="control" i]')
    ) || rightNodes[0] || row;
    trigger.scrollIntoView?.({ block: 'nearest' });
    trigger.click?.();
    const input = await waitForCondition(() => findActiveUserPickerInput(row), 1400, 60);
    if (runId !== assignToMeRunId) return;
    if (!input) {
      setToMeFeedback('Open failed', '#854b16', false, 2000);
      return;
    }
    setFieldInputValue(input, userName);
    const option = await waitForCondition(() => findMatchingUserOption(userName, row), 1800, 80);
    if (runId !== assignToMeRunId) return;
    if (!option) {
      setToMeFeedback('Not found', '#854b16', false, 2000);
      return;
    }
    option.scrollIntoView?.({ block: 'nearest' });
    for (const evtName of ['mousedown', 'mouseup']) {
      try { option.dispatchEvent(new MouseEvent(evtName, { bubbles: true, cancelable: true })); } catch {}
    }
    option.click?.();
    await new Promise(resolve => setTimeout(resolve, 180));
    if (runId !== assignToMeRunId) return;
    const confirmBtn = queryAllDeep(document.body, '.cdk-overlay-pane button, [role="dialog"] button').find(btn =>
      btn !== toMeButton && /^(?:done|apply|save|ok)$/i.test(String(btn.textContent || '').trim())
    );
    if (confirmBtn) {
      confirmBtn.click?.();
    } else if (document.activeElement && findActiveUserPickerInput(row)) {
      labelEl.click?.();
    }
    setToMeFeedback('✓ To Me', '#176640', false, 1800);
  }
  function isOverlayOrDialogNode(node) {
    if (!(node instanceof Element)) return false;
    return (
      node.id === 'abw-preview-loading-overlay' ||
      node.tagName === 'DIALOG' ||
      node.tagName === 'WRIKE-PROOFING-APP' ||
      node.tagName === 'PROOFING-VIEWER' ||
      node.getAttribute('role') === 'dialog'
    );
  }
  let anchorVisibilityFrame = 0;
  function handleDocumentMutations(mutations) {
    if (document.hidden || scheduleTimer || rafId) return;
    if (
      !cachedAnchor?.isConnected ||
      !cachedPanel?.isConnected ||
      location.href !== lastHref
    ) {
      schedule();
      return;
    }
    for (const mutation of mutations) {
      for (const node of mutation.addedNodes) {
        if (isOverlayOrDialogNode(node)) {
          schedule();
          return;
        }
      }
      for (const node of mutation.removedNodes) {
        if (isOverlayOrDialogNode(node)) {
          schedule();
          return;
        }
      }
    }
    // Wrike can mutate several subtrees before one paint. Read anchor geometry once per frame.
    if (!anchorVisibilityFrame) {
      anchorVisibilityFrame = requestAnimationFrame(() => {
        anchorVisibilityFrame = 0;
        if (!document.hidden && !scheduleTimer && !rafId && !cachedAnchor?.getBoundingClientRect().width) {
          schedule();
        }
      });
    }
  }
  function start() {
    if (!style.isConnected) (document.head || document.documentElement)?.append(style);
    window.__abwPoObserver.observe(document.documentElement, { childList: true, subtree: true });
    addEventListener('resize', schedule, { passive: true });
    addEventListener('hashchange', schedule);
    addEventListener('popstate', schedule);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) schedule(); });
    schedule();
    setInterval(() => { if (!document.hidden && panel) schedule(); }, 15000);
  }
  window.__abwPoObserver = new MutationObserver(handleDocumentMutations);
  if (document.documentElement) start(); else addEventListener('DOMContentLoaded', start, { once: true });
})();
