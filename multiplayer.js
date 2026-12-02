import { fnv1a, mulberry32, shuffle, randomSeedCode } from "./rules.js";

/**
 * Locked Random Round-Robin Role Rotation Engine
 *
 * Strictly enforces:
 *  - Neither players nor the host can choose, swap, or override roles.
 *  - Roles are randomly assigned in a full-cycle bag rotation: every player in
 *    the squad (2–4) serves as Defuser exactly once per randomized cycle before
 *    anyone repeats as Defuser.
 *  - Across cycle boundaries, the first Defuser of the new cycle is never the
 *    last Defuser of the previous cycle (zero back-to-back Defuser).
 *  - Remaining players are randomly shuffled across expert1, expert2, expert3.
 */
export function buildShuffledCycle(playerIds, seedTag, lastDefuserId = null) {
  const uniqueIds = Array.from(new Set(playerIds)).sort();
  if (uniqueIds.length <= 1) return uniqueIds.slice();
  const rng = mulberry32(fnv1a(`CYCLE::${seedTag}::${uniqueIds.join(",")}`));
  const cycle = shuffle(rng, uniqueIds);
  if (lastDefuserId && cycle.length > 1 && cycle[0] === lastDefuserId) {
    const swapIdx = 1 + Math.floor(rng() * (cycle.length - 1));
    [cycle[0], cycle[swapIdx]] = [cycle[swapIdx], cycle[0]];
  }
  return cycle;
}

/**
 * Advances the locked rotation queue by one round and returns:
 *  { roles, defuserId, nextQueue, nextCyclePlayed }
 */
export function assignRoundRoles(playerIds, {
  seed = "DEMO01",
  roundNumber = 1,
  lastDefuserId = null,
  rotationQueue = [],
  cyclePlayed = [],
  moleMode = false,
  lastMoleId = null
} = {}) {
  const uniqueIds = Array.from(new Set(playerIds)).sort();
  if (uniqueIds.length === 0) return { roles: {}, defuserId: null, nextQueue: [], nextCyclePlayed: [] };
  if (uniqueIds.length === 1) return { roles: { [uniqueIds[0]]: "solo" }, defuserId: uniqueIds[0], nextQueue: [], nextCyclePlayed: [] };

  // Keep only active players still in the squad
  let queue = Array.isArray(rotationQueue)
    ? rotationQueue.filter(id => uniqueIds.includes(id))
    : [];
  let played = Array.isArray(cyclePlayed)
    ? cyclePlayed.filter(id => uniqueIds.includes(id))
    : [];

  // Refill with a freshly shuffled full-squad cycle when empty
  if (queue.length === 0) {
    queue = buildShuffledCycle(uniqueIds, `${seed}::R${roundNumber}`, lastDefuserId);
    played = [];
  } else {
    // Only weave truly newly joined players (neither queued nor already Defuser this cycle)
    const playedSet = new Set(played);
    const newlyJoined = uniqueIds.filter(id => !queue.includes(id) && !playedSet.has(id) && id !== lastDefuserId);
    if (newlyJoined.length > 0) {
      const joinRng = mulberry32(fnv1a(`JOIN::${seed}::R${roundNumber}::${newlyJoined.join(",")}`));
      for (const m of newlyJoined) {
        const pos = Math.floor(joinRng() * (queue.length + 1));
        queue.splice(pos, 0, m);
      }
    }
    // Guard against back-to-back Defuser if roster shrank
    if (lastDefuserId && queue.length > 1 && queue[0] === lastDefuserId) {
      const altIdx = queue.findIndex(id => id !== lastDefuserId);
      if (altIdx > 0) [queue[0], queue[altIdx]] = [queue[altIdx], queue[0]];
    }
  }

  const defuserId = queue[0];
  const nextQueue = queue.slice(1);
  const nextCyclePlayed = nextQueue.length === 0 ? [] : [...played, defuserId];

  // Randomly shuffle all remaining players across expert1, expert2, expert3
  const expRng = mulberry32(fnv1a(`EXPERTS::${seed}::R${roundNumber}::${defuserId}::${uniqueIds.join(",")}`));
  const others = shuffle(expRng, uniqueIds.filter(id => id !== defuserId));
  const roles = Object.freeze({
    [defuserId]: "defuser",
    ...Object.fromEntries(others.map((pid, idx) => [pid, `expert${idx + 1}`]))
  });

  // Secret Mole assignment (3-4P only, always an Expert, avoids back-to-back Mole)
  let moleId = null;
  if (moleMode && others.length >= 2) {
    const moleRng = mulberry32(fnv1a(`MOLE::${seed}::R${roundNumber}::${others.join(",")}`));
    let moleCandidates = others.filter(id => id !== lastMoleId);
    if (moleCandidates.length === 0) moleCandidates = others.slice();
    moleId = moleCandidates[Math.floor(moleRng() * moleCandidates.length)];
  }

  return { roles, defuserId, moleId, nextQueue, nextCyclePlayed };
}

