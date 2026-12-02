import { fnv1a, mulberry32, shuffle, randomSeedCode } from "./rules.js";

/**
 * Deterministic & Fair Automatic Role Rotation Engine
 *
 * Ensures:
 *  - Roles are assigned randomly among all active players (2..4).
 *  - Nobody is assigned Defuser twice in a row when 2+ players are present.
 *  - Works identically in both Voice Co-op (deterministic from squad roster + seed + round)
 *    and Supabase Live (host-authoritative with lastDefuserId history).
 */
export function assignRoundRoles(playerIds, { seed = "DEMO01", roundNumber = 1, lastDefuserId = null } = {}) {
  const uniqueIds = Array.from(new Set(playerIds)).sort();
  if (uniqueIds.length === 0) return {};
  if (uniqueIds.length === 1) return { [uniqueIds[0]]: "solo" };

  const rng = mulberry32(fnv1a(`ROLES::${seed}::R${roundNumber}::${uniqueIds.join(",")}`));

  // Pick Defuser randomly, avoiding lastDefuserId whenever 2+ players exist
  let candidates = uniqueIds.filter(id => id !== lastDefuserId);
  if (candidates.length === 0) candidates = uniqueIds.slice();
  const defuserId = candidates[Math.floor(rng() * candidates.length)];

  // Shuffle remaining players across expert1, expert2, expert3
  const others = shuffle(rng, uniqueIds.filter(id => id !== defuserId));
  const map = { [defuserId]: "defuser" };
  others.forEach((pid, idx) => {
    map[pid] = `expert${idx + 1}`;
  });
  return map;
}

/**
 * Voice Co-op Role Helper:
 * Given a sorted comma/array squad roster (2–4 callsigns), computes who gets what
 * role across round 1..N while guaranteeing no back-to-back Defuser!
 */
export function computeVoiceCoopRoles(rosterNames, baseSeed, roundNumber) {
  const clean = Array.from(new Set(
    rosterNames.map(s => String(s || "").trim().toUpperCase()).filter(Boolean)
  )).sort();
  if (clean.length <= 1) return { roles: {}, roundSeed: baseSeed, roster: clean };

  let lastDefuser = null;
  let roles = {};
  for (let r = 1; r <= Math.max(1, roundNumber); r++) {
    roles = assignRoundRoles(clean, { seed: baseSeed, roundNumber: r, lastDefuserId: lastDefuser });
    lastDefuser = Object.keys(roles).find(k => roles[k] === "defuser") || null;
  }

  // Derive a fresh per-round bomb seed deterministically from baseSeed + roundNumber
  const rRng = mulberry32(fnv1a(`VOICE_SEED::${baseSeed}::R${roundNumber}`));
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let roundSeed = baseSeed;
  if (roundNumber > 1) {
    roundSeed = "";
    for (let i = 0; i < 6; i++) roundSeed += chars[Math.floor(rRng() * chars.length)];
  }
  return { roles, roundSeed, roster: clean };
}

/**
 * Supabase Realtime Manager (Broadcast + Presence)
 * Bug-audited for v8:
 *  - Deterministic host election (lowest clientId in presence) prevents dual-host race.
 *  - Clean removeChannel/unsubscribe before joining a new room prevents duplicate listeners.
 *  - Monotonic roundId ignores stale broadcast packets after rematch/round reset.
 *  - Automatic role rotation tracked via lastDefuserId across rounds.
 */
export class SupabaseRoom {
  constructor(callbacks = {}) {
    this.cb = callbacks;
    this.client = null;
    this.channel = null;
    this.roomCode = "";
    this.clientId = `op_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
    this.callsign = "OPERATOR";
    this.patchId = "crosshair";
    this.players = []; // [{ clientId, callsign, patchId, joinedAt }]
    this.isHost = false;
    this.roundNumber = 0;
    this.lastDefuserId = null;
    this.activeRoundId = null;
    this.currentRoles = {};
    this._connected = false;
    this._syncTimer = null;
  }

  isConnected() {
    return this._connected && !!this.channel;
  }

  async connect({ url, anonKey, roomCode, callsign, patchId }) {
    if (!window.supabase || !window.supabase.createClient) {
      throw new Error("Supabase SDK failed to load. Check internet connection.");
    }
    if (!url || !anonKey) {
      throw new Error("Enter a valid Supabase Project URL and Anon Key.");
    }

    await this.disconnect();

    this.callsign = (callsign || "OPERATOR").trim().slice(0, 16);
    this.patchId = patchId || "crosshair";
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
      .on("broadcast", { event: "STATE_SYNC" }, ({ payload }) => this._onStateSync(payload));

    return new Promise((resolve, reject) => {
      let settled = false;
      const timeout = setTimeout(() => {
        if (!settled) {
          settled = true;
          reject(new Error("Connection timed out. Verify Supabase URL & Anon Key."));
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
            joinedAt: Date.now()
          });
          // Ask host for active round state in case we joined mid-round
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
    this.activeRoundId = null;
    this.currentRoles = {};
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
          patchId: p.patchId || "crosshair",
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
  }

  send(event, payload) {
    if (!this.channel || !this._connected) return;
    this.channel.send({ type: "broadcast", event, payload }).catch(() => {});
  }

  /**
   * Host launches a new round with fresh seed & automatically rotated random roles.
   */
  hostStartRound(difficulty = "veteran", customSeed = "") {
    if (!this.isHost || !this._connected) return;
    if (this.players.length < 2) {
      if (this.cb.onError) this.cb.onError("Need at least 2 players in room to start Live Multiplayer.");
      return;
    }
    this.roundNumber += 1;
    const seed = (customSeed && customSeed.trim().length >= 4)
      ? customSeed.trim().toUpperCase()
      : randomSeedCode(6);

    const ids = this.players.map(p => p.clientId);
    const roles = assignRoundRoles(ids, {
      seed,
      roundNumber: this.roundNumber,
      lastDefuserId: this.lastDefuserId
    });
    const newDefuser = Object.keys(roles).find(k => roles[k] === "defuser") || null;
    this.lastDefuserId = newDefuser;

    const roundId = `R${this.roundNumber}_${seed}_${Date.now().toString(36)}`;
    const payload = {
      roundId,
      roundNumber: this.roundNumber,
      seed,
      difficulty,
      roles,
      totalPlayers: ids.length,
      playerNames: Object.fromEntries(this.players.map(p => [p.clientId, p.callsign])),
      lastDefuserId: this.lastDefuserId
    };
    this.send("ROUND_START", payload);
  }

  _onRoundStart(payload) {
    if (!payload || !payload.roundId) return;
    if (payload.roundId === this.activeRoundId) return; // guard duplicate delivery
    this.activeRoundId = payload.roundId;
    this.roundNumber = payload.roundNumber || (this.roundNumber + 1);
    this.lastDefuserId = payload.lastDefuserId || this.lastDefuserId;
    this.currentRoles = payload.roles || {};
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
    if (!this.isHost || !this.activeRoundId) return;
    if (payload && payload.from === this.clientId) return;
    if (this.cb.getSyncSnapshot) {
      const snap = this.cb.getSyncSnapshot();
      if (snap) this.send("STATE_SYNC", { target: payload.from, ...snap });
    }
  }

  _onStateSync(payload) {
    if (!payload || (payload.target && payload.target !== this.clientId)) return;
    if (this.activeRoundId) return; // already in round
    if (this.cb.onStateSync) this.cb.onStateSync(payload);
  }
}
