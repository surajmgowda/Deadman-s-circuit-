/**
 * Deadman's Circuit v8.6 — Built-in WebRTC Mesh Voice Chat
 * Uses existing Supabase Realtime Broadcast channel for signaling (zero extra backend).
 * Supports 2–4 players with echo cancellation, mute toggle, and speaking detection.
 */

const ICE_SERVERS = [
  { urls: "stun:stun.l.google.com:19302" },
  { urls: "stun:stun1.l.google.com:19302" },
  { urls: "stun:stun2.l.google.com:19302" }
];

export class VoiceComms {
  constructor(sbRoom, callbacks = {}) {
    this.sbRoom = sbRoom;
    this.cb = callbacks; // { onStateChange, onError, onSpeakingChange }
    this.localStream = null;
    this.joined = false;
    this.muted = false;
    this.peers = new Map(); // peerId -> { pc, audioEl, pendingIce: [] }
    this.audioContainer = null;
    this._audioCtx = null;
    this._analyser = null;
    this._speakTimer = null;
    this._isSpeaking = false;
  }

  _ensureContainer() {
    if (!this.audioContainer && typeof document !== "undefined") {
      const div = document.createElement("div");
      div.id = "voice-audio-rack";
      div.style.display = "none";
      document.body.appendChild(div);
      this.audioContainer = div;
    }
  }

  _emitState() {
    if (this.cb.onStateChange) {
      this.cb.onStateChange({
        joined: this.joined,
        muted: this.muted,
        peerCount: this.peers.size,
        speaking: this._isSpeaking
      });
    }
  }

  async join() {
    if (this.joined) return true;
    if (!this.sbRoom.isConnected()) {
      this.cb.onError?.("Join a Supabase Live room first to use Voice Chat.");
      return false;
    }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      this.cb.onError?.("Microphone access is not supported in this browser (HTTPS required).");
      return false;
    }

