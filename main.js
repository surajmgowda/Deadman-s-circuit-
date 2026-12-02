import { SUPABASE_CONFIG, DIFFICULTIES, CONFIG_STORAGE_KEY } from "./config.js";
import { SFX } from "./audio.js";
import {
  generateRuleBook,
  generateBombInstance,
  randomSeedCode,
  solveWiresIndex,
  solveButtonAction,
  solveKeypadOrder,
  solveSimonExpectedColor,
  solveRadioFreqIndex,
  solveVentAnswer,
  RADIO_FREQS,
  SIMON_COLORS
} from "./rules.js";
import {
  PATCHES,
  MEDALS,
  loadProfile,
  saveProfile,
  getRankInfo,
  getCompactStats,
  recordMissionResult,
  renderAvatarHtml,
  compressAvatarFile
} from "./profile.js";
import { BookManual } from "./book.js";
import { SupabaseRoom, computeVoiceCoopRoles } from "./multiplayer.js";
import { VoiceComms } from "./comms.js";
import { BombScene3D, getLogicalPointer } from "./scene3d.js";

// ===========================================================================
// AUTOMATIC LANDSCAPE-BY-DEFAULT ENGINE (No rotation toggle button)
// ===========================================================================
const viewportRoot = document.getElementById("viewport-root");
let scene3d = null;

function applyAutoLandscape() {
  const pw = window.innerWidth;
  const ph = window.innerHeight;
  const portrait = ph > pw;
  if (portrait) {
    viewportRoot.classList.add("is-rotated");
    viewportRoot.style.width = `${ph}px`;
    viewportRoot.style.height = `${pw}px`;
  } else {
    viewportRoot.classList.remove("is-rotated");
    viewportRoot.style.width = `${pw}px`;
    viewportRoot.style.height = `${ph}px`;
  }
  if (scene3d) scene3d.resize();
}

window.addEventListener("resize", applyAutoLandscape);
window.addEventListener("orientationchange", () => setTimeout(applyAutoLandscape, 120));

// Silent orientation lock attempt on first touch gesture (supported on Android Chrome/PWA)
let orientationLockTried = false;
window.addEventListener("pointerdown", () => {
  if (orientationLockTried) return;
  orientationLockTried = true;
  if (screen.orientation && typeof screen.orientation.lock === "function") {
    screen.orientation.lock("landscape").catch(() => {});
  }
}, { passive: true });

// ===========================================================================
// PWA SERVICE WORKER & INSTALL PROMPT
// ===========================================================================
let deferredInstallPrompt = null;
const installBtn = document.getElementById("pwa-install-btn");

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  });
}

window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  deferredInstallPrompt = e;
  installBtn.classList.remove("hidden");
});

window.addEventListener("appinstalled", () => {
  deferredInstallPrompt = null;
  installBtn.classList.add("hidden");
  showToast("Deadman's Circuit installed as app!");
});

installBtn.addEventListener("click", async () => {
  if (!deferredInstallPrompt) return;
  deferredInstallPrompt.prompt();
  await deferredInstallPrompt.userChoice;
  deferredInstallPrompt = null;
  installBtn.classList.add("hidden");
});

// ===========================================================================
// APPLICATION STATE
// ===========================================================================
let profile = loadProfile();
let activeTab = "solo"; // "solo" | "voice" | "live"
let selectedDiff = "veteran";
let selectedMoleMode = false;

// Active Round State
let gameState = {
  active: false,
  mode: "solo",       // "solo" | "voice" | "live"
  role: "solo",       // "solo" | "defuser" | "expert1" | "expert2" | "expert3"
  totalPlayers: 1,
  roundNumber: 1,
  baseSeed: "",
  seed: "",
  difficulty: "veteran",
  ruleBook: null,
  bomb: null,
  timeLeft: 255,
  strikes: 0,
  maxStrikes: 3,
  lastTickSec: -1,
  // Thermal Vent state
  ventEnabled: false,
  ventCooldown: 20,
  ventActive: false,
  ventTimer: 0,
  ventPrompt: "VENT",
  // Nightmare Blackout state
  blackoutTimer: 40,
  blackoutRemaining: 0,
  // Voice Co-op squad persistence
  voiceRoster: [],
  voiceMyName: ""
};

let tickInterval = null;

// ===========================================================================
// DOM REFERENCES
// ===========================================================================
const $ = (id) => document.getElementById(id);

const ui = {
  lobbyOverlay: $("lobby-overlay"),
  hudLayer: $("hud-layer"),
  expertLayer: $("expert-layer"),
  manualDrawer: $("manual-drawer"),
  blackoutOverlay: $("blackout-overlay"),
  toast: $("toast-msg"),
  hoverPill: $("hover-pill"),

  // Topbar / Lobby profile pill
  profileBtn: $("profile-open-btn"),
  profileChipPatch: $("chip-patch"),
  profileChipName: $("chip-name"),
  profileChipRank: $("chip-rank"),
  muteBtn: $("mute-btn"),

  // Lobby tabs & difficulty
  tabBtns: document.querySelectorAll(".tab-btn"),
  tabPanels: {
    solo: $("panel-solo"),
    voice: $("panel-voice"),
    live: $("panel-live")
  },
  diffBtns: document.querySelectorAll(".diff-btn"),
  diffDesc: $("diff-desc"),
  diffSpecGrid: $("diff-spec-grid"),
  protoBtns: document.querySelectorAll(".proto-btn"),
  briefingOpenBtn: $("briefing-open-btn"),
  briefingModal: $("briefing-modal"),
  briefingCloseBtn: $("briefing-close-btn"),
  hudAccuseBtn: $("hud-accuse-btn"),
  accuseModal: $("accuse-modal"),
  accuseCloseBtn: $("accuse-close-btn"),
  accuseList: $("accuse-list"),

  // Solo controls
  soloStartBtn: $("solo-start-btn"),

  // Voice Co-op controls (with Automated Random Role Rotation!)
  voiceRosterInput: $("voice-roster"),
  voiceMyNameSelect: $("voice-my-name"),
  voiceSeed: $("voice-seed"),
  voiceRandSeed: $("voice-rand-seed"),
  voiceRoundNum: $("voice-round-num"),
  voiceRolePreview: $("voice-role-preview"),
  voiceStartBtn: $("voice-start-btn"),

  // Supabase Live controls
  sbUrl: $("sb-url"),
  sbKey: $("sb-key"),
  sbRoomCode: $("sb-room-code"),
  sbConnectBtn: $("sb-connect-btn"),
  sbDisconnectBtn: $("sb-disconnect-btn"),
  sbCopyInviteBtn: $("sb-copy-invite-btn"),
  sbStatus: $("sb-status"),
  sbPlayersList: $("sb-players-list"),
  sbStartBtn: $("sb-start-btn"),

  // In-game Defuser/Solo HUD
  hudRoleBadge: $("hud-role-badge"),
  hudRevBadge: $("hud-rev-badge"),
  hudTimer: $("hud-timer"),
  hudStrikes: $("hud-strikes"),
  hudSolved: $("hud-solved"),
  hudVentWarn: $("hud-vent-warn"),
  hudManualBtn: $("hud-manual-btn"),
  hudAbortBtn: $("hud-abort-btn"),
  faceDockBtns: document.querySelectorAll(".face-btn"),

  // Expert HUD
  expRoleBadge: $("exp-role-badge"),
  expRevBadge: $("exp-rev-badge"),
  expStrikes: $("exp-strikes"),
  expSolved: $("exp-solved"),
  expSquadInfo: $("exp-squad-info"),
  expAbortBtn: $("exp-abort-btn"),

  // Modals
  profileModal: $("profile-modal"),
  profileCloseBtn: $("profile-close-btn"),
  profCallsignInput: $("prof-callsign-input"),
  profSaveBtn: $("prof-save-btn"),
  profRankTitle: $("prof-rank-title"),
  profXpText: $("prof-xp-text"),
  profXpBar: $("prof-xp-bar"),
  profStatsGrid: $("prof-stats-grid"),
  profPatchGrid: $("prof-patch-grid"),
  profMedalsGrid: $("prof-medals-grid"),
  profHistoryList: $("prof-history-list"),
  profAvatarPreview: $("prof-avatar-preview"),
  profAvatarFile: $("prof-avatar-file"),
  profAvatarUploadBtn: $("prof-avatar-upload-btn"),
  profAvatarClearBtn: $("prof-avatar-clear-btn"),
  sbEditProfileBtn: $("sb-edit-profile-btn"),
  sbCommsBar: $("sb-comms-bar"),
  lobbyVoiceBtn: $("lobby-voice-btn"),
  lobbyMuteBtn: $("lobby-mute-btn"),
  lobbyCommsBtn: $("lobby-comms-btn"),
  lobbyUnreadDot: $("lobby-unread-dot"),
  hudVoiceBtn: $("hud-voice-btn"),
  hudCommsBtn: $("hud-comms-btn"),
  hudUnreadDot: $("hud-unread-dot"),
  expVoiceBtn: $("exp-voice-btn"),
  expCommsBtn: $("exp-comms-btn"),
  expUnreadDot: $("exp-unread-dot"),
  commsDrawer: $("comms-drawer"),
  commsCloseBtn: $("comms-close-btn"),
  commsVoiceToggle: $("comms-voice-toggle"),
  commsMuteToggle: $("comms-mute-toggle"),
  commsVoiceStatus: $("comms-voice-status"),
  commsFeed: $("comms-feed"),
  commsInput: $("comms-input"),
  commsSendBtn: $("comms-send-btn"),

  setupModal: $("setup-modal"),
  setupSkipBtn: $("setup-skip-btn"),
  setupCallsignInput: $("setup-callsign-input"),
  setupAvatarPreview: $("setup-avatar-preview"),
  setupAvatarFile: $("setup-avatar-file"),
  setupAvatarUploadBtn: $("setup-avatar-upload-btn"),
  setupAvatarClearBtn: $("setup-avatar-clear-btn"),
  setupPatchGrid: $("setup-patch-grid"),
  setupConfirmBtn: $("setup-confirm-btn"),

  debriefModal: $("debrief-modal"),
  debriefBanner: $("debrief-banner"),
  debriefReason: $("debrief-reason"),
  debriefStats: $("debrief-stats"),
  debriefRewards: $("debrief-rewards"),
  debriefNextRoundBtn: $("debrief-next-round-btn"),
  debriefLobbyBtn: $("debrief-lobby-btn"),

  roleRevealOverlay: $("role-reveal-overlay"),
  roleRevealTitle: $("role-reveal-title"),
  roleRevealSub: $("role-reveal-sub"),
  roleRevealSquad: $("role-reveal-squad")
};

