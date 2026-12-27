const fs = require('fs');
const http = require('http');
const https = require('https');
const path = require('path');

const SENSITIVE_KEY_RE = /^(password|passwordhash|salt|otp|otphash|accesstoken|refreshtoken|token|secret|jwtsecret|mongodburi|smtppass)$/i;
const AUTO_INTERVAL_MS = 15 * 60 * 1000;
const CHANGE_DEBOUNCE_MS = 10 * 1000;

function sanitizeValue(value) {
  if (Array.isArray(value)) return value.map(sanitizeValue);
  if (value && typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      if (SENSITIVE_KEY_RE.test(k)) continue;
      out[k] = sanitizeValue(v);
    }
    return out;
  }
  return value;
}

function safeFolderName(name) {
  const cleaned = String(name || 'Hotel')
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60);
  return cleaned || 'Hotel';
}

function localDateStamp(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function writeAtomic(filePath, content) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmpPath = `${filePath}.tmp`;
  fs.writeFileSync(tmpPath, content, 'utf8');
  fs.renameSync(tmpPath, filePath);
}

function csvCell(val) {
  if (val === null || val === undefined) return '';
  if (typeof val === 'object') return `"${JSON.stringify(val).replace(/"/g, '""')}"`;
  const str = String(val);
  if (/[",\r\n]/.test(str)) return `"${str.replace(/"/g, '""')}"`;
  return str;
}

function toCsv(rows, columns) {
  const header = columns.map((c) => csvCell(c.label)).join(',');
  const lines = rows.map((row) =>
    columns.map((c) => csvCell(typeof c.get === 'function' ? c.get(row) : row[c.key])).join(',')
  );
  // UTF-8 BOM so Microsoft Excel renders INR symbol and Indic text cleanly
  return `\uFEFF${[header, ...lines].join('\r\n')}\r\n`;
}

function money(minor) {
  const n = Number(minor);
  return Number.isFinite(n) ? (n / 100).toFixed(2) : '';
}

function apiGetJson(apiBaseUrl, apiPath, token, timeoutMs = 15000) {
  return new Promise((resolve) => {
    let target;
    try {
      target = new URL(apiPath, apiBaseUrl);
    } catch (err) {
      resolve({ ok: false, status: 0, error: err.message });
      return;
    }

    const isHttps = target.protocol === 'https:';
    const transport = isHttps ? https : http;
    const req = transport.request(
      {
        protocol: target.protocol,
        hostname: target.hostname,
        port: target.port || (isHttps ? 443 : 80),
        method: 'GET',
        path: target.pathname + target.search,
        headers: {
          Accept: 'application/json',
          Authorization: `Bearer ${token}`,
        },
        timeout: timeoutMs,
      },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          const raw = Buffer.concat(chunks).toString('utf8');
          if (res.statusCode < 200 || res.statusCode >= 300) {
            resolve({ ok: false, status: res.statusCode, error: `HTTP ${res.statusCode}` });
            return;
          }
          try {
            const parsed = JSON.parse(raw);
            // Unwrap standard Kalas API envelope { success, data }
            const data = parsed && typeof parsed === 'object' && 'data' in parsed ? parsed.data : parsed;
            resolve({ ok: true, status: res.statusCode, data });
          } catch (err) {
            resolve({ ok: false, status: res.statusCode, error: `Invalid JSON: ${err.message}` });
          }
        });
      }
    );

    req.on('timeout', () => {
      req.destroy();
      resolve({ ok: false, status: 0, error: 'Request timed out' });
    });
    req.on('error', (err) => {
      resolve({ ok: false, status: 0, error: err.message });
    });
    req.end();
  });
}

function buildEndpoints(branchId) {
  const bq = branchId ? `?branchId=${encodeURIComponent(branchId)}` : '';
  const stockQ = branchId
    ? `?branchId=${encodeURIComponent(branchId)}&period=ALL`
    : '?period=ALL';
  return [
    { key: 'settings', path: '/api/v1/business/settings' },
    { key: 'menu_categories', path: '/api/v1/menu/categories' },
    { key: 'menu_items', path: '/api/v1/menu/items' },
    { key: 'floor_sections', path: `/api/v1/tables/sections${bq}` },
    { key: 'tables', path: `/api/v1/tables${bq}` },
    { key: 'kitchen_stations', path: `/api/v1/kitchen/stations${bq}` },
    { key: 'staff', path: `/api/v1/staff${bq}` },
    { key: 'staff_shifts', path: `/api/v1/staff/shifts${bq}` },
    { key: 'orders', path: `/api/v1/orders${bq}` },
    { key: 'bills', path: `/api/v1/bills${bq}` },
    { key: 'payments', path: `/api/v1/payments${bq}` },
    { key: 'cash_shifts', path: `/api/v1/cash-shifts${bq}` },
    { key: 'expenses', path: `/api/v1/expenses${bq}` },
    { key: 'stock_summary', path: `/api/v1/inventory/summary${bq}` },
    { key: 'stock_entries', path: `/api/v1/inventory/purchase-summary${stockQ}` },
    { key: 'kitchen_tickets', path: `/api/v1/kitchen/tickets${bq}` },
    { key: 'approvals', path: `/api/v1/approvals${bq}` },
    { key: 'customers', path: '/api/v1/customers' },
    { key: 'feedback', path: `/api/v1/feedback${bq}` },
    { key: 'coupons', path: '/api/v1/business/coupons' },
    { key: 'campaigns', path: '/api/v1/business/campaigns' },
    { key: 'waiter_calls', path: `/api/v1/waiter/calls${bq}` },
    { key: 'day_closes', path: `/api/v1/reports/day-closes${bq}` },
    { key: 'audit_logs', path: `/api/v1/business/audit-logs${bq}` },
  ];
}

function writeCsvExports(dir, datasets) {
  if (Array.isArray(datasets.orders)) {
    writeAtomic(
      path.join(dir, 'orders.csv'),
      toCsv(datasets.orders, [
        { label: 'Order #', key: 'orderNumber' },
        { label: 'Type', key: 'orderType' },
        { label: 'Status', key: 'status' },
        { label: 'Table', key: 'tableNumber' },
        { label: 'Customer', key: 'customerName' },
        { label: 'Phone', key: 'customerPhone' },
        { label: 'Items Count', get: (o) => (Array.isArray(o.items) ? o.items.length : 0) },
        { label: 'Subtotal (INR)', get: (o) => money(o.totals?.subtotalMinor) },
        { label: 'Discount (INR)', get: (o) => money(o.totals?.discountMinor) },
        { label: 'Tax (INR)', get: (o) => money(o.totals?.taxMinor) },
        { label: 'Service Charge (INR)', get: (o) => money(o.totals?.serviceChargeMinor) },
        { label: 'Total (INR)', get: (o) => money(o.totals?.totalMinor) },
        { label: 'Created At', key: 'createdAt' },
      ])
    );
  }

  if (Array.isArray(datasets.bills)) {
    writeAtomic(
      path.join(dir, 'bills.csv'),
      toCsv(datasets.bills, [
        { label: 'Invoice #', key: 'invoiceNumber' },
        { label: 'Order #', key: 'orderNumber' },
        { label: 'Table', key: 'tableNumber' },
        { label: 'Customer', key: 'customerName' },
        { label: 'Status', key: 'status' },
        { label: 'Subtotal (INR)', get: (b) => money(b.subtotalMinor) },
        { label: 'Discount (INR)', get: (b) => money(b.discountMinor) },
        { label: 'GST (INR)', get: (b) => money(b.taxMinor) },
        { label: 'Service Charge (INR)', get: (b) => money(b.serviceChargeMinor) },
        { label: 'Total (INR)', get: (b) => money(b.totalMinor) },
        { label: 'Paid (INR)', get: (b) => money(b.paidMinor) },
        { label: 'Issued At', key: 'issuedAt' },
      ])
    );
  }

  if (Array.isArray(datasets.payments)) {
    writeAtomic(
      path.join(dir, 'payments.csv'),
      toCsv(datasets.payments, [
        { label: 'Payment ID', key: 'id' },
        { label: 'Invoice ID', key: 'invoiceId' },
        { label: 'Method', key: 'method' },
        { label: 'Status', key: 'status' },
        { label: 'Amount (INR)', get: (p) => money(p.amountMinor) },
        { label: 'Reference', key: 'providerReference' },
        { label: 'Captured By', key: 'capturedBy' },
        { label: 'Captured At', key: 'capturedAt' },
      ])
    );
  }

  if (Array.isArray(datasets.expenses)) {
    writeAtomic(
      path.join(dir, 'expenses.csv'),
      toCsv(datasets.expenses, [
        { label: 'Date', key: 'incurredAt' },
        { label: 'Category', key: 'category' },
        { label: 'Description', key: 'description' },
        { label: 'Amount (INR)', get: (e) => money(e.amountMinor) },
        { label: 'Recorded By', key: 'recordedBy' },
        { label: 'Reference', key: 'referenceId' },
      ])
    );
  }

  const stockRows = Array.isArray(datasets.stock_entries?.entries)
    ? datasets.stock_entries.entries
    : Array.isArray(datasets.stock_entries)
      ? datasets.stock_entries
      : null;
  if (stockRows) {
    writeAtomic(
      path.join(dir, 'stock_entries.csv'),
      toCsv(stockRows, [
        { label: 'Date', key: 'purchasedAt' },
        { label: 'Item', key: 'itemName' },
        { label: 'Quantity', key: 'quantity' },
        { label: 'Unit', key: 'unit' },
        { label: 'Total Cost (INR)', get: (s) => money(s.totalCostMinor) },
        { label: 'Supplier', key: 'supplierName' },
        { label: 'Added By', key: 'recordedBy' },
        { label: 'Notes', key: 'notes' },
      ])
    );
  }

  if (Array.isArray(datasets.menu_items)) {
    writeAtomic(
      path.join(dir, 'menu_items.csv'),
      toCsv(datasets.menu_items, [
        { label: 'Code', key: 'shortCode' },
        { label: 'Name', key: 'name' },
        { label: 'Category', key: 'categoryName' },
        { label: 'Veg', key: 'vegetarian' },
        { label: 'Diet', key: 'dietaryType' },
        { label: 'Dine-In Price (INR)', get: (m) => money(m.basePriceMinor ?? m.priceMinor) },
        { label: 'GST (%)', get: (m) => (Number(m.taxRateBps ?? 0) / 100).toFixed(2) },
        { label: 'Available', key: 'available' },
        { label: 'Station', key: 'station' },
      ])
    );
  }

  if (Array.isArray(datasets.tables)) {
    writeAtomic(
      path.join(dir, 'tables.csv'),
      toCsv(datasets.tables, [
        { label: 'Area', key: 'sectionName' },
        { label: 'Table', key: 'tableNumber' },
        { label: 'Chairs', key: 'capacity' },
        { label: 'Status', key: 'status' },
        { label: 'Assigned Waiter', key: 'assignedWaiterName' },
      ])
    );
  }

  if (Array.isArray(datasets.staff)) {
    writeAtomic(
      path.join(dir, 'staff.csv'),
      toCsv(datasets.staff, [
        { label: 'Name', key: 'fullName' },
        { label: 'Email', key: 'email' },
        { label: 'Phone', key: 'phone' },
        { label: 'Role', key: 'role' },
        { label: 'Status', key: 'status' },
        { label: 'On Duty', key: 'onDuty' },
      ])
    );
  }

  if (Array.isArray(datasets.customers)) {
    writeAtomic(
      path.join(dir, 'customers.csv'),
      toCsv(datasets.customers, [
        { label: 'Name', key: 'fullName' },
        { label: 'Phone', key: 'phone' },
        { label: 'Email', key: 'email' },
        { label: 'Visits', key: 'visitCount' },
        { label: 'Points', key: 'loyaltyPoints' },
      ])
    );
  }

  if (Array.isArray(datasets.audit_logs)) {
    writeAtomic(
      path.join(dir, 'audit_logs.csv'),
      toCsv(datasets.audit_logs, [
        { label: 'Timestamp', key: 'createdAt' },
        { label: 'Action', key: 'action' },
        { label: 'Actor Email', key: 'actorEmail' },
        { label: 'Role', key: 'actorRole' },
        { label: 'Resource', key: 'resourceType' },
        { label: 'Resource ID', key: 'resourceId' },
        { label: 'Reason', key: 'reason' },
      ])
    );
  }
}

function createLocalBackupManager({ getApiBaseUrl, getBaseDir }) {
  // Strictly in-memory session state — auth token is NEVER written to disk
  let authToken = null;
  let activeBranchId = null;
  let hotelFolderName = 'Hotel';
  let lastBackupDir = null;
  let lastStatus = null;
  let runningPromise = null;
  let debounceTimer = null;
  let intervalTimer = null;
  let firstSyncDoneForToken = false;

  function ensureBaseDir() {
    const base = getBaseDir();
    fs.mkdirSync(base, { recursive: true });
    return base;
  }

  function startInterval() {
    if (intervalTimer) return;
    intervalTimer = setInterval(() => {
      if (authToken) {
        runBackup('scheduled').catch(() => {});
      }
    }, AUTO_INTERVAL_MS);
  }

  function stopTimers() {
    if (debounceTimer) {
      clearTimeout(debounceTimer);
      debounceTimer = null;
    }
    if (intervalTimer) {
      clearInterval(intervalTimer);
      intervalTimer = null;
    }
  }

  function noteAuth(token, branchId) {
    if (!token) return;
    const isNewToken = token !== authToken;
    authToken = token;
    if (branchId) activeBranchId = branchId;
    startInterval();
    if (isNewToken) {
      firstSyncDoneForToken = false;
      scheduleBackup('login', 2500);
    }
  }

  function clearAuth() {
    authToken = null;
    activeBranchId = null;
    firstSyncDoneForToken = false;
    stopTimers();
  }

  function scheduleBackup(reason = 'change', delayMs = CHANGE_DEBOUNCE_MS) {
    if (!authToken) return;
    if (debounceTimer) clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
      debounceTimer = null;
      runBackup(reason).catch(() => {});
    }, delayMs);
  }

  async function runBackup(reason = 'manual') {
    if (!authToken) {
      return { ok: false, error: 'Please sign in first to run a local backup.' };
    }
    if (runningPromise) return runningPromise;

    runningPromise = (async () => {
      const apiBaseUrl = getApiBaseUrl();
      const tokenSnapshot = authToken;
      const branchSnapshot = activeBranchId;
      const endpoints = buildEndpoints(branchSnapshot);

      const results = await Promise.all(
        endpoints.map(async (ep) => ({
          key: ep.key,
          res: await apiGetJson(apiBaseUrl, ep.path, tokenSnapshot),
        }))
      );

      const datasets = {};
      const counts = {};
      const skipped = [];

      for (const { key, res } of results) {
        if (res.ok) {
          const clean = sanitizeValue(res.data);
          datasets[key] = clean;
          if (Array.isArray(clean)) {
            counts[key] = clean.length;
          } else if (clean && typeof clean === 'object' && Array.isArray(clean.entries)) {
            counts[key] = clean.entries.length;
          } else {
            counts[key] = clean ? 1 : 0;
          }
        } else {
          skipped.push({ key, error: res.error });
        }
      }

      if (Object.keys(datasets).length === 0) {
        return {
          ok: false,
          error: `Could not fetch data from ${apiBaseUrl} (backend unreachable or session expired).`,
        };
      }

      const detectedName =
        datasets.settings?.hotelName ||
        datasets.settings?.businessName ||
        datasets.settings?.legalName ||
        datasets.settings?.name ||
        hotelFolderName;
      hotelFolderName = safeFolderName(detectedName);

      const baseDir = ensureBaseDir();
      const hotelDir = path.join(baseDir, hotelFolderName);
      const latestDir = path.join(hotelDir, 'Latest');
      const dailyDir = path.join(hotelDir, 'Backups', localDateStamp());

      for (const targetDir of [latestDir, dailyDir]) {
        fs.mkdirSync(targetDir, { recursive: true });
        for (const [key, data] of Object.entries(datasets)) {
          writeAtomic(path.join(targetDir, `${key}.json`), JSON.stringify(data, null, 2));
        }
        writeCsvExports(targetDir, datasets);
      }

      const status = {
        ok: true,
        hotelName: hotelFolderName,
        reason,
        savedAt: new Date().toISOString(),
        folder: hotelDir,
        latestFolder: latestDir,
        dailyFolder: dailyDir,
        datasetsSaved: Object.keys(datasets).length,
        counts,
        skippedCount: skipped.length,
        skipped,
      };

      writeAtomic(path.join(hotelDir, 'sync-status.json'), JSON.stringify(status, null, 2));
      lastBackupDir = hotelDir;
      lastStatus = status;
      firstSyncDoneForToken = true;
      return status;
    })().finally(() => {
      runningPromise = null;
    });

    return runningPromise;
  }

  function getTargetFolder() {
    if (lastBackupDir && fs.existsSync(lastBackupDir)) return lastBackupDir;
    return ensureBaseDir();
  }

  function getStatus() {
    return {
      loggedIn: Boolean(authToken),
      syncedOnce: firstSyncDoneForToken,
      folder: getTargetFolder(),
      lastStatus,
    };
  }

  return {
    noteAuth,
    clearAuth,
    scheduleBackup,
    runBackup,
    getTargetFolder,
    getStatus,
    stopTimers,
  };
}

module.exports = { createLocalBackupManager };
