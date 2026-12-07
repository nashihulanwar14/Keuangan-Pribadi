window.addEventListener('DOMContentLoaded', () => {
  applyBranding();
  updatePaletteButtonsUI();
  updateMetaThemeColor();
  lucide.createIcons();
  initGestures();

  // Pastikan URL API tidak tertahan di URL lama jika sama/usang, lalu daftarkan SW relatif
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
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