/**
 * Voice Co-op Role Helper:
 * Given a squad roster (2–4 callsigns), baseSeed, and roundNumber, deterministically
 * steps through full randomized rotation cycles so every player gets Defuser once
 * per cycle with zero back-to-back repeats.
 */
export function computeVoiceCoopRoles(rosterNames, baseSeed, roundNumber, moleMode = false) {
  const clean = Array.from(new Set(
    rosterNames.map(s => String(s || "").trim().toUpperCase()).filter(Boolean)
  )).sort();
  if (clean.length <= 1) return { roles: {}, moleId: null, roundSeed: baseSeed, roster: clean };

  let lastDefuserId = null;
  let lastMoleId = null;
  let queue = [];
  let cyclePlayed = [];
  let roles = {};
  let moleId = null;
  const targetRound = Math.max(1, roundNumber);

  for (let r = 1; r <= targetRound; r++) {
    const step = assignRoundRoles(clean, {
      seed: baseSeed,
      roundNumber: r,
      lastDefuserId,
      rotationQueue: queue,
      cyclePlayed,
      moleMode,
      lastMoleId
    });
    roles = step.roles;
    lastDefuserId = step.defuserId;
    moleId = step.moleId;
    lastMoleId = step.moleId;
    queue = step.nextQueue;
    cyclePlayed = step.nextCyclePlayed;
  }

  // Derive a fresh per-round bomb seed deterministically from baseSeed + roundNumber
  const rRng = mulberry32(fnv1a(`VOICE_SEED::${baseSeed}::R${targetRound}`));
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let roundSeed = baseSeed;
  if (targetRound > 1) {
    roundSeed = "";
    for (let i = 0; i < 6; i++) roundSeed += chars[Math.floor(rRng() * chars.length)];
  }
  return { roles, moleId, roundSeed, roster: clean };
}

/**
 * Supabase Realtime Manager (Broadcast + Presence)
 * Features:
 *  - Deterministic host election (earliest joinedAt, tie-broken by clientId).
 *  - Locked random round-robin role rotation: neither players nor host can change roles.
 *  - Rotation queue & cycle history are synced across all clients so host migration
 *    preserves the exact rotation cycle without repeats.
 */
