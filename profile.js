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
  // 6 Operator Avatars
  {
    id: "op_eod",
    name: "EOD Juggernaut",
    svg: `<svg viewBox="0 0 64 64"><rect width="64" height="64" rx="12" fill="#141a24"/><path d="M12 58 C12 43 20 38 32 38 C44 38 52 43 52 58 Z" fill="#334155"/><rect x="18" y="13" width="28" height="26" rx="11" fill="#475569" stroke="#f59e0b" stroke-width="2.5"/><rect x="22" y="21" width="20" height="9" rx="3" fill="#0ea5e9"/><rect x="24" y="23" width="8" height="2.5" rx="1" fill="#bae6fd" opacity="0.8"/><rect x="26" y="33" width="12" height="3" rx="1.5" fill="#1e293b"/></svg>`
  },
  {
    id: "op_nvg",
    name: "Night Ops",
    svg: `<svg viewBox="0 0 64 64"><rect width="64" height="64" rx="12" fill="#0f172a"/><path d="M12 58 C12 44 20 39 32 39 C44 39 52 44 52 58 Z" fill="#1e293b"/><circle cx="32" cy="27" r="14" fill="#334155"/><path d="M18 24 C18 14 46 14 46 24 Z" fill="#0f172a" stroke="#36d399" stroke-width="2"/><circle cx="24" cy="26" r="4.5" fill="#111827" stroke="#36d399" stroke-width="2"/><circle cx="32" cy="24" r="4" fill="#111827" stroke="#36d399" stroke-width="2"/><circle cx="40" cy="26" r="4.5" fill="#111827" stroke="#36d399" stroke-width="2"/><circle cx="24" cy="26" r="2" fill="#36d399"/><circle cx="32" cy="24" r="1.8" fill="#36d399"/><circle cx="40" cy="26" r="2" fill="#36d399"/></svg>`
  },
  {
    id: "op_cyber",
    name: "Cyber Tech",
    svg: `<svg viewBox="0 0 64 64"><rect width="64" height="64" rx="12" fill="#131629"/><path d="M12 58 C13 44 21 39 32 39 C43 39 51 44 52 58 Z" fill="#1e1b4b"/><circle cx="32" cy="26" r="13" fill="#cbd5e1"/><path d="M19 24 C20 14 44 14 45 24 L45 19 C43 11 21 11 19 19 Z" fill="#0f172a"/><rect x="20" y="22" width="24" height="7" rx="3" fill="#0f172a" stroke="#a855f7" stroke-width="2"/><path d="M23 25.5 H41" stroke="#38bdf8" stroke-width="2.5" stroke-linecap="round"/><path d="M27 33 Q32 36 37 33" fill="none" stroke="#334155" stroke-width="2" stroke-linecap="round"/></svg>`
  },
  {
    id: "op_hazmat",
    name: "Hazmat Specialist",
    svg: `<svg viewBox="0 0 64 64"><rect width="64" height="64" rx="12" fill="#1c1917"/><path d="M12 58 C12 43 20 38 32 38 C44 38 52 43 52 58 Z" fill="#ca8a04"/><rect x="17" y="12" width="30" height="28" rx="12" fill="#eab308" stroke="#fef08a" stroke-width="2"/><rect x="21" y="18" width="22" height="12" rx="4" fill="#1e293b"/><circle cx="25" cy="34" r="4" fill="#334155" stroke="#94a3b8" stroke-width="1.5"/><circle cx="39" cy="34" r="4" fill="#334155" stroke="#94a3b8" stroke-width="1.5"/><rect x="29" y="32" width="6" height="5" rx="1.5" fill="#1e293b"/></svg>`
  },
  {
    id: "op_comms",
    name: "Signal Officer",
    svg: `<svg viewBox="0 0 64 64"><rect width="64" height="64" rx="12" fill="#0d1b1e"/><path d="M12 58 C13 44 21 39 32 39 C43 39 51 44 52 58 Z" fill="#1e3a3a"/><circle cx="32" cy="27" r="13" fill="#e2e8f0"/><path d="M17 25 A15 15 0 0 1 47 25" fill="none" stroke="#f59e0b" stroke-width="3.5"/><rect x="14" y="22" width="5" height="10" rx="2" fill="#f59e0b"/><rect x="45" y="22" width="5" height="10" rx="2" fill="#f59e0b"/><circle cx="27" cy="26" r="2.2" fill="#0f172a"/><circle cx="37" cy="26" r="2.2" fill="#0f172a"/><path d="M46 30 Q42 35 35 34" fill="none" stroke="#94a3b8" stroke-width="2" stroke-linecap="round"/></svg>`
  },
  {
    id: "op_ghost",
    name: "Ghost Recon",
    svg: `<svg viewBox="0 0 64 64"><rect width="64" height="64" rx="12" fill="#18181b"/><path d="M12 58 C12 43 20 38 32 38 C44 38 52 43 52 58 Z" fill="#27272a"/><ellipse cx="32" cy="27" rx="13" ry="15" fill="#18181b" stroke="#e5484d" stroke-width="2.5"/><path d="M23 23 L29 25 L23 27 Z" fill="#f8fafc"/><path d="M41 23 L35 25 L41 27 Z" fill="#f8fafc"/><path d="M25 34 H39 M28 32 V37 M32 32 V37 M36 32 V37" stroke="#e2e8f0" stroke-width="1.8" stroke-linecap="round"/></svg>`
  },
  // 6 Tactical Emblems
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
  { id: "squad_veteran",   name: "Squad Comm",       desc: "Complete 3 multiplayer rounds." },
  { id: "hot_streak",      name: "Unstoppable",      desc: "Reach a 3-mission win streak." }
];

