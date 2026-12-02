import { PROFILE_STORAGE_KEY, DIFFICULTIES } from "./config.js";

export const RANKS = [
  { name: "Recruit",         minXp: 0,    insignia: "I" },
  { name: "EOD Tech",        minXp: 150,  insignia: "II" },
  { name: "Wire Specialist", minXp: 400,  insignia: "III" },
  { name: "Bomb Corporal",   minXp: 800,  insignia: "IV" },
  { name: "Field Captain",   minXp: 1400, insignia: "V" },
  { name: "Ordnance Major",  minXp: 2300, insignia: "VI" },
  { name: "Ghost Defuser",   minXp: 3600, insignia: "VII" }
];

export const PATCHES = [
  {
    id: "crosshair",
    name: "Zero Margin",
    svg: `<svg viewBox="0 0 64 64"><circle cx="32" cy="32" r="24" fill="#181c22" stroke="#e5484d" stroke-width="3"/><circle cx="32" cy="32" r="14" fill="none" stroke="#f5a623" stroke-width="2"/><path d="M32 4v12M32 48v12M4 32h12M48 32h12" stroke="#e5484d" stroke-width="3"/><circle cx="32" cy="32" r="4" fill="#36d399"/></svg>`
  },
  {
    id: "snips",
    name: "Snip Line",
    svg: `<svg viewBox="0 0 64 64"><polygon points="32,4 58,18 58,46 32,60 6,46 6,18" fill="#181c22" stroke="#f5a623" stroke-width="3"/><path d="M18 44 L44 18 M46 44 L20 18" stroke="#e5484d" stroke-width="4" stroke-linecap="round"/><circle cx="32" cy="32" r="5" fill="#e9edf2"/></svg>`
  },
  {
    id: "skull",
    name: "Deadman",
    svg: `<svg viewBox="0 0 64 64"><rect x="6" y="6" width="52" height="52" rx="12" fill="#181c22" stroke="#9aa4b2" stroke-width="3"/><circle cx="32" cy="28" r="14" fill="#e9edf2"/><circle cx="26" cy="26" r="3.5" fill="#111"/><circle cx="38" cy="26" r="3.5" fill="#111"/><rect x="25" y="40" width="14" height="9" rx="2" fill="#e9edf2"/><path d="M29 40v9M35 40v9" stroke="#111" stroke-width="2"/></svg>`
  },
  {
    id: "shield",
    name: "Blast Shield",
    svg: `<svg viewBox="0 0 64 64"><path d="M32 5 L54 14 V33 C54 46 44 55 32 60 C20 55 10 46 10 33 V14 Z" fill="#181c22" stroke="#36d399" stroke-width="3"/><path d="M32 16 L43 32 L32 48 L21 32 Z" fill="#36d399" opacity="0.85"/></svg>`
  },
  {
    id: "bolt",
    name: "Live Circuit",
    svg: `<svg viewBox="0 0 64 64"><circle cx="32" cy="32" r="26" fill="#181c22" stroke="#38bdf8" stroke-width="3"/><polygon points="35,10 18,35 31,35 28,54 46,28 33,28" fill="#f5c542"/></svg>`
  },
  {
    id: "radio",
    name: "Signal Corps",
    svg: `<svg viewBox="0 0 64 64"><rect x="8" y="8" width="48" height="48" rx="8" fill="#181c22" stroke="#a855f7" stroke-width="3"/><path d="M16 32 Q24 18 32 32 T48 32" fill="none" stroke="#36d399" stroke-width="3.5"/><circle cx="32" cy="32" r="4" fill="#f5a623"/></svg>`
  }
];

export const MEDALS = [
  { id: "first_defusal",   name: "First Cut",        desc: "Defuse your first bomb." },
  { id: "flawless",        name: "Clean Hands",      desc: "Defuse a bomb with 0 strikes." },
  { id: "buzzer_beater",   name: "Last Second",      desc: "Defuse with under 15s remaining." },
  { id: "veteran_clear",   name: "Veteran EOD",      desc: "Clear a Veteran mission." },
  { id: "nightmare_clear", name: "Blackout Ghost",   desc: "Clear a Nightmare mission." },
  { id: "squad_veteran",   name: "Squad Comm",       desc: "Complete 3 multiplayer rounds." }
];

function defaultProfile() {
  return {
    callsign: "OP-" + Math.floor(100 + Math.random() * 899),
    patchId: "crosshair",
    xp: 0,
    wins: 0,
    losses: 0,
    flawlessWins: 0,
    mpRounds: 0,
    bestTimeLeft: 0,
    medals: [],
    history: []
  };
}

export function loadProfile() {
  try {
    const raw = localStorage.getItem(PROFILE_STORAGE_KEY);
    if (!raw) return defaultProfile();
    const parsed = JSON.parse(raw);
    return { ...defaultProfile(), ...parsed };
  } catch {
    return defaultProfile();
  }
}

export function saveProfile(profile) {
  try {
    localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(profile));
  } catch {
    // Ignore storage quota errors in private browsing
  }
}

export function getRankInfo(xp) {
  let idx = 0;
  for (let i = 0; i < RANKS.length; i++) {
    if (xp >= RANKS[i].minXp) idx = i;
  }
  const current = RANKS[idx];
  const next = RANKS[idx + 1] || null;
  const pct = next
    ? Math.min(100, Math.round(((xp - current.minXp) / (next.minXp - current.minXp)) * 100))
    : 100;
  return { current, next, pct, idx };
}

export function recordMissionResult(profile, { won, difficulty, timeLeft, strikes, mode, role, seed, revision }) {
  const diff = DIFFICULTIES[difficulty] || DIFFICULTIES.veteran;
  const prevRank = getRankInfo(profile.xp).current.name;

  let xpGain = won ? diff.xpWin : diff.xpLoss;
  if (won && strikes === 0) xpGain += 60;
  if (won && timeLeft <= 15) xpGain += 45;

  profile.xp += xpGain;
  if (won) {
    profile.wins += 1;
    if (strikes === 0) profile.flawlessWins += 1;
    if (timeLeft > profile.bestTimeLeft) profile.bestTimeLeft = Math.round(timeLeft);
  } else {
    profile.losses += 1;
  }
  if (mode !== "solo") profile.mpRounds += 1;

  const newMedals = [];
  const grant = (id) => {
    if (!profile.medals.includes(id)) {
      profile.medals.push(id);
      const m = MEDALS.find(x => x.id === id);
      if (m) newMedals.push(m);
    }
  };

  if (won) {
    grant("first_defusal");
    if (strikes === 0) grant("flawless");
    if (timeLeft <= 15) grant("buzzer_beater");
    if (difficulty === "veteran") grant("veteran_clear");
    if (difficulty === "nightmare") grant("nightmare_clear");
  }
  if (profile.mpRounds >= 3) grant("squad_veteran");

  profile.history.unshift({
    ts: Date.now(),
    won,
    difficulty,
    timeLeft: Math.max(0, Math.round(timeLeft)),
    strikes,
    mode,
    role,
    seed,
    revision
  });
  profile.history = profile.history.slice(0, 8);
  saveProfile(profile);

  const newRank = getRankInfo(profile.xp).current.name;
  return {
    xpGain,
    rankedUp: newRank !== prevRank,
    newRank,
    newMedals
  };
}

export function getPatchSvg(patchId) {
  return (PATCHES.find(p => p.id === patchId) || PATCHES[0]).svg;
}
