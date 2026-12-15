// Rules, codes and search. No page code here, so it can be tested with: node tools/test_logic.js
var Logic = (function () {
  var B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
  var MAX = 63; // largest count one character can hold
  var TIER = { error: "common", vague: "rare", disorder: "rare", chaos: "top" };

  // ---- 寄存 / 发出 rules. own = { in: [寄存 counts], out: [发出 counts] }, index 0 = card 1
  function missing(inn, out) { return inn + out === 0; }
  // Only 寄存 copies can be traded, and one copy always stays mine.
  function spare(inn, out) { return Math.max(0, Math.min(inn, inn + out - 1)); }

  function summary(own) {
    return own.in.map(function (a, i) {
      return missing(a, own.out[i]) ? 1 : spare(a, own.out[i]) > 0 ? 2 : 0; // 1 = needs, 2 = has spare
    });
  }

  function check(s) { // short checksum, catches links that were cut off
    var h = 7;
    for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 4096;
    return B64[h >> 6] + B64[h & 63];
  }
  function seal(kind, body, nick, streamer) {
    var s = [kind + "1", body, encodeURIComponent(nick || ""), encodeURIComponent(streamer || "")]
      .map(function (p) { return p.replace(/\./g, "%2E"); }).join(".");
    return s + "." + check(s);
  }
  function unseal(kind, code, len) {
    var p = String(code).trim().split(".");
    if (p.length !== 5 || p[0] !== kind + "1" || p[1].length !== len) return null;
    if (check(p.slice(0, 4).join(".")) !== p[4]) return null;
    for (var i = 0; i < len; i++) if (B64.indexOf(p[1][i]) < 0) return null;
    try {
      return { body: p[1], nick: decodeURIComponent(p[2]).slice(0, 30), streamer: decodeURIComponent(p[3]).slice(0, 30) };
    } catch (e) { return null; }
  }

  // Trade code: only "needs / has spare / neither" for each card, 3 cards per character
  function tradeCode(own, nick, streamer) { return stateCode(summary(own), nick, streamer); }
  function stateCode(s, nick, streamer) {
    var body = "";
    for (var i = 0; i < s.length; i += 3) body += B64[s[i] * 16 + (s[i + 1] || 0) * 4 + (s[i + 2] || 0)];
    return seal("T", body, nick, streamer);
  }
  function readTrade(code, n) {
    var u = unseal("T", code, Math.ceil(n / 3));
    if (!u) return null;
    var st = [];
    for (var i = 0; i < n; i++) {
      var v = (B64.indexOf(u.body[Math.floor(i / 3)]) >> (4 - (i % 3) * 2)) & 3;
      if (v === 3) return null;
      st.push(v);
    }
    return { state: st, nick: u.nick, streamer: u.streamer };
  }

  // Backup code: both counts for every card
  function backupCode(own, nick, streamer) {
    return seal("B", own.in.concat(own.out).map(function (v) { return B64[v]; }).join(""), nick, streamer);
  }
  function readBackup(code, n) {
    var u = unseal("B", code, n * 2);
    if (!u) return null;
    var v = u.body.split("").map(function (c) { return B64.indexOf(c); });
    return { in: v.slice(0, n), out: v.slice(n), nick: u.nick, streamer: u.streamer };
  }
  // 换卡单: a 4-character id, then for each card 0 = not in it, 1 = maker gives, 2 = maker gets
  function dealCode(give, get, n, id, maker, partner) {
    var v = [], body = id, i;
    for (i = 0; i < n; i++) v.push(give.indexOf(i) >= 0 ? 1 : get.indexOf(i) >= 0 ? 2 : 0);
    for (i = 0; i < n; i += 3) body += B64[v[i] * 16 + (v[i + 1] || 0) * 4 + (v[i + 2] || 0)];
    return seal("X", body, maker, partner);
  }
  function readDeal(code, n) {
    var u = unseal("X", code, 4 + Math.ceil(n / 3)), give = [], get = [];
    if (!u) return null;
    for (var i = 0; i < n; i++) {
      var v = (B64.indexOf(u.body[4 + Math.floor(i / 3)]) >> (4 - (i % 3) * 2)) & 3;
      if (v === 3) return null;
      if (v === 1) give.push(i); else if (v === 2) get.push(i);
    }
    return give.length + get.length ? { id: u.body.slice(0, 4), give: give, get: get, maker: u.nick, partner: u.streamer } : null;
  }
  function newId() {
    var s = "";
    for (var i = 0; i < 4; i++) s += "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"[Math.floor(Math.random() * 32)];
    return s;
  }
  // Given cards leave 寄存. A card I had none of is one I keep, so it goes to 发出; an extra copy goes to 寄存.
  // All or nothing: if any card promised here is no longer spare (for example it went in another trade), nothing changes.
  function applyDeal(own, give, get) {
    var lack = give.filter(function (i) { return spare(own.in[i], own.out[i]) < 1; });
    if (lack.length) return { lack: lack };
    var r = { in: own.in.slice(), out: own.out.slice() };
    give.forEach(function (i) { r.in[i]--; });
    get.forEach(function (i) { var k = missing(own.in[i], own.out[i]) ? "out" : "in"; r[k][i] = Math.min(MAX, r[k][i] + 1); });
    return r;
  }
  // Takes back one trade and leaves every later change alone. out = received cards that were put in 发出 (the rest
  // went to 寄存), later = cards given away in trades done after this one. If a received card has been traded on, nothing changes.
  function undoDeal(own, give, get, out, later) {
    var r = { in: own.in.slice(), out: own.out.slice() }, stuck = [];
    get.forEach(function (i) {
      var k = (out ? out.indexOf(i) >= 0 : !r.in[i]) ? "out" : "in", other = k === "in" ? "out" : "in";
      if (r[k][i]) r[k][i]--;
      else if (r[other][i] && later.indexOf(i) < 0) r[other][i]--; // moved by hand since
      else stuck.push(i);
    });
    if (stuck.length) return { stuck: stuck };
    give.forEach(function (i) { r.in[i] = Math.min(MAX, r.in[i] + 1); });
    return r;
  }
  // Accepts a whole link, a message containing one, or a bare code
  function findCode(text) {
    var m = String(text).match(/[TBX]1\.[A-Za-z0-9_-]+\.[^.\s#]*\.[^.\s#]*\.[A-Za-z0-9_-]{2}/);
    return m ? m[0] : null;
  }

  function match(mine, theirs) { // both are summary() lists; returns card indexes
    var get = [], give = [];
    mine.forEach(function (m, i) {
      if (m === 1 && theirs[i] === 2) get.push(i);
      if (m === 2 && theirs[i] === 1) give.push(i);
    });
    return { get: get, give: give };
  }
  function evenSwaps(m, cards) { // how many one-for-one swaps exist within each rarity
    var r = { common: 0, rare: 0, top: 0 };
    Object.keys(r).forEach(function (t) {
      var f = function (i) { return TIER[cards[i].g] === t; };
      r[t] = Math.min(m.get.filter(f).length, m.give.filter(f).length);
    });
    return r;
  }

  // ---- search
  function norm(s) { return String(s).toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[\s\-_'’.·#]/g, ""); }
  // fewest edits (add, drop, change, swap neighbours) to turn q into any part of t
  function partDistance(q, t) {
    var prev2 = null, prev = [], cur, i, j;
    for (j = 0; j <= t.length; j++) prev.push(0);
    for (i = 1; i <= q.length; i++) {
      cur = [i];
      for (j = 1; j <= t.length; j++) {
        var same = q[i - 1] === t[j - 1];
        cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (same ? 0 : 1));
        if (i > 1 && j > 1 && q[i - 1] === t[j - 2] && q[i - 2] === t[j - 1]) cur[j] = Math.min(cur[j], prev2[j - 2] + 1);
      }
      prev2 = prev; prev = cur;
    }
    return Math.min.apply(null, prev);
  }
  function allowed(q) {
    if (/[㐀-鿿]/.test(q)) return q.length >= 3 ? Math.floor(q.length / 3) : 0;
    return q.length >= 8 ? 2 : q.length >= 4 ? 1 : 0;
  }
  function score(card, raw) { // lower is better, null = no match
    var q = norm(raw);
    if (!q) return 0;
    if (/^\d+$/.test(q)) return card.n === +q ? 0 : null;
    var names = [norm(card.en), norm(card.zh), card.py];
    if (names.indexOf(q) >= 0) return 0;
    if (names.some(function (t) { return t.indexOf(q) === 0; })) return 1;
    if (names.some(function (t) { return t.indexOf(q) > 0; })) return 2;
    if (q.length >= 2 && card.pi.indexOf(q) === 0) return 3;
    var words = card.t.split(/\s+/).map(norm);
    if (words.some(function (w) { return w.indexOf(q) === 0; })) return 4;
    var k = allowed(q);
    if (!k) return null;
    var d = Math.min.apply(null, names.map(function (t) { return partDistance(q, t); }));
    return d <= k ? 10 + d : null;
  }
  function search(cards, raw) {
    if (!norm(raw)) return cards.slice();
    var parts = String(raw).trim().split(/\s+/);
    var hits = cards.map(function (c) {
      var s = score(c, raw);
      if (s === null && parts.length > 1) { // every word has to match something
        var each = parts.map(function (p) { return score(c, p); });
        if (each.indexOf(null) < 0) s = 5 + Math.max.apply(null, each);
      }
      return { c: c, s: s };
    }).filter(function (h) { return h.s !== null; });
    // typo matches only show when nothing matches exactly
    if (hits.some(function (h) { return h.s < 10; })) hits = hits.filter(function (h) { return h.s < 10; });
    return hits.sort(function (a, b) { return a.s - b.s || a.c.n - b.c.n; }).map(function (h) { return h.c; });
  }

  return { MAX: MAX, TIER: TIER, missing: missing, spare: spare, summary: summary, tradeCode: tradeCode, stateCode: stateCode, readTrade: readTrade,
    backupCode: backupCode, readBackup: readBackup, dealCode: dealCode, readDeal: readDeal, newId: newId, applyDeal: applyDeal, undoDeal: undoDeal, findCode: findCode, match: match, evenSwaps: evenSwaps, search: search };
})();
if (typeof module !== "undefined") module.exports = Logic;
