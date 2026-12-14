export function initTelegram() {
  const tg = window.Telegram?.WebApp;
  if (!tg) return null;
  try {
    tg.ready();
    tg.expand();
    if (typeof tg.disableVerticalSwipes === 'function') {
      tg.disableVerticalSwipes();
    }
    if (typeof tg.setHeaderColor === 'function') {
      tg.setHeaderColor('#040406');
    }
    if (typeof tg.setBackgroundColor === 'function') {
      tg.setBackgroundColor('#040406');
    }
  } catch (_) {}
  return tg;
}

export function hapticImpact(style = 'light') {
  try {
    window.Telegram?.WebApp?.HapticFeedback?.impactOccurred?.(style);
  } catch (_) {}
}

export function hapticNotification(type = 'success') {
  try {
    window.Telegram?.WebApp?.HapticFeedback?.notificationOccurred?.(type);
  } catch (_) {}
}

export function saveProgress(layer, silenceScore) {
  try {
    const payload = JSON.stringify({ layer, silenceScore, ts: Date.now() });
    localStorage.setItem('aether_progress', payload);
    window.Telegram?.WebApp?.CloudStorage?.setItem?.('aether_progress', payload);
  } catch (_) {}
}

export function openTelegramShare(url, text) {
  const shareLink = `https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(text)}`;
  if (window.Telegram?.WebApp?.openTelegramLink) {
    window.Telegram.WebApp.openTelegramLink(shareLink);
  } else {
    window.open(shareLink, '_blank', 'noopener,noreferrer');
  }
}

export function shareCanvasToStory(dataUrl, caption) {
  const tg = window.Telegram?.WebApp;
  if (tg && typeof tg.shareToStory === 'function') {
    try {
      tg.shareToStory(dataUrl, { text: caption });
      return true;
    } catch (_) {}
  }
  return false;
}
