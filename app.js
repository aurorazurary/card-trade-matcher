(function () {
"use strict";
var N = CARDS.length, KEY = "card-trade-v1", L = Logic;
var $ = function (s) { return document.querySelector(s); };

// ---- saved data (this browser only)
function zeros() { return CARDS.map(function () { return 0; }); }
function count(v) { return Number.isInteger(v) && v >= 0 ? Math.min(v, L.MAX) : 0; }
var corrupt = false, saveFailed = false;
function load() {
  var d = { in: zeros(), out: zeros(), nick: "", streamer: "", people: [], deals: [], used: [], history: [], backup: "", guided: false };
  var raw = null;
  try { raw = localStorage.getItem(KEY); } catch (e) { saveFailed = true; }
  if (!raw) return begin(d);
  try {
    var s = JSON.parse(raw);
    ["in", "out"].forEach(function (k) { d[k] = d[k].map(function (_, i) { return count(s[k][i]); }); });
    ["nick", "streamer", "backup"].forEach(function (k) { if (typeof s[k] === "string") d[k] = s[k]; });
    d.guided = !!s.guided;
    if (Array.isArray(s.people)) d.people = s.people.filter(function (p) { return p && L.readTrade(p.code, N); });
    if (Array.isArray(s.deals)) d.deals = s.deals.filter(function (p) { return p && L.readDeal(p.code, N); });
    // ids of every 换卡单 already counted, kept even if it's removed from the list, so its link can't count twice
    d.used = Array.isArray(s.used) ? s.used.filter(function (x) { return typeof x === "string"; }) : d.deals.filter(function (p) { return p.done; }).map(function (p) { return idOf(p.code); });
    if (Array.isArray(s.history)) d.history = s.history.filter(function (h) { return h && Number.isInteger(h.n) && Array.isArray(h.used) && L.unpack(h.v, N); });
  } catch (e) {
    corrupt = true;
    try { localStorage.setItem(KEY + "-damaged", raw); } catch (e2) { /* nothing more to do */ }
  }
  return begin(d);
}
function idOf(code) { return code.slice(3, 7); }
// The oldest version is whatever was here before the first recorded change
function begin(d) {
  if (!d.history.length) d.history = [{ n: 1, at: Date.now(), what: TEXT.first, v: L.pack(d), used: d.used.slice() }];
  return d;
}
var S = load();
// Saves everything in one write. If any card count changed, that becomes a new version in the history.
function save(what) {
  var v = L.pack(S), last = S.history[0], added = v !== last.v;
  if (added) {
    S.history.unshift({ n: last.n + 1, at: Date.now(), what: what || "", v: v, used: S.used.slice() });
    if (S.history.length > 500) S.history.length = 500;
  }
  function write() { localStorage.setItem(KEY, JSON.stringify(S)); saveFailed = false; }
  try { write(); } catch (e) {
    var all = S.history;
    S.history = all.slice(0, 20); // storage full: the cards matter more than old versions
    try { write(); } catch (e2) { saveFailed = true; S.history = added ? all.slice(1) : all; }
  }
}

// Start every change from what is really saved, in case another tab changed it a moment ago
function fresh() { if (!saveFailed) S = load(); }
// Only one tab at a time may run this, and the next one waits
function alone(work) {
  if (navigator.locks) navigator.locks.request(KEY, work); else work();
}
function stored() { try { return localStorage.getItem(KEY); } catch (e) { return null; } }

var tab = "cards", query = "", rarity = "all", status = "all";
var deal = null, pick = { give: [], get: [] }, partner = ""; // 换卡单 being viewed or made
var current = null, linkError = "", pending = null, draft = { paste: "", restore: "" };

// ---- helpers
function t(k, v) {
  var s = TEXT[k];
  return v ? s.replace(/\{(\w+)\}/g, function (_, x) { return v[x]; }) : s;
}
function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return "&#" + c.charCodeAt(0) + ";"; }); }
function name(c) { return c.zh + (c.u === 1 ? "？" : ""); }
function pic(c) { return "cards/" + String(c.n).padStart(3, "0") + ".webp"; }
function have(i) { return S.in[i] + S.out[i] > 0; }
function sum(a) { return a.reduce(function (x, y) { return x + y; }, 0); }
function kinds(o) { return o.in.filter(function (v, i) { return v + o.out[i] > 0; }).length; }
function tag(c) { return '<span class="tag ' + L.TIER[c.g] + '">' + t(L.TIER[c.g]) + "</span>"; }

