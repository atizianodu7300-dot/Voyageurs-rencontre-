{
const $ = (id) => document.getElementById(id);
const sb = window.supabase.createClient(window.VR_CONFIG.supabaseUrl, window.VR_CONFIG.supabaseKey);

const REGIONS = ["Auvergne-Rhône-Alpes", "Bourgogne-Franche-Comté", "Bretagne", "Centre-Val de Loire", "Corse", "Grand Est",
  "Hauts-de-France", "Île-de-France", "Normandie", "Nouvelle-Aquitaine", "Occitanie", "Pays de la Loire",
  "Provence-Alpes-Côte d'Azur", "Outre-mer", "Belgique", "Suisse", "Espagne", "Autre pays"];
const GENDER = { homme: "Homme", femme: "Femme" };
const SEEK = { homme: "Des hommes", femme: "Des femmes", les_deux: "Les deux" };
const REASONS = { faux_profil: "Faux profil", harcelement: "Harcèlement ou insultes", contenu_choquant: "Photo ou contenu choquant",
  arnaque: "Demande d'argent, arnaque", mineur: "Personne mineure", autre: "Autre raison" };

let user = null, me = null, settings = { paywall_enabled: false }, entering = null, recovering = false;

/* ---------- outils ---------- */
function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
function show(id) { for (const v of ["boot", "v-auth", "v-setup", "v-app"]) $(v).classList.toggle("hide", v !== id); }
function msg(node, text, kind) { node.textContent = text || ""; node.className = "msg" + (kind ? " " + kind : ""); }
let toastT;
function toast(t) { const n = $("toast"); n.textContent = t; n.classList.add("on"); clearTimeout(toastT); toastT = setTimeout(() => n.classList.remove("on"), 2800); }
function fr(err) {
  const m = String((err && (err.message || err.error_description)) || err || "");
  if (/invalid login credentials/i.test(m)) return "E-mail ou mot de passe incorrect.";
  if (/email not confirmed/i.test(m)) return "Confirme d'abord ton e-mail : clique sur le lien reçu par mail.";
  if (/already registered|already exists/i.test(m)) return "Un compte existe déjà avec cet e-mail. Connecte-toi.";
  if (/password.*(at least|characters)/i.test(m)) return "Le mot de passe doit faire au moins 8 caractères.";
  if (/rate limit|too many/i.test(m)) return "Trop d'essais. Patiente quelques minutes puis réessaie.";
  if (/request this after|seconds/i.test(m)) return "Patiente quelques secondes avant de réessayer.";
  if (/error sending/i.test(m)) return "L'e-mail n'a pas pu être envoyé. Réessaie dans quelques minutes.";
  if (/majeures|18 ans/i.test(m)) return "Le site est réservé aux personnes majeures (18 ans et plus).";
  if (/row-level security|violates/i.test(m)) return "Action impossible pour ce profil.";
  if (/failed to fetch|network/i.test(m)) return "Pas de connexion internet. Vérifie ton réseau.";
  return m || "Une erreur est survenue. Réessaie.";
}
async function busy(btn, fn) { btn.disabled = true; try { await fn(); } finally { btn.disabled = false; } }
const validEmail = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);
const redirectUrl = () => location.origin + location.pathname;
function age(bd) {
  const b = new Date(bd + "T12:00:00"), n = new Date();
  let a = n.getFullYear() - b.getFullYear();
  if (n.getMonth() < b.getMonth() || (n.getMonth() === b.getMonth() && n.getDate() < b.getDate())) a--;
  return a;
}
function isoDaysAgoYears(years, extraDays) {
  const d = new Date(); d.setFullYear(d.getFullYear() - years); d.setDate(d.getDate() + (extraDays || 0));
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}
function when(ts) {
  const d = new Date(ts), n = new Date();
  if (d.toDateString() === n.toDateString()) return d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
  const y = new Date(n); y.setDate(n.getDate() - 1);
  if (d.toDateString() === y.toDateString()) return "hier";
  return d.toLocaleDateString("fr-FR", { day: "numeric", month: "short" });
}
function ask(title, text, okLabel, extra) {
  return new Promise((res) => {
    $("dlg-t").textContent = title; $("dlg-p").textContent = text || ""; $("dlg-ok").textContent = okLabel || "Confirmer";
    $("dlg-extra").replaceChildren(...(extra ? [extra] : []));
    $("dlg-no").classList.toggle("hide", okLabel === null);
    if (okLabel === null) $("dlg-ok").textContent = "OK";
    $("dlg").classList.remove("hide");
    const done = (v) => { $("dlg").classList.add("hide"); $("dlg-ok").onclick = $("dlg-no").onclick = null; res(v); };
    $("dlg-ok").onclick = () => done(true); $("dlg-no").onclick = () => done(false);
  });
}
const store = { get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} } };

