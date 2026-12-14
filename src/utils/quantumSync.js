import mqtt from 'mqtt';

const BROKER_URL = 'wss://broker.emqx.io:8084/mqtt';
const GLOBAL_PRESENCE_TOPIC = 'aether_metaverse_presence_v3';
const MATCHMAKING_TOPIC = 'aether_metaverse_matchmaking_v3';
const ROOM_TOPIC_PREFIX = 'aether_metaverse_room_v3/';

const ICE_SERVERS = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' }
  ]
};

class QuantumNetworkEngine {
  constructor() {
    this.client = null;
    this.peerId = 'soul_' + Math.random().toString(36).substring(2, 9);
    this.isConnected = false;

    // Текущий мир пользователя (для живой статистики в главном меню)
    this.currentWorld = 'menu'; // 'menu' | 'resonance' | 'pulse_ball' | 'constellation' | 'journey' | 'zen'
    this.currentFormat = 'none'; // 'none' | '1v1' | '2v2' | 'mass'

    // Живая карта присутствия всей метавселенной (peerId -> { ts, world, format })
    this.onlineDirectory = new Map();
    this.onStatsUpdate = null;
    this.onGlobalWave = null;
    this.presenceTimer = null;

    // Каталог открытых публичных комнат для мгновенного матчмейкинга без ожидания
    this.publicShards = new Map(); // roomId -> { roomId, game, format, count, maxPlayers, ts }

    // Активная игровая комната / арена
    this.roomId = null;
    this.gameType = null;
    this.format = 'mass';
    this.maxPlayers = 32;
    this.myTeam = 0; // 0 = Свет (Индиго), 1 = Эфир (Бирюза)

    // Хранилище игроков читается напрямую в 60FPS цикле без тормозов React!
    this.peersMap = new Map(); // peerId -> { id, x, y, vx, vy, active, color, shapeId, auraId, anonCode, team, score, shockAt }
    this.rtcConnections = new Map();
    this.dataChannels = new Map(); // Unreliable UDP-like RTCDataChannel для 0-лаг физики
    this.remoteAudios = new Map();
    this.localVoiceStream = null;
    this.isMicMuted = true;

    this.onGameEvent = null;
    this.onPeerCountChange = null;
    this.lastSentAt = 0;
  }

  getIncomingInvite() {
    const tgParam = window.Telegram?.WebApp?.initDataUnsafe?.start_param;
    const params = new URLSearchParams(window.location.search);
    const urlParam = params.get('tgWebAppStartParam') || params.get('startapp');
    const raw = tgParam || urlParam || '';

    // Формат: arena_<game>_<format>_<id>
    if (raw.startsWith('arena_')) {
      const parts = raw.split('_');
      if (parts.length >= 4) {
        const game = parts[1] === 'pulse' ? 'pulse_ball' : parts[1];
        const format = parts[2];
        return { roomId: raw, game, format };
      }
    }
    return null;
  }

  setActivityContext(world, format = 'none') {
    this.currentWorld = world;
    this.currentFormat = format;
    this.broadcastPresence();
  }

  initMetaverse({ onStatsUpdate, onGlobalWave }) {
    this.onStatsUpdate = onStatsUpdate;
    this.onGlobalWave = onGlobalWave;

    if (this.client) return;

    this.client = mqtt.connect(BROKER_URL, {
      clientId: this.peerId,
      clean: true,
      connectTimeout: 5000,
      reconnectPeriod: 2000
    });

    this.client.on('connect', () => {
      this.isConnected = true;
      this.client.subscribe(GLOBAL_PRESENCE_TOPIC, { qos: 0 });
      this.client.subscribe(MATCHMAKING_TOPIC, { qos: 0 });
      this.broadcastPresence();

      if (this.roomId) {
        this.subscribeToCurrentRoom();
      }
    });

    this.client.on('message', (topic, message) => {
      try {
        const data = JSON.parse(message.toString());
        if (data.s === this.peerId || data.sender === this.peerId) return;

        if (topic === GLOBAL_PRESENCE_TOPIC) {
          this.handlePresenceMessage(data);
        } else if (topic === MATCHMAKING_TOPIC) {
          this.handleMatchmakingMessage(data);
        } else if (this.roomId && topic === ROOM_TOPIC_PREFIX + this.roomId) {
          this.handleRoomMessage(data);
        }
      } catch (_) {}
    });

    this.presenceTimer = setInterval(() => {
      this.broadcastPresence();
      this.pruneStaleNodes();
    }, 6000);
  }

