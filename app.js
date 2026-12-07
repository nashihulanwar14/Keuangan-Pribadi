/**
 * =========================================================================
 * KAS PRIBADI WEB APP — ENGINE v4.0.2 (FINAL AUDIT)
 * - Sinkronisasi Cloud Master_Config (Preset, Target Tabungan, Rutin, Tema)
 * - 3 Palet Warna Terpadu (Forest, Obsidian, Cobalt) + Dark/Light Mode
 * - Offline Queue anti-duplikat (client_ref) + Cache Instan 0 Detik
 * - Pecah 1 Nota, Cairkan Investasi (Realized PnL), Batas Belanja Harian
 * - Filter Rentang Tanggal Bebas, Ekspor CSV & Rekap Tahunan
 * =========================================================================
 */

const DEFAULT_API_URL = "https://script.google.com/macros/s/AKfycbzzWQKdIUKLDoe0DxnPpN9aJTiirlcpNgnKPsXtY3iJHGYx7P2It1GVg0y7T4a9dpTrPg/exec";

const STORAGE_KEYS = {
  TOKEN: 'kp_auth_token_v1',
  EXPIRES: 'kp_auth_exp_v1',
  PRIVACY: 'kp_privacy_mode_v1',
  API_URL: 'kp_custom_api_url_v1',
  THEME: 'kp_theme_v2',
  APP_NAME: 'kp_app_name_v2',
  USER_NAME: 'kp_user_name_v2',
  PALETTE: 'kp_palette_v4',
  AUTOLOCK: 'kp_autolock_v3',
  LAST_ACTIVE: 'kp_last_active_v3',
  PRESETS: 'kp_presets_v3',
  GOALS: 'kp_goals_v4',
  RECURRING: 'kp_recurring_v4',
  OFFLINE_QUEUE: 'kp_offline_queue_v4',
  LAST_FX: 'kp_last_fx_v3',
  CACHE_PREFIX: 'kp_cache_v4_'
};

const PALETTE_META = {
  forest:   { light: '#f4f5f0', dark: '#0a0e0c' },
  obsidian: { light: '#f7f5f0', dark: '#080b12' },
  cobalt:   { light: '#f3f6fa', dark: '#090d14' }
};

const MONTH_NAMES = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
];
const DAY_SHORT = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];

const TAB_ORDER = ['beranda', 'dompet', 'catat', 'analisa'];
const CATAT_MODES = ['keluar', 'masuk', 'transfer', 'pecah', 'split'];
const FAVORITE_LIQUID_IDS = ['ACC-01', 'ACC-06', 'ACC-04', 'ACC-02'];

const DEFAULT_PRESETS = [
  { label: 'Kopi Ijo', nominal: 7000, akun_id: 'ACC-01', category_id: 'CAT-05' },
  { label: 'Makan', nominal: 15000, akun_id: 'ACC-01', category_id: 'CAT-05' },
  { label: 'Parkir', nominal: 2000, akun_id: 'ACC-01', category_id: 'CAT-07' },
  { label: 'Bensin', nominal: 30000, akun_id: 'ACC-01', category_id: 'CAT-07' }
];

const state = {
  pinBuffer: '',
  pinBusy: false,
  activeTab: 'beranda',
  analisaView: 'bulanan',
  catatMode: 'keluar',
  transferSubType: 'Transfer',
  trxFilter: 'ALL',
  privacy: localStorage.getItem(STORAGE_KEYS.PRIVACY) === '1',
  activeMonth: getJakartaYearMonth(),
  data: null,
  charts: { networth: null, donut: null, trend: null },
  calcExpr: '',
  prevNums: {},
  successTimer: null,
  activeLedgerAccId: '',
  openSwipeEl: null,
  flushingQueue: false
};

/* =========================================================================
 * 1. HAPTICS, RIPPLE, PALET WARNA, TEMA & BRANDING
 * ========================================================================= */
function haptic(pattern = 10) {
  try { if (navigator.vibrate) navigator.vibrate(pattern); } catch (_) {}
}

document.addEventListener('pointerdown', (e) => {
  const btn = e.target.closest('.btn-spring');
  if (!btn) return;
  const rect = btn.getBoundingClientRect();
  const size = Math.max(rect.width, rect.height);
  const wave = document.createElement('span');
  wave.className = 'ripple-wave';
  wave.style.width = wave.style.height = size + 'px';
  wave.style.left = (e.clientX - rect.left - size / 2) + 'px';
  wave.style.top = (e.clientY - rect.top - size / 2) + 'px';
  btn.appendChild(wave);
  setTimeout(() => wave.remove(), 440);
});

function getAccentHex() {
  return getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#15803d';
}

function getCurrentPalette() {
  const pal = localStorage.getItem(STORAGE_KEYS.PALETTE) || 'forest';
  return PALETTE_META[pal] ? pal : 'forest';
}

function updatePaletteButtonsUI() {
  const activePal = getCurrentPalette();
  ['forest', 'obsidian', 'cobalt'].forEach(p => {
    const btn = document.getElementById('pal-btn-' + p);
    if (!btn) return;
    if (p === activePal) {
      btn.classList.add('border-[color:var(--accent)]', 'accent-soft');
      btn.classList.remove('border-transparent', 'surface-muted');
    } else {
      btn.classList.remove('border-[color:var(--accent)]', 'accent-soft');
      btn.classList.add('border-transparent', 'surface-muted');
    }
  });
}

function updateMetaThemeColor() {
  const isDark = document.documentElement.classList.contains('dark');
  const pal = getCurrentPalette();
  const pair = PALETTE_META[pal] || PALETTE_META.forest;
  const meta = document.getElementById('meta-theme-color');
  if (meta) meta.setAttribute('content', isDark ? pair.dark : pair.light);
}

function setPalette(pal, syncCloud = true) {
  if (!PALETTE_META[pal]) return;
  haptic(10);
  localStorage.setItem(STORAGE_KEYS.PALETTE, pal);
  document.documentElement.setAttribute('data-palette', pal);
  updateMetaThemeColor();
  updatePaletteButtonsUI();
  if (state.data && state.activeTab === 'analisa') renderCharts();
  if (syncCloud && state.data) {
    syncAppPrefsToCloud();
  }
}

function applyBranding() {
  const appName = localStorage.getItem(STORAGE_KEYS.APP_NAME) || 'Kas Pribadi';
  const userName = localStorage.getItem(STORAGE_KEYS.USER_NAME) || 'Budhi';
  document.title = appName;
  document.querySelectorAll('.app-brand-name').forEach(el => { el.textContent = appName; });

  const hour = Number(new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Jakarta', hour: '2-digit', hour12: false
  }).format(new Date()));

  let greet = 'Halo';
  if (hour >= 4 && hour < 11) greet = 'Selamat Pagi';
  else if (hour >= 11 && hour < 15) greet = 'Selamat Siang';
  else if (hour >= 15 && hour < 18) greet = 'Selamat Sore';
  else greet = 'Selamat Malam';

  const el = document.getElementById('header-greeting');
  if (el) el.textContent = `${greet}, ${userName}`;
  updatePinFooterLabel();
}

async function syncAppPrefsToCloud() {
  const prefs = {
    app_name: localStorage.getItem(STORAGE_KEYS.APP_NAME) || 'Kas Pribadi',
    user_name: localStorage.getItem(STORAGE_KEYS.USER_NAME) || 'Budhi',
    palette: getCurrentPalette()
  };
  await saveConfigToCloud('app_prefs', prefs, false);
}

async function saveBrandingPrefs() {
  const appName = document.getElementById('pref-app-name').value.trim() || 'Kas Pribadi';
  const userName = document.getElementById('pref-user-name').value.trim() || 'Budhi';
  localStorage.setItem(STORAGE_KEYS.APP_NAME, appName);
  localStorage.setItem(STORAGE_KEYS.USER_NAME, userName);
  saveAutoLockPref(false);
  applyBranding();
  haptic([10, 25, 10]);
  showToast('Tampilan disimpan & disinkronkan');
  await syncAppPrefsToCloud();
}

function getAutoLockMode() {
  return localStorage.getItem(STORAGE_KEYS.AUTOLOCK) || '7d';
}

function saveAutoLockPref(notify = true) {
  const sel = document.getElementById('pref-autolock');
  if (!sel) return;
  localStorage.setItem(STORAGE_KEYS.AUTOLOCK, sel.value);
  localStorage.setItem(STORAGE_KEYS.LAST_ACTIVE, String(Date.now()));
  updatePinFooterLabel();
  if (notify) {
    haptic(10);
    showToast('Mode kunci PIN diperbarui');
  }
}

function updatePinFooterLabel() {
  const el = document.getElementById('pin-footer-mode');
  if (!el) return;
  const labels = {
    '7d': 'v4.0 • Sesi aktif 7 hari di perangkat ini',
    '1m': 'v4.0 • Auto-Lock aktif (1 menit)',
    '3m': 'v4.0 • Auto-Lock aktif (3 menit)',
    'always': 'v4.0 • Wajib PIN setiap kali buka aplikasi'
  };
  el.textContent = labels[getAutoLockMode()] || labels['7d'];
}

function toggleTheme() {
  haptic(10);
  const isDark = document.documentElement.classList.toggle('dark');
  localStorage.setItem(STORAGE_KEYS.THEME, isDark ? 'dark' : 'light');
  updateThemeIcon();
  if (state.data && state.activeTab === 'analisa') renderCharts();
}

function updateThemeIcon() {
  const isDark = document.documentElement.classList.contains('dark');
  document.querySelectorAll('.btn-theme-toggle').forEach(btn => {
    btn.innerHTML = `<i data-lucide="${isDark ? 'sun' : 'moon'}" class="w-4 h-4"></i>`;
  });
  updateMetaThemeColor();
  lucide.createIcons();
}

/* =========================================================================
 * 2. UTILITAS DASAR, CACHE LOKAL, CLOUD CONFIG & FORMATTER
 * ========================================================================= */
function getApiUrl() {
  return localStorage.getItem(STORAGE_KEYS.API_URL) || DEFAULT_API_URL;
}

function getJakartaDateByOffset(daysOffset = 0) {
  const d = new Date(Date.now() + daysOffset * 86400000);
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric', month: '2-digit', day: '2-digit'
  }).formatToParts(d);
  return `${parts.find(p => p.type === 'year').value}-${parts.find(p => p.type === 'month').value}-${parts.find(p => p.type === 'day').value}`;
}

function getJakartaYearMonth() {
  return getJakartaDateByOffset(0).slice(0, 7);
}

function makeClientRef(prefix = 'Q') {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function formatMonthLabel(ym) {
  const [y, m] = ym.split('-').map(Number);
  return `${MONTH_NAMES[(m || 1) - 1]} ${y}`;
}

function formatDateGroupHeader(dateStr) {
  const today = getJakartaDateByOffset(0);
  const yesterday = getJakartaDateByOffset(-1);
  if (dateStr === today) return 'Hari Ini';
  if (dateStr === yesterday) return 'Kemarin';
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  return `${DAY_SHORT[dt.getDay()]}, ${d} ${MONTH_NAMES[(m || 1) - 1].slice(0, 3)} ${y}`;
}

function formatRp(num, allowHide = true) {
  if (allowHide && state.privacy) return 'Rp•••.•••';
  const n = Math.round(Number(num || 0));
  const sign = n < 0 ? '-' : '';
  return sign + 'Rp' + Math.abs(n).toLocaleString('id-ID');
}

function formatSignedRp(num, allowHide = true) {
  if (allowHide && state.privacy) return 'Rp•••';
  const n = Math.round(Number(num || 0));
  const sign = n > 0 ? '+' : (n < 0 ? '-' : '');
  return sign + 'Rp' + Math.abs(n).toLocaleString('id-ID');
}

function animateMoney(elId, targetVal, signed = false) {
  const el = document.getElementById(elId);
  if (!el) return;
  const fmt = v => signed ? formatSignedRp(v) : formatRp(v);
  if (state.privacy) {
    el.textContent = fmt(targetVal);
    state.prevNums[elId] = targetVal;
    return;
  }
  const fromVal = state.prevNums[elId] ?? targetVal;
  const toVal = Math.round(Number(targetVal || 0));
  state.prevNums[elId] = toVal;
  if (fromVal === toVal) { el.textContent = fmt(toVal); return; }

  const duration = 230;
  const start = performance.now();
  function frame(now) {
    const p = Math.min(1, (now - start) / duration);
    const eased = 1 - Math.pow(1 - p, 3);
    el.textContent = fmt(Math.round(fromVal + (toVal - fromVal) * eased));
    if (p < 1) requestAnimationFrame(frame);
    else el.textContent = fmt(toVal);
  }
  requestAnimationFrame(frame);
}

function parseRupiahInput(str) {
  const cleaned = String(str || '').replace(/[^\d]/g, '');
  return cleaned ? Number(cleaned) : 0;
}

function formatRupiahInput(el) {
  const val = parseRupiahInput(el.value);
  el.value = val > 0 ? val.toLocaleString('id-ID') : '';
}

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function showToast(msg, type = 'success') {
  const box = document.getElementById('toast-container');
  const el = document.createElement('div');
  const palette = type === 'error'
    ? 'bg-rose-600 text-white'
    : (type === 'info' ? 'bg-slate-900 dark:bg-slate-700 text-white' : 'bg-emerald-600 text-white');
  el.className = `${palette} px-4 py-2.5 rounded-2xl shadow-lg text-xs font-bold toast-in pointer-events-auto`;
  el.textContent = msg;
  box.appendChild(el);
  setTimeout(() => { el.remove(); }, 3000);
}

function showSuccessOverlay(title, amountText, detailText) {
  haptic([12, 30, 16]);
  document.getElementById('suc-title').textContent = title;
  document.getElementById('suc-amount').textContent = amountText;
  document.getElementById('suc-detail').textContent = detailText;
  document.getElementById('success-overlay').classList.remove('hidden');
  clearTimeout(state.successTimer);
  state.successTimer = setTimeout(hideSuccessOverlay, 1350);
}

function hideSuccessOverlay() {
  clearTimeout(state.successTimer);
  document.getElementById('success-overlay').classList.add('hidden');
}

function setLoading(isLoading, statusText) {
  document.getElementById('loading-bar').classList.toggle('hidden', !isLoading);
  document.querySelectorAll('.btn-refresh-icon svg').forEach(icon => {
    icon.classList.toggle('animate-spin', isLoading);
  });
  if (statusText) document.getElementById('header-sync-status').textContent = statusText;
}

function saveCache(ym, data) {
  try {
    localStorage.setItem(STORAGE_KEYS.CACHE_PREFIX + ym, JSON.stringify({ ts: Date.now(), data }));
  } catch (_) {}
}

function loadCache(ym) {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.CACHE_PREFIX + ym);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && parsed.data ? parsed.data : null;
  } catch (_) { return null; }
}

function clearLocalCache() {
  Object.keys(localStorage).forEach(k => {
    if (k.startsWith(STORAGE_KEYS.CACHE_PREFIX) || k.startsWith('kp_cache_v3_')) {
      localStorage.removeItem(k);
    }
  });
  showToast('Cache lokal dibersihkan', 'info');
  refreshData();
}

function hydrateCloudConfig(cfg) {
  if (!cfg || typeof cfg !== 'object') return;
  if (Array.isArray(cfg.presets)) {
    localStorage.setItem(STORAGE_KEYS.PRESETS, JSON.stringify(cfg.presets));
  }
  if (Array.isArray(cfg.goals)) {
    localStorage.setItem(STORAGE_KEYS.GOALS, JSON.stringify(cfg.goals));
  }
  if (Array.isArray(cfg.recurring)) {
    localStorage.setItem(STORAGE_KEYS.RECURRING, JSON.stringify(cfg.recurring));
  }
  if (cfg.app_prefs && typeof cfg.app_prefs === 'object') {
    if (cfg.app_prefs.app_name) localStorage.setItem(STORAGE_KEYS.APP_NAME, cfg.app_prefs.app_name);
    if (cfg.app_prefs.user_name) localStorage.setItem(STORAGE_KEYS.USER_NAME, cfg.app_prefs.user_name);
    if (cfg.app_prefs.palette && PALETTE_META[cfg.app_prefs.palette]) {
      localStorage.setItem(STORAGE_KEYS.PALETTE, cfg.app_prefs.palette);
      document.documentElement.setAttribute('data-palette', cfg.app_prefs.palette);
      updateMetaThemeColor();
    }
    applyBranding();
  }
}

async function saveConfigToCloud(key, value, notifyErr = true) {
  try {
    const res = await apiCall('saveConfig', { key, value, include_data: false });
    if (res.ok && res.config && state.data) {
      state.data.config = res.config;
      saveCache(state.data.active_month || state.activeMonth, state.data);
    }
    return true;
  } catch (err) {
    if (notifyErr) showToast('Tersimpan lokal (sinkronisasi cloud tertunda)', 'info');
    return false;
  }
}

/* =========================================================================
 * 3. OFFLINE QUEUE (ANTREAN TRANSAKSI ANTI-DUPLIKAT)
 * ========================================================================= */
function getOfflineQueue() {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.OFFLINE_QUEUE);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch (_) { return []; }
}

function saveOfflineQueue(list) {
  localStorage.setItem(STORAGE_KEYS.OFFLINE_QUEUE, JSON.stringify(list));
  updateOfflineQueueBanner();
}

function enqueueOfflineAction(action, payload, label) {
  const queue = getOfflineQueue();
  queue.push({ id: payload.client_ref || makeClientRef('Q'), action, payload, label, queued_at: Date.now() });
  saveOfflineQueue(queue);
}

function updateOfflineQueueBanner() {
  const q = getOfflineQueue();
  const banner = document.getElementById('offline-queue-banner');
  const txt = document.getElementById('offline-queue-text');
  if (!banner) return;
  if (q.length > 0) {
    banner.classList.remove('hidden');
    txt.textContent = `${q.length} catatan tersimpan di antrean offline — siap dikirim saat online`;
  } else {
    banner.classList.add('hidden');
  }
}

function isNetworkError(err) {
  if (!navigator.onLine) return true;
  if (!err) return false;
  if (err.isNetwork) return true;
  const msg = String(err.message || err).toLowerCase();
  return err.name === 'TypeError' || msg.includes('failed to fetch') || msg.includes('network') || msg.includes('load failed');
}

async function flushOfflineQueue(manualTrigger = false) {
  const queue = getOfflineQueue();
  if (queue.length === 0 || state.flushingQueue) {
    if (manualTrigger && queue.length === 0) showToast('Tidak ada antrean offline', 'info');
    return;
  }
  if (!navigator.onLine) {
    if (manualTrigger) showToast('Masih offline — sambungkan internet lalu coba lagi', 'error');
    return;
  }

  state.flushingQueue = true;
  setLoading(true, `Mengirim ${queue.length} antrean...`);
  let sentCount = 0;
  let lastBootstrap = null;
  const remaining = [];

  for (let i = 0; i < queue.length; i++) {
    const item = queue[i];
    try {
      const payload = Object.assign({}, item.payload, { active_month: state.activeMonth });
      const res = await apiCall(item.action, payload);
      if (res.ok) {
        sentCount++;
        if (res.data) lastBootstrap = res.data;
      } else {
        showToast(`Antrean "${item.label}" ditolak server: ${res.error}`, 'error');
      }
    } catch (err) {
      if (isNetworkError(err)) {
        remaining.push(...queue.slice(i));
        break;
      } else {
        showToast(`Antrean "${item.label}" gagal: ${err.message}`, 'error');
      }
    }
  }

  saveOfflineQueue(remaining);
  state.flushingQueue = false;

  if (lastBootstrap) {
    state.data = lastBootstrap;
    hydrateCloudConfig(lastBootstrap.config);
    saveCache(state.activeMonth, lastBootstrap);
    renderAll();
  }
  setLoading(false, remaining.length > 0 ? `${remaining.length} tertunda` : 'Semua antrean terkirim');
  if (sentCount > 0) showToast(`${sentCount} catatan offline berhasil disinkronkan!`);
}

window.addEventListener('online', () => {
  if (getOfflineQueue().length > 0) flushOfflineQueue(false);
});

/* =========================================================================
 * 4. ICON & STYLE MAPS (HARMONIS SESUAI PALET)
 * ========================================================================= */
function getGroupStyle(kelompok) {
  const k = String(kelompok || '').toLowerCase();
  if (k.includes('kas')) return { icon: 'banknote', pill: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300', border: 'border-l-emerald-500' };
  if (k.includes('bank')) return { icon: 'landmark', pill: 'accent-soft', border: 'border-l-[color:var(--accent)]' };
  if (k.includes('wallet')) return { icon: 'smartphone', pill: 'bg-teal-500/15 text-teal-700 dark:text-teal-300', border: 'border-l-teal-500' };
  if (k.includes('etf') || k.includes('saham')) return { icon: 'trending-up', pill: 'bg-sky-500/15 text-sky-700 dark:text-sky-300', border: 'border-l-sky-500' };
  if (k.includes('emas')) return { icon: 'coins', pill: 'bg-amber-500/15 text-amber-700 dark:text-amber-300', border: 'border-l-amber-500' };
  if (k.includes('reksadana')) return { icon: 'briefcase', pill: 'surface-muted text-t-secondary', border: 'border-l-slate-400' };
  if (k.includes('deposito')) return { icon: 'shield-check', pill: 'bg-cyan-500/15 text-cyan-700 dark:text-cyan-300', border: 'border-l-cyan-500' };
  return { icon: 'wallet', pill: 'surface-muted text-t-secondary', border: 'border-l-slate-400' };
}

function getCategoryIcon(catName, tipe) {
  if (tipe === 'Talangan' || tipe === 'Pelunasan') return 'handshake';
  if (tipe === 'Transfer') return 'arrow-left-right';
  if (tipe === 'Investasi') return 'trending-up';
  if (tipe === 'Rugi Investasi') return 'trending-down';
  if (tipe === 'Donasi') return 'heart-handshake';
  const n = String(catName || '').toLowerCase();
  if (n.includes('makan') || n.includes('minum') || n.includes('kopi')) return 'utensils';
  if (n.includes('tagihan') || n.includes('utilitas') || n.includes('pulsa')) return 'receipt';
  if (n.includes('transport') || n.includes('bensin')) return 'car';
  if (n.includes('pendidikan') || n.includes('buku') || n.includes('skripsi')) return 'book-open';
  if (n.includes('kesehatan') || n.includes('obat')) return 'heart-pulse';
  if (n.includes('belanja') || n.includes('kebutuhan')) return 'shopping-bag';
  if (n.includes('hiburan') || n.includes('hobi')) return 'sparkles';
  if (n.includes('admin')) return 'percent';
  if (n.includes('gaji')) return 'badge-dollar-sign';
  if (n.includes('bonus') || n.includes('freelance')) return 'award';
  if (n.includes('bagi hasil') || n.includes('dividen')) return 'sprout';
  return tipe === 'Pemasukan' ? 'arrow-down-left' : 'arrow-up-right';
}

/* =========================================================================
 * 5. API CLIENT & PIN / AUTO-LOCK
 * ========================================================================= */
async function apiCall(action, payload = {}) {
  const token = localStorage.getItem(STORAGE_KEYS.TOKEN) || '';
  let res;
  try {
    res = await fetch(getApiUrl(), {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action, token, payload })
    });
  } catch (netErr) {
    const e = new Error('Tidak dapat terhubung ke internet.');
    e.isNetwork = true;
    throw e;
  }

  if (!res.ok) throw new Error('Gagal terhubung ke server (' + res.status + ')');
  const json = await res.json();
  if (!json.ok && json.code === 'UNAUTHORIZED') {
    clearSession();
    showPinScreen('Sesi berakhir, masukkan PIN kembali.');
    throw new Error(json.error || 'Sesi tidak valid.');
  }
  return json;
}