var toastTimer;
function toast(text, undo) {
  var el = $("#toast");
  el.innerHTML = "<span>" + esc(text) + "</span>" + (undo ? "<button>" + t("undo") + "</button>" : "");
  var after = stored();
  if (undo) el.querySelector("button").onclick = function () {
    alone(function () {
      if (stored() !== after) { fresh(); refresh(); toast(t("cantUndo")); return; } // never undo over a newer change
      undo(); save(t("undo")); refresh(); toast(t("undone"));
    });
  };
  ($("#sheet").open ? $("#sheet") : document.body).appendChild(el); // stays visible above an open card
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(function () { el.classList.remove("show"); }, undo ? 6000 : 2500);
}
function copy(text, done) {
  function fallback() {
    var a = document.createElement("textarea"), ok = false;
    a.value = text; a.style.position = "fixed"; a.style.opacity = 0;
    document.body.appendChild(a); a.select();
    try { ok = document.execCommand("copy"); } catch (e) { ok = false; }
    a.remove();
    if (ok) done(); else toast(t("copyFail"));
  }
  if (navigator.clipboard && isSecureContext) navigator.clipboard.writeText(text).then(done, fallback); else fallback();
}
function change(i, k, by) {
  fresh();
  var before = S[k][i], v = count(Math.max(0, before + by));
  if (v === before) return;
  var label = k === "in" ? "寄存" : "发出";
  S[k][i] = v; save(name(CARDS[i]) + "：" + label + " " + before + " → " + v); refresh();
  toast(t("added", { c: name(CARDS[i]), k: label, v: v }), function () { S[k][i] = before; });
}

// ---- My cards
function cardHtml(c) {
  var i = c.n - 1, a = S.in[i], b = S.out[i], sp = L.spare(a, b);
  return '<article class="card' + (a + b ? "" : " none") + '" data-i="' + i + '"><button class="pic" data-open="' + i + '" aria-label="' + esc(name(c)) + '">' +
    '<img src="' + pic(c) + '" alt="" loading="lazy">' + (c.g !== "error" ? tag(c) : "") + (sp ? '<span class="tag spare">' + t("canTrade", { n: sp }) + "</span>" : "") + "</button>" +
    '<div class="name">' + esc(name(c)) + "</div>" +
    '<div class="counts"><button data-add="in" class="' + (a ? "on" : "") + '">寄存 <b>' + a + '</b></button>' +
    '<button data-add="out" class="out' + (b ? " on" : "") + '">发出 <b>' + b + "</b></button></div></article>";
}
function shown() {
  return L.search(CARDS, query).filter(function (c) {
    var i = c.n - 1;
    if (rarity !== "all" && L.TIER[c.g] !== rarity) return false;
    return status === "all" || (status === "owned" && have(i)) || (status === "missing" && !have(i)) ||
      (status === "spare" && L.spare(S.in[i], S.out[i]) > 0) || (status === "unsure" && !!c.u);
  });
}
function gridHtml() {
  var l = shown();
  return l.length ? l.map(cardHtml).join("") : '<p class="empty">' + t("none") + "</p>";
}
function progressHtml() {
  var h = kinds(S), sp = sum(S.in.map(function (a, i) { return L.spare(a, S.out[i]); }));
  return '<div class="progress"><b>' + h + "</b><span>" + t("collected", { n: N }) + '</span><span class="muted">' + t("missN", { n: N - h }) + " · " + t("spareN", { n: sp }) +
    '</span></div><div class="meter"><i style="width:' + (h / N * 100) + '%"></i></div><button class="quiet" data-act="history" style="justify-self:start;padding-left:0">↺ ' + t("history") + "</button>";
}
function chips(group, list, cur) {
  return '<div class="chips">' + list.map(function (k) {
    return '<button data-' + group + '="' + k + '" aria-pressed="' + (k === cur) + '">' + t(k) + "</button>";
  }).join("") + "</div>";
}
function cardsView() {
  return '<div class="stack"><section class="stack" id="progress" style="gap:8px">' + progressHtml() + "</section>" +
    '<div class="tools"><input type="search" id="q" placeholder="' + t("search") + '" aria-label="' + t("search") + '" value="' + esc(query) + '" autocomplete="off">' +
    chips("rarity", ["all", "top", "rare", "common"], rarity) + chips("status", ["all", "owned", "missing", "spare", "unsure"], status) + "</div>" +
    '<div class="grid" id="grid">' + gridHtml() + "</div></div>";
}
// Updates cards in place, so the page doesn't jump while tapping through 50 of them
function refresh() {
  if (tab !== "cards" || !$("#grid")) render();
  else {
    $("#progress").innerHTML = progressHtml();
    document.querySelectorAll(".card").forEach(function (el) {
      var box = document.createElement("div");
      box.innerHTML = cardHtml(CARDS[+el.dataset.i]);
      var fresh = box.firstChild;
      if (fresh.outerHTML === el.outerHTML) return;
      var f = el.contains(document.activeElement) && document.activeElement.dataset.add;
      var p = el.querySelector(".pic");
      el.className = fresh.className;
      p.querySelectorAll(".tag").forEach(function (x) { x.remove(); });
      fresh.querySelectorAll(".pic .tag").forEach(function (x) { p.appendChild(x); });
      el.querySelector(".counts").replaceWith(fresh.querySelector(".counts"));
      if (f) el.querySelector('[data-add="' + f + '"]').focus({ preventScroll: true });
    });
  }
  if ($("#sheet").open && $("#sheet").dataset.i) sheet(+$("#sheet").dataset.i);
}
function sheet(i) {
  var c = CARDS[i], a = S.in[i], b = S.out[i], sp = L.spare(a, b), d = $("#sheet");
  var f = d.contains(document.activeElement) && document.activeElement.dataset.step;
  function step(k, label, hint, v) {
    return '<div class="step"><span>' + label + "<small>" + t(hint) + '</small></span><button data-step="' + k + '-1" aria-label="' + label + ' −1"' + (v ? "" : " disabled") + ">−</button><b>" + v +
      '</b><button data-step="' + k + '+1" aria-label="' + label + ' +1">+</button></div>';
  }
  var note = d.contains($("#toast")) ? $("#toast") : null;
  d.dataset.i = i;
  d.setAttribute("aria-label", name(c));
  d.innerHTML = '<div class="stack"><img src="' + pic(c) + '" alt=""><div><h2>' + esc(name(c)) + '</h2><p class="muted">' + c.n + " 号</p></div>" +
    '<div class="row">' + tag(c) + (c.g === "error" ? "" : '<span class="muted">' + (c.g === "chaos" ? "2:100" : "8:100") + "</span>") + "</div>" +
    (c.u ? '<p class="muted">' + t(c.u === 1 ? "guess" : "unknown") + "</p>" : "") +
    step("in", "寄存", "depositHint", a) + step("out", "发出", "shippedHint", b) + '<p class="muted">' + (sp ? t("canTrade", { n: sp }) : t("noTrade")) + "</p>" +
    '<div class="row"><button class="btn alt" data-act="move"' + (a ? "" : " disabled") + ">" + t("moveOne") + '</button><button class="btn" data-act="close">' + t("close") + "</button></div></div>";
  if (note) d.appendChild(note);
  if (!d.open) d.showModal();
  var el = f && d.querySelector('[data-step="' + f + '"]');
  if (el && !el.disabled) el.focus();
}

