import { WIRE_HEX, SIMON_COLORS, SIMON_HEX, RADIO_FREQS } from "./rules.js";

/**
 * Maps client pointer coordinates accurately whether the viewport is native landscape
 * or auto-rotated 90deg clockwise via #viewport-root.is-rotated.
 */
export function getLogicalPointer(clientX, clientY, viewportEl) {
  const isRotated = viewportEl.classList.contains("is-rotated");
  const w = viewportEl.clientWidth || window.innerWidth;
  const h = viewportEl.clientHeight || window.innerHeight;
  if (!isRotated) {
    return {
      x: clientX,
      y: clientY,
      ndcX: (clientX / w) * 2 - 1,
      ndcY: -(clientY / h) * 2 + 1
    };
  }
  // When #viewport-root is rotated +90deg around center:
  // visual top-left of rotated element corresponds to physical top-right of portrait screen.
  // Logical X runs top->bottom along physical Y; Logical Y runs right->left along physical X.
  const physW = window.innerWidth;
  const lx = clientY;
  const ly = physW - clientX;
  return {
    x: lx,
    y: ly,
    ndcX: (lx / w) * 2 - 1,
    ndcY: -(ly / h) * 2 + 1
  };
}

function makeCanvasTexture(w, h, drawFn) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d");
  drawFn(ctx, w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.encoding = THREE.sRGBEncoding;
  tex.anisotropy = 4;
  return { tex, canvas: c, ctx };
}

function createStudioEnvMap(renderer) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x0b0e14);

  const panelGeo = new THREE.PlaneGeometry(14, 6);
  const topPanel = new THREE.Mesh(panelGeo, new THREE.MeshBasicMaterial({ color: 0xfff3de, side: THREE.DoubleSide }));
  topPanel.position.set(0, 8, 2);
  topPanel.rotation.x = Math.PI / 2;
  envScene.add(topPanel);

  const leftPanel = new THREE.Mesh(new THREE.PlaneGeometry(8, 5), new THREE.MeshBasicMaterial({ color: 0x4b749f, side: THREE.DoubleSide }));
  leftPanel.position.set(-9, 3, 2);
  leftPanel.rotation.y = Math.PI / 2;
  envScene.add(leftPanel);

  const rightPanel = new THREE.Mesh(new THREE.PlaneGeometry(8, 5), new THREE.MeshBasicMaterial({ color: 0xb06d38, side: THREE.DoubleSide }));
  rightPanel.position.set(9, 2.5, 1);
  rightPanel.rotation.y = -Math.PI / 2;
  envScene.add(rightPanel);

  const rt = pmrem.fromScene(envScene, 0.04);
  pmrem.dispose();
  return rt.texture;
}

function makeCuttingMatTextures() {
  const albedo = makeCanvasTexture(1024, 1024, (ctx, w, h) => {
    ctx.fillStyle = "#162420";
    ctx.fillRect(0, 0, w, h);
    // Subtle speckle
    for (let i = 0; i < 4500; i++) {
      ctx.fillStyle = i % 2 ? "rgba(255,255,255,0.015)" : "rgba(0,0,0,0.08)";
      ctx.fillRect(Math.random() * w, Math.random() * h, 2, 2);
    }
    // Grid lines
    ctx.strokeStyle = "rgba(170, 215, 195, 0.14)";
    ctx.lineWidth = 1;
    const step = 64;
    for (let x = 0; x <= w; x += step) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke();
    }
    for (let y = 0; y <= h; y += step) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
    }
    ctx.strokeStyle = "rgba(190, 235, 215, 0.28)";
    ctx.lineWidth = 2;
    ctx.strokeRect(24, 24, w - 48, h - 48);
    ctx.fillStyle = "rgba(190, 235, 215, 0.26)";
    ctx.font = "bold 20px monospace";
    ctx.fillText("EOD WORKBENCH // SELF-HEALING MAT // CM-100", 42, h - 42);
  });

  const bump = makeCanvasTexture(512, 512, (ctx, w, h) => {
    ctx.fillStyle = "#808080";
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "#484848";
    ctx.lineWidth = 1;
    for (let i = 0; i < 60; i++) {
      const x = Math.random() * w, y = Math.random() * h;
      const a = Math.random() * Math.PI;
      const len = 15 + Math.random() * 60;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len);
      ctx.stroke();
    }
  });
  return { map: albedo.tex, bumpMap: bump.tex };
}

function makeSteelTexture(stencilText = "DEADMAN'S CIRCUIT // MK-VIII") {
  const { tex } = makeCanvasTexture(512, 512, (ctx, w, h) => {
    ctx.fillStyle = "#22272f";
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 6000; i++) {
      ctx.fillStyle = i % 2 ? "rgba(255,255,255,0.03)" : "rgba(0,0,0,0.08)";
      ctx.fillRect(Math.random() * w, Math.random() * h, 2, 2);
    }
    // Hazard border at bottom
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, h - 40, w, 40);
    ctx.clip();
    ctx.fillStyle = "#c8961c";
    ctx.fillRect(0, h - 40, w, 40);
    ctx.fillStyle = "#181b20";
    for (let x = -60; x < w + 60; x += 40) {
      ctx.beginPath();
      ctx.moveTo(x, h - 40);
      ctx.lineTo(x + 20, h - 40);
      ctx.lineTo(x - 10, h);
      ctx.lineTo(x - 30, h);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    ctx.fillStyle = "rgba(225, 232, 240, 0.35)";
    ctx.font = "bold 20px monospace";
    ctx.fillText(stencilText, 24, 34);
  });
  return tex;
}

export class BombScene3D {
  constructor(canvasEl, viewportEl, callbacks = {}) {
    this.canvas = canvasEl;
    this.viewportEl = viewportEl;
    this.cb = callbacks;

    this.interactables = []; // meshes with userData.action
    this.roundDisposables = []; // geometries/materials/textures cleaned between rounds
    this.particles = [];
    this.debris = [];
    this.hoveredObj = null;

    this.mode = "lobby"; // "lobby" | "play" | "exploded" | "defused"
    this.blackoutActive = false;
    this.urgentPulse = false;
    this.strikeCount = 0;
    this.shakeTime = 0;
    this.shakeIntensity = 0;

    // Camera spherical orbit state
    this.camTarget = { theta: 0, phi: 1.32, radius: 6.2, panX: 0, panY: 0 };
    this.camCurrent = { theta: 0, phi: 1.32, radius: 6.2, panX: 0, panY: 0 };
    this.isDragging = false;
    this.dragMoved = false;
    this.lastPtr = { x: 0, y: 0 };
    this.activeTouches = new Map();
    this.lastPinchDist = 0;

    // Active button hold tracking
    this.holdingButton = false;
    this.buttonHoldStart = 0;
    this.buttonStripLit = false;

    // Simon flash sequence timer
    this.simonFlashState = {
      active: false,
      timer: 0,
      idx: 0,
      litColor: null,
      pauseTimer: 1.2
    };

    // References to dynamic bomb meshes
    this.bombGroup = null;
    this.refs = {};

    this._initRenderer();
    this._initWorkbench();
    this._bindControls();
    this.resize();
    this._lastTime = performance.now();
    this._raf = requestAnimationFrame(this._loop.bind(this));
  }

  _initRenderer() {
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      powerPreference: "high-performance"
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.outputEncoding = THREE.sRGBEncoding;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x090c11);
    this.scene.fog = new THREE.FogExp2(0x090c11, 0.048);

    this.envMap = createStudioEnvMap(this.renderer);
    this.scene.environment = this.envMap;

    this.camera = new THREE.PerspectiveCamera(42, 16 / 9, 0.1, 60);

    // Lighting rig
    this.ambientLight = new THREE.HemisphereLight(0x88a8cc, 0x161a20, 0.55);
    this.scene.add(this.ambientLight);

    this.overheadSpot = new THREE.SpotLight(0xfff1dc, 2.4, 24, Math.PI / 4, 0.55, 1.3);
    this.overheadSpot.position.set(0.4, 8.2, 2.8);
    this.overheadSpot.castShadow = true;
    this.overheadSpot.shadow.mapSize.set(2048, 2048);
    this.overheadSpot.shadow.bias = -0.0005;
    this.scene.add(this.overheadSpot);

    this.rimLight = new THREE.DirectionalLight(0x4b82b8, 0.75);
    this.rimLight.position.set(-6, 4, -5);
    this.scene.add(this.rimLight);

    this.alarmLight = new THREE.PointLight(0xff2222, 0, 12);
    this.alarmLight.position.set(0, 3.2, 2.2);
    this.scene.add(this.alarmLight);

    this.arcLight = new THREE.PointLight(0x7dd3fc, 0, 5);
    this.scene.add(this.arcLight);