// ===========================================================================
// INITIALIZE 3D SCENE & BOOK MANUALS
// ===========================================================================
const soloBook = new BookManual($("solo-book-mount"), {
  isDrawer: true,
  onClose: () => toggleManualDrawer(false)
});
const expertBook = new BookManual($("expert-book-mount"), {
  isDrawer: false
});

scene3d = new BombScene3D($("game-canvas"), viewportRoot, {
  onHover: (label) => {
    if (label && gameState.active) {
      ui.hoverPill.textContent = label;
      ui.hoverPill.classList.remove("hidden");
    } else {
      ui.hoverPill.classList.add("hidden");
    }
  },
  onInteract: (userData) => handle3DInteract(userData),
  onButtonDown: () => {
    if (!gameState.active || gameState.bomb.modules.button.solved) return;
    SFX.buttonDown();
  },
  onButtonUp: (heldMs) => handleButtonRelease(heldMs),
  onSimonFlash: (col) => {
    if (gameState.active && gameState.role !== "expert1" && gameState.role !== "expert2" && gameState.role !== "expert3") {
      SFX.simonTone(SIMON_COLORS.indexOf(col));
    }
  }
});

// Load a live showcase bomb in the background lobby immediately
function loadLobbyShowcase() {
  const demoSeed = "MK8001";
  const rb = generateRuleBook(demoSeed, "veteran");
  const bomb = generateBombInstance(demoSeed, "veteran", rb);
  scene3d.loadBomb(bomb, "lobby");
}

// ===========================================================================
// TOAST & UI HELPERS
// ===========================================================================
let toastTimer = null;
function showToast(msg, isError = false) {
  ui.toast.textContent = msg;
  ui.toast.classList.toggle("error", isError);
  ui.toast.classList.remove("hidden");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => ui.toast.classList.add("hidden"), 3200);
}