  broadcastPresence() {
    this.onlineDirectory.set(this.peerId, {
      ts: Date.now(),
      world: this.currentWorld,
      format: this.currentFormat
    });
    this.emitMetaverseStats();

    if (!this.client || !this.isConnected) return;
    this.client.publish(
      GLOBAL_PRESENCE_TOPIC,
      JSON.stringify({
        t: 'p',
        s: this.peerId,
        w: this.currentWorld,
        f: this.currentFormat
      }),
      { qos: 0, retain: false }
    );

    // Если мы находимся в публичной арене со свободными местами — объявляем её в матчмейкинг
    if (this.roomId && this.roomId.includes('_pub_')) {
      const currentPlayers = this.peersMap.size + 1;
      if (currentPlayers < this.maxPlayers) {
        this.client.publish(
          MATCHMAKING_TOPIC,
          JSON.stringify({
            s: this.peerId,
            roomId: this.roomId,
            game: this.gameType,
            format: this.format,
            count: currentPlayers,
            maxPlayers: this.maxPlayers
          }),
          { qos: 0, retain: false }
        );
      }
    }
  }

  sendGlobalWave(colorHex = '#818cf8') {
    if (!this.client || !this.isConnected) return;
    this.client.publish(
      GLOBAL_PRESENCE_TOPIC,
      JSON.stringify({ t: 'wave', s: this.peerId, c: colorHex }),
      { qos: 0, retain: false }
    );
  }

  handlePresenceMessage(data) {
    const sender = data.s;
    this.onlineDirectory.set(sender, {
      ts: Date.now(),
      world: data.w || 'menu',
      format: data.f || 'none'
    });
    this.emitMetaverseStats();

    if (data.t === 'wave') {
      this.onGlobalWave?.(data);
    }
  }

  handleMatchmakingMessage(data) {
    if (!data.roomId || !data.game || !data.format) return;
    if (data.count < data.maxPlayers) {
      this.publicShards.set(data.roomId, {
        ...data,
        ts: Date.now()
      });
    } else {
      this.publicShards.delete(data.roomId);
    }
  }

  pruneStaleNodes() {
    const now = Date.now();
    for (const [id, info] of this.onlineDirectory.entries()) {
      if (id !== this.peerId && now - info.ts > 20000) {
        this.onlineDirectory.delete(id);
      }
    }
    for (const [rId, shard] of this.publicShards.entries()) {
      if (now - shard.ts > 15000) {
        this.publicShards.delete(rId);
      }
    }
    // Удаляем зависших игроков из арены
    let changed = false;
    for (const [pId, peer] of this.peersMap.entries()) {
      if (now - peer.lastSeen > 14000) {
        this.removePeer(pId);
        changed = true;
      }
    }
    if (changed) {
      this.onPeerCountChange?.(this.peersMap.size + 1);
    }
    this.emitMetaverseStats();
  }

  emitMetaverseStats() {
    const stats = {
      total: Math.max(1, this.onlineDirectory.size),
      byWorld: {
        menu: 0,
        resonance: 0,
        pulse_ball: 0,
        constellation: 0,
        journey: 0,
        zen: 0
      },
      byFormat: {
        '1v1': 0,
        '2v2': 0,
        mass: 0
      }
    };

    for (const info of this.onlineDirectory.values()) {
      if (stats.byWorld[info.world] !== undefined) {
        stats.byWorld[info.world] += 1;
      }
      if (stats.byFormat[info.format] !== undefined) {
        stats.byFormat[info.format] += 1;
      }
    }

    this.onStatsUpdate?.(stats);
  }

