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
      .abw-open-prisma, .abw-check-po-btn, .abw-copy-toast { transition: none; }
      .abw-open-prisma:hover, .abw-check-po-btn:hover { transform: none; }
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
    };
  }
  const prismaButton = document.createElement('a');
  prismaButton.className = 'abw-open-prisma';
  prismaButton.textContent = 'Open in Prisma';
  prismaButton.target = '_blank';
  prismaButton.rel = 'noopener noreferrer';
  prismaButton.addEventListener('click', event => event.stopPropagation());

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
    if (!anchor) {bindCachedPanel(null, null); button.remove(); prismaButton.remove(); syncTaskTitle(null); lastBooking = ''; clearPending(true); pendingManualCheck = undefined; expandedMoreFor = ''; lastPanelEl = null; lastPanelFingerprint = ''; lastValues = null; return;}
    syncTaskTitle(panel);
    const host = anchor.closest('dialog:modal') || document.body;
    syncPrismaLink(panel, anchor, host);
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