/* ---------- photos (stockage privé, liens temporaires) ---------- */
const urlCache = new Map();
async function photoUrls(paths) {
  const need = [...new Set(paths.filter((p) => p && !urlCache.has(p)))];
  if (need.length) {
    const { data } = await sb.storage.from("photos").createSignedUrls(need, 3600);
    for (const r of data || []) if (r.signedUrl) urlCache.set(r.path, r.signedUrl);
  }
  return (p) => urlCache.get(p) || null;
}
function avatar(p, url, cls) {
  if (url) { const i = el("img", cls); i.src = url; i.alt = "Photo de " + p.first_name; i.loading = "lazy"; return i; }
  return el("div", cls + " ini", (p.first_name || "?").charAt(0).toUpperCase());
}
async function shrink(file) {
  const src = URL.createObjectURL(file);
  try {
    const img = await new Promise((ok, ko) => { const i = new Image(); i.onload = () => ok(i); i.onerror = ko; i.src = src; });
    const k = Math.min(1, 1200 / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement("canvas"); c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
    c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
    return await new Promise((ok) => c.toBlob(ok, "image/jpeg", 0.85));
  } finally { URL.revokeObjectURL(src); }
}

/* ---------- connexion / inscription ---------- */
function authForm(which) {
  for (const f of ["login", "signup", "forgot", "newpass"]) $("f-" + f).classList.toggle("hide", f !== which);
  $("t-login").setAttribute("aria-selected", which === "login");
  $("t-signup").setAttribute("aria-selected", which === "signup");
  document.querySelector(".seg").classList.toggle("hide", which === "forgot" || which === "newpass");
  msg($("auth-msg"), "");
}
$("t-login").onclick = () => authForm("login");
$("t-signup").onclick = () => authForm("signup");
$("b-forgot").onclick = () => { $("fg-email").value = $("li-email").value; authForm("forgot"); };
$("b-back").onclick = () => authForm("login");

$("f-signup").onsubmit = (e) => {
  e.preventDefault();
  const email = $("su-email").value.trim(), password = $("su-pass").value, birth = $("su-birth").value;
  if (!validEmail(email)) return msg($("auth-msg"), "Cette adresse e-mail n'est pas valide.", "err");
  if (password.length < 8) return msg($("auth-msg"), "Le mot de passe doit faire au moins 8 caractères.", "err");
  if (!birth) return msg($("auth-msg"), "Indique ta date de naissance.", "err");
  if (age(birth) < 18) return msg($("auth-msg"), "Le site est réservé aux personnes majeures (18 ans et plus).", "err");
  if (age(birth) > 99) return msg($("auth-msg"), "Vérifie ta date de naissance.", "err");
  if (!$("su-ok").checked) return msg($("auth-msg"), "Coche la case pour confirmer ton âge et accepter les conditions.", "err");
  busy($("f-signup").querySelector(".btn"), async () => {
    msg($("auth-msg"), "Création du compte…");
    const { data, error } = await sb.auth.signUp({ email, password, options: { data: { birth_date: birth }, emailRedirectTo: redirectUrl() } });
    if (error) return msg($("auth-msg"), fr(error), "err");
    if (!data.session) {
      authForm("login"); $("li-email").value = email;
      msg($("auth-msg"), "Compte créé ! Ouvre l'e-mail reçu et clique sur le lien de confirmation, puis connecte-toi ici.", "ok");
    }
  });
};
$("f-login").onsubmit = (e) => {
  e.preventDefault();
  const email = $("li-email").value.trim(), password = $("li-pass").value;
  if (!validEmail(email) || !password) return msg($("auth-msg"), "Indique ton e-mail et ton mot de passe.", "err");
  busy($("f-login").querySelector(".btn"), async () => {
    msg($("auth-msg"), "Connexion…");
    const { error } = await sb.auth.signInWithPassword({ email, password });
    if (error) msg($("auth-msg"), fr(error), "err");
  });
};
$("f-forgot").onsubmit = (e) => {
  e.preventDefault();
  const email = $("fg-email").value.trim();
  if (!validEmail(email)) return msg($("auth-msg"), "Cette adresse e-mail n'est pas valide.", "err");
  busy($("f-forgot").querySelector(".btn"), async () => {
    const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: redirectUrl() });
    if (error) return msg($("auth-msg"), fr(error), "err");
    msg($("auth-msg"), "Si un compte existe avec cet e-mail, un lien vient de t'être envoyé.", "ok");
  });
};
$("f-newpass").onsubmit = (e) => {
  e.preventDefault();
  const password = $("np-pass").value;
  if (password.length < 8) return msg($("auth-msg"), "Le mot de passe doit faire au moins 8 caractères.", "err");
  busy($("f-newpass").querySelector(".btn"), async () => {
    const { error } = await sb.auth.updateUser({ password });
    if (error) return msg($("auth-msg"), fr(error), "err");
    recovering = false; me = null; toast("Mot de passe modifié");
    const { data } = await sb.auth.getSession(); enter(data.session);
  });
};