export class SupabaseRoom {
  constructor(callbacks = {}) {
    this.cb = callbacks;
    this.client = null;
    this.channel = null;
    this.roomCode = "";
    this.clientId = `op_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
    this.callsign = "OPERATOR";
    this.patchId = "op_eod";
    this.avatarData = "";
    this.stats = null;
    this.joinedAt = 0;
    this.players = []; // [{ clientId, callsign, patchId, joinedAt }]
    this.isHost = false;
    this.roundNumber = 0;
    this.lastDefuserId = null;
    this.rotationQueue = [];
    this.cyclePlayed = [];
    this.activeRoundId = null;
    this.currentRoles = Object.freeze({});
    this.lobbyDifficulty = "veteran";
    this.lobbyMoleMode = false;
    this.lastMoleId = null;
    this._defuserOfflineNotified = false;
    this._connected = false;
    this._syncTimer = null;
  }

  isConnected() {
    return this._connected && !!this.channel;
  }

  async updatePresence({ callsign, patchId, avatarData = "", stats = null } = {}) {
    if (callsign) this.callsign = String(callsign).trim().slice(0, 16);
    if (patchId) this.patchId = patchId;
    if (typeof avatarData === "string") {
      this.avatarData = avatarData.length <= 28000 ? avatarData : "";
    }
    if (stats) this.stats = stats;
    if (!this.isConnected()) return;
    try {
      await this.channel.track({
        clientId: this.clientId,
        callsign: this.callsign,
        patchId: this.patchId,
        avatarData: this.avatarData,
        stats: this.stats,
        joinedAt: this.joinedAt || Date.now()
      });
    } catch {
      // ignore transient presence update errors
    }
  }

  async connect({ url, anonKey, roomCode, callsign, patchId, avatarData = "", stats = null }) {
    if (!window.supabase || !window.supabase.createClient) {
      throw new Error("Supabase SDK failed to load. Check internet connection.");
    }
    if (!url || !anonKey) {
      throw new Error("Enter a valid Supabase Project URL and Publishable/Anon Key.");
    }

    await this.disconnect();

    this.callsign = (callsign || "OPERATOR").trim().slice(0, 16);
    this.patchId = patchId || "op_eod";
    this.avatarData = (typeof avatarData === "string" && avatarData.length <= 28000) ? avatarData : "";
    this.stats = stats || null;
    this.joinedAt = Date.now();
    this.roomCode = (roomCode || randomSeedCode(5)).trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (!this.roomCode) this.roomCode = randomSeedCode(5);

    this.client = window.supabase.createClient(url.trim(), anonKey.trim(), {
      realtime: { params: { eventsPerSecond: 10 } }
    });

    const channelName = `deadmans-circuit-v8:${this.roomCode}`;
    this.channel = this.client.channel(channelName, {
      config: {
        broadcast: { self: true },
        presence: { key: this.clientId }
      }
    });

    this.channel
      .on("presence", { event: "sync" }, () => this._handlePresenceSync())
      .on("broadcast", { event: "ROUND_START" }, ({ payload }) => this._onRoundStart(payload))
      .on("broadcast", { event: "GAME_EVENT" }, ({ payload }) => this._onGameEvent(payload))
      .on("broadcast", { event: "REQUEST_SYNC" }, ({ payload }) => this._onRequestSync(payload))
      .on("broadcast", { event: "STATE_SYNC" }, ({ payload }) => this._onStateSync(payload))
      .on("broadcast", { event: "LOBBY_SETTINGS" }, ({ payload }) => this._onLobbySettings(payload))
      .on("broadcast", { event: "VOICE_SIGNAL" }, ({ payload }) => this._onVoiceSignal(payload))
      .on("broadcast", { event: "CHAT_MSG" }, ({ payload }) => this._onChatMsg(payload));

    return new Promise((resolve, reject) => {
      let settled = false;
      const timeout = setTimeout(() => {
        if (!settled) {
          settled = true;
          reject(new Error("Connection timed out. Verify Supabase URL & Key."));
        }
      }, 10000);

      this.channel.subscribe(async (status) => {
        if (status === "SUBSCRIBED" && !settled) {
          settled = true;
          clearTimeout(timeout);
          this._connected = true;
          await this.channel.track({
            clientId: this.clientId,
            callsign: this.callsign,
            patchId: this.patchId,
            avatarData: this.avatarData,
            stats: this.stats,
            joinedAt: this.joinedAt
          });
          this.send("REQUEST_SYNC", { from: this.clientId });
          resolve({ roomCode: this.roomCode, clientId: this.clientId });
        } else if ((status === "CHANNEL_ERROR" || status === "TIMED_OUT") && !settled) {
          settled = true;
          clearTimeout(timeout);
          reject(new Error(`Supabase channel error: ${status}`));
        }
      });
    });
  }

  async disconnect() {
    this._connected = false;
    clearTimeout(this._syncTimer);
    if (this.channel) {
      try {
        await this.channel.unsubscribe();
        if (this.client) this.client.removeChannel(this.channel);
      } catch {
        // ignore cleanup errors
      }
      this.channel = null;
    }
    this.players = [];
    this.isHost = false;
    this.roundNumber = 0;
    this.lastDefuserId = null;
    this.rotationQueue = [];
    this.cyclePlayed = [];
    this.activeRoundId = null;
    this.currentRoles = Object.freeze({});
    this.lobbyDifficulty = "veteran";
    this.lobbyMoleMode = false;
    this.lastMoleId = null;
    this._defuserOfflineNotified = false;
  }

  _handlePresenceSync() {
    if (!this.channel) return;
    const state = this.channel.presenceState();
    const list = [];
    Object.keys(state).forEach(key => {
      const entries = state[key];
      if (entries && entries.length > 0) {
        const p = entries[entries.length - 1];
        list.push({
          clientId: p.clientId || key,
          callsign: p.callsign || "OPERATOR",
          patchId: p.patchId || "op_eod",
          avatarData: p.avatarData || "",
          stats: p.stats || null,
          joinedAt: p.joinedAt || 0
        });
      }
    });
    // Deterministic host election: sort by joinedAt then clientId
    list.sort((a, b) => (a.joinedAt - b.joinedAt) || a.clientId.localeCompare(b.clientId));
    this.players = list.slice(0, 4);
    this.isHost = this.players.length > 0 && this.players[0].clientId === this.clientId;
    if (this.cb.onPlayersChange) {
      this.cb.onPlayersChange(this.players, this.isHost);
    }

    // Detect if the assigned Defuser disconnected mid-round
    if (this.activeRoundId && this.currentRoles) {
      const defuserId = Object.keys(this.currentRoles).find(id => this.currentRoles[id] === "defuser");
      if (defuserId) {
        const defuserPresent = this.players.some(p => p.clientId === defuserId);
        if (!defuserPresent && !this._defuserOfflineNotified) {
          this._defuserOfflineNotified = true;
          if (this.cb.onDefuserDisconnect) this.cb.onDefuserDisconnect(true);
        } else if (defuserPresent && this._defuserOfflineNotified) {
          this._defuserOfflineNotified = false;
          if (this.cb.onDefuserDisconnect) this.cb.onDefuserDisconnect(false);
        }
      }
    }
  }

  send(event, payload) {
    if (!this.channel || !this._connected) return;
    this.channel.send({ type: "broadcast", event, payload }).catch(() => {});
  }

  sendVoiceSignal(signal) {
    if (!this._connected) return;
    this.send("VOICE_SIGNAL", { from: this.clientId, ...signal });
  }

  _onVoiceSignal(payload) {
    if (!payload || payload.from === this.clientId) return;
    if (this.cb.onVoiceSignal) this.cb.onVoiceSignal(payload);
  }

  sendChatMessage(text) {
    const clean = String(text || "").trim().slice(0, 140);
    if (!clean || !this._connected) return;
    this.send("CHAT_MSG", {
      id: `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      from: this.clientId,
      callsign: this.callsign,
      text: clean,
      ts: Date.now()
    });
  }

  _onChatMsg(payload) {
    if (!payload || !payload.text) return;
    if (this.cb.onChatMessage) this.cb.onChatMessage(payload);
  }

  hostSyncLobbySettings({ difficulty, moleMode } = {}) {
    if (!this.isHost || !this._connected) return;
    if (difficulty) this.lobbyDifficulty = difficulty;
    if (typeof moleMode === "boolean") this.lobbyMoleMode = moleMode;
    this.send("LOBBY_SETTINGS", {
      difficulty: this.lobbyDifficulty,
      moleMode: this.lobbyMoleMode
    });
  }

  _onLobbySettings(payload) {
    if (!payload) return;
    if (payload.difficulty) this.lobbyDifficulty = payload.difficulty;
    if (typeof payload.moleMode === "boolean") this.lobbyMoleMode = payload.moleMode;
    if (this.cb.onLobbySettings) this.cb.onLobbySettings(payload);
  }

  clearActiveRound() {
    this.activeRoundId = null;
    this._defuserOfflineNotified = false;
  }

  /**
   * Host launches a new round with fresh random seed & locked automatic role rotation.
   * Roles cannot be chosen or overridden by the host or any player.
   */
  hostStartRound(difficulty = "veteran", moleMode = false) {
    if (!this.isHost || !this._connected) return;
    if (this.players.length < 2) {
      if (this.cb.onError) this.cb.onError("Need at least 2 players in room to start Live Multiplayer.");
      return;
    }
    const activeMoleMode = Boolean(moleMode) && this.players.length >= 3;
    const nextRound = this.roundNumber + 1;
    const seed = randomSeedCode(6);
    const ids = this.players.map(p => p.clientId);

    const { roles, defuserId, moleId, nextQueue, nextCyclePlayed } = assignRoundRoles(ids, {
      seed: `${this.roomCode}_${seed}`,
      roundNumber: nextRound,
      lastDefuserId: this.lastDefuserId,
      rotationQueue: this.rotationQueue,
      cyclePlayed: this.cyclePlayed,
      moleMode: activeMoleMode,
      lastMoleId: this.lastMoleId
    });

    const roundId = `R${nextRound}_${seed}_${Date.now().toString(36)}`;
    const payload = {
      roundId,
      roundNumber: nextRound,
      seed,
      difficulty,
      moleMode: activeMoleMode,
      moleId,
      roles,
      totalPlayers: ids.length,
      playerNames: Object.fromEntries(this.players.map(p => [p.clientId, p.callsign])),
      lastDefuserId: defuserId,
      lastMoleId: moleId,
      rotationQueue: nextQueue,
      cyclePlayed: nextCyclePlayed
    };
    this.send("ROUND_START", payload);
  }

  _onRoundStart(payload) {
    if (!payload || !payload.roundId) return;
    if (payload.roundId === this.activeRoundId) return; // guard duplicate delivery
    this.activeRoundId = payload.roundId;
    this._defuserOfflineNotified = false;
    this.roundNumber = payload.roundNumber || (this.roundNumber + 1);
    this.lastDefuserId = payload.lastDefuserId || this.lastDefuserId;
    if (payload.lastMoleId) this.lastMoleId = payload.lastMoleId;
    this.rotationQueue = Array.isArray(payload.rotationQueue) ? payload.rotationQueue.slice() : [];
    this.cyclePlayed = Array.isArray(payload.cyclePlayed) ? payload.cyclePlayed.slice() : [];
    this.currentRoles = Object.freeze({ ...(payload.roles || {}) });
    if (this.cb.onRoundStart) this.cb.onRoundStart(payload);
  }

  broadcastGameEvent(type, data = {}) {
    if (!this.activeRoundId) return;
    this.send("GAME_EVENT", {
      roundId: this.activeRoundId,
      from: this.clientId,
      type,
      data
    });
  }

  _onGameEvent(payload) {
    if (!payload || payload.roundId !== this.activeRoundId) return;
    if (this.cb.onGameEvent) this.cb.onGameEvent(payload);
  }

  _onRequestSync(payload) {
    if (!this.isHost) return;
    if (payload && payload.from === this.clientId) return;
    // Always share current lobby difficulty with newly joined players
    this.send("LOBBY_SETTINGS", { difficulty: this.lobbyDifficulty, moleMode: this.lobbyMoleMode });
    if (!this.activeRoundId) return;
    if (this.cb.getSyncSnapshot) {
      const snap = this.cb.getSyncSnapshot();
      if (snap) {
        this.send("STATE_SYNC", {
          target: payload.from,
          lastDefuserId: this.lastDefuserId,
          rotationQueue: this.rotationQueue,
          cyclePlayed: this.cyclePlayed,
          ...snap
        });
      }
    }
  }

  _onStateSync(payload) {
    if (!payload || (payload.target && payload.target !== this.clientId)) return;
    if (this.activeRoundId) return; // already in round
    this.activeRoundId = payload.roundId || this.activeRoundId;
    this.roundNumber = payload.roundNumber || this.roundNumber;
    this.lastDefuserId = payload.lastDefuserId || this.lastDefuserId;
    if (payload.lastMoleId) this.lastMoleId = payload.lastMoleId;
    this.rotationQueue = Array.isArray(payload.rotationQueue) ? payload.rotationQueue.slice() : [];
    this.cyclePlayed = Array.isArray(payload.cyclePlayed) ? payload.cyclePlayed.slice() : [];
    this.currentRoles = Object.freeze({ ...(payload.roles || {}) });
    if (this.cb.onStateSync) this.cb.onStateSync(payload);
  }
}
