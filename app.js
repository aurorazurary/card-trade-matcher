(function () {
"use strict";
var N = CARDS.length, KEY = "card-trade-v2", OLD = "card-trade-v1", L = Logic;
var $ = function (s) { return document.querySelector(s); };

// ---- saved data (this browser only)
function zeros() { return CARDS.map(function () { return 0; }); }
function ones() { return CARDS.map(function () { return 1; }); }
function count(v) { return Number.isInteger(v) && v >= 0 ? Math.min(v, L.MAX) : 0; }
var corrupt = false, saveFailed = false;
function load() {
  var d = { have: zeros(), keep: ones(), nick: "", people: [], deals: [], unread: [], used: [], old: [], log: {}, backup: "", guided: false };
  var raw = null;
  // the old version's data is only read, never changed, so it stays as a spare copy
  try { raw = localStorage.getItem(KEY) || localStorage.getItem(OLD); } catch (e) { saveFailed = true; }
  if (!raw) return d;
  try {
    var s = JSON.parse(raw);
    if (!s.have) Object.assign(s, L.fromOld(zeros().map(function (_, i) { return count(s.in[i]); }), zeros().map(function (_, i) { return count(s.out[i]); })));
    d.have = d.have.map(function (_, i) { return count(s.have[i]); });
    d.keep = d.keep.map(function (_, i) { return count(s.keep[i]); });
    ["nick", "backup"].forEach(function (k) { if (typeof s[k] === "string") d[k] = s[k]; });
    d.guided = !!s.guided;
    if (Array.isArray(s.people)) d.people = s.people.filter(function (p) { return p && L.readTrade(p.code, N); });
    // 换卡单 this version can't read (made by a newer one) are kept aside, not deleted
    (Array.isArray(s.deals) ? s.deals : []).concat(Array.isArray(s.unread) ? s.unread : []).forEach(function (p) {
      if (p) (L.readDeal(p.code, N) ? d.deals : d.unread).push(p);
    });
    // ids of every 换卡单 already counted, kept even if it's removed from the list, so its link can't count twice
    d.used = Array.isArray(s.used) ? s.used.filter(function (x) { return typeof x === "string"; }) : d.deals.filter(function (p) { return p.done; }).map(function (p) { return idOf(p.code); });
    // copies from before each reset or restore, newest first
    // what changed on each card, newest first: [time, from, to, why, who]
    if (s.log && typeof s.log === "object") CARDS.forEach(function (_, i) {
      var l = Array.isArray(s.log[i]) ? s.log[i].filter(function (x) { return Array.isArray(x) && Number.isFinite(x[0]) && count(x[1]) === x[1] && count(x[2]) === x[2]; }) : [];
      if (l.length) d.log[i] = l;
    });
    if (Array.isArray(s.old)) d.old = s.old.filter(function (o) {
      return o && Number.isFinite(o.at) && [o.have, o.keep].every(function (l) { return Array.isArray(l) && l.length === N && l.every(function (v) { return count(v) === v; }); });
    });
  } catch (e) {
    corrupt = true;
    try { localStorage.setItem(KEY + "-damaged", raw); } catch (e2) { /* nothing more to do */ }
  }
  return d;
}
function idOf(code) { return code.slice(3, 7); }
var S = load();
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(S)); saveFailed = false; } catch (e) { saveFailed = true; }
}

// Start every change from what is really saved, in case another tab changed it a moment ago
function fresh() { if (!saveFailed) S = load(); }
// Only one tab at a time may run this, and the next one waits
function alone(work) {
  if (navigator.locks) navigator.locks.request(KEY, work); else work();
}


var tab = "cards", query = "", typed = "", // what is being searched, and what is in the box
   rarity = "all", status = "all";
var deal = null, editing = false, pick = { give: [], get: [] }, partner = ""; // 换卡单 being viewed or made
var fill = null; // another person's cards being tapped in: { nick, state, mode: 2 spare / 1 needs, all, old }
var current = null, linkError = "", pending = null, draft = { paste: "", restore: "" };

// ---- helpers
function t(k, v) {
  var s = TEXT[k];
  return v ? s.replace(/\{(\w+)\}/g, function (_, x) { return v[x]; }) : s;
}
function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return "&#" + c.charCodeAt(0) + ";"; }); }
function name(c) { return c.zh; }
function pic(c) { return "cards/" + String(c.n).padStart(3, "0") + ".webp"; }
function have(i) { return S.have[i] > 0; }
function spare(i) { return L.spare(S.have[i], S.keep[i]); }
function sum(a) { return a.reduce(function (x, y) { return x + y; }, 0); }
function kinds(o) { return o.have.filter(Boolean).length; }
function tag(c) { return '<span class="tag ' + L.TIER[c.g] + '">' + t(L.TIER[c.g]) + "</span>"; }