function formatClock(sec) {
  const clamped = Math.max(0, Math.ceil(sec));
  const m = Math.floor(clamped / 60);
  const s = clamped % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

function toggleManualDrawer(forceState = null) {
  if (gameState.role !== "solo") return;
  const open = forceState === null ? ui.manualDrawer.classList.contains("hidden") : forceState;
  ui.manualDrawer.classList.toggle("hidden", !open);
  SFX.pageFlip();
}

function renderDifficultySpecs(diffId) {
  const d = DIFFICULTIES[diffId] || DIFFICULTIES.veteran;
  if (ui.diffDesc) ui.diffDesc.textContent = d.desc;
  if (!ui.diffSpecGrid) return;
  const ventVal = d.hasThermalVent ? `${d.ventIntervalSec}s` : "Off";
  const hazardVal = d.blackouts ? "Blackouts" : (d.strikeRate[2] > 1.35 ? `${d.strikeRate[2]}× Speed` : "Normal");
  ui.diffSpecGrid.innerHTML = `
    <div class="spec-pill"><span>⏱ Timer</span><strong>${formatClock(d.timeSec)}</strong></div>
    <div class="spec-pill ${d.maxStrikes <= 2 ? "warn" : ""}"><span>✕ Strikes</span><strong>${d.maxStrikes} Max</strong></div>
    <div class="spec-pill"><span>🧩 Modules</span><strong>${d.modulesCount}</strong></div>
    <div class="spec-pill ${d.hasThermalVent ? "warn" : ""}"><span>🔥 Vent</span><strong>${ventVal}</strong></div>
    <div class="spec-pill ${d.blackouts ? "warn" : ""}"><span>⚡ Hazard</span><strong>${hazardVal}</strong></div>
    <div class="spec-pill gold"><span>★ Win XP</span><strong>+${d.xpWin}</strong></div>
  `;
}

function renderProtocolUI() {
  ui.protoBtns?.forEach(b => b.classList.toggle("active", (b.dataset.mole === "true") === selectedMoleMode));
}

function showRoleRevealBanner(role, roundNumber, squadRoles, playerNames = null, { moleMode = false, isMole = false } = {}) {
  const isDefuser = role === "defuser" || role === "solo";
  ui.roleRevealTitle.textContent =
    isMole ? "🕵️ YOU ARE THE MOLE" :
    role === "solo" ? "SOLO OPERATOR" :
    role === "defuser" ? "YOU ARE THE DEFUSER" :
    `YOU ARE ${role.toUpperCase()}`;
  ui.roleRevealTitle.className = `reveal-title ${isMole ? "mole-col" : (isDefuser ? "defuser-col" : "expert-col")}`;
  ui.roleRevealSub.textContent =
    isMole
      ? `Round #${roundNumber} · Secret Saboteur — cause detonation without getting accused.`
      : role === "solo"
        ? `Round #${roundNumber} · Press [M] for Manual`
        : isDefuser
          ? (moleMode ? `Round #${roundNumber} · ⚠ Mole Active — use 🎯 Accuse if you spot sabotage.` : `Round #${roundNumber} · Defuse all 5 modules.`)
          : (moleMode ? `Round #${roundNumber} · ⚠ Mole Active — Full Manual unlocked.` : `Round #${roundNumber} · ${gameState.ruleBook.revision}`);

  if (squadRoles && Object.keys(squadRoles).length > 1) {
    ui.roleRevealSquad.innerHTML = Object.entries(squadRoles).map(([id, r]) => {
      const name = playerNames ? (playerNames[id] || id) : id;
      return `<span class="squad-tag ${r === "defuser" ? "is-def" : "is-exp"}">${name}: ${r.toUpperCase()}</span>`;
    }).join("");
  } else {
    ui.roleRevealSquad.innerHTML = "";
  }

  ui.roleRevealOverlay.classList.remove("hidden");
  setTimeout(() => ui.roleRevealOverlay.classList.add("hidden"), 2600);
}

// ===========================================================================
// VOICE CO-OP SQUAD ROSTER & AUTOMATED ROLE ROTATION UI
// ===========================================================================
function refreshVoicePreview() {
  const rawNames = ui.voiceRosterInput.value.split(",").map(s => s.trim().toUpperCase()).filter(Boolean);
  const unique = Array.from(new Set(rawNames)).slice(0, 4);

  // Sync "Who Are You?" dropdown
  const prevChoice = ui.voiceMyNameSelect.value || profile.callsign.toUpperCase();
  ui.voiceMyNameSelect.innerHTML = unique.map(n => `<option value="${n}">${n}</option>`).join("");
  if (unique.includes(prevChoice)) ui.voiceMyNameSelect.value = prevChoice;
  else if (unique.length > 0) ui.voiceMyNameSelect.value = unique[0];

  const baseSeed = (ui.voiceSeed.value || "SQUAD1").trim().toUpperCase();
  const roundNum = Math.max(1, parseInt(ui.voiceRoundNum.value, 10) || 1);

  if (unique.length < 2) {
    ui.voiceRolePreview.innerHTML = `<span class="muted">Enter 2–4 player names separated by commas.</span>`;
    return;
  }

  const activeVoiceMole = selectedMoleMode && unique.length >= 3;
  const { roundSeed } = computeVoiceCoopRoles(unique, baseSeed, roundNum, activeVoiceMole);
  ui.voiceRolePreview.innerHTML = `
    <div class="role-preview-row">
      <span>R#${roundNum} · Seed: <strong>${roundSeed}</strong> · ${unique.length}P</span>
      <span><strong class="${activeVoiceMole ? "mole-col" : "defuser-col"}">${activeVoiceMole ? "🕵️ MOLE ACTIVE" : "🔒 AUTO-ROTATION"}</strong></span>
    </div>
  `;
}

// ===========================================================================
// SUPABASE REALTIME LIVE MULTIPLAYER
// ===========================================================================
const sbRoom = new SupabaseRoom({
  onPlayersChange: (players, isHost) => {
    if (typeof voiceComms !== "undefined") voiceComms.syncPlayers(players);
    ui.sbPlayersList.innerHTML = players.map((p, idx) => {
      const st = p.stats || {};
      const rankTxt = st.rank ? `${st.insignia || "I"} · ${st.rank}` : "I · Recruit";
      const recTxt = (typeof st.wins === "number")
        ? `${st.wins}W-${st.losses || 0}L (${st.winRate || 0}%)${st.bestStreak >= 2 ? ` · 🔥${st.bestStreak}` : ""}`
        : "0W-0L";
      return `
      <div class="sb-player-row">
        <span class="sb-patch">${renderAvatarHtml(p.avatarData, p.patchId, p.callsign)}</span>
        <div class="sb-player-meta">
          <span class="sb-name"><strong>${p.callsign}</strong>${p.clientId === sbRoom.clientId ? " (YOU)" : ""}</span>
          <span class="sb-stats-line"><strong>${rankTxt}</strong> · ${recTxt}</span>
        </div>
        <span class="sb-badge">${idx === 0 ? "HOST" : "READY"}</span>
      </div>
    `;
    }).join("") || `<div class="muted">Waiting for squadmates...</div>`;

    ui.sbStatus.textContent = `Room ${sbRoom.roomCode} · ${players.length}/4 Connected · ${isHost ? "You are HOST" : "Waiting for Host"} · 🔒 Roles Locked (Random Rotation)`;
    ui.sbStartBtn.disabled = !isHost || players.length < 2;
    ui.sbStartBtn.textContent = isHost
      ? (players.length < 2 ? "Waiting for 2+ Players..." : "Deploy Round (Locked Random Rotation)")
      : "Waiting for Host to Deploy...";
  },
  onRoundStart: (payload) => {
    const myRole = payload.roles[sbRoom.clientId] || "expert1";
    startRound({
      mode: "live",
      role: myRole,
      totalPlayers: payload.totalPlayers || Object.keys(payload.roles).length,
      roundNumber: payload.roundNumber || 1,
      baseSeed: payload.seed,
      seed: payload.seed,
      difficulty: payload.difficulty || "veteran",
      squadRoles: payload.roles,
      playerNames: payload.playerNames,
      moleMode: Boolean(payload.moleMode),
      moleId: payload.moleId || null
    });
  },
  onGameEvent: (payload) => {
    if (!gameState.active) return;
    if (payload.type === "GAME_OVER") {
      endRound(payload.data.won, payload.data.reason, true);
    } else if (payload.type === "STRIKE") {
      if (gameState.role !== "defuser") {
        gameState.strikes = payload.data.strikes ?? (gameState.strikes + 1);
        const solvedNow = gameState.remoteSolvedCount || 0;
        updateExpertHud(gameState.strikes, gameState.maxStrikes, solvedNow);
        SFX.strike();
        showToast(`⚠ STRIKE ${gameState.strikes}/${gameState.maxStrikes} — Check STRIKE OVERRIDE rules!`, true);
      }
    } else if (payload.type === "MODULE_SOLVED") {
      if (gameState.role !== "defuser") {
        gameState.remoteSolvedCount = payload.data.solvedCount ?? ((gameState.remoteSolvedCount || 0) + 1);
        updateExpertHud(gameState.strikes, gameState.maxStrikes, gameState.remoteSolvedCount);
        SFX.moduleSolved();
        showToast(`✓ Defuser solved ${payload.data.modId.toUpperCase()} (${gameState.remoteSolvedCount}/5)`);
      }
    } else if (payload.type === "MOLE_CAUGHT") {
      gameState.moleCaught = true;
      SFX.moduleSolved();
      showToast(`🎯 MOLE EXPOSED: ${payload.data.suspectName} was the Saboteur! (+30s bonus)`);
      if (gameState.isMole) {
        ui.expRoleBadge.textContent = "🔒 EXPOSED MOLE";
        if (voiceComms.joined && !voiceComms.muted) voiceComms.toggleMute();
      }
    } else if (payload.type === "MOLE_WRONG") {
      SFX.strike();
      showToast(`✕ False accusation! ${payload.data.suspectName} is LOYAL! (+1 Strike)`, true);
    }
  },
  onLobbySettings: (payload) => {
    if (!payload) return;
    if (payload.difficulty && DIFFICULTIES[payload.difficulty] && selectedDiff !== payload.difficulty) {
      selectedDiff = payload.difficulty;
      ui.diffBtns.forEach(b => b.classList.toggle("active", b.dataset.diff === selectedDiff));
      renderDifficultySpecs(selectedDiff);
      if (!sbRoom.isHost) showToast(`Host set difficulty: ${DIFFICULTIES[selectedDiff].label}`);
    }
    if (typeof payload.moleMode === "boolean" && selectedMoleMode !== payload.moleMode) {
      selectedMoleMode = payload.moleMode;
      renderProtocolUI();
      if (!sbRoom.isHost) showToast(`Host set mode: ${selectedMoleMode ? "🕵️ MOLE MODE" : "🤝 CO-OP"}`);
    }
  },
  onDefuserDisconnect: (isOffline) => {
    if (!gameState.active || gameState.role === "defuser") return;
    if (isOffline) {
      SFX.strike();
      ui.expSquadInfo.textContent = "⚠ DEFUSER OFFLINE";
      ui.expSquadInfo.classList.add("danger");
      showToast("⚠ Defuser disconnected from the room! Wait for reconnect or Leave Round.", true);
    } else {
      ui.expSquadInfo.textContent = `SEED: ${gameState.seed} · ${gameState.totalPlayers}P SQUAD`;
      ui.expSquadInfo.classList.remove("danger");
      showToast("✓ Defuser reconnected!");
    }
  },
  getSyncSnapshot: () => {
    if (!gameState.active) return null;
    const solvedCount = gameState.bomb
      ? Object.values(gameState.bomb.modules).filter(m => m.solved).length
      : (gameState.remoteSolvedCount || 0);
    return {
      roundId: sbRoom.activeRoundId,
      roundNumber: gameState.roundNumber,
      seed: gameState.seed,
      difficulty: gameState.difficulty,
      roles: sbRoom.currentRoles,
      totalPlayers: gameState.totalPlayers,
      strikes: gameState.strikes,
      solvedCount
    };
  },
  onStateSync: (snap) => {
    if (!snap || !snap.seed) return;
    const myRole = snap.roles?.[sbRoom.clientId] || "expert1";
    startRound({
      mode: "live",
      role: myRole,
      totalPlayers: snap.totalPlayers || 2,
      roundNumber: snap.roundNumber || 1,
      baseSeed: snap.seed,
      seed: snap.seed,
      difficulty: snap.difficulty || "veteran",
      squadRoles: snap.roles
    });
    if (myRole.startsWith("expert")) {
      gameState.strikes = snap.strikes || 0;
      gameState.remoteSolvedCount = snap.solvedCount || 0;
      updateExpertHud(gameState.strikes, gameState.maxStrikes, gameState.remoteSolvedCount);
    }
  },
  onVoiceSignal: (payload) => {
    if (voiceComms) voiceComms.handleSignal(payload);
  },
  onChatMessage: (msg) => appendCommsMessage(msg),
  onError: (msg) => showToast(msg, true)
});

let commsMessages = [];
let commsUnread = false;

function setUnreadDots(show) {
  commsUnread = show;
  ui.lobbyUnreadDot?.classList.toggle("hidden", !show);
  ui.hudUnreadDot?.classList.toggle("hidden", !show);
  ui.expUnreadDot?.classList.toggle("hidden", !show);
}

function toggleCommsDrawer(forceState = null) {
  if (!sbRoom.isConnected()) {
    showToast("Join a Supabase Live room to use Squad Comms.", true);
    return;
  }
  const open = forceState === null ? ui.commsDrawer.classList.contains("hidden") : forceState;
  ui.commsDrawer.classList.toggle("hidden", !open);
  if (open) {
    setUnreadDots(false);
    ui.commsFeed.scrollTop = ui.commsFeed.scrollHeight;
  }
  SFX.click();
}

function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function appendCommsMessage(msg) {
  commsMessages.push(msg);
  if (commsMessages.length > 40) commsMessages.shift();
  const isSelf = msg.from === sbRoom.clientId;
  const d = new Date(msg.ts || Date.now());
  const timeStr = `${String(d.getMinutes()).padStart(2, "0")}:${String(d.getSeconds()).padStart(2, "0")}`;

  ui.commsFeed.innerHTML = commsMessages.map(m => {
    const mine = m.from === sbRoom.clientId;
    const md = new Date(m.ts || Date.now());
    const ts = `${String(md.getMinutes()).padStart(2, "0")}:${String(md.getSeconds()).padStart(2, "0")}`;
    return `<div class="comms-msg ${mine ? "self" : ""}">
      <div class="comms-msg-meta"><strong>${escapeHtml(m.callsign || "OP")}</strong><span>${ts}</span></div>
      <div>${escapeHtml(m.text)}</div>
    </div>`;
  }).join("");
  ui.commsFeed.scrollTop = ui.commsFeed.scrollHeight;

  if (!isSelf) {
    SFX.click();
    if (ui.commsDrawer.classList.contains("hidden")) {
      setUnreadDots(true);
      showToast(`💬 ${msg.callsign}: ${msg.text}`);
    }
  }
}

const voiceComms = new VoiceComms(sbRoom, {
  onStateChange: ({ joined, muted, peerCount, speaking }) => {
    const updateVoiceBtn = (btn, compact = false) => {
      if (!btn) return;
      btn.classList.toggle("voice-live-btn", joined && !muted);
      btn.classList.toggle("voice-muted-btn", joined && muted);
      btn.classList.toggle("voice-speaking", joined && !muted && speaking);
      if (compact) {
        btn.textContent = !joined ? "🎤 Voice" : (muted ? "🔇 Muted" : "🎤 Live");
      } else {
        btn.textContent = !joined ? "🎤 Join Voice" : "📞 Leave Voice";
      }
    };
    updateVoiceBtn(ui.lobbyVoiceBtn, false);
    updateVoiceBtn(ui.commsVoiceToggle, false);
    updateVoiceBtn(ui.hudVoiceBtn, true);
    updateVoiceBtn(ui.expVoiceBtn, true);

    [ui.lobbyMuteBtn, ui.commsMuteToggle].forEach(b => {
      if (!b) return;
      b.classList.toggle("hidden", !joined);
      b.classList.toggle("voice-muted-btn", muted);
      b.classList.toggle("voice-live-btn", !muted);
      b.textContent = muted ? "🔇 Muted" : "🔊 Mic ON";
    });

    if (ui.commsVoiceStatus) {
      ui.commsVoiceStatus.textContent = !joined
        ? "Voice Off"
        : (muted ? `Muted · ${peerCount} peer${peerCount === 1 ? "" : "s"}` : `Live Audio · ${peerCount} peer${peerCount === 1 ? "" : "s"}`);
    }
  },
  onError: (msg) => showToast(msg, true)
});

// ===========================================================================
// ROUND LIFECYCLE (START, TICK, INTERACTIONS, END, NEXT ROUND ROTATION)
// ===========================================================================
function startRound({ mode, role, totalPlayers, roundNumber, baseSeed, seed, difficulty, squadRoles = null, playerNames = null, moleMode = false, moleId = null }) {
  clearInterval(tickInterval);
  const diffCfg = DIFFICULTIES[difficulty] || DIFFICULTIES.veteran;
  const ruleBook = generateRuleBook(seed, difficulty);
  const bomb = generateBombInstance(seed, difficulty, ruleBook);

  gameState = {
    active: true,
    mode,
    role,
    totalPlayers,
    roundNumber,
    baseSeed: baseSeed || seed,
    seed,
    difficulty,
    ruleBook,
    bomb,
    timeLeft: diffCfg.timeSec,
    strikes: 0,
    maxStrikes: diffCfg.maxStrikes,
    lastTickSec: Math.ceil(diffCfg.timeSec),
    ventEnabled: diffCfg.hasThermalVent,
    ventCooldown: diffCfg.hasThermalVent ? 24 : 9999,
    ventActive: false,
    ventTimer: 0,
    ventPrompt: "VENT",
    blackoutTimer: diffCfg.blackouts ? (diffCfg.blackoutEverySec || 40) : 9999,
    blackoutRemaining: 0,
    voiceRoster: gameState.voiceRoster,
    voiceMyName: gameState.voiceMyName,
    squadRoles: squadRoles || {},
    playerNames: playerNames || {},
    moleMode: Boolean(moleMode && totalPlayers >= 3 && moleId),
    moleId: moleId || null,
    isMole: Boolean(moleMode && moleId && (
      (mode === "live" && moleId === sbRoom.clientId) ||
      (mode === "voice" && moleId === gameState.voiceMyName)
    )),
    accuseUsed: false,
    moleCaught: false
  };

  // Hide modals & lobby
  ui.lobbyOverlay.classList.add("hidden");
  ui.debriefModal.classList.add("hidden");
  ui.profileModal.classList.add("hidden");
  ui.manualDrawer.classList.add("hidden");
  ui.blackoutOverlay.classList.add("hidden");
  ui.hudVentWarn.classList.add("hidden");

  const isExpert = role.startsWith("expert");
  if (isExpert) {
    // Blind Expert View — 2-Page Open Book Manual ONLY
    ui.hudLayer.classList.add("hidden");
    ui.expertLayer.classList.remove("hidden");
    const isLive = mode === "live" && sbRoom.isConnected();
    ui.expVoiceBtn?.classList.toggle("hidden", !isLive);
    ui.expCommsBtn?.classList.toggle("hidden", !isLive);
    expertBook.setData(ruleBook, role, totalPlayers, { moleMode: gameState.moleMode, isMole: gameState.isMole });
    ui.expRoleBadge.textContent = gameState.isMole
      ? `🕵️ MOLE (${role.toUpperCase()}) · R#${roundNumber}`
      : `${role.toUpperCase()} · ROUND #${roundNumber}`;
    ui.expRoleBadge.classList.toggle("mole-col", gameState.isMole);
    ui.expRevBadge.textContent = `${ruleBook.revision} · ${difficulty.toUpperCase()}`;
    gameState.remoteSolvedCount = 0;
    ui.expSquadInfo.textContent = `SEED: ${seed} · ${totalPlayers}P SQUAD`;
    ui.expSquadInfo.classList.remove("danger");
    updateExpertHud(0, diffCfg.maxStrikes, 0);
    scene3d.mode = "lobby"; // idle background behind book
  } else {
    // Defuser or Solo Practice View — Live 3D PBR Bomb
    ui.expertLayer.classList.add("hidden");
    ui.hudLayer.classList.remove("hidden");
    const isLiveHud = mode === "live" && sbRoom.isConnected();
    ui.hudVoiceBtn?.classList.toggle("hidden", !isLiveHud);
    ui.hudCommsBtn?.classList.toggle("hidden", !isLiveHud);
    ui.hudManualBtn.classList.toggle("hidden", role !== "solo");
    ui.hudAccuseBtn?.classList.toggle("hidden", !(mode === "live" && role === "defuser" && gameState.moleMode));
    if (ui.hudAccuseBtn) ui.hudAccuseBtn.disabled = false;
    if (role === "solo") {
      soloBook.setData(ruleBook, "solo", 1);
    }

    scene3d.loadBomb(bomb, "play");
    ui.hudRoleBadge.textContent = role === "solo" ? `SOLO · R#${roundNumber}` : `DEFUSER · R#${roundNumber}`;
    ui.hudRevBadge.textContent = `${ruleBook.revision} · ${difficulty.toUpperCase()}`;
    updateDefuserHud();

    // Start authoritative 100ms timer loop on Defuser / Solo
    let lastTs = performance.now();
    tickInterval = setInterval(() => {
      if (!gameState.active) return;
      const now = performance.now();
      const dt = Math.min(0.25, (now - lastTs) / 1000);
      lastTs = now;
      stepSimulation(dt);
    }, 100);
  }

  showRoleRevealBanner(role, roundNumber, squadRoles, playerNames, { moleMode: gameState.moleMode, isMole: gameState.isMole });
}

function stepSimulation(dt) {
  const diffCfg = DIFFICULTIES[gameState.difficulty] || DIFFICULTIES.veteran;
  const rateIdx = Math.min(diffCfg.strikeRate.length - 1, gameState.strikes);
  const clockSpeed = diffCfg.strikeRate[rateIdx] || 1.0;

  gameState.timeLeft -= dt * clockSpeed;
  const secCeil = Math.ceil(gameState.timeLeft);
  const urgent = gameState.timeLeft <= 30;

  if (secCeil !== gameState.lastTickSec && secCeil >= 0) {
    gameState.lastTickSec = secCeil;
    SFX.tick(urgent);
  }

  if (gameState.timeLeft <= 0) {
    gameState.timeLeft = 0;
    updateDefuserHud();
    endRound(false, "Countdown reached 00:00.");
    return;
  }

  // Back-Face Needy Thermal Vent cycle (Veteran / Nightmare)
  if (gameState.ventEnabled) {
    if (!gameState.ventActive) {
      gameState.ventCooldown -= dt;
      if (gameState.ventCooldown <= 0) {
        gameState.ventActive = true;
        gameState.ventTimer = diffCfg.ventIntervalSec || 34;
        gameState.ventPrompt = Math.random() < 0.72 ? "VENT" : "DETONATE";
        SFX.ventAlarm();
        ui.hudVentWarn.classList.remove("hidden");
        showToast("⚠ THERMAL VENT ACTIVE ON BACK FACE (Face 6)!", true);
      }
    } else {
      gameState.ventTimer -= dt;
      const promptStr = gameState.ventPrompt === "VENT" ? "VENT GAS?" : "DETONATE?";
      scene3d.updateVentDisplay(true, promptStr, gameState.ventTimer);
      ui.hudVentWarn.textContent = `⚠ BACK VENT: ${Math.ceil(gameState.ventTimer)}s`;
      if (gameState.ventTimer <= 0) {
        gameState.ventActive = false;
        gameState.ventCooldown = 20;
        ui.hudVentWarn.classList.add("hidden");
        scene3d.updateVentDisplay(false, "STANDBY", 0);
        registerStrike("Thermal Overpressure Vent timed out!");
      }
    }
  }

  // Nightmare Workbench Power Blackout (with cursor flashlight)
  if (diffCfg.blackouts) {
    if (gameState.blackoutRemaining > 0) {
      gameState.blackoutRemaining -= dt;
      if (gameState.blackoutRemaining <= 0) {
        scene3d.setBlackout(false);
        ui.blackoutOverlay.classList.add("hidden");
        SFX.powerUp();
        gameState.blackoutTimer = diffCfg.blackoutEverySec || 42;
      }
    } else {
      gameState.blackoutTimer -= dt;
      if (gameState.blackoutTimer <= 0) {
        gameState.blackoutRemaining = diffCfg.blackoutDurationSec || 3.8;
        scene3d.setBlackout(true);
        ui.blackoutOverlay.classList.remove("hidden");
        SFX.powerDown();
      }
    }
  }

  updateDefuserHud();
}

function updateExpertHud(strikes, maxStrikes, solvedCount) {
  if (!ui.expStrikes || !ui.expSolved) return;
  ui.expStrikes.textContent = `✕ ${strikes}/${maxStrikes}`;
  ui.expStrikes.classList.toggle("danger", strikes > 0);
  ui.expSolved.textContent = `MODULES ${solvedCount}/5`;
}

function updateDefuserHud() {
  const formatted = formatClock(gameState.timeLeft);
  const urgent = gameState.timeLeft <= 30;
  ui.hudTimer.textContent = formatted;
  ui.hudTimer.classList.toggle("urgent", urgent);
  ui.hudStrikes.textContent = `✕ ${gameState.strikes}/${gameState.maxStrikes}`;
  ui.hudStrikes.classList.toggle("danger", gameState.strikes > 0);

  const mods = gameState.bomb.modules;
  const solvedCount = Object.values(mods).filter(m => m.solved).length;
  ui.hudSolved.textContent = `MODULES ${solvedCount}/5`;

  scene3d.updateTimerDisplay(formatted, gameState.strikes, gameState.maxStrikes, urgent);
}

function registerStrike(reason) {
  if (!gameState.active) return;
  gameState.strikes += 1;
  SFX.strike();
  scene3d.triggerStrikeFX();
  showToast(`✕ STRIKE (${gameState.strikes}/${gameState.maxStrikes}): ${reason}`, true);

  if (gameState.mode === "live" && gameState.role === "defuser") {
    sbRoom.broadcastGameEvent("STRIKE", { strikes: gameState.strikes, reason });
  }

  updateDefuserHud();
  if (gameState.strikes >= gameState.maxStrikes) {
    endRound(false, `Maximum strikes reached (${reason})`);
  }
}

function markSolved(modId) {
  const mod = gameState.bomb.modules[modId];
  if (!mod || mod.solved) return;
  mod.solved = true;
  SFX.moduleSolved();
  scene3d.markModuleSolved(modId);

  const solvedCount = Object.values(gameState.bomb.modules).filter(m => m.solved).length;
  showToast(`✓ ${modId.toUpperCase()} DEFUSED (${solvedCount}/5)`);

  if (gameState.mode === "live" && gameState.role === "defuser") {
    sbRoom.broadcastGameEvent("MODULE_SOLVED", { modId, solvedCount });
  }

  updateDefuserHud();
  if (solvedCount >= 5) {
    endRound(true, "All 5 ordnance modules neutralized!");
  }
}

function handle3DInteract(ud) {
  if (!gameState.active || !gameState.bomb) return;
  const { bomb, ruleBook, strikes } = gameState;

  if (ud.action === "wire_cut") {
    const mod = bomb.modules.wires;
    if (mod.solved || mod.cut[ud.wireIndex]) return;
    mod.cut[ud.wireIndex] = true;
    SFX.wireSnip();
    scene3d.animateWireCut(ud.wireIndex);

    const expectedIdx = solveWiresIndex(bomb, ruleBook, strikes);
    if (ud.wireIndex === expectedIdx) {
      markSolved("wires");
    } else {
      registerStrike(`Wrong wire cut (#${ud.wireIndex + 1}).`);
    }
  } else if (ud.action === "keypad_press") {
    const mod = bomb.modules.keypad;
    if (mod.solved || mod.pressedIds.includes(ud.glyphId)) return;
    const expectedOrder = solveKeypadOrder(bomb, ruleBook, strikes);
    const nextExpected = expectedOrder[mod.pressedIds.length];

    if (ud.glyphId === nextExpected) {
      mod.pressedIds.push(ud.glyphId);
      SFX.keypadPress(mod.pressedIds.length - 1);
      scene3d.updateKeypadState(mod.pressedIds);
      if (mod.pressedIds.length >= 4) {
        markSolved("keypad");
      }
    } else {
      mod.pressedIds = [];
      scene3d.updateKeypadState([]);
      registerStrike("Wrong keypad symbol sequence.");
    }
  } else if (ud.action === "simon_press") {
    const mod = bomb.modules.simon;
    if (mod.solved) return;
    SFX.simonTone(SIMON_COLORS.indexOf(ud.color));
    scene3d.flashSimonLens(ud.color, 0.28);

    const flashCol = mod.sequence[mod.inputIndex];
    const expectedCol = solveSimonExpectedColor(flashCol, bomb, ruleBook, strikes);

    if (ud.color === expectedCol) {
      mod.inputIndex += 1;
      if (mod.inputIndex >= mod.stage) {
        scene3d.updateSimonProgress(mod.stage);
        if (mod.stage >= mod.sequence.length) {
          markSolved("simon");
        } else {
          mod.stage += 1;
          mod.inputIndex = 0;
          scene3d.simonFlashState.idx = 0;
          scene3d.simonFlashState.pauseTimer = 0.8;
        }
      }
    } else {
      mod.inputIndex = 0;
      scene3d.simonFlashState.idx = 0;
      scene3d.simonFlashState.pauseTimer = 0.9;
      registerStrike(`Simon input mismatch (${ud.color.toUpperCase()}).`);
    }
  } else if (ud.action === "radio_down" || ud.action === "radio_up") {
    const mod = bomb.modules.radio;
    if (mod.solved) return;
    const delta = ud.action === "radio_up" ? 1 : -1;
    mod.currentFreqIdx = Math.max(0, Math.min(RADIO_FREQS.length - 1, mod.currentFreqIdx + delta));
    SFX.dialTick();
    scene3d.updateRadioDisplay(mod.word, mod.morse, mod.currentFreqIdx, false);
  } else if (ud.action === "radio_tx") {
    const mod = bomb.modules.radio;
    if (mod.solved) return;
    SFX.radioTransmit();
    const expectedIdx = solveRadioFreqIndex(bomb, ruleBook);
    if (mod.currentFreqIdx === expectedIdx) {
      scene3d.updateRadioDisplay(mod.word, mod.morse, mod.currentFreqIdx, true);
      markSolved("radio");
    } else {
      registerStrike(`Wrong frequency (${RADIO_FREQS[mod.currentFreqIdx].toFixed(3)} MHz).`);
    }
  } else if (ud.action === "vent_yes" || ud.action === "vent_no") {
    if (!gameState.ventActive) {
      SFX.click();
      return;
    }
    const chosen = ud.action === "vent_yes" ? "YES" : "NO";
    const expected = solveVentAnswer(gameState.ventPrompt, bomb, ruleBook);
    gameState.ventActive = false;
    gameState.ventCooldown = 26;
    ui.hudVentWarn.classList.add("hidden");
    scene3d.updateVentDisplay(false, "STANDBY", 0);

    if (chosen === expected) {
      SFX.ventSteam();
      scene3d.triggerVentSteamFX();
      showToast("✓ Thermal Vent stabilized!");
    } else {
      registerStrike(`Thermal Vent rejected "${chosen}" (check Lit Indicator override!).`);
    }
  }
}

function handleButtonRelease(heldMs) {
  if (!gameState.active || !gameState.bomb) return;
  const mod = gameState.bomb.modules.button;
  if (mod.solved) return;
  SFX.buttonUp();

  const { action, releaseDigit } = solveButtonAction(gameState.bomb, gameState.ruleBook, gameState.strikes);
  const wasTap = heldMs < 350;

  if (action === "tap") {
    if (wasTap) {
      markSolved("button");
    } else {
      registerStrike("Button required an immediate TAP, not a hold.");
    }
  } else {
    if (wasTap) {
      registerStrike("Button required HOLD & release on strip digit.");
    } else {
      const clockStr = formatClock(gameState.timeLeft);
      if (clockStr.includes(String(releaseDigit))) {
        markSolved("button");
      } else {
        registerStrike(`Released at ${clockStr}; needed digit "${releaseDigit}".`);
      }
    }
  }
}

function endRound(won, reason, fromRemote = false) {
  if (!gameState.active) return;
  gameState.active = false;
  clearInterval(tickInterval);
  ui.blackoutOverlay.classList.add("hidden");
  ui.hudVentWarn.classList.add("hidden");
  ui.manualDrawer.classList.add("hidden");
  scene3d.setBlackout(false);

  if (gameState.mode === "live" && !fromRemote) {
    sbRoom.broadcastGameEvent("GAME_OVER", { won, reason });
  }
  sbRoom.clearActiveRound();

  if (won) {
    SFX.defused();
    if (!gameState.role.startsWith("expert")) scene3d.triggerDefused();
  } else {
    SFX.explode();
    if (!gameState.role.startsWith("expert")) scene3d.triggerExplosion();
  }

  ui.accuseModal?.classList.add("hidden");
  const personalWon = gameState.isMole ? (!won && !gameState.moleCaught) : won;

  // Record persistent operator profile XP, Rank & Medals
  const res = recordMissionResult(profile, {
    won: personalWon,
    difficulty: gameState.difficulty,
    timeLeft: gameState.timeLeft,
    strikes: gameState.strikes,
    mode: gameState.mode,
    role: gameState.role,
    seed: gameState.seed,
    revision: gameState.ruleBook.revision
  });
  refreshProfileChip();
  syncLiveProfile();

  // Populate Mission Debrief Modal
  if (gameState.isMole) {
    ui.debriefBanner.textContent = personalWon ? "🕵️ MOLE VICTORY" : "🕵️ MOLE DEFEATED";
    ui.debriefBanner.className = `debrief-banner ${personalWon ? "win" : "loss"}`;
  } else {
    ui.debriefBanner.textContent = won ? "BOMB DEFUSED" : "DETONATION";
    ui.debriefBanner.className = `debrief-banner ${won ? "win" : "loss"}`;
  }
  ui.debriefReason.textContent = reason;
  ui.debriefStats.innerHTML = `
    <div><span>Round</span><strong>#${gameState.roundNumber}</strong></div>
    <div><span>Role</span><strong>${gameState.role.toUpperCase()}</strong></div>
    <div><span>Revision</span><strong>${gameState.ruleBook.revision}</strong></div>
    <div><span>Time Left</span><strong>${formatClock(gameState.timeLeft)}</strong></div>
    <div><span>Strikes</span><strong>${gameState.strikes}/${gameState.maxStrikes}</strong></div>
    <div><span>XP Earned</span><strong>+${res.xpGain} XP</strong></div>
  `;
  const moleDisplayName = gameState.moleMode && gameState.moleId
    ? (gameState.playerNames?.[gameState.moleId] || gameState.moleId)
    : "";
  ui.debriefRewards.innerHTML = [
    moleDisplayName ? `<div class="reward-pill crimson">🕵️ SECRET MOLE WAS: ${moleDisplayName}</div>` : "",
    res.rankedUp ? `<div class="reward-pill gold">★ PROMOTED TO ${res.newRank.toUpperCase()}</div>` : "",
    ...res.newMedals.map(m => `<div class="reward-pill emerald">🏅 MEDAL UNLOCKED: ${m.name}</div>`)
  ].join("");

  // Next Round button behavior: rotates roles automatically!
  if (gameState.mode === "live") {
    ui.debriefNextRoundBtn.textContent = sbRoom.isHost
      ? "Next Round (Auto-Rotate Roles)"
      : "Waiting for Host Next Round...";
    ui.debriefNextRoundBtn.disabled = !sbRoom.isHost;
  } else if (gameState.mode === "voice") {
    ui.debriefNextRoundBtn.textContent = `Next Round #${gameState.roundNumber + 1} (Rotate Roles)`;
    ui.debriefNextRoundBtn.disabled = false;
  } else {
    ui.debriefNextRoundBtn.textContent = "Next Solo Mission (New Rules)";
    ui.debriefNextRoundBtn.disabled = false;
  }

  setTimeout(() => ui.debriefModal.classList.remove("hidden"), won ? 650 : 950);
}

// ===========================================================================
// PROFILE MODAL & CHIP RENDERING
// ===========================================================================
function syncLiveProfile() {
  if (sbRoom.isConnected()) {
    sbRoom.updatePresence({
      callsign: profile.callsign,
      patchId: profile.patchId,
      avatarData: profile.avatarData || "",
      stats: getCompactStats(profile)
    });
  }
}

function refreshProfileChip() {
  const rank = getRankInfo(profile.xp);
  const total = profile.wins + profile.losses;
  const winRate = total ? Math.round((profile.wins / total) * 100) : 0;
  ui.profileChipPatch.innerHTML = renderAvatarHtml(profile.avatarData, profile.patchId, profile.callsign);
  ui.profileChipName.textContent = profile.callsign;
  ui.profileChipRank.textContent = `${rank.current.name} · ${profile.wins}W-${profile.losses}L (${winRate}%)`;
}

function renderAvatarPicker(gridEl, previewEl, clearBtn, onSelect) {
  previewEl.innerHTML = renderAvatarHtml(profile.avatarData, profile.patchId, profile.callsign);
  clearBtn.classList.toggle("hidden", !profile.avatarData);
  gridEl.innerHTML = PATCHES.map(p => `
    <button type="button" class="patch-opt ${!profile.avatarData && p.id === profile.patchId ? "selected" : ""}" data-patch="${p.id}" title="${p.name}">
      ${p.svg}
    </button>
  `).join("");
  gridEl.querySelectorAll(".patch-opt").forEach(btn => {
    btn.addEventListener("click", () => {
      profile.patchId = btn.dataset.patch;
      profile.avatarData = "";
      saveProfile(profile);
      refreshProfileChip();
      syncLiveProfile();
      onSelect();
      SFX.click();
    });
  });
}

function openSetupModal() {
  ui.setupCallsignInput.value = profile.callsign;
  renderAvatarPicker(ui.setupPatchGrid, ui.setupAvatarPreview, ui.setupAvatarClearBtn, openSetupModal);
  ui.setupModal.classList.remove("hidden");
}

function openProfileModal() {
  const rank = getRankInfo(profile.xp);
  ui.profCallsignInput.value = profile.callsign;
  ui.profRankTitle.textContent = `${rank.current.insignia} · ${rank.current.name}`;
  ui.profXpText.textContent = rank.next
    ? `${profile.xp} / ${rank.next.minXp} XP to ${rank.next.name}`
    : `${profile.xp} XP (MAX RANK)`;
  ui.profXpBar.style.width = `${rank.pct}%`;

  const total = profile.wins + profile.losses;
  const winRate = total ? Math.round((profile.wins / total) * 100) : 0;
  const bestTime = profile.bestTimeLeft ? formatClock(profile.bestTimeLeft) : "--:--";
  ui.profStatsGrid.innerHTML = `
    <div><span>Defusals</span><strong>${profile.wins}</strong></div>
    <div><span>Detonations</span><strong>${profile.losses}</strong></div>
    <div><span>Win Rate</span><strong>${winRate}%</strong></div>
    <div><span>Flawless</span><strong>${profile.flawlessWins}</strong></div>
    <div><span>Streak</span><strong>${profile.currentStreak || 0} (Best ${profile.bestStreak || 0})</strong></div>
    <div><span>Best Time</span><strong>${bestTime}</strong></div>
    <div><span>Defuser</span><strong>${profile.defuserWins || 0}/${profile.defuserPlayed || 0}</strong></div>
    <div><span>Expert</span><strong>${profile.expertWins || 0}/${profile.expertPlayed || 0}</strong></div>
  `;

  renderAvatarPicker(ui.profPatchGrid, ui.profAvatarPreview, ui.profAvatarClearBtn, openProfileModal);

  ui.profMedalsGrid.innerHTML = MEDALS.map(m => {
    const unlocked = profile.medals.includes(m.id);
    return `<div class="medal-card ${unlocked ? "unlocked" : "locked"}">
      <strong>${unlocked ? "🏅" : "🔒"} ${m.name}</strong>
      <small>${m.desc}</small>
    </div>`;
  }).join("");

  ui.profHistoryList.innerHTML = profile.history.length
    ? profile.history.map(h => `
      <div class="hist-row ${h.won ? "win" : "loss"}">
        <span>${h.won ? "✓ DEFUSED" : "✕ BOOM"}</span>
        <span>${h.difficulty.toUpperCase()} · ${h.role.toUpperCase()}</span>
        <span>${h.revision} (${formatClock(h.timeLeft)})</span>
      </div>
    `).join("")
    : `<div class="muted">No missions logged yet.</div>`;

  ui.profileModal.classList.remove("hidden");
}

// ===========================================================================
// EVENT WIRING
// ===========================================================================
ui.tabBtns.forEach(btn => {
  btn.addEventListener("click", () => {
    activeTab = btn.dataset.tab;
    ui.tabBtns.forEach(b => b.classList.toggle("active", b.dataset.tab === activeTab));
    Object.entries(ui.tabPanels).forEach(([k, el]) => el.classList.toggle("hidden", k !== activeTab));
    SFX.click();
  });
});

ui.diffBtns.forEach(btn => {
  btn.addEventListener("click", () => {
    if (sbRoom.isConnected() && !sbRoom.isHost) {
      showToast("Only the room Host can change Live difficulty.", true);
      return;
    }
    selectedDiff = btn.dataset.diff;
    ui.diffBtns.forEach(b => b.classList.toggle("active", b.dataset.diff === selectedDiff));
    renderDifficultySpecs(selectedDiff);
    if (sbRoom.isConnected() && sbRoom.isHost) {
      sbRoom.hostSyncLobbySettings({ difficulty: selectedDiff, moleMode: selectedMoleMode });
    }
    SFX.click();
  });
});

ui.soloStartBtn.addEventListener("click", () => {
  const seed = randomSeedCode(6);
  startRound({
    mode: "solo",
    role: "solo",
    totalPlayers: 1,
    roundNumber: 1,
    baseSeed: seed,
    seed,
    difficulty: selectedDiff
  });
});

ui.voiceRandSeed.addEventListener("click", () => {
  ui.voiceSeed.value = randomSeedCode(6);
  refreshVoicePreview();
  SFX.click();
});
ui.voiceRosterInput.addEventListener("input", refreshVoicePreview);
ui.voiceSeed.addEventListener("input", refreshVoicePreview);
ui.voiceRoundNum.addEventListener("input", refreshVoicePreview);
ui.voiceMyNameSelect.addEventListener("change", refreshVoicePreview);

ui.voiceStartBtn.addEventListener("click", () => {
  const roster = ui.voiceRosterInput.value.split(",").map(s => s.trim().toUpperCase()).filter(Boolean);
  const unique = Array.from(new Set(roster)).slice(0, 4);
  if (unique.length < 2) {
    showToast("Enter at least 2 callsigns in Squad Roster (e.g. ALPHA, BRAVO).", true);
    return;
  }
  const baseSeed = (ui.voiceSeed.value || randomSeedCode(6)).trim().toUpperCase();
  ui.voiceSeed.value = baseSeed;
  const roundNum = Math.max(1, parseInt(ui.voiceRoundNum.value, 10) || 1);
  const me = ui.voiceMyNameSelect.value || unique[0];

  gameState.voiceRoster = unique;
  gameState.voiceMyName = me;

  const activeVoiceMole = selectedMoleMode && unique.length >= 3;
  const { roles, moleId, roundSeed } = computeVoiceCoopRoles(unique, baseSeed, roundNum, activeVoiceMole);
  startRound({
    mode: "voice",
    role: roles[me] || "expert1",
    totalPlayers: unique.length,
    roundNumber: roundNum,
    baseSeed,
    seed: roundSeed,
    difficulty: selectedDiff,
    squadRoles: roles,
    moleMode: activeVoiceMole,
    moleId
  });
});

// Supabase Live Controls
ui.sbConnectBtn.addEventListener("click", async () => {
  const url = ui.sbUrl.value.trim();
  const key = ui.sbKey.value.trim();
  const roomCode = ui.sbRoomCode.value.trim().toUpperCase() || randomSeedCode(5);
  ui.sbRoomCode.value = roomCode;
  ui.sbStatus.textContent = "Connecting to Supabase Realtime...";
  try {
    localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify({ url, anonKey: key }));
  } catch { /* ignore */ }

  try {
    await sbRoom.connect({
      url,
      anonKey: key,
      roomCode,
      callsign: profile.callsign,
      patchId: profile.patchId,
      avatarData: profile.avatarData || "",
      stats: getCompactStats(profile)
    });
    ui.sbConnectBtn.classList.add("hidden");
    ui.sbDisconnectBtn.classList.remove("hidden");
    ui.sbCopyInviteBtn.classList.remove("hidden");
    ui.sbCommsBar?.classList.remove("hidden");
    sbRoom.lobbyDifficulty = selectedDiff;
    sbRoom.lobbyMoleMode = selectedMoleMode;
    showToast(`Joined Room ${sbRoom.roomCode}!`);
  } catch (err) {
    ui.sbStatus.textContent = SUPABASE_CONFIG.url ? "Server Ready · Roles are locked & randomly rotated every round." : "Disconnected";
    showToast(err.message || "Failed to connect to Supabase.", true);
  }
});

