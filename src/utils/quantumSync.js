import mqtt from 'mqtt';

const BROKER_URL = 'wss://broker.emqx.io:8084/mqtt';
const GLOBAL_TOPIC = 'aether_void_global_pulse_v2';
const ROOM_TOPIC_PREFIX = 'aether_void_room_v2/';

const ICE_SERVERS = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' }
  ]
};

class QuantumNetworkEngine {
  constructor() {
    this.client = null;
    this.peerId = 'node_' + Math.random().toString(36).substring(2, 9);
    this.isConnected = false;

    // Глобальный эфир (Живой счетчик людей онлайн + волны)
    this.onlinePeers = new Map();
    this.onOnlineCountChange = null;
    this.onGlobalWave = null;
    this.presenceTimer = null;

    // Комната 1-на-1 или до 5 человек (координаты + цвет фрактала + живой голос WebRTC)
    this.roomId = null;
    this.roomMode = '1v1'; // '1v1' (max 2) | 'group5' (max 5)
    this.maxPeers = 2;
    this.peersData = new Map(); // peerId -> { x, y, active, color, voiceLevel }
    this.rtcConnections = new Map(); // peerId -> RTCPeerConnection
    this.remoteAudios = new Map(); // peerId -> HTMLAudioElement
    this.localVoiceStream = null;
    this.isMicMuted = false;

    this.onRoomPeersUpdate = null;
    this.lastSentAt = 0;
  }

  // Читаем параметр startapp при открытии ссылки (room_1v1_xxx или room_5_xxx)
  getIncomingRoom() {
    const tgParam = window.Telegram?.WebApp?.initDataUnsafe?.start_param;
    const params = new URLSearchParams(window.location.search);
    const urlParam = params.get('tgWebAppStartParam') || params.get('startapp');
    const raw = tgParam || urlParam || '';

    if (raw.startsWith('room_5_')) {
      return { roomId: raw, mode: 'group5', maxPeers: 5 };
    }
    if (raw.startsWith('room_1v1_') || raw.startsWith('sync_')) {
      return { roomId: raw, mode: '1v1', maxPeers: 2 };
    }
    return null;
  }

  createRoom(mode = '1v1') {
    const prefix = mode === 'group5' ? 'room_5_' : 'room_1v1_';
    this.roomId = prefix + Math.random().toString(36).substring(2, 8);
    this.roomMode = mode;
    this.maxPeers = mode === 'group5' ? 5 : 2;
    return this.roomId;
  }

  getInviteLink(botUsername, appShortName = 'app') {
    const room = this.roomId || this.createRoom(this.roomMode);
    if (!botUsername || botUsername === 'YOUR_BOT_USERNAME') {
      const base = window.location.origin + window.location.pathname;
      return `${base}?startapp=${room}`;
    }
    return `https://t.me/${botUsername}/${appShortName}?startapp=${room}`;
  }

  initGlobalPulse({ onOnlineCountChange, onGlobalWave }) {
    this.onOnlineCountChange = onOnlineCountChange;
    this.onGlobalWave = onGlobalWave;

    if (this.client) return;

    this.client = mqtt.connect(BROKER_URL, {
      clientId: this.peerId,
      clean: true,
      connectTimeout: 5000,
      reconnectPeriod: 2500
    });

    this.client.on('connect', () => {
      this.isConnected = true;
      this.client.subscribe(GLOBAL_TOPIC, { qos: 0 });
      this.broadcastPresence();

      if (this.roomId) {
        this.subscribeToCurrentRoom();
      }
    });

    this.client.on('message', (topic, message) => {
      try {
        const data = JSON.parse(message.toString());
        if (data.sender === this.peerId) return;

        if (topic === GLOBAL_TOPIC) {
          this.handleGlobalMessage(data);
        } else if (this.roomId && topic === ROOM_TOPIC_PREFIX + this.roomId) {
          this.handleRoomMessage(data);
        }
      } catch (_) {}
    });

    this.presenceTimer = setInterval(() => {
      this.broadcastPresence();
      this.pruneInactivePeers();
    }, 10000);
  }

  broadcastPresence() {
    this.onlinePeers.set(this.peerId, Date.now());
    this.emitOnlineCount();

    if (!this.client || !this.isConnected) return;
    this.client.publish(
      GLOBAL_TOPIC,
      JSON.stringify({ type: 'presence', sender: this.peerId }),
      { qos: 0, retain: false }
    );
  }

