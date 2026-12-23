(function () {
  'use strict';
  const { N, CELLS, LEVELS, chooseMove, winningLine, threats } = window.GomokuAI;
  const $ = (id) => document.getElementById(id);
  const calm = matchMedia('(prefers-reduced-motion: reduce)');

  // ---- 設定與存檔 ----
  const KEY = 'gomoku3d';
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(KEY)) || {}; } catch { /* 無法讀取就用預設值 */ }
  const cfg = {
    level: Number.isInteger(saved.level) && saved.level >= 1 && saved.level <= 10 ? saved.level : 3,
    side: saved.side === 2 ? 2 : 1,
    confirm: typeof saved.confirm === 'boolean' ? saved.confirm : matchMedia('(pointer: coarse)').matches,
    sound: saved.sound !== false,
    taunt: saved.taunt !== false,
    voice: saved.voice !== false,
    record: saved.record && typeof saved.record === 'object' ? saved.record : {},
  };
  const save = () => {
    try { localStorage.setItem(KEY, JSON.stringify({ ...cfg, game: over ? null : { moves, human, minLevel } })); } catch { /* 私密模式 */ }
  };

  // ---- 棋局狀態 ----
  let cells = Array(CELLS).fill(0), moves = [], human = cfg.side, minLevel = cfg.level;
  let over = false, thinking = false, cursor = -1;
  const turn = () => (moves.length % 2) + 1;

  // ---- 電腦思考（Worker 不可用時改在主執行緒執行） ----
  let worker = null, job = 0;
  function stopThinking() {
    job++;
    if (thinking && worker) { worker.terminate(); worker = null; }
    thinking = false;
  }
  function think() {
    const id = ++job, start = performance.now();
    const req = { cells: cells.slice(), player: turn(), level: cfg.level };
    minLevel = Math.min(minLevel, cfg.level);
    thinking = true;
    refresh();
    const done = (c) => setTimeout(() => {
      if (id !== job) return;
      thinking = false;
      place(c);
    }, Math.max(0, 450 - (performance.now() - start)));
    const local = () => setTimeout(() => { if (id === job) done(chooseMove(req.cells, req.player, req.level, 0.4)); }, 60);
    try {
      worker = worker || new Worker('js/ai.js');
      worker.onmessage = (e) => done(e.data);
      worker.onerror = () => { worker = null; if (id === job) local(); };
      worker.postMessage(req);
    } catch { worker = null; local(); }
  }

  function place(c) {
    if (over || cells[c]) return;
    const p = turn(), before = threats(cells, 3 - p);
    cells[c] = p;
    moves.push(c);
    cursor = -1;
    view.addStone(c, p, true);
    click(p);
    const line = winningLine(cells, c);
    if (line || moves.length === CELLS) {
      over = true;
      const r = (cfg.record[minLevel] = cfg.record[minLevel] || { w: 0, l: 0, d: 0 });
      r[!line ? 'd' : p === human ? 'w' : 'l']++;
      if (line) view.showWin(line);
    }
    view.mark(c);
    save();
    refresh();
    if (over) finish(line ? p : 0); else comment(p, before);
    if (!over && turn() !== human) think();
  }

  // ---- 狐狸對手的反應 ----
  let idle = 0, lostInRow = 0;
  const greeting = () => (cfg.level <= 2 ? 'greetLow' : cfg.level >= 9 ? 'greetHigh' : 'greet');
  function comment(p, before) {
    const mine = threats(cells, 3 - human), yours = threats(cells, human);
    if (p === human) {
      if (mine.fives) return; // 電腦馬上要贏了，留到終局再說
      if (yours.fives > 1) rival.react('doomed');
      else if (yours.fives) rival.react('fourByHuman', true);
      else if (yours.opens && !before.opens) rival.react('worried', true);
      return;
    }
    if (yours.fives) rival.react('worried', true);
    else if (mine.fives > 1) rival.react('winning');
    else if (mine.fives) rival.react('check');
    else if (before.fives || (before.opens && !yours.opens)) rival.react('block');
    else if (mine.opens) rival.react('pressure');
    else if (Math.random() < 0.4) rival.react('chat', true);
    waitForHuman();
  }
  function waitForHuman() {
    clearTimeout(idle);
    idle = setTimeout(() => { if (!over && !thinking && !document.hidden) rival.react('idle', true); }, 25000);
  }
  function finish(winner) {
    clearTimeout(idle);
    if (winner === human) { lostInRow = 0; rival.base('angry'); rival.react(minLevel >= 9 ? 'loseHigh' : 'lose'); }
    else if (winner) { rival.base('smug'); rival.react(++lostInRow > 1 ? 'winAgain' : 'win'); }
    else { rival.base('bored'); rival.react('draw'); }
  }

  function newGame() {
    stopThinking();
    cells = Array(CELLS).fill(0); moves = []; over = false; cursor = -1;
    human = cfg.side; minLevel = cfg.level;
    view.rebuild();
    save();
    refresh();
    rival.base('calm');
    rival.react(greeting());
    waitForHuman();
    if (turn() !== human) think();
  }

  function undo() {
    if (over || !moves.some((_, i) => (i % 2) + 1 === human)) return;
    stopThinking();
    do cells[moves.pop()] = 0; while (turn() !== human);
    cursor = -1;
    view.rebuild();
    save();
    refresh();
    rival.react('undo');
    waitForHuman();
  }

  function humanPlay(c) {
    if (c < 0 || over || thinking || turn() !== human || cells[c]) return;
    place(c);
  }

  function refresh() {
    const last = moves[moves.length - 1];
    let text;
    if (over) text = !winningLine(cells, last) ? '平手，棋盤下滿了' : cells[last] === human ? '你贏了！' : '電腦贏了，再來一局？';
    else if (thinking) text = '電腦思考中…';
    else if (cfg.confirm && cursor >= 0) text = '再點一次落子';
    else text = `輪到你了，${human === 1 ? '黑' : '白'}子`;
    if ($('status').textContent !== text) $('status').textContent = text;
    $('levelName').textContent = `${cfg.level} 級 ${LEVELS[cfg.level - 1].name}`;
    $('level').setAttribute('aria-valuetext', $('levelName').textContent);
    const r = cfg.record[cfg.level];
    $('record').textContent = r ? `此難度 ${r.w} 勝 ${r.l} 負 ${r.d} 和` : '此難度還沒有對戰紀錄';
    $('undo').disabled = over || !moves.some((_, i) => (i % 2) + 1 === human);
    if (!over) rival.base(thinking ? 'think' : 'calm');
    view.ghost(!over && !thinking ? cursor : -1);
  }

  // ---- 音效 ----
  let audio = null;
  function click(p) {
    if (!cfg.sound) return;
    try {
      audio = audio || new AudioContext();
      if (audio.state === 'suspended') audio.resume();
      const t = audio.currentTime + (calm.matches ? 0 : 0.16);
      [[p === 1 ? 900 : 1150, 0.22, 0.06], [p === 1 ? 210 : 250, 0.3, 0.11]].forEach(([f, g, d]) => {
        const o = audio.createOscillator(), a = audio.createGain();
        o.frequency.setValueAtTime(f, t);
        o.frequency.exponentialRampToValueAtTime(f * 0.6, t + d);
        a.gain.setValueAtTime(0.0001, audio.currentTime);
        a.gain.setValueAtTime(g, t);
        a.gain.exponentialRampToValueAtTime(0.0001, t + d);
        o.connect(a).connect(audio.destination);
        o.start(t); o.stop(t + d);
      });
    } catch { /* 沒有音效也能玩 */ }
  }

  // ---- 3D 場景 ----
  function createView() {
    const T = window.THREE, canvas = $('view');
    const renderer = new T.WebGLRenderer({ canvas, antialias: true });
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = T.PCFShadowMap;
    renderer.toneMapping = T.ACESFilmicToneMapping;
    const scene = new T.Scene();
    scene.background = new T.Color('#2c4c86');
    const pm = new T.PMREMGenerator(renderer);
    scene.environment = pm.fromScene(new T.RoomEnvironment(), 0.04).texture;
    scene.environmentIntensity = 0.45;
    const camera = new T.PerspectiveCamera(34, 1, 0.1, 200);
    const controls = new T.OrbitControls(camera, canvas);
    controls.enablePan = false;
    controls.enableDamping = !calm.matches;
    controls.maxPolarAngle = 1.35;

    scene.add(new T.HemisphereLight('#ffffff', '#5b6f9c', 0.9));
    const sun = new T.DirectionalLight('#fff1d8', 2.6);
    sun.position.set(-9, 16, -7);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -13, right: 13, top: 13, bottom: -13, near: 1, far: 45 });
    sun.shadow.normalBias = 0.03;
    sun.shadow.radius = 4;
    scene.add(sun);

    // 木紋：一張頂面（含格線）與一張側面
    const SIZE = N + 1.2;
    function wood(grid) {
      const S = 2048, k = S / SIZE, cv = document.createElement('canvas');
      cv.width = S; cv.height = S;
      const g = cv.getContext('2d');
      g.fillStyle = '#dda653'; g.fillRect(0, 0, S, S);
      for (let i = 0; i < 230; i++) {
        const x = Math.random() * S, a = 6 + Math.random() * 16, ph = Math.random() * 6;
        g.strokeStyle = Math.random() < 0.6 ? 'rgba(140,78,20,.13)' : 'rgba(255,222,150,.16)';
        g.lineWidth = 1 + Math.random() * 7;
        g.beginPath();
        for (let y = 0; y <= S; y += 64) g.lineTo(x + Math.sin(y / 520 + ph) * a, y);
        g.stroke();
      }
      if (grid) {
        const at = (i) => (i + (SIZE - N + 1) / 2) * k;
        g.strokeStyle = g.fillStyle = '#2b1a06';
        for (let i = 0; i < N; i++) {
          g.lineWidth = i === 0 || i === N - 1 ? 7 : 4;
          g.beginPath();
          g.moveTo(at(i), at(0)); g.lineTo(at(i), at(N - 1));
          g.moveTo(at(0), at(i)); g.lineTo(at(N - 1), at(i));
          g.lineCap = 'square'; g.stroke();
        }
        [[3, 3], [11, 3], [7, 7], [3, 11], [11, 11]].forEach(([x, y]) => {
          g.beginPath(); g.arc(at(x), at(y), 13, 0, 7); g.fill();
        });
      }
      const t = new T.CanvasTexture(cv);
      t.colorSpace = T.SRGBColorSpace;
      t.anisotropy = renderer.capabilities.getMaxAnisotropy();
      return t;
    }
    const DEPTH = 1.5;
    const side = new T.MeshStandardMaterial({ map: wood(false), roughness: 0.6, color: '#d9b48a' });
    const top = new T.MeshStandardMaterial({ map: wood(true), roughness: 0.55 });
    const board = new T.Mesh(new T.BoxGeometry(SIZE, DEPTH, SIZE), [side, side, top, side, side, side]);
    board.position.y = -DEPTH / 2;
    board.castShadow = board.receiveShadow = true;
    scene.add(board);
    const cloth = new T.Mesh(new T.PlaneGeometry(300, 300), new T.ShadowMaterial({ opacity: 0.38, color: '#071230' }));
    cloth.rotation.x = -Math.PI / 2;
    cloth.position.y = -DEPTH;
    cloth.receiveShadow = true;
    scene.add(cloth);

    // 棋子
    const H = 0.175, geo = new T.SphereGeometry(0.46, 40, 24);
    geo.scale(1, H / 0.46, 1);
    const mats = [null,
      new T.MeshPhysicalMaterial({ color: '#15161a', roughness: 0.32, clearcoat: 0.5, clearcoatRoughness: 0.25 }),
      new T.MeshPhysicalMaterial({ color: '#f4f1e8', roughness: 0.25, clearcoat: 0.6, clearcoatRoughness: 0.15 })];
    const ghostMats = mats.map((m) => m && Object.assign(m.clone(), { transparent: true, opacity: 0.55 }));
    const stones = new T.Group(), rings = new T.Group();
    scene.add(stones, rings);
    const px = (c) => (c % N) - (N - 1) / 2, pz = (c) => Math.floor(c / N) - (N - 1) / 2;
    const flat = (geom, color) => {
      const m = new T.Mesh(geom, new T.MeshBasicMaterial({ color, toneMapped: false }));
      m.rotation.x = -Math.PI / 2;
      return m;
    };
    const dot = flat(new T.CircleGeometry(0.13, 24), '#e5402a');
    dot.visible = false;
    const ghost = new T.Mesh(geo, ghostMats[1]);
    ghost.visible = false;
    const aim = flat(new T.RingGeometry(0.47, 0.54, 40), '#e5402a');
    aim.visible = false;
    scene.add(dot, ghost, aim);
    const ringGeo = new T.TorusGeometry(0.46, 0.055, 10, 40);

    let drops = [], raf = 0, tween = null, needFrames = 2;
    const wake = () => { needFrames = 2; if (!raf) raf = requestAnimationFrame(frame); };
    function frame(now) {
      raf = 0;
      drops = drops.filter((d) => {
        const t = Math.min(1, (now - d.t) / 170);
        d.m.position.y = H + 1.6 * (1 - t * t);
        return t < 1;
      });
      if (tween) {
        const t = Math.min(1, (now - tween.t) / 450), e = t * t * (3 - 2 * t);
        setAngles(tween.a + (tween.b - tween.a) * e, tween.az * (1 - e), tween.d + (tween.dist - tween.d) * e);
        if (t >= 1) { tween = null; controls.enabled = true; }
      }
      dot.visible = !!dot.userData.on && !drops.length;
      if (controls.update()) needFrames = 2;
      renderer.render(scene, camera);
      if (drops.length || tween || --needFrames > 0) raf = requestAnimationFrame(frame);
    }
    controls.addEventListener('change', wake);
    controls.addEventListener('start', () => { moved = true; });

    // ---- 視角：自動算出能容納整個棋盤的距離 ----
    let topDown = false, moved = false;
    const v = new T.Vector3();
    function setAngles(polar, az, dist) {
      camera.position.setFromSphericalCoords(dist, polar, az).add(controls.target);
      camera.lookAt(controls.target);
      camera.updateMatrixWorld();
    }
    function fit(polar) {
      let lo = 5, hi = 120;
      for (let i = 0; i < 24; i++) {
        const mid = (lo + hi) / 2, r = SIZE / 2;
        setAngles(polar, 0, mid);
        const ok = [-r, r].every((x) => [-r, r].every((z) => [0, -DEPTH].every((y) => {
          v.set(x, y, z).project(camera);
          return Math.abs(v.x) < 0.94 && Math.abs(v.y) < 0.9 && v.z < 1;
        })));
        if (ok) hi = mid; else lo = mid;
      }
      return hi;
    }
    const wanted = () => (topDown ? 0.02 : camera.aspect < 1 ? 0.55 : 0.75);
    function reset(animate) {
      const from = { d: controls.getDistance(), a: controls.getPolarAngle(), az: controls.getAzimuthalAngle() };
      const dist = fit(wanted());
      controls.minDistance = dist * 0.45; controls.maxDistance = dist * 1.6;
      moved = false;
      if (animate && !calm.matches) {
        setAngles(from.a, from.az, from.d);
        controls.enabled = false;
        tween = { ...from, b: wanted(), dist, t: performance.now() };
      } else { tween = null; controls.enabled = true; setAngles(wanted(), 0, dist); }
      wake();
    }
    function resize() {
      const { clientWidth: w, clientHeight: h } = canvas;
      if (!w || !h) return;
      renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      if (moved) wake(); else reset(false);
    }
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);
    canvas.addEventListener('webglcontextrestored', wake);

    // ---- 點選 ----
    const ray = new T.Raycaster(), plane = new T.Plane(new T.Vector3(0, 1, 0), -0.08), hit = new T.Vector3();
    function pick(e) {
      const b = canvas.getBoundingClientRect();
      ray.setFromCamera(new T.Vector2(((e.clientX - b.left) / b.width) * 2 - 1, 1 - ((e.clientY - b.top) / b.height) * 2), camera);
      if (!ray.ray.intersectPlane(plane, hit)) return -1;
      const x = Math.round(hit.x + (N - 1) / 2), y = Math.round(hit.z + (N - 1) / 2);
      return x >= 0 && y >= 0 && x < N && y < N ? y * N + x : -1;
    }
    const free = (c) => (c >= 0 && !cells[c] ? c : -1);
    const ready = () => !over && !thinking && turn() === human;
    const downs = new Map();
    let gesture = null;
    canvas.addEventListener('pointerdown', (e) => {
      downs.set(e.pointerId, 1);
      gesture = downs.size === 1 && e.button === 0 ? { x: e.clientX, y: e.clientY } : null;
    });
    canvas.addEventListener('pointermove', (e) => {
      if (gesture && Math.hypot(e.clientX - gesture.x, e.clientY - gesture.y) > 8) gesture = null;
      if (e.pointerType !== 'mouse' || e.buttons || cfg.confirm || !ready()) return;
      const c = free(pick(e));
      canvas.classList.toggle('aim', c >= 0);
      if (c !== cursor) { cursor = c; refresh(); }
    });
    const end = (e) => {
      downs.delete(e.pointerId);
      const g = gesture;
      gesture = null;
      if (e.type !== 'pointerup' || !g || !ready()) return;
      const c = free(pick(e));
      if (cfg.confirm && c !== cursor) { cursor = c; refresh(); } else humanPlay(c);
    };
    canvas.addEventListener('pointerup', end);
    canvas.addEventListener('pointercancel', end);
    canvas.addEventListener('pointerleave', (e) => {
      if (e.pointerType === 'mouse' && !cfg.confirm && cursor >= 0) { cursor = -1; refresh(); }
    });

    const api = {
      addStone(c, p, animate) {
        const m = new T.Mesh(geo, mats[p]);
        m.position.set(px(c), H, pz(c));
        m.castShadow = m.receiveShadow = true;
        stones.add(m);
        if (animate && !calm.matches) { m.position.y = H + 1.6; drops.push({ m, t: performance.now() }); }
        wake();
      },
      mark(c) {
        dot.userData.on = c >= 0;
        if (c >= 0) dot.position.set(px(c), H * 2 + 0.012, pz(c));
        wake();
      },
      ghost(c) {
        ghost.visible = aim.visible = c >= 0;
        if (c >= 0) {
          ghost.material = ghostMats[human];
          ghost.position.set(px(c), H, pz(c));
          aim.position.set(px(c), 0.012, pz(c));
        }
        wake();
      },
      showWin(line) {
        line.forEach((c) => {
          const m = new T.Mesh(ringGeo, new T.MeshBasicMaterial({ color: '#e5402a', toneMapped: false }));
          m.rotation.x = Math.PI / 2;
          m.position.set(px(c), 0.16, pz(c));
          rings.add(m);
        });
        wake();
      },
      rebuild() {
        stones.clear(); rings.clear(); drops = [];
        moves.forEach((c, i) => api.addStone(c, (i % 2) + 1, false));
        api.mark(moves.length ? moves[moves.length - 1] : -1);
      },
      toggle() { topDown = !topDown; reset(true); return topDown; },
      // 供自動測試使用：某格在畫面上的座標
      screen(c) {
        camera.updateMatrixWorld();
        v.set(px(c), 0.08, pz(c)).project(camera);
        const b = canvas.getBoundingClientRect();
        return [b.left + ((v.x + 1) / 2) * b.width, b.top + ((1 - v.y) / 2) * b.height];
      },
    };
    resize();
    return api;
  }

  let view, rival;
  try { view = createView(); } catch (e) {
    console.error(e);
    $('fallback').hidden = false;
    $('rival').hidden = $('view').hidden = $('camera').hidden = $('panel').hidden = true;
    return;
  }

  rival = window.createRival({ canvas: $('face'), bubble: $('bubble'), calm, options: cfg });
  // 視線跟著指標；電腦思考時改看棋盤
  addEventListener('pointermove', (e) => {
    const b = $('poke').getBoundingClientRect();
    rival.look((e.clientX - b.left - b.width / 2) / 450, (b.top + b.height / 2 - e.clientY) / 450);
  });

  // ---- 控制項 ----
  $('level').value = cfg.level;
  $('side' + cfg.side).checked = true;
  $('confirm').checked = cfg.confirm;
  $('sound').checked = cfg.sound;
  $('level').addEventListener('input', (e) => { cfg.level = +e.target.value; if (!moves.length) minLevel = cfg.level; save(); refresh(); });
  let shown = cfg.level;
  $('level').addEventListener('change', () => {
    if (cfg.level !== shown) rival.react(cfg.level > shown ? 'levelUp' : 'levelDown');
    shown = cfg.level;
  });
  for (const id of ['taunt', 'voice']) {
    $(id).checked = cfg[id];
    $(id).addEventListener('change', (e) => { cfg[id] = e.target.checked; if (!cfg[id]) { if (id === 'taunt') rival.quiet(); else rival.hush(); } save(); });
  }
  $('poke').addEventListener('click', () => rival.react('poke'));
  document.querySelectorAll('[name=side]').forEach((r) => r.addEventListener('change', () => {
    cfg.side = +r.value;
    // 還沒下子就立刻換邊；棋局進行中則下一局生效
    if (over || !moves.some((_, i) => (i % 2) + 1 === human)) newGame();
    else { save(); $('status').textContent = '下一局起換邊'; }
  }));
  $('confirm').addEventListener('change', (e) => { cfg.confirm = e.target.checked; cursor = -1; save(); refresh(); });
  $('sound').addEventListener('change', (e) => { cfg.sound = e.target.checked; save(); });
  $('new').addEventListener('click', newGame);
  $('undo').addEventListener('click', undo);
  $('camera').addEventListener('click', (e) => { e.currentTarget.textContent = view.toggle() ? '斜視' : '俯視'; });
  $('view').addEventListener('keydown', (e) => {
    const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (over || thinking) return;
    if (step) {
      e.preventDefault();
      const c = cursor < 0 ? (moves.length ? moves[moves.length - 1] : (CELLS - 1) / 2) : cursor;
      const x = Math.min(N - 1, Math.max(0, (c % N) + step[0])), y = Math.min(N - 1, Math.max(0, Math.floor(c / N) + step[1]));
      cursor = y * N + x;
      refresh();
    } else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); humanPlay(cursor); }
  });

  // ---- 還原未下完的棋局 ----
  const g = saved.game;
  if (g && Array.isArray(g.moves) && g.moves.length < CELLS && new Set(g.moves).size === g.moves.length &&
      g.moves.every((c) => Number.isInteger(c) && c >= 0 && c < CELLS) && (g.human === 1 || g.human === 2)) {
    moves = g.moves;
    human = g.human;
    minLevel = g.minLevel >= 1 && g.minLevel <= 10 ? g.minLevel : cfg.level;
    moves.forEach((c, i) => { cells[c] = (i % 2) + 1; });
  }
  view.rebuild();
  refresh();
  rival.react(moves.length ? 'resume' : greeting());
  waitForHuman();
  if (turn() !== human) think();
  window.__gomoku = { rival, screen: view.screen, state: () => ({ moves: moves.slice(), over, thinking, human }) };
})();
