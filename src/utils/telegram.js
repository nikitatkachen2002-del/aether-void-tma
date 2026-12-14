const getTg = () => window.Telegram?.WebApp;

export const initTelegram = () => {
  const tg = getTg();
  if (!tg) return;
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
};

export const hapticImpact = (style = 'light') => {
  try {
    getTg()?.HapticFeedback?.impactOccurred(style);
  } catch (_) {}
};

export const hapticNotification = (type = 'success') => {
  try {
    getTg()?.HapticFeedback?.notificationOccurred(type);
  } catch (_) {}
};

export const saveProgress = (data) => {
  const payload = JSON.stringify({ ...data, ts: Date.now() });
  try {
    const tg = getTg();
    if (tg?.CloudStorage) {
      tg.CloudStorage.setItem('aether_state_v3', payload);
    }
    localStorage.setItem('aether_state_v3', payload);
  } catch (_) {}
};

export const loadProgress = (callback) => {
  try {
    const tg = getTg();
    if (tg?.CloudStorage) {
      tg.CloudStorage.getItem('aether_state_v3', (err, val) => {
        if (!err && val) {
          try {
            callback(JSON.parse(val));
            return;
          } catch (_) {}
        }
        const local = localStorage.getItem('aether_state_v3');
        if (local) callback(JSON.parse(local));
      });
      return;
    }
    const local = localStorage.getItem('aether_state_v3');
    if (local) callback(JSON.parse(local));
  } catch (_) {}
};

export const addToHomeScreen = () => {
  try {
    const tg = getTg();
    if (typeof tg?.addToHomeScreen === 'function') {
      tg.addToHomeScreen();
      return true;
    }
  } catch (_) {}
  return false;
};

export const shareLinkToTelegram = (url, text) => {
  const shareUrl =
    'https://t.me/share/url?url=' +
    encodeURIComponent(url) +
    '&text=' +
    encodeURIComponent(text);

  const tg = getTg();
  if (tg?.openTelegramLink) {
    tg.openTelegramLink(shareUrl);
  } else {
    window.open(shareUrl, '_blank');
  }
};