var toastTimer;
function toast(text, ms) {
  var el = $("#toast");
  el.textContent = text;
  ($("#sheet").open ? $("#sheet") : document.body).appendChild(el); // stays visible above an open box
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(function () { el.classList.remove("show"); }, ms || 2000);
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
// ---- history of each card
var LOGS = 8, WHY = { deal: "deal", back: "takeBack", reset: "reset", restore: "restore" };
function note(i, from, to, why, who) { // from = to only when a trade is written down without changing the counts
  if (from === to && !why) return;
  var l = S.log[i] || [], a = l[0], now = Date.now();
  if (!why && a && !a[3] && now - a[0] < 60000) { // taps close together are one change; back to the start is none
    if (a[1] === to) l.shift(); else { a[0] = now; a[2] = to; }
  } else l.unshift([now, from, to, why || "", who || ""]);
  if (l.length) S.log[i] = l.slice(0, LOGS); else delete S.log[i];
}
function noteAll(before, why, who) { before.forEach(function (v, i) { if (v !== S.have[i]) note(i, v, S.have[i], why, who); }); }
function logHtml(i) {
  var l = S.log[i] || [];
  return '<div class="log"><b>' + t("history") + "</b>" + (l.length ? l.map(function (x) {
    return "<p><span>" + when(x[0]) + "</span><b>" + (x[1] === x[2] ? x[2] : x[1] + " → " + x[2]) + "</b><span>" + (x[3] === "deal" && x[4] ? esc(t("with", { a: x[4] })) : WHY[x[3]] ? t(WHY[x[3]]) : "") + "</span></p>";
  }).join("") : '<p class="muted">' + t("noHistory") + "</p>") + "</div>";
}
function change(i, by) {
  fresh();
  var before = S.have[i], v = count(Math.max(0, before + by));
  if (v === before) return;
  if (!before) S.keep[i] = 1;
  S.have[i] = v; note(i, before, v); save(); refresh();
}
function changeTrade(i, by) { // how many of this card can be traded, up to all of them
  fresh();
  var v = Math.max(0, Math.min(S.have[i], spare(i) + by));
  S.keep[i] = S.have[i] - v; save(); refresh();
}

// ---- My cards
function cardHtml(c) {
  // under 可换 the number is how many can be traded, look only (⋯ changes it)
  var i = c.n - 1, look = status === "spare", v = look ? spare(i) : S.have[i], label = esc(name(c));
  return '<article class="card' + (v ? "" : " none") + (v > 1 ? " many" : "") + '" data-i="' + i + '"><div class="pic"><img src="' + pic(c) + '" alt="' + label + '" loading="lazy">' +
    '<button class="more" data-open="' + i + '" aria-label="' + t("edit") + " " + label + '"><span>⋯</span></button>' +
    (look ? '<div class="count look"><b>' + v + "</b></div>" : '<div class="count"><button data-add="-1" aria-label="' + label + ' −1"' + (v ? "" : " disabled") + ">−</button><b>" + v + '</b><button data-add="+1" aria-label="' + label + ' +1">+</button></div>') +
    '</div><div class="name">' + label + "</div></article>";
}
// ---- zoom: how many cards per line. Remembered on this device, apart from the cards
var MINCOLS = 2, MAXCOLS = 10, cols = 0;
try { cols = +localStorage.getItem(KEY + "-cols"); } catch (e) { /* the default is fine */ }
if (!(cols >= MINCOLS && cols <= MAXCOLS)) cols = innerWidth < 600 ? 3 : 6;
// More than 4 per line on a phone: the buttons would be too small to hit, so look only
function tiny() { return cols > 4 && Math.min(innerWidth - 32, 1060) / cols < 110; }
function zoomTip() { // shown once, ever
  try {
    if (localStorage.getItem(KEY + "-zoomtip")) return;
    localStorage.setItem(KEY + "-zoomtip", "1");
  } catch (e) { return; }
  toast(t("zoomTip"), 4000);
}
function applyCols() {
  var g = $("#grid");
  if (!g) return;
  g.style.setProperty("--cols", cols); g.classList.toggle("tiny", tiny());
}
function zoom(n, el) { // el = the card that should stay where it is on screen
  n = Math.max(MINCOLS, Math.min(MAXCOLS, n));
  if (n === cols || !$("#grid")) return;
  var edge = $(".tools").getBoundingClientRect().bottom;
  el = el || [].filter.call(document.querySelectorAll(".card"), function (c) { return c.getBoundingClientRect().bottom > edge + 20; })[0];
  var y = el && el.getBoundingClientRect().top;
  cols = n; applyCols();
  if (el) scrollBy(0, el.getBoundingClientRect().top - y);
  try { localStorage.setItem(KEY + "-cols", cols); } catch (e) { /* only a preference */ }
}
function shown() {
  return L.search(CARDS, query).filter(function (c) {
    var i = c.n - 1;
    if (rarity !== "all" && L.TIER[c.g] !== rarity) return false;
    return status === "all" || (status === "owned" && have(i)) || (status === "missing" && !have(i)) ||
      (status === "spare" && spare(i) > 0);
  });
}
function gridHtml() {
  var l = shown(), last = "";
  if (!l.length) return '<p class="empty">' + t("none") + "</p>";
  return l.map(function (c) {
    var k = L.TIER[c.g], line = !query.trim() && k !== last ? '<h3 class="line">' + t(k) + "</h3>" : ""; // a line before each rarity
    last = k;
    return line + cardHtml(c);
  }).join("");
}
function progressHtml() {
  var h = kinds(S), sp = sum(S.have.map(function (_, i) { return spare(i); }));
  return '<div class="progress"><b>' + h + "</b><span>" + t("collected", { n: N }) + '</span><span class="muted">' + t("missN", { n: N - h }) + " · " + t("spareN", { n: sp }) +
    '</span>' + (h ? '<button class="quiet" data-act="reset">' + t("reset") + "</button>" : "") + '</div><div class="meter"><i style="width:' + (h / N * 100) + '%"></i></div>';
}
// one line: tap a word to filter, tap it again to stop
function filters() {
  return '<div class="chips" id="filters">' + [["all"], ["top", "rarity"], ["rare", "rarity"], ["common", "rarity"], ["owned", "status"], ["missing", "status"], ["spare", "status"]].map(function (f) {
    var on = f[1] ? (f[1] === "rarity" ? rarity : status) === f[0] : rarity === "all" && status === "all";
    return '<button data-' + (f[1] || "rarity") + '="' + f[0] + '" aria-pressed="' + on + '">' + t(f[0]) + "</button>";
  }).join("") + "</div>";
}
function showGrid() {
  $("#grid").innerHTML = gridHtml();
  $("#grid").classList.toggle("searching", !!query.trim()); // room to scroll the search bar to the top
}
function searchUp() { // put the search bar at the top, so the first cards stay above the keyboard
  var el = $(".tools"), y = el && $("#grid") && $("#grid").getBoundingClientRect().top + scrollY - el.offsetHeight - 14;
  if (el && scrollY !== y) scrollTo(0, Math.max(0, y));
}
function cardsView() {
  return '<div class="stack"><section class="stack" id="progress" style="gap:2px">' + progressHtml() + "</section>" +
    '<div class="tools"><input type="search" id="q" placeholder="' + t("search") + '" aria-label="' + t("search") + '" value="' + esc(typed) + '" autocomplete="off" enterkeyhint="search">' + filters() + "</div>" +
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
      el.className = fresh.className;
      el.querySelector(".count").replaceWith(fresh.querySelector(".count"));
      if (f) el.querySelector('[data-add="' + f + '"]').focus({ preventScroll: true });
    });
  }
  if ($("#sheet").open && $("#sheet").dataset.i) sheet(+$("#sheet").dataset.i);
}
function sheet(i) {
  var d = $("#sheet"), n = spare(i), f = d.contains(document.activeElement) && document.activeElement.dataset.trade;
  var note = d.contains($("#toast")) ? $("#toast") : null;
  function btn(by, off) { return '<button data-trade="' + by + '" aria-label="' + t("forTrade") + " " + by + '"' + (off ? " disabled" : "") + ">" + (by > 0 ? "+" : "−") + "</button>"; }
  d.dataset.i = i; d.className = "small"; d.setAttribute("aria-label", name(CARDS[i]));
  d.innerHTML = '<div class="step"><span>' + t("forTrade") + "</span>" + btn(-1, !n) + "<b>" + n + "</b>" + btn(1, n >= S.have[i]) + "</div>" + logHtml(i);
  if (note) d.appendChild(note);
  if (!d.open) {
    d.showModal();
    var r = document.querySelector('.card[data-i="' + i + '"]').getBoundingClientRect();
    d.style.left = Math.max(8, Math.min(r.right - d.offsetWidth, innerWidth - d.offsetWidth - 8)) + "px";
    d.style.top = Math.max(8, Math.min(r.top + 40, innerHeight - d.offsetHeight - 8)) + "px";
  }
  var el = f && d.querySelector('[data-trade="' + f + '"]');
  if (el && !el.disabled) el.focus();
}
function bigSheet(label, html) {
  var d = $("#sheet"), note = d.contains($("#toast")) ? $("#toast") : null;
  d.dataset.i = ""; d.className = ""; d.style.cssText = ""; d.setAttribute("aria-label", label);
  d.innerHTML = '<div class="stack">' + html + "</div>";
  if (note) d.appendChild(note);
  d.showModal();
}

