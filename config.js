/**
 * Deadman's Circuit v8.7 — Configuration & Constants
 * Preconfigured with Supabase Realtime (Broadcast + Presence) for 1-click lobbies.
 * (No database tables required — Broadcast & Presence work out of the box.)
 */
export const SUPABASE_CONFIG = {
  url: "https://tsrikcyaqfubofkuyzna.supabase.co",
  anonKey: "sb_publishable_B6iYM1uSaJT6H8qVxdDiww_10zDINpZ"
};

export const APP_VERSION = "8.7.0";
export const APP_TITLE = "Deadman's Circuit";
export const PROFILE_STORAGE_KEY = "deadmans_circuit_profile_v8";
export const CONFIG_STORAGE_KEY = "deadmans_circuit_sb_cfg_v8";

export const DIFFICULTIES = {
  standard: {
    id: "standard",
    label: "STANDARD",
    timeSec: 300,
    maxStrikes: 3,
    modulesCount: 5,
    hasThermalVent: false,
    ventIntervalSec: 0,
    strikeRate: [1.0, 1.15, 1.35],
    blackouts: false,
    xpWin: 120,
    xpLoss: 30,
    desc: "5:00 timer · 3 strikes · 5 regular modules · No thermal vent"
  },
  veteran: {
    id: "veteran",
    label: "VETERAN",
    timeSec: 255,
    maxStrikes: 3,
    modulesCount: 5,
    hasThermalVent: true,
    ventIntervalSec: 36,
    strikeRate: [1.0, 1.25, 1.55],
    blackouts: false,
    xpWin: 220,
    xpLoss: 50,
    desc: "4:15 timer · 3 strikes · 5 modules + Thermal Vent · 1.25×/1.55× strike clock"
  },
  nightmare: {
    id: "nightmare",
    label: "NIGHTMARE",
    timeSec: 210,
    maxStrikes: 2,
    modulesCount: 5,
    hasThermalVent: true,
    ventIntervalSec: 26,
    strikeRate: [1.0, 1.4, 1.75],
    blackouts: true,
    blackoutEverySec: 42,
    blackoutDurationSec: 3.8,
    xpWin: 400,
    xpLoss: 80,
    desc: "3:30 timer · 2 max strikes · Aggressive 26s Vent · Power Blackouts (flashlight)"
  }
};