  sendGlobalWave(colorHex = '#818cf8') {
    if (!this.client || !this.isConnected) return;
    this.client.publish(
      GLOBAL_TOPIC,
      JSON.stringify({ type: 'wave', color: colorHex, sender: this.peerId }),
      { qos: 0, retain: false }
    );
  }

  handleGlobalMessage(data) {
    this.onlinePeers.set(data.sender, Date.now());
    this.emitOnlineCount();

    if (data.type === 'wave') {
      this.onGlobalWave?.(data);
    }
  }

  pruneInactivePeers() {
    const now = Date.now();
    for (const [id, lastSeen] of this.onlinePeers.entries()) {
      if (id !== this.peerId && now - lastSeen > 28000) {
        this.onlinePeers.delete(id);
      }
    }
    this.emitOnlineCount();
  }

  emitOnlineCount() {
    this.onOnlineCountChange?.(Math.max(1, this.onlinePeers.size));
  }

  // ============================================================================
  // КОМНАТЫ 1-НА-1 И ДО 5 ЧЕЛОВЕК (ФРАКТАЛЫ + ГОЛОСОВОЙ ЭФИР WEBRTC)
  // ============================================================================
  async joinRoom(roomId, mode = '1v1', { enableVoice = true, onPeersUpdate } = {}) {
    this.leaveRoom();
    this.roomId = roomId;
    this.roomMode = mode;
    this.maxPeers = mode === 'group5' ? 5 : 2;
    this.onRoomPeersUpdate = onPeersUpdate;

    if (enableVoice && navigator.mediaDevices?.getUserMedia) {
      try {
        this.localVoiceStream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true
          },
          video: false
        });
        this.isMicMuted = false;
      } catch (_) {
        this.localVoiceStream = null;
      }
    }

    if (this.client && this.isConnected) {
      this.subscribeToCurrentRoom();
    }
  }

  subscribeToCurrentRoom() {
    if (!this.client || !this.isConnected || !this.roomId) return;
    const topic = ROOM_TOPIC_PREFIX + this.roomId;
    this.client.subscribe(topic, { qos: 0 });
    this.publishRoom({ type: 'join', x: 0, y: 0, active: false }, true);
  }

  toggleRoomMicMute() {
    this.isMicMuted = !this.isMicMuted;
    if (this.localVoiceStream) {
      this.localVoiceStream.getAudioTracks().forEach((track) => {
        track.enabled = !this.isMicMuted;
      });
    }
    return this.isMicMuted;
  }

  sendRoomState(payload, force = false) {
    this.publishRoom({ type: 'state', ...payload }, force);
  }

  publishRoom(payload, force = false) {
    if (!this.client || !this.isConnected || !this.roomId) return;
    const now = performance.now();
    if (!force && payload.type === 'state' && now - this.lastSentAt < 45) {
      return;
    }
    this.lastSentAt = now;

    const topic = ROOM_TOPIC_PREFIX + this.roomId;
    this.client.publish(topic, JSON.stringify({ ...payload, sender: this.peerId }), {
      qos: 0,
      retain: false
    });
  }

  async handleRoomMessage(data) {
    const remoteId = data.sender;
    if (data.target && data.target !== this.peerId) return;

    // Ограничение вместимости комнаты (до 2 в 1v1 или до 5 в групповой комнате)
    if (!this.peersData.has(remoteId) && this.peersData.size >= this.maxPeers - 1) {
      return;
    }

    if (data.type === 'join') {
      this.registerPeer(remoteId, data);
      this.publishRoom({ type: 'welcome', target: remoteId }, true);
      await this.setupWebRTC(remoteId, true);
    } else if (data.type === 'welcome') {
      this.registerPeer(remoteId, data);
      await this.setupWebRTC(remoteId, false);
    } else if (data.type === 'state') {
      this.registerPeer(remoteId, data);
    } else if (data.type === 'leave') {
      this.removePeer(remoteId);
    } else if (data.type === 'rtc_offer') {
      await this.handleRtcOffer(remoteId, data.sdp);
    } else if (data.type === 'rtc_answer') {
      await this.handleRtcAnswer(remoteId, data.sdp);
    } else if (data.type === 'rtc_ice') {
      await this.handleRtcIce(remoteId, data.candidate);
    }
  }

  registerPeer(remoteId, data) {
    const existing = this.peersData.get(remoteId) || {
      id: remoteId,
      x: 0.5,
      y: 0,
      active: false,
      color: '#38bdf8',
      voiceLevel: 0
    };

    this.peersData.set(remoteId, {
      ...existing,
      x: typeof data.x === 'number' ? data.x : existing.x,
      y: typeof data.y === 'number' ? data.y : existing.y,
      active: typeof data.active === 'boolean' ? data.active : existing.active,
      color: data.color || existing.color,
      voiceLevel: typeof data.voiceLevel === 'number' ? data.voiceLevel : existing.voiceLevel
    });

    this.onRoomPeersUpdate?.(Array.from(this.peersData.values()));
  }

  removePeer(remoteId) {
    this.peersData.delete(remoteId);
    const pc = this.rtcConnections.get(remoteId);
    if (pc) {
      pc.close();
      this.rtcConnections.delete(remoteId);
    }
    const audio = this.remoteAudios.get(remoteId);
    if (audio) {
      audio.srcObject = null;
      this.remoteAudios.delete(remoteId);
    }
    this.onRoomPeersUpdate?.(Array.from(this.peersData.values()));
  }

  async setupWebRTC(remoteId, isInitiator) {
    if (this.rtcConnections.has(remoteId)) return;

    const pc = new RTCPeerConnection(ICE_SERVERS);
    this.rtcConnections.set(remoteId, pc);

    if (this.localVoiceStream) {
      this.localVoiceStream.getTracks().forEach((track) => {
        pc.addTrack(track, this.localVoiceStream);
      });
    }

    pc.onicecandidate = (event) => {
      if (event.candidate) {
        this.publishRoom(
          { type: 'rtc_ice', target: remoteId, candidate: event.candidate },
          true
        );
      }
    };

    pc.ontrack = (event) => {
      let audio = this.remoteAudios.get(remoteId);
      if (!audio) {
        audio = new Audio();
        audio.autoplay = true;
        audio.playsInline = true;
        this.remoteAudios.set(remoteId, audio);
      }
      audio.srcObject = event.streams[0];
      audio.play().catch(() => {});
    };

    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
        this.removePeer(remoteId);
      }
    };

    if (isInitiator) {
      try {
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        this.publishRoom({ type: 'rtc_offer', target: remoteId, sdp: pc.localDescription }, true);
      } catch (_) {}
    }
  }

  async handleRtcOffer(remoteId, sdp) {
    let pc = this.rtcConnections.get(remoteId);
    if (!pc) {
      await this.setupWebRTC(remoteId, false);
      pc = this.rtcConnections.get(remoteId);
    }
    if (!pc) return;
    try {
      await pc.setRemoteDescription(new RTCSessionDescription(sdp));
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      this.publishRoom({ type: 'rtc_answer', target: remoteId, sdp: pc.localDescription }, true);
    } catch (_) {}
  }

  async handleRtcAnswer(remoteId, sdp) {
    const pc = this.rtcConnections.get(remoteId);
    if (!pc) return;
    try {
      await pc.setRemoteDescription(new RTCSessionDescription(sdp));
    } catch (_) {}
  }

  async handleRtcIce(remoteId, candidate) {
    const pc = this.rtcConnections.get(remoteId);
    if (!pc) return;
    try {
      await pc.addIceCandidate(new RTCIceCandidate(candidate));
    } catch (_) {}
  }

  leaveRoom() {
    if (this.roomId) {
      this.publishRoom({ type: 'leave' }, true);
      if (this.client && this.isConnected) {
        this.client.unsubscribe(ROOM_TOPIC_PREFIX + this.roomId);
      }
    }
    this.roomId = null;
    this.peersData.clear();

    for (const pc of this.rtcConnections.values()) {
      pc.close();
    }
    this.rtcConnections.clear();

    for (const audio of this.remoteAudios.values()) {
      audio.srcObject = null;
    }
    this.remoteAudios.clear();

    if (this.localVoiceStream) {
      this.localVoiceStream.getTracks().forEach((t) => t.stop());
      this.localVoiceStream = null;
    }
    this.onRoomPeersUpdate?.([]);
  }

  disconnectAll() {
    this.leaveRoom();
    if (this.presenceTimer) {
      clearInterval(this.presenceTimer);
      this.presenceTimer = null;
    }
    if (this.client) {
      this.client.end(true);
      this.client = null;
    }
    this.isConnected = false;
  }
}

export const quantumNetwork = new QuantumNetworkEngine();