/* ---------- session ---------- */
async function enter(session) {
  if (recovering) return;
  if (!session) {
    stopLive(); user = null; me = null; entering = null; show("v-auth");
    if ($("f-signup").classList.contains("hide") && $("f-login").classList.contains("hide")) authForm("login");
    return;
  }
  if (entering === session.user.id) return;
  if (me && user && user.id === session.user.id) return;
  entering = session.user.id; user = session.user; show("boot");
  const [p, s] = await Promise.all([
    sb.from("profiles").select("*").eq("id", user.id).maybeSingle(),
    sb.from("app_settings").select("*").eq("id", 1).maybeSingle()
  ]);
  entering = null;
  if (p.error) { show("v-auth"); authForm("login"); msg($("auth-msg"), "Impossible de charger ton compte : " + fr(p.error), "err"); return; }
  if (s.data) settings = s.data;
  if (!p.data) { buildProfileForm($("f-setup"), { birth_date: (user.user_metadata || {}).birth_date }, true); show("v-setup"); return; }
  me = p.data;
  if (me.is_banned) {
    await ask("Compte suspendu", "Ton compte a été suspendu suite à des signalements. Pour toute contestation, écris à l'adresse indiquée dans les conditions d'utilisation.", null);
    await sb.auth.signOut(); return;
  }
  startApp();
}
sb.auth.onAuthStateChange((event, session) => {
  if (event === "PASSWORD_RECOVERY") { recovering = true; show("v-auth"); authForm("newpass"); return; }
  if (event === "TOKEN_REFRESHED" || event === "USER_UPDATED") return;
  setTimeout(() => enter(session), 0);
});

/* ---------- formulaire de profil (création et modification) ---------- */
function field(form, label, input, id) { const l = el("label", null, label); l.htmlFor = id; input.id = id; form.append(l, input); return input; }
function sel(opts, value) { const s = el("select"); for (const [v, t] of opts) { const o = el("option", null, t); o.value = v; s.append(o); } if (value) s.value = value; return s; }
function buildProfileForm(form, v, isSetup) {
  form.replaceChildren();
  const pre = isSetup ? "s-" : "m-";
  const name = field(form, "Prénom ou surnom *", el("input"), pre + "name"); name.value = v.first_name || ""; name.maxLength = 30; name.autocomplete = "given-name";
  let birth = null;
  if (isSetup) { birth = field(form, "Date de naissance *", el("input"), pre + "birth"); birth.type = "date"; birth.value = v.birth_date || ""; }
  const row = el("div", "row2"); form.append(row);
  const w1 = el("div"), w2 = el("div"); row.append(w1, w2);
  const gender = field(w1, "Je suis *", sel([["", "Choisir…"], ["femme", "Une femme"], ["homme", "Un homme"]], v.gender), pre + "gender");
  const seek = field(w2, "Je cherche *", sel([["", "Choisir…"], ["homme", "Un homme"], ["femme", "Une femme"], ["les_deux", "Les deux"]], v.looking_for), pre + "seek");
  const region = field(form, "Région principale *", sel([["", "Choisir…"], ...REGIONS.map((r) => [r, r])], v.region), pre + "region");
  const city = field(form, "Ville ou secteur (facultatif)", el("input"), pre + "city"); city.value = v.city || ""; city.maxLength = 60; city.placeholder = "Ex : Montpellier, en ce moment";
  const bio = field(form, "Quelques mots sur toi", el("textarea"), pre + "bio"); bio.rows = 5; bio.maxLength = 1000; bio.value = v.bio || "";
  bio.placeholder = "Ce que tu aimes, ce que tu cherches, ta famille, tes valeurs…";
  const btn = el("button", "btn", isSetup ? "Créer mon profil" : "Enregistrer"); btn.type = "submit"; form.append(btn);
  const m = el("div", "msg"); m.setAttribute("role", "status"); form.append(m);
  form.onsubmit = (e) => {
    e.preventDefault();
    const row = { first_name: name.value.trim(), gender: gender.value, looking_for: seek.value, region: region.value,
      city: city.value.trim() || null, bio: bio.value.trim() || null };
    if (row.first_name.length < 2) return msg(m, "Indique ton prénom ou un surnom (2 lettres minimum).", "err");
    if (!row.gender || !row.looking_for) return msg(m, "Dis-nous qui tu es et qui tu cherches.", "err");
    if (!row.region) return msg(m, "Choisis ta région.", "err");
    if (isSetup) {
      if (!birth.value) return msg(m, "Indique ta date de naissance.", "err");
      if (age(birth.value) < 18) return msg(m, "Le site est réservé aux personnes majeures (18 ans et plus).", "err");
      row.birth_date = birth.value; row.id = user.id;
    }
    busy(btn, async () => {
      const r = isSetup ? await sb.from("profiles").insert(row).select().single()
        : await sb.from("profiles").update(row).eq("id", me.id).select().single();
      if (r.error) return msg(m, fr(r.error), "err");
      me = r.data;
      if (isSetup) { toast("Bienvenue " + me.first_name + " ! Ajoute une photo pour être plus visible."); startApp("me"); }
      else { toast("Profil enregistré"); msg(m, ""); }
    });
  };
}

