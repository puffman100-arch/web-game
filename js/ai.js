/* 五子棋 AI：棋型查表 + 迭代加深 alpha-beta + 連續衝四 (VCF)。
   同一份檔案可作為 Web Worker、一般 <script> 或 Node 模組使用。 */
(function (root) {
  'use strict';
  const N = 15, CELLS = N * N;
  const EMPTY = 0, BLACK = 1, WHITE = 2;
  const DIRS = [[1, 0], [0, 1], [1, 1], [1, -1]];
  const WIN = 1e7, MAX_PLY = 40;

  // ---- 棋型表：以落子點為中心，看左右各 4 格（0 空、1 己方、2 阻擋） ----
  const POW = [1, 3, 9, 27, 81, 243, 729, 2187];
  const S3 = 5, O3 = 6, S4 = 7, O4 = 8, FIVE = 9;
  const SHAPE = new Int8Array(6561).fill(-1);
  function classify(code) {
    if (SHAPE[code] >= 0) return SHAPE[code];
    const c = POW.map((p) => Math.floor(code / p) % 3);
    let run = 1;
    for (let i = 3; i >= 0 && c[i] === 1; i--) run++;
    for (let i = 4; i < 8 && c[i] === 1; i++) run++;
    if (run >= 5) return (SHAPE[code] = FIVE);
    let fives = 0, best = 0;
    for (let i = 0; i < 8; i++) {
      if (c[i] !== 0) continue;
      const s = classify(code + POW[i]);
      if (s === FIVE) fives++;
      else if (s > best) best = s;
    }
    if (fives) return (SHAPE[code] = fives > 1 ? O4 : S4);
    // 再下一手能到達的棋型往下降一級（活四 -> 活三，衝四 -> 眠三 ...）
    return (SHAPE[code] = Math.max(0, best - 2));
  }
  for (let i = 0; i < 6561; i++) classify(i);

  // ---- 四個方向的棋型合併成等級與分數 ----
  const VALUE = [0, 1, 3, 9, 32, 38, 170, 190, 2500, 10000];
  const LEVEL = new Int8Array(10000), SCORE = new Int32Array(10000);
  for (let i = 0; i < 10000; i++) {
    const s = [Math.floor(i / 1000), Math.floor(i / 100) % 10, Math.floor(i / 10) % 10, i % 10];
    const n = (k) => s.filter((x) => x === k).length;
    let v = s.reduce((a, x) => a + VALUE[x], 0);
    if (n(S4) && n(O3)) v += 1300;
    else if (n(O3) > 1) v += 700;
    if (n(S4) > 1) v += 2000;
    SCORE[i] = v;
    LEVEL[i] = n(FIVE) ? 5 : n(O4) || n(S4) > 1 ? 4 : n(S4) ? 3 : n(O3) ? 2 : 0;
  }

  const inside = (x, y) => x >= 0 && y >= 0 && x < N && y < N;

  // 每格的影響清單：[方向位移後索引, 該格視角的權重]
  const LINKS = [], NEAR = [];
  for (let c = 0; c < CELLS; c++) {
    const x = c % N, y = (c / N) | 0, l = [], nb = [];
    DIRS.forEach(([dx, dy], d) => {
      for (let k = -4; k <= 4; k++) {
        if (!k || !inside(x + dx * k, y + dy * k)) continue;
        // 從鄰格看回來，本格的位移是 -k
        const o = -k, slot = o < 0 ? o + 4 : o + 3;
        l.push(d * CELLS + (y + dy * k) * N + x + dx * k, POW[slot]);
      }
    });
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
      if ((dx || dy) && inside(x + dx, y + dy)) nb.push((y + dy) * N + x + dx);
    }
    LINKS.push(Int32Array.from(l));
    NEAR.push(nb);
  }

  let seed = 20240607;
  const rnd32 = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return (t ^ (t >>> 14)) | 0;
  };
  const ZA = Int32Array.from({ length: CELLS * 3 }, rnd32);
  const ZB = Int32Array.from({ length: CELLS * 3 }, rnd32);

  class State {
    constructor(cells) {
      this.b = new Uint8Array(CELLS);
      this.near = new Uint8Array(CELLS);
      this.code = [null, new Uint16Array(CELLS * 4), new Uint16Array(CELLS * 4)];
      this.ha = 0; this.hb = 0; this.count = 0;
      for (let c = 0; c < CELLS; c++) DIRS.forEach(([dx, dy], d) => {
        for (let k = -4; k <= 4; k++) {
          if (!k || inside((c % N) + dx * k, ((c / N) | 0) + dy * k)) continue;
          const w = 2 * POW[k < 0 ? k + 4 : k + 3];
          this.code[1][d * CELLS + c] += w;
          this.code[2][d * CELLS + c] += w;
        }
      });
      if (cells) cells.forEach((v, c) => v && this.play(c, v));
    }
    play(c, p) { this.b[c] = p; this.count++; this.shift(c, p, 1); }
    undo(c) { const p = this.b[c]; this.b[c] = EMPTY; this.count--; this.shift(c, p, -1); }
    shift(c, p, sign) {
      const l = LINKS[c], own = this.code[p], opp = this.code[3 - p];
      for (let i = 0; i < l.length; i += 2) {
        own[l[i]] += sign * l[i + 1];
        opp[l[i]] += sign * 2 * l[i + 1];
      }
      const nb = NEAR[c];
      for (let i = 0; i < nb.length; i++) this.near[nb[i]] += sign;
      this.ha ^= ZA[p * CELLS + c]; this.hb ^= ZB[p * CELLS + c];
    }
    combo(c, p) {
      const k = this.code[p];
      return SHAPE[k[c]] * 1000 + SHAPE[k[CELLS + c]] * 100 + SHAPE[k[CELLS * 2 + c]] * 10 + SHAPE[k[CELLS * 3 + c]];
    }
  }

  const TT = 1 << 18;
  const TIMEOUT = { timeout: true };

  class Search {
    constructor(state, opt) {
      this.s = state; this.opt = opt; this.nodes = 0;
      this.end = Date.now() + opt.time;
      this.kb = new Int32Array(TT); this.ka = new Int32Array(TT);
      this.val = new Int32Array(TT); this.meta = new Int32Array(TT);
    }
    tick() { if ((++this.nodes & 255) === 0 && Date.now() > this.end) throw TIMEOUT; }

    // 掃描盤面，找出必勝／必守／候選點與靜態評估
    scan(p) {
      const s = this.s, q = 3 - p;
      let myFive = -1, opFive = -1, opFives = 0, my4 = -1, op4 = false, mine = 0, theirs = 0;
      const list = [];
      for (let c = 0; c < CELLS; c++) {
        if (s.b[c] || !s.near[c]) continue;
        const a = s.combo(c, p), o = s.combo(c, q), la = LEVEL[a], lo = LEVEL[o];
        if (la === 5) myFive = c;
        if (lo === 5) { opFive = c; opFives++; }
        if (la === 4) my4 = c;
        if (lo === 4) op4 = true;
        mine += SCORE[a]; theirs += SCORE[o];
        list.push({ c, la, lo, v: SCORE[a] * 1.15 + SCORE[o] });
      }
      return { myFive, opFive, opFives, my4, op4, list, value: Math.round(mine * 1.3 - theirs) };
    }

    moves(r) {
      let l = r.list;
      if (r.opFive >= 0) return l.filter((m) => m.c === r.opFive);
      if (r.op4) l = l.filter((m) => m.la >= 3 || m.lo >= 3);
      l.sort((a, b) => b.v - a.v);
      return l.length > this.opt.width && !r.op4 ? l.slice(0, this.opt.width) : l;
    }

    negamax(p, depth, alpha, beta, ply) {
      this.tick();
      const s = this.s;
      if (s.count === CELLS) return 0;
      const r = this.scan(p);
      if (r.myFive >= 0) return WIN - ply - 1;
      if (r.opFives > 1) return -(WIN - ply - 2);
      if (r.opFive < 0 && r.my4 >= 0) return WIN - ply - 3;
      const forced = r.opFive >= 0;
      if ((depth <= 0 && !forced) || ply >= MAX_PLY || !r.list.length) return r.value;

      const ha = s.ha ^ (p === 1 ? 0 : 0x5bd1e995), i = ha & (TT - 1);
      let first = -1;
      if (this.ka[i] === ha && this.kb[i] === s.hb && this.meta[i]) {
        const m = this.meta[i], flag = m & 3, d = (m >> 2) & 63;
        first = m >> 8;
        if (d >= depth) {
          let v = this.val[i];
          if (v > WIN / 2) v -= ply; else if (v < -WIN / 2) v += ply;
          if (flag === 1 || (flag === 2 && v >= beta) || (flag === 3 && v <= alpha)) return v;
        }
      }
      const ms = this.moves(r);
      if (first >= 0) {
        const k = ms.findIndex((m) => m.c === first);
        if (k > 0) ms.unshift(ms.splice(k, 1)[0]);
      }
      let best = -Infinity, bm = ms[0].c;
      const a0 = alpha, next = forced ? depth : depth - 1;
      for (let k = 0; k < ms.length; k++) {
        const c = ms[k].c;
        s.play(c, p);
        let v;
        try {
          if (k === 0) v = -this.negamax(3 - p, next, -beta, -alpha, ply + 1);
          else {
            v = -this.negamax(3 - p, next, -alpha - 1, -alpha, ply + 1);
            if (v > alpha && v < beta) v = -this.negamax(3 - p, next, -beta, -alpha, ply + 1);
          }
        } finally { s.undo(c); }
        if (v > best) { best = v; bm = c; }
        if (v > alpha) alpha = v;
        if (alpha >= beta) break;
      }
      let sv = best;
      if (sv > WIN / 2) sv += ply; else if (sv < -WIN / 2) sv -= ply;
      this.ka[i] = ha; this.kb[i] = s.hb; this.val[i] = sv;
      this.meta[i] = (bm << 8) | (Math.max(0, depth) << 2) | (best >= beta ? 2 : best > a0 ? 1 : 3);
      return best;
    }

    // 連續衝四取勝：攻方每一手都逼對方只能擋一點
    vcf(p, depth, failed) {
      this.tick();
      const s = this.s, r = this.scan(p);
      if (r.myFive >= 0) return r.myFive;
      if (r.opFives > 1) return -1;
      if (r.opFive < 0 && r.my4 >= 0) return r.my4;
      if (depth <= 0) return -1;
      const key = s.ha + ':' + s.hb;
      if ((failed.get(key) || 0) >= depth) return -1;
      const ms = r.list.filter((m) => m.la >= 3 && (r.opFive < 0 || m.c === r.opFive)).sort((a, b) => b.v - a.v);
      for (const { c } of ms) {
        s.play(c, p);
        let reply = -1, win = false;
        try {
          const t = this.scan(3 - p);
          if (t.myFive < 0) {
            if (t.opFives > 1) win = true;
            else if ((reply = t.opFive) >= 0) {
              s.play(reply, 3 - p);
              try { win = this.vcf(p, depth - 1, failed) >= 0; } finally { s.undo(reply); }
            }
          }
        } finally { s.undo(c); }
        if (win) return c;
      }
      failed.set(key, depth);
      return -1;
    }

    best(p) {
      const s = this.s, r = this.scan(p);
      if (r.myFive >= 0) return r.myFive;
      if (r.opFive >= 0) return r.opFive;
      if (r.my4 >= 0) return r.my4;
      if (this.opt.vcf) {
        const end = this.end;
        this.end = Date.now() + this.opt.time * 0.25;
        try {
          const c = this.vcf(p, this.opt.vcf, new Map());
          if (c >= 0) return c;
        } catch (e) { if (e !== TIMEOUT) throw e; }
        this.end = end;
      }
      r.list.forEach((m) => { m.v *= 1 + Math.random() * 0.04; }); // 讓每局開局略有變化
      const ms = this.moves(r);
      let best = ms[0].c;
      if (ms.length === 1) return best;
      try {
        for (let d = 1; d <= this.opt.depth; d++) {
          let alpha = -Infinity, cur = -1;
          for (let k = 0; k < ms.length; k++) {
            s.play(ms[k].c, p);
            let v;
            try {
              if (k === 0) v = -this.negamax(3 - p, d - 1, -Infinity, Infinity, 1);
              else {
                v = -this.negamax(3 - p, d - 1, -alpha - 1, -alpha, 1);
                if (v > alpha) v = -this.negamax(3 - p, d - 1, -Infinity, -alpha, 1);
              }
            } finally { s.undo(ms[k].c); }
            if (v > alpha) { alpha = v; cur = k; best = ms[k].c; }
          }
          ms.unshift(ms.splice(cur, 1)[0]);
          this.reached = d;
          if (Math.abs(alpha) > WIN / 2) break;
        }
      } catch (e) { if (e !== TIMEOUT) throw e; }
      return best;
    }
  }

  /* 1–4 級只看一手，靠「漏看」機率與隨機度調弱；5–10 級加深搜尋。 */
  const LEVELS = [
    { name: '入門', miss: 0.75, noise: 1.0 },
    { name: '新手', miss: 0.4, noise: 0.8 },
    { name: '初學', miss: 0.12, noise: 0.55 },
    { name: '業餘', miss: 0, noise: 0.25 },
    { name: '進階', depth: 1, width: 10, time: 1000 },
    { name: '熟練', depth: 2, width: 10, time: 1500 },
    { name: '高手', depth: 3, width: 10, time: 2000, vcf: 4 },
    { name: '專家', depth: 5, width: 14, time: 2500, vcf: 10 },
    { name: '大師', depth: 6, width: 14, time: 4000, vcf: 12 },
    { name: '宗師', depth: 20, width: 18, time: 7000, vcf: 18 },
  ];

  function casual(state, p, opt) {
    const blind = Math.random() < opt.miss; // 這一手沒注意到對方的威脅
    let best = -1, bv = -1;
    for (let c = 0; c < CELLS; c++) {
      if (state.b[c] || !state.near[c]) continue;
      const mine = SCORE[state.combo(c, p)], theirs = SCORE[state.combo(c, 3 - p)];
      let v = mine * 1.15 + (blind ? Math.min(theirs, 30) : theirs);
      if (LEVEL[state.combo(c, p)] < 5) v *= 1 - opt.noise * Math.random();
      else v = 1e6;
      if (v > bv) { bv = v; best = c; }
    }
    return best;
  }

  function chooseMove(cells, player, level, timeScale) {
    const opt = Object.assign({}, LEVELS[level - 1]);
    const s = new State(cells);
    if (s.count === CELLS) return -1;
    if (s.count === 0) return (CELLS - 1) / 2;
    let c;
    if (!opt.depth) c = casual(s, player, opt);
    else {
      opt.time *= timeScale || 1;
      c = new Search(s, opt).best(player);
    }
    return c >= 0 ? c : s.b.indexOf(EMPTY);
  }

  // 回傳連成五子（含以上）的格子，沒有則為 null
  function winningLine(cells, c) {
    const p = cells[c], x = c % N, y = (c / N) | 0;
    if (!p) return null;
    for (const [dx, dy] of DIRS) {
      const line = [c];
      for (const sg of [1, -1]) {
        for (let k = 1; ; k++) {
          const i = x + dx * k * sg, j = y + dy * k * sg;
          if (!inside(i, j) || cells[j * N + i] !== p) break;
          if (sg > 0) line.push(j * N + i); else line.unshift(j * N + i);
        }
      }
      if (line.length >= 5) return line;
    }
    return null;
  }

  // 某方目前的威脅：fives 下一手成五的點數，opens 下一手成活四／雙四的點數
  function threats(cells, p) {
    const s = new State(cells), r = { fives: 0, opens: 0 };
    for (let c = 0; c < CELLS; c++) {
      if (s.b[c]) continue;
      const l = LEVEL[s.combo(c, p)];
      if (l === 5) r.fives++; else if (l === 4) r.opens++;
    }
    return r;
  }

  const api = { N, CELLS, BLACK, WHITE, LEVELS, chooseMove, winningLine, threats };
  root.GomokuAI = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof WorkerGlobalScope !== 'undefined' && root instanceof WorkerGlobalScope) {
    root.onmessage = (e) => root.postMessage(chooseMove(e.data.cells, e.data.player, e.data.level));
  }
})(typeof self !== 'undefined' ? self : globalThis);
