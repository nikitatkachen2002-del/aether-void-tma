import mqtt from 'mqtt';
import { BOT_USERNAME, APP_SHORT_NAME, BROKER_URL, TOPIC_PREFIX } from '../config';

class QuantumSyncEngine {
  constructor() {
    this.client = null;
    this.peerId = 'node_' + Math.random().toString(36).substring(2, 9);
    this.roomId = null;
    this.isConnected = false;
    this.lastSendTime = 0;
    this.lobbyHandlers = new Set();
    this.roomHandlers = new Set();
    this.onlinePeers = new Map(); // peerId -> { activity, ts }
    this.currentActivity = 'menu';
    this.heartbeatTimer = null;
  }

  getStartParam() {
    const tgParam = window.Telegram?.WebApp?.initDataUnsafe?.start_param;
    const urlParam = new URLSearchParams(window.location.search).get('tgWebAppStartParam')
      || new URLSearchParams(window.location.search).get('startapp');
    return tgParam || urlParam || '';
  }

  getIncomingRoute() {
    const raw = this.getStartParam();
    if (raw.startsWith('sync_')) {
      return { type: 'layer6', roomId: raw };
    }
    if (raw.startsWith('g_')) {
      const parts = raw.split('_');
      if (parts.length >= 3) {
        return { type: 'game', gameId: parts[1], roomId: raw };
      }
    }
    return null;
  }

  createRoom(prefix = 'sync') {
    return `${prefix}_${Math.random().toString(36).substring(2, 8)}`;
  }

  getInviteLink(roomParam) {
    return `https://t.me/${BOT_USERNAME}/${APP_SHORT_NAME}?startapp=${roomParam}`;
  }

  ensureClient() {
    if (this.client) return;
    this.client = mqtt.connect(BROKER_URL, {
      clientId: this.peerId,
      clean: true,
      connectTimeout: 5000,
      reconnectPeriod: 3000
    });

    this.client.on('connect', () => {
      this.isConnected = true;
      this.client.subscribe(TOPIC_PREFIX + 'lobby', { qos: 0 });
      if (this.roomId) {
        this.client.subscribe(TOPIC_PREFIX + 'room/' + this.roomId, { qos: 0 });
      }
      this.publishLobbyPresence();
    });

    this.client.on('close', () => {
      this.isConnected = false;
    });

    this.client.on('message', (topic, message) => {
      let data;
      try {
        data = JSON.parse(message.toString());
      } catch (_) {
        return;
      }

      if (topic === TOPIC_PREFIX + 'lobby') {
        if (data.sender) {
          this.onlinePeers.set(data.sender, {
            activity: data.activity || 'menu',
            ts: Date.now()
          });
          this.notifyLobby();
        }
        return;
      }

      if (this.roomId && topic === TOPIC_PREFIX + 'room/' + this.roomId) {
        if (data.sender === this.peerId) return;
        this.roomHandlers.forEach((fn) => fn(data));
      }
    });

    this.heartbeatTimer = setInterval(() => {
      this.publishLobbyPresence();
      const now = Date.now();
      let changed = false;
      for (const [id, info] of this.onlinePeers.entries()) {
        if (now - info.ts > 16000) {
          this.onlinePeers.delete(id);
          changed = true;
        }
      }
      if (changed) this.notifyLobby();
    }, 5000);
  }

  setActivity(activity) {
    this.currentActivity = activity;
    this.onlinePeers.set(this.peerId, { activity, ts: Date.now() });
    this.publishLobbyPresence();
    this.notifyLobby();
  }

  publishLobbyPresence() {
    if (!this.client || !this.isConnected) return;
    this.client.publish(
      TOPIC_PREFIX + 'lobby',
      JSON.stringify({
        sender: this.peerId,
        activity: this.currentActivity,
        ts: Date.now()
      }),
      { qos: 0, retain: false }
    );
  }

  getOnlineStats() {
    const counts = { total: 1 };
    const now = Date.now();
    const seen = new Set([this.peerId]);
    counts[this.currentActivity] = (counts[this.currentActivity] || 0) + 1;

    for (const [id, info] of this.onlinePeers.entries()) {
      if (seen.has(id) || now - info.ts > 16000) continue;
      seen.add(id);
      counts.total += 1;
      const act = info.activity || 'menu';
      counts[act] = (counts[act] || 0) + 1;
    }
    return counts;
  }

  subscribeLobby(fn) {
    this.ensureClient();
    this.lobbyHandlers.add(fn);
    fn(this.getOnlineStats());
    return () => this.lobbyHandlers.delete(fn);
  }

  notifyLobby() {
    const stats = this.getOnlineStats();
    this.lobbyHandlers.forEach((fn) => fn(stats));
  }

  joinRoom(roomId, handler) {
    this.ensureClient();
    if (this.roomId && this.roomId !== roomId && this.isConnected) {
      this.client.unsubscribe(TOPIC_PREFIX + 'room/' + this.roomId);
    }
    this.roomId = roomId;
    this.roomHandlers.add(handler);
    if (this.isConnected) {
      this.client.subscribe(TOPIC_PREFIX + 'room/' + roomId, { qos: 0 });
    }
    return () => {
      this.roomHandlers.delete(handler);
    };
  }

  leaveRoom() {
    if (this.client && this.roomId && this.isConnected) {
      this.client.unsubscribe(TOPIC_PREFIX + 'room/' + this.roomId);
    }
    this.roomId = null;
    this.roomHandlers.clear();
  }

  sendRoom(payload, throttleMs = 0) {
    if (!this.client || !this.isConnected || !this.roomId) return;
    const now = performance.now();
    if (throttleMs > 0 && now - this.lastSendTime < throttleMs) return;
    if (throttleMs > 0) this.lastSendTime = now;

    this.client.publish(
      TOPIC_PREFIX + 'room/' + this.roomId,
      JSON.stringify({ ...payload, sender: this.peerId }),
      { qos: 0, retain: false }
    );
  }

  // Backward-compatible wrapper for Layer 6
  connect(roomId, { onPartnerMove, onPartnerJoin }) {
    const unsub = this.joinRoom(roomId, (data) => {
      if (data.type === 'ping') {
        onPartnerJoin?.();
        this.sendRoom({ type: 'pong', x: 0, y: 0, active: false });
      } else if (data.type === 'pong') {
        onPartnerJoin?.();
      } else if (data.type === 'move') {
        onPartnerJoin?.();
        onPartnerMove?.(data);
      }
    });
    setTimeout(() => {
      this.sendRoom({ type: 'ping', x: 0, y: 0, active: false });
    }, 300);
    return unsub;
  }

  sendState(payload) {
    this.sendRoom(payload, 35); // ~28 Hz cap to prevent broker throttling
  }

  disconnect() {
    this.leaveRoom();
  }
}

export const quantumSync = new QuantumSyncEngine();
