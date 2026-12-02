import { SFX } from "./audio.js";
import { SIMON_COLORS, SIMON_HEX, STRIP_COLORS, WIRE_HEX } from "./rules.js";

/**
 * Expert Partitioning Matrix:
 * Spreads:
 * 0: Cover & Index / Edgework Identification
 * 1: Chapter 1 — Wires (4/5/6-wire & Strike Override)
 * 2: Chapter 2 — Push Button & Strip Table
 * 3: Chapter 3 — Symbol Keypad (4 Columns)
 * 4: Chapter 4 — Simon Says (Vowel & No-Vowel Matrices)
 * 5: Chapter 5 — Frequency Radio & Thermal Vent
 */
export function getAllowedSpreads(role, totalPlayers, moleMode = false) {
  // Full book for Solo, 2-player Expert, or Mole Mode (overlapping pages so Loyal Experts can catch bluffs)
  if (role === "solo" || totalPlayers <= 2 || moleMode) return [0, 1, 2, 3, 4, 5];
  if (totalPlayers === 3) {
    // 1 Defuser + 2 Experts
    if (role === "expert1") return [0, 1, 2, 5];
    if (role === "expert2") return [0, 3, 4, 5];
  }
  if (totalPlayers >= 4) {
    // 1 Defuser + 3 Experts
    if (role === "expert1") return [0, 1, 2];
    if (role === "expert2") return [0, 3, 4];
    if (role === "expert3") return [0, 4, 5];
  }
  return [0, 1, 2, 3, 4, 5];
}

const TABS = [
  { spread: 0, label: "INDEX",  color: "#525c6b" },
  { spread: 1, label: "WIRES",  color: "#b83333" },
  { spread: 2, label: "BUTTON", color: "#c47d1e" },
  { spread: 3, label: "KEYPAD", color: "#2d6cb5" },
  { spread: 4, label: "SIMON",  color: "#228b54" },
  { spread: 5, label: "RADIO",  color: "#7c42b0" }
];

export class BookManual {
  constructor(mountEl, { onClose = null, isDrawer = false } = {}) {
    this.mountEl = mountEl;
    this.onClose = onClose;
    this.isDrawer = isDrawer;
    this.ruleBook = null;
    this.allowedSpreads = [0, 1, 2, 3, 4, 5];
    this.currentSpread = 0;
    this.pencilMode = false;
    this.marks = new Set(); // key: "spread:markId"
    this._flipping = false;
    this._touchStart = null;
    this._buildShell();
  }