  // ============================================================================
  // МГНОВЕННЫЙ МАТЧМЕЙКИНГ: 1v1, 2v2 И МАССОВЫЙ ПОТОК (ВСЕ ВМЕСТЕ)
  // ============================================================================
  findOrCreateArena(game, format = 'mass', isPrivate = false) {
    const maxMap = { '1v1': 2, '2v2': 4, mass: 32 };
    const maxPlayers = maxMap[format] || 32;
    const gameShort = game === 'pulse_ball' ? 'pulse' : game;

    if (!isPrivate) {
      const now = Date.now();
      for (const shard of this.publicShards.values()) {
        if (
          shard.game === game &&
          shard.format === format &&
          shard.count < maxPlayers &&
          now - shard.ts < 14000
        ) {
          return { roomId: shard.roomId, game, format, maxPlayers };
        }
      }
    }

    const visibility = isPrivate ? 'prv' : 'pub';
    const rand = Math.random().toString(36).substring(2, 7);
    const roomId = `arena_${gameShort}_${format}_${visibility}_${rand}`;
    return { roomId, game, format, maxPlayers };
  }

  getInviteLink(botUsername, appShortName = 'app') {
    const room = this.roomId || 'arena_resonance_mass_pub_main';
    if (!botUsername || botUsername === 'YOUR_BOT_USERNAME') {
      const base = window.location.origin + window.location.pathname;
      return `${base}?startapp=${room}`;
    }
    return `https://t.me/${botUsername}/${appShortName}?startapp=${room}`;
  }

  async joinArena({ roomId, game, format, identity, onGameEvent, onPeerCountChange }) {
    this.leaveArena();

    const maxMap = { '1v1': 2, '2v2': 4, mass: 32 };
    this.roomId = roomId;
    this.gameType = game;
    this.format = format;
    this.maxPlayers = maxMap[format] || 32;
    this.myTeam = Math.floor(Math.random() * 2);
    this.onGameEvent = onGameEvent;
    this.onPeerCountChange = onPeerCountChange;

    this.setActivityContext(game, format);

    if (this.client && this.isConnected) {
      this.subscribeToCurrentRoom();
    }
    this.onPeerCountChange?.(1);
  }

  subscribeToCurrentRoom() {
    if (!this.client || !this.isConnected || !this.roomId) return;
    const topic = ROOM_TOPIC_PREFIX + this.roomId;
    this.client.subscribe(topic, { qos: 0 });
    this.publishRoom({ t: 'join', team: this.myTeam }, true);
  }

