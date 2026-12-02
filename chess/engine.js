/* Small chess engine for Life Hub: full rules (castling, en passant, promotion, check, mate, stalemate, 50-move, repetition)
   and a simple alpha-beta AI. Board: 64 squares, a8 = 0 … h1 = 63. Pieces: 'P','N','B','R','Q','K' white, lowercase black. */
(function () {
  const FILES = 'abcdefgh';
  const sq = i => FILES[i % 8] + (8 - Math.floor(i / 8));
  const idx = s => FILES.indexOf(s[0]) + (8 - +s[1]) * 8;
  const white = p => p && p === p.toUpperCase(), color = p => !p ? null : white(p) ? 'w' : 'b';
  const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
  function fromFen(f) {
    const [b, turn, cs, ep, half, full] = f.split(' '), board = [];
    for (const ch of b.replace(/\//g, '')) { if (/\d/.test(ch)) for (let i = 0; i < +ch; i++) board.push(null); else board.push(ch); }
    return { board, turn, castle: cs === '-' ? '' : cs, ep: ep === '-' ? -1 : idx(ep), half: +half || 0, full: +full || 1, hist: [] };
  }
  function fen(s) {
    let out = '';
    for (let r = 0; r < 8; r++) { let e = 0; for (let c = 0; c < 8; c++) { const p = s.board[r * 8 + c]; if (!p) e++; else { if (e) out += e; e = 0; out += p; } } if (e) out += e; if (r < 7) out += '/'; }
    return `${out} ${s.turn} ${s.castle || '-'} ${s.ep >= 0 ? sq(s.ep) : '-'} ${s.half} ${s.full}`;
  }
  const D = { N: [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]], B: [[1, 1], [1, -1], [-1, 1], [-1, -1]], R: [[1, 0], [-1, 0], [0, 1], [0, -1]] };
  D.Q = D.B.concat(D.R); D.K = D.Q;
  function attacked(s, i, by) {   /* is square i attacked by side `by`? */
    const r = Math.floor(i / 8), c = i % 8, at = (rr, cc) => rr >= 0 && rr < 8 && cc >= 0 && cc < 8 ? s.board[rr * 8 + cc] : undefined;
    const pr = by === 'w' ? r + 1 : r - 1, P = by === 'w' ? 'P' : 'p';
    if (at(pr, c - 1) === P || at(pr, c + 1) === P) return true;
    for (const [dr, dc] of D.N) if (at(r + dr, c + dc) === (by === 'w' ? 'N' : 'n')) return true;
    for (const [dr, dc] of D.K) if (at(r + dr, c + dc) === (by === 'w' ? 'K' : 'k')) return true;
    for (const [list, kinds] of [[D.B, 'BQ'], [D.R, 'RQ']]) for (const [dr, dc] of list) {
      let rr = r + dr, cc = c + dc;
      while (rr >= 0 && rr < 8 && cc >= 0 && cc < 8) { const p = s.board[rr * 8 + cc]; if (p) { if (color(p) === by && kinds.includes(p.toUpperCase())) return true; break; } rr += dr; cc += dc; }
    }
    return false;
  }
  const kingAt = (s, side) => s.board.indexOf(side === 'w' ? 'K' : 'k');
  const inCheck = (s, side) => attacked(s, kingAt(s, side), side === 'w' ? 'b' : 'w');
  function pseudo(s) {
    const out = [], me = s.turn, op = me === 'w' ? 'b' : 'w';
    for (let i = 0; i < 64; i++) {
      const p = s.board[i]; if (!p || color(p) !== me) continue;
      const r = Math.floor(i / 8), c = i % 8, t = p.toUpperCase();
      const add = (to, extra) => out.push(Object.assign({ from: i, to, piece: p, cap: s.board[to] }, extra || {}));
      if (t === 'P') {
        const dir = me === 'w' ? -1 : 1, start = me === 'w' ? 6 : 1, last = me === 'w' ? 0 : 7, one = i + dir * 8;
        const push = (to, extra) => { if (Math.floor(to / 8) === last) for (const q of 'QRBN') add(to, Object.assign({ promo: me === 'w' ? q : q.toLowerCase() }, extra)); else add(to, extra); };
        if (r + dir >= 0 && r + dir < 8 && !s.board[one]) { push(one); if (r === start && !s.board[one + dir * 8]) add(one + dir * 8, { dbl: true }); }
        for (const dc of [-1, 1]) { const cc = c + dc, to = (r + dir) * 8 + cc; if (cc < 0 || cc > 7 || r + dir < 0 || r + dir > 7) continue;
          if (s.board[to] && color(s.board[to]) === op) push(to); else if (to === s.ep) add(to, { ep: true, cap: me === 'w' ? 'p' : 'P' }); }
      } else if (t === 'N' || t === 'K') {
        for (const [dr, dc] of D[t]) { const rr = r + dr, cc = c + dc; if (rr < 0 || rr > 7 || cc < 0 || cc > 7) continue; const to = rr * 8 + cc; if (!s.board[to] || color(s.board[to]) === op) add(to); }
        if (t === 'K' && !inCheck(s, me)) {
          const row = me === 'w' ? 56 : 0, K = me === 'w' ? 'K' : 'k', Q = me === 'w' ? 'Q' : 'q';
          if (s.castle.includes(K) && i === row + 4 && !s.board[row + 5] && !s.board[row + 6] && !attacked(s, row + 5, op) && !attacked(s, row + 6, op)) add(row + 6, { castle: 'k' });
          if (s.castle.includes(Q) && i === row + 4 && !s.board[row + 3] && !s.board[row + 2] && !s.board[row + 1] && !attacked(s, row + 3, op) && !attacked(s, row + 2, op)) add(row + 2, { castle: 'q' });
        }
      } else {
        for (const [dr, dc] of D[t]) { let rr = r + dr, cc = c + dc; while (rr >= 0 && rr < 8 && cc >= 0 && cc < 8) { const to = rr * 8 + cc; if (!s.board[to]) add(to); else { if (color(s.board[to]) === op) add(to); break; } rr += dr; cc += dc; } }
      }
    }
    return out;
  }
  function make(s, m) {
    const n = { board: s.board.slice(), turn: s.turn === 'w' ? 'b' : 'w', castle: s.castle, ep: -1, half: s.half + 1, full: s.full + (s.turn === 'b' ? 1 : 0), hist: s.hist.concat(fen(s).split(' ').slice(0, 4).join(' ')) };
    n.board[m.to] = m.promo || m.piece; n.board[m.from] = null;
    if (m.ep) n.board[m.to + (s.turn === 'w' ? 8 : -8)] = null;
    if (m.dbl) n.ep = (m.from + m.to) / 2;
    if (m.castle) { const row = s.turn === 'w' ? 56 : 0; if (m.castle === 'k') { n.board[row + 5] = n.board[row + 7]; n.board[row + 7] = null; } else { n.board[row + 3] = n.board[row]; n.board[row] = null; } }
    if (m.piece.toUpperCase() === 'P' || m.cap) n.half = 0;
    const strip = (chars) => { for (const ch of chars) n.castle = n.castle.replace(ch, ''); };
    if (m.piece === 'K') strip('KQ'); if (m.piece === 'k') strip('kq');
    for (const [sqi, ch] of [[63, 'K'], [56, 'Q'], [7, 'k'], [0, 'q']]) if (m.from === sqi || m.to === sqi) strip(ch);
    return n;
  }
  function moves(s) { return pseudo(s).filter(m => !inCheck(make(s, m), s.turn)); }
  function status(s) {
    const ms = moves(s), chk = inCheck(s, s.turn);
    if (!ms.length) return chk ? 'mate' : 'stalemate';
    if (s.half >= 100) return 'fifty';
    const now = fen(s).split(' ').slice(0, 4).join(' '); if (s.hist.filter(h => h === now).length >= 2) return 'repetition';
    const left = s.board.filter(Boolean).map(p => p.toUpperCase()).sort().join(''); if (['K' + 'K', 'BKK', 'KKN'].includes(left) || left === 'KK') return 'material';
    return chk ? 'check' : 'play';
  }
  function san(s, m) {
    if (m.castle) return m.castle === 'k' ? 'O-O' : 'O-O-O';
    const t = m.piece.toUpperCase(), others = t === 'P' || t === 'K' ? [] : moves(s).filter(x => x.to === m.to && x.piece === m.piece && x.from !== m.from);
    let pre = t === 'P' ? (m.cap ? FILES[m.from % 8] : '') : t;
    if (others.length) pre += others.some(x => x.from % 8 === m.from % 8) ? sq(m.from)[1] : FILES[m.from % 8];
    let out = pre + (m.cap ? 'x' : '') + sq(m.to) + (m.promo ? '=' + m.promo.toUpperCase() : '');
    const n = make(s, m), st = status(n); if (st === 'mate') out += '#'; else if (inCheck(n, n.turn)) out += '+';
    return out;
  }
  /* --- AI: material + piece squares, alpha-beta --- */
  const VAL = { P: 100, N: 320, B: 330, R: 500, Q: 900, K: 0 };
  const PST = { P: [0,0,0,0,0,0,0,0,50,50,50,50,50,50,50,50,10,10,20,30,30,20,10,10,5,5,10,25,25,10,5,5,0,0,0,20,20,0,0,0,5,-5,-10,0,0,-10,-5,5,5,10,10,-20,-20,10,10,5,0,0,0,0,0,0,0,0],
    N: [-50,-40,-30,-30,-30,-30,-40,-50,-40,-20,0,0,0,0,-20,-40,-30,0,10,15,15,10,0,-30,-30,5,15,20,20,15,5,-30,-30,0,15,20,20,15,0,-30,-30,5,10,15,15,10,5,-30,-40,-20,0,5,5,0,-20,-40,-50,-40,-30,-30,-30,-30,-40,-50],
    B: [-20,-10,-10,-10,-10,-10,-10,-20,-10,0,0,0,0,0,0,-10,-10,0,5,10,10,5,0,-10,-10,5,5,10,10,5,5,-10,-10,0,10,10,10,10,0,-10,-10,10,10,10,10,10,10,-10,-10,5,0,0,0,0,5,-10,-20,-10,-10,-10,-10,-10,-10,-20],
    R: [0,0,0,0,0,0,0,0,5,10,10,10,10,10,10,5,-5,0,0,0,0,0,0,-5,-5,0,0,0,0,0,0,-5,-5,0,0,0,0,0,0,-5,-5,0,0,0,0,0,0,-5,-5,0,0,0,0,0,0,-5,0,0,0,5,5,0,0,0],
    Q: [-20,-10,-10,-5,-5,-10,-10,-20,-10,0,0,0,0,0,0,-10,-10,0,5,5,5,5,0,-10,-5,0,5,5,5,5,0,-5,0,0,5,5,5,5,0,-5,-10,5,5,5,5,5,0,-10,-10,0,5,0,0,0,0,-10,-20,-10,-10,-5,-5,-10,-10,-20],
    K: [-30,-40,-40,-50,-50,-40,-40,-30,-30,-40,-40,-50,-50,-40,-40,-30,-30,-40,-40,-50,-50,-40,-40,-30,-30,-40,-40,-50,-50,-40,-40,-30,-20,-30,-30,-40,-40,-30,-30,-20,-10,-20,-20,-20,-20,-20,-20,-10,20,20,0,0,0,0,20,20,20,30,10,0,0,10,30,20] };
  function evaluate(s) { let v = 0; for (let i = 0; i < 64; i++) { const p = s.board[i]; if (!p) continue; const t = p.toUpperCase(), w = white(p), k = w ? i : (7 - Math.floor(i / 8)) * 8 + i % 8; v += (w ? 1 : -1) * (VAL[t] + PST[t][k]); } return s.turn === 'w' ? v : -v; }
  function order(ms) { return ms.sort((a, b) => ((b.cap ? VAL[b.cap.toUpperCase()] * 10 - VAL[b.piece.toUpperCase()] : 0) + (b.promo ? 800 : 0)) - ((a.cap ? VAL[a.cap.toUpperCase()] * 10 - VAL[a.piece.toUpperCase()] : 0) + (a.promo ? 800 : 0))); }
  function search(s, d, a, b, nodes) {
    if (nodes.n++ > nodes.max) return evaluate(s);
    const ms = moves(s); if (!ms.length) return inCheck(s, s.turn) ? -100000 - d : 0;
    if (d === 0) return quiet(s, a, b, 0, nodes);
    for (const m of order(ms)) { const v = -search(make(s, m), d - 1, -b, -a, nodes); if (v >= b) return b; if (v > a) a = v; }
    return a;
  }
  function quiet(s, a, b, q, nodes) {
    const st = evaluate(s); if (st >= b) return b; if (st > a) a = st; if (q > 4) return a;
    for (const m of order(moves(s).filter(m => m.cap))) { nodes.n++; const v = -quiet(make(s, m), -b, -a, q + 1, nodes); if (v >= b) return b; if (v > a) a = v; }
    return a;
  }
  /* level 0: mostly random (but takes free pieces), 1: depth 1, 2: depth 2, 3: depth 3 */
  function best(s, level) {
    const ms = moves(s); if (!ms.length) return null;
    if (level === 0) { const caps = ms.filter(m => m.cap); if (caps.length && Math.random() < .5) return caps[Math.floor(Math.random() * caps.length)]; return ms[Math.floor(Math.random() * ms.length)]; }
    const d = [1, 1, 2, 3][level] || 2, nodes = { n: 0, max: [0, 4e3, 25e3, 120e3][level] || 25e3 }; let bestM = null, bv = -1e9;
    for (const m of order(ms)) { const v = -search(make(s, m), d - 1, -1e9, 1e9, nodes) + (level === 1 ? Math.random() * 60 : Math.random() * 8); if (v > bv) { bv = v; bestM = m; } }
    return bestM;
  }
  window.Chess = { START, fromFen, fen, moves, make, status, san, best, inCheck, sq, idx, color, evaluate };
})();