/* ---------- navigation ---------- */
const PAGES = ["discover", "person", "likes", "messages", "chat", "me", "admin"];
const TAB_OF = { person: null, chat: "messages", admin: null };
let returnTo = "discover";
function go(p) {
  if (!PAGES.includes(p)) p = "discover";
  if ((p === "person" || p === "chat") && !go.detail) p = TAB_OF[p] || "discover";
  if (p === "admin" && !me.is_admin) p = "discover";
  go.detail = false;
  if (current === "chat" && p !== "chat") chatWith = null;
  current = p;
  for (const x of PAGES) $("p-" + x).classList.toggle("hide", x !== p);
  const tab = TAB_OF[p] === undefined ? p : TAB_OF[p];
  document.querySelectorAll(".tabs button").forEach((b) => b.dataset.go === tab ? b.setAttribute("aria-current", "page") : b.removeAttribute("aria-current"));
  if (["discover", "likes", "messages", "me", "admin"].includes(p) && location.hash.slice(1) !== p) history.replaceState(null, "", "#" + p);
  if (p !== "person" && p !== "chat") returnTo = p;
  if (p === "discover" && !discoverLoaded) loadDiscover(true);
  if (p === "likes") loadLikes();
  if (p === "messages") loadConversations();
  if (p === "me") renderMe();
  if (p === "admin") loadReports();
  scrollTo(0, 0);
}
let current = "discover";
function goDetail(p) { go.detail = true; go(p); }
document.addEventListener("click", (e) => { const b = e.target.closest("[data-go]"); if (b) go(b.dataset.go); });
addEventListener("hashchange", () => { if (me) go(location.hash.slice(1)); });

function startApp(page) {
  show("v-app");
  $("b-admin").classList.toggle("hide", !me.is_admin);
  filters = store.get("vr_filters_" + me.id, null) || { gender: me.looking_for, min: 18, max: 99, region: "" };
  discoverLoaded = false;
  go(page || location.hash.slice(1) || "discover");
  startLive();
  sb.rpc("touch_last_seen");
}

/* ---------- découvrir ---------- */
let filters, discoverLoaded = false, dPage = 0;
const PAGE_SIZE = 24;
const rsel = $("fl-region");
rsel.replaceChildren(...[["", "Toutes les régions"], ...REGIONS.map((r) => [r, r])].map(([v, t]) => { const o = el("option", null, t); o.value = v; return o; }));
function filterSummary() {
  const g = { femme: "femmes", homme: "hommes", les_deux: "tout le monde" }[filters.gender];
  $("f-sum").textContent = `${g}, ${filters.min}-${filters.max} ans, ${filters.region || "toutes régions"}`;
  $("fl-gender").value = filters.gender; $("fl-min").value = filters.min; $("fl-max").value = filters.max; $("fl-region").value = filters.region;
}
$("fl-apply").onclick = () => {
  let a = parseInt($("fl-min").value, 10) || 18, b = parseInt($("fl-max").value, 10) || 99;
  a = Math.max(18, Math.min(99, a)); b = Math.max(a, Math.min(99, b));
  filters = { gender: $("fl-gender").value, min: a, max: b, region: $("fl-region").value };
  store.set("vr_filters_" + me.id, filters); $("filters").open = false; loadDiscover(true);
};
async function loadDiscover(reset) {
  discoverLoaded = true; filterSummary();
  const grid = $("d-grid");
  if (reset) { dPage = 0; grid.replaceChildren(el("div", "empty", "Chargement…")); }
  let q = sb.from("profiles").select("id, first_name, birth_date, region, city, photos, created_at")
    .neq("id", me.id).eq("is_visible", true).eq("is_banned", false)
    .in("looking_for", [me.gender, "les_deux"])
    .lte("birth_date", isoDaysAgoYears(filters.min)).gt("birth_date", isoDaysAgoYears(filters.max + 1))
    .order("last_seen_at", { ascending: false }).range(dPage * PAGE_SIZE, dPage * PAGE_SIZE + PAGE_SIZE - 1);
  if (filters.gender !== "les_deux") q = q.eq("gender", filters.gender);
  if (filters.region) q = q.eq("region", filters.region);
  const { data, error } = await q;
  if (reset) grid.replaceChildren();
  if (error) { grid.replaceChildren(el("div", "empty msg err", fr(error))); return; }
  const rows = data || [];
  if (reset && !rows.length) {
    grid.append(el("div", "empty", "Aucun profil ne correspond pour l'instant. Élargis tes filtres (âge, région), ou reviens bientôt : de nouveaux membres arrivent chaque jour."));
  }
  await renderCards(grid, rows);
  $("d-more").classList.toggle("hide", rows.length < PAGE_SIZE);
  dPage++;
}
$("d-more").onclick = () => busy($("d-more"), () => loadDiscover(false));
async function renderCards(grid, rows, opts) {
  const url = await photoUrls(rows.map((r) => r.photos && r.photos[0]));
  for (const p of rows) {
    const b = el("button", "pcard"); b.type = "button";
    b.append(avatar(p, url(p.photos && p.photos[0]), ""));
    const cap = el("div", "cap"); cap.append(el("b", null, `${p.first_name}, ${age(p.birth_date)}`), el("span", null, p.city || p.region));
    b.append(cap);
    if (opts && opts.badge && opts.badge(p)) b.append(el("span", "badge new", opts.badge(p)));
    if (Date.now() - new Date(p.created_at) < 7 * 864e5 && !(opts && opts.badge)) b.append(el("span", "badge new", "Nouveau"));
    b.onclick = () => openPerson(p.id);
    grid.append(b);
  }
}