// ---- 修改记录
var showing = 30;
function when(at) {
  var d = new Date(at), two = function (v) { return String(v).padStart(2, "0"); };
  return (d.getMonth() + 1) + "月" + d.getDate() + "日 " + two(d.getHours()) + ":" + two(d.getMinutes()) + ":" + two(d.getSeconds());
}
function historySheet() {
  var d = $("#sheet"), note = d.contains($("#toast")) ? $("#toast") : null;
  d.dataset.i = ""; d.setAttribute("aria-label", t("history"));
  d.innerHTML = '<div class="stack"><div class="row" style="justify-content:space-between"><h2>' + t("history") + '</h2><button class="quiet" data-act="close">' + t("close") + '</button></div><p class="muted">' + t("historyWhat") + '</p><ol class="versions">' +
    S.history.slice(0, showing).map(function (h, k) {
      var o = L.unpack(h.v, N);
      return "<li><div><b>" + esc(h.what) + '</b><br><span class="muted">' + when(h.at) + "<br>" + t("totals", { n: kinds(o), a: sum(o.in), b: sum(o.out) }) + "</span></div>" +
        (k ? '<button class="btn alt" data-version="' + h.n + '">' + t("goBack") + "</button>" : '<span class="tag">' + t("now") + "</span>") + "</li>";
    }).join("") + "</ol>" + (S.history.length > showing ? '<button class="btn alt" data-act="older">' + t("more") + "</button>" : "") + "</div>";
  if (note) d.appendChild(note);
  if (!d.open) d.showModal();
}
function goBack(n) {
  alone(function () {
    fresh();
    var h = S.history.filter(function (x) { return x.n === n; })[0];
    if (!h) { historySheet(); return; }
    var o = L.unpack(h.v, N);
    S.in = o.in; S.out = o.out; S.used = h.used.slice();
    S.deals.forEach(function (p) { p.done = S.used.indexOf(idOf(p.code)) >= 0; });
    var label = t("wentBack", { d: h.what.replace(/^回到：/, "") });
    save(label);
    refresh(); historySheet(); $("#sheet").scrollTop = 0;
    toast(label);
  });
}