// ---- Trade match
function mini(list, side) { // side = give or get makes the pictures selectable
  var order = { top: 0, rare: 1, common: 2 };
  return '<div class="mini">' + list.slice().sort(function (a, b) { return order[L.TIER[CARDS[a].g]] - order[L.TIER[CARDS[b].g]] || a - b; }).map(function (i) {
    var c = CARDS[i];
    return (side ? '<button data-pick="' + side + '" data-i="' + i + '" aria-pressed="' + (pick[side].indexOf(i) >= 0) + '">' : "<div>") + '<img src="' + pic(c) + '" alt="" loading="lazy">' + tag(c) + "<span>" + esc(name(c)) + "</span></" + (side ? "button>" : "div>");
  }).join("") + "</div>";
}
function half(title, list, side) {
  return '<section class="panel"><h3>' + t(title, { n: list.length }) + "</h3>" + (list.length ? mini(list, side) : '<p class="muted">' + t("nobody") + "</p>") + "</section>";
}
function comparison(them) {
  var h = "<div><h2>" + esc(them.nick || t("someone")) + '</h2>' + (filledBy(current) ? '<button class="btn alt" data-act="filledit" style="margin-top:8px">' + t("fillEdit") + "</button>" : "") + "</div>";
  if (!kinds(S)) {
    var all = [];
    them.state.forEach(function (v, i) { if (v === 2) all.push(i); });
    return h + '<div class="panel"><p>' + t("emptyMine") + '</p><div class="row"><button class="btn" data-go="cards">' + t("addCards") + '</button><button class="btn alt" data-go="share">' + t("restoreGo") + "</button></div></div>" +
      '<section class="panel"><h3>' + t("theirSpare", { n: all.length }) + "</h3>" + mini(all) + "</section>";
  }
  var m = L.match(L.summary(S), them.state);
  var e = L.evenSwaps(m, CARDS);
  var parts = ["top", "rare", "common"].filter(function (k) { return e[k]; }).map(function (k) { return t(k) + " " + e[k]; });
  return h + (parts.length ? '<p class="note"><b>' + t("even", { s: parts.join(" · ") }) + "</b></p>" : "") +
    '<div class="two">' + half("youGet", m.get, "get") + half("youGive", m.give, "give") + "</div>" + (m.get.length + m.give.length ? '<div><button class="btn alt" data-act="offerpic">' + t("picture") + "</button></div>" : "") +
    (m.get.length || m.give.length ? '<section class="panel" id="maker"><h3>' + t("deal") + '</h3><div class="two"><label>' + t("myNick") + '<input id="mynick" maxlength="30" value="' + esc(S.nick) + '"></label><label>' +
      t("theirNick") + '<input id="partner" maxlength="30" value="' + esc(partner) + '"></label></div><div id="picked">' + pickedText() + '</div><div><button class="btn" data-act="make">' + t("make") + "</button></div></section>" : "");
}
// A reminder only, when the two sides differ in number or rarity; people decide for themselves
function uneven(give, get) {
  function side(l) {
    return ["top", "rare", "common"].map(function (k) {
      var n = l.filter(function (i) { return L.TIER[CARDS[i].g] === k; }).length;
      return n ? t(k) + " " + n + " 张" : "";
    }).filter(Boolean).join("、") || t("nothing");
  }
  var a = side(give), b = side(get);
  return a === b ? "" : '<p class="note warn">' + t("uneven", { a: a, b: b }) + "</p>";
}
// Different numbers on the two sides (and neither empty): the bigger side is a choice, not a promise
function choice(a, b) { return a && b && a !== b ? (a > b ? "give" : "get") : ""; }
function pickedText() {
  var a = pick.give.length, b = pick.get.length, c = !deal && choice(a, b);
  if (c) return "<b>" + t(c === "give" ? "pickGive" : "pickGet", { a: a, b: b }) + "</b>";
  if (deal && !editing && !(a && b)) return ""; // nothing chosen yet
  return a + b ? "<b>" + t("picked", { a: a, b: b }) + "</b>" + uneven(pick.give, pick.get) : "";
}

