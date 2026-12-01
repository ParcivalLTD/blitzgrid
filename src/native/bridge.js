// Unified native capabilities bridge (Capacitor iOS/Android plugins with graceful Web API fallbacks).

import { isNativeApp } from '../net/config.js';

const DAILY_REMINDER_KEY = 'dropchess_daily_reminder_v1';
const DAILY_REMINDER_ID = 7001;

function getCapacitorPlugins() {
  if (typeof window === 'undefined') return null;
  return window.Capacitor && window.Capacitor.Plugins ? window.Capacitor.Plugins : null;
}

function isAbortOrCancel(err) {
  if (!err) return false;
  const name = String(err.name || '');
  const msg = String(err.message || err || '').toLowerCase();
  return name === 'AbortError' || msg.includes('cancel') || msg.includes('dismiss');
}

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = String(reader.result || '');
      const idx = result.indexOf(',');
      resolve(idx >= 0 ? result.slice(idx + 1) : result);
    };
    reader.onerror = () => reject(reader.error || new Error('Failed to encode blob'));
    reader.readAsDataURL(blob);
  });
}

function copyTextFallback(text) {
  if (typeof document === 'undefined' || !document.body) return false;
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const copied = document.execCommand('copy');
    document.body.removeChild(ta);
    return Boolean(copied);
  } catch {
    return false;
  }
}

function downloadBlob(blob, filename) {
  if (typeof document === 'undefined' || typeof URL === 'undefined' || !URL.createObjectURL) {
    return false;
  }
  try {
    const objectUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = objectUrl;
    a.download = filename || 'drop-chess.png';
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => {
      try {
        URL.revokeObjectURL(objectUrl);
      } catch {
        // Ignore cleanup errors
      }
    }, 2000);
    return true;
  } catch {
    return false;
  }
}