function defaultProfile() {
  return {
    callsign: "OP-" + Math.floor(100 + Math.random() * 899),
    patchId: "op_eod",
    avatarData: "",
    setupComplete: false,
    xp: 0,
    wins: 0,
    losses: 0,
    flawlessWins: 0,
    mpRounds: 0,
    bestTimeLeft: 0,
    currentStreak: 0,
    bestStreak: 0,
    defuserPlayed: 0,
    defuserWins: 0,
    expertPlayed: 0,
    expertWins: 0,
    medals: [],
    history: []
  };
}

export function loadProfile() {
  try {
    const raw = localStorage.getItem(PROFILE_STORAGE_KEY);
    if (!raw) return defaultProfile();
    const parsed = JSON.parse(raw);
    const merged = { ...defaultProfile(), ...parsed };
    // Existing returning players with prior games don't get forced into first-time setup
    if (merged.wins + merged.losses > 0) merged.setupComplete = true;
    return merged;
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

export function getCompactStats(profile) {
  const rank = getRankInfo(profile.xp || 0).current;
  const wins = profile.wins || 0;
  const losses = profile.losses || 0;
  const total = wins + losses;
  const winRate = total ? Math.round((wins / total) * 100) : 0;
  return {
    rank: rank.name,
    insignia: rank.insignia,
    xp: profile.xp || 0,
    wins,
    losses,
    winRate,
    bestStreak: profile.bestStreak || 0,
    flawlessWins: profile.flawlessWins || 0
  };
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
    profile.currentStreak = (profile.currentStreak || 0) + 1;
    if (profile.currentStreak > (profile.bestStreak || 0)) {
      profile.bestStreak = profile.currentStreak;
    }
    if (strikes === 0) profile.flawlessWins += 1;
    if (timeLeft > profile.bestTimeLeft) profile.bestTimeLeft = Math.round(timeLeft);
  } else {
    profile.losses += 1;
    profile.currentStreak = 0;
  }

  if (mode !== "solo") profile.mpRounds += 1;
  if (role === "defuser" || role === "solo") {
    profile.defuserPlayed = (profile.defuserPlayed || 0) + 1;
    if (won) profile.defuserWins = (profile.defuserWins || 0) + 1;
  } else if (role && role.startsWith("expert")) {
    profile.expertPlayed = (profile.expertPlayed || 0) + 1;
    if (won) profile.expertWins = (profile.expertWins || 0) + 1;
  }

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
    if ((profile.currentStreak || 0) >= 3) grant("hot_streak");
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

export function renderAvatarHtml(avatarData, patchId, alt = "Operator Avatar") {
  if (typeof avatarData === "string" && avatarData.startsWith("data:image/") && avatarData.length <= 28000) {
    const safeAlt = String(alt || "Avatar").replace(/"/g, "&quot;");
    return `<img src="${avatarData}" alt="${safeAlt}" class="avatar-img" />`;
  }
  return getPatchSvg(patchId);
}

/**
 * Compresses an uploaded image file to a 96x96 center-cropped JPEG data URL (~3-6 KB)
 * so it fits cleanly inside localStorage and Supabase Realtime Presence payloads.
 */
export function compressAvatarFile(file) {
  return new Promise((resolve, reject) => {
    if (!file || !file.type || !file.type.startsWith("image/")) {
      reject(new Error("Please select an image file (PNG, JPG, WebP)."));
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Could not read image file."));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("Invalid image file."));
      img.onload = () => {
        const size = 96;
        const canvas = document.createElement("canvas");
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext("2d");
        const side = Math.min(img.width, img.height);
        const sx = (img.width - side) / 2;
        const sy = (img.height - side) / 2;
        ctx.drawImage(img, sx, sy, side, side, 0, 0, size, size);
        let dataUrl = canvas.toDataURL("image/jpeg", 0.72);
        if (dataUrl.length > 22000) {
          dataUrl = canvas.toDataURL("image/jpeg", 0.5);
        }
        resolve(dataUrl);
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}