// ---- 换卡单. A saved one is { code, mine: I made it, done: my cards were updated, off: taken back, date,
// from: code of everything that could be chosen, kept so a settled one can still be changed,
// rec: written down after it happened, noted: and the counts were left alone }
function saved(code) { return S.deals.filter(function (p) { return p.code === code; })[0]; }
function dealInfo(p) {
  var d = L.readDeal(p.code, N);
  return { id: d.id, give: p.mine ? d.give : d.get, get: p.mine ? d.get : d.give, me: (p.mine ? d.maker : d.partner) || t("me"), them: (p.mine ? d.partner : d.maker) || t("someone"), open: d.open, d: d };
}
// cards this trade needs that I can no longer give; any at all makes the 换卡单 invalid
function lacking(p) {
  var x = dealInfo(p);
  return p.done || (x.open && choice(x.give.length, x.get.length) === "give") ? [] : p.rec ? x.give.filter(function (i) { return !have(i); }) : noSpare(x.give);
}
function noSpare(l) { return l.filter(function (i) { return !spare(i); }); }
function lackText(l) { // a card I still own can be put up for trade right here, same as ⋯
  return l.map(function (i) {
    return '<div class="note warn lack"><span>' + esc(t(have(i) ? "onlyKept" : "noneLeft", { c: names([i]), n: S.have[i] })) + "</span>" + (have(i) ? '<button class="btn alt" data-use="' + i + '">' + t("useIt") + "</button>" : "") + "</div>";
  }).join("");
}
function names(l) { return l.map(function (i) { return name(CARDS[i]); }).join("、") || "-"; }
function dealLink() { return location.href.split("#")[0] + "#" + deal; }
function startPick(p) { // what is ticked when choosing begins: everything, except the side still to be chosen
  var x = dealInfo(p), c = x.open && choice(x.give.length, x.get.length);
  pick = { give: c === "give" ? [] : x.give.slice(), get: c === "get" ? [] : x.get.slice() };
}
function chooseView(p, x) {
  var f = p.from && L.readDeal(p.from, N), all = { give: x.give, get: x.get };
  if (f) ["give", "get"].forEach(function (k) {
    var more = p.mine ? f[k] : f[k === "give" ? "get" : "give"];
    all[k] = x[k].concat(more.filter(function (i) { return x[k].indexOf(i) < 0; }));
  });
  return '<section class="panel"><div><p class="muted">' + esc(p.date) + "</p><h2>" + esc(p.mine ? x.me + " ⇄ " + x.them : t("from", { a: x.them })) + "</h2></div>" +
    '<div class="two"><div class="stack"><h3>' + t("iGet", { n: all.get.length }) + "</h3>" + mini(all.get, "get") + '</div><div class="stack"><h3>' + t("iGive", { n: all.give.length }) + "</h3>" + mini(all.give, "give") + "</div></div>" +
    lackText(noSpare(all.give)) + '<div id="picked">' + pickedText() + "</div>" +
    '<div class="row"><button class="btn" data-act="settle"' + (noSpare(pick.give).length ? " disabled" : "") + ">" + t("settle") + "</button>" + (x.open ? '<button class="btn alt" data-act="picture">' + t("picture") + '</button><button class="btn alt" data-act="senddeal">' + t("sendCopy") + "</button>" :
      '<button class="btn alt" data-act="stopedit">' + t("cancel") + "</button>") + "</div>" +
    (x.open ? '<button class="quiet" data-act="flip" style="justify-self:start;padding-left:0">' + t("flip") + "</button>" : "") + "</section>";
}
function dealView() {
  var p = saved(deal), x = dealInfo(p);
  if (!p.done && !p.off && (x.open || editing)) return chooseView(p, x);
  var lack = lacking(p), dup = x.get.filter(have);
  var clash = x.give.filter(function (i) {
    var others = S.deals.filter(function (o) { return o !== p && !o.done && !o.off && !dealInfo(o).open && !lacking(o).length && dealInfo(o).give.indexOf(i) >= 0; }).length;
    return others && others >= spare(i);
  });
  return '<section class="panel"><div><p class="muted">' + esc(p.date) + "</p><h2>" + esc(p.mine ? x.me + " ⇄ " + x.them : t("from", { a: x.them })) + "</h2></div>" +
    '<div class="two"><div class="stack"><h3>' + t("iGet", { n: x.get.length }) + "</h3>" + mini(x.get) + '</div><div class="stack"><h3>' + t("iGive", { n: x.give.length }) + "</h3>" + mini(x.give) + "</div></div>" +
    (p.noted ? '<p class="note"><b>✓ ' + t("noted") + '</b></p><div><button class="btn alt" data-act="recedit">' + t("edit") + "</button></div>" : p.done ? '<p class="note"><b>✓ ' + t("applied") + '</b></p><div><button class="btn alt" data-act="takeback">' + t("takeBack") + "</button></div>" :
      p.off ? '<p class="note"><b>' + t("off") + "</b></p>" :
      lack.length ? '<p class="note warn"><b>' + t("invalid") + "</b></p>" + lackText(lack) :
      '<p class="note"><b>✓ ' + t("valid") + "</b></p>" + uneven(x.give, x.get) + (clash.length ? '<p class="note warn">' + esc(t("clash", { c: names(clash) })) + "</p>" : "") + (dup.length ? '<p class="note warn">' + esc(t("already", { c: names(dup) })) + "</p>" : "")) +
    '<div class="row">' + (!p.done && !p.off && !lack.length ? '<button class="btn' + (p.mine ? "" : " alt") + '" data-act="senddeal">' + t("sendCopy") + "</button>" : "") + (p.done || lack.length ? "" : '<button class="btn' + (p.mine || p.off ? " alt" : "") + '" data-act="applydeal">' + t(p.off ? "again" : "apply") + "</button>") + (p.rec && p.off ? '<button class="btn alt" data-act="recedit">' + t("edit") + "</button>" : "") + (p.done || p.off ? "" : '<button class="btn alt" data-act="editdeal">' + t("edit") + "</button>") + "</div>" +
    (p.off || lack.length ? "" : '<div class="row"><button class="btn alt" data-act="picture">' + t("picture") + "</button></div>") +
    (p.done || p.rec ? "" : '<button class="quiet" data-act="flip" style="justify-self:start;padding-left:0">' + t("flip") + "</button>") + "</section>";
}
function openDeal(code) {
  fresh();
  // the same 换卡单 with different cards: the other person chose, or one of us changed it
  var same = !saved(code) && S.deals.filter(function (p) { return idOf(p.code) === idOf(code); })[0];
  if (same && same.done) code = same.code;
  else if (same) { if (!same.from) same.from = same.code; same.code = code; save(); }
  else if (!saved(code)) { S.deals.unshift({ code: code, mine: false, done: S.used.indexOf(idOf(code)) >= 0, date: today() }); S.deals = S.deals.slice(0, 500); save(); }
  tab = "match"; deal = code; fill = null; current = null; linkError = ""; editing = false;
  startPick(saved(code));
  render(); scrollTo(0, 0);
}
function drawDeal() { // a picture both people and the streamer can keep
  var p = saved(deal), d = L.readDeal(p.code, N), a = d.maker || "A", b = d.partner || "B", c = d.open && choice(d.give.length, d.get.length);
  return drawCards(t("deal"), p.date, [[t(c === "give" ? "sideOpen" : "side", { a: a, b: b, n: d.give.length }), d.give], [t(c === "get" ? "sideOpen" : "side", { a: b, b: a, n: d.get.length }), d.get]]);
}
// For people who don't use links: what I can give and what I want, with one person or in general
function offerLists() {
  var mine = L.summary(S), them = current && L.readTrade(current, N), m = them && L.match(mine, them.state);
  function all(v) { return CARDS.map(function (_, i) { return i; }).filter(function (i) { return mine[i] === v; }); }
  return m ? { give: m.give, get: m.get, them: them.nick } : { give: all(2), get: all(1), them: "" };
}
function drawOffer() {
  var o = offerLists(), me = S.nick.trim();
  return drawCards(o.them ? (me || t("me")) + " ⇄ " + o.them : me || t("offerTitle"), today(), [[t("canGive", { n: o.give.length }), o.give, spare, true], [t("want", { n: o.get.length }), o.get, null, true]]);
}
// each side is [heading, cards, the number to show on each card (a function) if any, true to group by rarity, 普卡 first]
function drawCards(title, date, sides) {
  sides = sides.filter(function (s) { return s[1].length; });
  // long lists get smaller cards, so the picture stays a size people can open
  var many = sides.some(function (s) { return s[1].length > 20; }), W = 720, per = many ? 8 : 5, gap = many ? 8 : 16, cw = many ? 76 : 120, ch = Math.round(cw * 1.36), rh = ch + gap;
  var rows = function (l) { return Math.ceil(l.length / per); };
  function groups(s) { // [label, cards]
    if (!s[3]) return [["", s[1]]];
    return ["common", "rare", "top"].map(function (k) {
      return [t(k), s[1].filter(function (i) { return L.TIER[CARDS[i].g] === k; })];
    }).filter(function (x) { return x[1].length; });
  }
  var H = 110 + sides.reduce(function (h, s) { return h + 70 + groups(s).reduce(function (a, x) { return a + (x[0] ? 34 : 0) + rows(x[1]) * rh; }, 0); }, 0);
  return Promise.all(sides.reduce(function (l, s) { return l.concat(s[1]); }, []).map(function (i) {
    return new Promise(function (ok, bad) { var im = new Image(); im.onload = function () { ok([i, im]); }; im.onerror = bad; im.src = pic(CARDS[i]); });
  })).then(function (list) {
    var im = {}, c = document.createElement("canvas"), g, y = 110, f = ' system-ui, "PingFang SC", "Microsoft YaHei", sans-serif';
    list.forEach(function (p) { im[p[0]] = p[1]; });
    c.width = W * 2; c.height = H * 2; g = c.getContext("2d"); g.scale(2, 2);
    g.fillStyle = "#f5fcf8"; g.fillRect(0, 0, W, H); g.fillStyle = "#9af2d1"; g.fillRect(0, 0, W, 84);
    g.fillStyle = "#073130"; g.font = "700 30px" + f; g.fillText(title, 28, 53, W - 180);
    g.font = "18px" + f; g.textAlign = "right"; g.fillText(date, W - 28, 51);
    sides.forEach(function (s) {
      g.textAlign = "left"; g.fillStyle = "#0a4644"; g.font = "700 22px" + f; g.fillText(s[0], 28, y + 28, W - 56);
      y += 48;
      groups(s).forEach(function (x) {
      if (x[0]) {
        g.textAlign = "left"; g.fillStyle = "#107673"; g.font = "700 18px" + f; g.fillText(x[0], 28, y + 18);
        var from = 28 + g.measureText(x[0]).width + 12;
        g.fillStyle = "#73dfd7"; g.fillRect(from, y + 11, W - 28 - from, 2);
        y += 34;
      }
      x[1].forEach(function (i, k) {
        var px = 28 + (k % per) * (cw + gap), py = y + Math.floor(k / per) * rh;
        g.drawImage(im[i], px, py, cw, ch);
        g.textAlign = "center";
        if (s[2]) { // on the card, like 可换
          var bh = many ? 28 : 38;
          g.fillStyle = "rgba(245, 252, 248, .86)"; g.fillRect(px, py + ch - bh, cw, bh);
          g.fillStyle = "#073130"; g.font = "700 " + (many ? 22 : 30) + "px" + f; g.fillText(s[2](i), px + cw / 2, py + ch - (many ? 6 : 8));
        }
      });
      y += rows(x[1]) * rh;
      });
      y += 22;
    });
    return c.toDataURL("image/png");
  });
}
function showPicture(drawn, label, file, extra) {
  drawn.then(function (url) {
    var more = extra ? extra(url) : "";
    bigSheet(label, '<img class="full" src="' + url + '" alt="' + esc(label) + '"><div class="row">' + more + '<a class="btn' + (more ? " alt" : "") + '" download="' + file + '.png" href="' + url + '">' + t("download") + '</a><button class="btn alt" data-act="close">' + t("close") + "</button></div>");
  }).catch(function () { toast(t("noPicture")); });
}
// ---- 帮对方填
function fillList() {
  var mine = L.summary(S);
  return L.search(CARDS, fill.q).map(function (c) { return c.n - 1; }).filter(function (i) {
    return fill.all || fill.state[i] === fill.mode || mine[i] === 3 - fill.mode; // their spares matter if I need them, and the other way round
  });
}
// All cards showing: same rows and sections as the streamer's poster, so circled pictures are easy to find
function fillGrid() {
  var l = fillList(), poster = l.length === N, last = "";
  return l.length ? '<div class="mini pick' + (poster ? " poster" : "") + '">' + l.map(function (i) {
    var c = CARDS[i], k = L.TIER[c.g], line = !poster || c.g === last ? "" : k === L.TIER[last] ? '<div class="line"></div>' : '<h3 class="line">' + t(k) + "</h3>"; // a new poster section starts a new line
    last = c.g;
    return line + '<button class="' + c.g + '" data-fill="' + i + '" aria-pressed="' + (fill.state[i] === fill.mode) + '"><img src="' + pic(c) + '" alt="" loading="lazy">' + (poster ? "" : tag(c)) + "<span>" + esc(name(c)) + "</span></button>";
  }).join("") + "</div>" : '<p class="empty">' + t(fill.q ? "none" : "nobody") + "</p>";
}
function fillCount(m) { return fill.state.filter(function (v) { return v === m; }).length; }
function fillModes() {
  return (fill.rec ? [[1, "recGive"], [2, "recGet"]] : [[2, "fillSpare"], [1, "fillNeed"]]).map(function (m) {
    return '<button data-mode="' + m[0] + '" aria-pressed="' + (fill.mode === m[0]) + '">' + t(m[1]) + " <b>" + fillCount(m[0]) + "</b></button>";
  }).join("");
}
function fillView() {
  return '<div class="stack"><section class="panel"><h2>' + t(fill.rec ? "record" : "fillStart") + "</h2><label>" + t("theirNick") + '<input id="fillnick" maxlength="30" value="' + esc(fill.nick) + '"></label>' + (fill.rec ? "<label>" + t("date") + '<input type="date" id="filldate" value="' + esc(fill.date) + '"></label><label class="tick"><input type="checkbox" id="fillupdate"' + (fill.update ? " checked" : "") + ">" + t("apply") + "</label>" : "") + "</section>" +
    '<div class="tools"><div class="chips modes">' + fillModes() + '</div><input type="search" id="fillq" placeholder="' + t("search") + '" aria-label="' + t("search") + '" value="' + esc(fill.q) + '" autocomplete="off"></div>' +
    '<div class="row" style="justify-content:end"><button class="quiet" data-act="fillall">' + t(!fill.all ? "showAll" : fill.mode === 2 ? "onlyMine" : "onlySpare") + "</button></div>" +
    '<div id="fillgrid">' + fillGrid() + '</div><div class="dock"><button class="btn alt" data-act="fillcancel">' + t("cancel") + '</button><button class="btn" data-act="' + (fill.rec ? "recsave" : "filldone") + '">' + t(fill.rec ? "recSave" : "fillDone") + "</button></div></div>";
}
function startFill(p) { // p = a person already filled in, to correct them
  var r = p && L.readTrade(p.code, N);
  fill = { nick: r ? r.nick : "", state: r ? r.state : zeros(), was: zeros(), mode: 2, all: true, q: "", old: p ? p.code : null };
  tab = "match"; render(); scrollTo(0, 0);
}
// 记录换卡: the same picker for a trade that already happened; 1 = I gave it, 2 = I got it
function startRecord(p) { // p = one already written down, to correct it
  startFill(null);
  fill.rec = true; fill.mode = 1; fill.date = p ? p.date : today(); fill.update = !(p && p.noted);
  if (p) {
    var d = L.readDeal(p.code, N);
    fill.nick = d.partner; fill.old = p.code;
    d.give.forEach(function (i) { fill.state[i] = 1; }); d.get.forEach(function (i) { fill.state[i] = 2; });
  }
  render();
}
function filled(v) { return CARDS.map(function (_, i) { return i; }).filter(function (i) { return fill.state[i] === v; }); }
function notMine(l) { return fill.update ? l.filter(function (i) { return !have(i); }) : []; } // can't have given these
function filledBy(code) { return S.people.filter(function (p) { return p.code === code && p.filled; })[0]; }

