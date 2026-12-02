/**
 * Deadman's Circuit v8 — Deterministic Seed-Bound Per-Round Rule Engine
 * Every round's seed + difficulty builds a fresh RuleBook (REV-XXX) AND matching
 * authoritative module validators so memorizing old rules never works.
 */

export function fnv1a(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function pick(rng, arr) {
  return arr[Math.floor(rng() * arr.length)];
}

export function shuffle(rng, arr) {
  const out = arr.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export function randomSeedCode(len = 6) {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let out = "";
  for (let i = 0; i < len; i++) out += chars[Math.floor(Math.random() * chars.length)];
  return out;
}

export const WIRE_COLORS = ["red", "blue", "yellow", "white", "black"];
export const WIRE_HEX = {
  red: "#d93636",
  blue: "#2b6ee8",
  yellow: "#e6b822",
  white: "#e9edf2",
  black: "#252930"
};

export const BUTTON_COLORS = ["red", "blue", "yellow", "white"];
export const BUTTON_LABELS = ["ABORT", "DETONATE", "HOLD", "PRESS", "ARM"];
export const STRIP_COLORS = ["blue", "yellow", "red", "white", "green"];

export const GLYPH_POOL = [
  { id: "omega",  sym: "Ω", name: "Omega" },
  { id: "psi",    sym: "Ψ", name: "Psi" },
  { id: "lambda", sym: "Λ", name: "Lambda" },
  { id: "sigma",  sym: "Σ", name: "Sigma" },
  { id: "phi",    sym: "Φ", name: "Phi" },
  { id: "delta",  sym: "Δ", name: "Delta" },
  { id: "theta",  sym: "Θ", name: "Theta" },
  { id: "xi",     sym: "Ξ", name: "Xi" },
  { id: "pi",     sym: "Π", name: "Pi" },
  { id: "star",   sym: "✦", name: "Star" },
  { id: "hollow", sym: "◇", name: "Diamond" },
  { id: "trident",sym: "⋔", name: "Fork" },
  { id: "pilcrow",sym: "¶", name: "Pilcrow" },
  { id: "section",sym: "§", name: "Section" },
  { id: "anchor", sym: "⚓", name: "Anchor" },
  { id: "bolt",   sym: "⚡", name: "Bolt" }
];

export const SIMON_COLORS = ["red", "blue", "green", "yellow"];
export const SIMON_HEX = {
  red: "#ef3b3b",
  blue: "#2d7eff",
  green: "#24cc6a",
  yellow: "#f2c929"
};

export const INDICATORS = ["FRK", "CAR", "SIG", "BOB"];

export const RADIO_CALLSIGNS = [
  { word: "VORTEX", morse: "...- --- .-. - . -..-" },
  { word: "CIPHER", morse: "-.-. .. .--. .... . .-." },
  { word: "SHIELD", morse: "... .... .. . .-.. -.." },
  { word: "VECTOR", morse: "...- . -.-. - --- .-." },
  { word: "COBALT", morse: "-.-. --- -... .- .-.. -" },
  { word: "QUARTZ", morse: "--.- ..- .- .-. - --.." },
  { word: "SIGNAL", morse: "... .. --. -. .- .-.." },
  { word: "BREACH", morse: "-... .-. . .- -.-. ...." },
  { word: "PRISM",  morse: ".--. .-. .. ... --" },
  { word: "ANVIL",  morse: ".- -. ...- .. .-.." }
];

export const RADIO_FREQS = [3.505, 3.515, 3.522, 3.532, 3.542, 3.555, 3.565, 3.575, 3.582, 3.595];

/**
 * Generates a fresh, deterministic per-round RuleBook bound to (seed, difficulty).
 */
export function generateRuleBook(seed, difficulty = "veteran") {
  const normSeed = String(seed || "DEMO01").trim().toUpperCase();
  const rng = mulberry32(fnv1a(`RULES::${normSeed}::${difficulty}::v8`));

  // Revision code shown on both bomb badge & book stamp
  const revNum = 100 + Math.floor(rng() * 899);
  const revLetter = String.fromCharCode(65 + Math.floor(rng() * 26));
  const revision = `REV-${revNum}${revLetter}`;

  // 1) WIRES RULES (4, 5, and 6-wire dynamic branches + Strike Override)
  const wireColorsShuffled = shuffle(rng, WIRE_COLORS);
  const wTarget1 = wireColorsShuffled[0];
  const wTarget2 = wireColorsShuffled[1];
  const wTarget3 = wireColorsShuffled[2];
  const wTarget4 = wireColorsShuffled[3];
  const wParity = rng() < 0.5 ? "odd" : "even";
  const wStrikeShift = pick(rng, ["next", "prev", "reverse"]);

  const wires = {
    primaryColor: wTarget1,
    secondaryColor: wTarget2,
    tertiaryColor: wTarget3,
    quaternaryColor: wTarget4,
    serialParity: wParity,
    parallelColor: wTarget4,
    strikeShift: wStrikeShift, // if strikes >= 1, shift resolved index!
    rules4: [
      { id: "4a", text: `More than one ${wTarget1.toUpperCase()} wire AND last serial digit is ${wParity.toUpperCase()} → cut the LAST ${wTarget1.toUpperCase()} wire.` },
      { id: "4b", text: `Last wire is ${wTarget2.toUpperCase()} AND zero ${wTarget1.toUpperCase()} wires → cut the FIRST wire.` },
      { id: "4c", text: `Exactly one ${wTarget3.toUpperCase()} wire → cut the FIRST wire.` },
      { id: "4d", text: `More than one ${wTarget2.toUpperCase()} wire → cut the LAST wire.` },
      { id: "4e", text: `Otherwise → cut the SECOND wire.` }
    ],
    rules5: [
      { id: "5a", text: `Last wire is ${wTarget4.toUpperCase()} AND last serial digit is ${wParity.toUpperCase()} → cut the FOURTH wire.` },
      { id: "5b", text: `Exactly one ${wTarget1.toUpperCase()} wire AND more than one ${wTarget2.toUpperCase()} wire → cut the FIRST wire.` },
      { id: "5c", text: `Zero ${wTarget4.toUpperCase()} wires AND Parallel DB-25 port present → cut the SECOND wire.` },
      { id: "5d", text: `Otherwise → cut the THIRD wire.` }
    ],
    rules6: [
      { id: "6a", text: `Zero ${wTarget2.toUpperCase()} wires AND last serial digit is ${wParity.toUpperCase()} → cut the THIRD wire.` },
      { id: "6b", text: `Exactly one ${wTarget2.toUpperCase()} wire AND more than one ${wTarget3.toUpperCase()} wire → cut the FOURTH wire.` },
      { id: "6c", text: `Zero ${wTarget1.toUpperCase()} wires → cut the LAST wire.` },
      { id: "6d", text: `Otherwise → cut the FOURTH wire.` }
    ],
    strikeNote:
      wStrikeShift === "next"
        ? "STRIKE OVERRIDE (1+ Strikes): Shift the target wire +1 position down (wraps last → first)."
        : wStrikeShift === "prev"
          ? "STRIKE OVERRIDE (1+ Strikes): Shift the target wire −1 position up (wraps first → last)."
          : "STRIKE OVERRIDE (1+ Strikes): Invert wire numbering (1st ↔ Last, 2nd ↔ 2nd-to-last)."
  };

  // 2) PUSH BUTTON RULES
  const btnImmediateColor = pick(rng, BUTTON_COLORS);
  const btnImmediateLabel = pick(rng, BUTTON_LABELS);
  const btnHoldColor = pick(rng, BUTTON_COLORS.filter(c => c !== btnImmediateColor));
  const btnHoldLabel = pick(rng, BUTTON_LABELS.filter(l => l !== btnImmediateLabel));
  const btnLitIndTap = pick(rng, INDICATORS);
  const btnLitIndHold = pick(rng, INDICATORS.filter(i => i !== btnLitIndTap));
  const btnMinBatTap = pick(rng, [2, 3]);

  const stripDigitsPool = shuffle(rng, [1, 2, 3, 4, 5, 6, 7, 8, 9]);
  const stripMap = {};
  STRIP_COLORS.forEach((sc, idx) => {
    stripMap[sc] = stripDigitsPool[idx];
  });
  const stripStrikeDelta = pick(rng, [1, 2]);

  const button = {
    holdColor: btnHoldColor,
    holdLabel: btnHoldLabel,
    tapLabel: btnImmediateLabel,
    tapColor: btnImmediateColor,
    litIndHold: btnLitIndHold,
    litIndTap: btnLitIndTap,
    minBatTap: btnMinBatTap,
    stripMap,
    stripStrikeDelta,
    rules: [
      `1. If button is ${btnHoldColor.toUpperCase()} and says "${btnHoldLabel}" → HOLD button and read strip.`,
      `2. If batteries ≥ ${btnMinBatTap} and button says "${btnImmediateLabel}" → TAP immediately.`,
      `3. If button is ${btnImmediateColor.toUpperCase()} and Lit Indicator "${btnLitIndHold}" is on → HOLD button.`,
      `4. If batteries ≥ 2 and Lit Indicator "${btnLitIndTap}" is on → TAP immediately.`,
      `5. If button is ${btnImmediateColor.toUpperCase()} and says "${btnImmediateLabel}" → TAP immediately.`,
      `6. Otherwise → HOLD button and release on the matching timer digit.`
    ],
    strikeNote: `STRIKE OVERRIDE (1+ Strikes): Add +${stripStrikeDelta} (mod 10) to the required strip release digit.`
  };

  // 3) SYMBOL KEYPAD (4 randomized 6-symbol columns from 16-glyph pool)
  const columns = [];
  for (let c = 0; c < 4; c++) {
    columns.push(shuffle(rng, GLYPH_POOL).slice(0, 6));
  }
  const keypadStrikeReverse = rng() < 0.5;
  const keypad = {
    columns,
    strikeReverse: keypadStrikeReverse,
    strikeNote: keypadStrikeReverse
      ? "STRIKE OVERRIDE (1+ Strikes): Enter the 4 matching column symbols in REVERSE order (bottom → top)."
      : "STRIKE OVERRIDE (1+ Strikes): Swap the 1st and 4th symbols in the column order."
  };

  // 4) SIMON SAYS (non-identity bijections for Vowel/No-Vowel × 0/1/2 strikes)
  function randomDerangement(arr) {
    for (let tries = 0; tries < 25; tries++) {
      const s = shuffle(rng, arr);
      if (s.every((v, i) => v !== arr[i])) return s;
    }
    return [arr[1], arr[2], arr[3], arr[0]];
  }
  function makeMap() {
    const d = randomDerangement(SIMON_COLORS);
    const m = {};
    SIMON_COLORS.forEach((c, i) => { m[c] = d[i]; });
    return m;
  }
  const simon = {
    vowel: [makeMap(), makeMap(), makeMap()],
    noVowel: [makeMap(), makeMap(), makeMap()]
  };

  // 5) FREQUENCY RADIO TUNER (6 active callsigns mapped to frequencies + edgework shift)
  const activeCallsigns = shuffle(rng, RADIO_CALLSIGNS).slice(0, 6);
  const assignedFreqs = shuffle(rng, RADIO_FREQS).slice(0, 6).sort((a, b) => a - b);
  const radioTable = activeCallsigns.map((cs, i) => ({
    word: cs.word,
    morse: cs.morse,
    freqIdx: RADIO_FREQS.indexOf(assignedFreqs[i]),
    freq: assignedFreqs[i]
  }));
  const radioShiftInd = pick(rng, INDICATORS);
  const radioShiftDir = pick(rng, [1, -1]);
  const radioShiftSerialOdd = pick(rng, [1, -1]);

  const radio = {
    table: radioTable,
    shiftIndicator: radioShiftInd,
    shiftDir: radioShiftDir,
    shiftSerialOdd: radioShiftSerialOdd,
    notes: [
      `Tune to the base frequency for the transmitting callsign, then apply Edgework Shifts:`,
      `• If Lit Indicator "${radioShiftInd}" is ON: shift ${radioShiftDir > 0 ? "+1 step RIGHT" : "−1 step LEFT"} on the dial.`,
      `• If Parallel DB-25 port is present AND last serial digit is ODD: shift ${radioShiftSerialOdd > 0 ? "+1 step RIGHT" : "−1 step LEFT"} on the dial.`,
      `• Clamped to dial ends (3.505 – 3.595 MHz). Press TX to lock.`
    ]
  };

  // 6) THERMAL OVERPRESSURE VENT (Needy Back-Face Module)
  const ventInvertInd = pick(rng, INDICATORS);
  const vent = {
    invertIndicator: ventInvertInd,
    rules: [
      `When the Thermal Vent alarm sounds on the Back Face (Face 6), respond before the vent countdown hits 00.`,
      `• Prompt "VENT GAS?" → Press YES (VENT).`,
      `• Prompt "DETONATE?" → Press NO (HOLD).`,
      `• OVERRIDE: If Lit Indicator "${ventInvertInd}" is ON, INVERT both responses (YES ↔ NO)!`
    ]
  };

  return {
    seed: normSeed,
    difficulty,
    revision,
    wires,
    button,
    keypad,
    simon,
    radio,
    vent
  };
}

/**
 * Generates deterministic Bomb Hardware & Puzzle State from (seed, difficulty, ruleBook).
 */
export function generateBombInstance(seed, difficulty, ruleBook) {
  const normSeed = String(seed || "DEMO01").trim().toUpperCase();
  const rng = mulberry32(fnv1a(`BOMB::${normSeed}::${difficulty}::v8`));

  // Edgework
  const letters = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  const digits = "0123456789";
  let serial = "";
  for (let i = 0; i < 5; i++) {
    serial += rng() < 0.65 ? letters[Math.floor(rng() * letters.length)] : digits[Math.floor(rng() * digits.length)];
  }
  const lastDigit = Math.floor(rng() * 10);
  serial += String(lastDigit);
  const hasVowel = /[AEIOU]/.test(serial);
  const serialOdd = lastDigit % 2 === 1;

  const batteries = 1 + Math.floor(rng() * 3); // 1..3
  const parallelPort = rng() < 0.5;
  const indicatorLabel = pick(rng, INDICATORS);
  const indicatorLit = rng() < 0.6;

  const edgework = {
    serial,
    lastDigit,
    hasVowel,
    serialOdd,
    batteries,
    parallelPort,
    indicatorLabel,
    indicatorLit
  };

  // Module 1: Wires (4, 5, or 6 wires)
  const wireCount = difficulty === "standard" ? pick(rng, [4, 5]) : pick(rng, [4, 5, 6]);
  const wireList = [];
  for (let i = 0; i < wireCount; i++) wireList.push(pick(rng, WIRE_COLORS));

  // Module 2: Push Button
  const buttonColor = pick(rng, BUTTON_COLORS);
  const buttonLabel = pick(rng, BUTTON_LABELS);
  const stripColor = pick(rng, STRIP_COLORS);

  // Module 3: Symbol Keypad (pick 1 of 4 columns, pick 4 symbols, shuffle on 2x2 pad)
  const colIdx = Math.floor(rng() * ruleBook.keypad.columns.length);
  const col = ruleBook.keypad.columns[colIdx];
  const chosenOrdered = [];
  const pickedIndices = shuffle(rng, [0, 1, 2, 3, 4, 5]).slice(0, 4).sort((a, b) => a - b);
  pickedIndices.forEach(idx => chosenOrdered.push(col[idx]));
  const padGlyphs = shuffle(rng, chosenOrdered);

  // Module 4: Simon Says (4-stage sequence; 3 stages on standard)
  const simonTotalStages = difficulty === "standard" ? 3 : 4;
  const simonSeq = [];
  for (let i = 0; i < simonTotalStages; i++) simonSeq.push(pick(rng, SIMON_COLORS));

  // Module 5: Radio Tuner
  const radioEntry = pick(rng, ruleBook.radio.table);

  return {
    seed: normSeed,
    difficulty,
    revision: ruleBook.revision,
    edgework,
    modules: {
      wires: {
        id: "wires",
        solved: false,
        colors: wireList,
        cut: wireList.map(() => false)
      },
      button: {
        id: "button",
        solved: false,
        color: buttonColor,
        label: buttonLabel,
        stripColor
      },
      keypad: {
        id: "keypad",
        solved: false,
        colIdx,
        glyphs: padGlyphs, // 4 glyphs placed on 2x2 grid
        pressedIds: []
      },
      simon: {
        id: "simon",
        solved: false,
        sequence: simonSeq,
        stage: 1, // 1..simonTotalStages
        inputIndex: 0
      },
      radio: {
        id: "radio",
        solved: false,
        word: radioEntry.word,
        morse: radioEntry.morse,
        baseFreqIdx: radioEntry.freqIdx,
        currentFreqIdx: Math.floor(rng() * RADIO_FREQS.length)
      }
    }
  };
}

// ===========================================================================
// AUTHORITATIVE MODULE EVALUATORS (read from RuleBook + Edgework + Strikes)
// ===========================================================================

export function solveWiresIndex(bomb, ruleBook, strikes = 0) {
  const colors = bomb.modules.wires.colors;
  const ew = bomb.edgework;
  const wr = ruleBook.wires;
  const n = colors.length;
  const count = (c) => colors.filter(x => x === c).length;
  const lastOf = (c) => colors.lastIndexOf(c);
  const parityMatches = (wr.serialParity === "odd") ? ew.serialOdd : !ew.serialOdd;

  let baseIdx = 0;
  if (n === 4) {
    if (count(wr.primaryColor) > 1 && parityMatches) baseIdx = lastOf(wr.primaryColor);
    else if (colors[n - 1] === wr.secondaryColor && count(wr.primaryColor) === 0) baseIdx = 0;
    else if (count(wr.tertiaryColor) === 1) baseIdx = 0;
    else if (count(wr.secondaryColor) > 1) baseIdx = n - 1;
    else baseIdx = 1;
  } else if (n === 5) {
    if (colors[n - 1] === wr.quaternaryColor && parityMatches) baseIdx = 3;
    else if (count(wr.primaryColor) === 1 && count(wr.secondaryColor) > 1) baseIdx = 0;
    else if (count(wr.quaternaryColor) === 0 && ew.parallelPort) baseIdx = 1;
    else baseIdx = 2;
  } else {
    if (count(wr.secondaryColor) === 0 && parityMatches) baseIdx = 2;
    else if (count(wr.secondaryColor) === 1 && count(wr.tertiaryColor) > 1) baseIdx = 3;
    else if (count(wr.primaryColor) === 0) baseIdx = n - 1;
    else baseIdx = 3;
  }

  if (strikes >= 1) {
    if (wr.strikeShift === "next") baseIdx = (baseIdx + 1) % n;
    else if (wr.strikeShift === "prev") baseIdx = (baseIdx - 1 + n) % n;
    else baseIdx = (n - 1) - baseIdx;
  }
  return baseIdx;
}

export function solveButtonAction(bomb, ruleBook, strikes = 0) {
  const b = bomb.modules.button;
  const ew = bomb.edgework;
  const br = ruleBook.button;

  let action = "hold";
  if (b.color === br.holdColor && b.label === br.holdLabel) {
    action = "hold";
  } else if (ew.batteries >= br.minBatTap && b.label === br.tapLabel) {
    action = "tap";
  } else if (b.color === br.tapColor && ew.indicatorLit && ew.indicatorLabel === br.litIndHold) {
    action = "hold";
  } else if (ew.batteries >= 2 && ew.indicatorLit && ew.indicatorLabel === br.litIndTap) {
    action = "tap";
  } else if (b.color === br.tapColor && b.label === br.tapLabel) {
    action = "tap";
  } else {
    action = "hold";
  }

  let releaseDigit = br.stripMap[b.stripColor];
  if (strikes >= 1) {
    releaseDigit = (releaseDigit + br.stripStrikeDelta) % 10;
  }
  return { action, releaseDigit };
}

export function solveKeypadOrder(bomb, ruleBook, strikes = 0) {
  const kp = bomb.modules.keypad;
  const col = ruleBook.keypad.columns[kp.colIdx];
  const padSet = new Set(kp.glyphs.map(g => g.id));
  const ordered = col.filter(g => padSet.has(g.id)).map(g => g.id);
  if (strikes >= 1) {
    if (ruleBook.keypad.strikeReverse) {
      return ordered.slice().reverse();
    } else {
      const swapped = ordered.slice();
      [swapped[0], swapped[3]] = [swapped[3], swapped[0]];
      return swapped;
    }
  }
  return ordered;
}

export function solveSimonExpectedColor(flashColor, bomb, ruleBook, strikes = 0) {
  const idx = Math.min(2, Math.max(0, strikes));
  const table = bomb.edgework.hasVowel ? ruleBook.simon.vowel[idx] : ruleBook.simon.noVowel[idx];
  return table[flashColor];
}

export function solveRadioFreqIndex(bomb, ruleBook) {
  const ew = bomb.edgework;
  const rr = ruleBook.radio;
  let idx = bomb.modules.radio.baseFreqIdx;
  if (ew.indicatorLit && ew.indicatorLabel === rr.shiftIndicator) {
    idx += rr.shiftDir;
  }
  if (ew.parallelPort && ew.serialOdd) {
    idx += rr.shiftSerialOdd;
  }
  return Math.max(0, Math.min(RADIO_FREQS.length - 1, idx));
}

export function solveVentAnswer(promptType, bomb, ruleBook) {
  // promptType: "VENT" (normal -> YES) or "DETONATE" (normal -> NO)
  let expectYes = promptType === "VENT";
  const ew = bomb.edgework;
  if (ew.indicatorLit && ew.indicatorLabel === ruleBook.vent.invertIndicator) {
    expectYes = !expectYes;
  }
  return expectYes ? "YES" : "NO";
}