ui.sbDisconnectBtn.addEventListener("click", async () => {
  voiceComms.leave();
  commsMessages = [];
  setUnreadDots(false);
  ui.commsDrawer?.classList.add("hidden");
  ui.sbCommsBar?.classList.add("hidden");
  await sbRoom.disconnect();
  ui.sbConnectBtn.classList.remove("hidden");
  ui.sbDisconnectBtn.classList.add("hidden");
  ui.sbCopyInviteBtn.classList.add("hidden");
  ui.sbPlayersList.innerHTML = `<div class="muted">Not connected to a room.</div>`;
  ui.sbStatus.textContent = SUPABASE_CONFIG.url ? "Server Ready · Roles are locked & randomly rotated every round." : "Disconnected";
  ui.sbStartBtn.disabled = true;
  SFX.click();
});

ui.sbCopyInviteBtn.addEventListener("click", async () => {
  const inviteUrl = `${window.location.origin}${window.location.pathname}?room=${encodeURIComponent(sbRoom.roomCode)}`;
  if (navigator.share) {
    try {
      await navigator.share({
        title: "Deadman's Circuit — Join My Squad",
        text: `Join my Deadman's Circuit room (${sbRoom.roomCode})!`,
        url: inviteUrl
      });
      return;
    } catch (err) {
      if (err && err.name === "AbortError") return;
    }
  }
  navigator.clipboard?.writeText(inviteUrl).then(
    () => showToast(`Invite link copied for Room ${sbRoom.roomCode}!`),
    () => showToast(`Room Code: ${sbRoom.roomCode}`)
  );
});