function matchView() {
  if (fill) return fillView();
  var them = current && L.readTrade(current, N);
  if (deal && saved(deal)) return '<div class="stack"><div><button class="quiet" data-act="list" style="padding-left:0">‹ ' + t("toList") + "</button></div>" + dealView() + "</div>";
  var h = '<div class="stack">' + (linkError ? '<p class="note warn">' + t(linkError) + "</p>" : "") + (them ? comparison(them) : "");
  h += '<section class="panel" id="pastebox"><h2>' + t("pasteTitle") + '</h2><textarea id="paste" aria-label="' + t("pasteTitle") + '">' + esc(draft.paste) +
    '</textarea><div class="row"><button class="btn" data-act="compare">' + t("compare") + '</button><button class="btn alt" data-act="fillstart">' + t("fillStart") + "</button></div></section>";
  if (!them && kinds(S)) h += '<section class="panel"><h2>' + t("offerTitle") + '</h2><div><button class="btn alt" data-act="offerpic">' + t("picture") + "</button></div></section>";
  h += '<section class="panel"><h2>' + t("deals") + '</h2><div><button class="btn alt" data-act="record">' + t("record") + "</button></div>" + S.deals.map(function (p, k) {
    var x = dealInfo(p);
    return '<div class="row" style="justify-content:space-between;flex-wrap:nowrap"><button class="quiet" data-deal="' + k + '" style="text-align:left;min-width:0">' + esc(x.them) + ' <span class="tag">' + t(p.noted ? "noted" : p.done ? "applied" : p.off ? "off" : lacking(p).length ? "invalid" : x.open ? "choosing" : "waiting") + '</span><br><span class="muted">' + esc(p.date) + " · " + t("picked", { a: x.give.length, b: x.get.length }) +
      '</span></button><button class="quiet" style="flex:none" data-dropdeal="' + k + '">' + t("remove") + "</button></div>";
  }).join("") + "</section>";
  if (S.people.length) h += '<section class="panel"><h2>' + t("saved") + "</h2>" + S.people.map(function (p, k) {
    var r = L.readTrade(p.code, N);
    return '<div class="row" style="justify-content:space-between;flex-wrap:nowrap"><button class="quiet" data-person="' + k + '" style="text-align:left;min-width:0">' + esc(r.nick || t("someone")) +
      '<br><span class="muted">' + esc(p.date) + '</span></button><button class="quiet" style="flex:none" data-drop="' + k + '">' + t("remove") + "</button></div>";
  }).join("") + "</section>";
  return h + "</div>";
}
function today() {
  var d = new Date();
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}
function openTrade(text) {
  var code = L.findCode(text), r = code && L.readTrade(code, N);
  fill = null;
  if (code && L.readDeal(code, N)) { openDeal(code); return; }
  tab = "match"; deal = null;
  pick = { give: [], get: [] }; partner = r ? r.nick : "";
  current = r ? code : null;
  linkError = r ? "" : code && L.readBackup(code, N) ? "isBackup" : "badLink";
  var known = S.people.some(function (p) { return p.code === code; });
  if (r && !known && code !== L.tradeCode(S, S.nick, "")) {
    // a newer link from the same named person replaces their old one
    S.people = S.people.filter(function (p) {
      return !(r.nick && L.readTrade(p.code, N).nick === r.nick);
    });
    S.people.unshift({ code: code, date: today() });
    S.people = S.people.slice(0, 50);
    save();
  }
  render();
  scrollTo(0, 0);
}