// ---- Trade match
function mini(list, side) { // side = give or get makes the pictures selectable
  var order = { top: 0, rare: 1, common: 2 };
  return '<div class="mini">' + list.slice().sort(function (a, b) { return order[L.TIER[CARDS[a].g]] - order[L.TIER[CARDS[b].g]] || a - b; }).map(function (i) {
    var c = CARDS[i];
    return '<button ' + (side ? 'data-pick="' + side + '" data-i="' + i + '" aria-pressed="' + (pick[side].indexOf(i) >= 0) + '"' : 'data-open="' + i + '"') + '><img src="' + pic(c) + '" alt="" loading="lazy">' + tag(c) + "<span>" + esc(name(c)) + "</span></button>";
  }).join("") + "</div>";
}
function half(title, list, none, side) {
  return '<section class="panel"><h3>' + t(title, { n: list.length }) + "</h3>" + (list.length ? mini(list, side) : '<p class="muted">' + t(none) + "</p>") + "</section>";
}
function comparison(them) {
  var h = "<div><h2>" + esc(them.nick || t("someone")) + (them.streamer ? ' <span class="muted">· ' + esc(them.streamer) + "</span>" : "") + '</h2><p class="muted">' + t("snapshot") + "</p></div>";
  if (!kinds(S)) {
    var all = [];
    them.state.forEach(function (v, i) { if (v === 2) all.push(i); });
    return h + '<div class="panel"><p>' + t("emptyMine") + '</p><div class="row"><button class="btn" data-go="cards">' + t("addCards") + '</button><button class="btn alt" data-go="share">' + t("restoreGo") + "</button></div></div>" +
      '<section class="panel"><h3>' + t("theirSpare", { n: all.length }) + "</h3>" + mini(all) + "</section>";
  }
  var m = L.match(L.summary(S), them.state), a = S.streamer.trim(), b = them.streamer.trim();
  if (a && b && a.toLowerCase() !== b.toLowerCase()) h += '<p class="note warn">' + esc(t("diffStreamer", { a: a, b: b })) + "</p>";
  var e = L.evenSwaps(m, CARDS);
  var parts = ["top", "rare", "common"].filter(function (k) { return e[k]; }).map(function (k) { return t(k) + " " + e[k]; });
  return h + '<p class="note"><b>' + (parts.length ? t("even", { s: parts.join(" · ") }) : t("noEven")) + "</b></p>" +
    '<div class="two">' + half("youGet", m.get, "noGet", "get") + half("youGive", m.give, "noGive", "give") + "</div>" +
    (m.get.length || m.give.length ? '<section class="panel" id="maker"><h3>' + t("deal") + '</h3><p class="muted">' + t("pick") + '</p><div class="two"><label>' + t("myNick") + '<input id="mynick" maxlength="30" value="' + esc(S.nick) + '"></label><label>' +
      t("theirNick") + '<input id="partner" maxlength="30" value="' + esc(partner) + '"></label></div><p id="picked">' + pickedText() + '</p><div><button class="btn" data-act="make">' + t("make") + "</button></div></section>" : "");
}
function pickedText() {
  var a = pick.give.length, b = pick.get.length;
  return a + b ? "<b>" + t("picked", { a: a, b: b }) + "</b>" + (a !== b ? ' <span class="muted">· ' + t("uneven") + "</span>" : "") : "";
}

