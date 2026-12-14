import mqtt from 'mqtt';

const BROKER_URL = 'wss://broker.emqx.io:8084/mqtt';
const TOPIC_PREFIX = 'aether_void_quantum_sync_v1/';

class QuantumSyncEngine {
  constructor() {
    this.client = null;
    this.roomId = null;
    this.peerId = 'node_' + Math.random().toString(36).substring(2, 9);
    this.onPartnerMove = null;
    this.onPartnerJoin = null;
    this.isConnected = false;
    this.lastSentAt = 0;
  }

  // Читаем параметр startapp при запуске из Telegram или из URL браузера
  getIncomingRoom() {
    const tgParam = window.Telegram?.WebApp?.initDataUnsafe?.start_param;
    const params = new URLSearchParams(window.location.search);
    const urlParam = params.get('tgWebAppStartParam') || params.get('startapp');
    const raw = tgParam || urlParam || '';
    return raw.startsWith('sync_') ? raw : null;
  }

  createRoom() {
    this.roomId = 'sync_' + Math.random().toString(36).substring(2, 8);
    return this.roomId;
  }

  getInviteLink(botUsername, appShortName = 'app') {
    const room = this.roomId || this.createRoom();
    if (!botUsername || botUsername === 'YOUR_BOT_USERNAME') {
      const base = window.location.origin + window.location.pathname;
      return `${base}?startapp=${room}`;
    }
    return `https://t.me/${botUsername}/${appShortName}?startapp=${room}`;
  }

  connect(roomId, { onPartnerMove, onPartnerJoin }) {
    this.roomId = roomId;
    this.onPartnerMove = onPartnerMove;
    this.onPartnerJoin = onPartnerJoin;

    if (this.client) {
      this.client.end(true);
    }

    this.client = mqtt.connect(BROKER_URL, {
      clientId: this.peerId,
      clean: true,
      connectTimeout: 5000,
      reconnectPeriod: 2000
    });

    const topic = TOPIC_PREFIX + roomId;

    this.client.on('connect', () => {
      this.isConnected = true;
      this.client.subscribe(topic, { qos: 0 });
      this.sendState({ type: 'ping', x: 0, y: 0, active: false }, true);
    });

    this.client.on('message', (_, message) => {
      try {
        const data = JSON.parse(message.toString());
        if (data.sender === this.peerId) return;

        if (data.type === 'ping') {
          this.onPartnerJoin?.();
          this.sendState({ type: 'pong', x: 0, y: 0, active: false }, true);
        } else if (data.type === 'pong') {
          this.onPartnerJoin?.();
        } else if (data.type === 'move') {
          this.onPartnerJoin?.();
          this.onPartnerMove?.(data);
        }
      } catch (_) {}
    });
  }

  sendState(payload, force = false) {
    if (!this.client || !this.isConnected || !this.roomId) return;

    // Ограничиваем частоту отправки координат (~25 пакетов/сек) для защиты от лимитов брокера
    const now = performance.now();
    if (!force && payload.active && now - this.lastSentAt < 40) {
      return;
    }
    this.lastSentAt = now;

    const topic = TOPIC_PREFIX + this.roomId;
    this.client.publish(topic, JSON.stringify({ ...payload, sender: this.peerId }), {
      qos: 0,
      retain: false
    });
  }

  disconnect() {
    if (this.client) {
      this.client.end(true);
      this.client = null;
    }
    this.isConnected = false;
  }
}

export const quantumSync = new QuantumSyncEngine();