// ---- Share & backup
function sendShare(url) {
  var code = backup();
  navigator.share({ files: shareFiles(url), title: mailTitle(), text: mailBody() }).then(function () {
    fresh(); S.backup = code; save(); if ($("#sheet").open) $("#sheet").close(); render();
  }, function (e) {
    if (e.name === "AbortError" || e.name === "InvalidStateError") return; // they closed the menu, or it is already open
    if (e.name === "NotAllowedError" && !$("#sheet").open) { // the picture took too long after the tap, so it needs one more
      showPicture(Promise.resolve(url), mailTitle(), "huanka-" + today(), function () { return '<button class="btn" data-act="sharenow">' + t("send") + "</button>"; });
    } else toast(t("shareFail"));
  });
}
function tradeLink() { return location.href.split("#")[0] + "#" + L.tradeCode(S, S.nick, ""); }
function backup() { return L.backupCode(S, S.nick, ""); }
// which stage a backup is from: the date and how many different cards
function mailTitle() { return t("mailTitle") + " " + today() + "（" + kinds(S) + "/" + N + "）"; }
function mailBody() { return backup() + "\r\n\r\n" + location.href.split("#")[0]; }
function drawMine() { return drawCards(kinds(S) + " / " + N, today(), [[t("owned") + "（" + sum(S.have) + "）", CARDS.map(function (_, i) { return i; }).filter(have), function (i) { return S.have[i]; }]]); }
// The picture and the code as files for the phone's share menu. The code is a file too, because some apps drop the text
function shareFiles(url) {
  var raw = atob(url.split(",")[1]), b = new Uint8Array(raw.length);
  for (var i = 0; i < raw.length; i++) b[i] = raw.charCodeAt(i);
  return [new File([b], "huanka-" + today() + ".png", { type: "image/png" }), new File([mailBody()], "beifen-" + today() + ".txt", { type: "text/plain" })];
}
// The picture is drawn as soon as 分享与备份 opens: phones only open the share menu straight after a tap
var mine = { key: "", url: "", wait: null };
function prepMine() {
  var key = today() + S.have.join();
  if (mine.key !== key || !mine.wait) {
    var m = mine = { key: key, url: "", wait: null };
    m.wait = drawMine().then(function (url) { m.url = url; return url; });
    m.wait.catch(function () { m.wait = null; });
  }
  return mine;
}
function canShare(files) { try { return !!(navigator.share && navigator.canShare && navigator.canShare({ files: files })); } catch (e) { return false; } }
function backState() { return !S.backup ? "never" : S.backup === backup() ? "safe" : "changed"; }
function shareView() {
  if (kinds(S)) setTimeout(prepMine, 0);
  return '<div class="two"><div class="stack"><section class="panel" id="linkbox"><h2>' + t("linkTitle") + "</h2><label>" + t("nick") + '<input id="nick" maxlength="30" value="' + esc(S.nick) + '"></label>' +
    '<textarea id="link" readonly aria-label="' + t("linkTitle") + '">' + esc(tradeLink()) + '</textarea><div><button class="btn" data-act="copylink">' + t("copyLink") + "</button></div>" +
    "</section>" +
    "</div>" +
    '<div class="stack"><section class="panel" id="backbox"><h2>' + t("backTitle") + '</h2><p><span class="tag" id="backstate">' + t(backState()) + '</span></p><textarea id="back" readonly aria-label="' + t("backTitle") + '">' + esc(backup()) +
    '</textarea><div class="row"><button class="btn" data-act="copyback">' + t("copyBack") + "</button>" + (kinds(S) ? '<button class="btn alt" data-act="savepic">' + t("savePic") + '</button><button class="btn alt" data-act="sharepic">' + t("withPic") + "</button>" : "") + "</div></section>" +
    '<section class="panel"><h2>' + t("restTitle") + '</h2><textarea id="restore" aria-label="' + t("restPh") + '" placeholder="' + t("restPh") + '">' + esc(draft.restore) + "</textarea>" +
    (pending ? '<p class="note middle">' + t("restAsk", { a: kinds(S), b: kinds(pending) }) + '</p><div class="row middle"><button class="btn" data-act="replace">' + t("replace") + '</button><button class="btn alt" data-act="cancel">' + t("cancel") + "</button></div>"
      : '<div><button class="btn alt" data-act="restore">' + t("restore") + "</button></div>") + "</section>" +
    (S.old.length ? '<section class="panel"><h2>' + t("oldTitle") + "</h2>" + S.old.map(function (o) {
      return '<div class="row" style="justify-content:space-between"><span>' + when(o.at) + ' <span class="muted">· ' + t("kinds", { n: kinds(o) }) + '</span></span><button class="btn alt" data-old="' + o.at + '">' + t("restore") + "</button></div>";
    }).join("") + "</section>" : "") + "</div></div>";
}
function setAside() { // keep a copy of the cards before they are all replaced
  if (!kinds(S)) return;
  S.old = S.old.filter(function (o) { return o.have + "" !== S.have + "" || o.keep + "" !== S.keep + ""; });
  S.old.unshift({ at: Date.now(), have: S.have.slice(), keep: S.keep.slice() });
  S.old = S.old.slice(0, 10);
}
function when(at) {
  var d = new Date(at);
  return (d.getMonth() + 1) + "月" + d.getDate() + "日 " + String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0");
}
function applyBackup(b) {
  fresh();
  setAside();
  var was = S.have;
  S.have = b.have; S.keep = b.keep; noteAll(was, "restore"); S.nick = b.nick || S.nick; S.backup = backup();
  pending = null; draft.restore = ""; save(); render();
  toast(t("restored"));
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
  applyCols();
  if (tab === "cards" && S.guided && !$("#guide").open) zoomTip();
}
function go(k) { tab = k; query = typed = ""; linkError = ""; pending = null; deal = null; render(); scrollTo(0, 0); }

// ---- 使用说明: walks through the real page, circling one thing at a time
var step = 0, before = null;
function startGuide() {
  before = { deal: deal, tab: tab, rarity: rarity, status: status, cols: cols, y: scrollY };
  deal = null; query = typed = ""; rarity = status = "all"; cols = Math.min(cols, tiny() ? 3 : cols); // so there is always a card to point at
  render();
  showStep(0);
}
function showStep(k) {
  step = k;
  var g = GUIDE[k], d = $("#guide"), last = k === GUIDE.length - 1;
  if (g.tab && g.tab !== tab) { tab = g.tab; render(); }
  document.body.classList.add("guiding"); // keeps the page tabs on screen
  d.innerHTML = '<div class="dim"></div><div class="tip"><p class="muted"><b>' + t(g.tab) + "</b> · " + (k + 1) + " / " + GUIDE.length + "</p><h2>" + g.title + '</h2><div class="row">' +
    (last ? "" : '<button class="quiet" data-act="skip">' + t("skip") + "</button>") + '<span class="gap"></span>' + (k ? '<button class="btn alt" data-act="back">' + t("back") + "</button>" : "") +
    '<button class="btn" data-act="next">' + t(last ? "done" : "next") + "</button></div></div>";
  if (!d.open) d.showModal();
  var at = g.at && $(g.at);
  if (at) at.scrollIntoView({ block: at.offsetHeight > innerHeight * .45 ? "start" : "center" });
  placeGuide();
  d.querySelector('[data-act="next"]').focus({ preventScroll: true });
}
// everything is dimmed except these boxes: the page tab, and the part being explained
function holes(l) {
  return 'path(evenodd, "M0 0H' + innerWidth + "V" + innerHeight + "H0Z" + l.map(function (b) {
    var q = 12, w = b.width - 2 * q, v = Math.max(0, b.height - 2 * q);
    return "M" + (b.left + q) + " " + b.top + "h" + w + "a12 12 0 0 1 12 12v" + v + "a12 12 0 0 1 -12 12h" + -w + "a12 12 0 0 1 -12 -12v" + -v + "a12 12 0 0 1 12 -12Z";
  }).join("") + '")';
}
function placeGuide() {
  var d = $("#guide");
  if (!d.open) return;
  var at = GUIDE[step].at && $(GUIDE[step].at), dim = d.querySelector(".dim"), nav = $("nav [aria-current]").getBoundingClientRect(), tip = d.querySelector(".tip"), h = tip.offsetHeight, w = tip.offsetWidth;
  if (!at) {
    dim.style.clipPath = holes([nav]);
    tip.style.cssText = "left:" + (innerWidth - w) / 2 + "px;top:" + (innerHeight - h) / 2 + "px";
    return;
  }
  var r = at.getBoundingClientRect(), top = Math.max(r.top - 6, nav.bottom + 6), end = Math.min(r.bottom + 6, innerHeight - 4);
  var y = end + 12 + h <= innerHeight - 8 ? end + 12 : top - 12 - h >= nav.bottom + 8 ? top - 12 - h : innerHeight - h - 8;
  dim.style.clipPath = holes([nav, { left: r.left - 6, top: top, width: r.width + 12, height: end - top }]);
  tip.style.cssText = "top:" + y + "px;left:" + Math.max(12, Math.min(r.left + r.width / 2 - w / 2, innerWidth - w - 12)) + "px";
}
addEventListener("resize", function () { applyCols(); placeGuide(); });
addEventListener("scroll", placeGuide, { passive: true });
$("#guide").addEventListener("close", function () { // finished, skipped or Esc: back to where they were
  document.body.classList.remove("guiding");
  S.guided = true; save();
  deal = before.deal; tab = before.tab; rarity = before.rarity; status = before.status; cols = before.cols;
  render(); scrollTo(0, before.y);
});