/* ---------- fiche membre ---------- */
let person = null, iLike = false, likesMe = false;
async function openPerson(id) {
  const [p, a, b] = await Promise.all([
    sb.from("profiles").select("id, first_name, birth_date, gender, looking_for, region, city, bio, photos, last_seen_at").eq("id", id).maybeSingle(),
    sb.from("likes").select("from_id").eq("from_id", me.id).eq("to_id", id),
    sb.from("likes").select("from_id").eq("from_id", id).eq("to_id", me.id)
  ]);
  if (p.error || !p.data) { toast("Ce profil n'est plus disponible."); return; }
  person = p.data; iLike = !!(a.data && a.data.length); likesMe = !!(b.data && b.data.length);
  const url = await photoUrls(person.photos || []);
  const g = $("pp-gallery"); g.replaceChildren();
  if (person.photos && person.photos.length) person.photos.forEach((ph) => g.append(avatar(person, url(ph), "")));
  else g.append(avatar(person, null, ""));
  $("pp-name").textContent = `${person.first_name}, ${age(person.birth_date)} ans`;
  const seen = (Date.now() - new Date(person.last_seen_at)) < 10 * 60000 ? "En ligne" : "Vu " + when(person.last_seen_at);
  $("pp-where").textContent = [person.city, person.region].filter(Boolean).join(" · ") + " · " + seen;
  $("pp-bio").textContent = person.bio || "Pas encore de présentation.";
  renderLike();
  goDetail("person");
}
function renderLike() {
  $("pp-like").textContent = iLike ? "♥ Coup de cœur envoyé" : "♥ Coup de cœur";
  $("pp-like").classList.toggle("on", iLike);
  $("pp-match").classList.toggle("hide", !(iLike && likesMe));
}
$("pp-back").onclick = () => go(returnTo);
$("pp-like").onclick = () => busy($("pp-like"), async () => {
  const r = iLike ? await sb.from("likes").delete().eq("from_id", me.id).eq("to_id", person.id)
    : await sb.from("likes").insert({ from_id: me.id, to_id: person.id });
  if (r.error) return toast(fr(r.error));
  iLike = !iLike; renderLike(); $("pp-like").classList.add("pop"); setTimeout(() => $("pp-like").classList.remove("pop"), 400);
  if (iLike && likesMe) toast(`C'est un match avec ${person.first_name} ! Écris-lui.`);
  else if (iLike) toast("Coup de cœur envoyé");
});
$("pp-write").onclick = () => openChat(person.id);
$("pp-block").onclick = async () => {
  if (!(await ask(`Bloquer ${person.first_name} ?`, "Vous ne pourrez plus vous voir ni vous écrire. Tu peux aussi signaler le profil si son comportement pose problème.", "Bloquer"))) return;
  const { error } = await sb.from("blocks").insert({ blocker_id: me.id, blocked_id: person.id });
  if (error && !/duplicate/i.test(error.message)) return toast(fr(error));
  toast(person.first_name + " est bloqué(e)"); discoverLoaded = false; go(returnTo);
};
$("pp-report").onclick = async () => {
  const box = el("div");
  const s = sel([["", "Choisir une raison…"], ...Object.entries(REASONS)], ""); s.id = "rp-reason";
  const l1 = el("label", null, "Raison"); l1.htmlFor = s.id;
  const t = el("textarea"); t.id = "rp-details"; t.rows = 3; t.maxLength = 1000; t.placeholder = "Explique en quelques mots (facultatif)";
  const l2 = el("label", null, "Détails"); l2.htmlFor = t.id;
  const bl = el("label", "check"); const cb = el("input"); cb.type = "checkbox"; cb.checked = true; bl.append(cb, document.createTextNode(" Bloquer aussi ce membre"));
  box.append(l1, s, l2, t, bl);
  for (;;) {
    if (!(await ask("Signaler " + person.first_name, "Ton signalement est anonyme et sera examiné rapidement.", "Envoyer le signalement", box))) return;
    if (s.value) break;
    toast("Choisis une raison");
  }
  const { error } = await sb.from("reports").insert({ reporter_id: me.id, reported_id: person.id, reason: s.value, details: t.value.trim() || null });
  if (error) return toast(fr(error));
  if (cb.checked) await sb.from("blocks").insert({ blocker_id: me.id, blocked_id: person.id });
  toast("Merci, ton signalement a été envoyé"); if (cb.checked) { discoverLoaded = false; go(returnTo); }
};

