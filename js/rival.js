/* 3D 狐狸頭像：表情由一組數值描述，每一格都往目標值靠近，因此任何表情之間都能平順轉換。 */
(function () {
  'use strict';
  // brow 眉毛高度、angry 眉頭下壓（負值為八字眉）、lid 上眼皮、low 下眼皮、curve 嘴角、open 張嘴、
  // wide 嘴寬、skew 歪嘴、ear 耳朵下垂、tilt 歪頭、nod 低頭、pupil 瞳孔、sweat 汗、tear 眼淚、shake 晃動
  const REST = { brow: 0, angry: 0.15, cock: 0, lid: 0.28, low: 0.1, curve: 0.5, open: 0, wide: 1, skew: 0.5, ear: 0, tilt: 0.05, nod: 0, pupil: 1, sweat: 0, tear: 0, shake: 0 };
  const FACES = {
    calm: {},
    smug: { cock: 1, lid: 0.45, low: 0.3, curve: 0.9, skew: 1, tilt: 0.16 },
    think: { cock: 0.7, angry: 0.4, lid: 0.35, curve: -0.15, wide: 0.55, skew: 0.3, tilt: -0.14 },
    laugh: { brow: 0.5, angry: -0.2, lid: 0.72, low: 0.75, curve: 1, open: 1, wide: 1.15, skew: 0, nod: -0.16, shake: 1 },
    evil: { brow: -0.2, angry: 1, lid: 0.3, low: 0.35, curve: 1, open: 0.35, wide: 1.2, skew: 0.3, nod: 0.14, pupil: 0.8 },
    bored: { brow: 0.1, angry: -0.1, lid: 0.6, low: 0, curve: -0.1, wide: 0.7, skew: 0.2, ear: 0.4, tilt: 0.2 },
    shock: { brow: 1, angry: -0.5, lid: 0, low: 0, curve: -0.4, open: 0.8, wide: 0.6, skew: 0, ear: -0.2, tilt: 0, pupil: 0.55, sweat: 1 },
    worry: { brow: 0.6, angry: -0.8, lid: 0.1, low: 0.1, curve: -0.6, wide: 0.8, skew: 0.2, ear: 0.6, tilt: -0.08, pupil: 0.75, sweat: 1 },
    angry: { brow: -0.3, angry: 1.2, lid: 0.25, low: 0.3, curve: -0.8, open: 0.25, wide: 0.9, skew: 0, ear: 0.8, nod: 0.1, shake: 0.6 },
    cry: { brow: 0.5, angry: -1.1, lid: 0.4, low: 0.4, curve: -1, open: 0.5, wide: 0.9, skew: 0, ear: 1, nod: 0.12, tear: 1, shake: 0.4 },
  };
  // 情境 -> 可能的表情
  const MOODS = {
    greet: ['smug'], greetLow: ['smug'], greetHigh: ['evil'], resume: ['smug'], chat: ['smug', 'bored', 'laugh'],
    pressure: ['evil', 'smug'], check: ['evil'], winning: ['laugh'], block: ['smug', 'bored'], worried: ['worry'],
    fourByHuman: ['bored', 'think'], doomed: ['shock'], win: ['laugh'], winAgain: ['laugh'], lose: ['cry', 'angry'], loseHigh: ['shock'],
    draw: ['bored'], undo: ['laugh', 'smug'], idle: ['bored'], levelUp: ['evil'], levelDown: ['laugh'], poke: ['angry'],
  };

  // 語音的 [音調, 語速]：預設又尖又快，隨情緒起伏
  const VOICE = {
    smug: [1.35, 1.15], think: [1.2, 1.05], laugh: [1.8, 1.35], evil: [0.85, 1.05], bored: [1.05, 0.9],
    shock: [2, 1.5], worry: [1.65, 1.35], angry: [1.5, 1.45], cry: [1.75, 1],
  };

  function createHead(canvas, calm) {
    const T = window.THREE;
    const renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true });
    renderer.toneMapping = T.ACESFilmicToneMapping;
    const scene = new T.Scene(), camera = new T.PerspectiveCamera(26, 1, 0.1, 30);
    camera.position.set(0, 0.1, 7.6);
    scene.add(new T.HemisphereLight('#ffffff', '#7d6a8c', 2.1));
    const key = new T.DirectionalLight('#fff0d8', 2.6);
    key.position.set(-3, 4, 5);
    const rim = new T.DirectionalLight('#8fb4ff', 2);
    rim.position.set(4, 2, -3);
    scene.add(key, rim);

    const mat = (color, roughness = 0.75) => new T.MeshStandardMaterial({ color, roughness });
    const fur = mat('#f07a24'), cream = mat('#fff3e0'), dark = mat('#3a1c12'), black = mat('#120c10', 0.25);
    const ball = new T.SphereGeometry(1, 40, 28);
    const add = (parent, geo, m, [x, y, z], [a, b, c] = [1, 1, 1]) => {
      const o = new T.Mesh(geo, m);
      o.position.set(x, y, z); o.scale.set(a, b, c);
      parent.add(o);
      return o;
    };
    const head = new T.Group();
    scene.add(head);
    add(head, ball, fur, [0, 0.08, 0], [1.08, 0.95, 0.9]);
    // 臉頰與口鼻
    const MUZZLE = { c: [0, -0.33, 0.6], r: [0.58, 0.4, 0.62] };
    add(head, ball, cream, MUZZLE.c, MUZZLE.r);
    for (const s of [-1, 1]) {
      add(head, ball, cream, [s * 0.62, -0.34, 0.28], [0.5, 0.4, 0.5]);
      for (const [y, l, rot] of [[-0.12, 0.62, 1.75], [-0.42, 0.55, 2.1]]) {
        const tuft = add(head, new T.ConeGeometry(0.24, l, 20), cream, [s * 1.02, y - 0.08, 0.08], [1, 1, 0.6]);
        tuft.rotation.z = -s * rot;
      }
    }
    add(head, ball, black, [0, -0.1, 1.2], [0.15, 0.11, 0.1]);
    const scarf = mat('#e5402a');
    const wrap = add(scene, new T.TorusGeometry(0.62, 0.2, 16, 48), scarf, [0, -0.94, -0.05], [1, 1, 0.9]);
    wrap.rotation.x = Math.PI / 2;

    const ears = [-1, 1].map((s) => {
      const g = new T.Group();
      g.position.set(s * 0.6, 0.68, -0.05);
      add(g, new T.ConeGeometry(0.4, 0.95, 28), fur, [0, 0.36, 0], [1, 1, 0.5]);
      add(g, new T.ConeGeometry(0.25, 0.66, 28), dark, [0, 0.3, 0.13], [1, 1, 0.35]);
      head.add(g);
      return g;
    });

    // 眼睛、眼皮、眉毛
    const lidGeo = new T.SphereGeometry(1, 32, 14, 0, Math.PI * 2, 0, Math.PI / 2);
    const lidMat = mat('#d9651a');
    lidMat.side = T.DoubleSide;
    const eyes = [-1, 1].map((s) => {
      const g = new T.Group();
      g.position.set(s * 0.4, 0.24, 0.66);
      head.add(g);
      add(g, ball, mat('#ffffff', 0.3), [0, 0, 0], [0.27, 0.27, 0.27]);
      const look = new T.Group();
      g.add(look);
      add(look, ball, mat('#e0a512', 0.3), [0, 0, 0.2], [0.155, 0.165, 0.085]);
      const pupil = add(look, ball, black, [0, 0, 0.245], [0.085, 0.12, 0.05]);
      add(look, ball, new T.MeshBasicMaterial({ color: '#fff' }), [-0.05, 0.07, 0.285], [0.03, 0.03, 0.015]);
      const roll = new T.Group();
      g.add(roll);
      const up = add(roll, lidGeo, lidMat, [0, 0, 0], [0.328, 0.328, 0.328]);
      const lo = new T.Group();
      lo.rotation.z = Math.PI;
      g.add(lo);
      const down = add(lo, lidGeo, lidMat, [0, 0, 0], [0.32, 0.32, 0.32]);
      const brow = add(head, new T.CapsuleGeometry(0.055, 0.3, 6, 14), dark, [s * 0.42, 0.62, 0.86]);
      return { s, look, pupil, roll, up, down, brow };
    });

    // 嘴：上下兩條曲線之間的面，貼在口鼻表面
    const SEG = 24;
    function band(color, lift) {
      const geo = new T.BufferGeometry(), idx = [];
      geo.setAttribute('position', new T.Float32BufferAttribute(new Float32Array((SEG + 1) * 4 * 3), 3));
      for (let i = 0; i < SEG; i++) for (let j = 0; j < 3; j++) {
        const a = i * 4 + j, b = a + 4;
        idx.push(a, a + 1, b, b, a + 1, b + 1);
      }
      geo.setIndex(idx);
      const m = new T.Mesh(geo, new T.MeshBasicMaterial({ color, side: T.DoubleSide }));
      m.frustumCulled = false;
      head.add(m);
      const p = geo.attributes.position;
      return (edge) => {
        for (let i = 0; i <= SEG; i++) {
          const [x, hi, low] = edge((i / SEG) * 2 - 1);
          for (let j = 0; j < 4; j++) {
            const y = low + ((hi - low) * j) / 3;
            const u = x / MUZZLE.r[0], w = (y - MUZZLE.c[1]) / MUZZLE.r[1];
            p.setXYZ(i * 4 + j, x, y, MUZZLE.c[2] + MUZZLE.r[2] * Math.sqrt(Math.max(0.02, 1 - u * u - w * w)) + lift);
          }
        }
        p.needsUpdate = true;
      };
    }
    const lips = band('#3a1c12', 0.008), inner = band('#7d1420', 0.016), tongue = band('#f0788a', 0.022), teeth = band('#ffffff', 0.024);
    function mouth(f, open) {
      const W = 0.36 * f.wide, mid = -0.42 + open * 0.05;
      const curve = (t) => mid + f.curve * 0.13 * (t * t - 0.35) * (1 + t * f.skew * 0.8) + (f.curve > 0 ? t * f.skew * 0.03 : 0);
      const gap = (t) => open * 0.25 * Math.sqrt(Math.max(0, 1 - t * t));
      const x = (t) => t * W;
      const round = (t) => 0.02 * Math.sqrt(Math.max(0, 1 - t ** 8)) + 0.002;
      lips((t) => [x(t) * 1.04, curve(t) + round(t), curve(t) - gap(t) - round(t)]);
      inner((t) => [x(t), curve(t), curve(t) - gap(t)]);
      tongue((t) => { const k = t * 0.62, g = gap(k), b = curve(k) - g; return [x(k), b + g * 0.45 * Math.sqrt(1 - t * t), b + g * 0.04]; });
      // 右側虎牙，張嘴或壞笑時露出
      const fang = Math.min(0.09, 0.03 + open * 0.2) * (f.curve > 0.3 || open > 0.15 ? 1 : 0);
      teeth((t) => { const k = 0.52 + t * 0.13; return [x(k), curve(k), curve(k) - fang * (1 - Math.abs(t))]; });
    }

    const water = new T.MeshStandardMaterial({ color: '#8fd4ff', roughness: 0.1, transparent: true, opacity: 0.9 });
    const sweat = add(head, ball, water, [0.86, 0.5, 0.62], [0.08, 0.12, 0.06]);
    const tears = [-1, 1].map((s) => add(head, ball, water, [s * 0.46, 0, 0.92], [0.07, 0.1, 0.05]));

    let cur = { ...REST }, goal = { ...REST }, talkEnd = 0, blinkAt = 1500, raf = 0, last = 0, W = 0;
    const gaze = { x: 0, y: 0, tx: 0, ty: 0 };
    function draw(now) {
      const dt = Math.min(0.1, (now - last) / 1000 || 0.03), k = calm.matches ? 1 : 1 - Math.exp(-dt * 11);
      last = now;
      for (const n in cur) cur[n] += (goal[n] - cur[n]) * k;
      gaze.x += (gaze.tx - gaze.x) * k; gaze.y += (gaze.ty - gaze.y) * k;
      const f = cur, t = calm.matches ? 0 : now / 1000;
      if (now > blinkAt + 160) blinkAt = now + 1600 + Math.random() * 3200;
      const blink = !calm.matches && now > blinkAt ? 1 : 0;
      const talk = !calm.matches && now < talkEnd ? 0.12 + 0.34 * Math.abs(Math.sin(now / 62) * Math.sin(now / 171 + 1)) : 0;

      head.position.y = Math.sin(t * 1.7) * 0.025 + Math.sin(t * 24) * 0.035 * f.shake;
      head.rotation.set(f.nod - gaze.y * 0.16 + Math.sin(t * 1.1) * 0.02 - talk * 0.12, gaze.x * 0.38 + Math.sin(t * 0.7) * 0.04, f.tilt + Math.sin(t * 0.9) * 0.02);
      ears.forEach((e, i) => {
        const s = i ? 1 : -1, twitch = Math.sin(t * 0.8 + i * 2) > 0.985 ? Math.sin(t * 50) * 0.08 : 0;
        e.rotation.set(f.ear * -0.25, 0, -s * (0.2 + f.ear * 0.75) + twitch);
      });
      eyes.forEach((e) => {
        const lid = Math.max(blink, Math.min(1, f.lid));
        e.up.rotation.x = -0.75 + lid * 1.75;
        e.down.rotation.x = -0.95 + Math.min(1, f.low) * 0.85;
        e.roll.rotation.z = e.s * f.angry * 0.28;
        e.look.rotation.set(-gaze.y * 0.4, gaze.x * 0.5, 0);
        e.pupil.scale.set(0.085 * f.pupil, 0.12 * f.pupil, 0.05);
        const up = f.brow * 0.13 + (e.s > 0 ? f.cock * 0.13 : 0);
        e.brow.position.y = 0.62 + up - Math.max(0, f.angry) * 0.05;
        e.brow.position.z = 0.88 - up * 0.45;
        e.brow.rotation.z = Math.PI / 2 + e.s * (f.angry * 0.42 - 0.1);
      });
      mouth(f, Math.max(0, f.open * (talk ? 0.55 : 1) + talk));
      sweat.visible = f.sweat > 0.05;
      sweat.position.y = 0.55 - ((t * 0.5) % 1) * 0.35;
      sweat.scale.set(0.08 * f.sweat, 0.12 * f.sweat, 0.06 * f.sweat);
      tears.forEach((d, i) => {
        const p = (t * 0.9 + i * 0.5) % 1;
        d.visible = f.tear > 0.05;
        d.position.set((i ? 1 : -1) * (0.46 + p * 0.1), 0.02 - p * 0.55, 0.94 - p * 0.05);
        d.scale.set(0.07 * f.tear, 0.1 * f.tear, 0.05 * f.tear);
      });
      renderer.render(scene, camera);
    }
    function loop(now) {
      raf = 0;
      if (now - last >= 30) draw(now); // 約 30 fps，省電
      start();
    }
    function start() { if (!raf && !calm.matches && !document.hidden) raf = requestAnimationFrame(loop); }
    const still = () => { if (calm.matches) draw(performance.now()); else start(); };
    document.addEventListener('visibilitychange', start);
    calm.addEventListener('change', still);
    const ro = new ResizeObserver(() => {
      const w = canvas.clientWidth;
      if (!w || w === W) return;
      W = w;
      renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
      renderer.setSize(w, w, false);
      draw(performance.now());
    });
    ro.observe(canvas);
    start();
    return {
      face(name) { goal = { ...REST, ...FACES[name] }; still(); },
      talk(ms) { talkEnd = performance.now() + ms; },
      look(x, y) { gaze.tx = Math.max(-1, Math.min(1, x)); gaze.ty = Math.max(-1, Math.min(1, y)); still(); },
    };
  }

  window.createRival = function ({ canvas, bubble, calm, options }) {
    let head = null;
    try { head = createHead(canvas, calm); } catch (e) { console.error(e); canvas.hidden = true; } // 頭像失敗仍可下棋
    const L = window.TAUNTS, recent = [];
    let base = 'calm', timer = 0, since = 0;
    const settle = () => { bubble.classList.remove('on'); if (head) head.face(base); };
    function line(kind) {
      const all = L[kind], fresh = all.filter((s) => !recent.includes(s)), pool = fresh.length ? fresh : all;
      const s = pool[Math.floor(Math.random() * pool.length)];
      recent.push(s);
      if (recent.length > 14) recent.shift();
      return s;
    }
    function speak(text, mood) {
      const syn = window.speechSynthesis;
      if (!options.voice || !syn || !(navigator.userActivation ? navigator.userActivation.hasBeenActive : true)) return;
      const voices = syn.getVoices().filter((v) => /^(zh|cmn)/i.test(v.lang));
      const voice = voices.find((v) => /TW|Hant/i.test(v.lang)) || voices[0];
      if (!voice) return; // 沒有中文語音就只顯示文字
      syn.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.voice = voice; u.lang = voice.lang; [u.pitch, u.rate] = VOICE[mood] || [1.4, 1.2];
      syn.speak(u);
    }
    const hush = () => { if (window.speechSynthesis) window.speechSynthesis.cancel(); };
    return {
      // minor：閒聊類，不打斷剛說的話
      react(kind, minor) {
        const now = performance.now();
        if (minor && now - since < 2500) return;
        clearTimeout(timer);
        const faces = MOODS[kind];
        const mood = faces[Math.floor(Math.random() * faces.length)];
        if (head) head.face(mood);
        let hold = 1800;
        if (options.taunt) {
          const text = line(kind);
          bubble.textContent = text;
          bubble.classList.add('on');
          hold = 2200 + text.length * 130;
          since = now;
          if (head) head.talk(text.length * 120);
          speak(text, mood);
        }
        timer = setTimeout(settle, hold);
      },
      base(name) { base = name; if (head && !bubble.classList.contains('on')) head.face(name); },
      look(x, y) { if (head) head.look(x, y); },
      face(name) { clearTimeout(timer); if (head) head.face(name); },
      quiet() { clearTimeout(timer); hush(); settle(); },
      hush,
    };
  };
})();