export const NativeBridge = {
  isNative() {
    return isNativeApp();
  },

  getPlatform() {
    if (typeof window !== 'undefined' && window.Capacitor && typeof window.Capacitor.getPlatform === 'function') {
      const p = String(window.Capacitor.getPlatform() || '').toLowerCase();
      if (p === 'ios' || p === 'android') return p;
      return 'web';
    }
    if (isNativeApp() && typeof navigator !== 'undefined') {
      const ua = String(navigator.userAgent || '').toLowerCase();
      if (/iphone|ipad|ipod/.test(ua)) return 'ios';
      if (/android/.test(ua)) return 'android';
    }
    return 'web';
  },

  haptic(style = 'light', enabled = true) {
    if (!enabled) return;

    const plugins = getCapacitorPlugins();
    const haptics = plugins && plugins.Haptics;

    if (haptics) {
      try {
        if (typeof style === 'number') {
          const mapped = style >= 22 ? 'HEAVY' : style >= 12 ? 'MEDIUM' : 'LIGHT';
          if (typeof haptics.impact === 'function') {
            Promise.resolve(haptics.impact({ style: mapped })).catch(() => {});
          }
          return;
        }
        const key = String(style || 'light').toLowerCase();
        if (key === 'success' || key === 'warning' || key === 'error') {
          if (typeof haptics.notification === 'function') {
            Promise.resolve(haptics.notification({ type: key.toUpperCase() })).catch(() => {});
            return;
          }
        }
        const impactMap = {
          light: 'LIGHT',
          selection: 'LIGHT',
          medium: 'MEDIUM',
          heavy: 'HEAVY',
        };
        const impactStyle = impactMap[key] || 'LIGHT';
        if (typeof haptics.impact === 'function') {
          Promise.resolve(haptics.impact({ style: impactStyle })).catch(() => {});
          return;
        }
      } catch {
        // Fall back to navigator.vibrate below
      }
    }

    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try {
        if (typeof style === 'number') {
          navigator.vibrate(Math.max(1, Math.min(200, Math.round(style))));
          return;
        }
        const patterns = {
          light: 8,
          selection: 6,
          medium: 16,
          heavy: 28,
          success: [10, 35, 16],
          warning: [18, 40, 18],
          error: [30, 45, 30],
        };
        const key = String(style || 'light').toLowerCase();
        navigator.vibrate(patterns[key] !== undefined ? patterns[key] : 8);
      } catch {
        // Ignore blocked vibrate calls
      }
    }
  },

  async share({ title = 'Drop-Chess', text = '', url = '', fileBlob = null, filename = 'drop-chess.png' } = {}) {
    const plugins = getCapacitorPlugins();
    const capShare = plugins && plugins.Share;
    const capFs = plugins && plugins.Filesystem;

    // 1. Capacitor Share plugin (with optional Filesystem cache write for image blobs)
    if (capShare && typeof capShare.share === 'function') {
      try {
        let fileUri = null;
        if (fileBlob && capFs && typeof capFs.writeFile === 'function') {
          try {
            const base64Data = await blobToBase64(fileBlob);
            const safeName = String(filename || 'drop-chess.png').replace(/[^A-Za-z0-9._\-]/g, '_');
            const written = await capFs.writeFile({
              path: safeName,
              data: base64Data,
              directory: 'CACHE',
            });
            if (written && written.uri) {
              fileUri = written.uri;
            }
          } catch {
            fileUri = null;
          }
        }
        const shareOpts = {
          title: title || 'Drop-Chess',
          text: text || undefined,
          url: url || undefined,
          dialogTitle: title || 'Share Drop-Chess',
        };
        if (fileUri) {
          shareOpts.files = [fileUri];
        }
        await capShare.share(shareOpts);
        return { ok: true, method: fileUri ? 'capacitor-share-file' : 'capacitor-share' };
      } catch (err) {
        if (isAbortOrCancel(err)) {
          return { ok: false, method: 'cancelled' };
        }
      }
    }

    // 2. Web Share API (with file sharing when supported)
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        if (fileBlob && typeof File !== 'undefined') {
          const file = new File([fileBlob], filename || 'drop-chess.png', {
            type: fileBlob.type || 'image/png',
          });
          if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
            const webOpts = { title, text, files: [file] };
            if (url) webOpts.url = url;
            await navigator.share(webOpts);
            return { ok: true, method: 'web-share-file' };
          }
        } else if (!fileBlob) {
          const webOpts = { title };
          if (text) webOpts.text = text;
          if (url) webOpts.url = url;
          await navigator.share(webOpts);
          return { ok: true, method: 'web-share' };
        }
      } catch (err) {
        if (isAbortOrCancel(err)) {
          return { ok: false, method: 'cancelled' };
        }
      }
    }

    // 3. Direct Blob download fallback
    if (fileBlob) {
      const ok = downloadBlob(fileBlob, filename || 'drop-chess.png');
      if (ok) return { ok: true, method: 'download' };
    }

    // 4. Clipboard fallback
    const clipText = [text, url].filter(Boolean).join('\n') || title || 'Drop-Chess';
    if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      try {
        await navigator.clipboard.writeText(clipText);
        return { ok: true, method: 'clipboard' };
      } catch {
        // Fall through to execCommand fallback
      }
    }
    if (copyTextFallback(clipText)) {
      return { ok: true, method: 'clipboard' };
    }
    return { ok: false, method: 'none' };
  },

  openExternal(url) {
    const target = String(url || '').trim();
    if (!target) return;
    const plugins = getCapacitorPlugins();
    const browser = plugins && plugins.Browser;
    if (browser && typeof browser.open === 'function') {
      try {
        Promise.resolve(browser.open({ url: target })).catch(() => {
          if (typeof window !== 'undefined') window.open(target, '_blank', 'noopener');
        });
        return;
      } catch {
        // Fallback to window.open
      }
    }
    if (typeof window !== 'undefined') {
      window.open(target, '_blank', 'noopener');
    }
  },

  getDailyReminderEnabled() {
    try {
      if (typeof localStorage === 'undefined') return false;
      return localStorage.getItem(DAILY_REMINDER_KEY) === '1';
    } catch {
      return false;
    }
  },

  async scheduleDailyReminder(enabled) {
    const wantEnabled = Boolean(enabled);
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(DAILY_REMINDER_KEY, wantEnabled ? '1' : '0');
      }
    } catch {
      // Ignore storage errors
    }

    const plugins = getCapacitorPlugins();
    const localNotifs = plugins && plugins.LocalNotifications;

    if (!localNotifs) {
      return { ok: true, scheduled: false };
    }

    try {
      if (typeof localNotifs.cancel === 'function') {
        await localNotifs.cancel({ notifications: [{ id: DAILY_REMINDER_ID }] }).catch(() => {});
      }

      if (!wantEnabled) {
        return { ok: true, scheduled: false };
      }

      let granted = false;
      if (typeof localNotifs.checkPermissions === 'function') {
        const perm = await localNotifs.checkPermissions();
        granted = perm && perm.display === 'granted';
      }
      if (!granted && typeof localNotifs.requestPermissions === 'function') {
        const perm = await localNotifs.requestPermissions();
        granted = perm && perm.display === 'granted';
      }
      if (!granted) {
        try {
          if (typeof localStorage !== 'undefined') {
            localStorage.setItem(DAILY_REMINDER_KEY, '0');
          }
        } catch {
          // Ignore
        }
        return { ok: false, scheduled: false };
      }

      if (typeof localNotifs.schedule === 'function') {
        await localNotifs.schedule({
          notifications: [
            {
              id: DAILY_REMINDER_ID,
              title: 'Drop-Chess Daily Puzzle',
              body: 'A fresh 6x8 blitz tactic is ready. Keep your streak alive.',
              schedule: {
                on: { hour: 19, minute: 0 },
                allowWhileIdle: true,
              },
            },
          ],
        });
        return { ok: true, scheduled: true };
      }
      return { ok: true, scheduled: false };
    } catch {
      return { ok: false, scheduled: false };
    }
  },
};