  _buildShell() {
    this.mountEl.innerHTML = `
      <div class="book-topbar">
        <div class="book-meta">
          <span class="book-title-mini">DEADMAN'S CIRCUIT // EOD FIELD BINDER</span>
          <span class="book-rev-pill" data-el="revPill">REV-000</span>
          <span class="book-role-pill" data-el="rolePill">FULL EDITION</span>
        </div>
        <div class="book-tools">
          <button type="button" class="book-tool-btn" data-el="pencilBtn" title="Toggle Red Pencil Cross-Out Mode">✎ Pencil: OFF</button>
          <button type="button" class="book-tool-btn" data-el="clearMarksBtn" title="Erase Pencil Marks">Clear</button>
          ${this.isDrawer ? `<button type="button" class="book-tool-btn danger" data-el="closeBtn">✕ Close [M]</button>` : ""}
        </div>
      </div>
      <div class="book-desk">
        <div class="book-binding" data-el="binding">
          <div class="book-cover-edge">
            <div class="book-pages-stack">
              <div class="book-page book-left" data-el="leftPage"></div>
              <div class="book-spine-shadow"></div>
              <div class="book-page book-right" data-el="rightPage"></div>
              <div class="book-flip-sheet" data-el="flipSheet"></div>
            </div>
            <button type="button" class="page-curl curl-prev" data-el="prevBtn" title="Previous Spread (←)">◀</button>
            <button type="button" class="page-curl curl-next" data-el="nextBtn" title="Next Spread (→)">▶</button>
          </div>
          <div class="book-tabs" data-el="tabs"></div>
        </div>
      </div>
    `;

    this.el = {
      revPill: this.mountEl.querySelector('[data-el="revPill"]'),
      rolePill: this.mountEl.querySelector('[data-el="rolePill"]'),
      pencilBtn: this.mountEl.querySelector('[data-el="pencilBtn"]'),
      clearMarksBtn: this.mountEl.querySelector('[data-el="clearMarksBtn"]'),
      closeBtn: this.mountEl.querySelector('[data-el="closeBtn"]'),
      binding: this.mountEl.querySelector('[data-el="binding"]'),
      leftPage: this.mountEl.querySelector('[data-el="leftPage"]'),
      rightPage: this.mountEl.querySelector('[data-el="rightPage"]'),
      flipSheet: this.mountEl.querySelector('[data-el="flipSheet"]'),
      prevBtn: this.mountEl.querySelector('[data-el="prevBtn"]'),
      nextBtn: this.mountEl.querySelector('[data-el="nextBtn"]'),
      tabs: this.mountEl.querySelector('[data-el="tabs"]')
    };

    this.el.prevBtn.addEventListener("click", () => this.goTo(this.currentSpread - 1));
    this.el.nextBtn.addEventListener("click", () => this.goTo(this.currentSpread + 1));

    this.el.pencilBtn.addEventListener("click", () => {
      this.pencilMode = !this.pencilMode;
      this.el.pencilBtn.textContent = `✎ Pencil: ${this.pencilMode ? "ON" : "OFF"}`;
      this.el.pencilBtn.classList.toggle("active", this.pencilMode);
      this.el.binding.classList.toggle("pencil-active", this.pencilMode);
      SFX.click();
    });

    this.el.clearMarksBtn.addEventListener("click", () => {
      this.marks.clear();
      this.render();
      SFX.click();
    });

    if (this.el.closeBtn) {
      this.el.closeBtn.addEventListener("click", () => {
        if (this.onClose) this.onClose();
      });
    }

    // Delegated Pencil Mark click handler
    const onMarkClick = (e) => {
      if (!this.pencilMode) return;
      const target = e.target.closest("[data-mark]");
      if (!target) return;
      const key = `${this.currentSpread}:${target.dataset.mark}`;
      if (this.marks.has(key)) this.marks.delete(key);
      else this.marks.add(key);
      target.classList.toggle("marked", this.marks.has(key));
      SFX.click();
    };
    this.el.leftPage.addEventListener("click", onMarkClick);
    this.el.rightPage.addEventListener("click", onMarkClick);

    // Swipe support (auto-rotation aware!)
    this.el.binding.addEventListener("pointerdown", (e) => {
      if (e.target.closest("button")) return;
      this._touchStart = { x: e.clientX, y: e.clientY };
    });
    this.el.binding.addEventListener("pointerup", (e) => {
      if (!this._touchStart) return;
      const isRotated = document.getElementById("viewport-root")?.classList.contains("is-rotated");
      const dx = isRotated ? (e.clientY - this._touchStart.y) : (e.clientX - this._touchStart.x);
      this._touchStart = null;
      if (Math.abs(dx) > 55) {
        if (dx < 0) this.goTo(this.currentSpread + 1);
        else this.goTo(this.currentSpread - 1);
      }
    });

    this._renderTabs();
  }

  _renderTabs() {
    this.el.tabs.innerHTML = TABS.map(t => {
      const allowed = this.allowedSpreads.includes(t.spread);
      return `<button type="button" class="book-tab ${this.currentSpread === t.spread ? "active" : ""} ${allowed ? "" : "redacted-tab"}"
        style="--tab-col:${t.color}" data-spread="${t.spread}">
        <span>${t.label}${allowed ? "" : " 🔒"}</span>
      </button>`;
    }).join("");

    this.el.tabs.querySelectorAll(".book-tab").forEach(btn => {
      btn.addEventListener("click", () => this.goTo(Number(btn.dataset.spread)));
    });
  }

  setData(ruleBook, role = "solo", totalPlayers = 1, { moleMode = false, isMole = false } = {}) {
    this.ruleBook = ruleBook;
    this.allowedSpreads = getAllowedSpreads(role, totalPlayers, moleMode);
    this.marks.clear();
    this.currentSpread = 0;

    this.el.revPill.textContent = ruleBook.revision;
    if (isMole) {
      this.el.rolePill.textContent = "🕵️ SECRET MOLE (FULL MANUAL)";
      this.el.rolePill.classList.add("mole-pill");
    } else {
      this.el.rolePill.classList.remove("mole-pill");
      const roleLabel =
        role === "solo" ? "FULL EDITION (SOLO)" :
        moleMode ? `${role.toUpperCase()} · MOLE ACTIVE (FULL)` :
        totalPlayers <= 2 ? "FULL EDITION (2P EXPERT)" :
        `${role.toUpperCase()} (${this.allowedSpreads.length}/6 SECTIONS)`;
      this.el.rolePill.textContent = roleLabel;
    }

    this.el.revPill.classList.remove("stamp-flash");
    void this.el.revPill.offsetWidth;
    this.el.revPill.classList.add("stamp-flash");
    SFX.stampThud();

    this._renderTabs();
    this.render();
  }