ui.sbStartBtn.addEventListener("click", () => {
  sbRoom.hostStartRound(selectedDiff, selectedMoleMode);
});

// In-Game Controls
ui.hudManualBtn.addEventListener("click", () => toggleManualDrawer());
ui.hudAbortBtn.addEventListener("click", returnToLobby);
ui.expAbortBtn.addEventListener("click", returnToLobby);

ui.faceDockBtns.forEach(btn => {
  btn.addEventListener("click", () => {
    scene3d.snapCamera(btn.dataset.face);
    ui.faceDockBtns.forEach(b => b.classList.toggle("active", b === btn));
    SFX.click();
  });
});

// Profile & Audio Controls
ui.profileBtn.addEventListener("click", () => {
  SFX.click();
  openProfileModal();
});
ui.profileCloseBtn.addEventListener("click", () => ui.profileModal.classList.add("hidden"));
ui.profSaveBtn.addEventListener("click", () => {
  const clean = ui.profCallsignInput.value.trim().toUpperCase().slice(0, 14);
  if (clean) {
    profile.callsign = clean;
    profile.setupComplete = true;
    saveProfile(profile);
    refreshProfileChip();
    syncLiveProfile();
    showToast(`Profile updated: ${clean}`);
  }
  ui.profileModal.classList.add("hidden");
});