/* ---------- coups de cœur ---------- */
let likesTab = "in";
$("lk-tabs").onclick = (e) => {
  const b = e.target.closest("button[data-f]"); if (!b) return;
  likesTab = b.dataset.f; $("lk-tabs").querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", x === b)); loadLikes();
};
async function loadLikes() {
  const grid = $("lk-grid"); grid.replaceChildren(el("div", "empty", "Chargement…"));
  const [inc, out] = await Promise.all([
    sb.from("likes").select("from_id, created_at").eq("to_id", me.id).order("created_at", { ascending: false }),
    sb.from("likes").select("to_id, created_at").eq("from_id", me.id).order("created_at", { ascending: false })
  ]);
  if (inc.error || out.error) { grid.replaceChildren(el("div", "empty msg err", fr(inc.error || out.error))); return; }
  const outSet = new Set(out.data.map((x) => x.to_id)), inSet = new Set(inc.data.map((x) => x.from_id));
  if (likesTab === "in") { store.set("vr_likes_seen_" + me.id, Date.now()); $("likes-dot").classList.add("hide"); }
  const ids = likesTab === "in" ? inc.data.map((x) => x.from_id) : out.data.map((x) => x.to_id);
  grid.replaceChildren();
  if (!ids.length) {
    grid.append(el("div", "empty", likesTab === "in" ? "Personne pour l'instant. Une belle photo et une présentation sincère attirent les coups de cœur."
      : "Tu n'as encore envoyé aucun coup de cœur. Va dans Découvrir et appuie sur ♥ sur les profils qui te plaisent."));
    return;
  }
  const { data, error } = await sb.from("profiles").select("id, first_name, birth_date, region, city, photos, created_at").in("id", ids);
  if (error) { grid.append(el("div", "empty msg err", fr(error))); return; }
  const order = new Map(ids.map((id, i) => [id, i]));
  const rows = (data || []).sort((a, b) => order.get(a.id) - order.get(b.id));
  if (!rows.length) { grid.append(el("div", "empty", "Ces profils ne sont plus disponibles.")); return; }
  await renderCards(grid, rows, { badge: (p) => (likesTab === "in" ? outSet.has(p.id) : inSet.has(p.id)) ? "Match ♥" : "" });
}

/* ---------- messages ---------- */
async function loadConversations() {
  const ul = $("cv-list"); ul.replaceChildren(el("li", "empty", "Chargement…"));
  const { data, error } = await sb.rpc("my_conversations");
  if (error) { ul.replaceChildren(el("li", "empty msg err", fr(error))); return; }
  const rows = data || []; ul.replaceChildren(); setUnread(rows.reduce((s, r) => s + r.unread, 0));
  if (!rows.length) { ul.append(el("li", "empty", "Aucune conversation. Ouvre un profil qui te plaît et appuie sur « Écrire ».")); return; }
  const url = await photoUrls(rows.map((r) => r.photo));
  for (const r of rows) {
    const li = el("li"), b = el("button", "cv" + (r.unread ? " unread" : "")); b.type = "button";
    const mid = el("div"); mid.append(el("span", "t", r.first_name), el("span", "s", (r.last_from_me ? "Toi : " : "") + r.last_body));
    const right = el("div", "r"); right.append(el("div", null, when(r.last_at)));
    if (r.unread) right.append(el("span", "num", String(r.unread)));
    b.append(avatar({ first_name: r.first_name }, url(r.photo), "av"), mid, right);
    b.onclick = () => openChat(r.other_id);
    li.append(b); ul.append(li);
  }
}
function setUnread(n) { $("msg-count").textContent = n > 9 ? "9+" : String(n); $("msg-count").classList.toggle("hide", !n); }
async function refreshBadges() {
  if (!me) return;
  const [u, l] = await Promise.all([
    sb.from("messages").select("id", { count: "exact", head: true }).eq("recipient_id", me.id).is("read_at", null),
    sb.from("likes").select("from_id", { count: "exact", head: true }).eq("to_id", me.id).gt("created_at", new Date(store.get("vr_likes_seen_" + me.id, 0)).toISOString())
  ]);
  if (!u.error) setUnread(u.count || 0);
  if (!l.error) $("likes-dot").classList.toggle("hide", !(l.count > 0) || current === "likes");
  if (me.is_admin) {
    const r = await sb.from("reports").select("id", { count: "exact", head: true }).eq("status", "ouvert");
    $("admin-dot").classList.toggle("hide", !(r.count > 0));
  }
}