// ---- 换卡单. A saved one is { code, mine: I made it, done: my cards were updated, date }
function saved(code) { return S.deals.filter(function (p) { return p.code === code; })[0]; }
function dealInfo(p) {
  var d = L.readDeal(p.code, N);
  return { id: d.id, give: p.mine ? d.give : d.get, get: p.mine ? d.get : d.give, me: (p.mine ? d.maker : d.partner) || t("me"), them: (p.mine ? d.partner : d.maker) || t("someone"), d: d };
}
// cards this trade needs that I can no longer give; any at all makes the 换卡单 invalid
function lacking(p) { var x = dealInfo(p); return p.done ? [] : L.applyDeal(S, x.give, x.get).lack || []; }
function names(l) { return l.map(function (i) { return CARDS[i].n + "号 " + name(CARDS[i]); }).join("、") || "-"; }
function dealLink() { return location.href.split("#")[0] + "#" + deal; }
function dealView() {
  var p = saved(deal), x = dealInfo(p), lack = lacking(p), dup = x.get.filter(have);
  var clash = x.give.filter(function (i) {
    var others = S.deals.filter(function (o) { return o !== p && !o.done && !lacking(o).length && dealInfo(o).give.indexOf(i) >= 0; }).length;
    return others && others >= L.spare(S.in[i], S.out[i]);
  });
  return '<section class="panel"><div><p class="muted">' + t("dealNo", { id: x.id }) + " · " + esc(p.date) + "</p><h2>" + esc(p.mine ? x.me + " ⇄ " + x.them : t("from", { a: x.them })) + "</h2></div>" +
    '<div class="two"><div class="stack"><h3>' + t("iGet", { n: x.get.length }) + "</h3>" + mini(x.get) + '</div><div class="stack"><h3>' + t("iGive", { n: x.give.length }) + "</h3>" + mini(x.give) + "</div></div>" +
    (p.done ? '<p class="note"><b>✓ ' + t("applied") + "</b></p>" :
      lack.length ? '<p class="note warn"><span><b>' + t("invalid") + "</b><br>" + esc(t("invalidWhy", { c: names(lack) })) + "</span></p>" :
      '<p class="note"><b>✓ ' + t("valid") + "</b></p>" + (clash.length ? '<p class="note warn">' + esc(t("clash", { c: names(clash) })) + "</p>" : "") + (dup.length ? '<p class="note warn">' + esc(t("already", { c: names(dup) })) + "</p>" : "") +
      "<p>" + t(p.mine ? "sendIt" : "agree") + "</p>") +
    '<div class="row">' + (p.mine && !p.done && !lack.length ? '<button class="btn" data-act="senddeal">' + t("sendCopy") + "</button>" : "") + (p.done || lack.length ? "" : '<button class="btn' + (p.mine ? " alt" : "") + '" data-act="applydeal">' + t("apply") + "</button>") + "</div>" +
    (p.done || lack.length ? "" : '<p class="muted">' + t("applyWhat") + '</p><p class="note">' + t("easy") + "</p>") +
    (lack.length ? "" : '<div class="row"><button class="btn alt" data-act="tostreamer">' + t("forStreamer") + '</button><button class="btn alt" data-act="picture">' + t("picture") + "</button></div>") +
    (p.done ? "" : '<button class="quiet" data-act="flip" style="justify-self:start;padding-left:0">' + t(p.mine ? "flipBack" : "flip") + "</button>") + "</section>";
}
function openDeal(code) {
  fresh();
  if (!saved(code)) { S.deals.unshift({ code: code, mine: false, done: S.used.indexOf(idOf(code)) >= 0, date: today() }); S.deals = S.deals.slice(0, 100); save(); }
  tab = "match"; deal = code; current = null; linkError = "";
  render(); scrollTo(0, 0);
}
function drawDeal() { // a picture both people and the streamer can keep
  var x = dealInfo(saved(deal)), d = x.d, a = d.maker || "A", b = d.partner || "B";
  var W = 720, cw = 120, ch = 163, per = 5, rows = function (l) { return Math.ceil(l.length / per); };
  var sides = [[a + " 给 " + b, d.give], [b + " 给 " + a, d.get]].filter(function (s) { return s[1].length; });
  var H = 110 + sides.reduce(function (h, s) { return h + 56 + rows(s[1]) * (ch + 36) + 14; }, 0);
  return Promise.all(d.give.concat(d.get).map(function (i) {
    return new Promise(function (ok, bad) { var im = new Image(); im.onload = function () { ok([i, im]); }; im.onerror = bad; im.src = pic(CARDS[i]); });
  })).then(function (list) {
    var im = {}, c = document.createElement("canvas"), g, y = 110, f = ' system-ui, "PingFang SC", "Microsoft YaHei", sans-serif';
    list.forEach(function (p) { im[p[0]] = p[1]; });
    c.width = W * 2; c.height = H * 2; g = c.getContext("2d"); g.scale(2, 2);
    g.fillStyle = "#f5fcf8"; g.fillRect(0, 0, W, H); g.fillStyle = "#9af2d1"; g.fillRect(0, 0, W, 84);
    g.fillStyle = "#073130"; g.font = "700 30px" + f; g.fillText(t("dealNo", { id: d.id }), 28, 53);
    g.font = "18px" + f; g.textAlign = "right"; g.fillText(saved(deal).date, W - 28, 51);
    sides.forEach(function (s) {
      g.textAlign = "left"; g.fillStyle = "#0a4644"; g.font = "700 22px" + f; g.fillText(s[0] + "（" + s[1].length + "）", 28, y + 28, W - 56);
      y += 48;
      s[1].forEach(function (i, k) {
        var px = 28 + (k % per) * (cw + 16), py = y + Math.floor(k / per) * (ch + 36);
        g.drawImage(im[i], px, py, cw, ch);
        g.textAlign = "center"; g.fillStyle = "#17302c"; g.font = "15px" + f; g.fillText(CARDS[i].n + "号 " + name(CARDS[i]), px + cw / 2, py + ch + 20, cw + 10);
      });
      y += rows(s[1]) * (ch + 36) + 22;
    });
    return c.toDataURL("image/png");
  });
}
function matchView() {
  var them = current && L.readTrade(current, N);
  var h = '<div class="stack">' + (deal && saved(deal) ? dealView() : "") + (linkError ? '<p class="note warn">' + t(linkError) + "</p>" : "") + (them ? comparison(them) : "");
  h += '<section class="panel" id="pastebox"><h2>' + t("pasteTitle") + '</h2><textarea id="paste" aria-label="' + t("pastePh") + '" placeholder="' + t("pastePh") + '">' + esc(draft.paste) +
    '</textarea><p class="muted">' + t("easy") + '</p><div><button class="btn" data-act="compare">' + t("compare") + "</button></div></section>";
  if (S.deals.length) h += '<section class="panel"><h2>' + t("deals") + "</h2>" + S.deals.map(function (p, k) {
    var x = dealInfo(p);
    return '<div class="row" style="justify-content:space-between"><button class="quiet" data-deal="' + k + '" style="text-align:left">' + esc(x.them) + ' <span class="tag">' + t(p.done ? "doneOn" : lacking(p).length ? "invalid" : "waiting") + '</span><br><span class="muted">' + x.id + " · " + esc(p.date) + " · " + t("picked", { a: x.give.length, b: x.get.length }) +
      '</span></button><button class="quiet" data-dropdeal="' + k + '">' + t("remove") + "</button></div>";
  }).join("") + "</section>";
  if (S.people.length) h += '<section class="panel"><h2>' + t("saved") + "</h2>" + S.people.map(function (p, k) {
    var r = L.readTrade(p.code, N);
    return '<div class="row" style="justify-content:space-between"><button class="quiet" data-person="' + k + '" style="text-align:left">' + esc(r.nick || t("someone")) + (r.streamer ? " · " + esc(r.streamer) : "") +
      '<br><span class="muted">' + esc(t("openedOn", { d: p.date })) + '</span></button><button class="quiet" data-drop="' + k + '">' + t("remove") + "</button></div>";
  }).join("") + "</section>";
  return h + "</div>";
}
function today() {
  var d = new Date();
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}
function openTrade(text) {
  var code = L.findCode(text), r = code && L.readTrade(code, N);
  if (code && L.readDeal(code, N)) { openDeal(code); return; }
  tab = "match"; deal = null;
  pick = { give: [], get: [] }; partner = r ? r.nick : "";
  current = r ? code : null;
  linkError = r ? "" : code && L.readBackup(code, N) ? "isBackup" : "badLink";
  var known = S.people.some(function (p) { return p.code === code; });
  if (r && !known && code !== L.tradeCode(S, S.nick, S.streamer)) {
    // a newer link from the same named person replaces their old one
    S.people = S.people.filter(function (p) {
      var o = L.readTrade(p.code, N);
      return !(r.nick && o.nick === r.nick && o.streamer === r.streamer);
    });
    S.people.unshift({ code: code, date: today() });
    S.people = S.people.slice(0, 50);
    save();
  }
  render();
  scrollTo(0, 0);
}