if (ui.sbEditProfileBtn) {
  ui.sbEditProfileBtn.addEventListener("click", () => {
    SFX.click();
    openProfileModal();
  });
}

async function handleAvatarUpload(fileInput, refreshFn) {
  const file = fileInput.files?.[0];
  fileInput.value = "";
  if (!file) return;
  try {
    const dataUrl = await compressAvatarFile(file);
    profile.avatarData = dataUrl;
    saveProfile(profile);
    refreshProfileChip();
    syncLiveProfile();
    refreshFn();
    SFX.click();
    showToast("Custom avatar photo saved!");
  } catch (err) {
    showToast(err.message || "Could not process avatar image.", true);
  }
}

ui.profAvatarUploadBtn.addEventListener("click", () => ui.profAvatarFile.click());
ui.profAvatarFile.addEventListener("change", () => handleAvatarUpload(ui.profAvatarFile, openProfileModal));
ui.profAvatarClearBtn.addEventListener("click", () => {
  profile.avatarData = "";
  saveProfile(profile);
  refreshProfileChip();
  syncLiveProfile();
  openProfileModal();
  SFX.click();
});

ui.setupAvatarUploadBtn.addEventListener("click", () => ui.setupAvatarFile.click());
ui.setupAvatarFile.addEventListener("change", () => handleAvatarUpload(ui.setupAvatarFile, openSetupModal));
ui.setupAvatarClearBtn.addEventListener("click", () => {
  profile.avatarData = "";
  saveProfile(profile);
  refreshProfileChip();
  openSetupModal();
  SFX.click();
});