  goTo(target) {
    if (this._flipping || target < 0 || target > 5 || target === this.currentSpread) return;
    const dir = target > this.currentSpread ? "next" : "prev";
    this._flipping = true;
    SFX.pageFlip();

    this.el.flipSheet.className = `book-flip-sheet flipping-${dir}`;
    setTimeout(() => {
      this.currentSpread = target;
      this._renderTabs();
      this.render();
    }, 150);
    setTimeout(() => {
      this.el.flipSheet.className = "book-flip-sheet";
      this._flipping = false;
    }, 330);
  }

  _isMarked(id) {
    return this.marks.has(`${this.currentSpread}:${id}`) ? "marked" : "";
  }

  render() {
    if (!this.ruleBook) return;
    const s = this.currentSpread;
    const rb = this.ruleBook;
    const allowed = this.allowedSpreads.includes(s);

    this.el.prevBtn.disabled = s === 0;
    this.el.nextBtn.disabled = s === 5;

    const pLeft = String(s * 2 + 1).padStart(2, "0");
    const pRight = String(s * 2 + 2).padStart(2, "0");

    if (!allowed) {
      const redactedHtml = (pageNum, title) => `
        <div class="page-head"><span>${title}</span><span>PAGE ${pageNum}</span></div>
        <div class="redacted-box">
          <div class="stamp-red">CLASSIFIED // REDACTED</div>
          <p class="redacted-sub">ASSIGNED TO ANOTHER EXPERT IN YOUR SQUAD</p>
          <div class="ink-bar w90"></div>
          <div class="ink-bar w75"></div>
          <div class="ink-bar w85"></div>
          <div class="ink-bar w60"></div>
          <div class="ink-bar w80"></div>
          <p class="page-foot-note">Communicate over voice chat to coordinate this module.</p>
        </div>
      `;
      this.el.leftPage.innerHTML = redactedHtml(pLeft, "SECTION RESTRICTED");
      this.el.rightPage.innerHTML = redactedHtml(pRight, "SECTION RESTRICTED");
      return;
    }

    if (s === 0) {
      this.el.leftPage.innerHTML = `
        <div class="page-head"><span>FIELD MANUAL</span><span>PAGE ${pLeft}</span></div>
        <div class="cover-emblem">
          <div class="stamp-red">TOP SECRET // EOD</div>
          <h2>DEADMAN'S CIRCUIT</h2>
          <p class="cover-sub">Ordnance Neutralization Field Binder</p>
          <div class="cover-rev-box">
            <div>ROUND REVISION</div>
            <strong>${rb.revision}</strong>
            <small>SEED: ${rb.seed} · ${rb.difficulty.toUpperCase()}</small>
          </div>
          <p class="cover-warn">⚠ Rules mutate every round. Confirm <strong>${rb.revision}</strong> matches the Defuser's chassis badge before calling any action.</p>
        </div>
      `;
      this.el.rightPage.innerHTML = `
        <div class="page-head"><span>HARDWARE EDGEWORK</span><span>PAGE ${pRight}</span></div>
        <h3>Chassis Inspection Checklist</h3>
        <p class="page-intro">Have the Defuser inspect the Left (Face 3) and Right (Face 4) side walls before touching any module:</p>
        <ul class="rule-list">
          <li data-mark="ew1" class="${this._isMarked("ew1")}"><strong>Serial Plate (Face 4):</strong> Note whether it contains a <em>VOWEL (A/E/I/O/U)</em> and whether the last digit is <em>ODD or EVEN</em>.</li>
          <li data-mark="ew2" class="${this._isMarked("ew2")}"><strong>Status Indicator (Face 4):</strong> Read the 3-letter tag (<em>FRK, CAR, SIG, BOB</em>) and confirm whether its LED is <em>LIT</em> or <em>UNLIT</em>.</li>
          <li data-mark="ew3" class="${this._isMarked("ew3")}"><strong>Battery Pack (Face 3):</strong> Count total 12V cells strapped to the left wall (1–3).</li>
          <li data-mark="ew4" class="${this._isMarked("ew4")}"><strong>Parallel Port (Face 3):</strong> Check if the blue DB-25 Parallel Port is installed.</li>
        </ul>
        <div class="override-callout">
          <strong>STRIKE PROTOCOL:</strong> Every strike speeds up the bomb clock AND triggers <em>STRIKE OVERRIDE</em> rules across Wires, Button, Keypad, and Simon Says.
        </div>
      `;
    } else if (s === 1) {
      const w = rb.wires;
      this.el.leftPage.innerHTML = `
        <div class="page-head"><span>CHAPTER 1 · WIRES</span><span>PAGE ${pLeft}</span></div>
        <h3>Wire Harnesses (Top → Bottom)</h3>
        <div class="mini-section">
          <h4>4 WIRES</h4>
          <ol class="rule-list">
            ${w.rules4.map(r => `<li data-mark="${r.id}" class="${this._isMarked(r.id)}">${r.text}</li>`).join("")}
          </ol>
        </div>
        <div class="mini-section">
          <h4>5 WIRES</h4>
          <ol class="rule-list">
            ${w.rules5.map(r => `<li data-mark="${r.id}" class="${this._isMarked(r.id)}">${r.text}</li>`).join("")}
          </ol>
        </div>
      `;
      this.el.rightPage.innerHTML = `
        <div class="page-head"><span>CHAPTER 1 · WIRES</span><span>PAGE ${pRight}</span></div>
        <div class="mini-section">
          <h4>6 WIRES</h4>
          <ol class="rule-list">
            ${w.rules6.map(r => `<li data-mark="${r.id}" class="${this._isMarked(r.id)}">${r.text}</li>`).join("")}
          </ol>
        </div>
        <div class="swatch-row">
          ${Object.entries(WIRE_HEX).map(([k, hex]) => `<span class="swatch"><i style="background:${hex}"></i>${k.toUpperCase()}</span>`).join("")}
        </div>
        <div class="override-callout">
          <div class="stamp-mini">STRIKE OVERRIDE</div>
          <p data-mark="wstr" class="${this._isMarked("wstr")}">${w.strikeNote}</p>
        </div>
      `;
    } else if (s === 2) {
      const b = rb.button;
      this.el.leftPage.innerHTML = `
        <div class="page-head"><span>CHAPTER 2 · PUSH BUTTON</span><span>PAGE ${pLeft}</span></div>
        <h3>Decision Tree (First Match Wins)</h3>
        <ul class="rule-list">
          ${b.rules.map((txt, i) => `<li data-mark="br${i}" class="${this._isMarked("br" + i)}">${txt}</li>`).join("")}
        </ul>
        <p class="page-foot-note"><strong>TAP:</strong> Press and release quickly (&lt; 0.35s).<br><strong>HOLD:</strong> Hold down until the side LED strip illuminates, then release on the exact digit.</p>
      `;
      this.el.rightPage.innerHTML = `
        <div class="page-head"><span>CHAPTER 2 · RELEASE STRIP</span><span>PAGE ${pRight}</span></div>
        <h3>Releasing a Held Button</h3>
        <p class="page-intro">Release when the countdown timer displays this digit in <em>any</em> position:</p>
        <table class="book-table">
          <thead><tr><th>Strip Color</th><th>Release Digit</th></tr></thead>
          <tbody>
            ${STRIP_COLORS.map(sc => `
              <tr data-mark="st_${sc}" class="${this._isMarked("st_" + sc)}">
                <td><span class="dot" style="background:${sc === "white" ? "#e5e7eb" : sc}"></span> ${sc.toUpperCase()}</td>
                <td><strong>${b.stripMap[sc]}</strong></td>
              </tr>`).join("")}
          </tbody>
        </table>
        <div class="override-callout">
          <div class="stamp-mini">STRIKE OVERRIDE</div>
          <p data-mark="bstr" class="${this._isMarked("bstr")}">${b.strikeNote}</p>
        </div>
      `;
    } else if (s === 3) {
      const kp = rb.keypad;
      const renderCols = (start, end) => `
        <div class="keypad-cols">
          ${kp.columns.slice(start, end).map((col, idx) => `
            <div class="kp-col">
              <div class="kp-col-head">COL ${start + idx + 1}</div>
              ${col.map((g, gi) => `
                <div class="kp-cell ${this._isMarked(`c${start + idx}_${gi}`)}" data-mark="c${start + idx}_${gi}">
                  <span class="kp-sym">${g.sym}</span>
                  <span class="kp-name">${g.name}</span>
                </div>
              `).join("")}
            </div>
          `).join("")}
        </div>
      `;
      this.el.leftPage.innerHTML = `
        <div class="page-head"><span>CHAPTER 3 · KEYPAD</span><span>PAGE ${pLeft}</span></div>
        <h3>Find the Single Matching Column</h3>
        <p class="page-intro">Only one column contains all 4 symbols on the keypad. Press them top → bottom.</p>
        ${renderCols(0, 2)}
      `;
      this.el.rightPage.innerHTML = `
        <div class="page-head"><span>CHAPTER 3 · KEYPAD</span><span>PAGE ${pRight}</span></div>
        ${renderCols(2, 4)}
        <div class="override-callout">
          <div class="stamp-mini">STRIKE OVERRIDE</div>
          <p data-mark="kpstr" class="${this._isMarked("kpstr")}">${kp.strikeNote}</p>
        </div>
      `;
    } else if (s === 4) {
      const renderSimonTable = (title, tables, prefix) => `
        <h3>${title}</h3>
        <table class="book-table simon-tbl">
          <thead>
            <tr>
              <th>Strikes</th>
              ${SIMON_COLORS.map(c => `<th><span class="dot" style="background:${SIMON_HEX[c]}"></span>${c[0].toUpperCase()}</th>`).join("")}
            </tr>
          </thead>
          <tbody>
            ${[0, 1, 2].map(st => `
              <tr data-mark="${prefix}${st}" class="${this._isMarked(prefix + st)}">
                <td><strong>${st}</strong></td>
                ${SIMON_COLORS.map(fc => {
                  const out = tables[st][fc];
                  return `<td><span class="sim-pill" style="background:${SIMON_HEX[out]}">${out.toUpperCase()}</span></td>`;
                }).join("")}
              </tr>
            `).join("")}
          </tbody>
        </table>
      `;
      this.el.leftPage.innerHTML = `
        <div class="page-head"><span>CHAPTER 4 · SIMON SAYS</span><span>PAGE ${pLeft}</span></div>
        <p class="page-intro">Translate each flashing lens color using the Serial Number vowel check and current strike count.</p>
        ${renderSimonTable("Serial HAS a Vowel (A,E,I,O,U)", rb.simon.vowel, "sv")}
      `;
      this.el.rightPage.innerHTML = `
        <div class="page-head"><span>CHAPTER 4 · SIMON SAYS</span><span>PAGE ${pRight}</span></div>
        ${renderSimonTable("Serial has NO Vowel", rb.simon.noVowel, "sn")}
        <div class="override-callout">
          <strong>NOTE:</strong> Mapping updates immediately if a strike occurs mid-module.
        </div>
      `;
    } else if (s === 5) {
      const r = rb.radio;
      const v = rb.vent;
      this.el.leftPage.innerHTML = `
        <div class="page-head"><span>CHAPTER 5 · RADIO TUNER</span><span>PAGE ${pLeft}</span></div>
        <h3>Callsign Frequency Table</h3>
        <table class="book-table">
          <thead><tr><th>Callsign</th><th>Morse Beacon</th><th>Base MHz</th></tr></thead>
          <tbody>
            ${r.table.map((row, i) => `
              <tr data-mark="rd${i}" class="${this._isMarked("rd" + i)}">
                <td><strong>${row.word}</strong></td>
                <td class="morse-cell">${row.morse}</td>
                <td><strong>${row.freq.toFixed(3)}</strong></td>
              </tr>
            `).join("")}
          </tbody>
        </table>
        <ul class="rule-list compact">
          ${r.notes.map((n, i) => `<li data-mark="rn${i}" class="${this._isMarked("rn" + i)}">${n}</li>`).join("")}
        </ul>
      `;
      this.el.rightPage.innerHTML = `
        <div class="page-head"><span>CHAPTER 6 · THERMAL VENT</span><span>PAGE ${pRight}</span></div>
        <h3>Back-Face Needy Module</h3>
        <p class="page-intro">Active on <strong>Veteran</strong> and <strong>Nightmare</strong> difficulties (Face 6 — Back Panel).</p>
        <ul class="rule-list">
          ${v.rules.map((txt, i) => `<li data-mark="vr${i}" class="${this._isMarked("vr" + i)}">${txt}</li>`).join("")}
        </ul>
        <div class="override-callout">
          <div class="stamp-mini">CRITICAL</div>
          <p>Ignoring the Thermal Vent until 00 causes an immediate strike and resets the vent cycle.</p>
        </div>
      `;
    }
  }
}