// ---- Share & backup
function tradeLink() { return location.href.split("#")[0] + "#" + L.tradeCode(S, S.nick, S.streamer); }
function backup() { return L.backupCode(S, S.nick, S.streamer); }
function backState() { return !S.backup ? "never" : S.backup === backup() ? "safe" : "changed"; }
function shareView() {
  var local = /^(localhost$|127\.|\[::1\])/.test(location.hostname) || location.protocol === "file:", dep = sum(S.in);
  return '<div class="two"><div class="stack"><section class="panel" id="linkbox"><h2>' + t("linkTitle") + "</h2><label>" + t("nick") + '<input id="nick" maxlength="30" value="' + esc(S.nick) + '"></label><label>' + t("streamer") +
    '<input id="streamer" maxlength="30" value="' + esc(S.streamer) + '"></label><p class="muted">' + t("optional") + "</p>" +
    '<textarea id="link" readonly aria-label="' + t("linkTitle") + '">' + esc(tradeLink()) + '</textarea><div><button class="btn" data-act="copylink">' + t("copyLink") + "</button></div>" +
    (local ? '<p class="note">' + t("localOnly") + "</p>" : "") + '<p class="muted">' + t("linkWhat") + "</p></section>" +
    (dep ? '<section class="panel"><h2>' + t("shipTitle") + '</h2><p class="muted">' + t("shipWhat", { n: dep }) + '</p><div><button class="btn alt" data-act="shipall">' + t("shipBtn") + "</button></div></section>" : "") + "</div>" +
    '<div class="stack"><section class="panel" id="backbox"><h2>' + t("backTitle") + '</h2><p class="muted">' + t("backWhat") + '</p><p><span class="tag" id="backstate">' + t(backState()) + '</span></p><textarea id="back" readonly aria-label="' + t("backTitle") + '">' + esc(backup()) +
    '</textarea><div><button class="btn" data-act="copyback">' + t("copyBack") + "</button></div></section>" +
    '<section class="panel"><h2>' + t("restTitle") + '</h2><textarea id="restore" aria-label="' + t("restPh") + '" placeholder="' + t("restPh") + '">' + esc(draft.restore) + "</textarea>" +
    (pending ? '<p class="note">' + t("restAsk", { a: kinds(S), b: kinds(pending) }) + '</p><div class="row"><button class="btn" data-act="replace">' + t("replace") + '</button><button class="btn alt" data-act="cancel">' + t("cancel") + "</button></div>"
      : '<div><button class="btn alt" data-act="restore">' + t("restore") + "</button></div>") + "</section></div></div>";
}
function applyBackup(b) {
  fresh();
  var old = { in: S.in, out: S.out, nick: S.nick, streamer: S.streamer, backup: S.backup };
  S.in = b.in; S.out = b.out; S.nick = b.nick || S.nick; S.streamer = b.streamer || S.streamer; S.backup = backup();
  pending = null; draft.restore = ""; save(t("restoreGo")); render();
  toast(t("restored"), function () { Object.assign(S, old); });
}

// ---- page
function render() {
  document.querySelectorAll("nav button").forEach(function (b) {
    b.textContent = t(b.dataset.tab);
    if (b.dataset.tab === tab) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current");
  });
  function warn(k) { return '<p class="note warn" style="margin-bottom:14px">' + t(k) + "</p>"; }
  $("#main").innerHTML = (corrupt ? warn("corrupt") : "") + (saveFailed ? warn("noSave") : "") +
    (tab === "cards" ? cardsView() : tab === "match" ? matchView() : shareView());
}
function go(k) { tab = k; linkError = ""; pending = null; deal = null; render(); scrollTo(0, 0); }