  // Опциональный голосовой чат в арене (включается только по кнопке пользователя)
  async toggleArenaVoice() {
    if (this.localVoiceStream) {
      this.isMicMuted = !this.isMicMuted;
      this.localVoiceStream.getAudioTracks().forEach((tr) => {
        tr.enabled = !this.isMicMuted;
      });
      return !this.isMicMuted;
    }

    try {
      if (!navigator.mediaDevices?.getUserMedia) return false;
      this.localVoiceStream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true },
        video: false
      });
      this.isMicMuted = false;

      // Переподключаем WebRTC с аудиодорожкой для текущих участников (до 6 чел.)
      for (const peerId of this.peersMap.keys()) {
        if (this.rtcConnections.size < 6) {
          this.closePeerRtc(peerId);
          await this.setupWebRTC(peerId, true);
        }
      }
      return true;
    } catch (_) {
      return false;
    }
  }

  // Отправка позиции игрока (30 Гц через WebRTC DataChannel с фоллбеком на MQTT)
  sendPlayerState(state, force = false) {
    if (!this.roomId) return;
    const now = performance.now();
    if (!force && now - this.lastSentAt < 33) return;
    this.lastSentAt = now;

    const compactPacket = JSON.stringify({
      t: 's',
      s: this.peerId,
      x: Math.round(state.x * 1000) / 1000,
      y: Math.round(state.y * 1000) / 1000,
      a: state.active ? 1 : 0,
      c: state.color,
      sh: state.shapeId,
      au: state.auraId,
      cd: state.anonCode,
      tm: this.myTeam,
      sc: state.score || 0
    });

    // 1. Прямой P2P канал (нулевая задержка, без брокера)
    let sentViaRtc = false;
    for (const dc of this.dataChannels.values()) {
      if (dc.readyState === 'open') {
        try {
          dc.send(compactPacket);
          sentViaRtc = true;
        } catch (_) {}
      }
    }

    // 2. MQTT канал (для новых участников или массового режима > 6 игроков)
    if ((!sentViaRtc || this.peersMap.size >= 5) && this.client && this.isConnected) {
      this.client.publish(ROOM_TOPIC_PREFIX + this.roomId, compactPacket, {
        qos: 0,
        retain: false
      });
    }
  }

  // Отправка игрового события (ударная волна, взятие сферы, гол фотона, зажжение звезды)
  sendGameEvent(eventPayload) {
    if (!this.roomId) return;
    const packet = JSON.stringify({
      t: 'ev',
      s: this.peerId,
      ...eventPayload
    });

    for (const dc of this.dataChannels.values()) {
      if (dc.readyState === 'open') {
        try {
          dc.send(packet);
        } catch (_) {}
      }
    }

    if (this.client && this.isConnected) {
      this.client.publish(ROOM_TOPIC_PREFIX + this.roomId, packet, {
        qos: 0,
        retain: false
      });
    }
  }

  publishRoom(payload, force = false) {
    if (!this.client || !this.isConnected || !this.roomId) return;
    const topic = ROOM_TOPIC_PREFIX + this.roomId;
    this.client.publish(topic, JSON.stringify({ ...payload, s: this.peerId }), {
      qos: 0,
      retain: false
    });
  }

  async handleRoomMessage(data) {
    const remoteId = data.s;
    if (!remoteId || remoteId === this.peerId) return;
    if (data.target && data.target !== this.peerId) return;

    if (!this.peersMap.has(remoteId) && this.peersMap.size >= this.maxPlayers - 1) {
      return;
    }

    if (data.t === 'join') {
      this.upsertPeer(remoteId, data);
      // Балансировка команд в 2v2
      if (this.format === '2v2') {
        const team0 = Array.from(this.peersMap.values()).filter((p) => p.team === 0).length + (this.myTeam === 0 ? 1 : 0);
        const team1 = Array.from(this.peersMap.values()).filter((p) => p.team === 1).length + (this.myTeam === 1 ? 1 : 0);
        const assignedTeam = team0 <= team1 ? 0 : 1;
        this.publishRoom({ t: 'welcome', target: remoteId, assignedTeam }, true);
      } else {
        this.publishRoom({ t: 'welcome', target: remoteId }, true);
      }
      if (this.peersMap.size <= 6) {
        await this.setupWebRTC(remoteId, true);
      }
    } else if (data.t === 'welcome') {
      if (typeof data.assignedTeam === 'number') {
        this.myTeam = data.assignedTeam;
      }
      this.upsertPeer(remoteId, data);
      if (this.peersMap.size <= 6) {
        await this.setupWebRTC(remoteId, false);
      }
    } else if (data.t === 's') {
      this.upsertPeer(remoteId, data);
    } else if (data.t === 'ev') {
      this.onGameEvent?.(data);
    } else if (data.t === 'leave') {
      this.removePeer(remoteId);
    } else if (data.t === 'rtc_offer') {
      await this.handleRtcOffer(remoteId, data.sdp);
    } else if (data.t === 'rtc_answer') {
      await this.handleRtcAnswer(remoteId, data.sdp);
    } else if (data.t === 'rtc_ice') {
      await this.handleRtcIce(remoteId, data.candidate);
    }
  }

  upsertPeer(remoteId, data) {
    const isNew = !this.peersMap.has(remoteId);
    const prev = this.peersMap.get(remoteId) || {
      id: remoteId,
      x: 0,
      y: 0,
      targetX: 0,
      targetY: 0,
      active: false,
      color: '#38bdf8',
      shapeId: 0,
      auraId: 0,
      anonCode: 'SOUL-000',
      team: 1,
      score: 0,
      lastSeen: Date.now()
    };

    if (typeof data.x === 'number') prev.targetX = data.x;
    if (typeof data.y === 'number') prev.targetY = data.y;
    if (isNew && typeof data.x === 'number') {
      prev.x = data.x;
      prev.y = data.y;
    }
    if (typeof data.a === 'number') prev.active = data.a === 1;
    if (data.c) prev.color = data.c;
    if (typeof data.sh === 'number') prev.shapeId = data.sh;
    if (typeof data.au === 'number') prev.auraId = data.au;
    if (data.cd) prev.anonCode = data.cd;
    if (typeof data.tm === 'number') prev.team = data.tm;
    if (typeof data.sc === 'number') prev.score = data.sc;
    prev.lastSeen = Date.now();

    this.peersMap.set(remoteId, prev);

    if (isNew) {
      this.onPeerCountChange?.(this.peersMap.size + 1);
    }
  }

  closePeerRtc(remoteId) {
    const dc = this.dataChannels.get(remoteId);
    if (dc) {
      dc.close();
      this.dataChannels.delete(remoteId);
    }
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
  }

  removePeer(remoteId) {
    this.peersMap.delete(remoteId);
    this.closePeerRtc(remoteId);
    this.onPeerCountChange?.(this.peersMap.size + 1);
  }

  bindDataChannel(remoteId, dc) {
    this.dataChannels.set(remoteId, dc);
    dc.onmessage = (ev) => {
      try {
        const data = JSON.parse(ev.data);
        if (data.t === 's') this.upsertPeer(remoteId, data);
        else if (data.t === 'ev') this.onGameEvent?.(data);
      } catch (_) {}
    };
    dc.onclose = () => {
      this.dataChannels.delete(remoteId);
    };
  }

  async setupWebRTC(remoteId, isInitiator) {
    if (this.rtcConnections.has(remoteId)) return;

    const pc = new RTCPeerConnection(ICE_SERVERS);
    this.rtcConnections.set(remoteId, pc);

    if (this.localVoiceStream) {
      this.localVoiceStream.getTracks().forEach((tr) => {
        pc.addTrack(tr, this.localVoiceStream);
      });
    }

    if (isInitiator) {
      // Unreliable UDP-подобный канал без повторных передач -> абсолютное отсутствие фризов
      const dc = pc.createDataChannel('astral_fast', {
        ordered: false,
        maxRetransmits: 0
      });
      this.bindDataChannel(remoteId, dc);
    } else {
      pc.ondatachannel = (ev) => {
        this.bindDataChannel(remoteId, ev.channel);
      };
    }

    pc.onicecandidate = (ev) => {
      if (ev.candidate) {
        this.publishRoom({ t: 'rtc_ice', target: remoteId, candidate: ev.candidate }, true);
      }
    };

    pc.ontrack = (ev) => {
      let audio = this.remoteAudios.get(remoteId);
      if (!audio) {
        audio = new Audio();
        audio.autoplay = true;
        audio.playsInline = true;
        this.remoteAudios.set(remoteId, audio);
      }
      audio.srcObject = ev.streams[0];
      audio.play().catch(() => {});
    };

    if (isInitiator) {
      try {
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        this.publishRoom({ t: 'rtc_offer', target: remoteId, sdp: pc.localDescription }, true);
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
      this.publishRoom({ t: 'rtc_answer', target: remoteId, sdp: pc.localDescription }, true);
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

  leaveArena() {
    if (this.roomId) {
      this.publishRoom({ t: 'leave' }, true);
      if (this.client && this.isConnected) {
        this.client.unsubscribe(ROOM_TOPIC_PREFIX + this.roomId);
      }
    }
    this.roomId = null;
    this.gameType = null;

    for (const peerId of Array.from(this.peersMap.keys())) {
      this.closePeerRtc(peerId);
    }
    this.peersMap.clear();

    if (this.localVoiceStream) {
      this.localVoiceStream.getTracks().forEach((tr) => tr.stop());
      this.localVoiceStream = null;
    }
    this.isMicMuted = true;
    this.onPeerCountChange?.(1);
  }

  disconnectAll() {
    this.leaveArena();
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
