/* BLOCKFALL — retro falling-block puzzle. No dependencies. */
(() => {
  'use strict';

  // ---------------------------------------------------------------- constants
  const COLS = 10, ROWS = 20, HIDDEN = 2, TOTAL = ROWS + HIDDEN;
  const DAS = 0.16, ARR = 0.045;            // auto-shift delay / repeat (s)
  const SOFT_INTERVAL = 0.035;              // soft-drop speed (s per row)
  const LOCK_DELAY = 0.5, MAX_RESETS = 15;  // lock delay and move-reset cap
  const CLEAR_TIME = 0.32;                  // line clear animation (s)

  const COLORS = {
    I: '#29adff', O: '#ffec27', T: '#ff77a8', S: '#00e436',
    Z: '#ff004d', J: '#7e6bff', L: '#ffa300', X: '#5f5f86',
  };

  const SHAPES = {
    I: [[0, 0, 0, 0], [1, 1, 1, 1], [0, 0, 0, 0], [0, 0, 0, 0]],
    J: [[1, 0, 0], [1, 1, 1], [0, 0, 0]],
    L: [[0, 0, 1], [1, 1, 1], [0, 0, 0]],
    O: [[1, 1], [1, 1]],
    S: [[0, 1, 1], [1, 1, 0], [0, 0, 0]],
    T: [[0, 1, 0], [1, 1, 1], [0, 0, 0]],
    Z: [[1, 1, 0], [0, 1, 1], [0, 0, 0]],
  };
  const TYPES = Object.keys(SHAPES);

  const rotateCW = (m) => {
    const n = m.length;
    const r = Array.from({ length: n }, () => Array(n).fill(0));
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) r[x][n - 1 - y] = m[y][x];
    return r;
  };
  const ROT = {};
  for (const t of TYPES) {
    ROT[t] = [SHAPES[t]];
    for (let i = 1; i < 4; i++) ROT[t].push(rotateCW(ROT[t][i - 1]));
  }

  // Wall kicks (x right, y up).
  const KICKS = {
    '01': [[0, 0], [-1, 0], [-1, 1], [0, -2], [-1, -2]],
    '10': [[0, 0], [1, 0], [1, -1], [0, 2], [1, 2]],
    '12': [[0, 0], [1, 0], [1, -1], [0, 2], [1, 2]],
    '21': [[0, 0], [-1, 0], [-1, 1], [0, -2], [-1, -2]],
    '23': [[0, 0], [1, 0], [1, 1], [0, -2], [1, -2]],
    '32': [[0, 0], [-1, 0], [-1, -1], [0, 2], [-1, 2]],
    '30': [[0, 0], [-1, 0], [-1, -1], [0, 2], [-1, 2]],
    '03': [[0, 0], [1, 0], [1, 1], [0, -2], [1, -2]],
  };
  const KICKS_I = {
    '01': [[0, 0], [-2, 0], [1, 0], [-2, -1], [1, 2]],
    '10': [[0, 0], [2, 0], [-1, 0], [2, 1], [-1, -2]],
    '12': [[0, 0], [-1, 0], [2, 0], [-1, 2], [2, -1]],
    '21': [[0, 0], [1, 0], [-2, 0], [1, -2], [-2, 1]],
    '23': [[0, 0], [2, 0], [-1, 0], [2, 1], [-1, -2]],
    '32': [[0, 0], [-2, 0], [1, 0], [-2, -1], [1, 2]],
    '30': [[0, 0], [1, 0], [-2, 0], [1, -2], [-2, 1]],
    '03': [[0, 0], [-1, 0], [2, 0], [-1, 2], [2, -1]],
  };

  // ---------------------------------------------------------------- storage
  const store = {
    get(k, d) {
      try { const v = localStorage.getItem('blockfall.' + k); return v === null ? d : JSON.parse(v); }
      catch { return d; }
    },
    set(k, v) { try { localStorage.setItem('blockfall.' + k, JSON.stringify(v)); } catch { /* ignore */ } },
  };
  const settings = {
    sound: store.get('sound', true),
    music: store.get('music', true),
    ghost: store.get('ghost', true),
  };
  let hiscore = store.get('hiscore', 0);

  // ---------------------------------------------------------------- themes
  // Each theme sets the canvas look; the matching CSS lives under [data-theme] in style.css.
  const THEMES = {
    neon: {
      label: 'NEON', meta: '#0b0b1a', lcd: false,
      boardBg: '#07071a', dot: 'rgba(130,130,220,.16)',
      text: '#ffffff', textShadow: '#000000', quadText: '#ffec27',
    },
    lcd: {
      label: 'LCD', meta: '#a7ad97', lcd: true,
      boardBg: '#c5cab4', ink: '#22261d', paper: '#c5cab4', unlit: 'rgba(34,38,29,.07)',
      text: '#22261d', textShadow: 'rgba(34,38,29,.22)', quadText: '#22261d',
    },
  };
  const THEME_ORDER = Object.keys(THEMES);
  let themeKey = THEMES[store.get('theme', 'neon')] ? store.get('theme', 'neon') : 'neon';
  let theme = THEMES[themeKey];

  // ---------------------------------------------------------------- DOM
  const $ = (s) => document.querySelector(s);
  const $$ = (s) => Array.from(document.querySelectorAll(s));
  const boardCanvas = $('#board'), bctx = boardCanvas.getContext('2d');
  const holdCanvas = $('#hold'), hctx = holdCanvas.getContext('2d');
  const nextCanvas = $('#next'), nctx = nextCanvas.getContext('2d');
  const wrap = $('#board-wrap'), box = $('#board-box'), overlay = $('#overlay');
  const el = {
    score: $('#score'), hiscore: $('#hiscore'), level: $('#level'), lines: $('#lines'),
    fScore: $('#f-score'), fLines: $('#f-lines'), fLevel: $('#f-level'), newHi: $('#new-hi'),
    mute: $('#btn-mute'), pause: $('#btn-pause'), theme: $('#btn-theme'),
  };

  // ---------------------------------------------------------------- audio
  const Sound = (() => {
    let ctx = null, master, sfxBus, musicBus;
    const midi = (n) => 440 * Math.pow(2, (n - 69) / 12);

    function ensure() {
      if (!ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        ctx = new AC();
        master = ctx.createGain(); master.gain.value = 0.55; master.connect(ctx.destination);
        sfxBus = ctx.createGain(); sfxBus.connect(master);
        musicBus = ctx.createGain(); musicBus.gain.value = 0.32; musicBus.connect(master);
      }
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      return ctx;
    }

    function tone(freq, dur, { type = 'square', vol = 0.12, when = 0, slide = 0, bus = null } = {}) {
      if (!ctx) return;
      const t = ctx.currentTime + Math.max(0, when);
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = type;
      o.frequency.setValueAtTime(freq, t);
      if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + dur);
      g.gain.setValueAtTime(vol, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g); g.connect(bus || sfxBus);
      o.start(t); o.stop(t + dur + 0.02);
    }
    const arp = (notes, step, opts) => notes.forEach((n, i) => tone(midi(n), step * 1.4, { ...opts, when: i * step }));

    const fx = {
      move: () => tone(midi(60), 0.025, { vol: 0.04 }),
      rotate: () => tone(midi(72), 0.04, { vol: 0.05, slide: midi(76) }),
      soft: () => {},
      hard: () => tone(midi(45), 0.12, { type: 'triangle', vol: 0.3, slide: midi(33) }),
      lock: () => tone(midi(52), 0.05, { vol: 0.06 }),
      hold: () => tone(midi(64), 0.06, { type: 'triangle', vol: 0.15, slide: midi(69) }),
      clear: () => arp([72, 76, 79], 0.05, { vol: 0.08 }),
      quad: () => arp([72, 76, 79, 84, 88, 91], 0.05, { vol: 0.09 }),
      level: () => arp([67, 72, 76, 79, 84], 0.07, { type: 'triangle', vol: 0.2 }),
      over: () => arp([67, 63, 60, 55, 51, 48], 0.12, { type: 'triangle', vol: 0.22 }),
      start: () => arp([60, 64, 67, 72], 0.06, { vol: 0.07 }),
    };

    // Original 8-bar chiptune loop (A minor). 8th notes, 0 = rest.
    const LEAD = [
      76, 0, 72, 74, 76, 79, 76, 74,
      72, 0, 69, 72, 74, 72, 71, 69,
      71, 0, 67, 71, 74, 76, 74, 71,
      69, 72, 76, 72, 69, 0, 0, 0,
      76, 0, 72, 74, 76, 79, 81, 79,
      77, 0, 76, 74, 72, 74, 72, 69,
      71, 0, 74, 76, 79, 76, 74, 71,
      72, 71, 69, 71, 69, 0, 0, 0,
    ];
    const BASS = [45, 41, 43, 45, 45, 41, 43, 45];
    let timer = null, step = 0, nextTime = 0, tempo = 1;

    function schedule() {
      if (!ctx) return;
      const spb = 60 / (126 * tempo) / 2;
      while (nextTime < ctx.currentTime + 0.15) {
        const i = step % LEAD.length;
        const when = nextTime - ctx.currentTime;
        if (LEAD[i]) tone(midi(LEAD[i]), spb * 0.85, { vol: 0.05, when, bus: musicBus });
        const root = BASS[Math.floor(i / 8)] + (i % 2 ? 12 : 0);
        tone(midi(root), spb * 0.75, { type: 'triangle', vol: 0.2, when, bus: musicBus });
        nextTime += spb;
        step++;
      }
    }

    return {
      ensure,
      play(name) { if (settings.sound && ctx) fx[name]?.(); },
      startMusic() {
        if (!settings.music || !settings.sound || timer || !ensure()) return;
        nextTime = ctx.currentTime + 0.05;
        timer = setInterval(schedule, 25);
      },
      stopMusic() { clearInterval(timer); timer = null; },
      resetMusic() { step = 0; },
      setTempo(v) { tempo = v; },
    };
  })();

  // ---------------------------------------------------------------- game state
  let board, cur, holdType, holdUsed, queue, bag;
  let score, lines, level, combo;
  let state = 'title'; // title | playing | paused | over
  let dropTimer = 0, lockTimer = 0, lockResets = 0, lowestY = 0;
  let clearingRows = null, clearTimer = 0;
  let overTimer = 0, overShown = false;
  let popup = null; // { text, t }
  let softHeld = false;
  let sideDirty = true;

  const emptyRow = () => Array(COLS).fill(0);

  function refill() {
    while (queue.length < 7) {
      if (!bag.length) {
        bag = TYPES.slice();
        for (let i = bag.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [bag[i], bag[j]] = [bag[j], bag[i]];
        }
      }
      queue.push(bag.pop());
    }
  }

  function cellsOf(type, rot, x, y) {
    const m = ROT[type][rot], out = [];
    for (let r = 0; r < m.length; r++) for (let c = 0; c < m.length; c++) if (m[r][c]) out.push([x + c, y + r]);
    return out;
  }

  function fits(type, rot, x, y) {
    for (const [cx, cy] of cellsOf(type, rot, x, y)) {
      if (cx < 0 || cx >= COLS || cy >= TOTAL) return false;
      if (cy >= 0 && board[cy][cx]) return false;
    }
    return true;
  }

  const grounded = () => !fits(cur.type, cur.rot, cur.x, cur.y + 1);
  const gravity = () => Math.pow(Math.max(0.05, 0.8 - (level - 1) * 0.007), Math.min(level, 20) - 1);

  function spawn(type) {
    const n = ROT[type][0].length;
    cur = { type, rot: 0, x: Math.floor((COLS - n) / 2), y: HIDDEN - 1 };
    dropTimer = 0; lockTimer = 0; lockResets = 0; lowestY = cur.y;
    sideDirty = true;
    if (!fits(cur.type, cur.rot, cur.x, cur.y)) gameOver();
  }

  function nextPiece() {
    refill();
    holdUsed = false;
    spawn(queue.shift());
    refill();
  }

  function newGame() {
    board = Array.from({ length: TOTAL }, emptyRow);
    queue = []; bag = [];
    holdType = null; holdUsed = false;
    score = 0; lines = 0; level = 1; combo = -1;
    clearingRows = null; popup = null; overShown = false; overTimer = 0;
    Sound.resetMusic(); Sound.setTempo(1);
    nextPiece();
    updateStats();
  }

  function afterManipulate() {
    if (grounded() && lockResets < MAX_RESETS) { lockTimer = 0; lockResets++; }
  }

  function move(dx) {
    if (!cur || clearingRows) return false;
    if (fits(cur.type, cur.rot, cur.x + dx, cur.y)) {
      cur.x += dx; Sound.play('move'); afterManipulate(); return true;
    }
    return false;
  }

  function rotate(dir) {
    if (!cur || clearingRows || cur.type === 'O') return;
    const from = cur.rot, to = (cur.rot + dir + 4) % 4;
    const table = (cur.type === 'I' ? KICKS_I : KICKS)['' + from + to];
    for (const [kx, ky] of table) {
      if (fits(cur.type, to, cur.x + kx, cur.y - ky)) {
        cur.x += kx; cur.y -= ky; cur.rot = to;
        Sound.play('rotate'); afterManipulate();
        return;
      }
    }
  }

  function stepDown(soft) {
    if (fits(cur.type, cur.rot, cur.x, cur.y + 1)) {
      cur.y++;
      if (soft) { score++; updateStats(); }
      if (cur.y > lowestY) { lowestY = cur.y; lockResets = 0; lockTimer = 0; }
      return true;
    }
    return false;
  }

  function ghostY() {
    let y = cur.y;
    while (fits(cur.type, cur.rot, cur.x, y + 1)) y++;
    return y;
  }

  function hardDrop() {
    if (!cur || clearingRows) return;
    const gy = ghostY();
    score += (gy - cur.y) * 2;
    cur.y = gy;
    Sound.play('hard');
    buzz(15);
    lock();
  }

  function hold() {
    if (!cur || clearingRows || holdUsed) return;
    const t = cur.type;
    if (holdType) { const h = holdType; holdType = t; spawn(h); }
    else { holdType = t; nextPiece(); }
    holdUsed = true;
    sideDirty = true;
    Sound.play('hold');
  }

  function lock() {
    let allHidden = true;
    for (const [x, y] of cellsOf(cur.type, cur.rot, cur.x, cur.y)) {
      if (y >= 0) board[y][x] = cur.type;
      if (y >= HIDDEN) allHidden = false;
    }
    cur = null;
    updateStats();
    const full = [];
    for (let y = 0; y < TOTAL; y++) if (board[y].every(Boolean)) full.push(y);

    if (full.length) {
      const n = full.length;
      combo++;
      let pts = [0, 100, 300, 500, 800][n] * level;
      if (combo > 0) pts += 50 * combo * level;
      score += pts;
      lines += n;
      const newLevel = 1 + Math.floor(lines / 10);
      const leveled = newLevel > level;
      level = newLevel;
      clearingRows = full; clearTimer = 0;
      const label = ['', 'SINGLE', 'DOUBLE', 'TRIPLE', 'QUAD!'][n];
      popup = { text: combo > 0 ? `${label} x${combo + 1}` : label, t: 0 };
      Sound.play(n === 4 ? 'quad' : 'clear');
      if (leveled) { setTimeout(() => Sound.play('level'), 250); Sound.setTempo(1 + Math.min(level - 1, 14) * 0.035); }
      buzz(n === 4 ? [30, 40, 30] : 25);
      updateStats();
    } else {
      combo = -1;
      Sound.play('lock');
      if (allHidden) { gameOver(); return; }
      nextPiece();
    }
  }

  function finishClear() {
    for (const y of clearingRows) { board.splice(y, 1); board.unshift(emptyRow()); }
    clearingRows = null;
    nextPiece();
  }

  // ---------------------------------------------------------------- flow
  function startGame() {
    Sound.ensure();
    newGame();
    state = 'playing';
    showScreen(null);
    Sound.play('start');
    Sound.stopMusic(); Sound.startMusic();
    wakeLock(true);
  }

  function pauseGame() {
    if (state !== 'playing') return;
    state = 'paused';
    releaseAllInputs();
    Sound.stopMusic();
    showScreen('paused');
    wakeLock(false);
  }

  function resumeGame() {
    if (state !== 'paused') return;
    Sound.ensure();
    state = 'playing';
    showScreen(null);
    Sound.startMusic();
    wakeLock(true);
  }

  function quitToMenu() {
    state = 'title';
    Sound.stopMusic();
    cur = null;
    showScreen('title');
    wakeLock(false);
  }

  function gameOver() {
    state = 'over';
    cur = null;
    overTimer = 0; overShown = false;
    releaseAllInputs();
    Sound.stopMusic();
    Sound.play('over');
    buzz([60, 50, 120]);
    const isHi = score > hiscore;
    if (isHi) { hiscore = score; store.set('hiscore', hiscore); }
    el.newHi.hidden = !isHi || score === 0;
    el.fScore.textContent = score;
    el.fLines.textContent = lines;
    el.fLevel.textContent = level;
    updateStats();
    wakeLock(false);
  }

  function showScreen(name) {
    sideDirty = true;
    overlay.hidden = !name;
    if (!name && document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
    if (name) {
      overlay.dataset.screen = name;
      const first = overlay.querySelector(`.screen.${name} button.big`);
      if (first && matchMedia('(hover: hover)').matches) first.focus({ preventScroll: true });
    }
    el.pause.textContent = state === 'paused' ? '▶' : 'II';
  }

  function updateStats() {
    el.score.textContent = score ?? 0;
    el.hiscore.textContent = Math.max(hiscore, score || 0);
    el.level.textContent = level ?? 1;
    el.lines.textContent = lines ?? 0;
  }

  // ---------------------------------------------------------------- input core
  const REPEATABLE = { left: -1, right: 1 };
  const active = { left: new Set(), right: new Set(), soft: new Set() };
  const dasTime = { left: 0, right: 0 };
  let lastDir = null;

  function press(action, src) {
    Sound.ensure();
    if (action === 'pause') { state === 'playing' ? pauseGame() : state === 'paused' ? resumeGame() : null; return; }
    if (action === 'start') {
      if (state === 'over' && !overShown) return;
      if (state === 'title' || state === 'over') startGame();
      else if (state === 'paused') resumeGame();
      return;
    }
    if (state !== 'playing') return;

    if (action in active) {
      const set = active[action];
      const was = set.size > 0;
      set.add(src);
      if (was) return;
      if (action === 'soft') {
        softHeld = true;
        if (cur && !clearingRows && stepDown(true)) dropTimer = 0;
        return;
      }
      lastDir = action; dasTime[action] = 0;
      move(REPEATABLE[action]);
      return;
    }
    switch (action) {
      case 'cw': rotate(1); break;
      case 'ccw': rotate(-1); break;
      case 'hard': hardDrop(); break;
      case 'hold': hold(); break;
    }
  }

  function release(action, src) {
    if (!(action in active)) return;
    active[action].delete(src);
    if (action === 'soft') { softHeld = active.soft.size > 0; return; }
    if (lastDir === action && !active[action].size) {
      const other = action === 'left' ? 'right' : 'left';
      lastDir = active[other].size ? other : null;
      if (lastDir) dasTime[lastDir] = 0;
    }
  }

  function releaseAllInputs() {
    for (const k in active) active[k].clear();
    softHeld = false; lastDir = null;
    $$('.btn.pressed').forEach((b) => b.classList.remove('pressed'));
  }

  function updateAutoShift(dt) {
    if (!lastDir || !active[lastDir].size) return;
    const t0 = dasTime[lastDir];
    const t1 = (dasTime[lastDir] = t0 + dt);
    if (t1 < DAS) return;
    const before = t0 < DAS ? 0 : Math.floor((t0 - DAS) / ARR) + 1;
    const after = Math.floor((t1 - DAS) / ARR) + 1;
    for (let i = before; i < after; i++) if (!move(REPEATABLE[lastDir])) break;
  }

  // ---------------------------------------------------------------- keyboard
  const KEYMAP = {
    ArrowLeft: 'left', KeyA: 'left', Numpad4: 'left',
    ArrowRight: 'right', KeyD: 'right', Numpad6: 'right',
    ArrowDown: 'soft', KeyS: 'soft', Numpad2: 'soft',
    Space: 'hard', Numpad8: 'hard',
    ArrowUp: 'cw', KeyX: 'cw', KeyW: 'cw', Numpad9: 'cw', Numpad5: 'cw',
    KeyZ: 'ccw', ControlLeft: 'ccw', ControlRight: 'ccw', Numpad7: 'ccw',
    KeyC: 'hold', ShiftLeft: 'hold', ShiftRight: 'hold', Numpad0: 'hold',
    KeyP: 'pause', Escape: 'pause', F1: 'pause',
    Enter: 'start', NumpadEnter: 'start',
  };

  window.addEventListener('keydown', (e) => {
    if (!overlay.hidden && e.target.tagName === 'BUTTON' && (e.code === 'Enter' || e.code === 'Space' || e.code === 'NumpadEnter')) return;
    if (e.code === 'KeyM') { toggleSetting('sound'); return; }
    if (e.code === 'KeyT') { if (!e.repeat) cycleTheme(); return; }
    let action = KEYMAP[e.code];
    if (!action) return;
    if (state !== 'playing' && action === 'hard') action = 'start';
    e.preventDefault();
    if (e.repeat) return;
    press(action, 'key:' + e.code);
  });
  window.addEventListener('keyup', (e) => {
    const action = KEYMAP[e.code];
    if (action) release(action, 'key:' + e.code);
  });
  window.addEventListener('blur', () => { releaseAllInputs(); pauseGame(); });

  // ---------------------------------------------------------------- on-screen buttons
  const buzz = (p) => { try { if (navigator.vibrate) navigator.vibrate(p); } catch { /* ignore */ } };

  for (const btn of $$('.btn[data-action]')) {
    const action = btn.dataset.action;
    const down = (e) => {
      e.preventDefault();
      markTouch(e);
      btn.setPointerCapture?.(e.pointerId);
      btn.classList.add('pressed');
      buzz(8);
      press(action, 'btn:' + e.pointerId);
    };
    const up = (e) => {
      btn.classList.remove('pressed');
      release(action, 'btn:' + e.pointerId);
    };
    btn.addEventListener('pointerdown', down);
    btn.addEventListener('pointerup', up);
    btn.addEventListener('pointercancel', up);
    btn.addEventListener('lostpointercapture', up);
  }

  // ---------------------------------------------------------------- board gestures
  // Drag sideways = move, drag down = soft drop, flick down = hard drop,
  // flick up = hold, tap = rotate (left half ↺, right half ↻).
  let gesture = null;
  box.addEventListener('pointerdown', (e) => {
    if (state !== 'playing' || e.target !== boardCanvas) return;
    e.preventDefault();
    markTouch(e);
    boardCanvas.setPointerCapture?.(e.pointerId);
    gesture = { id: e.pointerId, x0: e.clientX, y0: e.clientY, ax: e.clientX, ay: e.clientY, t0: performance.now(), axis: null, acted: false };
  });
  box.addEventListener('pointermove', (e) => {
    if (!gesture || e.pointerId !== gesture.id || state !== 'playing') return;
    const step = cell * 0.9;
    const dx = e.clientX - gesture.x0, dy = e.clientY - gesture.y0;
    if (!gesture.axis && Math.hypot(dx, dy) > Math.max(10, cell * 0.4)) gesture.axis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
    if (gesture.axis === 'x') {
      while (e.clientX - gesture.ax >= step) { move(1); gesture.ax += step; gesture.acted = true; }
      while (gesture.ax - e.clientX >= step) { move(-1); gesture.ax -= step; gesture.acted = true; }
    } else if (gesture.axis === 'y') {
      while (e.clientY - gesture.ay >= step) {
        if (cur && !clearingRows) { stepDown(true); dropTimer = 0; }
        gesture.ay += step; gesture.acted = true;
      }
    }
  });
  const endGesture = (e) => {
    if (!gesture || e.pointerId !== gesture.id) return;
    const g = gesture; gesture = null;
    if (state !== 'playing' || e.type === 'pointercancel') return;
    const dt = Math.max(1, performance.now() - g.t0);
    const dx = e.clientX - g.x0, dy = e.clientY - g.y0;
    const vy = dy / dt;
    if (g.axis === 'y' && dy > cell * 1.5 && vy > 0.9) { hardDrop(); return; }
    if (g.axis === 'y' && dy < -cell * 1.5 && vy < -0.6) { hold(); return; }
    if (!g.acted && dt < 300 && Math.hypot(dx, dy) < Math.max(14, cell * 0.6)) {
      const r = boardCanvas.getBoundingClientRect();
      rotate(e.clientX < r.left + r.width / 2 ? -1 : 1);
    }
  };
  box.addEventListener('pointerup', endGesture);
  box.addEventListener('pointercancel', endGesture);

  function markTouch(e) {
    if (e.pointerType === 'touch' || e.pointerType === 'pen') {
      if (!document.body.classList.contains('touch')) { document.body.classList.add('touch'); scheduleFit(); }
    }
  }
  window.addEventListener('touchstart', () => {
    if (!document.body.classList.contains('touch')) { document.body.classList.add('touch'); scheduleFit(); }
  }, { passive: true, once: true });
  document.addEventListener('contextmenu', (e) => e.preventDefault());
  document.addEventListener('gesturestart', (e) => e.preventDefault()); // iOS pinch zoom
  document.addEventListener('dblclick', (e) => e.preventDefault());

  // ---------------------------------------------------------------- gamepad
  const GP_BUTTONS = { 14: 'left', 15: 'right', 13: 'soft', 12: 'hard', 0: 'cw', 1: 'ccw', 2: 'hold', 3: 'hold', 4: 'hold', 5: 'hold', 9: 'start', 8: 'pause' };
  const gpPrev = {};
  function pollGamepads() {
    if (!navigator.getGamepads) return;
    for (const gp of navigator.getGamepads()) {
      if (!gp) continue;
      const prev = gpPrev[gp.index] || (gpPrev[gp.index] = {});
      const now = {};
      for (const [i, action] of Object.entries(GP_BUTTONS)) {
        const b = gp.buttons[i];
        if (b && (b.pressed || b.value > 0.5)) now[action] = true;
      }
      const ax = gp.axes[0] || 0, ay = gp.axes[1] || 0;
      if (ax < -0.55) now.left = true;
      if (ax > 0.55) now.right = true;
      if (ay > 0.6) now.soft = true;
      if (now.start && state === 'playing') { delete now.start; now.pause = true; }
      for (const a of new Set([...Object.keys(now), ...Object.keys(prev)])) {
        const src = 'gp' + gp.index + ':' + a;
        if (now[a] && !prev[a]) press(a, src);
        else if (!now[a] && prev[a]) release(a, src);
      }
      gpPrev[gp.index] = now;
    }
  }

  // ---------------------------------------------------------------- update
  function update(dt) {
    if (popup) { popup.t += dt; if (popup.t > 1.1) popup = null; }
    if (state === 'over') {
      overTimer += dt;
      if (overTimer > 1.0 && !overShown) { overShown = true; showScreen('over'); }
      return;
    }
    if (state !== 'playing') return;
    if (clearingRows) {
      clearTimer += dt;
      if (clearTimer >= CLEAR_TIME) finishClear();
      return;
    }
    if (!cur) return;
    updateAutoShift(dt);
    if (!cur || state !== 'playing') return;

    const g = gravity();
    const interval = softHeld ? Math.min(g, SOFT_INTERVAL) : g;
    dropTimer += dt;
    while (dropTimer >= interval) {
      dropTimer -= interval;
      if (!stepDown(softHeld)) { dropTimer = 0; break; }
    }
    if (grounded()) {
      lockTimer += dt;
      if (lockTimer >= LOCK_DELAY) lock();
    } else {
      lockTimer = 0;
    }
  }

  // ---------------------------------------------------------------- rendering
  let cell = 24, dpr = 1;
  const shadeCache = {};
  function shade(hex, amt) {
    const key = hex + amt;
    if (shadeCache[key]) return shadeCache[key];
    const n = parseInt(hex.slice(1), 16);
    let r = n >> 16, g = (n >> 8) & 255, b = n & 255;
    const t = amt < 0 ? 0 : 255, p = Math.abs(amt);
    r = Math.round(r + (t - r) * p); g = Math.round(g + (t - g) * p); b = Math.round(b + (t - b) * p);
    return (shadeCache[key] = `rgb(${r},${g},${b})`);
  }

  // type: piece letter, 'X' (game-over fill) or 'W' (line-clear flash).
  function drawBlock(ctx, x, y, s, type) {
    if (theme.lcd) drawLcdBlock(ctx, x, y, s, type);
    else drawNeonBlock(ctx, x, y, s, type === 'W' ? '#ffffff' : COLORS[type]);
  }

  function drawGhost(ctx, x, y, s, type) {
    if (theme.lcd) drawLcdGhost(ctx, x, y, s);
    else drawNeonGhost(ctx, x, y, s, COLORS[type]);
  }

  // Monochrome LCD: one ink colour; each piece type gets its own 8-bit fill pattern.
  function drawLcdBlock(ctx, x, y, s, type) {
    const g = Math.max(1, Math.round(s / 14));       // pixel gap between cells
    const X = x + g, Y = y + g, S = s - 2 * g;
    const b = Math.max(1, Math.round(S / 7));        // "pixel" size inside a cell
    const ink = theme.ink, paper = theme.paper;
    ctx.fillStyle = ink; ctx.fillRect(X, Y, S, S);
    if (type === 'W') return;                        // flash: fully lit
    ctx.fillStyle = paper; ctx.fillRect(X + b, Y + b, S - 2 * b, S - 2 * b);
    const iX = X + 2 * b, iY = Y + 2 * b, iS = S - 4 * b;
    ctx.fillStyle = ink;
    if (iS <= 0) { ctx.fillRect(X + b, Y + b, S - 2 * b, S - 2 * b); return; }
    const checker = (dense) => {
      for (let py = 0; py * b < iS; py++) for (let px = 0; px * b < iS; px++) {
        if (dense ? (px + py) % 2 === 0 : px % 2 === 0 && py % 2 === 0) {
          ctx.fillRect(iX + px * b, iY + py * b, Math.min(b, iS - px * b), Math.min(b, iS - py * b));
        }
      }
    };
    switch (type) {
      case 'I': ctx.fillRect(iX, iY, iS, iS); break;                                        // solid
      case 'O': break;                                                                     // hollow
      case 'T': { const c = Math.max(b, Math.round(iS / 2)); const o = Math.floor((iS - c) / 2); ctx.fillRect(iX + o, iY + o, c, c); break; } // dot
      case 'S': checker(true); break;                                                      // dither
      case 'Z': for (let py = 0; py * b < iS; py += 2) ctx.fillRect(iX, iY + py * b, iS, Math.min(b, iS - py * b)); break; // h-stripes
      case 'J': for (let px = 0; px * b < iS; px += 2) ctx.fillRect(iX + px * b, iY, Math.min(b, iS - px * b), iS); break; // v-stripes
      case 'L': checker(false); break;                                                     // sparse dots
      case 'X': ctx.fillRect(iX, iY, iS, iS); ctx.fillStyle = paper; checker(true); break;
      default: ctx.fillRect(iX, iY, iS, iS);
    }
  }

  function drawLcdGhost(ctx, x, y, s) {
    const g = Math.max(1, Math.round(s / 14));
    const X = x + g, Y = y + g, S = s - 2 * g, b = Math.max(1, Math.round(S / 7));
    ctx.globalAlpha = 0.45;
    ctx.fillStyle = theme.ink;
    for (let i = 0; i * b < S; i += 2) {                // dashed pixel outline
      const w = Math.min(b, S - i * b);
      ctx.fillRect(X + i * b, Y, w, b); ctx.fillRect(X + i * b, Y + S - b, w, b);
      ctx.fillRect(X, Y + i * b, b, w); ctx.fillRect(X + S - b, Y + i * b, b, w);
    }
    ctx.globalAlpha = 1;
  }

  function drawNeonBlock(ctx, x, y, s, color) {
    const b = Math.max(1, Math.round(s / 7));
    ctx.fillStyle = shade(color, -0.45); ctx.fillRect(x, y, s, s);
    ctx.fillStyle = shade(color, 0.45); ctx.fillRect(x, y, s - b, s - b);
    ctx.fillStyle = color; ctx.fillRect(x + b, y + b, s - 2 * b, s - 2 * b);
    ctx.fillStyle = 'rgba(255,255,255,.75)'; ctx.fillRect(x + b, y + b, b, b);
    ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.fillRect(x, y + s - 1, s, 1); ctx.fillRect(x + s - 1, y, 1, s);
  }

  function drawNeonGhost(ctx, x, y, s, color) {
    const b = Math.max(1, Math.round(s / 8));
    ctx.fillStyle = shade(color, -0.75);
    ctx.fillRect(x + b, y + b, s - 2 * b, s - 2 * b);
    ctx.strokeStyle = color;
    ctx.globalAlpha = 0.6;
    ctx.lineWidth = b;
    ctx.strokeRect(x + b * 1.5, y + b * 1.5, s - b * 3, s - b * 3);
    ctx.globalAlpha = 1;
  }

  function renderBoard() {
    const s = cell, w = s * COLS, h = s * ROWS;
    const ctx = bctx;
    ctx.fillStyle = theme.boardBg;
    ctx.fillRect(0, 0, w, h);

    if (theme.lcd) {
      // faint "unlit pixel" cells, like a reflective LCD matrix
      const g = Math.max(1, Math.round(s / 14));
      ctx.fillStyle = theme.unlit;
      for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) ctx.fillRect(x * s + g, y * s + g, s - 2 * g, s - 2 * g);
    } else {
      ctx.fillStyle = theme.dot;                           // dotted grid
      const d = Math.max(1, Math.round(s / 12));
      for (let y = 1; y < ROWS; y++) for (let x = 1; x < COLS; x++) ctx.fillRect(x * s - (d >> 1), y * s - (d >> 1), d, d);
    }

    if (state === 'title' || !board) { renderAttract(ctx, s); return; }

    // locked blocks
    const flash = clearingRows ? Math.floor(clearTimer / 0.05) % 2 === 0 : false;
    const progress = clearingRows ? clearTimer / CLEAR_TIME : 0;
    for (let y = HIDDEN; y < TOTAL; y++) {
      const clearing = clearingRows && clearingRows.includes(y);
      for (let x = 0; x < COLS; x++) {
        const v = board[y][x];
        if (!v) continue;
        if (clearing) {
          if (Math.abs(x - 4.5) < progress * 5.5) continue;
          drawBlock(ctx, x * s, (y - HIDDEN) * s, s, flash ? 'W' : v);
        } else {
          drawBlock(ctx, x * s, (y - HIDDEN) * s, s, v);
        }
      }
    }

    // game-over curtain
    if (state === 'over') {
      const rowsDone = Math.min(ROWS, Math.floor(overTimer / 0.035));
      for (let i = 0; i < rowsDone; i++) {
        const y = ROWS - 1 - i;
        for (let x = 0; x < COLS; x++) drawBlock(ctx, x * s, y * s, s, 'X');
      }
    }

    // ghost + active piece
    if (cur && state !== 'over') {
      if (settings.ghost) {
        const gy = ghostY();
        if (gy !== cur.y) for (const [x, y] of cellsOf(cur.type, cur.rot, cur.x, gy)) if (y >= HIDDEN) drawGhost(ctx, x * s, (y - HIDDEN) * s, s, cur.type);
      }
      const lockFade = grounded() ? 1 - Math.min(lockTimer / LOCK_DELAY, 1) * 0.35 : 1;
      ctx.globalAlpha = lockFade;
      for (const [x, y] of cellsOf(cur.type, cur.rot, cur.x, cur.y)) if (y >= HIDDEN) drawBlock(ctx, x * s, (y - HIDDEN) * s, s, cur.type);
      ctx.globalAlpha = 1;
    }

    // popup text
    if (popup) {
      const a = popup.t < 0.8 ? 1 : 1 - (popup.t - 0.8) / 0.3;
      const fs = Math.max(8, Math.round(s * 0.6));
      ctx.globalAlpha = Math.max(0, a);
      ctx.font = `${fs}px "Press Start 2P", ui-monospace, monospace`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const yy = h * 0.35 - popup.t * s * 1.2;
      ctx.fillStyle = theme.textShadow; ctx.fillText(popup.text, w / 2 + 3, yy + 3);
      ctx.fillStyle = popup.text.startsWith('QUAD') ? theme.quadText : theme.text;
      ctx.fillText(popup.text, w / 2, yy);
      ctx.globalAlpha = 1;
    }
  }

  // Idle demo pattern behind the title screen.
  let attractT = 0;
  function renderAttract(ctx, s) {
    const rows = 6;
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < COLS; x++) {
        const k = (x * 7 + y * 13 + Math.floor(attractT * 2)) % 9;
        if (k < 6 && (x + y) % 5 !== 0) drawBlock(ctx, x * s, (ROWS - 1 - y) * s, s, TYPES[(x + y) % 7]);
      }
    }
  }

  function drawMini(canvas, ctx, types, dimFirst) {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    ctx.clearRect(0, 0, w, h);
    if (!types.length || !w || !h) return;
    const horiz = w > h * 1.6;
    const n = Math.max(1, Math.min(types.length, horiz ? Math.floor(w / (h * 1.5)) : Math.floor(h / Math.max(w * 0.3, 22))));
    const sw = horiz ? w / n : w, sh = horiz ? h : h / n;
    for (let i = 0; i < n; i++) {
      const type = types[i];
      const m = ROT[type][0];
      let minX = 9, maxX = -1, minY = 9, maxY = -1;
      for (let r = 0; r < m.length; r++) for (let c = 0; c < m.length; c++) if (m[r][c]) {
        minX = Math.min(minX, c); maxX = Math.max(maxX, c); minY = Math.min(minY, r); maxY = Math.max(maxY, r);
      }
      const bw = maxX - minX + 1, bh = maxY - minY + 1;
      const scale = i === 0 ? 1 : 0.8;
      const s = Math.max(3, Math.floor(Math.min(sw / 4.8, sh / 2.8) * scale));
      const ox = (horiz ? i * sw : 0) + (sw - bw * s) / 2;
      const oy = (horiz ? 0 : i * sh) + (sh - bh * s) / 2;
      ctx.globalAlpha = dimFirst && i === 0 ? 0.35 : 1;
      for (let r = 0; r < m.length; r++) for (let c = 0; c < m.length; c++) if (m[r][c]) {
        drawBlock(ctx, Math.round(ox + (c - minX) * s), Math.round(oy + (r - minY) * s), s, type);
      }
      ctx.globalAlpha = 1;
    }
  }

  function renderSide() {
    if (!sideDirty) return;
    sideDirty = false;
    drawMini(holdCanvas, hctx, holdType && state !== 'title' ? [holdType] : [], holdUsed);
    drawMini(nextCanvas, nctx, queue && state !== 'title' ? queue.slice(0, 5) : [], false);
  }

  // ---------------------------------------------------------------- layout
  function sizeCanvas(c, ctx) {
    const r = c.getBoundingClientRect();
    const w = Math.max(1, Math.round(r.width * dpr)), h = Math.max(1, Math.round(r.height * dpr));
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.imageSmoothingEnabled = false;
  }

  function fit() {
    dpr = Math.min(window.devicePixelRatio || 1, 3);
    const r = wrap.getBoundingClientRect();
    const pad = 12; // room for the frame drawn with box-shadow
    cell = Math.max(6, Math.floor(Math.min((r.width - pad) / COLS, (r.height - pad) / ROWS)));
    box.style.width = cell * COLS + 'px';
    box.style.height = cell * ROWS + 'px';
    document.documentElement.style.setProperty('--cell', cell + 'px');
    boardCanvas.width = cell * COLS * dpr;
    boardCanvas.height = cell * ROWS * dpr;
    bctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    bctx.imageSmoothingEnabled = false;
    sizeCanvas(holdCanvas, hctx);
    sizeCanvas(nextCanvas, nctx);
    sideDirty = true;
  }
  let fitQueued = false;
  function scheduleFit() {
    if (fitQueued) return;
    fitQueued = true;
    requestAnimationFrame(() => { fitQueued = false; fit(); });
  }
  if ('ResizeObserver' in window) {
    const ro = new ResizeObserver(scheduleFit);
    ro.observe(wrap); ro.observe(holdCanvas); ro.observe(nextCanvas);
  }
  window.addEventListener('resize', scheduleFit);
  window.addEventListener('orientationchange', () => setTimeout(fit, 250));
  document.fonts?.ready.then(() => { sideDirty = true; });

  // ---------------------------------------------------------------- main loop
  let last = performance.now();
  function frame(now) {
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
    last = now;
    attractT += dt;
    pollGamepads();
    update(dt);
    renderBoard();
    renderSide();
    requestAnimationFrame(frame);
  }

  // ---------------------------------------------------------------- menus & settings
  function toggleSetting(key) {
    settings[key] = !settings[key];
    store.set(key, settings[key]);
    if (key === 'sound' || key === 'music') {
      if (settings.sound && settings.music && state === 'playing') { Sound.ensure(); Sound.startMusic(); }
      else Sound.stopMusic();
    }
    refreshToggles();
  }
  function applyTheme(key) {
    themeKey = THEMES[key] ? key : 'neon';
    theme = THEMES[themeKey];
    store.set('theme', themeKey);
    document.documentElement.dataset.theme = themeKey;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme.meta);
    sideDirty = true;
    refreshToggles();
  }
  function cycleTheme() {
    applyTheme(THEME_ORDER[(THEME_ORDER.indexOf(themeKey) + 1) % THEME_ORDER.length]);
  }

  function refreshToggles() {
    for (const b of $$('[data-cmd="theme"]')) b.textContent = `THEME ${theme.label}`;
    el.theme.textContent = themeKey === 'lcd' ? 'LCD' : 'NEO';
    for (const b of $$('[data-toggle]')) {
      const k = b.dataset.toggle;
      b.textContent = `${k.toUpperCase()} ${settings[k] ? 'ON' : 'OFF'}`;
    }
    el.mute.classList.toggle('off', !settings.sound);
  }

  let installEvent = null;
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    installEvent = e;
    $('#btn-install').hidden = false;
  });
  window.addEventListener('appinstalled', () => { $('#btn-install').hidden = true; installEvent = null; });

  const standalone = matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches || navigator.standalone;
  const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (isIOS && !standalone) $('#ios-hint').hidden = false;
  const fsEl = document.documentElement;
  const canFS = !standalone && (fsEl.requestFullscreen || fsEl.webkitRequestFullscreen) && !isIOS;
  if (canFS) $('#btn-fs').hidden = false;

  overlay.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    Sound.ensure();
    if (b.dataset.toggle) { toggleSetting(b.dataset.toggle); return; }
    switch (b.dataset.cmd) {
      case 'start': startGame(); break;
      case 'resume': resumeGame(); break;
      case 'theme': cycleTheme(); break;
      case 'quit': quitToMenu(); break;
      case 'fullscreen':
        if (document.fullscreenElement || document.webkitFullscreenElement) (document.exitFullscreen || document.webkitExitFullscreen).call(document);
        else (fsEl.requestFullscreen || fsEl.webkitRequestFullscreen).call(fsEl).catch?.(() => {});
        break;
      case 'install':
        if (installEvent) { installEvent.prompt(); installEvent.userChoice.finally(() => { installEvent = null; $('#btn-install').hidden = true; }); }
        break;
    }
  });
  // Tap on the board while on the title screen also starts.
  overlay.addEventListener('pointerdown', markTouch);

  el.pause.addEventListener('click', () => { Sound.ensure(); state === 'playing' ? pauseGame() : state === 'paused' ? resumeGame() : null; });
  el.theme.addEventListener('click', cycleTheme);
  el.mute.addEventListener('click', () => { Sound.ensure(); toggleSetting('sound'); });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) pauseGame();
    else if (wakeSentinelWanted) wakeLock(true);
  });

  // Keep the screen awake while playing (where supported).
  let wakeSentinel = null, wakeSentinelWanted = false;
  async function wakeLock(on) {
    wakeSentinelWanted = on;
    try {
      if (on && 'wakeLock' in navigator && !wakeSentinel) {
        wakeSentinel = await navigator.wakeLock.request('screen');
        wakeSentinel.addEventListener('release', () => { wakeSentinel = null; });
      } else if (!on && wakeSentinel) {
        await wakeSentinel.release();
        wakeSentinel = null;
      }
    } catch { /* not allowed — ignore */ }
  }

  // ---------------------------------------------------------------- boot
  applyTheme(themeKey);
  updateStats();
  fit();
  showScreen('title');
  requestAnimationFrame((t) => { last = t; requestAnimationFrame(frame); });

  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
  }
})();