// ---- 使用说明: walks through the real page, circling one thing at a time
var step = 0, before = null;
function startGuide() {
  before = { tab: tab, query: query, rarity: rarity, status: status, y: scrollY };
  query = ""; rarity = status = "all"; // so there is always a card to point at
  render();
  showStep(0);
}
function showStep(k) {
  step = k;
  var g = GUIDE[k], d = $("#guide"), last = k === GUIDE.length - 1;
  if (g.tab && g.tab !== tab) { tab = g.tab; render(); }
  d.innerHTML = '<div class="ring"></div><div class="tip"><p class="muted">' + (k + 1) + " / " + GUIDE.length + "</p><h2>" + g.title + "</h2><p>" + g.text + '</p><div class="row">' +
    (last ? "" : '<button class="quiet" data-act="skip">' + t("skip") + "</button>") + '<span class="gap"></span>' + (k ? '<button class="btn alt" data-act="back">' + t("back") + "</button>" : "") +
    '<button class="btn" data-act="next">' + t(last ? "done" : k ? "next" : "start") + "</button></div></div>";
  if (!d.open) d.showModal();
  var at = g.at && $(g.at);
  if (at) at.scrollIntoView({ block: at.offsetHeight > innerHeight * .45 ? "start" : "center" });
  placeGuide();
  d.querySelector('[data-act="next"]').focus({ preventScroll: true });
}
function placeGuide() {
  var d = $("#guide");
  if (!d.open) return;
  var at = GUIDE[step].at && $(GUIDE[step].at), ring = d.querySelector(".ring"), tip = d.querySelector(".tip"), h = tip.offsetHeight, w = tip.offsetWidth;
  if (!at) {
    ring.style.cssText = "left:50%;top:50%;width:0;height:0;border:0";
    tip.style.cssText = "left:" + (innerWidth - w) / 2 + "px;top:" + (innerHeight - h) / 2 + "px";
    return;
  }
  var r = at.getBoundingClientRect(), top = Math.max(r.top - 6, 4), end = Math.min(r.bottom + 6, innerHeight - 4);
  var y = end + 12 + h <= innerHeight - 8 ? end + 12 : top - 12 - h >= 8 ? top - 12 - h : innerHeight - h - 8;
  ring.style.cssText = "left:" + (r.left - 6) + "px;top:" + top + "px;width:" + (r.width + 12) + "px;height:" + (end - top) + "px";
  tip.style.cssText = "top:" + y + "px;left:" + Math.max(12, Math.min(r.left + r.width / 2 - w / 2, innerWidth - w - 12)) + "px";
}
addEventListener("resize", placeGuide);
addEventListener("scroll", placeGuide, { passive: true });
$("#guide").addEventListener("close", function () { // finished, skipped or Esc: back to where they were
  S.guided = true; save();
  tab = before.tab; query = before.query; rarity = before.rarity; status = before.status;
  render(); scrollTo(0, before.y);
});

var acts = {
  guide: function () { startGuide(); },
  next: function () { if (step < GUIDE.length - 1) showStep(step + 1); else $("#guide").close(); },
  back: function () { showStep(step - 1); },
  skip: function () { $("#guide").close(); },
  history: function () { fresh(); showing = 30; historySheet(); },
  older: function () { showing += 50; historySheet(); },
  close: function () { $("#sheet").close(); },
  move: function () {
    fresh();
    var i = +$("#sheet").dataset.i, a = S.in[i], b = S.out[i];
    if (!a || b >= L.MAX) return;
    S.in[i]--; S.out[i]++; save(name(CARDS[i]) + "：寄存 → 发出"); refresh();
    toast(t("added", { c: name(CARDS[i]), k: "发出", v: S.out[i] }), function () { S.in[i] = a; S.out[i] = b; });
  },
  compare: function () { var v = $("#paste").value; draft.paste = ""; openTrade(v); },
  make: function () {
    if (!(pick.give.length + pick.get.length)) { toast(t("pickFirst")); return; }
    var code = L.dealCode(pick.give, pick.get, N, L.newId(), S.nick, partner);
    fresh();
    S.deals.unshift({ code: code, mine: true, done: false, date: today() }); save();
    pick = { give: [], get: [] };
    openDeal(code);
  },
  senddeal: function () { copy(t("dealMsg", { a: dealInfo(saved(deal)).me, l: dealLink() }), function () { toast(t("copied")); }); },
  tostreamer: function () {
    var d = L.readDeal(deal, N);
    copy(t("streamerMsg", { id: d.id, a: d.maker || "A", b: d.partner || "B", x: names(d.give), y: names(d.get) }), function () { toast(t("copied")); });
  },
  applydeal: function () {
    var code = deal;
    // The check and the update happen as one step: read what is saved now, check every card, then save both
    // lists and the "done" mark in a single write. A second tap, tab or trade can't get in between.
    alone(function () {
      fresh();
      var p = saved(code);
      if (!p) { render(); return; }
      if (p.done) { render(); toast(t("alreadyDone")); return; }
      var x = dealInfo(p), r = L.applyDeal(S, x.give, x.get), a = S.in, b = S.out;
      if (r.lack) { render(); toast(t("invalid")); return; }
      S.in = r.in; S.out = r.out; p.done = true; S.used.push(x.id); save(t("usedDeal", { id: x.id, a: x.them }));
      if (saveFailed) { S.in = a; S.out = b; p.done = false; S.used.pop(); render(); toast(t("notSaved")); return; }
      render();
      toast(t("applied"), function () { S.in = a; S.out = b; S.used = S.used.filter(function (u) { return u !== x.id; }); if (saved(code)) saved(code).done = false; });
    });
  },
  flip: function () { fresh(); var p = saved(deal); p.mine = !p.mine; save(); render(); },
  picture: function () {
    var id = L.readDeal(deal, N).id;
    drawDeal().then(function (url) {
      var d = $("#sheet"), note = d.contains($("#toast")) ? $("#toast") : null;
      d.dataset.i = ""; d.setAttribute("aria-label", t("deal"));
      d.innerHTML = '<div class="stack"><img class="full" src="' + url + '" alt="' + t("dealNo", { id: id }) + '"><p class="muted">' + t("hold") + '</p><div class="row"><a class="btn" download="huanka-' + id + '.png" href="' + url + '">' + t("download") + '</a><button class="btn alt" data-act="close">' + t("close") + "</button></div></div>";
      if (note) d.appendChild(note);
      d.showModal();
    }).catch(function () { toast(t("noPicture")); });
  },
  copylink: function () { copy(tradeLink(), function () { toast(t("copied")); }); },
  copyback: function () { var b = backup(); copy(b, function () { S.backup = b; save(); render(); toast(t("copied")); }); },
  restore: function () {
    var v = $("#restore").value, code = L.findCode(v), b = code && L.readBackup(code, N);
    draft.restore = v;
    if (!b) { toast(t(code && L.readTrade(code, N) ? "isTrade" : "badBack")); return; }
    if (!kinds(S)) { applyBackup(b); return; }
    pending = b; render();
  },
  replace: function () { applyBackup(pending); },
  cancel: function () { pending = null; draft.restore = ""; render(); },
  shipall: function () {
    fresh();
    var a = S.in, b = S.out;
    S.out = b.map(function (v, i) { return count(v + a[i]); }); S.in = zeros(); save(t("shipBtn")); render();
    toast(t("shipped"), function () { S.in = a; S.out = b; });
  }
};