let chatWith = null, chatProfile = null, lastDay = "";
async function openChat(otherId) {
  const p = await sb.from("profiles").select("id, first_name, birth_date, photos").eq("id", otherId).maybeSingle();
  if (p.error || !p.data) { toast("Ce profil n'est plus disponible."); return; }
  chatWith = otherId; chatProfile = p.data;
  const url = await photoUrls(chatProfile.photos || []);
  const ph = url(chatProfile.photos && chatProfile.photos[0]);
  $("ch-photo").src = ph || "icon-192.png"; $("ch-photo").alt = "";
  $("ch-name").textContent = chatProfile.first_name;
  $("ch-list").replaceChildren(el("div", "day", "Chargement…"));
  goDetail("chat");
  const { data, error } = await sb.from("messages").select("*")
    .or(`and(sender_id.eq.${me.id},recipient_id.eq.${otherId}),and(sender_id.eq.${otherId},recipient_id.eq.${me.id})`)
    .order("created_at", { ascending: true }).limit(300);
  $("ch-list").replaceChildren(); lastDay = "";
  if (error) { $("ch-list").append(el("div", "day msg err", fr(error))); return; }
  if (!data.length) $("ch-list").append(el("div", "day", `Dis bonjour à ${chatProfile.first_name} ! Un message sincère et respectueux fait toujours bonne impression.`));
  data.forEach(addBubble);
  scrollTo(0, document.body.scrollHeight);
  await sb.rpc("mark_read", { other: otherId }); refreshBadges();
}
$("ch-who").onclick = () => chatWith && openPerson(chatWith);
function addBubble(m) {
  const box = $("ch-list"), d = new Date(m.created_at).toDateString();
  if (box.firstChild && box.firstChild.classList.contains("day") && !box.querySelector(".bub") && /Dis bonjour/.test(box.firstChild.textContent)) box.replaceChildren();
  if (d !== lastDay) { lastDay = d; box.append(el("div", "day", new Date(m.created_at).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" }))); }
  const b = el("div", "bub " + (m.sender_id === me.id ? "me" : "them"), m.body);
  b.append(el("small", null, new Date(m.created_at).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })));
  box.append(b);
}
const input = $("ch-input");
input.addEventListener("input", () => { input.style.height = "auto"; input.style.height = Math.min(140, input.scrollHeight) + "px"; });
$("f-chat").onsubmit = (e) => {
  e.preventDefault();
  const body = input.value.trim(); if (!body || !chatWith) return;
  busy($("f-chat").querySelector(".send"), async () => {
    const { data, error } = await sb.from("messages").insert({ sender_id: me.id, recipient_id: chatWith, body }).select().single();
    if (error) {
      const can = await sb.rpc("can_message", { other: chatWith });
      if (can.data === false) return ask("Abonnement nécessaire", "Pour écrire en premier à un membre, il faut l'abonnement. Tu peux toujours répondre gratuitement aux messages reçus. L'abonnement arrive très bientôt.", null);
      return toast(/violates|security/i.test(error.message) ? "Tu ne peux pas écrire à ce membre." : fr(error));
    }
    input.value = ""; input.style.height = "auto"; addBubble(data); scrollTo(0, document.body.scrollHeight);
  });
};
input.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey && matchMedia("(pointer:fine)").matches) { e.preventDefault(); $("f-chat").requestSubmit(); } });

/* ---------- temps réel ---------- */
let channel = null, poll = null;
function startLive() {
  stopLive();
  channel = sb.channel("inbox-" + me.id).on("postgres_changes",
    { event: "INSERT", schema: "public", table: "messages", filter: `recipient_id=eq.${me.id}` }, async (payload) => {
      const m = payload.new;
      if (current === "chat" && chatWith === m.sender_id) { addBubble(m); scrollTo(0, document.body.scrollHeight); await sb.rpc("mark_read", { other: m.sender_id }); }
      else toast("Nouveau message");
      if (current === "messages") loadConversations(); else refreshBadges();
    }).subscribe();
  refreshBadges();
  poll = setInterval(() => { if (!document.hidden) refreshBadges(); }, 30000);
}
function stopLive() { if (channel) sb.removeChannel(channel); channel = null; clearInterval(poll); }
document.addEventListener("visibilitychange", () => { if (!document.hidden && me) { refreshBadges(); sb.rpc("touch_last_seen"); } });