var acts = {
  guide: function () { startGuide(); },
  next: function () { if (step < GUIDE.length - 1) showStep(step + 1); else $("#guide").close(); },
  back: function () { showStep(step - 1); },
  skip: function () { $("#guide").close(); },
  reset: function () { bigSheet(t("reset"), "<h2>" + t("resetAsk") + '</h2><p class="muted">' + t("resetSafe") + '</p><div class="row"><button class="btn" data-act="wipe">' + t("reset") + '</button><button class="btn alt" data-act="close">' + t("cancel") + "</button></div>"); },
  wipe: function () { // cards only; nicknames, people and 换卡单 stay
    $("#sheet").close();
    alone(function () {
      fresh();
      setAside();
      var was = S.have;
      S.have = zeros(); S.keep = ones(); noteAll(was, "reset"); save(); render();
    });
  },
  close: function () { $("#sheet").close(); },
  compare: function () { var v = $("#paste").value; draft.paste = ""; openTrade(v); },
  fillstart: function () { startFill(null); },
  filledit: function () { startFill(filledBy(current)); },
  fillcancel: function () { var old = fill.old; fill = null; if (old) openTrade(old); else { render(); scrollTo(0, 0); } },
  fillall: function () { fill.all = !fill.all; render(); },
  filldone: function () {
    if (!fillCount(1) && !fillCount(2)) { toast(t("fillNone")); return; }
    var code = L.stateCode(fill.state, fill.nick.trim(), ""), old = fill.old;
    fresh();
    S.people = S.people.filter(function (p) { return p.code !== old && p.code !== code && !(p.filled && fill.nick.trim() && L.readTrade(p.code, N).nick === fill.nick.trim()); });
    S.people.unshift({ code: code, date: today(), filled: true });
    save(); openTrade(code);
  },
  record: function () { startRecord(null); },
  recedit: function () { startRecord(saved(deal)); },
  recsave: function () { // the record, the counts and the history are saved together, or not at all
    alone(function () {
      if (!fill || !fill.rec) return; // tapped twice
      fresh();
      var give = filled(1), get = filled(2), who = fill.nick.trim(), no = notMine(give), was = JSON.stringify(S), a = S.have;
      if (!give.length && !get.length) { toast(t("fillNone")); return; }
      if (no.length) { toast(t("noneLeft", { c: names(no) })); return; }
      var id = L.newId(), old = fill.old, p = { code: L.dealCode(give, get, N, id, S.nick.trim(), who), mine: true, done: true, rec: true, date: fill.date || today() };
      var o = old && saved(old), d = o && o.noted && L.readDeal(old, N);
      if (d) d.give.concat(d.get).forEach(function (i) { // being corrected, so its old history line goes too
        var l = S.log[i] || [], at = l.map(function (x) { return x[1] === x[2] && (x[4] || "") === d.partner; }).indexOf(true);
        if (at >= 0) l.splice(at, 1);
        if (!l.length) delete S.log[i];
      });
      S.deals = S.deals.filter(function (x) { return x.code !== old; });
      S.deals.unshift(p);
      if (fill.update) {
        var r = L.applyDeal(S, give, get, true);
        S.have = r.have; S.keep = r.keep; S.used.push(id); noteAll(a, "deal", who);
      } else {
        p.noted = true;
        give.concat(get).forEach(function (i) { note(i, a[i], a[i], "deal", who); });
      }
      save();
      if (saveFailed) { S = JSON.parse(was); toast(t("notSaved")); return; }
      openDeal(p.code);
    });
  },
  make: function () {
    if (!(pick.give.length + pick.get.length)) { toast(t("pickFirst")); return; }
    var id = L.newId(), open = !!choice(pick.give.length, pick.get.length), code = L.dealCode(pick.give, pick.get, N, id, S.nick, partner, open);
    var m = L.match(L.summary(S), L.readTrade(current, N).state);
    fresh();
    S.deals.unshift({ code: code, from: open ? code : L.dealCode(m.give, m.get, N, id, S.nick, partner, true), mine: true, done: false, date: today() }); save();
    openDeal(code);
  },
  list: function () { deal = null; editing = false; render(); scrollTo(0, 0); },
  editdeal: function () { editing = true; startPick(saved(deal)); render(); },
  stopedit: function () { editing = false; render(); },
  settle: function () { // the cards ticked now become the 换卡单; its number stays the same
    if (!(pick.give.length + pick.get.length)) { toast(t("pickFirst")); return; }
    fresh();
    var p = saved(deal);
    if (!p || p.done || noSpare(pick.give).length) { render(); return; }
    var d = L.readDeal(p.code, N);
    if (!p.from) p.from = p.code;
    p.code = deal = L.dealCode(p.mine ? pick.give : pick.get, p.mine ? pick.get : pick.give, N, d.id, d.maker, d.partner);
    editing = false; save(); render(); scrollTo(0, 0);
  },
  senddeal: function () { copy(t("dealMsg", { a: dealInfo(saved(deal)).me, l: dealLink() }), function () { toast(t("copied")); }); },
  applydeal: function () {
    var code = deal;
    // The check and the update happen as one step: read what is saved now, check every card, then save both
    // lists and the "done" mark in a single write. A second tap, tab or trade can't get in between.
    alone(function () {
      fresh();
      var p = saved(code);
      if (!p) { render(); return; }
      if (p.done) { render(); toast(t("alreadyDone")); return; }
      if (dealInfo(p).open) { render(); return; }
      var x = dealInfo(p), r = L.applyDeal(S, x.give, x.get, p.rec), a = S.have, k = S.keep, off = p.off, log = JSON.stringify(S.log);
      if (r.lack) { render(); toast(t("invalid")); return; }
      S.have = r.have; S.keep = r.keep; p.done = true; p.off = false; S.used.push(x.id); noteAll(a, "deal", p.mine ? x.d.partner : x.d.maker);
      save();
      if (saveFailed) { S.have = a; S.keep = k; S.log = JSON.parse(log); p.done = false; p.off = off; S.used.pop(); render(); toast(t("notSaved")); return; }
      render();
    });
  },
  // The trade fell through after updating: reverse just this one, in one step like the update itself
  takeback: function () {
    var code = deal;
    alone(function () {
      fresh();
      var p = saved(code);
      if (!p || !p.done) { render(); return; }
      var x = dealInfo(p), used = S.used, at = used.indexOf(x.id), later = [];
      S.deals.forEach(function (o) { if (o !== p && o.done && used.indexOf(idOf(o.code)) > at) later = later.concat(dealInfo(o).give); });
      var r = L.undoDeal(S, x.give, x.get, later), a = S.have, log = JSON.stringify(S.log);
      if (r.stuck) { render(); toast(t("stuck", { c: names(r.stuck) })); return; }
      function put(h, done, u) { S.have = h; S.used = u; if (saved(code)) { saved(code).done = done; saved(code).off = !done; } }
      put(r.have, false, used.filter(function (u) { return u !== x.id; })); noteAll(a, "back"); save();
      if (saveFailed) { put(a, true, used); S.log = JSON.parse(log); render(); toast(t("notSaved")); return; }
      render();
    });
  },
  flip: function () { fresh(); var p = saved(deal); p.mine = !p.mine; save(); startPick(p); render(); },
  picture: function () { showPicture(drawDeal(), t("deal"), "huanka-" + saved(deal).date); },
  offerpic: function () { showPicture(drawOffer(), t("offerTitle"), "huanka-" + today()); },
  savepic: function () {
    prepMine().wait.then(function (url) {
      var file = "huanka-" + today();
      if (/MicroMessenger/i.test(navigator.userAgent)) { showPicture(Promise.resolve(url), mailTitle(), file); return; } // WeChat blocks downloads; hold the picture to save it
      var a = document.createElement("a");
      a.href = url; a.download = file + ".png"; document.body.appendChild(a); a.click(); a.remove();
    }).catch(function () { toast(t("noPicture")); });
  },
  sharepic: function () {
    if (!canShare(shareFiles("data:,AAAA"))) { toast(t("noShare")); return; }
    var m = prepMine();
    if (m.url) sendShare(m.url); else m.wait.then(sendShare, function () { toast(t("noPicture")); });
  },
  sharenow: function () { sendShare(mine.url); },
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
  cancel: function () { pending = null; draft.restore = ""; render(); }
};