document.addEventListener("click", function (e) {
  if (e.target === $("#sheet")) { $("#sheet").close(); return; } // tapped outside the open card
  var b = e.target.closest("button");
  if (!b) return;
  var d = b.dataset;
  if (d.tab || d.go) go(d.tab || d.go);
  else if (d.act) acts[d.act]();
  else if (d.add) change(+b.closest(".card").dataset.i, d.add, 1);
  else if (d.step) change(+$("#sheet").dataset.i, d.step.slice(0, -2), +d.step.slice(-2));
  else if (d.version) goBack(+d.version);
  else if (d.open) sheet(+d.open);
  else if (d.rarity || d.status) {
    if (d.rarity) rarity = d.rarity; else status = d.status;
    b.parentNode.querySelectorAll("button").forEach(function (x) { x.setAttribute("aria-pressed", x === b); });
    $("#grid").innerHTML = gridHtml();
  }
  else if (d.pick) {
    var l = pick[d.pick], at = l.indexOf(+d.i);
    if (at < 0) l.push(+d.i); else l.splice(at, 1);
    b.setAttribute("aria-pressed", at < 0); $("#picked").innerHTML = pickedText();
  }
  else if (d.deal) openDeal(S.deals[+d.deal].code);
  else if (d.dropdeal) {
    var all = S.deals.slice(), gone = S.deals.splice(+d.dropdeal, 1)[0];
    if (gone.code === deal) deal = null;
    save(); render();
    toast(t("removed"), function () { S.deals = all; });
  }
  else if (d.person) openTrade(S.people[+d.person].code);
  else if (d.drop) {
    var old = S.people.slice();
    if (S.people[+d.drop].code === current) current = null;
    S.people.splice(+d.drop, 1); save(); render();
    toast(t("removed"), function () { S.people = old; });
  }
});
document.addEventListener("input", function (e) {
  var id = e.target.id;
  if (id === "q") { query = e.target.value; $("#grid").innerHTML = gridHtml(); }
  else if (id === "paste" || id === "restore") draft[id] = e.target.value;
  else if (id === "mynick") { S.nick = e.target.value; save(); }
  else if (id === "partner") partner = e.target.value;
  else if (id === "nick" || id === "streamer") {
    S[id] = e.target.value; save();
    $("#link").value = tradeLink(); $("#back").value = backup(); $("#backstate").textContent = t(backState());
  }
});
$("#sheet").addEventListener("close", function () { document.body.appendChild($("#toast")); });
// Another tab changed the cards: take its version rather than overwrite it later
addEventListener("storage", function (e) {
  if (e.key !== KEY || !e.newValue) return;
  S = load();
  if (!/^(INPUT|TEXTAREA)$/.test(document.activeElement.tagName)) render();
});

function fromAddress() {
  if (location.hash.length < 2) return false;
  var h = location.hash.slice(1);
  history.replaceState(null, "", location.pathname + location.search); // so a reload shows the normal page
  openTrade(h);
  return true;
}
addEventListener("hashchange", fromAddress);
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () {});
if (!fromAddress()) render();
if (!S.guided) startGuide();
})();