/* ---------- mon profil ---------- */
async function renderMe() {
  buildProfileForm($("f-me"), me, false);
  $("me-visible").checked = me.is_visible;
  $("me-email").textContent = user.email;
  const prem = me.premium_until && new Date(me.premium_until) > new Date();
  $("me-plan").textContent = prem ? "Abonnement actif jusqu'au " + new Date(me.premium_until).toLocaleDateString("fr-FR") + "."
    : settings.paywall_enabled ? "Compte gratuit : tu peux découvrir les profils, envoyer des coups de cœur et répondre aux messages reçus."
    : "Période de lancement : toutes les fonctions sont gratuites, messagerie comprise.";
  renderPhotos();
}
async function renderPhotos() {
  const box = $("me-photos"); box.replaceChildren();
  const url = await photoUrls(me.photos);
  me.photos.forEach((p, i) => {
    const d = el("div", "ph"); const im = el("img"); im.src = url(p) || ""; im.alt = "Ta photo " + (i + 1); d.append(im);
    if (i === 0) d.append(el("span", "badge main", "Principale"));
    else { const mk = el("button", null, "★"); mk.type = "button"; mk.style.right = "40px"; mk.setAttribute("aria-label", "Mettre en photo principale"); mk.onclick = () => setPhotos([p, ...me.photos.filter((x) => x !== p)]); d.append(mk); }
    const x = el("button", null, "×"); x.type = "button"; x.setAttribute("aria-label", "Supprimer cette photo");
    x.onclick = async () => {
      if (!(await ask("Supprimer cette photo ?", "", "Supprimer"))) return;
      await setPhotos(me.photos.filter((y) => y !== p));
      await sb.storage.from("photos").remove([p]);
    };
    d.append(x); box.append(d);
  });
  if (me.photos.length < 4) {
    const add = el("button", "ph add", "+"); add.type = "button"; add.setAttribute("aria-label", "Ajouter une photo");
    add.onclick = () => $("me-file").click(); box.append(add);
  }
}
async function setPhotos(list) {
  const { data, error } = await sb.from("profiles").update({ photos: list }).eq("id", me.id).select().single();
  if (error) return msg($("me-pmsg"), fr(error), "err");
  me = data; renderPhotos();
}
$("me-file").onchange = async () => {
  const f = $("me-file").files[0]; $("me-file").value = ""; if (!f) return;
  if (!/^image\//.test(f.type)) return msg($("me-pmsg"), "Choisis une image.", "err");
  msg($("me-pmsg"), "Envoi de la photo…");
  try {
    const blob = await shrink(f);
    const path = `${me.id}/${Date.now()}.jpg`;
    const up = await sb.storage.from("photos").upload(path, blob, { contentType: "image/jpeg" });
    if (up.error) throw up.error;
    await setPhotos([...me.photos, path]);
    msg($("me-pmsg"), "Photo ajoutée.", "ok");
  } catch (e) { msg($("me-pmsg"), "La photo n'a pas pu être envoyée : " + fr(e), "err"); }
};
$("me-visible").onchange = async () => {
  const v = $("me-visible").checked;
  const { data, error } = await sb.from("profiles").update({ is_visible: v }).eq("id", me.id).select().single();
  if (error) { $("me-visible").checked = !v; return toast(fr(error)); }
  me = data; toast(v ? "Ton profil est visible" : "Ton profil est masqué");
};
$("b-logout").onclick = async () => { await sb.auth.signOut(); location.hash = ""; };
$("b-delete").onclick = async () => {
  if (!(await ask("Supprimer ton compte ?", "Ton profil, tes photos, tes coups de cœur et tes messages seront définitivement effacés. Cette action est irréversible.", "Supprimer définitivement"))) return;
  if (me.photos.length) await sb.storage.from("photos").remove(me.photos);
  const { error } = await sb.rpc("delete_my_account");
  if (error) return toast(fr(error));
  await sb.auth.signOut(); toast("Ton compte a été supprimé");
};

/* ---------- administration ---------- */
let adTab = "ouvert";
$("b-admin").onclick = () => go("admin");
$("ad-tabs").onclick = (e) => {
  const b = e.target.closest("button[data-f]"); if (!b) return;
  adTab = b.dataset.f; $("ad-tabs").querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", x === b)); loadReports();
};
async function loadReports() {
  const ul = $("ad-list"); ul.replaceChildren(el("li", "empty", "Chargement…"));
  const { data, error } = await sb.from("reports").select("*").eq("status", adTab).order("created_at", { ascending: false }).limit(100);
  if (error) { ul.replaceChildren(el("li", "empty msg err", fr(error))); return; }
  ul.replaceChildren();
  if (!data.length) { ul.append(el("li", "empty", adTab === "ouvert" ? "Aucun signalement à traiter." : "Aucun signalement traité.")); return; }
  const ids = [...new Set(data.flatMap((r) => [r.reporter_id, r.reported_id]))];
  const pr = await sb.from("profiles").select("id, first_name, is_banned").in("id", ids);
  const P = new Map((pr.data || []).map((p) => [p.id, p]));
  for (const r of data) {
    const target = P.get(r.reported_id) || { first_name: "Compte supprimé" };
    const li = el("li", "rep");
    li.append(el("b", null, `${target.first_name}${target.is_banned ? " (suspendu)" : ""} · ${REASONS[r.reason]}`),
      el("p", "muted small", `Signalé par ${(P.get(r.reporter_id) || { first_name: "?" }).first_name}, ${when(r.created_at)}`));
    if (r.details) li.append(el("p", null, r.details));
    const acts = el("div", "acts");
    const see = el("button", "btn ghost", "Voir le profil"); see.type = "button"; see.onclick = () => openPerson(r.reported_id);
    const ban = el("button", "btn", target.is_banned ? "Réactiver" : "Suspendre"); ban.type = "button";
    ban.onclick = async () => {
      const banned = !target.is_banned;
      if (!(await ask(banned ? `Suspendre ${target.first_name} ?` : `Réactiver ${target.first_name} ?`, banned ? "Son profil disparaît du site et la personne ne peut plus se connecter." : "", banned ? "Suspendre" : "Réactiver"))) return;
      const { error: e2 } = await sb.rpc("admin_set_ban", { target: r.reported_id, banned });
      if (e2) return toast(fr(e2));
      toast(banned ? "Compte suspendu" : "Compte réactivé"); loadReports();
    };
    const done = el("button", "btn ghost", r.status === "ouvert" ? "Classer" : "Rouvrir"); done.type = "button";
    done.onclick = async () => {
      const { error: e3 } = await sb.from("reports").update({ status: r.status === "ouvert" ? "traite" : "ouvert" }).eq("id", r.id);
      if (e3) return toast(fr(e3)); loadReports(); refreshBadges();
    };
    if (target.id) acts.append(see, ban);
    acts.append(done); li.append(acts); ul.append(li);
  }
}
}
