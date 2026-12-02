// Evaluated on demand in the selected native webview.
(() => {
  if (location.protocol !== "https:" || !/(^|\.)wrike\.com$/i.test(location.hostname)) return null;
  const nav = performance.getEntriesByType("navigation")[0];
  if (!nav) return null;
  const timing = {
    firstByteMs: nav.responseStart > 0 ? Math.round(nav.responseStart) : null,
    loadMs: nav.loadEventEnd > 0 ? Math.round(nav.loadEventEnd) : null,
    cached: 0,
    transferred: 0,
    unknown: 0,
  };
  for (const resource of performance.getEntriesByType("resource")) {
    if (!/^https?:\/\//i.test(resource.name)) continue;
    if (resource.transferSize > 0) {
      timing.transferred++;
    } else if (resource.deliveryType === "cache" ||
      (resource.workerStart === 0 && resource.transferSize === 0 && resource.decodedBodySize > 0)) {
      timing.cached++;
    } else {
      timing.unknown++;
    }
  }
  return timing;
})();