document.addEventListener("click", function (e) {
  if (e.target === $("#sheet")) { $("#sheet").close(); return; } // tapped outside the open card
  var b = e.target.closest("button");
  if (!b) { // tapping a zoomed-out card zooms in on it
    var small = e.target.closest(".tiny .card");
    if (small) zoom(4, small);
    return;
  }
  var d = b.dataset;
  if (d.tab || d.go) go(d.tab || d.go);
  else if (d.act) acts[d.act]();
  else if (d.add) change(+b.closest(".card").dataset.i, +d.add);
  else if (d.trade) changeTrade(+$("#sheet").dataset.i, +d.trade);
  else if (d.open) sheet(+d.open);
  else if (d.rarity || d.status) {
    if (d.rarity === "all") rarity = status = "all";
    else if (d.rarity) rarity = rarity === d.rarity ? "all" : d.rarity;
    else status = status === d.status ? "all" : d.status;
    query = typed;
    $("#filters").outerHTML = filters(); showGrid();
  }
  else if (d.mode) { fill.mode = +d.mode; render(); }
  else if (d.fill) {
    var n = +d.fill, on = fill.state[n] !== fill.mode, before = on ? fill.state[n] : 0;
    if (fill.rec && on && fill.mode === 1 && notMine([n]).length) { toast(t("noneLeft", { c: names([n]) })); return; }
    fill.state[n] = on ? fill.mode : fill.was[n]; // a card is on one side only; unticking puts it back on the side it came from
    fill.was[n] = before;
    b.setAttribute("aria-pressed", on); $(".modes").innerHTML = fillModes();
  }
  else if (d.pick) {
    var l = pick[d.pick], at = l.indexOf(+d.i);
    if (at < 0) l.push(+d.i); else l.splice(at, 1);
    b.setAttribute("aria-pressed", at < 0); $("#picked").innerHTML = pickedText();
    if ($("[data-act=settle]")) $("[data-act=settle]").disabled = noSpare(pick.give).length > 0;
  }
  else if (d.use) alone(function () { changeTrade(+d.use, 1); });
  else if (d.deal) openDeal(S.deals[+d.deal].code);
  else if (d.dropdeal) {
    var gone = S.deals.splice(+d.dropdeal, 1)[0];
    if (gone.code === deal) deal = null;
    save(); render();
  }
  else if (d.old) alone(function () {
    fresh();
    var o = S.old.filter(function (x) { return x.at === +d.old; })[0];
    if (!o) { render(); return; }
    setAside();
    var was = S.have;
    S.have = o.have.slice(); S.keep = o.keep.slice(); noteAll(was, "restore"); save(); render(); toast(t("restored"));
  });
  else if (d.person) openTrade(S.people[+d.person].code);
  else if (d.drop) {
    if (S.people[+d.drop].code === current) current = null;
    S.people.splice(+d.drop, 1); save(); render();
  }
});
document.addEventListener("click", function (e) { // tapping the search bar always starts a new search
  if (e.target.id === "q") { e.target.value = query = typed = ""; showGrid(); searchUp(); }
  else if (e.target.id === "fillq") { e.target.value = fill.q = ""; $("#fillgrid").innerHTML = fillGrid(); }
});
document.addEventListener("keydown", function (e) { // enter empties the bar but keeps the results (not while picking Chinese characters)
  if (e.key !== "Enter" || e.isComposing || e.keyCode === 229) return;
  if (e.target.id === "q" || e.target.id === "fillq") { e.preventDefault(); e.target.value = ""; if (e.target.id === "q") typed = ""; }
});
// tapping − / + or a card leaves the keyboard open
document.addEventListener("mousedown", function (e) {
  var el = document.activeElement;
  if (el && (el.id === "q" || el.id === "fillq") && e.target.closest(".card button, [data-fill]")) e.preventDefault();
});
document.addEventListener("input", function (e) {
  var id = e.target.id;
  if (id === "q") { query = typed = e.target.value; showGrid(); searchUp(); }
  else if (id === "fillnick") fill.nick = e.target.value;
  else if (id === "filldate") fill.date = e.target.value;
  else if (id === "fillupdate") fill.update = e.target.checked;
  else if (id === "fillq") { fill.q = e.target.value; $("#fillgrid").innerHTML = fillGrid(); }
  else if (id === "paste" || id === "restore") draft[id] = e.target.value;
  else if (id === "mynick") { S.nick = e.target.value; save(); }
  else if (id === "partner") partner = e.target.value;
  else if (id === "nick") {
    S.nick = e.target.value; save();
    $("#link").value = tradeLink(); $("#back").value = backup(); $("#backstate").textContent = t(backState());
  }
});
$("#sheet").addEventListener("close", function () { document.body.appendChild($("#toast")); });
// Pinch on the cards (or Ctrl + scroll on a computer) changes how many fit on a line
var pinch = null;
function apart(e) { return Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY); }
$("#main").addEventListener("touchstart", function (e) {
  if (e.touches.length !== 2 || !$("#grid") || !$("#grid").contains(e.target)) { pinch = null; return; }
  var el = document.elementFromPoint((e.touches[0].clientX + e.touches[1].clientX) / 2, (e.touches[0].clientY + e.touches[1].clientY) / 2);
  pinch = { d: apart(e), cols: cols, el: el && el.closest(".card") };
}, { passive: true });
$("#main").addEventListener("touchmove", function (e) {
  if (!pinch || e.touches.length !== 2) return;
  if (e.cancelable) e.preventDefault();
  zoom(Math.round(pinch.cols * pinch.d / apart(e)), pinch.el);
}, { passive: false });
$("#main").addEventListener("touchend", function () { pinch = null; });
var wheeled = 0;
$("#main").addEventListener("wheel", function (e) {
  if (!e.ctrlKey || !e.target.closest("#grid")) return;
  e.preventDefault();
  wheeled += e.deltaY;
  if (Math.abs(wheeled) >= 40) { zoom(cols + (wheeled > 0 ? 1 : -1), e.target.closest(".card")); wheeled = 0; }
}, { passive: false });
addEventListener("keydown", function (e) { if (e.key === "Tab") document.documentElement.classList.add("keys"); });
addEventListener("pointerdown", function () { document.documentElement.classList.remove("keys"); });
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