function updatePinDots() {
  document.querySelectorAll('#pin-dots .pin-dot').forEach((dot, idx) => {
    if (idx < state.pinBuffer.length) {
      dot.classList.add('bg-white', 'border-white', 'scale-110');
      dot.classList.remove('border-white/35');
    } else {
      dot.classList.remove('bg-white', 'border-white', 'scale-110');
      dot.classList.add('border-white/35');
    }
  });
}

function pressPin(digit) {
  if (state.pinBusy || state.pinBuffer.length >= 6) return;
  haptic(10);
  state.pinBuffer += digit;
  document.getElementById('pin-error').textContent = '';
  updatePinDots();
  if (state.pinBuffer.length === 6) submitPin();
}

function backspacePin() {
  if (state.pinBusy) return;
  haptic(8);
  state.pinBuffer = state.pinBuffer.slice(0, -1);
  updatePinDots();
}

function clearPin() {
  if (state.pinBusy) return;
  haptic(10);
  state.pinBuffer = '';
  updatePinDots();
}

async function submitPin() {
  state.pinBusy = true;
  document.getElementById('pin-subtitle').textContent = 'Memverifikasi PIN...';
  try {
    const res = await apiCall('login', { pin: state.pinBuffer });
    if (res.ok && res.token) {
      haptic([10, 25, 14]);
      localStorage.setItem(STORAGE_KEYS.TOKEN, res.token);
      localStorage.setItem(STORAGE_KEYS.EXPIRES, String(res.expiresAt || (Date.now() + 7 * 86400000)));
      localStorage.setItem(STORAGE_KEYS.LAST_ACTIVE, String(Date.now()));
      sessionStorage.setItem('kp_tab_unlocked', '1');
      state.pinBuffer = '';
      updatePinDots();
      enterApp();
    } else {
      triggerPinError(res.error || 'PIN salah.');
    }
  } catch (err) {
    triggerPinError(err.message || 'Gagal menghubungi server.');
  } finally {
    state.pinBusy = false;
    document.getElementById('pin-subtitle').textContent = 'Masukkan 6 digit PIN untuk membuka catatanmu';
  }
}

function triggerPinError(msg) {
  haptic([35, 35, 35]);
  const dotsWrap = document.getElementById('pin-dots');
  dotsWrap.classList.remove('animate-shake');
  void dotsWrap.offsetWidth;
  dotsWrap.classList.add('animate-shake');
  document.getElementById('pin-error').textContent = msg;
  state.pinBuffer = '';
  updatePinDots();
}

function clearSession() {
  localStorage.removeItem(STORAGE_KEYS.TOKEN);
  localStorage.removeItem(STORAGE_KEYS.EXPIRES);
  sessionStorage.removeItem('kp_tab_unlocked');
}

function showPinScreen(errorMsg = '') {
  document.getElementById('app-shell').classList.add('hidden');
  document.getElementById('pin-screen').classList.remove('hidden');
  document.getElementById('pin-error').textContent = errorMsg;
  state.pinBuffer = '';
  updatePinDots();
  updatePinFooterLabel();
  lucide.createIcons();
}

function lockNow(msg = 'Aplikasi dikunci.') {
  haptic(12);
  clearSession();
  showPinScreen(msg);
}

function checkAutoLockOnResume() {
  if (!document.getElementById('pin-screen').classList.contains('hidden')) return;
  const mode = getAutoLockMode();
  if (mode === '7d') return;
  const last = Number(localStorage.getItem(STORAGE_KEYS.LAST_ACTIVE) || 0);
  const limit = mode === '1m' ? 60000 : (mode === '3m' ? 180000 : 0);
  if (mode === 'always' || (limit > 0 && Date.now() - last > limit)) {
    lockNow('Terkunci otomatis demi keamanan.');
  }
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    localStorage.setItem(STORAGE_KEYS.LAST_ACTIVE, String(Date.now()));
  } else {
    checkAutoLockOnResume();
  }
});

async function enterApp() {
  document.getElementById('pin-screen').classList.add('hidden');
  document.getElementById('app-shell').classList.remove('hidden');
  const today = getJakartaDateByOffset(0);
  document.getElementById('f-tanggal').value = today;
  document.getElementById('se-tanggal').value = today;
  document.getElementById('sp-tanggal').value = today;
  applyBranding();
  updateThemeIcon();
  updatePrivacyIcon();
  updateMonthLabels();
  updateNavStyles();
  updateOfflineQueueBanner();
  lucide.createIcons();
  await loadBootstrap(false);
  if (navigator.onLine && getOfflineQueue().length > 0) {
    flushOfflineQueue(false);
  }
}

/* =========================================================================
 * 6. BOOTSTRAP INSTAN 0 DETIK & NAVIGASI TAB
 * ========================================================================= */
async function loadBootstrap(forceToast = false) {
  const cached = loadCache(state.activeMonth);
  if (cached) {
    state.data = cached;
    hydrateCloudConfig(cached.config);
    document.getElementById('view-skeleton').classList.add('hidden');
    document.getElementById('view-' + state.activeTab).classList.remove('hidden');
    renderAll();
    setLoading(true, 'Menyinkronkan...');
  } else {
    if (!state.data) {
      document.getElementById('view-skeleton').classList.remove('hidden');
      TAB_ORDER.forEach(t => document.getElementById('view-' + t).classList.add('hidden'));
    }
    setLoading(true, 'Memuat data...');
  }

  try {
    const res = await apiCall('getBootstrap', { month: state.activeMonth });
    if (!res.ok) throw new Error(res.error || 'Gagal memuat data.');
    state.data = res.data;
    hydrateCloudConfig(res.data.config);
    saveCache(state.activeMonth, res.data);
    document.getElementById('view-skeleton').classList.add('hidden');
    document.getElementById('view-' + state.activeTab).classList.remove('hidden');
    renderAll();
    const nowTime = new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
    setLoading(false, 'Tersinkron ' + nowTime);
    if (forceToast) showToast('Data tersinkron', 'info');
  } catch (err) {
    setLoading(false, cached ? 'Mode offline (cache)' : 'Gagal sinkron');
    if (!cached || forceToast) showToast(err.message, 'error');
  }
}

async function refreshData() {
  haptic(10);
  if (navigator.onLine && getOfflineQueue().length > 0) {
    await flushOfflineQueue(false);
  }
  await loadBootstrap(true);
}

async function runRecalculate() {
  haptic(12);
  setLoading(true, 'Menghitung ulang saldo...');
  try {
    const res = await apiCall('recalculate', { month: state.activeMonth });
    if (!res.ok) throw new Error(res.error);
    state.data = res.data;
    saveCache(state.activeMonth, res.data);
    renderAll();
    setLoading(false, 'Saldo tersinkron');
    showToast('Seluruh saldo berhasil disinkronkan');
  } catch (err) {
    setLoading(false, 'Gagal sinkron');
    showToast(err.message, 'error');
  }
}

function changeMonth(delta) {
  haptic(10);
  const [y, m] = state.activeMonth.split('-').map(Number);
  const dt = new Date(y, m - 1 + delta, 1);
  state.activeMonth = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
  updateMonthLabels();
  loadBootstrap(false);
}

function updateMonthLabels() {
  const label = formatMonthLabel(state.activeMonth);
  document.getElementById('month-label').textContent = label;
  document.querySelectorAll('.month-text-inline').forEach(el => { el.textContent = label; });
}

function togglePrivacy() {
  haptic(10);
  state.privacy = !state.privacy;
  localStorage.setItem(STORAGE_KEYS.PRIVACY, state.privacy ? '1' : '0');
  updatePrivacyIcon();
  if (state.data) renderAll();
}

function updatePrivacyIcon() {
  document.querySelectorAll('.btn-privacy-toggle').forEach(btn => {
    btn.innerHTML = `<i data-lucide="${state.privacy ? 'eye-off' : 'eye'}" class="w-4 h-4"></i>`;
  });
  lucide.createIcons();
}

function updateNavStyles() {
  ['beranda', 'dompet', 'analisa'].forEach(t => {
    const btn = document.getElementById('nav-' + t);
    if (!btn) return;
    const active = t === state.activeTab;
    btn.className = 'nav-btn btn-spring flex flex-col items-center gap-0.5 py-1.5 rounded-2xl ' +
      (active ? 'accent-soft' : 'text-t-muted');
  });
  const fab = document.getElementById('nav-catat');
  if (fab) {
    fab.classList.toggle('ring-2', state.activeTab === 'catat');
    fab.classList.toggle('ring-offset-2', state.activeTab === 'catat');
  }
}