    try {
      this.localStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true
        },
        video: false
      });
    } catch (err) {
      const msg = err?.name === "NotAllowedError"
        ? "Microphone permission denied. Allow mic access or use Quick Text Comms."
        : (err?.message || "Could not access microphone.");
      this.cb.onError?.(msg);
      return false;
    }

    this._ensureContainer();
    this.joined = true;
    this.muted = false;
    this._startSpeakingMonitor();
    this._emitState();

    // Announce voice presence to everyone in the room
    this.sbRoom.sendVoiceSignal({ kind: "voice_join" });
    return true;
  }

  leave() {
    if (!this.joined && this.peers.size === 0) return;
    if (this.joined && this.sbRoom.isConnected()) {
      this.sbRoom.sendVoiceSignal({ kind: "voice_leave" });
    }
    this.joined = false;
    this.muted = false;
    this._stopSpeakingMonitor();

    for (const peerId of Array.from(this.peers.keys())) {
      this._closePeer(peerId);
    }

    if (this.localStream) {
      this.localStream.getTracks().forEach(t => t.stop());
      this.localStream = null;
    }
    this._emitState();
  }

  toggleMute() {
    if (!this.joined || !this.localStream) return false;
    this.muted = !this.muted;
    this.localStream.getAudioTracks().forEach(t => {
      t.enabled = !this.muted;
    });
    if (this.muted) this._isSpeaking = false;
    this._emitState();
    return this.muted;
  }

  /**
   * Prune peers who left the Supabase room.
   */
  syncPlayers(players) {
    const activeIds = new Set(players.map(p => p.clientId));
    for (const peerId of Array.from(this.peers.keys())) {
      if (!activeIds.has(peerId)) {
        this._closePeer(peerId);
      }
    }
    this._emitState();
  }

  async handleSignal(payload) {
    if (!payload || !payload.from || payload.from === this.sbRoom.clientId) return;
    if (payload.to && payload.to !== this.sbRoom.clientId) return;

    const peerId = payload.from;
    const { kind } = payload;

    if (kind === "voice_leave") {
      this._closePeer(peerId);
      this._emitState();
      return;
    }

    if (!this.joined || !this.localStream) return;

    if (kind === "voice_join") {
      // Reply so the newcomer knows we are also in voice, and initiate if our ID is smaller
      this.sbRoom.sendVoiceSignal({ kind: "voice_hello", to: peerId });
      if (this.sbRoom.clientId < peerId) {
        await this._createOffer(peerId);
      }
      return;
    }

    if (kind === "voice_hello") {
      if (this.sbRoom.clientId < peerId && !this.peers.has(peerId)) {
        await this._createOffer(peerId);
      }
      return;
    }

    if (kind === "offer" && payload.sdp) {
      const entry = this._getOrCreatePeer(peerId);
      try {
        await entry.pc.setRemoteDescription(new RTCSessionDescription(payload.sdp));
        await this._flushPendingIce(entry);
        const answer = await entry.pc.createAnswer();
        await entry.pc.setLocalDescription(answer);
        this.sbRoom.sendVoiceSignal({
          kind: "answer",
          to: peerId,
          sdp: entry.pc.localDescription
        });
      } catch {
        // ignore negotiation race
      }
      return;
    }

    if (kind === "answer" && payload.sdp) {
      const entry = this.peers.get(peerId);
      if (!entry) return;
      try {
        if (entry.pc.signalingState === "have-local-offer") {
          await entry.pc.setRemoteDescription(new RTCSessionDescription(payload.sdp));
          await this._flushPendingIce(entry);
        }
      } catch {
        // ignore stale answer
      }
      return;
    }

    if (kind === "ice" && payload.candidate) {
      const entry = this._getOrCreatePeer(peerId);
      if (entry.pc.remoteDescription && entry.pc.remoteDescription.type) {
        entry.pc.addIceCandidate(new RTCIceCandidate(payload.candidate)).catch(() => {});
      } else {
        entry.pendingIce.push(payload.candidate);
      }
    }
  }

  _getOrCreatePeer(peerId) {
    if (this.peers.has(peerId)) return this.peers.get(peerId);

    const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
    const audioEl = document.createElement("audio");
    audioEl.autoplay = true;
    audioEl.playsInline = true;
    this._ensureContainer();
    this.audioContainer?.appendChild(audioEl);

    const entry = { pc, audioEl, pendingIce: [] };
    this.peers.set(peerId, entry);

    if (this.localStream) {
      this.localStream.getTracks().forEach(track => pc.addTrack(track, this.localStream));
    }

    pc.onicecandidate = (e) => {
      if (e.candidate) {
        this.sbRoom.sendVoiceSignal({
          kind: "ice",
          to: peerId,
          candidate: e.candidate
        });
      }
    };

    pc.ontrack = (e) => {
      if (e.streams && e.streams[0]) {
        audioEl.srcObject = e.streams[0];
        audioEl.play().catch(() => {});
      }
    };

    pc.onconnectionstatechange = () => {
      if (pc.connectionState === "failed" || pc.connectionState === "closed") {
        this._closePeer(peerId);
      }
      this._emitState();
    };

    this._emitState();
    return entry;
  }

  async _createOffer(peerId) {
    const entry = this._getOrCreatePeer(peerId);
    try {
      const offer = await entry.pc.createOffer();
      await entry.pc.setLocalDescription(offer);
      this.sbRoom.sendVoiceSignal({
        kind: "offer",
        to: peerId,
        sdp: entry.pc.localDescription
      });
    } catch {
      // ignore transient offer error
    }
  }

  async _flushPendingIce(entry) {
    while (entry.pendingIce.length > 0) {
      const c = entry.pendingIce.shift();
      await entry.pc.addIceCandidate(new RTCIceCandidate(c)).catch(() => {});
    }
  }

  _closePeer(peerId) {
    const entry = this.peers.get(peerId);
    if (!entry) return;
    try {
      entry.pc.onicecandidate = null;
      entry.pc.ontrack = null;
      entry.pc.onconnectionstatechange = null;
      entry.pc.close();
    } catch { /* ignore */ }
    if (entry.audioEl) {
      entry.audioEl.srcObject = null;
      entry.audioEl.remove();
    }
    this.peers.delete(peerId);
  }

  _startSpeakingMonitor() {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx || !this.localStream) return;
      this._audioCtx = new AudioCtx();
      const src = this._audioCtx.createMediaStreamSource(this.localStream);
      this._analyser = this._audioCtx.createAnalyser();
      this._analyser.fftSize = 256;
      src.connect(this._analyser);
      const data = new Uint8Array(this._analyser.frequencyBinCount);
      this._speakTimer = setInterval(() => {
        if (!this.joined || this.muted || !this._analyser) {
          if (this._isSpeaking) {
            this._isSpeaking = false;
            this._emitState();
          }
          return;
        }
        this._analyser.getByteFrequencyData(data);
        let sum = 0;
        for (let i = 0; i < data.length; i++) sum += data[i];
        const speaking = (sum / data.length) > 18;
        if (speaking !== this._isSpeaking) {
          this._isSpeaking = speaking;
          this._emitState();
        }
      }, 160);
    } catch {
      // speaking indicator is optional
    }
  }

  _stopSpeakingMonitor() {
    clearInterval(this._speakTimer);
    this._speakTimer = null;
    this._isSpeaking = false;
    if (this._audioCtx) {
      this._audioCtx.close().catch(() => {});
      this._audioCtx = null;
    }
    this._analyser = null;
  }
}