    this.raycaster = new THREE.Raycaster();
  }

  _initWorkbench() {
    // Cutting mat table
    const matTex = makeCuttingMatTextures();
    const tableMat = new THREE.MeshStandardMaterial({
      map: matTex.map,
      bumpMap: matTex.bumpMap,
      bumpScale: 0.015,
      roughness: 0.85,
      metalness: 0.05
    });
    const table = new THREE.Mesh(new THREE.BoxGeometry(18, 0.3, 12), tableMat);
    table.position.set(0, -1.78, 0);
    table.receiveShadow = true;
    this.scene.add(table);

    // Volumetric overhead lamp cone
    const coneGeo = new THREE.ConeGeometry(4.4, 7.6, 28, 1, true);
    const coneMat = new THREE.MeshBasicMaterial({
      color: 0xffeed6,
      transparent: true,
      opacity: 0.032,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    });
    this.lampCone = new THREE.Mesh(coneGeo, coneMat);
    this.lampCone.position.set(0.2, 3.4, 0.8);
    this.scene.add(this.lampCone);

    // Workbench prop 1: 3D Red-Insulated Wire Snips (left side of mat)
    const snips = new THREE.Group();
    const handleMat = new THREE.MeshStandardMaterial({ color: 0xb92222, roughness: 0.55, metalness: 0.1 });
    const bladeMat = new THREE.MeshStandardMaterial({ color: 0x9aa4b2, roughness: 0.25, metalness: 0.9 });
    for (const dir of [-1, 1]) {
      const h = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 1.15, 10), handleMat);
      h.rotation.z = Math.PI / 2 + dir * 0.2;
      h.position.set(-0.55, 0.05, dir * 0.18);
      h.castShadow = true;
      snips.add(h);
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.04, 0.09), bladeMat);
      b.rotation.y = -dir * 0.15;
      b.position.set(0.2, 0.05, dir * 0.04);
      snips.add(b);
    }
    const pivot = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.09, 12), bladeMat);
    pivot.position.set(0, 0.05, 0);
    snips.add(pivot);
    snips.position.set(-3.9, -1.62, 1.4);
    snips.rotation.y = 0.55;
    this.scene.add(snips);

    // Workbench prop 2: Magnetic Parts Dish with hex screws (right side of mat)
    const dishGroup = new THREE.Group();
    const dishMat = new THREE.MeshStandardMaterial({ color: 0xadb6c2, roughness: 0.22, metalness: 0.92 });
    const dish = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.44, 0.14, 24), dishMat);
    dish.castShadow = true;
    dish.receiveShadow = true;
    dishGroup.add(dish);
    const screwMat = new THREE.MeshStandardMaterial({ color: 0x3b424d, roughness: 0.35, metalness: 0.85 });
    for (let i = 0; i < 6; i++) {
      const ang = i * 1.05;
      const r = 0.14 + (i % 3) * 0.09;
      const sc = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.09, 6), screwMat);
      sc.position.set(Math.cos(ang) * r, 0.09, Math.sin(ang) * r);
      sc.rotation.z = 0.4 * (i % 2 ? 1 : -1);
      dishGroup.add(sc);
    }
    dishGroup.position.set(3.85, -1.56, 1.15);
    this.scene.add(dishGroup);

    // Ambient floating dust motes
    const dustCount = 110;
    const dustPos = new Float32Array(dustCount * 3);
    for (let i = 0; i < dustCount; i++) {
      dustPos[i * 3] = (Math.random() - 0.5) * 11;
      dustPos[i * 3 + 1] = -1.2 + Math.random() * 6.5;
      dustPos[i * 3 + 2] = (Math.random() - 0.5) * 7;
    }
    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute("position", new THREE.BufferAttribute(dustPos, 3));
    const dustMat = new THREE.PointsMaterial({
      color: 0xdbeafe,
      size: 0.032,
      transparent: true,
      opacity: 0.35,
      depthWrite: false
    });
    this.dustPoints = new THREE.Points(dustGeo, dustMat);
    this.scene.add(this.dustPoints);
  }

  _track(obj) {
    this.roundDisposables.push(obj);
    return obj;
  }

  _clearBomb() {
    if (this.bombGroup) {
      this.scene.remove(this.bombGroup);
      this.bombGroup = null;
    }
    // Clear debris & particles
    this.debris.forEach(d => this.scene.remove(d.mesh));
    this.debris = [];
    this.particles.forEach(p => this.scene.remove(p.mesh));
    this.particles = [];
    this.interactables = [];
    this.refs = {};
    this.hoveredObj = null;

    // Clean GPU memory between rounds
    this.roundDisposables.forEach(item => {
      if (item && typeof item.dispose === "function") item.dispose();
    });
    this.roundDisposables = [];
  }

  /**
   * Builds the full 3D PBR Ordnance Briefcase from a deterministic BombInstance.
   */
  loadBomb(bomb, mode = "play") {
    this._clearBomb();
    this.bomb = bomb;
    this.mode = mode;
    this.strikeCount = 0;
    this.urgentPulse = false;
    this.holdingButton = false;
    this.buttonStripLit = false;
    this.blackoutActive = false;

    const g = new THREE.Group();
    this.bombGroup = g;
    this.scene.add(g);

    const W = 4.6, H = 2.9, D = 1.15;

    // Main powder-coated military steel chassis
    const steelTex = this._track(makeSteelTexture("DEADMAN'S CIRCUIT // MK-VIII"));
    const chassisMat = this._track(new THREE.MeshStandardMaterial({
      map: steelTex,
      roughness: 0.48,
      metalness: 0.65
    }));
    const chassis = new THREE.Mesh(this._track(new THREE.BoxGeometry(W, H, D)), chassisMat);
    chassis.castShadow = true;
    chassis.receiveShadow = true;
    g.add(chassis);

    // Brushed aluminum corner armor brackets & hex bolts
    const armorMat = this._track(new THREE.MeshStandardMaterial({ color: 0x3b434f, roughness: 0.3, metalness: 0.85 }));
    const boltMat = this._track(new THREE.MeshStandardMaterial({ color: 0xb8c2cf, roughness: 0.25, metalness: 0.92 }));
    const cornerGeo = this._track(new THREE.BoxGeometry(0.32, 0.32, D + 0.08));
    const boltGeo = this._track(new THREE.CylinderGeometry(0.045, 0.045, 0.07, 6));
    for (const sx of [-1, 1]) {
      for (const sy of [-1, 1]) {
        const c = new THREE.Mesh(cornerGeo, armorMat);
        c.position.set(sx * (W / 2 - 0.1), sy * (H / 2 - 0.1), 0);
        c.castShadow = true;
        g.add(c);
        const b = new THREE.Mesh(boltGeo, boltMat);
        b.rotation.x = Math.PI / 2;
        b.position.set(sx * (W / 2 - 0.12), sy * (H / 2 - 0.12), D / 2 + 0.05);
        g.add(b);
      }
    }

    // Glowing fiber-optic status conduits along left & right front vertical seams
    const conduitMat = this._track(new THREE.MeshStandardMaterial({
      color: 0x111827,
      emissive: 0x22d3ee,
      emissiveIntensity: 1.4,
      roughness: 0.2
    }));
    this.refs.conduitMat = conduitMat;
    const condGeo = this._track(new THREE.CylinderGeometry(0.028, 0.028, H - 0.55, 8));
    for (const sx of [-1, 1]) {
      const tube = new THREE.Mesh(condGeo, conduitMat);
      tube.position.set(sx * (W / 2 + 0.01), 0, D / 2 - 0.04);
      g.add(tube);
    }

    // Top carry handle & clasps
    const handleBar = new THREE.Mesh(this._track(new THREE.BoxGeometry(1.5, 0.11, 0.16)), armorMat);
    handleBar.position.set(0, H / 2 + 0.26, 0);
    handleBar.castShadow = true;
    g.add(handleBar);
    for (const sx of [-0.68, 0.68]) {
      const post = new THREE.Mesh(this._track(new THREE.BoxGeometry(0.14, 0.28, 0.16)), armorMat);
      post.position.set(sx, H / 2 + 0.12, 0);
      g.add(post);
    }

    // Rubber bumper feet resting on workbench
    const footMat = this._track(new THREE.MeshStandardMaterial({ color: 0x111317, roughness: 0.9 }));
    for (const sx of [-1.8, 1.8]) {
      for (const sz of [-0.42, 0.42]) {
        const foot = new THREE.Mesh(this._track(new THREE.CylinderGeometry(0.14, 0.16, 0.14, 12)), footMat);
        foot.position.set(sx, -H / 2 - 0.07, sz);
        g.add(foot);
      }
    }

    // Spinning cooling fan on top-right top surface
    const fanGroup = new THREE.Group();
    const fanRim = new THREE.Mesh(this._track(new THREE.CylinderGeometry(0.32, 0.32, 0.08, 20)), armorMat);
    fanGroup.add(fanRim);
    const blades = new THREE.Group();
    const bladeGeo = this._track(new THREE.BoxGeometry(0.5, 0.02, 0.09));
    for (let i = 0; i < 3; i++) {
      const bl = new THREE.Mesh(bladeGeo, boltMat);
      bl.rotation.y = (i * Math.PI) / 3;
      blades.add(bl);
    }
    blades.position.y = 0.03;
    fanGroup.add(blades);
    fanGroup.position.set(1.55, H / 2 + 0.03, 0);
    g.add(fanGroup);
    this.refs.fanBlades = blades;

    // =========================================================================
    // PHYSICAL SIDE-WALL EDGEWORK (Face 3: Left Wall, Face 4: Right Wall)
    // =========================================================================
    this._buildLeftWallEdgework(g, W, H, D, bomb.edgework);
    this._buildRightWallEdgework(g, W, H, D, bomb.edgework);

    // =========================================================================
    // FRONT FACE: 6 SLOTS (3x2 grid)
    // Top Row: [Wires] [Timer/Strikes HUD] [Push Button]
    // Bot Row: [Keypad] [Simon Says] [Radio Tuner]
    // =========================================================================
    const frontZ = D / 2 + 0.015;
    const slotW = 1.38, slotH = 1.24;
    const cols = [-1.46, 0, 1.46];
    const rows = [0.68, -0.68];

    this._buildWiresModule(g, cols[0], rows[0], frontZ, slotW, slotH, bomb.modules.wires);
    this._buildTimerHudModule(g, cols[1], rows[0], frontZ, slotW, slotH, bomb);
    this._buildButtonModule(g, cols[2], rows[0], frontZ, slotW, slotH, bomb.modules.button);
    this._buildKeypadModule(g, cols[0], rows[1], frontZ, slotW, slotH, bomb.modules.keypad);
    this._buildSimonModule(g, cols[1], rows[1], frontZ, slotW, slotH, bomb.modules.simon);
    this._buildRadioModule(g, cols[2], rows[1], frontZ, slotW, slotH, bomb.modules.radio);

    // =========================================================================
    // BACK FACE (Face 6): Thermal Overpressure Vent + Access Plate
    // =========================================================================
    this._buildBackFaceVent(g, W, H, D, bomb);

    // Position briefcase slightly lifted onto its feet on the cutting mat
    g.position.set(0, -0.1, 0);
    this.snapCamera("front", true);
  }

  _makeModuleBay(parent, x, y, z, w, h, title) {
    const bay = new THREE.Group();
    bay.position.set(x, y, z);

    const plateMat = this._track(new THREE.MeshStandardMaterial({
      color: 0x1a1f27,
      roughness: 0.42,
      metalness: 0.72
    }));
    const plate = new THREE.Mesh(this._track(new THREE.BoxGeometry(w, h, 0.06)), plateMat);
    plate.receiveShadow = true;
    bay.add(plate);

    // Thin engraved bezel
    const rimMat = this._track(new THREE.MeshStandardMaterial({ color: 0x3b4452, roughness: 0.35, metalness: 0.85 }));
    const topRim = new THREE.Mesh(this._track(new THREE.BoxGeometry(w, 0.04, 0.08)), rimMat);
    topRim.position.y = h / 2 - 0.02;
    bay.add(topRim);

    // Module solved status LED (top-right corner of bay)
    const ledMat = this._track(new THREE.MeshStandardMaterial({
      color: 0x1f2937,
      emissive: 0x111827,
      emissiveIntensity: 0.2,
      roughness: 0.2
    }));
    const led = new THREE.Mesh(this._track(new THREE.SphereGeometry(0.055, 14, 14)), ledMat);
    led.position.set(w / 2 - 0.13, h / 2 - 0.13, 0.045);
    bay.add(led);

    // Small engraved label plate
    const lbl = this._track(makeCanvasTexture(256, 48, (ctx, cw, ch) => {
      ctx.fillStyle = "#11151b";
      ctx.fillRect(0, 0, cw, ch);
      ctx.fillStyle = "#9aa7b8";
      ctx.font = "bold 22px monospace";
      ctx.textAlign = "left";
      ctx.fillText(title, 10, 31);
    }).tex);
    const lblMesh = new THREE.Mesh(
      this._track(new THREE.PlaneGeometry(0.86, 0.15)),
      this._track(new THREE.MeshBasicMaterial({ map: lbl }))
    );
    lblMesh.position.set(-w / 2 + 0.5, h / 2 - 0.13, 0.036);
    bay.add(lblMesh);

    parent.add(bay);
    return { bay, ledMat };
  }

  _buildLeftWallEdgework(g, W, H, D, ew) {
    // Left wall is at x = -W/2, facing -X
    const wall = new THREE.Group();
    wall.position.set(-W / 2 - 0.02, 0, 0);
    wall.rotation.y = -Math.PI / 2;
    g.add(wall);

    // Batteries (1 to 3 strapped 12V Li-Ion cells)
    const batBodyMat = this._track(new THREE.MeshStandardMaterial({ color: 0xb87618, roughness: 0.35, metalness: 0.45 }));
    const batCapMat = this._track(new THREE.MeshStandardMaterial({ color: 0x1c2026, roughness: 0.5, metalness: 0.7 }));
    const batNubMat = this._track(new THREE.MeshStandardMaterial({ color: 0xd1d5db, roughness: 0.25, metalness: 0.9 }));

    for (let i = 0; i < ew.batteries; i++) {
      const bx = -0.28 + i * 0.28;
      const cell = new THREE.Group();
      const cyl = new THREE.Mesh(this._track(new THREE.CylinderGeometry(0.1, 0.1, 0.58, 16)), batBodyMat);
      cell.add(cyl);
      const cap = new THREE.Mesh(this._track(new THREE.CylinderGeometry(0.105, 0.105, 0.18, 16)), batCapMat);
      cap.position.y = -0.2;
      cell.add(cap);
      const nub = new THREE.Mesh(this._track(new THREE.CylinderGeometry(0.04, 0.04, 0.06, 12)), batNubMat);
      nub.position.y = 0.31;
      cell.add(nub);
      cell.position.set(bx, 0.55, 0.1);
      wall.add(cell);
    }

    // Label under batteries
    const batLbl = this._track(makeCanvasTexture(256, 64, (ctx, cw, ch) => {
      ctx.fillStyle = "#14181f";
      ctx.fillRect(0, 0, cw, ch);
      ctx.strokeStyle = "#f5a623";
      ctx.lineWidth = 3;
      ctx.strokeRect(4, 4, cw - 8, ch - 8);
      ctx.fillStyle = "#f5d08a";
      ctx.font = "bold 26px monospace";
      ctx.textAlign = "center";
      ctx.fillText(`12V CELLS: ${ew.batteries}`, cw / 2, 41);
    }).tex);
    const batPlate = new THREE.Mesh(
      this._track(new THREE.PlaneGeometry(0.86, 0.22)),
      this._track(new THREE.MeshBasicMaterial({ map: batLbl }))
    );
    batPlate.position.set(0, 0.04, 0.02);
    wall.add(batPlate);

    // Parallel DB-25 Port (if present) or blank cover plate
    const portTex = this._track(makeCanvasTexture(320, 110, (ctx, cw, ch) => {
      ctx.fillStyle = "#181c23";
      ctx.fillRect(0, 0, cw, ch);
      if (ew.parallelPort) {
        ctx.fillStyle = "#1f67c4";
        ctx.fillRect(28, 18, cw - 56, 56);
        ctx.strokeStyle = "#94a3b8";
        ctx.lineWidth = 4;
        ctx.strokeRect(24, 14, cw - 48, 64);
        ctx.fillStyle = "#0b111c";
        for (let r = 0; r < 2; r++) {
          for (let c = 0; c < 12; c++) {
            ctx.beginPath();
            ctx.arc(46 + c * 20, 34 + r * 22, 4.5, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        ctx.fillStyle = "#7dd3fc";
        ctx.font = "bold 20px monospace";
        ctx.textAlign = "center";
        ctx.fillText("PARALLEL DB-25 PORT", cw / 2, 100);
      } else {
        ctx.strokeStyle = "#334155";
        ctx.lineWidth = 3;
        ctx.strokeRect(18, 14, cw - 36, 78);
        ctx.fillStyle = "#64748b";
        ctx.font = "bold 20px monospace";
        ctx.textAlign = "center";
        ctx.fillText("AUX BAY: SEALED", cw / 2, 60);
      }
    }).tex);
    const portMesh = new THREE.Mesh(
      this._track(new THREE.BoxGeometry(0.9, 0.34, 0.08)),
      this._track(new THREE.MeshStandardMaterial({ map: portTex, roughness: 0.4, metalness: 0.5 }))
    );
    portMesh.position.set(0, -0.58, 0.05);
    wall.add(portMesh);
  }

  _buildRightWallEdgework(g, W, H, D, ew) {
    // Right wall is at x = +W/2, facing +X
    const wall = new THREE.Group();
    wall.position.set(W / 2 + 0.02, 0, 0);
    wall.rotation.y = Math.PI / 2;
    g.add(wall);

    // Brushed Brass Serial Number Plate
    const serialTex = this._track(makeCanvasTexture(384, 160, (ctx, cw, ch) => {
      const grad = ctx.createLinearGradient(0, 0, cw, ch);
      grad.addColorStop(0, "#b89549");
      grad.addColorStop(0.5, "#d9ba6a");
      grad.addColorStop(1, "#8c6d2c");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, cw, ch);
      ctx.strokeStyle = "#3a2b0d";
      ctx.lineWidth = 6;
      ctx.strokeRect(6, 6, cw - 12, ch - 12);
      ctx.fillStyle = "#1c1507";
      ctx.font = "bold 22px monospace";
      ctx.textAlign = "center";
      ctx.fillText("SERIAL NUMBER", cw / 2, 42);
      ctx.font = "bold 56px monospace";
      ctx.fillText(ew.serial, cw / 2, 108);
      ctx.font = "bold 18px monospace";
      ctx.fillText(`VOWEL: ${ew.hasVowel ? "YES" : "NO"} · LAST: ${ew.serialOdd ? "ODD" : "EVEN"}`, cw / 2, 142);
    }).tex);
    const serialPlate = new THREE.Mesh(
      this._track(new THREE.BoxGeometry(0.94, 0.44, 0.05)),
      this._track(new THREE.MeshStandardMaterial({ map: serialTex, roughness: 0.32, metalness: 0.78 }))
    );
    serialPlate.position.set(0, 0.46, 0.03);
    wall.add(serialPlate);

    // Physical Lit/Unlit Indicator Housing (FRK / CAR / SIG / BOB)
    const indHousing = new THREE.Group();
    const indBox = new THREE.Mesh(
      this._track(new THREE.BoxGeometry(0.86, 0.36, 0.1)),
      this._track(new THREE.MeshStandardMaterial({ color: 0x161a21, roughness: 0.4, metalness: 0.65 }))
    );
    indHousing.add(indBox);

    const indBulbMat = this._track(new THREE.MeshStandardMaterial({
      color: ew.indicatorLit ? 0xfef08a : 0x2a2f38,
      emissive: ew.indicatorLit ? 0xfacc15 : 0x000000,
      emissiveIntensity: ew.indicatorLit ? 2.4 : 0,
      roughness: 0.2
    }));
    const indBulb = new THREE.Mesh(this._track(new THREE.SphereGeometry(0.08, 16, 16)), indBulbMat);
    indBulb.position.set(-0.24, 0, 0.06);
    indHousing.add(indBulb);

    const indLbl = this._track(makeCanvasTexture(220, 100, (ctx, cw, ch) => {
      ctx.fillStyle = "#11151b";
      ctx.fillRect(0, 0, cw, ch);
      ctx.fillStyle = ew.indicatorLit ? "#fef08a" : "#94a3b8";
      ctx.font = "bold 46px monospace";
      ctx.textAlign = "center";
      ctx.fillText(ew.indicatorLabel, cw / 2, 54);
      ctx.font = "bold 20px monospace";
      ctx.fillStyle = ew.indicatorLit ? "#4ade80" : "#64748b";
      ctx.fillText(ew.indicatorLit ? "● LIT" : "○ UNLIT", cw / 2, 86);
    }).tex);
    const indTag = new THREE.Mesh(
      this._track(new THREE.PlaneGeometry(0.46, 0.24)),
      this._track(new THREE.MeshBasicMaterial({ map: indLbl }))
    );
    indTag.position.set(0.14, 0, 0.055);
    indHousing.add(indTag);

    indHousing.position.set(0, -0.32, 0.04);
    wall.add(indHousing);
  }

  _buildTimerHudModule(g, x, y, z, w, h, bomb) {
    const { bay } = this._makeModuleBay(g, x, y, z, w, h, "CLOCK // HUD");

    // Smoked-glass 7-segment display canvas
    const timerCanvasObj = makeCanvasTexture(384, 170, () => {});
    this._track(timerCanvasObj.tex);
    this.refs.timerCanvas = timerCanvasObj;

    const screen = new THREE.Mesh(
      this._track(new THREE.PlaneGeometry(1.16, 0.52)),
      this._track(new THREE.MeshBasicMaterial({ map: timerCanvasObj.tex }))
    );
    screen.position.set(0, 0.14, 0.042);
    bay.add(screen);

    // 3 Physical Glass Jewel Strike Lamps
    const strikeMats = [];
    for (let i = 0; i < 3; i++) {
      const m = this._track(new THREE.MeshStandardMaterial({
        color: 0x2b1214,
        emissive: 0x000000,
        emissiveIntensity: 0,
        roughness: 0.15,
        metalness: 0.2
      }));
      strikeMats.push(m);
      const lamp = new THREE.Mesh(this._track(new THREE.SphereGeometry(0.085, 16, 16)), m);
      lamp.position.set(-0.32 + i * 0.32, -0.26, 0.06);
      bay.add(lamp);
    }
    this.refs.strikeMats = strikeMats;

    // Revision badge stamped on chassis
    const revTex = this._track(makeCanvasTexture(320, 64, (ctx, cw, ch) => {
      ctx.fillStyle = "#181d26";
      ctx.fillRect(0, 0, cw, ch);
      ctx.strokeStyle = "#f5a623";
      ctx.lineWidth = 3;
      ctx.strokeRect(3, 3, cw - 6, ch - 6);
      ctx.fillStyle = "#fbbf24";
      ctx.font = "bold 26px monospace";
      ctx.textAlign = "center";
      ctx.fillText(`BOOK ${bomb.revision}`, cw / 2, 41);
    }).tex);
    const revMesh = new THREE.Mesh(
      this._track(new THREE.PlaneGeometry(1.1, 0.21)),
      this._track(new THREE.MeshBasicMaterial({ map: revTex }))
    );
    revMesh.position.set(0, -0.47, 0.04);
    bay.add(revMesh);

    this.updateTimerDisplay("04:15", 0, 3, false);
  }

  updateTimerDisplay(formatted, strikes, maxStrikes, urgent = false) {
    this.strikeCount = strikes;
    this.urgentPulse = urgent;
    if (!this.refs.timerCanvas) return;
    const { ctx, canvas, tex } = this.refs.timerCanvas;
    ctx.fillStyle = "#080b10";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = urgent ? "#ef4444" : "#253040";
    ctx.lineWidth = 6;
    ctx.strokeRect(4, 4, canvas.width - 8, canvas.height - 8);

    // Faint ghost 88:88 segments
    ctx.fillStyle = "rgba(239, 68, 68, 0.12)";
    ctx.font = "bold 104px monospace";
    ctx.textAlign = "center";
    ctx.fillText("88:88", canvas.width / 2, 118);

    // Active glowing LED digits
    ctx.shadowColor = this.mode === "defused" ? "#22c55e" : "#ff2e2e";
    ctx.shadowBlur = 18;
    ctx.fillStyle = this.mode === "defused" ? "#4ade80" : "#ff4545";
    ctx.fillText(formatted, canvas.width / 2, 118);
    ctx.shadowBlur = 0;

    ctx.fillStyle = "#94a3b8";
    ctx.font = "bold 20px monospace";
    ctx.fillText(`STRIKES ${strikes}/${maxStrikes}`, canvas.width / 2, 152);
    tex.needsUpdate = true;

    // Strike jewel lamps
    if (this.refs.strikeMats) {
      this.refs.strikeMats.forEach((m, i) => {
        const lit = i < strikes;
        const disabled = i >= maxStrikes;
        m.color.setHex(disabled ? 0x111317 : lit ? 0xff3b3b : 0x2b1214);
        m.emissive.setHex(lit ? 0xff1e1e : 0x000000);
        m.emissiveIntensity = lit ? 2.6 : 0;
      });
    }

    // Conduit color shift
    if (this.refs.conduitMat) {
      if (this.mode === "defused") {
        this.refs.conduitMat.emissive.setHex(0x22c55e);
      } else if (urgent || strikes >= maxStrikes - 1) {
        this.refs.conduitMat.emissive.setHex(0xef4444);
      } else if (strikes > 0) {
        this.refs.conduitMat.emissive.setHex(0xf59e0b);
      } else {
        this.refs.conduitMat.emissive.setHex(0x22d3ee);
      }
    }
  }

  _buildWiresModule(g, x, y, z, w, h, mod) {
    const { bay, ledMat } = this._makeModuleBay(g, x, y, z, w, h, "01 // WIRES");
    this.refs.wiresLed = ledMat;
    this.refs.wireMeshes = [];

    const brassMat = this._track(new THREE.MeshStandardMaterial({ color: 0xc29c45, roughness: 0.3, metalness: 0.88 }));
    const n = mod.colors.length;
    const topY = 0.34, botY = -0.44;

    mod.colors.forEach((col, i) => {
      const wy = topY - (i / Math.max(1, n - 1)) * (topY - botY);
      const hex = WIRE_HEX[col] || "#dddddd";

      // Brass crimp terminals on left & right
      for (const sx of [-0.52, 0.52]) {
        const term = new THREE.Mesh(this._track(new THREE.CylinderGeometry(0.045, 0.045, 0.07, 10)), brassMat);
        term.rotation.x = Math.PI / 2;
        term.position.set(sx, wy, 0.05);
        bay.add(term);
      }

      // Curved organic 3D TubeGeometry wire
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.5, wy, 0.06),
        new THREE.Vector3(-0.18, wy + ((i % 2 ? 1 : -1) * 0.04), 0.17),
        new THREE.Vector3(0.18, wy + ((i % 2 ? -1 : 1) * 0.03), 0.15),
        new THREE.Vector3(0.5, wy, 0.06)
      ]);
      const wireGeo = this._track(new THREE.TubeGeometry(curve, 18, 0.034, 10, false));
      const wireMat = this._track(new THREE.MeshStandardMaterial({
        color: hex,
        roughness: 0.42,
        metalness: 0.12
      }));
      const wireMesh = new THREE.Mesh(wireGeo, wireMat);
      wireMesh.castShadow = true;
      wireMesh.userData = {
        action: "wire_cut",
        wireIndex: i,
        label: `Cut Wire #${i + 1} (${col.toUpperCase()})`
      };
      bay.add(wireMesh);
      this.interactables.push(wireMesh);

      this.refs.wireMeshes.push({ mesh: wireMesh, bay, wy, col, hex, cut: false });
    });
  }

  animateWireCut(wireIdx) {
    const entry = this.refs.wireMeshes?.[wireIdx];
    if (!entry || entry.cut) return;
    entry.cut = true;
    entry.mesh.visible = false;
    entry.mesh.userData.disabled = true;

    const { bay, wy, hex } = entry;
    const stubMat = this._track(new THREE.MeshStandardMaterial({ color: hex, roughness: 0.45 }));
    const copperMat = this._track(new THREE.MeshStandardMaterial({ color: 0xd97745, roughness: 0.25, metalness: 0.92 }));

    // Two splayed cut stubs with exposed shiny copper wire cores
    for (const dir of [-1, 1]) {
      const stubCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(dir * 0.5, wy, 0.06),
        new THREE.Vector3(dir * 0.28, wy + dir * 0.04, 0.16),
        new THREE.Vector3(dir * 0.14, wy - 0.05, 0.24)
      ]);
      const stub = new THREE.Mesh(this._track(new THREE.TubeGeometry(stubCurve, 10, 0.033, 8, false)), stubMat);
      bay.add(stub);

      const core = new THREE.Mesh(this._track(new THREE.CylinderGeometry(0.014, 0.014, 0.08, 8)), copperMat);
      core.position.set(dir * 0.12, wy - 0.06, 0.25);
      core.rotation.z = dir * 0.9;
      bay.add(core);
    }

    // World position for sparks & smoke
    const worldPos = new THREE.Vector3(0, wy, 0.2);
    bay.localToWorld(worldPos);
    this._spawnSparks(worldPos, 18);
    this._spawnSmoke(worldPos, 6);
    this.arcLight.position.copy(worldPos).add(new THREE.Vector3(0, 0, 0.2));
    this.arcLight.intensity = 6;
  }

  _buildButtonModule(g, x, y, z, w, h, mod) {
    const { bay, ledMat } = this._makeModuleBay(g, x, y, z, w, h, "02 // BUTTON");
    this.refs.buttonLed = ledMat;

    // Hazard collar around button
    const collar = new THREE.Mesh(
      this._track(new THREE.CylinderGeometry(0.39, 0.43, 0.12, 28)),
      this._track(new THREE.MeshStandardMaterial({ color: 0x2c3340, roughness: 0.38, metalness: 0.8 }))
    );
    collar.rotation.x = Math.PI / 2;
    collar.position.set(-0.14, -0.06, 0.07);
    bay.add(collar);

    const btnColorHex = WIRE_HEX[mod.color] || "#d93636";
    const capTex = this._track(makeCanvasTexture(256, 256, (ctx, cw, ch) => {
      ctx.fillStyle = btnColorHex;
      ctx.fillRect(0, 0, cw, ch);
      ctx.fillStyle = mod.color === "white" || mod.color === "yellow" ? "#111827" : "#f8fafc";
      ctx.font = "bold 48px monospace";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(mod.label, cw / 2, ch / 2);
    }).tex);

    const btnUserData = {
      action: "button_hold",
      label: `Button [${mod.color.toUpperCase()} "${mod.label}"] (Tap or Hold)`
    };

    const btnMesh = new THREE.Group();
    btnMesh.position.set(-0.14, -0.06, 0.14);

    // Solid cylinder body (prevents text from smearing along button sides)
    const btnBody = new THREE.Mesh(
      this._track(new THREE.CylinderGeometry(0.32, 0.34, 0.18, 28)),
      this._track(new THREE.MeshStandardMaterial({ color: btnColorHex, roughness: 0.32, metalness: 0.15 }))
    );
    btnBody.rotation.x = Math.PI / 2;
    btnBody.castShadow = true;
    btnBody.userData = btnUserData;
    btnMesh.add(btnBody);

    // Upright front-facing label disc (+Z normal, guaranteed upright text)
    const btnCap = new THREE.Mesh(
      this._track(new THREE.CircleGeometry(0.315, 28)),
      this._track(new THREE.MeshStandardMaterial({ map: capTex, roughness: 0.3, metalness: 0.1 }))
    );
    btnCap.position.set(0, 0, 0.092);
    btnCap.userData = btnUserData;
    btnMesh.add(btnCap);

    bay.add(btnMesh);
    this.interactables.push(btnBody, btnCap);

    // Side frosted diffuser strip + local PointLight
    const stripMat = this._track(new THREE.MeshStandardMaterial({
      color: 0x1e242d,
      emissive: 0x000000,
      emissiveIntensity: 0,
      roughness: 0.25
    }));
    const strip = new THREE.Mesh(this._track(new THREE.BoxGeometry(0.16, 0.72, 0.09)), stripMat);
    strip.position.set(0.42, -0.06, 0.07);
    bay.add(strip);

    const stripLight = new THREE.PointLight(0xffffff, 0, 2.2);
    stripLight.position.set(0.42, -0.06, 0.32);
    bay.add(stripLight);

    this.refs.buttonMesh = btnMesh;
    this.refs.buttonStripMat = stripMat;
    this.refs.buttonStripLight = stripLight;
    this.refs.buttonStripColor = mod.stripColor;
  }

  setButtonPressed(down, showStrip = false) {
    if (!this.refs.buttonMesh) return;
    this.refs.buttonMesh.position.z = down ? 0.08 : 0.14;
    const stripMap = { blue: 0x2d7eff, yellow: 0xfacc15, red: 0xef4444, white: 0xf1f5f9, green: 0x22c55e };
    const hex = stripMap[this.refs.buttonStripColor] || 0xffffff;
    if (down && showStrip) {
      this.refs.buttonStripMat.color.setHex(hex);
      this.refs.buttonStripMat.emissive.setHex(hex);
      this.refs.buttonStripMat.emissiveIntensity = 2.6;
      this.refs.buttonStripLight.color.setHex(hex);
      this.refs.buttonStripLight.intensity = 1.6;
    } else {
      this.refs.buttonStripMat.color.setHex(0x1e242d);
      this.refs.buttonStripMat.emissive.setHex(0x000000);
      this.refs.buttonStripMat.emissiveIntensity = 0;
      this.refs.buttonStripLight.intensity = 0;
    }
  }

  _buildKeypadModule(g, x, y, z, w, h, mod) {
    const { bay, ledMat } = this._makeModuleBay(g, x, y, z, w, h, "03 // KEYPAD");
    this.refs.keypadLed = ledMat;
    this.refs.keypadKeys = {};

    const offsets = [
      [-0.28, 0.14], [0.28, 0.14],
      [-0.28, -0.34], [0.28, -0.34]
    ];

    mod.glyphs.forEach((glyph, idx) => {
      const [kx, ky] = offsets[idx];
      const tex = this._track(makeCanvasTexture(192, 192, (ctx, cw, ch) => {
        ctx.fillStyle = "#e6dfd1";
        ctx.fillRect(0, 0, cw, ch);
        ctx.strokeStyle = "#8a8170";
        ctx.lineWidth = 8;
        ctx.strokeRect(8, 8, cw - 16, ch - 16);
        ctx.fillStyle = "#181c22";
        ctx.font = "bold 104px serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(glyph.sym, cw / 2, ch / 2 + 6);
      }).tex);

      const keyMat = this._track(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.45, metalness: 0.08 }));
      const key = new THREE.Mesh(this._track(new THREE.BoxGeometry(0.44, 0.38, 0.1)), keyMat);
      key.position.set(kx, ky, 0.07);
      key.castShadow = true;
      key.userData = {
        action: "keypad_press",
        glyphId: glyph.id,
        label: `Press Keypad [${glyph.sym} ${glyph.name}]`
      };
      bay.add(key);
      this.interactables.push(key);

      const kLedMat = this._track(new THREE.MeshStandardMaterial({
        color: 0x1e252e,
        emissive: 0x000000,
        emissiveIntensity: 0
      }));
      const kLed = new THREE.Mesh(this._track(new THREE.BoxGeometry(0.24, 0.04, 0.04)), kLedMat);
      kLed.position.set(kx, ky + 0.14, 0.125);
      bay.add(kLed);

      this.refs.keypadKeys[glyph.id] = { key, ledMat: kLedMat };
    });
  }

  updateKeypadState(pressedIds) {
    Object.entries(this.refs.keypadKeys || {}).forEach(([id, obj]) => {
      const active = pressedIds.includes(id);
      obj.key.position.z = active ? 0.045 : 0.07;
      obj.ledMat.emissive.setHex(active ? 0x22c55e : 0x000000);
      obj.ledMat.emissiveIntensity = active ? 2.4 : 0;
    });
  }

  _buildSimonModule(g, x, y, z, w, h, mod) {
    const { bay, ledMat } = this._makeModuleBay(g, x, y, z, w, h, "04 // SIMON");
    this.refs.simonLed = ledMat;
    this.refs.simonLenses = {};
    this.refs.simonStageLeds = [];

    const positions = {
      red:    [0, 0.2],
      blue:   [0.27, -0.07],
      green:  [0, -0.34],
      yellow: [-0.27, -0.07]
    };

    SIMON_COLORS.forEach(col => {
      const [px, py] = positions[col];
      const mat = this._track(new THREE.MeshStandardMaterial({
        color: SIMON_HEX[col],
        emissive: SIMON_HEX[col],
        emissiveIntensity: 0.12,
        roughness: 0.18,
        metalness: 0.12
      }));
      const lens = new THREE.Mesh(this._track(new THREE.BoxGeometry(0.28, 0.28, 0.1)), mat);
      lens.rotation.z = Math.PI / 4;
      lens.position.set(px, py, 0.07);
      lens.castShadow = true;
      lens.userData = {
        action: "simon_press",
        color: col,
        label: `Simon Lens [${col.toUpperCase()}]`
      };
      bay.add(lens);
      this.interactables.push(lens);
      this.refs.simonLenses[col] = { mesh: lens, mat, flashTimer: 0 };
    });

    const simonLight = new THREE.PointLight(0xffffff, 0, 2.0);
    simonLight.position.set(0, -0.07, 0.4);
    bay.add(simonLight);
    this.refs.simonLight = simonLight;

    // Stage progress LEDs along bottom
    const total = mod.sequence.length;
    for (let i = 0; i < total; i++) {
      const m = this._track(new THREE.MeshStandardMaterial({ color: 0x1e252e, emissive: 0x000000, emissiveIntensity: 0 }));
      const pip = new THREE.Mesh(this._track(new THREE.SphereGeometry(0.035, 10, 10)), m);
      pip.position.set(-0.24 + i * (0.48 / Math.max(1, total - 1)), -0.53, 0.05);
      bay.add(pip);
      this.refs.simonStageLeds.push(m);
    }

    this.simonFlashState = { active: true, timer: 0, idx: 0, litColor: null, pauseTimer: 1.0 };
  }

  flashSimonLens(color, duration = 0.35) {
    const lens = this.refs.simonLenses?.[color];
    if (!lens) return;
    lens.flashTimer = duration;
    lens.mat.emissiveIntensity = 2.6;
    if (this.refs.simonLight) {
      this.refs.simonLight.color.set(SIMON_HEX[color]);
      this.refs.simonLight.intensity = 1.6;
    }
  }

  updateSimonProgress(completedStages) {
    (this.refs.simonStageLeds || []).forEach((m, i) => {
      const on = i < completedStages;
      m.emissive.setHex(on ? 0x22c55e : 0x000000);
      m.emissiveIntensity = on ? 2.2 : 0;
    });
  }

  _buildRadioModule(g, x, y, z, w, h, mod) {
    const { bay, ledMat } = this._makeModuleBay(g, x, y, z, w, h, "05 // RADIO");
    this.refs.radioLed = ledMat;

    const crt = makeCanvasTexture(320, 140, () => {});
    this._track(crt.tex);
    this.refs.radioCanvas = crt;

    const screen = new THREE.Mesh(
      this._track(new THREE.PlaneGeometry(1.16, 0.46)),
      this._track(new THREE.MeshBasicMaterial({ map: crt.tex }))
    );
    screen.position.set(0, 0.14, 0.042);
    bay.add(screen);

    // Rotary tuning knob
    const knob = new THREE.Mesh(
      this._track(new THREE.CylinderGeometry(0.16, 0.18, 0.12, 20)),
      this._track(new THREE.MeshStandardMaterial({ color: 0x3b4452, roughness: 0.3, metalness: 0.85 }))
    );
    knob.rotation.x = Math.PI / 2;
    knob.position.set(0, -0.34, 0.08);
    bay.add(knob);
    const pointer = new THREE.Mesh(
      this._track(new THREE.BoxGeometry(0.03, 0.14, 0.03)),
      this._track(new THREE.MeshBasicMaterial({ color: 0xf59e0b }))
    );
    pointer.position.set(0, 0.05, 0.07);
    knob.add(pointer);
    this.refs.radioKnob = knob;

    // Step Down (<) and Step Up (>) buttons
    const makeSmallBtn = (bx, by, text, colorHex, action, label) => {
      const t = this._track(makeCanvasTexture(128, 96, (ctx, cw, ch) => {
        ctx.fillStyle = colorHex;
        ctx.fillRect(0, 0, cw, ch);
        ctx.fillStyle = "#f8fafc";
        ctx.font = "bold 44px monospace";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(text, cw / 2, ch / 2);
      }).tex);
      const m = new THREE.Mesh(
        this._track(new THREE.BoxGeometry(0.28, 0.22, 0.08)),
        this._track(new THREE.MeshStandardMaterial({ map: t, roughness: 0.4 }))
      );
      m.position.set(bx, by, 0.065);
      m.userData = { action, label };
      bay.add(m);
      this.interactables.push(m);
      return m;
    };

    makeSmallBtn(-0.42, -0.34, "◀", "#293445", "radio_down", "Tune Frequency Down");
    makeSmallBtn(0.42, -0.34, "▶", "#293445", "radio_up", "Tune Frequency Up");

    // TX transmit button below screen
    const txTex = this._track(makeCanvasTexture(220, 64, (ctx, cw, ch) => {
      ctx.fillStyle = "#991b1b";
      ctx.fillRect(0, 0, cw, ch);
      ctx.fillStyle = "#fef2f2";
      ctx.font = "bold 32px monospace";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("TX LOCK", cw / 2, ch / 2);
    }).tex);
    const txBtn = new THREE.Mesh(
      this._track(new THREE.BoxGeometry(0.76, 0.16, 0.08)),
      this._track(new THREE.MeshStandardMaterial({ map: txTex, roughness: 0.35 }))
    );
    txBtn.position.set(0, -0.53, 0.065);
    txBtn.userData = { action: "radio_tx", label: "Transmit & Lock Frequency (TX)" };
    bay.add(txBtn);
    this.interactables.push(txBtn);

    this.updateRadioDisplay(mod.word, mod.morse, mod.currentFreqIdx, false);
  }

  updateRadioDisplay(word, morse, freqIdx, solved = false) {
    if (!this.refs.radioCanvas) return;
    const { ctx, canvas, tex } = this.refs.radioCanvas;
    const freq = RADIO_FREQS[freqIdx] || 3.505;
    ctx.fillStyle = "#08140d";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = solved ? "#22c55e" : "#166534";
    ctx.lineWidth = 5;
    ctx.strokeRect(4, 4, canvas.width - 8, canvas.height - 8);

    ctx.fillStyle = solved ? "#4ade80" : "#86efac";
    ctx.font = "bold 30px monospace";
    ctx.textAlign = "center";
    ctx.fillText(solved ? "LOCKED OK" : `RX: ${word}`, canvas.width / 2, 38);

    ctx.fillStyle = "#34d399";
    ctx.font = "bold 18px monospace";
    ctx.fillText(morse, canvas.width / 2, 72);

    ctx.fillStyle = "#facc15";
    ctx.font = "bold 34px monospace";
    ctx.fillText(`${freq.toFixed(3)} MHz`, canvas.width / 2, 118);
    tex.needsUpdate = true;

    if (this.refs.radioKnob) {
      this.refs.radioKnob.rotation.y = (freqIdx / Math.max(1, RADIO_FREQS.length - 1)) * 2.4 - 1.2;
    }
  }

  _buildBackFaceVent(g, W, H, D, bomb) {
    // Back face sits at z = -D/2, rotated 180deg around Y
    const back = new THREE.Group();
    back.position.set(0, 0, -D / 2 - 0.02);
    back.rotation.y = Math.PI;
    g.add(back);

    const { bay } = this._makeModuleBay(back, 0, 0, 0, 2.5, 1.9, "06 // THERMAL VENT");

    const crt = makeCanvasTexture(384, 160, () => {});
    this._track(crt.tex);
    this.refs.ventCanvas = crt;

    const screen = new THREE.Mesh(
      this._track(new THREE.PlaneGeometry(2.05, 0.72)),
      this._track(new THREE.MeshBasicMaterial({ map: crt.tex }))
    );
    screen.position.set(0, 0.28, 0.042);
    bay.add(screen);

    // Metallic vent louvers
    this.refs.ventLouvers = [];
    const louverMat = this._track(new THREE.MeshStandardMaterial({ color: 0x3b4452, roughness: 0.35, metalness: 0.85 }));
    for (let i = 0; i < 3; i++) {
      const lv = new THREE.Mesh(this._track(new THREE.BoxGeometry(1.9, 0.08, 0.06)), louverMat);
      lv.position.set(0, -0.22 - i * 0.13, 0.05);
      bay.add(lv);
      this.refs.ventLouvers.push(lv);
    }

    const makeVentBtn = (bx, text, col, action, label) => {
      const t = this._track(makeCanvasTexture(220, 88, (ctx, cw, ch) => {
        ctx.fillStyle = col;
        ctx.fillRect(0, 0, cw, ch);
        ctx.fillStyle = "#ffffff";
        ctx.font = "bold 34px monospace";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(text, cw / 2, ch / 2);
      }).tex);
      const m = new THREE.Mesh(
        this._track(new THREE.BoxGeometry(0.86, 0.28, 0.1)),
        this._track(new THREE.MeshStandardMaterial({ map: t, roughness: 0.35 }))
      );
      m.position.set(bx, -0.7, 0.07);
      m.userData = { action, label };
      bay.add(m);
      this.interactables.push(m);
      return m;
    };

    makeVentBtn(-0.52, "YES (VENT)", "#15803d", "vent_yes", "Thermal Vent: Press YES (VENT)");
    makeVentBtn(0.52, "NO (HOLD)", "#b91c1c", "vent_no", "Thermal Vent: Press NO (HOLD)");

    this.updateVentDisplay(false, "STANDBY", 0);
  }

  updateVentDisplay(active, promptText, secondsLeft = 0) {
    if (!this.refs.ventCanvas) return;
    const { ctx, canvas, tex } = this.refs.ventCanvas;
    ctx.fillStyle = active ? "#220a0a" : "#0b1118";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = active ? "#ef4444" : "#334155";
    ctx.lineWidth = 6;
    ctx.strokeRect(4, 4, canvas.width - 8, canvas.height - 8);

    ctx.fillStyle = active ? "#fca5a5" : "#64748b";
    ctx.font = "bold 24px monospace";
    ctx.textAlign = "center";
    ctx.fillText(active ? "⚠ OVERPRESSURE ALERT ⚠" : "THERMAL SYSTEM NOMINAL", canvas.width / 2, 38);

    ctx.fillStyle = active ? "#fef08a" : "#94a3b8";
    ctx.font = "bold 44px monospace";
    ctx.fillText(active ? promptText : "STANDBY", canvas.width / 2, 98);

    if (active) {
      ctx.fillStyle = "#ff4545";
      ctx.font = "bold 34px monospace";
      ctx.fillText(`VENT IN ${String(Math.ceil(secondsLeft)).padStart(2, "0")}s`, canvas.width / 2, 144);
    }
    tex.needsUpdate = true;

    // Tilt louvers open when active
    (this.refs.ventLouvers || []).forEach(lv => {
      lv.rotation.x = active ? 0.65 : 0.05;
    });
  }

  markModuleSolved(modId) {
    const map = {
      wires: this.refs.wiresLed,
      button: this.refs.buttonLed,
      keypad: this.refs.keypadLed,
      simon: this.refs.simonLed,
      radio: this.refs.radioLed
    };
    const mat = map[modId];
    if (mat) {
      mat.color.setHex(0x22c55e);
      mat.emissive.setHex(0x22c55e);
      mat.emissiveIntensity = 2.6;
    }
  }

  triggerStrikeFX() {
    this.shakeTime = 0.42;
    this.shakeIntensity = 0.16;
  }

  triggerVentSteamFX() {
    if (!this.bombGroup) return;
    const p = new THREE.Vector3(0, -0.2, -0.8);
    this.bombGroup.localToWorld(p);
    this._spawnSmoke(p, 16, 0xe2e8f0);
  }

  setBlackout(active) {
    this.blackoutActive = !!active;
    this.overheadSpot.intensity = active ? 0.08 : 2.4;
    this.ambientLight.intensity = active ? 0.04 : 0.55;
    this.rimLight.intensity = active ? 0.05 : 0.75;
    if (this.lampCone) this.lampCone.visible = !active;
  }

  triggerExplosion() {
    this.mode = "exploded";
    this.shakeTime = 1.2;
    this.shakeIntensity = 0.35;
    if (this.bombGroup) this.bombGroup.visible = false;

    const origin = new THREE.Vector3(0, 0, 0);
    // Shockwave ring
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.2, 0.55, 32),
      new THREE.MeshBasicMaterial({ color: 0xff922b, side: THREE.DoubleSide, transparent: true, opacity: 0.95 })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(0, -1.5, 0);
    this.scene.add(ring);
    this.particles.push({ mesh: ring, type: "shockwave", life: 0.85, maxLife: 0.85 });

    // Fireball sparks & flying metal debris
    this._spawnSparks(origin, 55, 0xff6b2b);
    this._spawnSmoke(origin, 28, 0x333842);

    const debMat = new THREE.MeshStandardMaterial({ color: 0x3b4452, roughness: 0.4, metalness: 0.85 });
    for (let i = 0; i < 24; i++) {
      const m = new THREE.Mesh(
        new THREE.BoxGeometry(0.18 + Math.random() * 0.25, 0.08 + Math.random() * 0.14, 0.15 + Math.random() * 0.22),
        debMat
      );
      m.position.copy(origin);
      this.scene.add(m);
      this.debris.push({
        mesh: m,
        vel: new THREE.Vector3((Math.random() - 0.5) * 9, 3.5 + Math.random() * 6, (Math.random() - 0.5) * 9),
        rot: new THREE.Vector3(Math.random() * 8, Math.random() * 8, Math.random() * 8)
      });
    }
  }

  triggerDefused() {
    this.mode = "defused";
    this.urgentPulse = false;
    this.setBlackout(false);
    if (this.refs.conduitMat) this.refs.conduitMat.emissive.setHex(0x22c55e);
  }

  _spawnSparks(pos, count = 16, hex = 0xfbbf24) {
    const geo = new THREE.BoxGeometry(0.04, 0.04, 0.12);
    for (let i = 0; i < count; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: hex, transparent: true, opacity: 1 });
      const m = new THREE.Mesh(geo, mat);
      m.position.copy(pos);
      this.scene.add(m);
      this.particles.push({
        mesh: m,
        type: "spark",
        vel: new THREE.Vector3((Math.random() - 0.5) * 4.5, 1.2 + Math.random() * 3.5, 0.8 + Math.random() * 3.2),
        life: 0.45 + Math.random() * 0.35,
        maxLife: 0.8
      });
    }
  }

  _spawnSmoke(pos, count = 8, hex = 0x94a3b8) {
    const geo = new THREE.SphereGeometry(0.12, 8, 8);
    for (let i = 0; i < count; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: hex, transparent: true, opacity: 0.55 });
      const m = new THREE.Mesh(geo, mat);
      m.position.copy(pos).add(new THREE.Vector3((Math.random() - 0.5) * 0.3, 0, (Math.random() - 0.5) * 0.3));
      this.scene.add(m);
      this.particles.push({
        mesh: m,
        type: "smoke",
        vel: new THREE.Vector3((Math.random() - 0.5) * 0.6, 0.8 + Math.random() * 0.8, (Math.random() - 0.5) * 0.6),
        life: 0.9 + Math.random() * 0.6,
        maxLife: 1.5
      });
    }
  }

  snapCamera(face, instant = false) {
    const presets = {
      front: { theta: 0, phi: 1.38, radius: 5.55, panX: 0, panY: 0 },
      top:   { theta: 0, phi: 0.62, radius: 5.2,  panX: 0, panY: 0.2 },
      left:  { theta: -Math.PI / 2, phi: 1.42, radius: 4.9, panX: 0, panY: 0 },
      right: { theta: Math.PI / 2,  phi: 1.42, radius: 4.9, panX: 0, panY: 0 },
      close: { theta: 0, phi: 1.45, radius: 3.9,  panX: 0, panY: -0.1 },
      back:  { theta: Math.PI, phi: 1.42, radius: 5.1, panX: 0, panY: 0 }
    };
    const p = presets[face] || presets.front;
    Object.assign(this.camTarget, p);
    if (instant) Object.assign(this.camCurrent, p);
  }

  _bindControls() {
    const dom = this.canvas;

    const onDown = (e) => {
      if (this.mode !== "play") return;
      dom.setPointerCapture?.(e.pointerId);
      const lp = getLogicalPointer(e.clientX, e.clientY, this.viewportEl);
      this.activeTouches.set(e.pointerId, lp);

      if (this.activeTouches.size === 2) {
        const pts = Array.from(this.activeTouches.values());
        this.lastPinchDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        this.isDragging = false;
        return;
      }

      // Check if pressing Push Button directly (supports hold-and-release!)
      const hit = this._raycast(lp.ndcX, lp.ndcY);
      if (hit && hit.userData.action === "button_hold") {
        this.holdingButton = true;
        this.buttonHoldStart = performance.now();
        this.buttonStripLit = false;
        this.setButtonPressed(true, false);
        if (this.cb.onButtonDown) this.cb.onButtonDown();
        return;
      }

      this.isDragging = true;
      this.dragMoved = false;
      this.lastPtr = { x: lp.x, y: lp.y };
    };

    const onMove = (e) => {
      const lp = getLogicalPointer(e.clientX, e.clientY, this.viewportEl);
      if (this.activeTouches.has(e.pointerId)) {
        this.activeTouches.set(e.pointerId, lp);
      }

      if (this.activeTouches.size === 2) {
        const pts = Array.from(this.activeTouches.values());
        const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        if (this.lastPinchDist > 0) {
          this.camTarget.radius = Math.max(3.0, Math.min(9.0, this.camTarget.radius - (dist - this.lastPinchDist) * 0.012));
        }
        this.lastPinchDist = dist;
        return;
      }

      if (this.isDragging) {
        const dx = lp.x - this.lastPtr.x;
        const dy = lp.y - this.lastPtr.y;
        if (Math.abs(dx) > 3 || Math.abs(dy) > 3) this.dragMoved = true;
        this.camTarget.theta -= dx * 0.0075;
        this.camTarget.phi = Math.max(0.32, Math.min(2.15, this.camTarget.phi - dy * 0.0065));
        this.lastPtr = { x: lp.x, y: lp.y };
        return;
      }

      if (this.mode === "play") {
        const hit = this._raycast(lp.ndcX, lp.ndcY);
        if (hit !== this.hoveredObj) {
          this.hoveredObj = hit;
          dom.style.cursor = hit ? "pointer" : "grab";
          if (this.cb.onHover) this.cb.onHover(hit ? hit.userData.label : "");
        }
      }
    };

    const onUp = (e) => {
      this.activeTouches.delete(e.pointerId);
      if (this.activeTouches.size < 2) this.lastPinchDist = 0;

      if (this.holdingButton) {
        const heldMs = performance.now() - this.buttonHoldStart;
        this.holdingButton = false;
        this.setButtonPressed(false, false);
        if (this.cb.onButtonUp) this.cb.onButtonUp(heldMs);
        return;
      }

      if (!this.isDragging) return;
      this.isDragging = false;

      if (!this.dragMoved && this.mode === "play") {
        const lp = getLogicalPointer(e.clientX, e.clientY, this.viewportEl);
        const hit = this._raycast(lp.ndcX, lp.ndcY);
        if (hit && !hit.userData.disabled && this.cb.onInteract) {
          this.cb.onInteract(hit.userData);
        }
      }
    };

    const onWheel = (e) => {
      if (this.mode !== "play") return;
      e.preventDefault();
      this.camTarget.radius = Math.max(3.0, Math.min(9.0, this.camTarget.radius + e.deltaY * 0.0035));
    };

    dom.addEventListener("pointerdown", onDown);
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    dom.addEventListener("wheel", onWheel, { passive: false });
  }

  _raycast(ndcX, ndcY) {
    this.raycaster.setFromCamera({ x: ndcX, y: ndcY }, this.camera);
    const hits = this.raycaster.intersectObjects(this.interactables, false);
    for (const h of hits) {
      if (h.object.visible && !h.object.userData.disabled) return h.object;
    }
    return null;
  }

  resize() {
    const w = this.viewportEl.clientWidth || window.innerWidth;
    const h = this.viewportEl.clientHeight || window.innerHeight;
    if (w <= 0 || h <= 0) return;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
  }

  _loop(now) {
    this._raf = requestAnimationFrame(this._loop.bind(this));
    const dt = Math.min(0.05, (now - this._lastTime) / 1000);
    this._lastTime = now;

    // Lobby / Defused auto-orbit
    if (this.mode === "lobby") {
      this.camTarget.theta += dt * 0.22;
      this.camTarget.phi = 1.24;
      this.camTarget.radius = 6.1;
    } else if (this.mode === "defused") {
      this.camTarget.theta += dt * 0.35;
    }

    // Damped spherical camera interpolation
    const damp = 1 - Math.exp(-9 * dt);
    this.camCurrent.theta += (this.camTarget.theta - this.camCurrent.theta) * damp;
    this.camCurrent.phi += (this.camTarget.phi - this.camCurrent.phi) * damp;
    this.camCurrent.radius += (this.camTarget.radius - this.camCurrent.radius) * damp;

    let sx = 0, sy = 0;
    if (this.shakeTime > 0) {
      this.shakeTime = Math.max(0, this.shakeTime - dt);
      const s = this.shakeIntensity * (this.shakeTime / 0.5);
      sx = (Math.random() - 0.5) * s;
      sy = (Math.random() - 0.5) * s;
    }

    const r = this.camCurrent.radius;
    this.camera.position.set(
      r * Math.sin(this.camCurrent.phi) * Math.sin(this.camCurrent.theta) + sx,
      r * Math.cos(this.camCurrent.phi) + sy,
      r * Math.sin(this.camCurrent.phi) * Math.cos(this.camCurrent.theta)
    );
    this.camera.lookAt(0, -0.05, 0);

    // Hold-button strip reveal after 320ms
    if (this.holdingButton && !this.buttonStripLit && performance.now() - this.buttonHoldStart >= 320) {
      this.buttonStripLit = true;
      this.setButtonPressed(true, true);
    }

    // Cooling fan rotation (speeds up on strikes / urgency, stops on defusal)
    if (this.refs.fanBlades) {
      const fanSpeed = this.mode === "defused" ? 0 : (6 + this.strikeCount * 5 + (this.urgentPulse ? 8 : 0));
      this.refs.fanBlades.rotation.y += dt * fanSpeed;
    }

    // Pulsing urgent alarm light
    if (this.urgentPulse && this.mode === "play" && !this.blackoutActive) {
      this.alarmLight.intensity = 1.4 + Math.sin(now * 0.012) * 1.1;
    } else {
      this.alarmLight.intensity = 0;
    }

    // Arc flash decay
    if (this.arcLight.intensity > 0.01) {
      this.arcLight.intensity *= Math.exp(-16 * dt);
    }

    // Simon Says repeating flash playback
    if (this.mode === "play" && this.bomb && !this.bomb.modules.simon.solved) {
      const st = this.simonFlashState;
      const mod = this.bomb.modules.simon;
      if (st.pauseTimer > 0) {
        st.pauseTimer -= dt;
      } else {
        st.timer -= dt;
        if (st.timer <= 0) {
          if (st.idx < mod.stage) {
            const col = mod.sequence[st.idx];
            this.flashSimonLens(col, 0.36);
            if (this.cb.onSimonFlash) this.cb.onSimonFlash(col);
            st.idx += 1;
            st.timer = 0.56;
          } else {
            st.idx = 0;
            st.pauseTimer = 1.75;
          }
        }
      }
    }

    // Decay Simon lens glow
    let anySimonLit = false;
    Object.values(this.refs.simonLenses || {}).forEach(lens => {
      if (lens.flashTimer > 0) {
        lens.flashTimer -= dt;
        anySimonLit = true;
        if (lens.flashTimer <= 0) lens.mat.emissiveIntensity = 0.12;
      }
    });
    if (!anySimonLit && this.refs.simonLight) this.refs.simonLight.intensity = 0;

    // Update dust drift
    if (this.dustPoints) {
      this.dustPoints.rotation.y += dt * 0.018;
    }

    // Update particles (sparks, smoke, shockwave)
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.scene.remove(p.mesh);
        p.mesh.geometry?.dispose?.();
        p.mesh.material?.dispose?.();
        this.particles.splice(i, 1);
        continue;
      }
      const frac = p.life / p.maxLife;
      if (p.type === "spark") {
        p.vel.y -= 9.8 * dt;
        p.mesh.position.addScaledVector(p.vel, dt);
        if (p.mesh.position.y < -1.6) {
          p.mesh.position.y = -1.6;
          p.vel.y *= -0.4;
        }
        p.mesh.material.opacity = frac;
      } else if (p.type === "smoke") {
        p.mesh.position.addScaledVector(p.vel, dt);
        p.mesh.scale.setScalar(1 + (1 - frac) * 2.4);
        p.mesh.material.opacity = frac * 0.45;
      } else if (p.type === "shockwave") {
        const s = 1 + (1 - frac) * 14;
        p.mesh.scale.set(s, s, 1);
        p.mesh.material.opacity = frac;
      }
    }

    // Update detonation debris physics
    for (const d of this.debris) {
      d.vel.y -= 12 * dt;
      d.mesh.position.addScaledVector(d.vel, dt);
      d.mesh.rotation.x += d.rot.x * dt;
      d.mesh.rotation.y += d.rot.y * dt;
      if (d.mesh.position.y < -1.55) {
        d.mesh.position.y = -1.55;
        d.vel.y *= -0.45;
        d.vel.x *= 0.82;
        d.vel.z *= 0.82;
      }
    }

    this.renderer.render(this.scene, this.camera);
  }
}
