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

export const saveProgress = (layerId, silenceIndex) => {
  const payload = JSON.stringify({ layerId, silenceIndex, ts: Date.now() });
  try {
    const tg = getTg();
    if (tg?.CloudStorage) {
      tg.CloudStorage.setItem('aether_state', payload);
    }
    localStorage.setItem('aether_state', payload);
  } catch (_) {}
};

export const shareResult = (silenceIndex, botUrl) => {
  const targetUrl = botUrl || window.location.href;
  const text = `Мой Индекс Тишины в AETHER: ${silenceIndex}%. Исследуй природу реальности.`;
  const shareUrl =
    'https://t.me/share/url?url=' +
    encodeURIComponent(targetUrl) +
    '&text=' +
    encodeURIComponent(text);

  const tg = getTg();
  if (tg?.openTelegramLink) {
    tg.openTelegramLink(shareUrl);
  } else {
    window.open(shareUrl, '_blank');
  }
};