ui.setupConfirmBtn.addEventListener("click", () => {
  const clean = ui.setupCallsignInput.value.trim().toUpperCase().slice(0, 14);
  if (clean) profile.callsign = clean;
  profile.setupComplete = true;
  saveProfile(profile);
  refreshProfileChip();
  syncLiveProfile();
  ui.voiceRosterInput.value = `${profile.callsign}, VIPER, GHOST`;
  refreshVoicePreview();
  ui.setupModal.classList.add("hidden");
  SFX.click();
  showToast(`Welcome, ${profile.callsign}!`);
});

ui.setupSkipBtn.addEventListener("click", () => {
  profile.setupComplete = true;
  saveProfile(profile);
  ui.setupModal.classList.add("hidden");
  SFX.click();
});

ui.muteBtn.addEventListener("click", () => {
  SFX.setMuted(!SFX.muted);
  ui.muteBtn.textContent = SFX.muted ? "🔇" : "🔊";
});

// Debrief Modal Buttons (with Automatic Role Rotation for Next Round!)
ui.debriefLobbyBtn.addEventListener("click", returnToLobby);
ui.debriefNextRoundBtn.addEventListener("click", () => {
  ui.debriefModal.classList.add("hidden");
  if (gameState.mode === "live") {
    sbRoom.hostStartRound(gameState.difficulty, selectedMoleMode);
  } else if (gameState.mode === "voice") {
    const nextRound = gameState.roundNumber + 1;
    ui.voiceRoundNum.value = String(nextRound);
    refreshVoicePreview();
    const activeNextMole = selectedMoleMode && gameState.voiceRoster.length >= 3;
    const { roles, moleId: nextMoleId, roundSeed } = computeVoiceCoopRoles(gameState.voiceRoster, gameState.baseSeed, nextRound, activeNextMole);
    startRound({
      mode: "voice",
      role: roles[gameState.voiceMyName] || "expert1",
      totalPlayers: gameState.voiceRoster.length,
      roundNumber: nextRound,
      baseSeed: gameState.baseSeed,
      seed: roundSeed,
      difficulty: gameState.difficulty,
      squadRoles: roles,
      moleMode: activeNextMole,
      moleId: nextMoleId
    });
  } else {
    const nextSeed = randomSeedCode(6);
    startRound({
      mode: "solo",
      role: "solo",
      totalPlayers: 1,
      roundNumber: gameState.roundNumber + 1,
      baseSeed: nextSeed,
      seed: nextSeed,
      difficulty: gameState.difficulty
    });
  }
});