function switchTab(tab) {
  if (tab === state.activeTab && state.data) return;
  haptic(10);
  const prevIdx = TAB_ORDER.indexOf(state.activeTab);
  const nextIdx = TAB_ORDER.indexOf(tab);
  const animClass = nextIdx >= prevIdx ? 'tab-enter-right' : 'tab-enter-left';

  state.activeTab = tab;
  updateNavStyles();

  if (!state.data) return;
  TAB_ORDER.forEach(t => {
    const sec = document.getElementById('view-' + t);
    sec.classList.remove('tab-enter-right', 'tab-enter-left');
    if (t === tab) {
      sec.classList.remove('hidden');
      void sec.offsetWidth;
      sec.classList.add(animClass);
    } else {
      sec.classList.add('hidden');
    }
  });

  if (tab === 'catat') {
    initCatatFormOptions();
    setCatatMode(state.catatMode);
    renderPresets();
  } else if (tab === 'analisa') {
    setAnalisaView(state.analisaView, false);
  }
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function openCatatMode(mode) {
  state.catatMode = mode;
  document.getElementById('f-is-talangan').checked = false;
  switchTab('catat');
  setCatatMode(mode);
}

function openCatatTalanganBaru() {
  state.catatMode = 'keluar';
  switchTab('catat');
  setCatatMode('keluar');
  document.getElementById('f-is-talangan').checked = true;
  onTalanganToggleChange();
}

function openCatatTalanganPelunasan() {
  state.catatMode = 'masuk';
  switchTab('catat');
  setCatatMode('masuk');
  document.getElementById('f-is-talangan').checked = true;
  onTalanganToggleChange();
}

function renderAll() {
  if (!state.data) return;
  renderBeranda();
  renderDompet();
  renderAnalisa();
  renderAnnualSummary();
  initCatatFormOptions();
  renderPresets();
  renderSettingsLists();
  if (state.activeTab === 'analisa' && state.analisaView === 'bulanan') renderCharts();
  if (state.activeLedgerAccId && !document.getElementById('modal-account-ledger').classList.contains('hidden')) {
    renderAccountLedgerContent(state.activeLedgerAccId);
  }
  if (!document.getElementById('modal-talangan').classList.contains('hidden')) {
    renderTalanganModalContent();
  }
  updateOfflineQueueBanner();
  lucide.createIcons();
}

/* =========================================================================
 * 7. BERANDA: HERO, BATAS HARIAN, MOM, RUTIN, FILTER RENTANG & CSV
 * ========================================================================= */
function renderBeranda() {
  const s = state.data.summary;
  const ms = s.active_month_stat;
  const prevMs = s.prev_month_stat || { total_beban: 0 };
  const totalNW = s.total_net_worth || 0;
  const liqPct = totalNW > 0 ? ((s.total_liquid / totalNW) * 100).toFixed(1) : '0.0';
  const invPct = totalNW > 0 ? ((s.total_investment / totalNW) * 100).toFixed(1) : '0.0';

  animateMoney('nw-total', totalNW, false);
  animateMoney('nw-liquid', s.total_liquid, false);
  animateMoney('nw-inv', s.total_investment, false);
  document.getElementById('nw-liquid-pct').textContent = liqPct + '%';
  document.getElementById('nw-inv-pct').textContent = invPct + '%';

  const pnlBadge = document.getElementById('nw-pnl-badge');
  pnlBadge.textContent = 'Selisih ' + formatSignedRp(s.total_unrealized_pnl);
  pnlBadge.className = 'text-[10px] font-bold px-2.5 py-1 rounded-full tabular-nums shrink-0 ' +
    (s.total_unrealized_pnl > 0 ? 'bg-emerald-500/25 text-emerald-200' :
     s.total_unrealized_pnl < 0 ? 'bg-rose-500/25 text-rose-200' : 'bg-white/10 text-white/80');

  animateMoney('cf-in', ms.pemasukan, false);
  animateMoney('cf-out', ms.total_beban, false);
  animateMoney('cf-net', ms.arus_kas_bersih, true);

  const cfNet = document.getElementById('cf-net');
  cfNet.className = 'text-xs sm:text-sm font-extrabold mt-0.5 tabular-nums ' +
    (ms.arus_kas_bersih >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400');
  document.getElementById('cf-invested').textContent = formatRp(ms.investasi);

  const momBadge = document.getElementById('cf-mom-badge');
  if (prevMs.total_beban > 0 && ms.total_beban > 0) {
    const diffPct = Math.round(((ms.total_beban - prevMs.total_beban) / prevMs.total_beban) * 100);
    momBadge.classList.remove('hidden');
    if (diffPct <= 0) {
      momBadge.textContent = `↓ ${Math.abs(diffPct)}% vs bln lalu`;
      momBadge.className = 'text-[10px] font-bold px-2 py-0.5 rounded-full tabular-nums bg-emerald-500/15 text-emerald-700 dark:text-emerald-300';
    } else {
      momBadge.textContent = `↑ ${diffPct}% vs bln lalu`;
      momBadge.className = 'text-[10px] font-bold px-2 py-0.5 rounded-full tabular-nums bg-rose-500/15 text-rose-600 dark:text-rose-300';
    }
  } else {
    momBadge.classList.add('hidden');
  }

  const ratio = s.health.expense_ratio_pct || 0;
  const ratioBadge = document.getElementById('cf-ratio-badge');
  const ratioBar = document.getElementById('cf-ratio-bar');
  ratioBadge.textContent = `Belanja ${ratio}%`;
  ratioBar.style.width = Math.min(100, Math.max(0, ratio)) + '%';

  if (ratio <= 50) {
    ratioBadge.className = 'text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300';
    ratioBar.className = 'h-full rounded-full bg-emerald-500 transition-all duration-300';
  } else if (ratio <= 70) {
    ratioBadge.className = 'text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300';
    ratioBar.className = 'h-full rounded-full bg-amber-500 transition-all duration-300';
  } else {
    ratioBadge.className = 'text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-rose-500/15 text-rose-600 dark:text-rose-300';
    ratioBar.className = 'h-full rounded-full bg-rose-500 transition-all duration-300';
  }

  const [y, m] = state.activeMonth.split('-').map(Number);
  const daysInMonth = new Date(y, m, 0).getDate();
  const todayStr = getJakartaDateByOffset(0);
  const currentYm = todayStr.slice(0, 7);
  const targetBudget = (s.total_target_expense && s.total_target_expense > 0)
    ? s.total_target_expense
    : Math.round((ms.pemasukan || 0) * 0.7);
  const safeEl = document.getElementById('cf-daily-safe');
  const subEl = document.getElementById('cf-daily-sub');

  if (state.activeMonth === currentYm) {
    const todayDay = Number(todayStr.slice(8, 10));
    const daysLeft = Math.max(1, daysInMonth - todayDay + 1);
    const remaining = targetBudget - ms.total_beban;
    if (targetBudget <= 0) {
      safeEl.textContent = formatRp(ms.total_beban / Math.max(1, todayDay)) + '/hari';
      safeEl.className = 'text-xs font-extrabold text-t-primary tabular-nums shrink-0';
      subEl.textContent = `Rata-rata belanja ${todayDay} hari berjalan`;
    } else if (remaining >= 0) {
      safeEl.textContent = formatRp(remaining / daysLeft) + '/hari';
      safeEl.className = 'text-xs font-extrabold text-emerald-600 dark:text-emerald-400 tabular-nums shrink-0';
      subEl.textContent = `Sisa anggaran ${formatRp(remaining)} • ${daysLeft} hari lagi`;
    } else {
      safeEl.textContent = 'Lewat Target';
      safeEl.className = 'text-xs font-extrabold text-rose-600 dark:text-rose-400 tabular-nums shrink-0';
      subEl.textContent = `Melebihi target sebesar ${formatRp(Math.abs(remaining))}`;
    }
  } else if (state.activeMonth < currentYm) {
    safeEl.textContent = formatRp(ms.total_beban / daysInMonth) + '/hari';
    safeEl.className = 'text-xs font-extrabold text-t-primary tabular-nums shrink-0';
    subEl.textContent = `Rata-rata uang keluar harian (${daysInMonth} hari)`;
  } else {
    safeEl.textContent = formatRp(targetBudget / daysInMonth) + '/hari';
    safeEl.className = 'text-xs font-extrabold accent-text tabular-nums shrink-0';
    subEl.textContent = `Estimasi batas harian dari target ${formatRp(targetBudget)}`;
  }

  const tal = s.talangan || { saldo_piutang: 0, total_keluar: 0, total_kembali: 0, open_count: 0 };
  const openItems = state.data.open_talangan || [];
  const banner = document.getElementById('talangan-banner');
  if (tal.total_keluar > 0 || tal.total_kembali > 0 || openItems.length > 0) {
    banner.classList.remove('hidden');
    document.getElementById('talangan-open-pill').textContent = `${openItems.length} aktif`;
    document.getElementById('talangan-active-amt').textContent = formatRp(tal.saldo_piutang);
    document.getElementById('talangan-banner-sub').textContent = openItems.length > 0
      ? `Ketuk untuk tandai lunas 1-klik (${openItems.length} item belum lunas)`
      : `Semua talangan lunas • Total ${formatRp(tal.total_keluar)}`;
  } else {
    banner.classList.add('hidden');
  }

  renderRecurringDueCard();
  setTrxFilter(state.trxFilter, false);
}

function getFilteredTransactions() {
  if (!state.data) return [];
  const accMap = Object.fromEntries(state.data.accounts.map(a => [a.account_id, a.nama_akun]));
  const catMap = Object.fromEntries(state.data.categories.map(c => [c.category_id, c.nama_kategori]));
  const q = (document.getElementById('trx-search').value || '').toLowerCase().trim();
  const dateFrom = document.getElementById('trx-date-from').value;
  const dateTo = document.getElementById('trx-date-to').value;
  const useCustomRange = Boolean(dateFrom || dateTo);

  return state.data.transactions.filter(t => {
    if (useCustomRange) {
      if (dateFrom && t.tanggal < dateFrom) return false;
      if (dateTo && t.tanggal > dateTo) return false;
    } else if (!t.tanggal.startsWith(state.activeMonth)) {
      return false;
    }

    if (state.trxFilter === 'TALANGAN_ALL') {
      if (t.tipe !== 'Talangan' && t.tipe !== 'Pelunasan') return false;
    } else if (state.trxFilter !== 'ALL' && t.tipe !== state.trxFilter) {
      return false;
    }

    if (q) {
      const hay = [t.keterangan, t.tipe, t.batch_ref, accMap[t.akun_asal], accMap[t.akun_tujuan], catMap[t.category_id]].join(' ').toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

function toggleTrxDateRange() {
  haptic(8);
  const wrap = document.getElementById('trx-daterange-wrap');
  const btn = document.getElementById('btn-toggle-daterange');
  const isNowHidden = wrap.classList.toggle('hidden');
  btn.classList.toggle('accent-soft', !isNowHidden);
  if (isNowHidden) {
    document.getElementById('trx-date-from').value = '';
    document.getElementById('trx-date-to').value = '';
    renderTransactions();
  }
}

function applyQuickDateRange(days) {
  haptic(8);
  document.getElementById('trx-date-from').value = getJakartaDateByOffset(-(days - 1));
  document.getElementById('trx-date-to').value = getJakartaDateByOffset(0);
  renderTransactions();
}

function clearTrxDateRange() {
  haptic(8);
  document.getElementById('trx-date-from').value = '';
  document.getElementById('trx-date-to').value = '';
  renderTransactions();
}

function exportTransactionsCsv() {
  if (!state.data) return;
  haptic(10);
  const rows = getFilteredTransactions();
  if (rows.length === 0) {
    showToast('Tidak ada data untuk diekspor', 'info');
    return;
  }
  const accMap = Object.fromEntries(state.data.accounts.map(a => [a.account_id, a.nama_akun]));
  const catMap = Object.fromEntries(state.data.categories.map(c => [c.category_id, c.nama_kategori]));
  const csvEsc = v => '"' + String(v ?? '').replace(/"/g, '""') + '"';

  const header = ['Trx_ID', 'Tanggal', 'Jenis', 'Kategori', 'Akun_Asal', 'Akun_Tujuan', 'Nominal', 'Biaya_Admin', 'Keterangan', 'Batch_Ref'];
  const lines = [header.join(',')];
  rows.forEach(t => {
    lines.push([
      t.trx_id, t.tanggal, t.tipe, catMap[t.category_id] || '',
      accMap[t.akun_asal] || '', accMap[t.akun_tujuan] || '',
      t.nominal, t.biaya_admin || 0, t.keterangan || '', t.batch_ref || ''
    ].map(csvEsc).join(','));
  });

  const blob = new Blob(['\uFEFF' + lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const from = document.getElementById('trx-date-from').value;
  const to = document.getElementById('trx-date-to').value;
  a.href = url;
  a.download = `kas-pribadi-${from || to ? `${from || 'awal'}_${to || 'akhir'}` : state.activeMonth}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  showToast(`${rows.length} catatan diekspor ke CSV`);
}

function setTrxFilter(filter, doHaptic = true) {
  if (doHaptic) haptic(8);
  state.trxFilter = filter;
  document.querySelectorAll('.trx-filter-btn').forEach(btn => {
    const active = btn.dataset.filter === filter;
    btn.className = 'trx-filter-btn btn-spring px-3 py-1 rounded-full text-[11px] font-bold shrink-0 ' +
      (active ? 'accent-bg' : 'surface-muted text-t-secondary');
  });
  renderTransactions();
}

function renderTransactions() {
  if (!state.data) return;
  const accMap = Object.fromEntries(state.data.accounts.map(a => [a.account_id, a.nama_akun]));
  const catMap = Object.fromEntries(state.data.categories.map(c => [c.category_id, c.nama_kategori]));
  const filtered = getFilteredTransactions();

  document.getElementById('trx-count-badge').textContent = `${filtered.length} item`;
  const container = document.getElementById('trx-list');
  state.openSwipeEl = null;

  if (filtered.length === 0) {
    const hasRange = Boolean(document.getElementById('trx-date-from').value || document.getElementById('trx-date-to').value);
    container.innerHTML = `
      <div class="py-8 text-center">
        <p class="text-xs font-semibold text-t-muted">Belum ada catatan ${hasRange ? 'pada rentang tanggal ini' : 'di ' + esc(formatMonthLabel(state.activeMonth))}</p>
        <button type="button" onclick="openCatatMode('keluar')" class="btn-spring mt-3 px-4 py-2 rounded-xl accent-soft text-xs font-extrabold">+ Buat Catatan Baru</button>
      </div>`;
    return;
  }

  const groups = [];
  const groupMap = {};
  filtered.forEach(t => {
    if (!groupMap[t.tanggal]) {
      groupMap[t.tanggal] = { date: t.tanggal, items: [], outSum: 0, inSum: 0 };
      groups.push(groupMap[t.tanggal]);
    }
    const g = groupMap[t.tanggal];
    g.items.push(t);
    if (t.tipe === 'Pengeluaran' || t.tipe === 'Donasi') g.outSum += (t.nominal + (t.biaya_admin || 0));
    else if (t.tipe === 'Pemasukan') g.inSum += t.nominal;
  });

  const styleMap = {
    Pemasukan:        { badge: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300', amt: 'text-emerald-600 dark:text-emerald-400', prefix: '+' },
    Pengeluaran:      { badge: 'bg-rose-500/15 text-rose-700 dark:text-rose-300', amt: 'text-rose-600 dark:text-rose-400', prefix: '-' },
    Donasi:           { badge: 'bg-pink-500/15 text-pink-700 dark:text-pink-300', amt: 'text-pink-600 dark:text-pink-400', prefix: '-' },
    Transfer:         { badge: 'surface-muted text-t-secondary', amt: 'text-t-primary', prefix: '' },
    Investasi:        { badge: 'accent-soft', amt: 'accent-text', prefix: '' },
    'Rugi Investasi': { badge: 'bg-rose-500/15 text-rose-700 dark:text-rose-300', amt: 'text-rose-600 dark:text-rose-400', prefix: '-' },
    Talangan:         { badge: 'bg-amber-500/15 text-amber-700 dark:text-amber-300', amt: 'text-amber-600 dark:text-amber-400', prefix: '-' },
    Pelunasan:        { badge: 'bg-teal-500/15 text-teal-700 dark:text-teal-300', amt: 'text-teal-600 dark:text-teal-400', prefix: '+' }
  };

  container.innerHTML = groups.map(g => {
    const summaryParts = [];
    if (g.outSum > 0) summaryParts.push(`<span class="text-rose-600 dark:text-rose-400">-${formatRp(g.outSum)}</span>`);
    if (g.inSum > 0) summaryParts.push(`<span class="text-emerald-600 dark:text-emerald-400">+${formatRp(g.inSum)}</span>`);

    const rowsHtml = g.items.map(t => {
      const catName = t.tipe === 'Talangan' ? 'Talangan'
        : (t.tipe === 'Pelunasan' ? 'Pelunasan'
        : (t.tipe === 'Rugi Investasi' ? 'Realized Loss' : (catMap[t.category_id] || t.tipe)));
      const asal = accMap[t.akun_asal] || '';
      const tujuan = accMap[t.akun_tujuan] || '';
      let flowText = asal || tujuan;
      if (t.tipe === 'Transfer' || t.tipe === 'Investasi') flowText = `${asal} → ${tujuan}`;

      const st = styleMap[t.tipe] || styleMap.Pengeluaran;
      const iconName = getCategoryIcon(catName, t.tipe);
      const adminTag = t.biaya_admin > 0 ? `<span class="text-[10px] text-t-muted block">+Admin ${formatRp(t.biaya_admin)}</span>` : '';
      const isPending = String(t.trx_id).startsWith('TEMP-');
      const pendingDot = isPending ? '<span class="inline-block w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse ml-1" title="Menunggu sinkronisasi"></span>' : '';

      return `
        <div class="swipe-row-wrap">
          <div class="swipe-row-actions">
            <button type="button" onclick="duplicateTransaction('${esc(t.trx_id)}')" class="w-14 rounded-xl bg-sky-600 text-white flex flex-col items-center justify-center gap-0.5 text-[9px] font-extrabold">
              <i data-lucide="copy" class="w-3.5 h-3.5"></i><span>Duplikat</span>
            </button>
            <button type="button" onclick="quickDeleteTransaction('${esc(t.trx_id)}')" class="w-14 rounded-xl bg-rose-600 text-white flex flex-col items-center justify-center gap-0.5 text-[9px] font-extrabold">
              <i data-lucide="trash-2" class="w-3.5 h-3.5"></i><span>Hapus</span>
            </button>
          </div>
          <div class="swipe-row-content" data-trx-id="${esc(t.trx_id)}">
            <button type="button" onclick="handleTrxRowClick(this, '${esc(t.trx_id)}')" class="w-full py-2.5 px-1.5 flex items-center justify-between gap-3 text-left hover:bg-black/[0.025] dark:hover:bg-white/[0.03] rounded-xl">
              <div class="flex items-center gap-3 min-w-0">
                <div class="w-9 h-9 rounded-2xl ${st.badge} flex items-center justify-center shrink-0">
                  <i data-lucide="${iconName}" class="w-4 h-4"></i>
                </div>
                <div class="min-w-0">
                  <p class="text-xs font-extrabold text-t-primary truncate">${esc(t.keterangan || catName)}${pendingDot}</p>
                  <p class="text-[11px] text-t-muted truncate">${esc(catName)} • ${esc(flowText)}</p>
                </div>
              </div>
              <div class="text-right shrink-0">
                <p class="text-xs font-extrabold ${st.amt} tabular-nums">${st.prefix}${formatRp(t.nominal)}</p>
                ${adminTag}
              </div>
            </button>
          </div>
        </div>`;
    }).join('');

    return `
      <div>
        <div class="flex items-center justify-between px-1 pb-1.5 border-b border-theme">
          <span class="text-[11px] font-extrabold text-t-secondary">${esc(formatDateGroupHeader(g.date))}</span>
          <span class="text-[10px] font-extrabold tabular-nums flex items-center gap-2">${summaryParts.join('')}</span>
        </div>
        <div class="divide-theme">${rowsHtml}</div>
      </div>`;
  }).join('');

  lucide.createIcons();
}

function handleTrxRowClick(btnEl, trxId) {
  const rowContent = btnEl.closest('.swipe-row-content');
  if (rowContent && rowContent.dataset.swiped === '1') {
    rowContent.style.transform = 'translateX(0px)';
    rowContent.dataset.swiped = '0';
    state.openSwipeEl = null;
    return;
  }
  if (state.openSwipeEl) {
    state.openSwipeEl.style.transform = 'translateX(0px)';
    state.openSwipeEl.dataset.swiped = '0';
    state.openSwipeEl = null;
  }
  if (String(trxId).startsWith('TEMP-')) {
    showToast('Catatan masih dalam antrean sinkronisasi...', 'info');
    return;
  }
  openEditTransaction(trxId);
}

/* =========================================================================
 * 8. PRESET 1-KETUK (TERSINKRON CLOUD VIA MASTER_CONFIG)
 * ========================================================================= */
function getPresets() {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.PRESETS);
    if (!raw) return DEFAULT_PRESETS.slice();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : DEFAULT_PRESETS.slice();
  } catch (_) { return DEFAULT_PRESETS.slice(); }
}

async function savePresets(list) {
  localStorage.setItem(STORAGE_KEYS.PRESETS, JSON.stringify(list));
  await saveConfigToCloud('presets', list, true);
}

function renderPresets() {
  const presets = getPresets();
  const wrap = document.getElementById('preset-chips-list');
  if (!wrap) return;
  if (presets.length === 0) {
    wrap.innerHTML = `<button type="button" onclick="openPresetModal()" class="text-[11px] text-t-muted underline py-1">+ Tambah preset pertamamu</button>`;
    return;
  }
  wrap.innerHTML = presets.map((p, idx) => `
    <button type="button" onclick="applyPreset(${idx})" class="btn-spring shrink-0 px-3 py-1.5 rounded-xl surface-muted border border-theme text-left">
      <span class="block text-[11px] font-extrabold text-t-primary leading-tight">${esc(p.label)}</span>
      <span class="block text-[10px] font-bold accent-text tabular-nums">${formatRp(p.nominal, false)}</span>
    </button>`).join('');
}

function applyPreset(idx) {
  const p = getPresets()[idx];
  if (!p || !state.data) return;
  haptic(10);
  const cat = state.data.categories.find(c => c.category_id === p.category_id);
  const mode = cat && cat.jenis === 'Pemasukan' ? 'masuk' : 'keluar';

  document.getElementById('f-is-talangan').checked = false;
  setCatatMode(mode);
  document.getElementById('f-nominal').value = Number(p.nominal).toLocaleString('id-ID');
  document.getElementById('f-tanggal').value = getJakartaDateByOffset(0);
  document.getElementById('f-keterangan').value = p.label;
  document.getElementById('f-admin').value = '';

  if (mode === 'keluar') document.getElementById('f-akun-asal').value = p.akun_id;
  else document.getElementById('f-akun-tujuan').value = p.akun_id;

  document.getElementById('f-category-id').value = p.category_id;
  renderCategoryChips();
  showToast(`Preset "${p.label}" diisi — tinggal tekan Simpan`, 'info');
}

function openPresetModal() {
  if (!state.data) return;
  haptic(8);
  const activeAccs = state.data.accounts.filter(a => a.status === 'Aktif' && a.kategori_likuiditas === 'Likuid');
  document.getElementById('pr-akun').innerHTML = activeAccs.map(a =>
    `<option value="${esc(a.account_id)}">${esc(a.nama_akun)}</option>`
  ).join('');
  const cats = state.data.categories.filter(c => c.jenis !== 'Transfer' && c.jenis !== 'Investasi');
  document.getElementById('pr-kategori').innerHTML = cats.map(c =>
    `<option value="${esc(c.category_id)}">${esc(c.nama_kategori)}</option>`
  ).join('');
  renderPresetManageList();
  openModal('modal-preset');
}

function renderPresetManageList() {
  const presets = getPresets();
  const accMap = state.data ? Object.fromEntries(state.data.accounts.map(a => [a.account_id, a.nama_akun])) : {};
  const catMap = state.data ? Object.fromEntries(state.data.categories.map(c => [c.category_id, c.nama_kategori])) : {};
  const box = document.getElementById('preset-manage-list');

  if (presets.length === 0) {
    box.innerHTML = '<p class="text-xs text-t-muted text-center py-4">Belum ada preset tersimpan.</p>';
    return;
  }
  box.innerHTML = presets.map((p, idx) => `
    <div class="py-2.5 flex items-center justify-between gap-2">
      <div class="min-w-0">
        <p class="text-xs font-extrabold text-t-primary truncate">${esc(p.label)} • <span class="accent-text tabular-nums">${formatRp(p.nominal, false)}</span></p>
        <p class="text-[10px] text-t-muted">${esc(accMap[p.akun_id] || p.akun_id)} • ${esc(catMap[p.category_id] || p.category_id)}</p>
      </div>
      <button type="button" onclick="deletePreset(${idx})" class="btn-spring p-2 rounded-xl bg-rose-500/15 text-rose-600 dark:text-rose-400">
        <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
      </button>
    </div>`).join('');
  lucide.createIcons();
}

async function submitPresetForm(e) {
  e.preventDefault();
  const label = document.getElementById('pr-label').value.trim();
  const nominal = parseRupiahInput(document.getElementById('pr-nominal').value);
  const akun_id = document.getElementById('pr-akun').value;
  const category_id = document.getElementById('pr-kategori').value;
  if (!label || nominal <= 0) { showToast('Lengkapi label dan nominal preset', 'error'); return; }

  const list = getPresets();
  list.unshift({ label, nominal, akun_id, category_id });
  document.getElementById('pr-label').value = '';
  document.getElementById('pr-nominal').value = '';
  localStorage.setItem(STORAGE_KEYS.PRESETS, JSON.stringify(list));
  renderPresets();
  renderPresetManageList();
  haptic(10);
  showToast('Preset disimpan & disinkronkan');
  await savePresets(list);
}

async function deletePreset(idx) {
  haptic(8);
  const list = getPresets();
  list.splice(idx, 1);
  localStorage.setItem(STORAGE_KEYS.PRESETS, JSON.stringify(list));
  renderPresets();
  renderPresetManageList();
  showToast('Preset dihapus', 'info');
  await savePresets(list);
}

/* =========================================================================
 * 9. FORM CATAT PINTAR (5 MODE), PECAH 1 NOTA & BAGI DANA
 * ========================================================================= */
function toggleMiniCalc() {
  haptic(8);
  const box = document.getElementById('mini-calc-box');
  const hidden = box.classList.toggle('hidden');
  if (!hidden) {
    const cur = parseRupiahInput(document.getElementById('f-nominal').value);
    state.calcExpr = cur > 0 ? String(cur) : '';
    updateCalcDisplay();
  }
}

function calcKey(k) {
  haptic(8);
  const isOp = ['+', '-', '*', '/'].includes(k);
  if (isOp && (!state.calcExpr || ['+', '-', '*', '/'].includes(state.calcExpr.slice(-1)))) return;
  state.calcExpr += k;
  updateCalcDisplay();
}
function calcBackspace() { haptic(8); state.calcExpr = state.calcExpr.slice(0, -1); updateCalcDisplay(); }
function calcClear() { haptic(8); state.calcExpr = ''; updateCalcDisplay(); }

function evalSafeExpr(expr) {
  const clean = expr.replace(/[^0-9+\-*/.]/g, '').replace(/[+\-*/.]+$/, '');
  if (!clean) return 0;
  try {
    const val = Function('"use strict"; return (' + clean + ');')();
    return Number.isFinite(val) && val >= 0 ? Math.round(val) : 0;
  } catch (_) { return 0; }
}

function updateCalcDisplay() {
  document.getElementById('calc-expr').textContent = state.calcExpr.replace(/\*/g, '×').replace(/\//g, '÷') || '0';
  document.getElementById('calc-preview').textContent = '= ' + formatRp(evalSafeExpr(state.calcExpr), false);
}

function calcApply() {
  haptic(12);
  const result = evalSafeExpr(state.calcExpr);
  document.getElementById('f-nominal').value = result > 0 ? result.toLocaleString('id-ID') : '';
  document.getElementById('mini-calc-box').classList.add('hidden');
}

function setQuickDate(offsetDays) {
  haptic(8);
  document.getElementById('f-tanggal').value = getJakartaDateByOffset(offsetDays);
}

function initCatatFormOptions() {
  if (!state.data) return;
  const accounts = state.data.accounts.filter(a => a.status === 'Aktif');
  const liquidAccs = accounts.filter(a => a.kategori_likuiditas === 'Likuid');
  const optHtml = accounts.map(a =>
    `<option value="${esc(a.account_id)}">${esc(a.nama_akun)} (${formatRp(a.nilai_pasar_terkini)})</option>`
  ).join('');
  const liqOptHtml = (liquidAccs.length > 0 ? liquidAccs : accounts).map(a =>
    `<option value="${esc(a.account_id)}">${esc(a.nama_akun)} (${formatRp(a.nilai_pasar_terkini)})</option>`
  ).join('');

  const asalSel = document.getElementById('f-akun-asal');
  const tujuanSel = document.getElementById('f-akun-tujuan');
  const seAsalSel = document.getElementById('se-akun-asal');
  const spAsalSel = document.getElementById('sp-akun-asal');
  const prevAsal = asalSel.value;
  const prevTujuan = tujuanSel.value;
  const prevSeAsal = seAsalSel.value;
  const prevSpAsal = spAsalSel.value;

  asalSel.innerHTML = optHtml;
  tujuanSel.innerHTML = optHtml;
  seAsalSel.innerHTML = liqOptHtml;
  spAsalSel.innerHTML = optHtml;

  const firstId = accounts[0] ? accounts[0].account_id : '';
  const defCash = accounts.some(a => a.account_id === 'ACC-01') ? 'ACC-01' : firstId;
  asalSel.value = accounts.some(a => a.account_id === prevAsal) ? prevAsal : defCash;
  tujuanSel.value = accounts.some(a => a.account_id === prevTujuan) ? prevTujuan : (accounts.some(a => a.account_id === 'ACC-07') ? 'ACC-07' : firstId);
  seAsalSel.value = accounts.some(a => a.account_id === prevSeAsal) ? prevSeAsal : defCash;
  spAsalSel.value = accounts.some(a => a.account_id === prevSpAsal) ? prevSpAsal : (accounts.some(a => a.account_id === 'ACC-04') ? 'ACC-04' : firstId);

  const favs = accounts.filter(a => FAVORITE_LIQUID_IDS.includes(a.account_id));
  const chips = favs.length > 0 ? favs : accounts.slice(0, 4);
  document.getElementById('quick-asal-chips').innerHTML = chips.map(a =>
    `<button type="button" onclick="selectAccount('f-akun-asal','${esc(a.account_id)}')" class="btn-spring px-2.5 py-1 rounded-xl surface-muted text-[11px] font-bold text-t-secondary">${esc(a.nama_akun)}</button>`
  ).join('');
  document.getElementById('quick-tujuan-chips').innerHTML = chips.map(a =>
    `<button type="button" onclick="selectAccount('f-akun-tujuan','${esc(a.account_id)}')" class="btn-spring px-2.5 py-1 rounded-xl surface-muted text-[11px] font-bold text-t-secondary">${esc(a.nama_akun)}</button>`
  ).join('');

  if (document.getElementById('se-rows').children.length === 0) {
    addSplitExpenseRow('Pengeluaran');
    addSplitExpenseRow('Talangan');
  }
  if (document.getElementById('split-rows').children.length === 0 && accounts.length > 0) {
    addSplitRow(defCash);
    addSplitRow(accounts.some(a => a.account_id === 'ACC-07') ? 'ACC-07' : firstId);
  }
  updateSplitExpenseSummary();
  updateSplitSummary();
  renderCategoryChips();
  renderRecentDescChips();
}

function renderRecentDescChips() {
  if (!state.data) return;
  const modeTypes = state.catatMode === 'keluar'
    ? ['Pengeluaran', 'Donasi', 'Talangan']
    : (state.catatMode === 'masuk' ? ['Pemasukan', 'Pelunasan'] : ['Transfer', 'Investasi']);

  const counts = {};
  state.data.transactions.forEach(t => {
    if (!modeTypes.includes(t.tipe) || !t.keterangan) return;
    const clean = t.keterangan.trim();
    if (clean.length > 28) return;
    counts[clean] = (counts[clean] || 0) + 1;
  });
  const topDescs = Object.keys(counts).sort((a, b) => counts[b] - counts[a]).slice(0, 7);
  document.getElementById('recent-desc-chips').innerHTML = topDescs.map(d =>
    `<button type="button" data-desc="${esc(d)}" onclick="pickDescription(this.dataset.desc)" class="btn-spring px-2.5 py-1 rounded-full surface-muted text-[10px] font-bold text-t-secondary shrink-0">${esc(d)}</button>`
  ).join('');
}

function pickDescription(text) { haptic(8); document.getElementById('f-keterangan').value = text; }

function selectAccount(selectId, accId) {
  haptic(8);
  document.getElementById(selectId).value = accId;
  if (selectId === 'f-akun-tujuan') onTargetAccountChange();
}

function setCatatMode(mode) {
  state.catatMode = mode;
  const idx = Math.max(0, CATAT_MODES.indexOf(mode));
  const pillColors = ['bg-rose-600', 'bg-emerald-600', 'accent-bg', 'bg-amber-500', 'accent-bg'];
  const pill = document.getElementById('catat-sliding-pill');
  if (pill) {
    pill.style.transform = `translateX(${idx * 100}%)`;
    pill.className = `segmented-pill-5 ${pillColors[idx]} shadow-sm`;
  }

  CATAT_MODES.forEach(m => {
    const btn = document.getElementById('mode-btn-' + m);
    if (!btn) return;
    const activeText = m === 'pecah' ? 'text-slate-950' : (m === 'transfer' || m === 'split' ? 'text-[color:var(--accent-fg)]' : 'text-white');
    btn.className = 'segmented-btn py-2 rounded-xl text-[11px] font-extrabold ' + (m === mode ? activeText : 'text-t-secondary');
  });

  const isSingle = ['keluar', 'masuk', 'transfer'].includes(mode);
  document.getElementById('single-trx-form').classList.toggle('hidden', !isSingle);
  document.getElementById('preset-bar-wrap').classList.toggle('hidden', !isSingle);
  document.getElementById('split-expense-form').classList.toggle('hidden', mode !== 'pecah');
  document.getElementById('split-trx-form').classList.toggle('hidden', mode !== 'split');

  if (isSingle) {
    const isTransfer = mode === 'transfer';
    document.getElementById('wrap-transfer-type').classList.toggle('hidden', !isTransfer);
    document.getElementById('wrap-talangan-toggle').classList.toggle('hidden', isTransfer);
    document.getElementById('wrap-akun-asal').classList.toggle('hidden', mode === 'masuk');
    document.getElementById('wrap-akun-tujuan').classList.toggle('hidden', mode === 'keluar');

    if (mode === 'keluar') {
      document.getElementById('talangan-toggle-title').textContent = 'Tandai sebagai Talangan / Nalangi';
      document.getElementById('talangan-toggle-desc').textContent = 'Saldo berkurang, tapi tidak masuk grafik belanja pribadi';
    } else if (mode === 'masuk') {
      document.getElementById('talangan-toggle-title').textContent = 'Ini Pelunasan Talangan / Bayar Hutang';
      document.getElementById('talangan-toggle-desc').textContent = 'Saldo bertambah, tidak menggembungkan pemasukan bulanan';
    }

    if (isTransfer) setTransferSubType(state.transferSubType);
    onTalanganToggleChange();
    renderCategoryChips();
    renderRecentDescChips();
  } else if (mode === 'pecah') {
    updateSplitExpenseSummary();
  } else {
    updateSplitSummary();
  }
  lucide.createIcons();
}

function onTalanganToggleChange() {
  const isTal = document.getElementById('f-is-talangan').checked;
  document.getElementById('wrap-kategori').classList.toggle('hidden', state.catatMode === 'transfer' || isTal);
}

function setTransferSubType(sub) {
  state.transferSubType = sub;
  const tfBtn = document.getElementById('sub-tf-btn');
  const invBtn = document.getElementById('sub-inv-btn');
  tfBtn.className = 'btn-spring py-2 rounded-xl border text-xs font-bold ' +
    (sub === 'Transfer' ? 'accent-bg border-transparent' : 'surface-muted text-t-secondary border-theme');
  invBtn.className = 'btn-spring py-2 rounded-xl border text-xs font-bold ' +
    (sub === 'Investasi' ? 'accent-bg border-transparent' : 'surface-muted text-t-secondary border-theme');
}

function onTargetAccountChange() {
  if (state.catatMode !== 'transfer' || !state.data) return;
  const accId = document.getElementById('f-akun-tujuan').value;
  const acc = state.data.accounts.find(a => a.account_id === accId);
  if (acc) setTransferSubType(acc.kategori_likuiditas === 'Investasi' ? 'Investasi' : 'Transfer');
}

function renderCategoryChips() {
  if (!state.data) return;
  let cats = [];
  if (state.catatMode === 'keluar') cats = state.data.categories.filter(c => c.jenis === 'Pengeluaran' || c.jenis === 'Donasi');
  else if (state.catatMode === 'masuk') cats = state.data.categories.filter(c => c.jenis === 'Pemasukan');
  else return;

  const hiddenInput = document.getElementById('f-category-id');
  if (!cats.some(c => c.category_id === hiddenInput.value)) {
    hiddenInput.value = cats[0] ? cats[0].category_id : '';
  }

  document.getElementById('category-chips').innerHTML = cats.map(c => {
    const active = c.category_id === hiddenInput.value;
    return `<button type="button" onclick="pickCategory('${esc(c.category_id)}')" class="btn-spring px-3 py-1.5 rounded-xl text-[11px] font-bold border ${
      active ? 'accent-bg border-transparent' : 'surface-muted text-t-secondary border-theme'
    }">${esc(c.nama_kategori)}</button>`;
  }).join('');
}

function pickCategory(catId) {
  haptic(8);
  document.getElementById('f-category-id').value = catId;
  renderCategoryChips();
}

function addQuickAmount(delta) {
  haptic(8);
  const el = document.getElementById('f-nominal');
  el.value = (parseRupiahInput(el.value) + delta).toLocaleString('id-ID');
}

function clearQuickAmount() {
  haptic(8);
  document.getElementById('f-nominal').value = '';
}

function applyOptimisticLocalChange(trx, direction = 1) {
  if (!state.data) return;
  const d = state.data;
  const s = d.summary;
  const nom = Number(trx.nominal || 0) * direction;
  const adm = Number(trx.biaya_admin || 0) * direction;

  const adjustAcc = (id, delta) => {
    const a = d.accounts.find(x => x.account_id === id);
    if (!a) return;
    a.modal_pokok_terkini += delta;
    a.nilai_pasar_terkini += delta;
    if (a.status === 'Aktif') {
      s.total_net_worth += delta;
      if (a.kategori_likuiditas === 'Likuid') s.total_liquid += delta;
      else s.total_investment += delta;
    }
  };

  if (trx.tipe === 'Pemasukan' || trx.tipe === 'Pelunasan') {
    adjustAcc(trx.akun_tujuan, nom - adm);
  } else if (trx.tipe === 'Pengeluaran' || trx.tipe === 'Donasi' || trx.tipe === 'Talangan' || trx.tipe === 'Rugi Investasi') {
    adjustAcc(trx.akun_asal, -(nom + adm));
  } else if (trx.tipe === 'Transfer' || trx.tipe === 'Investasi') {
    adjustAcc(trx.akun_asal, -(nom + adm));
    adjustAcc(trx.akun_tujuan, nom);
  }

  if (trx.tanggal.startsWith(d.active_month)) {
    const ms = s.active_month_stat;
    if (trx.tipe === 'Pemasukan') { ms.pemasukan += nom; ms.total_beban += adm; }
    else if (trx.tipe === 'Pengeluaran' || trx.tipe === 'Donasi') { ms.total_beban += (nom + adm); }
    else if (trx.tipe === 'Investasi') { ms.investasi += nom; ms.total_beban += adm; }
    else { ms.total_beban += adm; }
    ms.arus_kas_bersih = ms.pemasukan - ms.total_beban;
    s.health.expense_ratio_pct = ms.pemasukan > 0 ? Number(((ms.total_beban / ms.pemasukan) * 100).toFixed(1)) : 0;
  }

  if (trx.tipe === 'Talangan') {
    s.talangan.total_keluar += nom;
    s.talangan.saldo_piutang += nom;
  } else if (trx.tipe === 'Pelunasan') {
    s.talangan.total_kembali += nom;
    s.talangan.saldo_piutang -= nom;
  }
}

async function submitSingleTransaction(e) {
  e.preventDefault();
  const nominal = parseRupiahInput(document.getElementById('f-nominal').value);
  const admin = parseRupiahInput(document.getElementById('f-admin').value);
  const tanggal = document.getElementById('f-tanggal').value;
  const keterangan = document.getElementById('f-keterangan').value.trim();
  const isTalangan = document.getElementById('f-is-talangan').checked;

  if (nominal <= 0) { showToast('Masukkan nominal lebih dari 0', 'error'); return; }

  let tipe = 'Pengeluaran';
  let categoryId = document.getElementById('f-category-id').value;
  let akunAsal = '';
  let akunTujuan = '';

  if (state.catatMode === 'keluar') {
    if (isTalangan) { tipe = 'Talangan'; categoryId = 'CAT-12'; }
    else {
      const cat = state.data.categories.find(c => c.category_id === categoryId);
      tipe = cat && cat.jenis === 'Donasi' ? 'Donasi' : 'Pengeluaran';
    }
    akunAsal = document.getElementById('f-akun-asal').value;
  } else if (state.catatMode === 'masuk') {
    if (isTalangan) { tipe = 'Pelunasan'; categoryId = 'CAT-04'; }
    else tipe = 'Pemasukan';
    akunTujuan = document.getElementById('f-akun-tujuan').value;
  } else if (state.catatMode === 'transfer') {
    tipe = state.transferSubType;
    categoryId = tipe === 'Investasi' ? 'CAT-16' : 'CAT-15';
    akunAsal = document.getElementById('f-akun-asal').value;
    akunTujuan = document.getElementById('f-akun-tujuan').value;
    if (akunAsal === akunTujuan) { showToast('Akun asal dan tujuan tidak boleh sama', 'error'); return; }
  }

  const clientRef = makeClientRef('TRX');
  const backup = JSON.parse(JSON.stringify(state.data));
  const accMap = Object.fromEntries(state.data.accounts.map(a => [a.account_id, a.nama_akun]));
  const labelDetail = keterangan || (tipe === 'Transfer' || tipe === 'Investasi'
    ? `${accMap[akunAsal]} → ${accMap[akunTujuan]}`
    : (accMap[akunAsal] || accMap[akunTujuan] || tipe));

  const tempTrx = {
    trx_id: 'TEMP-' + Date.now(),
    tanggal, tipe, category_id: categoryId,
    akun_asal: akunAsal, akun_tujuan: akunTujuan,
    nominal, biaya_admin: admin, keterangan, batch_ref: ''
  };

  const targetMonth = tanggal.slice(0, 7);
  state.data.transactions.unshift(tempTrx);
  applyOptimisticLocalChange(tempTrx, 1);
  if (tipe === 'Talangan') {
    state.data.open_talangan = state.data.open_talangan || [];
    state.data.open_talangan.unshift({
      trx_id: tempTrx.trx_id, tanggal, akun_asal: akunAsal,
      nominal, terbayar: 0, sisa: nominal, keterangan: keterangan || 'Talangan'
    });
  }

  document.getElementById('f-nominal').value = '';
  document.getElementById('f-admin').value = '';
  document.getElementById('f-keterangan').value = '';
  document.getElementById('f-is-talangan').checked = false;
  document.getElementById('mini-calc-box').classList.add('hidden');
  onTalanganToggleChange();

  saveCache(state.data.active_month, state.data);
  renderAll();
  showSuccessOverlay(tipe === 'Talangan' ? 'Talangan Dicatat!' : 'Catatan Tersimpan!', formatRp(nominal, false), labelDetail);
  switchTab('beranda');
  setLoading(true, 'Menyimpan ke server...');

  const payload = {
    client_ref: clientRef,
    tanggal, tipe, category_id: categoryId,
    akun_asal: akunAsal, akun_tujuan: akunTujuan,
    nominal, biaya_admin: admin, keterangan,
    active_month: targetMonth
  };

  try {
    const res = await apiCall('addTransaction', payload);
    if (!res.ok) throw new Error(res.error);
    state.activeMonth = targetMonth;
    updateMonthLabels();
    state.data = res.data;
    saveCache(targetMonth, res.data);
    renderAll();
    const nowTime = new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
    setLoading(false, 'Tersinkron ' + nowTime);
  } catch (err) {
    if (isNetworkError(err)) {
      enqueueOfflineAction('addTransaction', payload, labelDetail);
      setLoading(false, 'Antrean offline');
      showToast('Offline — catatan diamankan di antrean & akan dikirim otomatis', 'info');
    } else {
      state.data = backup;
      saveCache(backup.active_month, backup);
      renderAll();
      setLoading(false, 'Gagal simpan');
      showToast('Gagal kirim: ' + err.message, 'error');
    }
  }
}

/* --- PECAH 1 NOTA (SPLIT EXPENSE) --- */
function addSplitExpenseRow(defaultType = 'Pengeluaran') {
  if (!state.data) return;
  const expCats = state.data.categories.filter(c => c.jenis === 'Pengeluaran' || c.jenis === 'Donasi');
  const catOpts = expCats.map(c =>
    `<option value="${esc(c.category_id)}">${esc(c.nama_kategori)}</option>`
  ).join('');

  const wrap = document.getElementById('se-rows');
  const row = document.createElement('div');
  row.className = 'se-row rounded-2xl surface-muted border border-theme p-3 space-y-2';
  const isTal = defaultType === 'Talangan';

  row.innerHTML = `
    <div class="flex items-center gap-2">
      <select class="se-tipe px-2.5 py-2 text-xs font-extrabold surface-input rounded-xl" onchange="onSplitExpTypeChange(this)">
        <option value="Pengeluaran" ${defaultType === 'Pengeluaran' ? 'selected' : ''}>Pribadi</option>
        <option value="Talangan" ${defaultType === 'Talangan' ? 'selected' : ''}>Talangan</option>
        <option value="Donasi" ${defaultType === 'Donasi' ? 'selected' : ''}>Donasi</option>
      </select>
      <select class="se-cat flex-1 px-2.5 py-2 text-xs font-bold surface-input rounded-xl ${isTal ? 'opacity-40 pointer-events-none' : ''}">${catOpts}</select>
      <button type="button" onclick="this.closest('.se-row').remove(); updateSplitExpenseSummary();" class="btn-spring p-2 rounded-xl text-rose-500 hover:bg-rose-500/10" aria-label="Hapus baris"><i data-lucide="trash-2" class="w-3.5 h-3.5"></i></button>
    </div>
    <div class="grid grid-cols-2 gap-2">
      <input type="text" inputmode="numeric" placeholder="Nominal (Rp)" oninput="formatRupiahInput(this); updateSplitExpenseSummary();" class="se-nom px-2.5 py-2 text-xs font-extrabold surface-input rounded-xl tabular-nums" />
      <input type="text" placeholder="${isTal ? 'Nama teman (cth: Si A)' : 'Keterangan (opsional)'}" class="se-ket px-2.5 py-2 text-xs surface-input rounded-xl" />
    </div>`;
  wrap.appendChild(row);
  lucide.createIcons();
  updateSplitExpenseSummary();
}

function onSplitExpTypeChange(selEl) {
  const row = selEl.closest('.se-row');
  const catSel = row.querySelector('.se-cat');
  const ketInput = row.querySelector('.se-ket');
  const isTal = selEl.value === 'Talangan';
  catSel.classList.toggle('opacity-40', isTal);
  catSel.classList.toggle('pointer-events-none', isTal);
  ketInput.placeholder = isTal ? 'Nama teman (cth: Si A)' : 'Keterangan (opsional)';
  updateSplitExpenseSummary();
}

function updateSplitExpenseSummary() {
  let pribadi = parseRupiahInput(document.getElementById('se-admin').value);
  let talangan = 0;

  document.querySelectorAll('#se-rows .se-row').forEach(r => {
    const tipe = r.querySelector('.se-tipe').value;
    const nom = parseRupiahInput(r.querySelector('.se-nom').value);
    if (tipe === 'Talangan') talangan += nom;
    else pribadi += nom;
  });

  const total = pribadi + talangan;
  document.getElementById('se-sum-pribadi').textContent = formatRp(pribadi, false);
  document.getElementById('se-sum-talangan').textContent = formatRp(talangan, false);
  document.getElementById('se-sum-total').textContent = formatRp(total, false);

  const receipt = parseRupiahInput(document.getElementById('se-receipt-total').value);
  const diffRow = document.getElementById('se-diff-row');
  const diffVal = document.getElementById('se-diff-val');
  if (receipt > 0) {
    diffRow.classList.remove('hidden');
    const diff = total - receipt;
    if (diff === 0) {
      diffVal.textContent = 'Klop 100% ✓';
      diffVal.className = 'font-extrabold text-emerald-300 tabular-nums';
    } else {
      diffVal.textContent = `${diff > 0 ? 'Lebih ' : 'Kurang '}${formatRp(Math.abs(diff), false)}`;
      diffVal.className = 'font-extrabold text-amber-300 tabular-nums';
    }
  } else {
    diffRow.classList.add('hidden');
  }
}

async function submitSplitExpense(e) {
  e.preventDefault();
  const tanggal = document.getElementById('se-tanggal').value;
  const ketUmum = document.getElementById('se-ket-umum').value.trim();
  const akunAsal = document.getElementById('se-akun-asal').value;
  const admin = parseRupiahInput(document.getElementById('se-admin').value);

  const items = [];
  let totalAll = admin;
  document.querySelectorAll('#se-rows .se-row').forEach(r => {
    const tipe = r.querySelector('.se-tipe').value;
    const nom = parseRupiahInput(r.querySelector('.se-nom').value);
    const catId = tipe === 'Talangan' ? 'CAT-12' : r.querySelector('.se-cat').value;
    const ket = r.querySelector('.se-ket').value.trim();
    if (nom <= 0) return;
    totalAll += nom;
    items.push({ tipe, category_id: catId, nominal: nom, keterangan: ket });
  });

  if (items.length < 2) {
    showToast('Pecah nota minimal butuh 2 baris nominal terisi', 'error');
    return;
  }

  const payload = {
    client_ref: makeClientRef('NOTA'),
    tanggal,
    akun_asal: akunAsal,
    biaya_admin: admin,
    keterangan_umum: ketUmum,
    items,
    active_month: tanggal.slice(0, 7)
  };

  const btn = document.getElementById('btn-submit-split-exp');
  btn.disabled = true; btn.classList.add('opacity-60');
  setLoading(true, 'Menyimpan pecah nota...');
  try {
    const res = await apiCall('addSplitExpense', payload);
    if (!res.ok) throw new Error(res.error);
    state.activeMonth = tanggal.slice(0, 7);
    updateMonthLabels();
    state.data = res.data;
    saveCache(state.activeMonth, res.data);
    document.getElementById('se-ket-umum').value = '';
    document.getElementById('se-admin').value = '';
    document.getElementById('se-receipt-total').value = '';
    document.getElementById('se-rows').innerHTML = '';
    renderAll();
    setLoading(false, 'Pecah nota tersimpan');
    showSuccessOverlay('Nota Terpecah!', formatRp(totalAll, false), `${items.length} rincian tercatat rapi`);
    switchTab('beranda');
  } catch (err) {
    if (isNetworkError(err)) {
      enqueueOfflineAction('addSplitExpense', payload, ketUmum || 'Pecah Nota');
      document.getElementById('se-ket-umum').value = '';
      document.getElementById('se-admin').value = '';
      document.getElementById('se-receipt-total').value = '';
      document.getElementById('se-rows').innerHTML = '';
      initCatatFormOptions();
      setLoading(false, 'Antrean offline');
      showToast('Offline — pecah nota masuk antrean otomatis', 'info');
      switchTab('beranda');
    } else {
      setLoading(false, 'Gagal simpan');
      showToast(err.message, 'error');
    }
  } finally {
    btn.disabled = false; btn.classList.remove('opacity-60');
  }
}

/* --- BAGI DANA (SPLIT TRANSFER) --- */
function addSplitRow(defaultAccId = '') {
  if (!state.data) return;
  const accounts = state.data.accounts.filter(a => a.status === 'Aktif');
  const wrap = document.getElementById('split-rows');
  const row = document.createElement('div');
  row.className = 'split-row rounded-2xl surface-muted border border-theme p-3 space-y-2';
  const opts = accounts.map(a =>
    `<option value="${esc(a.account_id)}" ${a.account_id === defaultAccId ? 'selected' : ''}>${esc(a.nama_akun)}</option>`
  ).join('');

  row.innerHTML = `
    <div class="flex items-center gap-2">
      <select class="sp-dest flex-1 px-2.5 py-2 text-xs font-bold surface-input rounded-xl" onchange="updateSplitSummary()">${opts}</select>
      <button type="button" onclick="this.closest('.split-row').remove(); updateSplitSummary();" class="btn-spring p-2 rounded-xl text-rose-500 hover:bg-rose-500/10"><i data-lucide="trash-2" class="w-3.5 h-3.5"></i></button>
    </div>
    <div class="grid grid-cols-2 gap-2">
      <input type="text" inputmode="numeric" placeholder="Nominal (Rp)" oninput="formatRupiahInput(this); updateSplitSummary();" class="sp-nom px-2.5 py-2 text-xs font-extrabold surface-input rounded-xl tabular-nums" />
      <input type="text" inputmode="numeric" placeholder="Admin (opsional)" oninput="formatRupiahInput(this); updateSplitSummary();" class="sp-adm px-2.5 py-2 text-xs surface-input rounded-xl tabular-nums" />
    </div>`;
  wrap.appendChild(row);
  lucide.createIcons();
  updateSplitSummary();
}

function updateSplitSummary() {
  if (!state.data) return;
  const asalId = document.getElementById('sp-akun-asal').value;
  const asalAcc = state.data.accounts.find(a => a.account_id === asalId);
  const saldoAsal = asalAcc ? asalAcc.nilai_pasar_terkini : 0;

  let totalOut = 0;
  document.querySelectorAll('#split-rows .split-row').forEach(r => {
    totalOut += parseRupiahInput(r.querySelector('.sp-nom').value);
    totalOut += parseRupiahInput(r.querySelector('.sp-adm').value);
  });

  const rem = saldoAsal - totalOut;
  document.getElementById('sp-total-out').textContent = formatRp(totalOut, false);
  const remEl = document.getElementById('sp-remaining');
  remEl.textContent = formatRp(rem, false);
  remEl.className = 'font-extrabold tabular-nums ' + (rem >= 0 ? 'text-emerald-300' : 'text-rose-300');
}

async function submitSplitTransfer(e) {
  e.preventDefault();
  const tanggal = document.getElementById('sp-tanggal').value;
  const akunAsal = document.getElementById('sp-akun-asal').value;
  const ketUmum = document.getElementById('sp-ket-umum').value.trim() || 'Alokasi Dana';
  const accMap = Object.fromEntries(state.data.accounts.map(a => [a.account_id, a]));

  const items = [];
  let totalAmt = 0;
  let invalidMsg = '';
  document.querySelectorAll('#split-rows .split-row').forEach(r => {
    const destId = r.querySelector('.sp-dest').value;
    const nom = parseRupiahInput(r.querySelector('.sp-nom').value);
    const adm = parseRupiahInput(r.querySelector('.sp-adm').value);
    if (nom <= 0) return;
    if (destId === akunAsal) { invalidMsg = 'Pos tujuan tidak boleh sama dengan sumber.'; return; }
    const destAcc = accMap[destId];
    const isInv = destAcc && destAcc.kategori_likuiditas === 'Investasi';
    totalAmt += nom;
    items.push({
      tipe: isInv ? 'Investasi' : 'Transfer',
      akun_tujuan: destId, nominal: nom, biaya_admin: adm,
      category_id: isInv ? 'CAT-16' : 'CAT-15',
      keterangan: `${ketUmum} → ${destAcc ? destAcc.nama_akun : destId}`
    });
  });

  if (invalidMsg) { showToast(invalidMsg, 'error'); return; }
  if (items.length === 0) { showToast('Isi minimal 1 nominal tujuan', 'error'); return; }

  const payload = {
    client_ref: makeClientRef('SPLIT'),
    tanggal, akun_asal: akunAsal, keterangan_umum: ketUmum,
    items, active_month: tanggal.slice(0, 7)
  };

  const btn = document.getElementById('btn-submit-split');
  btn.disabled = true; btn.classList.add('opacity-60');
  setLoading(true, 'Menyimpan alokasi...');
  try {
    const res = await apiCall('addSplitTransfer', payload);
    if (!res.ok) throw new Error(res.error);
    state.activeMonth = tanggal.slice(0, 7);
    updateMonthLabels();
    state.data = res.data;
    saveCache(state.activeMonth, res.data);
    document.getElementById('split-rows').innerHTML = '';
    renderAll();
    setLoading(false, 'Alokasi tersimpan');
    showSuccessOverlay('Bagi Dana Berhasil!', formatRp(totalAmt, false), `${res.count} pos alokasi sekaligus tercatat`);
    switchTab('beranda');
  } catch (err) {
    if (isNetworkError(err)) {
      enqueueOfflineAction('addSplitTransfer', payload, ketUmum);
      document.getElementById('split-rows').innerHTML = '';
      initCatatFormOptions();
      setLoading(false, 'Antrean offline');
      showToast('Offline — bagi dana masuk antrean otomatis', 'info');
      switchTab('beranda');
    } else {
      setLoading(false, 'Gagal simpan');
      showToast(err.message, 'error');
    }
  } finally {
    btn.disabled = false; btn.classList.remove('opacity-60');
  }
}

/* === AKHIR BAGIAN 1/2 — TEMPEL BAGIAN 2/2 TEPAT DI BAWAH BARIS INI === */
/* =========================================================================
 * 10. DAFTAR TALANGAN & PELUNASAN 1-KLIK
 * ========================================================================= */
function openTalanganModal() {
  if (!state.data) return;
  haptic(8);
  const liquidAccs = state.data.accounts.filter(a => a.status === 'Aktif' && a.kategori_likuiditas === 'Likuid');
  const sel = document.getElementById('tal-target-acc');
  sel.innerHTML = liquidAccs.map(a =>
    `<option value="${esc(a.account_id)}">${esc(a.nama_akun)} (${formatRp(a.nilai_pasar_terkini)})</option>`
  ).join('');
  if (liquidAccs.some(a => a.account_id === 'ACC-01')) sel.value = 'ACC-01';
  renderTalanganModalContent();
  openModal('modal-talangan');
}

function renderTalanganModalContent() {
  const openItems = state.data.open_talangan || [];
  const tal = state.data.summary.talangan || { saldo_piutang: 0 };
  const accMap = Object.fromEntries(state.data.accounts.map(a => [a.account_id, a.nama_akun]));

  document.getElementById('tal-modal-summary').textContent =
    `Total piutang aktif: ${formatRp(tal.saldo_piutang)} (${openItems.length} item belum lunas)`;

  const list = document.getElementById('tal-open-list');
  if (openItems.length === 0) {
    list.innerHTML = `<div class="py-8 text-center text-xs text-t-muted">Tidak ada talangan yang masih terbuka. Semua sudah lunas!</div>`;
    return;
  }

  list.innerHTML = openItems.map(item => `
    <div class="rounded-2xl surface-muted border border-theme p-3.5 space-y-2.5">
      <div class="flex items-start justify-between gap-2">
        <div class="min-w-0">
          <p class="text-xs font-extrabold text-t-primary truncate">${esc(item.keterangan)}</p>
          <p class="text-[10px] text-t-muted">${esc(item.tanggal)} • Dari ${esc(accMap[item.akun_asal] || item.akun_asal)}${item.terbayar > 0 ? ` • Sudah masuk ${formatRp(item.terbayar)}` : ''}</p>
        </div>
        <p class="text-sm font-extrabold text-amber-600 dark:text-amber-400 tabular-nums shrink-0">${formatRp(item.sisa)}</p>
      </div>
      <div class="flex gap-2">
        <button type="button" onclick="settleTalanganItem('${esc(item.trx_id)}', ${item.sisa})" class="btn-spring flex-1 py-2 rounded-xl accent-bg text-[11px] font-extrabold">Tandai Lunas (${formatRp(item.sisa, false)})</button>
        <button type="button" onclick="settleTalanganPartial('${esc(item.trx_id)}', ${item.sisa})" class="btn-spring px-3 py-2 rounded-xl surface-card text-[11px] font-bold text-t-secondary">Cicil</button>
      </div>
    </div>`).join('');
}

function settleTalanganPartial(trxId, maxSisa) {
  const input = prompt(`Masukkan nominal cicilan pelunasan (maksimal ${formatRp(maxSisa, false)}):`, String(maxSisa));
  if (input === null) return;
  const amt = parseRupiahInput(input);
  if (amt <= 0) { showToast('Nominal tidak valid', 'error'); return; }
  if (amt > maxSisa) { showToast(`Nominal tidak boleh melebihi sisa ${formatRp(maxSisa, false)}`, 'error'); return; }
  settleTalanganItem(trxId, amt);
}

async function settleTalanganItem(trxId, amount) {
  if (String(trxId).startsWith('TEMP-')) {
    showToast('Tunggu sinkronisasi talangan selesai dulu', 'info');
    return;
  }
  const akunTujuan = document.getElementById('tal-target-acc').value;
  if (!akunTujuan) { showToast('Pilih rekening penerima dana dulu', 'error'); return; }

  const item = (state.data.open_talangan || []).find(x => x.trx_id === trxId);
  if (!item || amount > item.sisa) { showToast('Nominal melebihi sisa talangan', 'error'); return; }

  const backup = JSON.parse(JSON.stringify(state.data));
  const tanggal = getJakartaDateByOffset(0);
  const accMap = Object.fromEntries(state.data.accounts.map(a => [a.account_id, a.nama_akun]));

  item.terbayar += amount;
  item.sisa = Math.max(0, item.sisa - amount);
  if (item.sisa === 0) {
    state.data.open_talangan = state.data.open_talangan.filter(x => x.trx_id !== trxId);
  }
  applyOptimisticLocalChange({ tanggal, tipe: 'Pelunasan', akun_tujuan: akunTujuan, nominal: amount, biaya_admin: 0 }, 1);
  saveCache(state.data.active_month || state.activeMonth, state.data);
  renderAll();
  showSuccessOverlay('Talangan Dilunasi!', formatRp(amount, false), `Masuk ke ${accMap[akunTujuan] || akunTujuan}`);
  setLoading(true, 'Menyimpan pelunasan...');

  const payload = {
    client_ref: makeClientRef('LUNAS'),
    talangan_trx_id: trxId,
    akun_tujuan: akunTujuan,
    tanggal,
    nominal: amount,
    active_month: state.activeMonth
  };

  try {
    const res = await apiCall('settleTalangan', payload);
    if (!res.ok) throw new Error(res.error);
    state.data = res.data;
    saveCache(state.activeMonth, res.data);
    renderAll();
    setLoading(false, 'Pelunasan tersinkron');
  } catch (err) {
    if (isNetworkError(err)) {
      enqueueOfflineAction('settleTalangan', payload, `Lunas ${item.keterangan}`);
      setLoading(false, 'Antrean offline');
      showToast('Offline — pelunasan masuk antrean otomatis', 'info');
    } else {
      state.data = backup;
      saveCache(backup.active_month || state.activeMonth, backup);
      renderAll();
      setLoading(false, 'Gagal simpan');
      showToast('Gagal mencatat pelunasan: ' + err.message, 'error');
    }
  }
}

/* =========================================================================
 * 11. EDIT, DUPLIKAT & HAPUS TRANSAKSI
 * ========================================================================= */
function openEditTransaction(trxId) {
  haptic(8);
  const trx = state.data.transactions.find(t => t.trx_id === trxId);
  if (!trx) return;

  const accOpts = '<option value="">— Tidak Ada —</option>' + state.data.accounts.map(a =>
    `<option value="${esc(a.account_id)}">${esc(a.nama_akun)}</option>`
  ).join('');
  const catOpts = state.data.categories.map(c =>
    `<option value="${esc(c.category_id)}">${esc(c.jenis)} — ${esc(c.nama_kategori)}</option>`
  ).join('');

  document.getElementById('ed-asal').innerHTML = accOpts;
  document.getElementById('ed-tujuan').innerHTML = accOpts;
  document.getElementById('ed-kategori').innerHTML = catOpts;

  document.getElementById('ed-trx-id').value = trx.trx_id;
  document.getElementById('ed-trx-id-label').textContent = trx.trx_id + (trx.batch_ref ? ' • ' + trx.batch_ref : '');
  document.getElementById('ed-tanggal').value = trx.tanggal;
  document.getElementById('ed-tipe').value = trx.tipe;
  document.getElementById('ed-nominal').value = Number(trx.nominal).toLocaleString('id-ID');
  document.getElementById('ed-admin').value = trx.biaya_admin > 0 ? Number(trx.biaya_admin).toLocaleString('id-ID') : '';
  document.getElementById('ed-asal').value = trx.akun_asal || '';
  document.getElementById('ed-tujuan').value = trx.akun_tujuan || '';
  document.getElementById('ed-kategori').value = trx.category_id || '';
  document.getElementById('ed-keterangan').value = trx.keterangan || '';

  syncEditFormVisibility();
  openModal('modal-edit-trx');
}

function syncEditFormVisibility() {
  const tipe = document.getElementById('ed-tipe').value;
  document.getElementById('ed-wrap-asal').classList.toggle('hidden', tipe === 'Pemasukan' || tipe === 'Pelunasan');
  document.getElementById('ed-wrap-tujuan').classList.toggle('hidden', ['Pengeluaran', 'Donasi', 'Talangan', 'Rugi Investasi'].includes(tipe));
}

function duplicateTransaction(trxId) {
  const trx = state.data.transactions.find(t => t.trx_id === trxId);
  if (!trx) return;
  if (String(trxId).startsWith('TEMP-')) {
    showToast('Tunggu sinkronisasi selesai dulu', 'info');
    return;
  }
  if (trx.tipe === 'Rugi Investasi') {
    showToast('Catat penjualan investasi lewat tombol Cairkan di tab Dompet', 'info');
    return;
  }
  haptic(10);

  let mode = 'keluar';
  if (trx.tipe === 'Pemasukan' || trx.tipe === 'Pelunasan') mode = 'masuk';
  else if (trx.tipe === 'Transfer' || trx.tipe === 'Investasi') mode = 'transfer';

  switchTab('catat');
  setCatatMode(mode);
  document.getElementById('f-nominal').value = Number(trx.nominal).toLocaleString('id-ID');
  document.getElementById('f-admin').value = trx.biaya_admin > 0 ? Number(trx.biaya_admin).toLocaleString('id-ID') : '';
  document.getElementById('f-tanggal').value = getJakartaDateByOffset(0);
  document.getElementById('f-keterangan').value = trx.keterangan || '';
  document.getElementById('f-is-talangan').checked = (trx.tipe === 'Talangan' || trx.tipe === 'Pelunasan');
  onTalanganToggleChange();

  if (trx.akun_asal) document.getElementById('f-akun-asal').value = trx.akun_asal;
  if (trx.akun_tujuan) document.getElementById('f-akun-tujuan').value = trx.akun_tujuan;
  if (mode === 'transfer') setTransferSubType(trx.tipe);
  if (trx.category_id) {
    document.getElementById('f-category-id').value = trx.category_id;
    renderCategoryChips();
  }
  showToast('Catatan diduplikat ke Hari Ini — cek lalu Simpan', 'info');
}

function duplicateFromEditModal() {
  const trxId = document.getElementById('ed-trx-id').value;
  closeModal('modal-edit-trx');
  duplicateTransaction(trxId);
}

async function submitEditTransaction(e) {
  e.preventDefault();
  const tipe = document.getElementById('ed-tipe').value;
  const payload = {
    trx_id: document.getElementById('ed-trx-id').value,
    tanggal: document.getElementById('ed-tanggal').value,
    tipe,
    category_id: document.getElementById('ed-kategori').value,
    akun_asal: (tipe === 'Pemasukan' || tipe === 'Pelunasan') ? '' : document.getElementById('ed-asal').value,
    akun_tujuan: ['Pengeluaran', 'Donasi', 'Talangan', 'Rugi Investasi'].includes(tipe) ? '' : document.getElementById('ed-tujuan').value,
    nominal: parseRupiahInput(document.getElementById('ed-nominal').value),
    biaya_admin: parseRupiahInput(document.getElementById('ed-admin').value),
    keterangan: document.getElementById('ed-keterangan').value.trim(),
    active_month: state.activeMonth
  };

  const btn = document.getElementById('btn-save-edit');
  btn.disabled = true;
  setLoading(true, 'Menyimpan perubahan...');
  try {
    const res = await apiCall('updateTransaction', payload);
    if (!res.ok) throw new Error(res.error);
    state.data = res.data;
    saveCache(state.activeMonth, res.data);
    renderAll();
    closeModal('modal-edit-trx');
    setLoading(false, 'Perubahan tersimpan');
    haptic([10, 25, 10]);
    showToast('Catatan berhasil diperbarui');
  } catch (err) {
    setLoading(false, 'Gagal ubah');
    showToast(err.message, 'error');
  } finally { btn.disabled = false; }
}

async function quickDeleteTransaction(trxId) {
  if (String(trxId).startsWith('TEMP-')) {
    showToast('Catatan ini masih di antrean offline', 'info');
    return;
  }
  const trx = state.data.transactions.find(t => t.trx_id === trxId);
  if (!trx) return;
  if (!confirm(`Hapus catatan "${trx.keterangan || trx.tipe}" (${formatRp(trx.nominal, false)})? Saldo akan otomatis dikembalikan.`)) return;
  await executeDeleteTransaction(trxId);
}

async function confirmDeleteTransaction() {
  const trxId = document.getElementById('ed-trx-id').value;
  if (!confirm('Hapus catatan ' + trxId + '? Saldo rekening terkait akan otomatis dikembalikan.')) return;
  closeModal('modal-edit-trx');
  await executeDeleteTransaction(trxId);
}

async function executeDeleteTransaction(trxId) {
  const trx = state.data.transactions.find(t => t.trx_id === trxId);
  if (!trx) return;
  const backup = JSON.parse(JSON.stringify(state.data));

  state.data.transactions = state.data.transactions.filter(t => t.trx_id !== trxId);
  applyOptimisticLocalChange(trx, -1);
  renderAll();
  showToast('Catatan dihapus', 'info');
  setLoading(true, 'Menghapus di server...');

  try {
    const res = await apiCall('deleteTransaction', { trx_id: trxId, active_month: state.activeMonth });
    if (!res.ok) throw new Error(res.error);
    state.data = res.data;
    saveCache(state.activeMonth, res.data);
    renderAll();
    setLoading(false, 'Terhapus');
  } catch (err) {
    state.data = backup;
    saveCache(backup.active_month || state.activeMonth, backup);
    renderAll();
    setLoading(false, 'Gagal hapus');
    showToast('Gagal menghapus di server: ' + err.message, 'error');
  }
}

/* =========================================================================
 * 12. DOMPET, TARGET TABUNGAN, MUTASI PER AKUN, VALUASI & PENCAIRAN
 * ========================================================================= */
function renderDompet() {
  const s = state.data.summary;
  const total = s.total_net_worth || 1;
  const liqPct = ((s.total_liquid / total) * 100).toFixed(1);
  const invPct = ((s.total_investment / total) * 100).toFixed(1);

  const activeAccounts = state.data.accounts.filter(a => a.status === 'Aktif');
  const archivedAccounts = state.data.accounts.filter(a => a.status !== 'Aktif');

  document.getElementById('dompet-count-title').textContent = `Komposisi ${activeAccounts.length} Aset`;
  document.getElementById('bar-liquid').style.width = liqPct + '%';
  document.getElementById('bar-invest').style.width = invPct + '%';
  document.getElementById('dompet-liquid-pct').textContent = liqPct + '%';
  document.getElementById('dompet-inv-pct').textContent = invPct + '%';
  document.getElementById('dompet-liquid-total').textContent = formatRp(s.total_liquid);
  document.getElementById('dompet-inv-total').textContent = formatRp(s.total_investment);

  const liquid = activeAccounts.filter(a => a.kategori_likuiditas === 'Likuid');
  const invest = activeAccounts.filter(a => a.kategori_likuiditas !== 'Likuid');

  document.getElementById('liquid-accounts-list').innerHTML = liquid.map(a => {
    const gs = getGroupStyle(a.kelompok);
    return `
      <div onclick="openAccountLedger('${esc(a.account_id)}')" class="btn-spring cursor-pointer rounded-2xl surface-card border-l-4 ${gs.border} p-3.5 relative">
        <div class="flex items-center justify-between gap-1">
          <span class="inline-flex items-center gap-1 text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-lg ${gs.pill}">
            <i data-lucide="${gs.icon}" class="w-3 h-3"></i>${esc(a.kelompok)}
          </span>
          <button type="button" onclick="event.stopPropagation(); openAccountModal('${esc(a.account_id)}')" class="p-1 text-t-muted hover:text-t-primary" title="Ubah Akun">
            <i data-lucide="pencil" class="w-3 h-3"></i>
          </button>
        </div>
        <p class="text-xs font-extrabold text-t-primary mt-2 truncate">${esc(a.nama_akun)}</p>
        <p class="text-sm font-extrabold text-t-primary mt-0.5 tabular-nums">${formatRp(a.nilai_pasar_terkini)}</p>
      </div>`;
  }).join('');

  document.getElementById('invest-accounts-list').innerHTML = invest.map(a => {
    const gs = getGroupStyle(a.kelompok);
    const isFluk = a.tipe_valuasi === 'Fluktuatif';
    const pnlColor = a.unrealized_pnl > 0 ? 'text-emerald-600 dark:text-emerald-400' : (a.unrealized_pnl < 0 ? 'text-rose-600 dark:text-rose-400' : 'text-t-muted');
    const roiSign = a.roi_persen > 0 ? '+' : '';
    return `
      <div onclick="openAccountLedger('${esc(a.account_id)}')" class="btn-spring cursor-pointer rounded-2xl surface-card border-l-4 ${gs.border} p-4">
        <div class="flex items-start justify-between gap-2">
          <div class="min-w-0">
            <div class="flex items-center gap-1.5">
              <span class="inline-flex items-center gap-1 text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-lg ${gs.pill}">
                <i data-lucide="${gs.icon}" class="w-3 h-3"></i>${esc(a.kelompok)}
              </span>
              <button type="button" onclick="event.stopPropagation(); openAccountModal('${esc(a.account_id)}')" class="p-1 text-t-muted hover:text-t-primary" title="Ubah Akun">
                <i data-lucide="pencil" class="w-3 h-3"></i>
              </button>
            </div>
            <p class="text-sm font-extrabold text-t-primary mt-1.5 truncate">${esc(a.nama_akun)}</p>
          </div>
          <div class="text-right shrink-0">
            <p class="text-sm font-extrabold text-t-primary tabular-nums">${formatRp(a.nilai_pasar_terkini)}</p>
            <p class="text-[11px] font-bold ${pnlColor} tabular-nums">${formatSignedRp(a.unrealized_pnl)} (${roiSign}${a.roi_persen}%)</p>
          </div>
        </div>
        <div class="mt-3 pt-2.5 border-t border-theme flex items-center justify-between gap-2 flex-wrap">
          <span class="text-[11px] text-t-muted">Modal Disetor: <strong class="text-t-secondary tabular-nums">${formatRp(a.modal_pokok_terkini)}</strong></span>
          <div class="flex items-center gap-1.5">
            ${a.modal_pokok_terkini > 0
              ? `<button type="button" onclick="event.stopPropagation(); openLiquidateModal('${esc(a.account_id)}')" class="btn-spring px-2.5 py-1.5 rounded-xl surface-muted text-t-secondary text-[11px] font-extrabold">Cairkan</button>`
              : ''}
            ${isFluk
              ? `<button type="button" onclick="event.stopPropagation(); openValuationModal('${esc(a.account_id)}')" class="btn-spring px-3 py-1.5 rounded-xl accent-soft text-[11px] font-extrabold">Update Nilai</button>`
              : '<span class="text-[10px] text-t-muted">Nilai Tetap</span>'}
          </div>
        </div>
      </div>`;
  }).join('');

  const arcWrap = document.getElementById('archived-accounts-wrap');
  if (archivedAccounts.length > 0) {
    arcWrap.classList.remove('hidden');
    document.getElementById('archived-accounts-list').innerHTML = archivedAccounts.map(a => `
      <div class="flex items-center justify-between text-xs py-1">
        <span class="text-t-muted">${esc(a.nama_akun)} (${formatRp(a.nilai_pasar_terkini)})</span>
        <button type="button" onclick="openAccountModal('${esc(a.account_id)}')" class="text-[11px] font-bold accent-text">Aktifkan / Ubah</button>
      </div>`).join('');
  } else {
    arcWrap.classList.add('hidden');
  }

  renderGoalsList();

  const accMap = Object.fromEntries(state.data.accounts.map(a => [a.account_id, a.nama_akun]));
  const vals = (state.data.valuations || []).slice(0, 10);
  const valContainer = document.getElementById('valuation-logs-list');
  if (vals.length === 0) {
    valContainer.innerHTML = '<p class="text-t-muted text-center py-4">Belum ada log nilai pasar.</p>';
  } else {
    valContainer.innerHTML = vals.map(v => {
      const pnlColor = v.unrealized_pnl >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400';
      return `
        <div class="py-2.5 flex items-center justify-between gap-2">
          <div>
            <p class="font-extrabold text-t-primary">${esc(accMap[v.account_id] || v.account_id)}</p>
            <p class="text-[11px] text-t-muted">${esc(v.tanggal)} • ${esc(v.catatan)}</p>
          </div>
          <div class="text-right tabular-nums">
            <p class="font-extrabold text-t-primary">${formatRp(v.nilai_pasar)}</p>
            <p class="text-[11px] font-bold ${pnlColor}">${formatSignedRp(v.unrealized_pnl)} (${v.roi_persen > 0 ? '+' : ''}${v.roi_persen}%)</p>
          </div>
        </div>`;
    }).join('');
  }
}

/* --- TARGET TABUNGAN (SINKING FUND) --- */
function getGoals() {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.GOALS);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch (_) { return []; }
}

function renderGoalsList() {
  const goals = getGoals();
  const box = document.getElementById('goals-list');
  const infoEl = document.getElementById('goals-reserved-info');
  if (!box) return;

  const totalReserved = goals.reduce((s, g) => s + Number(g.current || 0), 0);
  const liquidFree = state.data ? Math.max(0, state.data.summary.total_liquid - totalReserved) : 0;

  if (goals.length === 0) {
    infoEl.textContent = 'Pisahkan dana khusus agar tidak terpakai';
    box.innerHTML = `<p class="text-[11px] text-t-muted text-center py-3">Belum ada target tabungan. Klik <strong>+ Target</strong> untuk membuat pos khusus.</p>`;
    return;
  }

  infoEl.textContent = `Tersisih ${formatRp(totalReserved)} • Dana cair bebas: ${formatRp(liquidFree)}`;
  const accMap = state.data ? Object.fromEntries(state.data.accounts.map(a => [a.account_id, a.nama_akun])) : {};

  box.innerHTML = goals.map(g => {
    const pct = g.target > 0 ? Math.min(100, Math.round((g.current / g.target) * 100)) : 0;
    const subParts = [];
    if (g.account_id && accMap[g.account_id]) subParts.push(accMap[g.account_id]);
    if (g.deadline) subParts.push('Target ' + g.deadline);
    return `
      <div onclick="openGoalModal('${esc(g.id)}')" class="btn-spring cursor-pointer rounded-xl surface-muted p-3 space-y-1.5">
        <div class="flex items-center justify-between gap-2">
          <div class="min-w-0">
            <p class="text-xs font-extrabold text-t-primary truncate">${esc(g.nama)}</p>
            <p class="text-[10px] text-t-muted truncate">${esc(subParts.join(' • ') || 'Pos tabungan khusus')}</p>
          </div>
          <span class="text-[11px] font-extrabold accent-text tabular-nums shrink-0">${pct}%</span>
        </div>
        <div class="h-1.5 w-full rounded-full bg-black/10 dark:bg-white/10 overflow-hidden">
          <div class="h-full rounded-full accent-bg transition-all duration-300" style="width:${pct}%"></div>
        </div>
        <div class="flex justify-between text-[10px] text-t-secondary tabular-nums">
          <span>${formatRp(g.current)}</span>
          <span class="text-t-muted">dari ${formatRp(g.target)}</span>
        </div>
      </div>`;
  }).join('');
}

function openGoalModal(goalId = '') {
  haptic(8);
  const accs = state.data ? state.data.accounts.filter(a => a.status === 'Aktif') : [];
  document.getElementById('gl-account').innerHTML = '<option value="">— Bebas / Gabungan —</option>' +
    accs.map(a => `<option value="${esc(a.account_id)}">${esc(a.nama_akun)}</option>`).join('');

  const isEdit = Boolean(goalId);
  document.getElementById('gl-modal-title').textContent = isEdit ? 'Ubah Target Tabungan' : 'Tambah Target Tabungan';
  document.getElementById('btn-del-goal').classList.toggle('hidden', !isEdit);

  if (isEdit) {
    const g = getGoals().find(x => x.id === goalId);
    if (!g) return;
    document.getElementById('gl-id').value = g.id;
    document.getElementById('gl-nama').value = g.nama;
    document.getElementById('gl-target').value = Number(g.target || 0).toLocaleString('id-ID');
    document.getElementById('gl-current').value = g.current > 0 ? Number(g.current).toLocaleString('id-ID') : '';
    document.getElementById('gl-account').value = g.account_id || '';
    document.getElementById('gl-deadline').value = g.deadline || '';
  } else {
    document.getElementById('gl-id').value = '';
    document.getElementById('gl-nama').value = '';
    document.getElementById('gl-target').value = '';
    document.getElementById('gl-current').value = '';
    document.getElementById('gl-account').value = '';
    document.getElementById('gl-deadline').value = '';
  }
  openModal('modal-goal');
}

async function submitGoalForm(e) {
  e.preventDefault();
  const id = document.getElementById('gl-id').value || ('GL-' + Date.now());
  const nama = document.getElementById('gl-nama').value.trim();
  const target = parseRupiahInput(document.getElementById('gl-target').value);
  const current = parseRupiahInput(document.getElementById('gl-current').value);
  const account_id = document.getElementById('gl-account').value;
  const deadline = document.getElementById('gl-deadline').value;

  if (!nama || target <= 0) { showToast('Nama dan target nominal wajib diisi', 'error'); return; }

  const list = getGoals();
  const idx = list.findIndex(x => x.id === id);
  const obj = { id, nama, target, current, account_id, deadline };
  if (idx >= 0) list[idx] = obj;
  else list.push(obj);

  localStorage.setItem(STORAGE_KEYS.GOALS, JSON.stringify(list));
  renderGoalsList();
  closeModal('modal-goal');
  haptic(10);
  showToast('Target tabungan disimpan');
  await saveConfigToCloud('goals', list, true);
}

async function deleteCurrentGoal() {
  const id = document.getElementById('gl-id').value;
  if (!id || !confirm('Hapus target tabungan ini?')) return;
  const list = getGoals().filter(x => x.id !== id);
  localStorage.setItem(STORAGE_KEYS.GOALS, JSON.stringify(list));
  renderGoalsList();
  closeModal('modal-goal');
  showToast('Target dihapus', 'info');
  await saveConfigToCloud('goals', list, true);
}

/* --- MUTASI PER REKENING --- */
function openAccountLedger(accId) {
  haptic(8);
  state.activeLedgerAccId = accId;
  renderAccountLedgerContent(accId);
  openModal('modal-account-ledger');
}

function renderAccountLedgerContent(accId) {
  const acc = state.data.accounts.find(a => a.account_id === accId);
  if (!acc) return;
  const gs = getGroupStyle(acc.kelompok);
  const accMap = Object.fromEntries(state.data.accounts.map(a => [a.account_id, a.nama_akun]));
  const catMap = Object.fromEntries(state.data.categories.map(c => [c.category_id, c.nama_kategori]));

  const pill = document.getElementById('ldg-group-pill');
  pill.textContent = `${acc.kelompok} • ${acc.kategori_likuiditas}`;
  pill.className = `inline-block text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-lg ${gs.pill}`;
  document.getElementById('ldg-acc-name').textContent = acc.nama_akun;
  document.getElementById('ldg-acc-balance').textContent = formatRp(acc.nilai_pasar_terkini);
  document.getElementById('ldg-acc-sub').textContent = acc.tipe_valuasi === 'Fluktuatif'
    ? `Modal Disetor ${formatRp(acc.modal_pokok_terkini)} • Untung/Rugi ${formatSignedRp(acc.unrealized_pnl)} (${acc.roi_persen}%)`
    : `Saldo Awal ${formatRp(acc.saldo_awal)}${acc.catatan ? ' • ' + acc.catatan : ''}`;

  const actionsHtml = [
    `<button type="button" onclick="closeModal('modal-account-ledger'); openAccountModal('${esc(acc.account_id)}')" class="btn-spring px-3 py-2 rounded-xl surface-muted text-t-secondary text-xs font-bold">Ubah</button>`
  ];
  if (acc.kategori_likuiditas === 'Investasi') {
    if (acc.modal_pokok_terkini > 0) {
      actionsHtml.push(`<button type="button" onclick="openLiquidateModal('${esc(acc.account_id)}')" class="btn-spring flex-1 py-2 rounded-xl surface-muted text-t-primary text-xs font-extrabold">Cairkan</button>`);
    }
    if (acc.tipe_valuasi === 'Fluktuatif') {
      actionsHtml.push(`<button type="button" onclick="openValuationModal('${esc(acc.account_id)}')" class="btn-spring flex-1 py-2 rounded-xl accent-bg text-xs font-extrabold">Update Nilai</button>`);
    }
  } else {
    actionsHtml.push(`<button type="button" onclick="closeModal('modal-account-ledger'); openCatatMode('keluar'); selectAccount('f-akun-asal','${esc(acc.account_id)}')" class="btn-spring flex-1 py-2 rounded-xl accent-bg text-xs font-extrabold">+ Catat dari Sini</button>`);
  }
  document.getElementById('ldg-quick-actions').innerHTML = actionsHtml.join('');

  const mutasi = state.data.transactions.filter(t => t.akun_asal === accId || t.akun_tujuan === accId);
  document.getElementById('ldg-count').textContent = `${mutasi.length} mutasi`;
  const listEl = document.getElementById('ldg-trx-list');

  if (mutasi.length === 0) {
    listEl.innerHTML = '<p class="text-xs text-t-muted text-center py-8">Belum ada riwayat mutasi pada akun ini.</p>';
    return;
  }

  listEl.innerHTML = mutasi.map(t => {
    const isIncoming = t.akun_tujuan === accId;
    const effect = isIncoming
      ? (t.nominal - (t.tipe === 'Pemasukan' || t.tipe === 'Pelunasan' ? t.biaya_admin : 0))
      : -(t.nominal + t.biaya_admin);
    const amtClass = effect >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400';
    const sub = (t.tipe === 'Transfer' || t.tipe === 'Investasi')
      ? (isIncoming ? `Dari ${accMap[t.akun_asal] || '-'}` : `Ke ${accMap[t.akun_tujuan] || '-'}`)
      : (t.tipe === 'Rugi Investasi' ? 'Realized Loss' : (catMap[t.category_id] || t.tipe));

    return `
      <button type="button" onclick="openEditTransaction('${esc(t.trx_id)}')" class="w-full py-2.5 flex items-center justify-between gap-2 text-left hover:bg-black/[0.025] dark:hover:bg-white/[0.03] rounded-lg px-1">
        <div class="min-w-0">
          <p class="text-xs font-extrabold text-t-primary truncate">${esc(t.keterangan || sub)}</p>
          <p class="text-[10px] text-t-muted truncate">${esc(t.tanggal)} • ${esc(sub)}</p>
        </div>
        <span class="text-xs font-extrabold ${amtClass} tabular-nums shrink-0">${formatSignedRp(effect)}</span>
      </button>`;
  }).join('');
}

/* --- CAIRKAN / JUAL INVESTASI (REALIZED PNL) --- */
function openLiquidateModal(accId) {
  haptic(8);
  const acc = state.data.accounts.find(a => a.account_id === accId);
  if (!acc) return;

  const liquidAccs = state.data.accounts.filter(a => a.status === 'Aktif' && a.kategori_likuiditas === 'Likuid');
  document.getElementById('liq-target-acc').innerHTML = liquidAccs.map(a =>
    `<option value="${esc(a.account_id)}">${esc(a.nama_akun)} (${formatRp(a.nilai_pasar_terkini)})</option>`
  ).join('');

  document.getElementById('liq-acc-id').value = acc.account_id;
  document.getElementById('liq-acc-name').textContent = acc.nama_akun;
  document.getElementById('liq-max-modal').value = acc.modal_pokok_terkini;
  document.getElementById('liq-market-raw').value = acc.nilai_pasar_terkini;
  document.getElementById('liq-is-fluk').value = acc.tipe_valuasi === 'Fluktuatif' ? '1' : '0';
  document.getElementById('liq-modal-avail').textContent = formatRp(acc.modal_pokok_terkini, false);
  document.getElementById('liq-market-avail').textContent = formatRp(acc.nilai_pasar_terkini, false);

  document.getElementById('liq-modal-cair').value = Number(acc.modal_pokok_terkini).toLocaleString('id-ID');
  document.getElementById('liq-nilai-terima').value = Number(acc.nilai_pasar_terkini).toLocaleString('id-ID');
  document.getElementById('liq-admin').value = '';
  document.getElementById('liq-sisa-nilai').value = '';
  document.getElementById('liq-tanggal').value = getJakartaDateByOffset(0);
  document.getElementById('liq-ket').value = '';

  previewLiquidation();
  openModal('modal-liquidate');
}

function fillFullLiquidation() {
  haptic(8);
  const maxM = Number(document.getElementById('liq-max-modal').value || 0);
  const mkt = Number(document.getElementById('liq-market-raw').value || 0);
  document.getElementById('liq-modal-cair').value = maxM.toLocaleString('id-ID');
  document.getElementById('liq-nilai-terima').value = mkt.toLocaleString('id-ID');
  previewLiquidation();
}

function previewLiquidation() {
  const maxM = Number(document.getElementById('liq-max-modal').value || 0);
  const isFluk = document.getElementById('liq-is-fluk').value === '1';
  const modalCair = parseRupiahInput(document.getElementById('liq-modal-cair').value);
  const nilaiTerima = parseRupiahInput(document.getElementById('liq-nilai-terima').value);
  const pnl = nilaiTerima - modalCair;
  const roi = modalCair > 0 ? ((pnl / modalCair) * 100).toFixed(2) : '0.00';

  const el = document.getElementById('liq-pnl-preview');
  el.textContent = `${formatSignedRp(pnl, false)} (${pnl > 0 ? '+' : ''}${roi}%)`;
  el.className = 'font-extrabold tabular-nums ' + (pnl > 0 ? 'text-emerald-300' : (pnl < 0 ? 'text-rose-300' : 'text-white/80'));

  const showSisa = isFluk && modalCair > 0 && modalCair < maxM;
  document.getElementById('liq-sisa-wrap').classList.toggle('hidden', !showSisa);
}

async function submitLiquidateInvestment(e) {
  e.preventDefault();
  const maxM = Number(document.getElementById('liq-max-modal').value || 0);
  const modalCair = parseRupiahInput(document.getElementById('liq-modal-cair').value);
  const nilaiTerima = parseRupiahInput(document.getElementById('liq-nilai-terima').value);
  const admin = parseRupiahInput(document.getElementById('liq-admin').value);
  const sisaRaw = document.getElementById('liq-sisa-nilai').value.trim();

  if (modalCair <= 0 || modalCair > maxM) {
    showToast(`Modal dicairkan harus antara Rp1 sampai ${formatRp(maxM, false)}`, 'error');
    return;
  }

  const accName = document.getElementById('liq-acc-name').textContent;
  const payload = {
    client_ref: makeClientRef('CAIR'),
    akun_investasi: document.getElementById('liq-acc-id').value,
    akun_tujuan: document.getElementById('liq-target-acc').value,
    modal_dicairkan: modalCair,
    nilai_diterima: nilaiTerima,
    biaya_admin: admin,
    sisa_nilai_pasar: sisaRaw ? parseRupiahInput(sisaRaw) : '',
    tanggal: document.getElementById('liq-tanggal').value,
    keterangan: document.getElementById('liq-ket').value.trim(),
    active_month: state.activeMonth
  };

  const btn = document.getElementById('btn-save-liq');
  btn.disabled = true; btn.classList.add('opacity-60');
  setLoading(true, 'Memproses pencairan...');
  try {
    const res = await apiCall('liquidateInvestment', payload);
    if (!res.ok) throw new Error(res.error);
    state.data = res.data;
    saveCache(state.activeMonth, res.data);
    renderAll();
    closeModal('modal-liquidate');
    setLoading(false, 'Pencairan tersimpan');
    const pnl = nilaiTerima - modalCair;
    showSuccessOverlay('Pencairan Selesai!', formatRp(nilaiTerima, false), `${accName} • Realized ${formatSignedRp(pnl, false)}`);
  } catch (err) {
    if (isNetworkError(err)) {
      enqueueOfflineAction('liquidateInvestment', payload, `Cairkan ${accName}`);
      closeModal('modal-liquidate');
      setLoading(false, 'Antrean offline');
      showToast('Offline — pencairan masuk antrean otomatis', 'info');
    } else {
      setLoading(false, 'Gagal cairkan');
      showToast(err.message, 'error');
    }
  } finally {
    btn.disabled = false; btn.classList.remove('opacity-60');
  }
}

/* --- UPDATE VALUASI (+ USD × KURS PLUANG) --- */
function openValuationModal(accId) {
  haptic(8);
  const acc = state.data.accounts.find(a => a.account_id === accId);
  if (!acc) return;
  document.getElementById('val-acc-id').value = acc.account_id;
  document.getElementById('val-acc-name').textContent = acc.nama_akun;
  document.getElementById('val-modal-raw').value = acc.modal_pokok_terkini;
  document.getElementById('val-modal-display').textContent = formatRp(acc.modal_pokok_terkini, false);
  document.getElementById('val-nilai-pasar').value = Number(acc.nilai_pasar_terkini).toLocaleString('id-ID');
  document.getElementById('val-tanggal').value = getJakartaDateByOffset(0);
  document.getElementById('val-catatan').value = '';

  const isUsdAsset = acc.kelompok === 'ETF' || /pluang|voo|spy|usd|s&p/i.test(acc.nama_akun);
  document.getElementById('val-use-usd').checked = isUsdAsset;
  document.getElementById('val-usd-amount').value = '';
  const savedFx = Number(localStorage.getItem(STORAGE_KEYS.LAST_FX) || 18359);
  document.getElementById('val-fx-rate').value = savedFx > 0 ? savedFx.toLocaleString('id-ID') : '';
  toggleUsdValuationMode();
  previewValuationPnL();
  openModal('modal-valuation');
}

function toggleUsdValuationMode() {
  const checked = document.getElementById('val-use-usd').checked;
  document.getElementById('val-usd-inputs').classList.toggle('hidden', !checked);
}

function recalcUsdToIdr() {
  const usd = Number(document.getElementById('val-usd-amount').value || 0);
  const rate = parseRupiahInput(document.getElementById('val-fx-rate').value);
  if (rate > 0) localStorage.setItem(STORAGE_KEYS.LAST_FX, String(rate));
  if (usd > 0 && rate > 0) {
    const idr = Math.round(usd * rate);
    document.getElementById('val-nilai-pasar').value = idr.toLocaleString('id-ID');
    previewValuationPnL();
  }
}

function previewValuationPnL() {
  const modal = Number(document.getElementById('val-modal-raw').value || 0);
  const pasar = parseRupiahInput(document.getElementById('val-nilai-pasar').value);
  const pnl = pasar - modal;
  const roi = modal > 0 ? ((pnl / modal) * 100).toFixed(2) : '0.00';
  const el = document.getElementById('val-preview-text');
  el.textContent = `${formatSignedRp(pnl, false)} (${pnl > 0 ? '+' : ''}${roi}%)`;
  el.className = 'font-extrabold tabular-nums ' + (pnl > 0 ? 'text-emerald-300' : (pnl < 0 ? 'text-rose-300' : 'text-white/80'));
}

async function submitValuation(e) {
  e.preventDefault();
  const btn = document.getElementById('btn-save-val');
  const useUsd = document.getElementById('val-use-usd').checked;
  const usdAmount = useUsd ? Number(document.getElementById('val-usd-amount').value || 0) : 0;
  const fxRate = useUsd ? parseRupiahInput(document.getElementById('val-fx-rate').value) : 0;
  let nilai = parseRupiahInput(document.getElementById('val-nilai-pasar').value);
  if (nilai <= 0 && usdAmount > 0 && fxRate > 0) nilai = Math.round(usdAmount * fxRate);
  if (fxRate > 0) localStorage.setItem(STORAGE_KEYS.LAST_FX, String(fxRate));

  const accName = document.getElementById('val-acc-name').textContent;
  btn.disabled = true;
  setLoading(true, 'Menyimpan nilai terkini...');
  try {
    const res = await apiCall('updateValuation', {
      account_id: document.getElementById('val-acc-id').value,
      nilai_pasar: nilai,
      usd_amount: usdAmount,
      fx_rate: fxRate,
      tanggal: document.getElementById('val-tanggal').value,
      catatan: document.getElementById('val-catatan').value.trim(),
      active_month: state.activeMonth
    });
    if (!res.ok) throw new Error(res.error);
    state.data = res.data;
    saveCache(state.activeMonth, res.data);
    renderAll();
    closeModal('modal-valuation');
    setLoading(false, 'Valuasi tersimpan');
    showSuccessOverlay('Nilai Diperbarui!', formatRp(nilai, false), accName);
  } catch (err) {
    setLoading(false, 'Gagal update');
    showToast(err.message, 'error');
  } finally { btn.disabled = false; }
}

/* =========================================================================
 * 13. PENGINGAT TRANSAKSI RUTIN BULANAN (CLOUD SYNC + CEK OFFLINE QUEUE)
 * ========================================================================= */
function getRecurringItems() {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.RECURRING);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch (_) { return []; }
}

function isRecurringRecordedThisMonth(item, ym) {
  if (!state.data) return false;
  const tag = `REC:${item.id}:${ym}`;
  const inQueue = getOfflineQueue().some(q => q.payload && q.payload.batch_ref === tag);
  if (inQueue) return true;
  return state.data.transactions.some(t =>
    t.batch_ref === tag ||
    (t.tanggal.startsWith(ym) && t.tipe === item.tipe && t.nominal === item.nominal &&
     String(t.keterangan || '').toLowerCase() === String(item.nama || '').toLowerCase())
  );
}

function renderRecurringDueCard() {
  const card = document.getElementById('recurring-due-card');
  const listEl = document.getElementById('recurring-due-list');
  if (!card || !state.data) return;

  const items = getRecurringItems();
  const pending = items.filter(it => !isRecurringRecordedThisMonth(it, state.activeMonth));

  if (pending.length === 0) {
    card.classList.add('hidden');
    return;
  }

  card.classList.remove('hidden');
  listEl.innerHTML = pending.map(it => {
    const isIn = it.tipe === 'Pemasukan';
    return `
      <div class="rounded-xl surface-muted px-3 py-2 flex items-center justify-between gap-2">
        <div class="min-w-0">
          <p class="text-xs font-extrabold text-t-primary truncate">${esc(it.nama)}</p>
          <p class="text-[10px] text-t-muted">Tgl ${it.day} • ${esc(it.tipe)} • <strong class="${isIn ? 'text-emerald-600 dark:text-emerald-400' : 'text-t-secondary'} tabular-nums">${formatRp(it.nominal)}</strong></p>
        </div>
        <button type="button" onclick="recordRecurringItem('${esc(it.id)}')" class="btn-spring px-3 py-1.5 rounded-xl accent-bg text-[11px] font-extrabold shrink-0">Catat</button>
      </div>`;
  }).join('');
}

async function recordRecurringItem(recId) {
  const it = getRecurringItems().find(x => x.id === recId);
  if (!it || !state.data) return;
  haptic(10);

  const [y, m] = state.activeMonth.split('-').map(Number);
  const maxDay = new Date(y, m, 0).getDate();
  const clampedDay = Math.min(maxDay, Math.max(1, Number(it.day || 1)));
  const tanggal = `${state.activeMonth}-${String(clampedDay).padStart(2, '0')}`;

  const isIn = it.tipe === 'Pemasukan';
  const isMove = it.tipe === 'Transfer' || it.tipe === 'Investasi';
  const payload = {
    client_ref: makeClientRef('REC'),
    tanggal,
    tipe: it.tipe,
    category_id: isMove ? (it.tipe === 'Investasi' ? 'CAT-16' : 'CAT-15') : it.category_id,
    akun_asal: isIn ? '' : it.akun_id,
    akun_tujuan: isIn ? it.akun_id : (isMove ? it.akun_tujuan : ''),
    nominal: Number(it.nominal),
    biaya_admin: 0,
    keterangan: it.nama,
    batch_ref: `REC:${it.id}:${state.activeMonth}`,
    active_month: state.activeMonth
  };

  setLoading(true, 'Mencatat jadwal rutin...');
  try {
    const res = await apiCall('addTransaction', payload);
    if (!res.ok) throw new Error(res.error);
    state.data = res.data;
    saveCache(state.activeMonth, res.data);
    renderAll();
    setLoading(false, 'Jadwal rutin tercatat');
    showSuccessOverlay('Rutin Tercatat!', formatRp(it.nominal, false), it.nama);
  } catch (err) {
    if (isNetworkError(err)) {
      enqueueOfflineAction('addTransaction', payload, it.nama);
      renderRecurringDueCard();
      setLoading(false, 'Antrean offline');
      showToast('Offline — jadwal rutin masuk antrean otomatis', 'info');
    } else {
      setLoading(false, 'Gagal catat');
      showToast(err.message, 'error');
    }
  }
}

function syncRecurringFormFields() {
  if (!state.data) return;
  const tipe = document.getElementById('rec-tipe').value;
  const isMove = tipe === 'Transfer' || tipe === 'Investasi';
  const isIn = tipe === 'Pemasukan';

  document.getElementById('rec-akun-label').textContent = isIn ? 'Masuk ke Rekening' : 'Dari Rekening';
  document.getElementById('rec-tujuan-wrap').classList.toggle('hidden', !isMove);
  document.getElementById('rec-kategori-wrap').classList.toggle('hidden', isMove);

  const cats = state.data.categories.filter(c => {
    if (tipe === 'Pemasukan') return c.jenis === 'Pemasukan';
    if (tipe === 'Donasi') return c.jenis === 'Donasi';
    return c.jenis === 'Pengeluaran';
  });
  document.getElementById('rec-kategori').innerHTML = cats.map(c =>
    `<option value="${esc(c.category_id)}">${esc(c.nama_kategori)}</option>`
  ).join('');
}

async function submitRecurringForm(e) {
  e.preventDefault();
  const nama = document.getElementById('rec-nama').value.trim();
  const day = Math.min(31, Math.max(1, Number(document.getElementById('rec-day').value || 1)));
  const tipe = document.getElementById('rec-tipe').value;
  const nominal = parseRupiahInput(document.getElementById('rec-nominal').value);
  const akun_id = document.getElementById('rec-akun').value;
  const akun_tujuan = document.getElementById('rec-tujuan').value;
  const category_id = document.getElementById('rec-kategori').value;

  if (!nama || nominal <= 0) { showToast('Lengkapi nama dan nominal jadwal rutin', 'error'); return; }
  if ((tipe === 'Transfer' || tipe === 'Investasi') && akun_id === akun_tujuan) {
    showToast('Rekening asal dan tujuan tidak boleh sama', 'error');
    return;
  }

  const list = getRecurringItems();
  list.push({ id: 'REC-' + Date.now(), nama, day, tipe, nominal, akun_id, akun_tujuan, category_id });
  localStorage.setItem(STORAGE_KEYS.RECURRING, JSON.stringify(list));
  document.getElementById('rec-nama').value = '';
  document.getElementById('rec-nominal').value = '';
  renderSettingsLists();
  renderRecurringDueCard();
  haptic(10);
  showToast('Jadwal rutin ditambahkan');
  await saveConfigToCloud('recurring', list, true);
}

async function deleteRecurringItem(recId) {
  haptic(8);
  const list = getRecurringItems().filter(x => x.id !== recId);
  localStorage.setItem(STORAGE_KEYS.RECURRING, JSON.stringify(list));
  renderSettingsLists();
  renderRecurringDueCard();
  showToast('Jadwal rutin dihapus', 'info');
  await saveConfigToCloud('recurring', list, true);
}

/* =========================================================================
 * 14. CRUD AKUN, KATEGORI & PENGATURAN
 * ========================================================================= */
function openAccountModal(accId = '') {
  haptic(8);
  const isEdit = Boolean(accId);
  document.getElementById('acc-modal-title').textContent = isEdit ? 'Ubah Rekening / Aset' : 'Tambah Rekening / Aset Baru';
  document.getElementById('ac-status-wrap').classList.toggle('hidden', !isEdit);

  if (isEdit) {
    const acc = state.data.accounts.find(a => a.account_id === accId);
    if (!acc) return;
    document.getElementById('ac-id').value = acc.account_id;
    document.getElementById('ac-nama').value = acc.nama_akun;
    document.getElementById('ac-kelompok').value = acc.kelompok;
    document.getElementById('ac-likuiditas').value = acc.kategori_likuiditas;
    document.getElementById('ac-valuasi').value = acc.tipe_valuasi;
    document.getElementById('ac-saldo-awal').value = acc.saldo_awal > 0 ? Number(acc.saldo_awal).toLocaleString('id-ID') : '';
    document.getElementById('ac-status').value = acc.status;
    document.getElementById('ac-catatan').value = acc.catatan || '';
  } else {
    document.getElementById('ac-id').value = '';
    document.getElementById('ac-nama').value = '';
    document.getElementById('ac-kelompok').value = 'Bank';
    autoFillAccountMeta();
    document.getElementById('ac-saldo-awal').value = '';
    document.getElementById('ac-status').value = 'Aktif';
    document.getElementById('ac-catatan').value = '';
  }
  openModal('modal-account');
}

function autoFillAccountMeta() {
  const k = document.getElementById('ac-kelompok').value;
  document.getElementById('ac-likuiditas').value = ['Kas', 'Bank', 'E-Wallet'].includes(k) ? 'Likuid' : 'Investasi';
  document.getElementById('ac-valuasi').value = ['ETF', 'Saham', 'Emas', 'Reksadana'].includes(k) ? 'Fluktuatif' : 'Tetap';
}

async function submitAccountForm(e) {
  e.preventDefault();
  const accId = document.getElementById('ac-id').value;
  const payload = {
    account_id: accId,
    nama_akun: document.getElementById('ac-nama').value.trim(),
    kelompok: document.getElementById('ac-kelompok').value,
    kategori_likuiditas: document.getElementById('ac-likuiditas').value,
    tipe_valuasi: document.getElementById('ac-valuasi').value,
    saldo_awal: parseRupiahInput(document.getElementById('ac-saldo-awal').value),
    status: document.getElementById('ac-status').value || 'Aktif',
    catatan: document.getElementById('ac-catatan').value.trim(),
    active_month: state.activeMonth
  };
  const btn = document.getElementById('btn-save-account');
  btn.disabled = true;
  setLoading(true, 'Menyimpan akun...');
  try {
    const res = await apiCall(accId ? 'updateAccount' : 'addAccount', payload);
    if (!res.ok) throw new Error(res.error);
    state.data = res.data;
    saveCache(state.activeMonth, res.data);
    renderAll();
    closeModal('modal-account');
    setLoading(false, 'Akun tersimpan');
    haptic([10, 25, 10]);
    showToast(accId ? 'Akun berhasil diperbarui' : 'Akun baru ditambahkan');
  } catch (err) {
    setLoading(false, 'Gagal simpan');
    showToast(err.message, 'error');
  } finally { btn.disabled = false; }
}

function openCategoryModal(catId = '') {
  haptic(8);
  const isEdit = Boolean(catId);
  document.getElementById('cat-modal-title').textContent = isEdit ? 'Ubah Kategori & Target' : 'Tambah Kategori Baru';
  const delBtn = document.getElementById('btn-del-cat');

  if (isEdit) {
    const c = state.data.categories.find(x => x.category_id === catId);
    if (!c) return;
    document.getElementById('ct-id').value = c.category_id;
    document.getElementById('ct-nama').value = c.nama_kategori;
    document.getElementById('ct-jenis').value = c.jenis;
    document.getElementById('ct-grup').value = c.grup_budget;
    document.getElementById('ct-target').value = c.target_bulanan > 0 ? Number(c.target_bulanan).toLocaleString('id-ID') : '';
    document.getElementById('ct-ket').value = c.keterangan || '';
    delBtn.classList.toggle('hidden', ['CAT-15', 'CAT-16'].includes(c.category_id));
  } else {
    document.getElementById('ct-id').value = '';
    document.getElementById('ct-nama').value = '';
    document.getElementById('ct-jenis').value = 'Pengeluaran';
    document.getElementById('ct-grup').value = 'Kebutuhan';
    document.getElementById('ct-target').value = '';
    document.getElementById('ct-ket').value = '';
    delBtn.classList.add('hidden');
  }
  openModal('modal-category');
}

async function submitCategoryForm(e) {
  e.preventDefault();
  const catId = document.getElementById('ct-id').value;
  const payload = {
    category_id: catId,
    nama_kategori: document.getElementById('ct-nama').value.trim(),
    jenis: document.getElementById('ct-jenis').value,
    grup_budget: document.getElementById('ct-grup').value,
    target_bulanan: parseRupiahInput(document.getElementById('ct-target').value),
    keterangan: document.getElementById('ct-ket').value.trim(),
    active_month: state.activeMonth
  };
  const btn = document.getElementById('btn-save-cat');
  btn.disabled = true;
  setLoading(true, 'Menyimpan kategori...');
  try {
    const res = await apiCall(catId ? 'updateCategory' : 'addCategory', payload);
    if (!res.ok) throw new Error(res.error);
    state.data = res.data;
    saveCache(state.activeMonth, res.data);
    renderAll();
    closeModal('modal-category');
    setLoading(false, 'Kategori tersimpan');
    haptic([10, 25, 10]);
    showToast(catId ? 'Kategori diperbarui' : 'Kategori baru ditambahkan');
  } catch (err) {
    setLoading(false, 'Gagal simpan');
    showToast(err.message, 'error');
  } finally { btn.disabled = false; }
}

async function confirmDeleteCategory() {
  const catId = document.getElementById('ct-id').value;
  if (!confirm('Hapus kategori ini? (Hanya bisa dihapus jika belum pernah dipakai di catatan)')) return;
  setLoading(true, 'Menghapus kategori...');
  try {
    const res = await apiCall('deleteCategory', { category_id: catId, active_month: state.activeMonth });
    if (!res.ok) throw new Error(res.error);
    state.data = res.data;
    saveCache(state.activeMonth, res.data);
    renderAll();
    closeModal('modal-category');
    setLoading(false, 'Kategori dihapus');
    showToast('Kategori berhasil dihapus');
  } catch (err) {
    setLoading(false, 'Gagal hapus');
    showToast(err.message, 'error');
  }
}

function openSettingsModal(initialTab = 'profil') {
  haptic(8);
  document.getElementById('pref-app-name').value = localStorage.getItem(STORAGE_KEYS.APP_NAME) || 'Kas Pribadi';
  document.getElementById('pref-user-name').value = localStorage.getItem(STORAGE_KEYS.USER_NAME) || 'Budhi';
  document.getElementById('pref-autolock').value = getAutoLockMode();
  updatePaletteButtonsUI();
  renderSettingsLists();
  switchSettingsTab(initialTab);
  openModal('modal-settings');
}

function switchSettingsTab(tab) {
  ['profil', 'akun', 'kategori', 'rutin'].forEach(t => {
    document.getElementById('set-panel-' + t).classList.toggle('hidden', t !== tab);
    const btn = document.getElementById('set-tab-' + t);
    btn.className = 'set-tab-btn py-2 rounded-xl transition ' +
      (t === tab ? 'surface-card text-t-primary' : 'text-t-muted');
  });
}

function renderSettingsLists() {
  if (!state.data) return;
  const activeAccs = state.data.accounts.filter(a => a.status === 'Aktif');
  const accOpts = activeAccs.map(a => `<option value="${esc(a.account_id)}">${esc(a.nama_akun)}</option>`).join('');
  document.getElementById('rec-akun').innerHTML = accOpts;
  document.getElementById('rec-tujuan').innerHTML = accOpts;
  syncRecurringFormFields();

  document.getElementById('settings-accounts-list').innerHTML = state.data.accounts.map(a => `
    <div class="py-2.5 flex items-center justify-between gap-2">
      <div class="min-w-0">
        <p class="text-xs font-extrabold text-t-primary truncate">${esc(a.nama_akun)} ${a.status !== 'Aktif' ? '<span class="text-[10px] text-amber-500">(Arsip)</span>' : ''}</p>
        <p class="text-[10px] text-t-muted">${esc(a.kelompok)} • ${esc(a.kategori_likuiditas)} • ${formatRp(a.nilai_pasar_terkini)}</p>
      </div>
      <button type="button" onclick="openAccountModal('${esc(a.account_id)}')" class="btn-spring px-2.5 py-1.5 rounded-xl surface-muted text-[11px] font-bold text-t-secondary shrink-0">Ubah</button>
    </div>`).join('');

  document.getElementById('settings-categories-list').innerHTML = state.data.categories
    .filter(c => c.jenis !== 'Transfer' && c.jenis !== 'Investasi')
    .map(c => `
      <div class="py-2.5 flex items-center justify-between gap-2">
        <div class="min-w-0">
          <p class="text-xs font-extrabold text-t-primary truncate">${esc(c.nama_kategori)}</p>
          <p class="text-[10px] text-t-muted">${esc(c.jenis)} • Target ${formatRp(c.target_bulanan)}/bln</p>
        </div>
        <button type="button" onclick="openCategoryModal('${esc(c.category_id)}')" class="btn-spring px-2.5 py-1.5 rounded-xl surface-muted text-[11px] font-bold text-t-secondary shrink-0">Ubah</button>
      </div>`).join('');

  const recList = getRecurringItems();
  const accMap = Object.fromEntries(state.data.accounts.map(a => [a.account_id, a.nama_akun]));
  const recBox = document.getElementById('settings-recurring-list');
  if (recList.length === 0) {
    recBox.innerHTML = '<p class="text-xs text-t-muted text-center py-4">Belum ada jadwal rutin bulanan.</p>';
  } else {
    recBox.innerHTML = recList.map(r => `
      <div class="py-2.5 flex items-center justify-between gap-2">
        <div class="min-w-0">
          <p class="text-xs font-extrabold text-t-primary truncate">${esc(r.nama)} • <span class="accent-text tabular-nums">${formatRp(r.nominal, false)}</span></p>
          <p class="text-[10px] text-t-muted">Tiap tgl ${r.day} • ${esc(r.tipe)} • ${esc(accMap[r.akun_id] || r.akun_id)}</p>
        </div>
        <button type="button" onclick="deleteRecurringItem('${esc(r.id)}')" class="btn-spring p-2 rounded-xl bg-rose-500/15 text-rose-600 dark:text-rose-400 shrink-0">
          <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
        </button>
      </div>`).join('');
  }
  lucide.createIcons();
}

/* =========================================================================
 * 15. ANALISA BULANAN, REKAP TAHUNAN, CHARTS & PDF
 * ========================================================================= */
function setAnalisaView(view, doHaptic = true) {
  if (doHaptic) haptic(8);
  state.analisaView = view;
  const isAnn = view === 'tahunan';

  const pill = document.getElementById('analisa-sliding-pill');
  if (pill) pill.style.transform = `translateX(${isAnn ? 100 : 0}%)`;

  document.getElementById('analisa-btn-bulanan').className = 'segmented-btn py-2 rounded-xl text-xs font-extrabold ' +
    (!isAnn ? 'text-[color:var(--accent-fg)]' : 'text-t-secondary');
  document.getElementById('analisa-btn-tahunan').className = 'segmented-btn py-2 rounded-xl text-xs font-extrabold ' +
    (isAnn ? 'text-[color:var(--accent-fg)]' : 'text-t-secondary');

  document.getElementById('analisa-panel-bulanan').classList.toggle('hidden', isAnn);
  document.getElementById('analisa-panel-tahunan').classList.toggle('hidden', !isAnn);

  if (isAnn) renderAnnualSummary();
  else renderCharts();
}

function renderAnalisa() {
  const h = state.data.summary.health;
  const s = state.data.summary;

  const savEl = document.getElementById('hl-saving');
  savEl.textContent = h.saving_rate_pct + '%';
  savEl.className = 'text-lg font-extrabold mt-1 tabular-nums ' + (h.saving_rate_pct >= 20 ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400');

  const expEl = document.getElementById('hl-expense');
  expEl.textContent = h.expense_ratio_pct + '%';
  expEl.className = 'text-lg font-extrabold mt-1 tabular-nums ' +
    (h.expense_ratio_pct <= 50 ? 'text-emerald-600 dark:text-emerald-400' : (h.expense_ratio_pct <= 70 ? 'text-amber-600 dark:text-amber-400' : 'text-rose-600 dark:text-rose-400'));

  const emEl = document.getElementById('hl-emergency');
  emEl.textContent = h.emergency_fund_months + ' bln';
  emEl.className = 'text-lg font-extrabold mt-1 tabular-nums ' + (h.emergency_fund_months >= 3 ? 'accent-text' : 'text-amber-600 dark:text-amber-400');

  document.getElementById('hl-emergency-detail').textContent =
    `Dana Darurat (Dana Cair + RDPU): ${formatRp(s.emergency_pool)} ÷ rata-rata uang keluar ${formatRp(h.avg_monthly_expense)}/bln.`;

  const breakdown = state.data.category_breakdown || [];
  document.getElementById('budget-breakdown-list').innerHTML = breakdown.map(b => {
    const pct = Math.min(100, b.persen_budget || 0);
    const over = b.target_bulanan > 0 && b.realisasi > b.target_bulanan;
    const barColor = over ? 'bg-rose-500' : (pct >= 80 ? 'bg-amber-500' : 'accent-bg');
    return `
      <div>
        <div class="flex items-center justify-between text-xs mb-1">
          <div class="flex items-center gap-1.5 min-w-0">
            <span class="font-bold text-t-primary truncate">${esc(b.nama_kategori)}</span>
            <button type="button" onclick="openCategoryModal('${esc(b.category_id)}')" class="text-t-muted hover:text-t-primary p-0.5" title="Ubah Target">
              <i data-lucide="pencil" class="w-3 h-3"></i>
            </button>
          </div>
          <span class="text-[11px] font-bold tabular-nums ${over ? 'text-rose-600 dark:text-rose-400' : 'text-t-secondary'}">
            ${formatRp(b.realisasi)} <span class="text-t-muted font-normal">/ ${formatRp(b.target_bulanan)}</span>
          </span>
        </div>
        <div class="h-2 w-full rounded-full surface-muted overflow-hidden">
          <div class="h-full rounded-full ${barColor} transition-all duration-300" style="width:${pct}%"></div>
        </div>
      </div>`;
  }).join('');
}

function renderAnnualSummary() {
  if (!state.data || !state.data.annual_summary) return;
  const annMap = state.data.annual_summary;
  const years = Object.keys(annMap).sort().reverse();
  const sel = document.getElementById('annual-year-select');
  if (!sel || years.length === 0) return;

  const prevVal = sel.value;
  sel.innerHTML = years.map(yr => `<option value="${esc(yr)}">Tahun ${esc(yr)}</option>`).join('');
  const activeYr = state.activeMonth.slice(0, 4);
  sel.value = years.includes(prevVal) ? prevVal : (years.includes(activeYr) ? activeYr : years[0]);

  const yr = sel.value;
  const y = annMap[yr];
  if (!y) return;

  const activeMonths = Math.max(1, y.months_count || 1);
  document.getElementById('ann-nw-range').textContent = `Aset awal tahun ${formatRp(y.start_net_worth)} → akhir ${formatRp(y.end_net_worth)}`;
  document.getElementById('ann-in').textContent = formatRp(y.pemasukan);
  document.getElementById('ann-in-avg').textContent = `Rata-rata ${formatRp(y.pemasukan / activeMonths)}/bln`;
  document.getElementById('ann-out').textContent = formatRp(y.total_beban);
  document.getElementById('ann-out-avg').textContent = `Rata-rata ${formatRp(y.total_beban / activeMonths)}/bln`;
  document.getElementById('ann-inv').textContent = formatRp(y.investasi);
  document.getElementById('ann-surplus').textContent = `Sisa kas: ${formatSignedRp(y.arus_kas_bersih)}`;

  const deltaEl = document.getElementById('ann-nw-delta');
  deltaEl.textContent = formatSignedRp(y.net_worth_delta);
  deltaEl.className = 'text-base font-extrabold mt-1 tabular-nums ' + (y.net_worth_delta >= 0 ? 'text-emerald-300' : 'text-rose-300');
  document.getElementById('ann-nw-end').textContent = `Akhir ${yr}: ${formatRp(y.end_net_worth)}`;

  const monthRows = (state.data.monthly_stats || []).filter(m => m.month.startsWith(yr + '-'));
  const tbody = document.getElementById('ann-monthly-table');
  if (monthRows.length === 0) {
    tbody.innerHTML = '<tr><td colspan="5" class="py-6 text-center text-t-muted">Belum ada catatan pada tahun ini.</td></tr>';
  } else {
    tbody.innerHTML = monthRows.map(m => {
      const mIdx = Number(m.month.slice(5, 7)) - 1;
      return `
        <tr onclick="jumpToMonth('${esc(m.month)}')" class="cursor-pointer hover:bg-black/[0.025] dark:hover:bg-white/[0.03]">
          <td class="py-2.5 pr-2 font-extrabold text-t-primary">${esc(MONTH_NAMES[mIdx] || m.month)}</td>
          <td class="py-2.5 px-2 text-right text-emerald-600 dark:text-emerald-400 font-bold">${formatRp(m.pemasukan)}</td>
          <td class="py-2.5 px-2 text-right text-rose-600 dark:text-rose-400 font-bold">${formatRp(m.total_beban)}</td>
          <td class="py-2.5 px-2 text-right accent-text font-bold">${formatRp(m.investasi)}</td>
          <td class="py-2.5 pl-2 text-right font-extrabold ${m.arus_kas_bersih >= 0 ? 'text-t-primary' : 'text-rose-600 dark:text-rose-400'}">${formatSignedRp(m.arus_kas_bersih)}</td>
        </tr>`;
    }).join('');
  }
}

function jumpToMonth(ym) {
  haptic(10);
  state.activeMonth = ym;
  updateMonthLabels();
  switchTab('beranda');
  loadBootstrap(false);
}

function renderCharts() {
  if (!state.data) return;
  const isDark = document.documentElement.classList.contains('dark');
  const accent = getAccentHex();
  const textColor = isDark ? '#a1b0a8' : '#56635c';
  const gridColor = isDark ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.08)';

  // 1. Net Worth Line Chart
  const nwHist = (state.data.net_worth_history || []).slice(-12);
  const nwEmpty = document.getElementById('nw-chart-empty');
  const nwWrap = document.getElementById('nw-chart-wrap');
  const nwBadge = document.getElementById('nw-growth-badge');

  if (state.charts.networth) { state.charts.networth.destroy(); state.charts.networth = null; }
  if (nwHist.length === 0) {
    nwEmpty.classList.remove('hidden');
    nwWrap.classList.add('hidden');
    nwBadge.textContent = '—';
  } else {
    nwEmpty.classList.add('hidden');
    nwWrap.classList.remove('hidden');

    if (nwHist.length >= 2) {
      const first = nwHist[0].net_worth;
      const last = nwHist[nwHist.length - 1].net_worth;
      const delta = last - first;
      const pct = first > 0 ? ((delta / first) * 100).toFixed(1) : '0.0';
      nwBadge.textContent = `${formatSignedRp(delta)} (${delta >= 0 ? '+' : ''}${pct}%)`;
      nwBadge.className = 'text-[10px] font-extrabold px-2 py-0.5 rounded-full tabular-nums ' +
        (delta >= 0 ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300' : 'bg-rose-500/15 text-rose-600 dark:text-rose-300');
    } else {
      nwBadge.textContent = formatRp(nwHist[0].net_worth);
    }

    const ctx = document.getElementById('chart-networth').getContext('2d');
    const grad = ctx.createLinearGradient(0, 0, 0, 210);
    grad.addColorStop(0, accent + '44');
    grad.addColorStop(1, accent + '00');

    state.charts.networth = new Chart(ctx, {
      type: 'line',
      data: {
        labels: nwHist.map(h => formatMonthLabel(h.month).slice(0, 3) + ' ' + h.month.slice(2, 4)),
        datasets: [{
          label: 'Kekayaan Bersih',
          data: nwHist.map(h => h.net_worth),
          borderColor: accent,
          backgroundColor: grad,
          borderWidth: 2.5,
          fill: true,
          tension: 0.32,
          pointRadius: 4,
          pointBackgroundColor: accent,
          pointBorderColor: isDark ? '#121815' : '#ffffff',
          pointBorderWidth: 2
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              label: c => {
                const row = nwHist[c.dataIndex];
                return [` Total: ${formatRp(row.net_worth)}`, ` Cair: ${formatRp(row.liquid)}`, ` Investasi: ${formatRp(row.investment)}`];
              }
            }
          }
        },
        scales: {
          y: {
            grid: { color: gridColor },
            ticks: {
              color: textColor, font: { size: 10 },
              callback: v => state.privacy ? '•••' : (v >= 1000000 ? (v / 1000000).toFixed(1) + 'jt' : (v / 1000) + 'rb')
            }
          },
          x: { grid: { display: false }, ticks: { color: textColor, font: { size: 10 } } }
        }
      }
    });
  }

  // 2. Donut Chart
  const activeCats = (state.data.category_breakdown || []).filter(b => b.realisasi > 0);
  const donutEmpty = document.getElementById('donut-empty');
  const donutWrap = document.getElementById('donut-wrap');
  if (state.charts.donut) { state.charts.donut.destroy(); state.charts.donut = null; }

  if (activeCats.length === 0) {
    donutEmpty.classList.remove('hidden');
    donutWrap.classList.add('hidden');
  } else {
    donutEmpty.classList.add('hidden');
    donutWrap.classList.remove('hidden');
    const palette = [accent, '#0ea5e9', '#d97706', '#e11d48', '#6366f1', '#14b8a6', '#8b5cf6', '#f97316', '#64748b'];
    state.charts.donut = new Chart(document.getElementById('chart-donut'), {
      type: 'doughnut',
      data: {
        labels: activeCats.map(c => c.nama_kategori),
        datasets: [{
          data: activeCats.map(c => c.realisasi),
          backgroundColor: activeCats.map((_, i) => palette[i % palette.length]),
          borderWidth: 2,
          borderColor: isDark ? '#121815' : '#ffffff'
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: '66%',
        plugins: {
          legend: { position: 'right', labels: { color: textColor, boxWidth: 10, font: { size: 11, family: 'Plus Jakarta Sans' } } },
          tooltip: { callbacks: { label: ctx => ` ${ctx.label}: ${formatRp(ctx.raw)}` } }
        }
      }
    });
  }

  // 3. Monthly Trend Bar Chart
  const stats = (state.data.monthly_stats || []).slice(-6);
  const trendEmpty = document.getElementById('trend-empty');
  const trendWrap = document.getElementById('trend-wrap');
  if (state.charts.trend) { state.charts.trend.destroy(); state.charts.trend = null; }

  if (stats.length === 0) {
    trendEmpty.classList.remove('hidden');
    trendWrap.classList.add('hidden');
  } else {
    trendEmpty.classList.add('hidden');
    trendWrap.classList.remove('hidden');
    state.charts.trend = new Chart(document.getElementById('chart-trend'), {
      type: 'bar',
      data: {
        labels: stats.map(m => formatMonthLabel(m.month).slice(0, 3) + ' ' + m.month.slice(2, 4)),
        datasets: [
          { label: 'Pemasukan', data: stats.map(m => m.pemasukan), backgroundColor: '#10b981', borderRadius: 6 },
          { label: 'Uang Keluar', data: stats.map(m => m.total_beban), backgroundColor: '#f43f5e', borderRadius: 6 },
          { label: 'Investasi', data: stats.map(m => m.investasi), backgroundColor: accent, borderRadius: 6 }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { position: 'bottom', labels: { color: textColor, boxWidth: 10, font: { size: 11 } } },
          tooltip: { callbacks: { label: ctx => ` ${ctx.dataset.label}: ${formatRp(ctx.raw)}` } }
        },
        scales: {
          y: {
            beginAtZero: true,
            grid: { color: gridColor },
            ticks: {
              color: textColor, font: { size: 10 },
              callback: v => state.privacy ? '•••' : (v >= 1000000 ? (v / 1000000).toFixed(1) + 'jt' : (v / 1000) + 'rb')
            }
          },
          x: { grid: { display: false }, ticks: { color: textColor, font: { size: 10 } } }
        }
      }
    });
  }
}

function exportMonthlyPdf() {
  if (!state.data) return;
  haptic(10);
  const appName = localStorage.getItem(STORAGE_KEYS.APP_NAME) || 'Kas Pribadi';
  const s = state.data.summary;
  const ms = s.active_month_stat;
  const label = formatMonthLabel(state.activeMonth);
  const accMap = Object.fromEntries(state.data.accounts.map(a => [a.account_id, a.nama_akun]));
  const catMap = Object.fromEntries(state.data.categories.map(c => [c.category_id, c.nama_kategori]));
  const monthTrx = state.data.transactions.filter(t => t.tanggal.startsWith(state.activeMonth));

  const accRows = state.data.accounts.filter(a => a.status === 'Aktif').map(a => `
    <tr style="border-bottom:1px solid #e2e8f0">
      <td style="padding:5px 6px">${esc(a.nama_akun)}</td>
      <td style="padding:5px 6px">${esc(a.kelompok)}</td>
      <td style="padding:5px 6px;text-align:right">${formatRp(a.modal_pokok_terkini, false)}</td>
      <td style="padding:5px 6px;text-align:right;font-weight:700">${formatRp(a.nilai_pasar_terkini, false)}</td>
      <td style="padding:5px 6px;text-align:right">${formatSignedRp(a.unrealized_pnl, false)}</td>
    </tr>`).join('');

  const trxRows = monthTrx.length === 0
    ? '<tr><td colspan="5" style="padding:10px;text-align:center;color:#64748b">Belum ada catatan pada bulan ini.</td></tr>'
    : monthTrx.map(t => `
      <tr style="border-bottom:1px solid #e2e8f0">
        <td style="padding:4px 6px">${esc(t.tanggal)}</td>
        <td style="padding:4px 6px">${esc(t.tipe === 'Pengeluaran' ? 'Uang Keluar' : t.tipe)}</td>
        <td style="padding:4px 6px">${esc(catMap[t.category_id] || '-')}</td>
        <td style="padding:4px 6px">${esc(t.keterangan || '-')} (${esc(accMap[t.akun_asal] || accMap[t.akun_tujuan] || '')})</td>
        <td style="padding:4px 6px;text-align:right;font-weight:700">${formatRp(t.nominal, false)}</td>
      </tr>`).join('');

  document.getElementById('print-report').innerHTML = `
    <div style="font-family:'Plus Jakarta Sans',sans-serif;color:#0f172a;font-size:11px;line-height:1.45">
      <div style="display:flex;justify-content:space-between;align-items:flex-end;border-bottom:2px solid #0f172a;padding-bottom:8px;margin-bottom:14px">
        <div>
          <h1 style="font-size:18px;font-weight:800;margin:0">LAPORAN ${esc(appName.toUpperCase())}</h1>
          <p style="margin:2px 0 0;color:#475569">Periode: <strong>${esc(label)}</strong></p>
        </div>
        <div style="text-align:right;color:#475569">
          <div>Dicetak: ${esc(getJakartaDateByOffset(0))}</div>
          <div>Total Kekayaan Bersih: <strong style="color:#0f172a;font-size:13px">${formatRp(s.total_net_worth, false)}</strong></div>
        </div>
      </div>
      <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin-bottom:14px">
        <div style="border:1px solid #cbd5e1;border-radius:8px;padding:8px"><div style="font-size:9px;color:#64748b;text-transform:uppercase">Pemasukan</div><div style="font-size:13px;font-weight:800;color:#059669">${formatRp(ms.pemasukan, false)}</div></div>
        <div style="border:1px solid #cbd5e1;border-radius:8px;padding:8px"><div style="font-size:9px;color:#64748b;text-transform:uppercase">Uang Keluar</div><div style="font-size:13px;font-weight:800;color:#dc2626">${formatRp(ms.total_beban, false)}</div></div>
        <div style="border:1px solid #cbd5e1;border-radius:8px;padding:8px"><div style="font-size:9px;color:#64748b;text-transform:uppercase">Sisa Bulan Ini</div><div style="font-size:13px;font-weight:800">${formatSignedRp(ms.arus_kas_bersih, false)}</div></div>
        <div style="border:1px solid #cbd5e1;border-radius:8px;padding:8px"><div style="font-size:9px;color:#64748b;text-transform:uppercase">Alokasi Investasi</div><div style="font-size:13px;font-weight:800;color:#0284c7">${formatRp(ms.investasi, false)}</div></div>
      </div>
      <p style="margin:0 0 12px;font-size:10px;color:#334155">
        <strong>Kesehatan Finansial:</strong> Rasio Tabungan <strong>${s.health.saving_rate_pct}%</strong> • Rasio Belanja <strong>${s.health.expense_ratio_pct}%</strong> • Dana Darurat <strong>${s.health.emergency_fund_months} bulan</strong> • Piutang Talangan Aktif <strong>${formatRp((s.talangan||{}).saldo_piutang || 0, false)}</strong>
      </p>
      <h2 style="font-size:12px;font-weight:800;margin:0 0 6px;text-transform:uppercase">Posisi Aset & Portofolio</h2>
      <table style="width:100%;border-collapse:collapse;margin-bottom:14px;font-size:10px">
        <thead><tr style="background:#f1f5f9;border-bottom:1px solid #94a3b8"><th style="text-align:left;padding:5px 6px">Akun</th><th style="text-align:left;padding:5px 6px">Kelompok</th><th style="text-align:right;padding:5px 6px">Modal Disetor</th><th style="text-align:right;padding:5px 6px">Nilai Terkini</th><th style="text-align:right;padding:5px 6px">Untung/Rugi</th></tr></thead>
        <tbody>${accRows}</tbody>
      </table>
      <h2 style="font-size:12px;font-weight:800;margin:0 0 6px;text-transform:uppercase">Daftar Catatan (${esc(label)})</h2>
      <table style="width:100%;border-collapse:collapse;font-size:10px">
        <thead><tr style="background:#f1f5f9;border-bottom:1px solid #94a3b8"><th style="text-align:left;padding:5px 6px">Tanggal</th><th style="text-align:left;padding:5px 6px">Jenis</th><th style="text-align:left;padding:5px 6px">Kategori</th><th style="text-align:left;padding:5px 6px">Keterangan</th><th style="text-align:right;padding:5px 6px">Nominal</th></tr></thead>
        <tbody>${trxRows}</tbody>
      </table>
    </div>`;
  window.print();
}

/* =========================================================================
 * 16. GESTUR SENTUH (PULL-TO-REFRESH, SWIPE-DOWN MODAL, SWIPE ROW)
 * ========================================================================= */
function initGestures() {
  const ptrEl = document.getElementById('ptr-indicator');
  const ptrText = document.getElementById('ptr-text');
  let ptrStartY = 0, ptrPulling = false, ptrDist = 0;

  document.addEventListener('touchstart', (e) => {
    if (window.scrollY > 2) return;
    if (document.getElementById('app-shell').classList.contains('hidden')) return;
    if (document.querySelector('.modal-backdrop:not(.hidden)')) return;
    if (e.target.closest('input, select, textarea, .swipe-row-content')) return;
    ptrStartY = e.touches[0].clientY;
    ptrPulling = true;
    ptrDist = 0;
  }, { passive: true });

  document.addEventListener('touchmove', (e) => {
    if (!ptrPulling) return;
    const dy = e.touches[0].clientY - ptrStartY;
    if (dy <= 0) { ptrDist = 0; return; }
    ptrDist = Math.min(72, dy * 0.45);
    ptrEl.classList.add('ptr-pulling');
    ptrEl.style.height = ptrDist + 'px';
    ptrEl.style.opacity = String(Math.min(1, ptrDist / 45));
    ptrText.textContent = ptrDist >= 52 ? 'Lepas untuk menyinkronkan' : 'Tarik untuk menyinkronkan';
  }, { passive: true });

  document.addEventListener('touchend', () => {
    if (!ptrPulling) return;
    ptrPulling = false;
    ptrEl.classList.remove('ptr-pulling');
    ptrEl.style.height = '0px';
    ptrEl.style.opacity = '0';
    if (ptrDist >= 52) refreshData();
  });

  document.querySelectorAll('.sheet-handle-area').forEach(handle => {
    let startY = 0, dy = 0;
    const sheet = handle.closest('.modal-sheet');
    const backdrop = handle.closest('.modal-backdrop');
    if (!sheet || !backdrop) return;

    handle.addEventListener('touchstart', (e) => {
      startY = e.touches[0].clientY;
      dy = 0;
      sheet.classList.add('sheet-dragging');
    }, { passive: true });

    handle.addEventListener('touchmove', (e) => {
      dy = Math.max(0, e.touches[0].clientY - startY);
      sheet.style.transform = `translateY(${dy}px)`;
    }, { passive: true });

    handle.addEventListener('touchend', () => {
      sheet.classList.remove('sheet-dragging');
      if (dy > 85) { haptic(8); backdrop.classList.add('hidden'); }
      sheet.style.transform = '';
    });
  });

  const trxList = document.getElementById('trx-list');
  if (trxList) {
    let rowEl = null, startX = 0, startY = 0, dx = 0, lockedAxis = null;

    trxList.addEventListener('touchstart', (e) => {
      rowEl = e.target.closest('.swipe-row-content');
      if (!rowEl) return;
      startX = e.touches[0].clientX;
      startY = e.touches[0].clientY;
      dx = 0; lockedAxis = null;
    }, { passive: true });

    trxList.addEventListener('touchmove', (e) => {
      if (!rowEl) return;
      const curX = e.touches[0].clientX - startX;
      const curY = e.touches[0].clientY - startY;
      if (!lockedAxis) {
        if (Math.abs(curX) < 8 && Math.abs(curY) < 8) return;
        lockedAxis = Math.abs(curX) > Math.abs(curY) ? 'x' : 'y';
      }
      if (lockedAxis !== 'x') return;
      const base = rowEl.dataset.swiped === '1' ? -118 : 0;
      dx = Math.max(-124, Math.min(0, base + curX));
      rowEl.classList.add('swiping');
      rowEl.style.transform = `translateX(${dx}px)`;
    }, { passive: true });

    trxList.addEventListener('touchend', () => {
      if (!rowEl) return;
      rowEl.classList.remove('swiping');
      if (lockedAxis === 'x') {
        if (dx < -55) {
          if (state.openSwipeEl && state.openSwipeEl !== rowEl) {
            state.openSwipeEl.style.transform = 'translateX(0px)';
            state.openSwipeEl.dataset.swiped = '0';
          }
          rowEl.style.transform = 'translateX(-118px)';
          rowEl.dataset.swiped = '1';
          state.openSwipeEl = rowEl;
          haptic(8);
        } else {
          rowEl.style.transform = 'translateX(0px)';
          rowEl.dataset.swiped = '0';
          if (state.openSwipeEl === rowEl) state.openSwipeEl = null;
        }
      }
      rowEl = null;
    });
  }
}

/* =========================================================================
 * 17. MODAL HELPERS, API CONFIG & STARTUP
 * ========================================================================= */
function openModal(id) {
  const el = document.getElementById(id);
  if (!el) return;
  const sheet = el.querySelector('.modal-sheet');
  if (sheet) sheet.style.transform = '';
  el.classList.remove('hidden');
  lucide.createIcons();
}

function closeModal(id) {
  const el = document.getElementById(id);
  if (el) el.classList.add('hidden');
}

function openApiConfigModal() {
  document.getElementById('cfg-api-url').value = getApiUrl();
  openModal('modal-api-config');
}

function saveApiUrl() {
  const val = document.getElementById('cfg-api-url').value.trim();
  if (!val.startsWith('https://')) { showToast('URL harus diawali https://', 'error'); return; }
  localStorage.setItem(STORAGE_KEYS.API_URL, val);
  closeModal('modal-api-config');
  showToast('URL API tersimpan');
}

function resetDefaultApiUrl() {
  localStorage.removeItem(STORAGE_KEYS.API_URL);
  document.getElementById('cfg-api-url').value = DEFAULT_API_URL;
  showToast('URL dikembalikan ke default', 'info');
}

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    const openModals = document.querySelectorAll('.modal-backdrop:not(.hidden)');
    if (openModals.length > 0) {
      openModals[openModals.length - 1].classList.add('hidden');
      return;
    }
  }
  if (document.getElementById('pin-screen').classList.contains('hidden')) return;
  if (!document.getElementById('modal-api-config').classList.contains('hidden')) return;
  if (/^[0-9]$/.test(e.key)) pressPin(e.key);
  else if (e.key === 'Backspace') backspacePin();
  else if (e.key === 'Escape') clearPin();
});

window.addEventListener('DOMContentLoaded', () => {
  applyBranding();
  updatePaletteButtonsUI();
  updateMetaThemeColor();
  lucide.createIcons();
  initGestures();

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  }

  const token = localStorage.getItem(STORAGE_KEYS.TOKEN);
  const exp = Number(localStorage.getItem(STORAGE_KEYS.EXPIRES) || 0);
  const mode = getAutoLockMode();
  const lastActive = Number(localStorage.getItem(STORAGE_KEYS.LAST_ACTIVE) || 0);

  let canAutoEnter = Boolean(token && Date.now() < exp);
  if (canAutoEnter) {
    if (mode === 'always' && sessionStorage.getItem('kp_tab_unlocked') !== '1') canAutoEnter = false;
    else if (mode === '1m' && lastActive && (Date.now() - lastActive > 60000)) canAutoEnter = false;
    else if (mode === '3m' && lastActive && (Date.now() - lastActive > 180000)) canAutoEnter = false;
  }

  if (canAutoEnter) {
    sessionStorage.setItem('kp_tab_unlocked', '1');
    localStorage.setItem(STORAGE_KEYS.LAST_ACTIVE, String(Date.now()));
    enterApp();
  } else {
    if (mode === '7d' && (!token || Date.now() >= exp)) clearSession();
    showPinScreen();
  }
});