// Tactical Comms & WebRTC Voice Chat Wiring
async function handleLobbyVoiceToggle() {
  if (voiceComms.joined) {
    voiceComms.leave();
    showToast("Left Voice Chat.");
  } else {
    const ok = await voiceComms.join();
    if (ok) showToast("🎤 Voice Chat connected!");
  }
}

async function handleInGameVoiceClick() {
  if (!voiceComms.joined) {
    const ok = await voiceComms.join();
    if (ok) showToast("🎤 Voice Chat connected!");
  } else {
    const muted = voiceComms.toggleMute();
    showToast(muted ? "🔇 Microphone muted" : "🔊 Microphone live");
  }
}

ui.lobbyVoiceBtn?.addEventListener("click", handleLobbyVoiceToggle);
ui.commsVoiceToggle?.addEventListener("click", handleLobbyVoiceToggle);
ui.lobbyMuteBtn?.addEventListener("click", () => voiceComms.toggleMute());
ui.commsMuteToggle?.addEventListener("click", () => voiceComms.toggleMute());
ui.hudVoiceBtn?.addEventListener("click", handleInGameVoiceClick);
ui.expVoiceBtn?.addEventListener("click", handleInGameVoiceClick);

ui.lobbyCommsBtn?.addEventListener("click", () => toggleCommsDrawer());
ui.hudCommsBtn?.addEventListener("click", () => toggleCommsDrawer());
ui.expCommsBtn?.addEventListener("click", () => toggleCommsDrawer());
ui.commsCloseBtn?.addEventListener("click", () => toggleCommsDrawer(false));

function sendCommsFromInput() {
  const txt = ui.commsInput.value.trim();
  if (!txt) return;
  sbRoom.sendChatMessage(txt);
  ui.commsInput.value = "";
}
ui.commsSendBtn?.addEventListener("click", sendCommsFromInput);
ui.commsInput?.addEventListener("keydown", (e) => {
  if (e.key === "Enter") sendCommsFromInput();
});
document.querySelectorAll(".quick-pill").forEach(btn => {
  btn.addEventListener("click", () => {
    sbRoom.sendChatMessage(btn.dataset.msg);
    SFX.click();
  });
});

// Squad Mode Toggle (Co-op vs Mole Mode)
ui.protoBtns?.forEach(btn => {
  btn.addEventListener("click", () => {
    if (sbRoom.isConnected() && !sbRoom.isHost) {
      showToast("Only the room Host can change Squad Mode.", true);
      return;
    }
    selectedMoleMode = btn.dataset.mole === "true";
    renderProtocolUI();
    refreshVoicePreview();
    if (sbRoom.isConnected() && sbRoom.isHost) {
      sbRoom.hostSyncLobbySettings({ difficulty: selectedDiff, moleMode: selectedMoleMode });
    }
    SFX.click();
  });
});

// How to Play Modal
ui.briefingOpenBtn?.addEventListener("click", () => {
  SFX.click();
  ui.briefingModal?.classList.remove("hidden");
});
ui.briefingCloseBtn?.addEventListener("click", () => ui.briefingModal?.classList.add("hidden"));

// Defuser 1-Time Accuse Mole Modal
ui.hudAccuseBtn?.addEventListener("click", () => {
  if (!gameState.active || gameState.role !== "defuser" || !gameState.moleMode || gameState.accuseUsed) return;
  const suspects = Object.entries(gameState.squadRoles || {})
    .filter(([, r]) => r.startsWith("expert"))
    .map(([id, r]) => ({ id, role: r, name: gameState.playerNames?.[id] || id }));

  ui.accuseList.innerHTML = suspects.map(s => `
    <button type="button" class="accuse-target-btn" data-suspect="${s.id}">
      <span>${escapeHtml(s.name)} <small class="muted">(${s.role.toUpperCase()})</small></span>
      <span>🎯 ACCUSE</span>
    </button>
  `).join("");

  ui.accuseList.querySelectorAll(".accuse-target-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      const suspectId = btn.dataset.suspect;
      const suspectName = gameState.playerNames?.[suspectId] || suspectId;
      gameState.accuseUsed = true;
      ui.hudAccuseBtn.disabled = true;
      ui.accuseModal.classList.add("hidden");

      if (suspectId === gameState.moleId) {
        gameState.moleCaught = true;
        gameState.timeLeft += 30;
        SFX.moduleSolved();
        updateDefuserHud();
        showToast(`🎯 MOLE EXPOSED: ${suspectName} was the Saboteur! (+30s bonus)`);
        sbRoom.broadcastGameEvent("MOLE_CAUGHT", { suspectId, suspectName });
      } else {
        sbRoom.broadcastGameEvent("MOLE_WRONG", { suspectId, suspectName });
        registerStrike(`False Mole accusation (${suspectName} is LOYAL)`);
      }
    });
  });

  SFX.click();
  ui.accuseModal.classList.remove("hidden");
});
ui.accuseCloseBtn?.addEventListener("click", () => ui.accuseModal?.classList.add("hidden"));

function returnToLobby() {
  gameState.active = false;
  sbRoom.clearActiveRound();
  clearInterval(tickInterval);
  ui.hudLayer.classList.add("hidden");
  ui.expertLayer.classList.add("hidden");
  ui.manualDrawer.classList.add("hidden");
  ui.debriefModal.classList.add("hidden");
  ui.blackoutOverlay.classList.add("hidden");
  ui.lobbyOverlay.classList.remove("hidden");
  scene3d.setBlackout(false);
  loadLobbyShowcase();
  SFX.click();
}

// Nightmare Blackout Cursor Flashlight Tracking (Auto-rotation aware!)
window.addEventListener("pointermove", (e) => {
  if (ui.blackoutOverlay.classList.contains("hidden")) return;
  const lp = getLogicalPointer(e.clientX, e.clientY, viewportRoot);
  ui.blackoutOverlay.style.setProperty("--fx", `${lp.x}px`);
  ui.blackoutOverlay.style.setProperty("--fy", `${lp.y}px`);
}, { passive: true });

// Keyboard Hotkeys (1-6 Face Dock, M Manual Drawer, Left/Right Book Page Turn)
window.addEventListener("keydown", (e) => {
  if (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA" || e.target.tagName === "SELECT") return;

  if (gameState.active) {
    if (gameState.role === "solo" && e.key.toLowerCase() === "m") {
      toggleManualDrawer();
      return;
    }
    const bookVisible = gameState.role.startsWith("expert") || !ui.manualDrawer.classList.contains("hidden");
    if (bookVisible) {
      const targetBook = gameState.role.startsWith("expert") ? expertBook : soloBook;
      if (e.key === "ArrowRight") targetBook.goTo(targetBook.currentSpread + 1);
      if (e.key === "ArrowLeft") targetBook.goTo(targetBook.currentSpread - 1);
    }
    if (!gameState.role.startsWith("expert")) {
      const faceMap = { "1": "front", "2": "top", "3": "left", "4": "right", "5": "close", "6": "back" };
      if (faceMap[e.key]) {
        scene3d.snapCamera(faceMap[e.key]);
        ui.faceDockBtns.forEach(b => b.classList.toggle("active", b.dataset.face === faceMap[e.key]));
        SFX.click();
      }
    }
  }
});

// ===========================================================================
// BOOTSTRAP INITIAL STATE
// ===========================================================================
function init() {
  applyAutoLandscape();
  refreshProfileChip();
  ui.voiceSeed.value = randomSeedCode(6);
  ui.voiceRosterInput.value = `${profile.callsign}, VIPER, GHOST`;
  renderDifficultySpecs(selectedDiff);
  renderProtocolUI();
  refreshVoicePreview();

  // Hydrate Supabase config (config.js takes priority, fallback to localStorage)
  let savedSb = { url: "", anonKey: "" };
  try {
    savedSb = JSON.parse(localStorage.getItem(CONFIG_STORAGE_KEY) || "{}");
  } catch { /* ignore */ }
  ui.sbUrl.value = SUPABASE_CONFIG.url || savedSb.url || "";
  ui.sbKey.value = SUPABASE_CONFIG.anonKey || savedSb.anonKey || "";
  const credRow = $("sb-cred-row");
  if (credRow && SUPABASE_CONFIG.url && SUPABASE_CONFIG.anonKey) {
    credRow.classList.add("hidden");
  }

  // Handle ?room=CODE invite URL
  const params = new URLSearchParams(window.location.search);
  const inviteRoom = params.get("room");
  if (inviteRoom) {
    ui.sbRoomCode.value = inviteRoom.toUpperCase();
    document.querySelector('.tab-btn[data-tab="live"]')?.click();
    showToast(`Room invite detected: ${inviteRoom.toUpperCase()}`);
  } else {
    ui.sbRoomCode.value = randomSeedCode(5);
  }

  loadLobbyShowcase();
  if (!profile.setupComplete) {
    openSetupModal();
  }
}

init();
