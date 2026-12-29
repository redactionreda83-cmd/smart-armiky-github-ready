// ===== Module Planification Globale de Production : affichage, base de données, exports =====
// Calculs : js/pgp-calcul.js — prévisions : js/previsions.js — lecture Excel : js/import-demandes.js
const P = Previsions, I = ImportDemandes;
const $ = (id) => document.getElementById(id);
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const COURT = ["Janv.", "Févr.", "Mars", "Avr.", "Mai", "Juin", "Juil.", "Août", "Sept.", "Oct.", "Nov.", "Déc."];
const ONGLETS = ["demande", "parametres", "strategies", "comparaison", "scenarios"];
const REFS = ["AR-001", "AR-002", "AR-003"];                       // produits proposés par défaut
const STRAT = { nivellement: { nom: "Nivellement", c: "#2F5FB3" }, synchrone: { nom: "Synchrone", c: "#D98200" }, mixte: { nom: "Mixte", c: "#1F9D78" } };
const CLES = Object.keys(STRAT);
const COUTS = { production: ["Coût de production", "#257de0"], stockage: ["Coût de stockage", "#f47230"], recrutement: ["Coût de recrutement", "#00b894"], licenciement: ["Coût de licenciement", "#f2a600"],
  heuresSup: ["Coût des heures supplémentaires", "#ee7fac"], sousTraitance: ["Coût de sous-traitance", "#008a17"], rupture: ["Coût de rupture", "#6a4ce2"], changement: ["Coût de changement de série", "#ec4647"] };

// ---------- Paramètres : [clé, libellé, unité, aide, options] ----------
const RESSOURCES = [
  ["operateurs", "Opérateurs par équipe *", "opérateurs", "", { min: 0, entier: true }],
  ["equipes", "Nombre d'équipes *", "équipes", "", { min: 1, entier: true }],
  ["heuresJour", "Temps de travail journalier *", "h/opérateur", "", { min: 0.5, max: 24 }],
  ["effectifMax", "Effectif maximum possible", "opérateurs", "Toutes équipes. Vide = pas de limite.", { min: 0, entier: true, option: true }],
  ["hsMax", "Heures supplémentaires maximum *", "h/opérateur/mois", "0 = pas d'heures supplémentaires.", { min: 0 }],
];
const COUTS_G = [
  ["cRecrutement", "Coût de recrutement *", "DH/opérateur", "", { min: 0 }],
  ["cLicenciement", "Coût de licenciement *", "DH/opérateur", "", { min: 0 }],
  ["cHeureSup", "Coût des heures supplémentaires *", "DH/heure", "S'ajoute au coût de production unitaire.", { min: 0 }],
  ["cChangement", "Coût de changement de série *", "DH/changement", "0 si non applicable.", { min: 0 }],
];
const REGLES = [
  ["variation", "Variation de production permise (mixte)", "%", "Écart maximal autour de la production de base.", { min: 0, max: 100 }],
  ["serviceMin", "Satisfaction minimale de la demande", "%", "En dessous, la stratégie n'est pas réalisable.", { min: 0, max: 100 }],
];
const PAR_PRODUIT = [
  ["temps", "Temps de fabrication *", "min/unité", "", { min: 0.0001 }],
  ["capaciteMax", "Capacité maximale", "unités/mois", "", { min: 0, option: true }],
  ["stockInitial", "Stock initial *", "unités", "", { min: 0, entier: true }],
  ["stockSecurite", "Stock de sécurité *", "unités", "", { min: 0, entier: true }],
  ["cProduction", "Coût de production *", "DH/unité", "", { min: 0 }],
  ["cStockage", "Coût de stockage *", "DH/unité/mois", "", { min: 0 }],
  ["cRupture", "Coût de rupture *", "DH/unité", "", { min: 0 }],
  ["cSousTraitance", "Coût de sous-traitance *", "DH/unité", "", { min: 0 }],
  ["stMax", "Sous-traitance maximum", "unités/mois", "", { min: 0, option: true }],
];
const REGLES_DEFAUT = { variation: 10, serviceMin: 100, modeNivellement: "moyenne" };

const etat = { articles: [], previsions: [], demandes: [], scenarios: [], annee: null, onglet: "demande", canEdit: false, coef: 0,
  sel: [], dem: {}, g: { jours: Array(12).fill(null), ...REGLES_DEFAUT }, prod: {}, hyp: new Set(), vue: "nivellement", vueProduit: "tous", heures: "nivellement" };
let charts = {}, res = null, imp = null;

// ---------- Formats ----------
const nf = (v, d = 0) => (v === null || v === undefined || !Number.isFinite(v) ? "–" : v.toLocaleString("fr-FR", { maximumFractionDigits: d }));
const dh = (v) => nf(v, 0) + " DH";
const pc = (v) => (v === null || v === undefined || !Number.isFinite(v) ? "–" : (Math.floor(v * 10 + 1e-6) / 10).toLocaleString("fr-FR", { maximumFractionDigits: 1 }) + " %"); // arrondi vers le bas : 99,97 % n'affiche pas 100 %
const art = (id) => etat.articles.find((a) => a.id === id);
const biblio = (ok) => { if (!ok) alerte("La bibliothèque nécessaire n'a pas pu être chargée. Vérifiez la connexion Internet puis rechargez la page."); return !!ok; };
const messageErreur = (e) => (e.code === "42501" ? "Votre rôle ne permet pas cette modification." : e.message);
function alerte(t, type) { $("alert").textContent = t || ""; $("alert").className = "alert" + (type ? " success" : ""); $("alert").hidden = !t; }

// ---------- Base de données ----------
async function toutLire(table, tris) {
  const out = [];
  for (let de = 0; ; de += 1000) {
    let r = sb.from(table).select("*");
    tris.forEach(([c, asc]) => { r = r.order(c, { ascending: asc }); });
    const { data, error } = await r.range(de, de + 999);
    if (error) throw Object.assign(error, { table });
    out.push(...data);
    if (data.length < 1000) return out;
  }
}
const lireScenarios = () => toutLire("pgp_scenarios", [["created_at", false], ["id", false]]);
async function charger() {
  try {
    const [a, p, d, s] = await Promise.all([toutLire("articles", [["reference", true], ["id", true]]), toutLire("previsions", [["created_at", false], ["id", false]]),
      toutLire("demandes_historique", [["article_id", true], ["annee", true], ["mois", true]]), lireScenarios()]);
    etat.articles = a.filter((x) => x.type === "produit"); etat.previsions = p; etat.demandes = d; etat.scenarios = s;
    return true;
  } catch (e) {
    console.error(e);
    alerte(["42P01", "PGRST205"].includes(e.code)
      ? `La table ${e.table} n'existe pas encore : exécutez ${e.table === "pgp_scenarios" ? "008_planification_globale.sql" : "007_approvisionnement.sql"} dans Supabase.`
      : "Impossible de charger les données : " + e.message);
    return false;
  }
}

// ---------- Demande : prévision enregistrée, sinon calcul à partir de l'historique ----------
function demandeSysteme(id) {
  const hist = etat.demandes.filter((d) => d.article_id === id);
  const p = etat.previsions.find((x) => x.article_id === id && x.annee === etat.annee);
  if (p) {
    const change = hist.some((d) => new Date(d.updated_at) > new Date(p.created_at));
    return { q: p.lignes.map((l) => Math.round(l.prevision)), source: `Prévision enregistrée le ${new Date(p.created_at).toLocaleDateString("fr-FR")}` + (change ? ". Attention : l'historique a changé depuis" : "") };
  }
  const pr = hist.length ? P.prevoir(hist, etat.annee, 0) : null;
  if (pr && !pr.erreur) return { q: pr.lignes.map((l) => Math.round(l.prevision)), source: "Calculée à partir de l'historique, non enregistrée" };
  return { q: Array(12).fill(null), source: "Aucune prévision : saisir ou importer" };
}
function synchroniser(ids) { ids.forEach((id) => { etat.dem[id] = demandeSysteme(id); }); }
const demandeAjustee = (id) => etat.dem[id].q.map((v) => (v === null ? null : Math.max(0, Math.round(v * (1 + etat.coef / 100)))));

function produitsParDefaut() {
  const par = REFS.map((r) => etat.articles.find((a) => a.reference.trim().toUpperCase() === r)).filter(Boolean);
  if (par.length) return par.map((a) => a.id);
  return etat.articles.filter((a) => etat.previsions.some((p) => p.article_id === a.id) || etat.demandes.some((d) => d.article_id === a.id)).slice(0, 3).map((a) => a.id);
}
function ajouterProduit(id) {
  if (!etat.sel.includes(id)) etat.sel.push(id);
  if (!etat.prod[id]) etat.prod[id] = Object.fromEntries(PAR_PRODUIT.map(([k]) => [k, null]));
  if (!etat.dem[id]) synchroniser([id]);
}

// ---------- Calcul ----------
function champs() { // [clé, valeur, définition, libellé complet]
  const l = [...RESSOURCES, ...COUTS_G, ...REGLES].map((d) => ["g." + d[0], etat.g[d[0]] ?? null, d, d[1]]);
  etat.g.jours.forEach((v, i) => l.push(["j." + i, v, ["jours", "", "", "", { min: 0, max: 31 }], "Jours ouvrables de " + P.MOIS[i].toLowerCase()]));
  etat.sel.forEach((id) => PAR_PRODUIT.forEach((d) => l.push([`p.${id}.${d[0]}`, etat.prod[id][d[0]], d, `${d[1]} (${art(id).reference})`])));
  return l;
}
const invalide = (v, o) => (v === null ? !o.option : v < o.min || v > (o.max ?? Infinity) || (o.entier && !Number.isInteger(v)));
function calculer() {
  const manque = [];
  if (!etat.sel.length) manque.push("au moins un produit");
  etat.sel.forEach((id) => { if (etat.dem[id].q.some((v) => v === null)) manque.push("Demande de " + art(id).reference); });
  const jours = [];
  champs().forEach(([k, v, d, lib]) => { if (!invalide(v, d[4])) return; if (k[0] === "j") jours.push(k); else manque.push(lib.replace(" *", "")); });
  if (jours.length) manque.push("Jours ouvrables");
  if (!manque.length && etat.g.jours.every((j) => !j)) manque.push("Jours ouvrables (tous à 0)");
  if (!manque.length && etat.g.effectifMax !== null && etat.g.effectifMax < etat.g.operateurs * etat.g.equipes) manque.push("Effectif maximum : il est inférieur à l'effectif actuel");
  if (manque.length) { res = { manque }; return; }
  try {
    res = PGP.calculer({ ...etat.g, produits: etat.sel.map((id) => ({ id, reference: art(id).reference, designation: art(id).designation, demande: demandeAjustee(id), ...etat.prod[id] })) });
    if (!res.mixte) res = { manque: ["le calcul de la stratégie mixte n'a pas abouti avec ces valeurs"] };
  } catch (e) { console.error(e); res = { manque: ["erreur de calcul : " + e.message] }; }
}
const pret = () => res && !res.manque;

function bandeau() {
  if (!pret()) {
    const m = res.manque;
    $("bandeau").innerHTML = `<div class="manque"><strong style="font-size:14px">À compléter pour lancer le calcul</strong>${esc(m.slice(0, 6).join(" · "))}${m.length > 6 ? ` · et ${m.length - 6} autre(s)` : ""}</div>`;
    return;
  }
  $("bandeau").innerHTML = CLES.map((k) => `<div class="${k === res.recommandee ? "choisie" : ""}"><i class="pastille" style="background:${STRAT[k].c}"></i>${STRAT[k].nom}${k === res.recommandee ? " (recommandée)" : ""}<strong>${dh(res[k].total)}</strong>${
    res[k].realisable ? '<span class="oui">Réalisable</span>' : '<span class="non">Non réalisable</span>'} · satisfaction ${pc(res[k].satisfaction)}</div>`).join("");
}

// ---------- Onglets ----------
function ouvrir(o) {
  etat.onglet = ONGLETS.includes(o) ? o : "demande";
  document.querySelectorAll(".tabs button").forEach((b) => { const x = b.dataset.tab === etat.onglet; b.setAttribute("aria-selected", x); b.tabIndex = x ? 0 : -1; });
  ONGLETS.forEach((x) => { $("tab-" + x).hidden = x !== etat.onglet; });
  history.replaceState(null, "", "#" + etat.onglet);
  afficher();
}
function afficher() {
  Object.values(charts).forEach((c) => c.destroy()); charts = {};
  calculer(); bandeau();
  ({ demande: vueDemande, parametres: vueParametres, strategies: vueStrategies, comparaison: vueComparaison, scenarios: vueScenarios })[etat.onglet]();
}
const tracer = (id, c) => { charts[id]?.destroy(); charts[id] = new Chart($(id), c); };
const vide = (t, x) => `<div class="panel vide"><h2>${t}</h2><p>${x}</p></div>`;
const incomplet = () => vide("Calcul en attente", "Complétez les éléments indiqués ci-dessus dans les onglets Demande et Paramètres.");
const stat = (l, v, s) => `<div class="stat"><span>${l}</span><strong>${v}</strong>${s ? `<small>${s}</small>` : ""}</div>`;

// ---------- 1. Demande ----------
function vueDemande() {
  $("annee").value = etat.annee; $("coef").value = etat.coef;
  $("ajout").innerHTML = '<option value="">Choisir un produit…</option>' + etat.articles.filter((a) => !etat.sel.includes(a.id)).map((a) => `<option value="${a.id}">${esc(a.reference)} — ${esc(a.designation)}</option>`).join("");
  $("dem-head").innerHTML = `<tr><th>Produit</th>${COURT.map((m) => `<th class="num">${m}</th>`).join("")}<th class="num">Total</th><th></th></tr>`;
  $("dem-rows").innerHTML = etat.sel.map((id) => { const a = art(id), d = etat.dem[id]; return `<tr><td><span class="ref">${esc(a.reference)}</span><br><strong>${esc(a.designation)}</strong><small>${esc(d.source)}</small></td>${
    d.q.map((v, i) => `<td class="num"><input type="number" min="0" step="1" data-dem="${id}" data-m="${i}" value="${v ?? ""}" aria-label="${esc(a.reference)} ${P.MOIS[i]}"></td>`).join("")}<td class="num" data-tot="${id}"></td><td><button class="btn-link danger" data-retirer="${id}">Retirer</button></td></tr>`; }).join("")
    || `<tr><td colspan="15" class="empty">${etat.articles.length ? "Ajoutez un produit pour commencer." : "Aucun produit. Créez d'abord vos produits dans « Articles et nomenclatures »."}</td></tr>`;
  totauxDemande();
}
function totauxDemande() {
  const c = etat.sel.map(demandeAjustee), s = (l) => l.reduce((a, b) => a + (b || 0), 0);
  etat.sel.forEach((id, k) => { const e = document.querySelector(`[data-tot="${id}"]`); if (e) e.textContent = nf(s(c[k])); });
  $("dem-foot").innerHTML = etat.sel.length ? `<tr><td>Demande planifiée${etat.coef ? ` (${etat.coef > 0 ? "+" : ""}${nf(etat.coef, 1)} %)` : ""}</td>${COURT.map((_, i) => `<td class="num">${nf(s(c.map((l) => l[i])))}</td>`).join("")}<td class="num">${nf(s(c.map(s)))}</td><td></td></tr>` : "";
}
$("dem-rows").addEventListener("input", (e) => {
  const i = e.target; if (!i.dataset.dem) return;
  const d = etat.dem[i.dataset.dem], v = i.value === "" ? null : Number(i.value);
  d.q[i.dataset.m] = v !== null && v >= 0 ? Math.round(v) : null;
  if (!d.source.endsWith("modifiée à la main")) d.source += ", modifiée à la main";
  i.closest("tr").querySelector("small").textContent = d.source;
  totauxDemande(); calculer(); bandeau();
});
$("dem-rows").addEventListener("click", (e) => { const b = e.target.closest("[data-retirer]"); if (!b) return; etat.sel = etat.sel.filter((x) => x !== Number(b.dataset.retirer)); if (!etat.sel.includes(Number(etat.vueProduit))) etat.vueProduit = "tous"; afficher(); });
$("annee").addEventListener("change", () => { etat.annee = Number($("annee").value); etat.dem = {}; synchroniser(etat.sel); alerte(""); afficher(); });
$("coef").addEventListener("input", () => { etat.coef = Math.max(-100, Number($("coef").value) || 0); totauxDemande(); calculer(); bandeau(); });
$("ajout").addEventListener("change", () => { if ($("ajout").value) { ajouterProduit(Number($("ajout").value)); afficher(); } });
$("btn-sync").addEventListener("click", async () => { if (await charger()) { synchroniser(etat.sel); alerte("Prévisions reprises du module Approvisionnement.", "ok"); } afficher(); });

// ---------- Import Excel de la demande ----------
$("btn-modele").addEventListener("click", () => {
  if (!biblio(window.XLSX)) return;
  const wb = XLSX.utils.book_new(), l = etat.sel.length ? etat.sel.map(art) : etat.articles;
  feuille(wb, "Demande " + etat.annee, [["Référence", "Désignation", ...P.MOIS], ...l.map((a) => [a.reference, a.designation])], [14, 30, ...P.MOIS.map(() => 11)]);
  XLSX.writeFile(wb, `modele_demande_${etat.annee}.xlsx`);
});
$("file").addEventListener("change", async () => {
  const f = $("file").files[0]; $("file").value = "";
  if (!f || !biblio(window.XLSX)) return;
  if (!/\.xlsx?$/i.test(f.name) || f.size > 10 * 1024 * 1024) return alerte("Choisissez un fichier .xlsx ou .xls de 10 Mo maximum.");
  try {
    const wb = XLSX.read(await f.arrayBuffer(), { type: "array" }), ws = wb.Sheets[wb.SheetNames[0]];
    // Titres « Janvier », « Février »… sans année : on ajoute l'année de planification
    const g = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: null, blankrows: true })
      .map((l) => (l.filter((c) => typeof c === "string" && I.lireMois(c)).length >= 3 ? l.map((c) => (typeof c === "string" && I.lireMois(c) ? `${etat.annee}-${String(I.lireMois(c)).padStart(2, "0")}` : c)) : l));
    const entete = I.trouverEntete(g), t = Array.from(g[entete] || []), pr = I.proposer(t);
    const r = I.controler(g, { ...pr, entete, doublons: "ignorer", articles: etat.articles, maintenant: new Date(2100, 11, 31) });
    const err = r.lignes.filter((x) => x.etat === "erreur"), hors = r.demandes.filter((d) => d.annee !== etat.annee).length, parId = new Map();
    r.demandes.filter((d) => d.annee === etat.annee).forEach((d) => { if (!parId.has(d.article.id)) parId.set(d.article.id, Array(12).fill(null)); parId.get(d.article.id)[d.mois - 1] = Math.round(d.quantite); });
    imp = { nom: f.name, parId };
    $("import").hidden = false; alerte("");
    $("import").innerHTML = `<div class="panel-head"><h2>Vérifier : ${esc(f.name)}</h2><button class="btn-outline" data-imp="non">Annuler</button></div>
      <p>${parId.size} produit(s) trouvé(s) pour ${etat.annee}. ${err.length} ligne(s) en erreur.${hors ? ` ${hors} quantité(s) d'une autre année, ignorée(s).` : ""} Ces quantités servent à la planification ; elles ne modifient pas les prévisions du module Approvisionnement.</p>
      ${parId.size ? `<div class="table-wrap"><table class="data-table compact"><thead><tr><th>Produit</th>${COURT.map((m) => `<th class="num">${m}</th>`).join("")}</tr></thead><tbody>${[...parId].map(([id, q]) => `<tr><td class="ref">${esc(art(id).reference)}</td>${q.map((v) => `<td class="num">${nf(v)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>` : ""}
      ${err.length ? `<ul class="notes" style="margin-top:14px">${err.slice(0, 10).map((x) => `<li>Ligne ${x.ligne}${I.vide(x.reference) ? "" : ` (${esc(x.reference)})`} : ${esc(x.message)}</li>`).join("")}${err.length > 10 ? `<li>et ${err.length - 10} autre(s)</li>` : ""}</ul>` : ""}
      ${parId.size ? '<div class="dialog-actions"><button class="btn-primary btn-small" data-imp="oui">Utiliser ces quantités</button></div>' : ""}`;
  } catch (e) { console.error(e); alerte("Ce fichier ne peut pas être lu. Vérifiez qu'il s'agit d'un classeur Excel non protégé."); }
});
$("import").addEventListener("click", (e) => {
  const b = e.target.closest("[data-imp]"); if (!b) return;
  if (b.dataset.imp === "oui") imp.parId.forEach((q, id) => { ajouterProduit(id); etat.dem[id] = { q, source: "Importée de " + imp.nom }; });
  imp = null; $("import").hidden = true; afficher();
});

// ---------- 2. Paramètres ----------
const entree = (cle, v, d, aria) => `<input type="number" step="any" data-cle="${cle}" id="f-${cle}" value="${v ?? ""}" min="${d[4].min}"${d[4].max ? ` max="${d[4].max}"` : ""} class="${etat.hyp.has(cle) ? "hyp" : ""}${invalide(v, d[4]) ? " vide-req" : ""}"${aria ? ` aria-label="${esc(aria)}"` : ""}>`;
const bloc = (l) => l.map((d) => `<div class="field"><label for="f-g.${d[0]}">${d[1]} <span class="muted">(${d[2]})</span></label>${entree("g." + d[0], etat.g[d[0]] ?? null, d)}${d[3] ? `<span class="hint">${d[3]}</span>` : ""}</div>`).join("");
function vueParametres() {
  $("p-ressources").innerHTML = bloc(RESSOURCES); $("p-couts").innerHTML = bloc(COUTS_G);
  $("p-jours").innerHTML = etat.g.jours.map((v, i) => `<div><label for="f-j.${i}">${COURT[i]}</label>${entree("j." + i, v, ["", "", "", "", { min: 0, max: 31 }])}</div>`).join("");
  $("p-regles").innerHTML = bloc(REGLES) + `<div class="field"><label for="mode">Niveau de production constant (nivellement)</label><select id="mode" class="select"><option value="moyenne">Moyenne de la demande</option><option value="sansRupture">Niveau minimal sans rupture</option></select><span class="hint">La moyenne peut créer des ruptures avant les mois forts.</span></div>`;
  $("mode").value = etat.g.modeNivellement;
  $("pp-head").innerHTML = `<tr><th>Produit</th>${PAR_PRODUIT.map((d) => `<th class="num">${d[1]}<small>${d[2]}${d[4].option ? ", vide = sans limite" : ""}</small></th>`).join("")}</tr>`;
  $("pp-rows").innerHTML = etat.sel.map((id) => `<tr><td><span class="ref">${esc(art(id).reference)}</span><br>${esc(art(id).designation)}</td>${PAR_PRODUIT.map((d) => `<td class="num">${entree(`p.${id}.${d[0]}`, etat.prod[id][d[0]], d, `${d[1]} ${art(id).reference}`)}</td>`).join("")}</tr>`).join("") || `<tr><td colspan="10" class="empty">Ajoutez des produits dans l'onglet Demande.</td></tr>`;
  infosParametres();
}
function infosParametres() {
  const g = etat.g, n = g.operateurs !== null && g.equipes ? g.operateurs * g.equipes : null;
  $("effectif-total").textContent = n === null || n === undefined || !Number.isFinite(n) ? "" : `Effectif total : ${nf(n)} opérateur(s)`;
  $("btn-hyp-off").hidden = $("hyp-note").hidden = !hypothesesUtiles().length;
  $("hyp-note").textContent = `${hypothesesUtiles().length} valeur(s) sur fond jaune sont des hypothèses inventées pour la simulation, pas des chiffres de l'entreprise. Une valeur que vous modifiez n'est plus une hypothèse.`;
}
function fixer(cle, v) {
  const [t, a, b] = cle.split(".");
  if (t === "g") etat.g[a] = v; else if (t === "j") etat.g.jours[a] = v; else etat.prod[a][b] = v;
}
$("tab-parametres").addEventListener("input", (e) => {
  const i = e.target, k = i.dataset.cle; if (!k) return;
  const v = i.value === "" ? null : Number(i.value); fixer(k, v); etat.hyp.delete(k); i.classList.remove("hyp");
  i.classList.toggle("vide-req", invalide(v, champs().find((c) => c[0] === k)[2][4]));
  infosParametres(); calculer(); bandeau();
});
$("tab-parametres").addEventListener("change", (e) => { if (e.target.id === "mode") { etat.g.modeNivellement = e.target.value; calculer(); bandeau(); } });

$("btn-hyp").addEventListener("click", () => {
  if (!etat.sel.length) return alerte("Ajoutez d'abord des produits dans l'onglet Demande.");
  const moy = (id) => demandeAjustee(id).reduce((s, v) => s + (v || 0), 0) / 12;
  const H = { equipes: 1, heuresJour: 8, hsMax: 20, cRecrutement: 1500, cLicenciement: 2500, cHeureSup: 30, cChangement: 200, variation: 10, serviceMin: 100 };
  const PP = { temps: 2, stockInitial: 0, stockSecurite: 0, cProduction: 10, cStockage: 0.5, cRupture: 5, cSousTraitance: 14 };
  const poser = (k, v) => { fixer(k, v); etat.hyp.add(k); };
  etat.g.jours.forEach((v, i) => { if (v === null) poser("j." + i, 22); });
  etat.sel.forEach((id) => Object.entries(PP).forEach(([k, v]) => { if (etat.prod[id][k] === null) poser(`p.${id}.${k}`, k === "stockInitial" || k === "stockSecurite" ? Math.round(moy(id) * 0.1) : v); }));
  Object.entries(H).forEach(([k, v]) => { if ((etat.g[k] ?? null) === null) poser("g." + k, v); });
  if ((etat.g.operateurs ?? null) === null) { // effectif qui couvre la demande moyenne
    const h = etat.sel.reduce((s, id) => s + moy(id) * etat.prod[id].temps / 60, 0), j = etat.g.jours.reduce((a, b) => a + b, 0) / 12;
    poser("g.operateurs", Math.max(1, Math.ceil(h / (j * etat.g.heuresJour) / etat.g.equipes) || 1));
  }
  alerte(""); afficher();
});
$("btn-hyp-off").addEventListener("click", () => { etat.hyp.forEach((k) => { if (k.startsWith("p.") && !etat.prod[k.split(".")[1]]) return; fixer(k, null); }); etat.hyp.clear(); afficher(); });

// ---------- Graphiques ----------
function options(titreY, { empile = false, unite = "" } = {}) {
  return { responsive: true, maintainAspectRatio: false, animation: false, interaction: { mode: "index", intersect: false },
    plugins: { legend: { position: "top", align: "start", labels: { boxWidth: 18, boxHeight: 3, color: "#1F2937", font: { family: "Inter, sans-serif", size: 12 } } },
      tooltip: { callbacks: { label: (i) => ` ${i.dataset.label} : ${nf(i.parsed.y, 1)} ${unite}` } } },
    scales: { x: { stacked: empile, grid: { display: false }, ticks: { color: "#6B7280", font: { size: 11 } } },
      y: { stacked: empile, beginAtZero: true, border: { display: false }, grid: { color: (c) => (c.tick.value === 0 ? "#9CA3AF" : "#EEF0F3") }, title: { display: true, text: titreY, color: "#6B7280", font: { size: 11 } }, ticks: { color: "#6B7280", font: { size: 11 }, callback: (v) => nf(v, 1) } } } };
}
const FORME = { nivellement: "circle", synchrone: "rectRot", mixte: "triangle" };
const trait = (label, data, c, x = {}) => ({ type: "line", label, data, borderColor: c, backgroundColor: c, borderWidth: 2, pointRadius: 3, tension: 0, ...x });
const parStrat = (f) => CLES.map((k) => trait(STRAT[k].nom, res[k].mois.map(f), STRAT[k].c, { pointStyle: FORME[k] }));
const gProduction = () => ({ data: { labels: COURT, datasets: [trait("Demande prévisionnelle", res.nivellement.mois.map((m) => m.demande), "#1F2937", { borderDash: [6, 4], pointRadius: 0 }), ...parStrat((m) => m.normale + m.hs + m.st)] }, options: options("Unités (tous produits)") });
const gStocks = () => ({ data: { labels: COURT, datasets: parStrat((m) => m.stock) }, options: options("Stock de fin de mois (unités)") });
const etiquettes = { id: "etiquettes", afterDatasetsDraw(ch) { const x = ch.ctx; x.save(); x.fillStyle = "#1F2937"; x.font = "600 12px Inter, sans-serif"; x.textAlign = "center"; ch.getDatasetMeta(0).data.forEach((b, i) => x.fillText(dh(ch.data.datasets[0].data[i]), b.x, b.y - 8)); x.restore(); } };
function gCouts() {
  const o = options("Coût total (DH)", { unite: "DH" }); o.plugins.legend.display = false; o.layout = { padding: { top: 22 } };
  return { type: "bar", data: { labels: CLES.map((k) => STRAT[k].nom + (res[k].realisable ? "" : " (non réalisable)")), datasets: [{ label: "Coût total", data: CLES.map((k) => res[k].total), backgroundColor: CLES.map((k) => STRAT[k].c), borderRadius: 4, maxBarThickness: 90 }] }, options: o, plugins: [etiquettes] };
}
function gCapacite(k) {
  const m = res[k].mois, b = (label, data, c) => ({ type: "bar", label, data, backgroundColor: c, borderRadius: 3, maxBarThickness: 30, stack: "u" });
  const o = options("Heures par mois", { empile: true, unite: "h" });
  return { type: "bar", data: { labels: COURT, datasets: [trait("Capacité disponible (heures normales)", m.map((x) => x.heuresDisponibles), "#1F2937", { stack: "ligne", pointRadius: 0, stepped: "middle" }),
    b("Heures normales utilisées", m.map((x) => x.heuresUtilisees), STRAT[k].c), ...(m.some((x) => x.hsHeures) ? [b("Heures supplémentaires", m.map((x) => x.hsHeures), "#B0468F")] : [])] }, options: o };
}
function gRepartition(k) {
  const c = Object.keys(COUTS).filter((x) => res[k].couts[x] > 0);
  return { type: "doughnut", data: { labels: c.map((x) => COUTS[x][0]), datasets: [{ data: c.map((x) => res[k].couts[x]), backgroundColor: c.map((x) => COUTS[x][1]), borderColor: "#fff", borderWidth: 2 }] },
    options: { responsive: true, maintainAspectRatio: false, animation: false, cutout: "55%", plugins: { legend: { display: false }, tooltip: { callbacks: { label: (i) => ` ${i.label} : ${dh(i.parsed)} (${nf(100 * i.parsed / res[k].total, 1)} %)` } } } } };
}
const composantes = () => Object.keys(COUTS).filter((x) => CLES.some((k) => res[k].couts[x] > 0));

// ---------- 3. Stratégies ----------
// Colonnes du tableau mensuel : [titre, valeur(mois), total ?]
function colonnes(k, tous) {
  const un = (t, f, tot = true) => [t, f, tot];
  const D = un("Demande", (m) => m.demande), S = un("Stock final", (m) => m.stock, false), R = un("Rupture", (m) => m.rupture);
  const eff = tous ? [un("Effectif", (m) => m.effectif, false), un("Recrutement", (m) => m.recrutement), un("Licenciement", (m) => m.licenciement)] : [];
  if (k === "nivellement") return [D, un("Production constante", (m) => m.normale), S, R, ...eff];
  if (k === "synchrone") return [D, un("Production", (m) => m.normale), ...eff.map((c, i) => (i ? c : ["Effectif nécessaire", ...c.slice(1)])), S, R];
  return [D, un("Production normale", (m) => m.normale), un("Heures sup. (h)", (m) => m.hsHeures), un("Unités en heures sup.", (m) => m.hs), un("Sous-traitance", (m) => m.st), S, R, ...eff];
}
const TEXTE = {
  nivellement: "La production est la même chaque mois. Les surplus sont stockés pour les mois de forte demande.",
  synchrone: "La production suit la demande de chaque mois. L'effectif s'adapte par recrutement ou licenciement.",
  mixte: "Une production de base stable, complétée par du stock, des heures supplémentaires et de la sous-traitance. La combinaison la moins chère est trouvée par programmation linéaire.",
};
const moisDe = (k, id) => (id === "tous" ? res[k].mois : res[k].produits.find((p) => p.id === Number(id)).mois);
function vueStrategies() {
  if (!pret()) { $("strategies").innerHTML = incomplet(); return; }
  const k = etat.vue, s = res[k], tous = etat.vueProduit === "tous", m = moisDe(k, etat.vueProduit), col = colonnes(k, tous), notes = [];
  const forts = () => { const moy = m.reduce((a, x) => a + x.demande, 0) / 12, f = (t) => P.MOIS.filter((_, i) => t(m[i].demande)).join(", ") || "aucun"; return `Forte demande (plus de 110 % de la moyenne) : ${f((d) => d > 1.1 * moy)}. Faible demande (moins de 90 %) : ${f((d) => d < 0.9 * moy)}.`; };
  const rup = P.MOIS.filter((_, i) => m[i].rupture > 0);
  if (rup.length) notes.push(`Ruptures : ${rup.join(", ")}. Les unités manquantes sont livrées en retard.`);
  if (k === "nivellement") {
    const l = (q) => etat.sel.map((id, i) => `${esc(art(id).reference)} ${nf(q[i])}`).join(", ");
    notes.push(`Niveau mensuel appliqué : ${l(s.niveau)}. Moyenne nécessaire : ${l(s.niveauMoyen)}. Niveau minimal sans rupture ni stock sous la sécurité : ${l(s.niveauSansRupture)}.`);
  }
  if (k === "mixte") notes.push(`Production de base : ${etat.sel.map((id, i) => `${esc(art(id).reference)} ${nf(s.base[i])}`).join(", ")} par mois, à ± ${nf(etat.g.variation, 1)} %.`, forts());
  if (s.moisSousSecurite.length) notes.push(`Stock de sécurité entamé en : ${s.moisSousSecurite.map((t) => P.MOIS[t].toLowerCase()).join(", ")}.`);
  s.contraintes.filter((c) => !c.ok).forEach((c) => notes.push(`<strong>Contrainte non respectée :</strong> ${esc(c.nom)}.`));
  $("strategies").innerHTML = `
    <div class="toolbar"><div class="segments" role="group" aria-label="Stratégie">${CLES.map((x) => `<button data-strat="${x}" aria-pressed="${x === k}">${STRAT[x].nom}</button>`).join("")}</div>
      <select id="vue-produit" class="select" aria-label="Produit affiché"><option value="tous">Tous les produits</option>${etat.sel.map((id) => `<option value="${id}">${esc(art(id).reference)} — ${esc(art(id).designation)}</option>`).join("")}</select></div>
    <p class="page-sub">${TEXTE[k]}</p>
    <div class="stat-row">${stat("Coût total", dh(s.total), s.realisable ? "réalisable" : '<span class="non">non réalisable</span>')}${stat("Main-d'œuvre d'ajustement", dh(s.couts.recrutement + s.couts.licenciement + s.couts.heuresSup), "recrutement, licenciement, heures sup.")}${stat("Stock moyen", nf(s.stockMoyen), "unités")}${stat("Satisfaction", pc(s.satisfaction), nf(s.rupture) + " unité(s) en rupture")}</div>
    ${notes.length ? `<ul class="notes">${notes.map((n) => `<li>${n}</li>`).join("")}</ul>` : ""}
    <div class="table-wrap"><table class="data-table compact"><thead><tr><th>Mois</th>${col.map((c) => `<th class="num">${c[0]}</th>`).join("")}</tr></thead><tbody>
      ${m.map((x, i) => `<tr><td>${P.MOIS[i]}</td>${col.map((c) => { const v = c[1](x); return `<td class="num${v < 0 ? " negatif" : ""}">${nf(v, c[0].includes("(h)") ? 1 : 0)}</td>`; }).join("")}</tr>`).join("")}
      </tbody><tfoot><tr><td>TOTAL</td>${col.map((c) => `<td class="num">${c[2] ? nf(m.reduce((a, x) => a + c[1](x), 0), c[0].includes("(h)") ? 1 : 0) : ""}</td>`).join("")}</tr></tfoot></table></div>
    <p class="count">Stock final = stock initial + production${k === "mixte" ? " + heures sup. + sous-traitance" : ""} − demande. Stock initial : ${nf(tous ? etat.sel.reduce((a, id) => a + etat.prod[id].stockInitial, 0) : etat.prod[etat.vueProduit].stockInitial)}. Un stock négatif est une demande en retard.${tous && etat.sel.length > 1 ? " Le total additionne les produits : une rupture sur un produit peut y être masquée par le stock d'un autre." : ""}</p>`;
  $("vue-produit").value = etat.vueProduit;
}
$("strategies").addEventListener("click", (e) => { const b = e.target.closest("[data-strat]"); if (b) { etat.vue = b.dataset.strat; vueStrategies(); } });
$("strategies").addEventListener("change", (e) => { if (e.target.id === "vue-produit") { etat.vueProduit = e.target.value; vueStrategies(); } });

// ---------- 4. Comparaison ----------
function recommandation() {
  const k = res.recommandee;
  if (!k) return { titre: "Aucune stratégie réalisable", texte: "Aucune des trois stratégies ne respecte toutes les contraintes avec ces paramètres.", plus: [],
    moins: CLES.map((x) => `${STRAT[x].nom} : ${res[x].contraintes.filter((c) => !c.ok).map((c) => c.nom.toLowerCase()).join(", ")}`),
    pistes: "Pistes à simuler : augmenter l'effectif maximum, les heures supplémentaires, la capacité ou la sous-traitance, ou bien choisir le niveau constant sans rupture." };
  const s = res[k], c = s.couts, u = [], n = [];
  const eco = CLES.filter((x) => x !== k).map((x) => { const d = res[x].total - s.total; return `${STRAT[x].nom} : ${d >= 0 ? `${dh(d)} d'économie (${nf(100 * d / res[x].total, 1)} %)` : `${dh(-d)} de moins, mais non réalisable`}`; });
  if (k === "nivellement") { u.push("Production et effectif stables, donc simples à organiser"); n.push(`Stock moyen de ${nf(s.stockMoyen)} unités à financer et à stocker`, "Peu de souplesse si la demande réelle s'écarte de la prévision"); }
  if (k === "synchrone") { u.push(`Stock moyen limité à ${nf(s.stockMoyen)} unités`); const mv = s.mois.reduce((a, m) => a + m.recrutement + m.licenciement, 0); n.push("Charge irrégulière d'un mois à l'autre"); if (mv) n.push(`${nf(s.mois.reduce((a, m) => a + m.recrutement, 0))} recrutement(s) et ${nf(s.mois.reduce((a, m) => a + m.licenciement, 0))} licenciement(s) dans l'année`, "Climat social et perte de savoir-faire, non chiffrés ici"); }
  if (k === "mixte") { u.push("Combinaison la moins chère des moyens d'ajustement, avec un effectif stable après janvier"); n.push("Plus complexe à piloter chaque mois");
    if (c.sousTraitance) n.push(`${nf(s.mois.reduce((a, m) => a + m.st, 0))} unités dépendent d'un sous-traitant`);
    if (c.heuresSup) n.push(`${nf(s.mois.reduce((a, m) => a + m.hsHeures, 0))} heures supplémentaires à faire accepter`); }
  if (!s.rupture) u.push("Toute la demande est servie dans le mois"); else n.push(`${nf(s.rupture)} unités livrées en retard`);
  if (s.moisSousSecurite.length) n.push(`Stock de sécurité entamé pendant ${s.moisSousSecurite.length} mois`);
  if (s.utilisation > 95) n.push(`Capacité utilisée à ${pc(s.utilisation)} : très peu de marge en cas d'aléa`);
  if (s.utilisation !== null && s.utilisation < 75) n.push(`Capacité utilisée à ${pc(s.utilisation)} seulement : effectif sous-employé`);
  const moinsCher = CLES.filter((x) => !res[x].realisable && res[x].total < s.total);
  return { titre: "Stratégie " + STRAT[k].nom.toLowerCase(), texte: `Coût total : ${dh(s.total)}. C'est la moins chère des stratégies réalisables.` + (moinsCher.length ? ` ${moinsCher.map((x) => STRAT[x].nom).join(" et ")} coûte moins, mais ne respecte pas : ${[...new Set(moinsCher.flatMap((x) => res[x].contraintes.filter((q) => !q.ok).map((q) => q.nom.toLowerCase())))].join(", ")}.` : ""), eco, plus: u, moins: n };
}
const INDIC = [["Écart avec la moins chère réalisable", (k) => (res.recommandee && k !== res.recommandee ? (res[k].total >= res[res.recommandee].total ? "+" : "−") + dh(Math.abs(res[k].total - res[res.recommandee].total)) : "–")],
  ["Économie de la stratégie recommandée", (k) => (res.recommandee && k !== res.recommandee ? nf(100 * (1 - res[res.recommandee].total / res[k].total), 1) + " %" : "–")],
  ["Stock moyen (unités)", (k) => nf(res[k].stockMoyen)], ["Unités en rupture", (k) => nf(res[k].rupture)], ["Satisfaction de la demande", (k) => pc(res[k].satisfaction)],
  ["Utilisation de la capacité", (k) => pc(res[k].utilisation)], ["Contraintes", (k) => (res[k].realisable ? "Réalisable" : "Non réalisable")]];
function vueComparaison() {
  if (!pret()) { $("comparaison").innerHTML = incomplet(); return; }
  const r = recommandation(), li = (l) => `<ul>${l.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>`, comp = composantes(), hyp = hypothesesUtiles();
  $("comparaison").innerHTML = `
    <div class="actions-bar">${etat.canEdit ? '<button id="c-save" class="btn-primary btn-small">Enregistrer le scénario</button>' : ""}<button id="c-xls" class="btn-outline">Exporter en Excel</button><button id="c-pdf" class="btn-outline">Rapport PDF</button></div>
    ${hyp.length ? `<p class="notes">Résultat de simulation : ${hyp.length} paramètre(s) sont des hypothèses inventées. Remplacez-les par les vraies valeurs avant de décider.</p>` : ""}
    <div class="panel reco"><span class="bom-label">Recommandation</span><div class="titre">${esc(r.titre)}</div><p>${esc(r.texte)}</p>
      <div class="deux">${r.eco ? `<div><h3>Par rapport aux autres</h3>${li(r.eco)}</div>` : ""}${r.plus.length ? `<div><h3>Avantages</h3>${li(r.plus)}</div>` : ""}<div><h3>${res.recommandee ? "Inconvénients et risques" : "Contraintes non respectées"}</h3>${li(r.moins)}</div></div>${r.pistes ? `<p style="margin-top:14px">${esc(r.pistes)}</p>` : ""}</div>
    <div class="table-wrap" style="margin-bottom:20px"><table class="data-table compact"><thead><tr><th>Critères</th>${CLES.map((k) => `<th class="num">${STRAT[k].nom}</th>`).join("")}</tr></thead><tbody>
      ${Object.keys(COUTS).map((c) => `<tr><td>${COUTS[c][0]}</td>${CLES.map((k) => `<td class="num">${res[k].couts[c] ? dh(res[k].couts[c]) : "–"}</td>`).join("")}</tr>`).join("")}
      <tr class="ligne-total"><td>COÛT TOTAL</td>${CLES.map((k) => `<td class="num${k === res.recommandee ? " min" : ""}">${dh(res[k].total)}</td>`).join("")}</tr>
      ${INDIC.map(([t, f]) => `<tr><td>${t}</td>${CLES.map((k) => `<td class="num">${f(k)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>
    <div class="panel"><h2>Contraintes industrielles</h2><div class="table-wrap"><table class="data-table compact"><thead><tr><th>Contrainte</th>${CLES.map((k) => `<th>${STRAT[k].nom}</th>`).join("")}</tr></thead><tbody>${res.nivellement.contraintes.map((c, i) => `<tr><td>${esc(c.nom)}</td>${CLES.map((k) => `<td>${res[k].contraintes[i].ok ? '<span class="oui">Respectée</span>' : '<span class="non">Non respectée</span>'}</td>`).join("")}</tr>`).join("")}</tbody></table></div></div>
    <div class="panel"><h2>Demande et production</h2><div class="chart"><canvas id="g-prod" role="img" aria-label="Demande et production de chaque stratégie"></canvas></div></div>
    <div class="panel"><h2>Coût total des trois stratégies</h2><div class="chart"><canvas id="g-couts" role="img" aria-label="Coût total par stratégie"></canvas></div></div>
    <div class="panel"><h2>Évolution des stocks</h2><div class="chart"><canvas id="g-stocks" role="img" aria-label="Stock mensuel de chaque stratégie"></canvas></div></div>
    <div class="panel"><div class="panel-head"><h2>Capacité disponible et utilisée</h2><div class="segments" role="group" aria-label="Stratégie affichée">${CLES.map((x) => `<button data-cap="${x}" aria-pressed="${x === etat.heures}">${STRAT[x].nom}</button>`).join("")}</div></div><div class="chart"><canvas id="g-cap" role="img" aria-label="Heures disponibles et utilisées"></canvas></div></div>
    <div class="panel"><h2>Répartition des coûts</h2><div class="trois">${CLES.map((k) => `<div><h3>${STRAT[k].nom}</h3><div class="chart"><canvas id="g-rep-${k}" role="img" aria-label="Répartition des coûts, ${STRAT[k].nom}"></canvas></div></div>`).join("")}</div>
      <div class="legende">${comp.map((c) => `<span><i class="pastille" style="background:${COUTS[c][1]}"></i>${COUTS[c][0]}</span>`).join("")}</div></div>`;
  tracer("g-prod", gProduction()); tracer("g-couts", gCouts()); tracer("g-stocks", gStocks()); tracer("g-cap", gCapacite(etat.heures)); CLES.forEach((k) => tracer("g-rep-" + k, gRepartition(k)));
  $("c-xls").onclick = exporterExcel; $("c-pdf").onclick = exporterPDF;
  if ($("c-save")) $("c-save").onclick = () => {
    $("sc-strat").innerHTML = CLES.map((k) => `<option value="${k}">${STRAT[k].nom}${k === res.recommandee ? " (recommandée)" : res[k].realisable ? "" : " (non réalisable)"}</option>`).join("");
    $("sc-strat").value = res.recommandee || "mixte"; $("sc-nom").value = ""; $("dlg-error").hidden = true; $("dlg").showModal();
  };
}
$("comparaison").addEventListener("click", (e) => {
  const b = e.target.closest("[data-cap]"); if (!b) return; etat.heures = b.dataset.cap;
  document.querySelectorAll("[data-cap]").forEach((x) => x.setAttribute("aria-pressed", x === b)); tracer("g-cap", gCapacite(etat.heures));
});

// ---------- 5. Scénarios ----------
const hypothesesUtiles = () => champs().filter(([k]) => etat.hyp.has(k)).map((c) => c[3].replace(" *", ""));
$("btn-cancel").addEventListener("click", () => $("dlg").close());
$("form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const nom = $("sc-nom").value.trim(), k = $("sc-strat").value; if (!nom || !pret()) return;
  const s = res[k], row = { nom, annee: etat.annee, strategie_recommandee: res.recommandee, strategie_retenue: k, cout_total: Math.round(s.total * 100) / 100,
    parametres: { general: etat.g, produits: Object.fromEntries(etat.sel.map((id) => [id, etat.prod[id]])), coefDemande: etat.coef, hypotheses: champs().map((c) => c[0]).filter((c) => etat.hyp.has(c)) },
    demande: etat.sel.map((id) => ({ article_id: id, reference: art(id).reference, quantites: etat.dem[id].q, planifiee: demandeAjustee(id), source: etat.dem[id].source })),
    resultats: Object.fromEntries(CLES.map((x) => [x, { total: res[x].total, couts: res[x].couts, realisable: res[x].realisable, satisfaction: res[x].satisfaction, rupture: res[x].rupture, stockMoyen: res[x].stockMoyen, utilisation: res[x].utilisation }])),
    plan: s.produits.flatMap((p) => p.mois.map((m, i) => ({ article_id: p.id, mois: i + 1, demande: m.demande, normale: m.normale, hs: m.hs, st: m.st, stock: m.stock }))) };
  $("btn-save").disabled = true;
  const { error } = await sb.from("pgp_scenarios").insert(row);
  $("btn-save").disabled = false;
  if (error) { $("dlg-error").textContent = "Enregistrement impossible : " + messageErreur(error); $("dlg-error").hidden = false; return; }
  $("dlg").close();
  try { etat.scenarios = await lireScenarios(); } catch (x) { console.error(x); }
  alerte(`Scénario « ${nom} » enregistré.`, "ok"); ouvrir("scenarios");
});
function vueScenarios() {
  $("sc-rows").innerHTML = etat.scenarios.map((s) => `<tr><td><strong>${esc(s.nom)}</strong><br><span class="muted">${s.demande.map((d) => esc(d.reference)).join(", ")}${s.parametres.hypotheses?.length ? ` · ${s.parametres.hypotheses.length} hypothèse(s)` : ""}</span></td><td>${s.annee}</td>
    ${CLES.map((k) => `<td class="num${k === s.strategie_retenue ? " min" : ""}">${nf(s.resultats[k].total)}${s.resultats[k].realisable ? "" : '<br><span class="non">Non réalisable</span>'}</td>`).join("")}<td>${STRAT[s.strategie_retenue].nom}</td><td>${new Date(s.created_at).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" })}</td>
    <td class="actions"><button class="btn-link" data-ouvrir="${s.id}">Reprendre</button>${etat.canEdit ? `<button class="btn-link danger" data-sup="${s.id}">Supprimer</button>` : ""}</td></tr>`).join("") || '<tr><td colspan="8" class="empty">Aucun scénario enregistré. Utilisez « Enregistrer le scénario » dans l\'onglet Comparaison.</td></tr>';
}
function reprendreParametres(s) {
  const p = JSON.parse(JSON.stringify(s.parametres));
  etat.g = { ...etat.g, ...p.general };
  Object.entries(p.produits).forEach(([id, v]) => { if (art(Number(id))) etat.prod[id] = v; });
  etat.hyp = new Set(p.hypotheses || []);
}
$("sc-rows").addEventListener("click", async (e) => {
  const o = e.target.closest("[data-ouvrir]"), d = e.target.closest("[data-sup]");
  if (o) {
    const s = etat.scenarios.find((x) => x.id === Number(o.dataset.ouvrir)), l = s.demande.filter((x) => art(x.article_id));
    etat.annee = s.annee; optionsAnnee(); etat.coef = s.parametres.coefDemande || 0; etat.sel = []; etat.dem = {}; etat.vueProduit = "tous";
    reprendreParametres(s);
    l.forEach((x) => { etat.dem[x.article_id] = { q: [...x.quantites], source: x.source }; ajouterProduit(x.article_id); });
    alerte(`Scénario « ${s.nom} » repris. Vos modifications ne changent pas l'original.` + (l.length < s.demande.length ? " Un produit supprimé depuis a été retiré." : ""), "ok"); ouvrir("comparaison");
  }
  if (d) {
    const s = etat.scenarios.find((x) => x.id === Number(d.dataset.sup));
    if (!confirm(`Supprimer définitivement le scénario « ${s.nom} » ?`)) return;
    const { error } = await sb.from("pgp_scenarios").delete().eq("id", s.id);
    if (error) return alerte("Suppression impossible : " + messageErreur(error));
    etat.scenarios = await lireScenarios(); afficher();
  }
});

// ---------- Exports ----------
function feuille(wb, nom, aoa, larg) { const ws = XLSX.utils.aoa_to_sheet(aoa); ws["!cols"] = larg.map((wch) => ({ wch })); XLSX.utils.book_append_sheet(wb, ws, nom); return ws; }
const r2 = (v) => (Number.isFinite(v) ? Math.round(v * 100) / 100 : null);
function lignesParametres(groupe) { // [libellé, valeur, unité, origine]
  const l = champs().filter(([k]) => k[0] !== "j").map(([k, v, d, t]) => [t.replace(" *", ""), v === null ? "Sans limite" : v, d[2], etat.hyp.has(k) ? "HYPOTHÈSE" : k === "g.variation" || k === "g.serviceMin" ? "Règle de calcul" : v === null ? "" : "Saisi"]);
  if (groupe) l.push(["Jours ouvrables, de janvier à décembre", etat.g.jours.join(", "), "jours", etat.g.jours.some((_, i) => etat.hyp.has("j." + i)) ? "HYPOTHÈSE" : "Saisi"]);
  else etat.g.jours.forEach((v, i) => l.push(["Jours ouvrables, " + P.MOIS[i].toLowerCase(), v, "jours", etat.hyp.has("j." + i) ? "HYPOTHÈSE" : "Saisi"]));
  l.push(["Niveau constant du nivellement", etat.g.modeNivellement === "moyenne" ? "Moyenne de la demande" : "Niveau minimal sans rupture", "", "Règle de calcul"], ["Variation simulée de la demande", etat.coef, "%", "Règle de calcul"]);
  return l;
}
const CONVENTIONS = ["Stock final = stock initial + production + sous-traitance - demande.", "Un stock négatif est une demande livrée en retard. Chaque unité non servie dans son mois est comptée une fois en rupture.",
  "Le stockage est payé sur le stock de fin de mois. Le salaire normal est compris dans le coût de production unitaire.", "Le coût des heures supplémentaires s'ajoute au coût de production unitaire.",
  "Changements de série = nombre de produits fabriqués dans le mois, moins un.", "Nivellement : effectif stable, recrutement en janvier si nécessaire, jamais de licenciement.",
  "Mixte : coût minimal par programmation linéaire. La demande et le stock de sécurité sont respectés dès que les capacités le permettent."];
function exporterExcel() {
  if (!biblio(window.XLSX)) return;
  const wb = XLSX.utils.book_new(), r = recommandation();
  const nb = Object.keys(COUTS).length, L0 = 9, tot = (c, k) => ({ t: "n", v: r2(res[k].total), f: `SUM(${c}${L0}:${c}${L0 + nb - 1})` });
  feuille(wb, "Comparaison", [[`Plan global de production ${etat.annee}`], [hypothesesUtiles().length ? `SIMULATION : ${hypothesesUtiles().length} paramètre(s) sont des hypothèses, voir la feuille Paramètres` : ""], ["Recommandation", r.titre], ["", r.texte], ["Avantages", r.plus.join(" ; ")], ["Risques", r.moins.join(" ; ")], [],
    ["Coûts (DH)", ...CLES.map((k) => STRAT[k].nom)], ...Object.keys(COUTS).map((c) => [COUTS[c][0], ...CLES.map((k) => r2(res[k].couts[c]))]), ["COÛT TOTAL", tot("B", "nivellement"), tot("C", "synchrone"), tot("D", "mixte")], [],
    ["Stock moyen (unités)", ...CLES.map((k) => r2(res[k].stockMoyen))], ["Unités en rupture", ...CLES.map((k) => res[k].rupture)], ["Satisfaction de la demande (%)", ...CLES.map((k) => r2(res[k].satisfaction))], ["Utilisation de la capacité (%)", ...CLES.map((k) => r2(res[k].utilisation))],
    ...res.nivellement.contraintes.map((c, i) => ["Contrainte : " + c.nom, ...CLES.map((k) => (res[k].contraintes[i].ok ? "Respectée" : "Non respectée"))])], [44, 22, 22, 22]);
  CLES.forEach((k) => {
    const a = [[`Stratégie ${STRAT[k].nom}`], [], ["Tous produits", ...colonnes(k, true).map((c) => c[0])], ...res[k].mois.map((m, i) => [P.MOIS[i], ...colonnes(k, true).map((c) => r2(c[1](m)))])];
    res[k].produits.forEach((p, n) => {
      a.push([], [`${p.reference} ${p.designation}`, "Stock initial", etat.prod[p.id].stockInitial], ["Mois", "Demande", "Production normale", "Production en heures sup.", "Sous-traitance", "Stock final", "Rupture", "Heures sup."]);
      const l0 = a.length + 1;
      p.mois.forEach((m, i) => { const l = l0 + i, av = i ? `F${l - 1}` : `C${l0 - 2}`; a.push([P.MOIS[i], m.demande, m.normale, m.hs, m.st, { t: "n", v: m.stock, f: `${av}+C${l}+D${l}+E${l}-B${l}` }, m.rupture, r2(m.hsHeures)]); });
      a.push(["TOTAL", ...["B", "C", "D", "E"].map((c, j) => ({ t: "n", v: p.mois.reduce((x, m) => x + [m.demande, m.normale, m.hs, m.st][j], 0), f: `SUM(${c}${l0}:${c}${l0 + 11})` }))]);
    });
    feuille(wb, STRAT[k].nom, a, [30, 16, 20, 24, 16, 14, 14, 14, 14, 14]);
  });
  feuille(wb, "Demande", [["Référence", "Désignation", "Origine", ...P.MOIS], ...etat.sel.map((id) => [art(id).reference, art(id).designation, etat.dem[id].source + (etat.coef ? `, variation ${etat.coef} %` : ""), ...demandeAjustee(id)])], [14, 28, 44, ...P.MOIS.map(() => 11)]);
  feuille(wb, "Paramètres", [["Paramètre", "Valeur", "Unité", "Origine"], ...lignesParametres(), [], ["Règles de calcul"], ...CONVENTIONS.map((c) => [c])], [52, 24, 18, 18]);
  XLSX.writeFile(wb, `plan_global_production_${etat.annee}.xlsx`);
}
function image(config, w, h) {
  const cv = document.createElement("canvas"); cv.width = w; cv.height = h;
  const c = new Chart(cv, { ...config, options: { ...config.options, responsive: false, devicePixelRatio: 2 }, plugins: [...(config.plugins || []), { id: "fond", beforeDraw: (ch) => { ch.ctx.save(); ch.ctx.fillStyle = "#fff"; ch.ctx.fillRect(0, 0, ch.width, ch.height); ch.ctx.restore(); } }] });
  const u = cv.toDataURL("image/jpeg", 0.92); c.destroy(); return u;
}
function exporterPDF() {
  if (!biblio(window.jspdf)) return;
  const doc = new jspdf.jsPDF({ unit: "mm", format: "a4" }), W = 182, X = 14, r = recommandation(), hyp = hypothesesUtiles();
  const net = (s) => String(s ?? "").replace(/[\u202f\u00a0]/g, " ").replace(/[−–—]/g, "-").replace(/≥/g, "min."); // caractères absents de la police PDF
  let y = 18;
  const place = (h) => { if (y + h > 282) { doc.addPage(); y = 18; } };
  const titre = (t, h = 14) => { place(h); doc.setFont("helvetica", "bold").setFontSize(12).setTextColor(27, 42, 74).text(net(t), X, y); y += 6; };
  const para = (t, gras) => { doc.setFont("helvetica", gras ? "bold" : "normal").setFontSize(9.5).setTextColor(55, 65, 81); const l = doc.splitTextToSize(net(t), W); place(l.length * 4.6 + 2); doc.text(l, X, y); y += l.length * 4.6 + 2; };
  const graphe = (t, conf, h = 330) => { const mm = W * h / 1100; place(mm + 12); titre(t); doc.addImage(image(conf, 1100, h), "JPEG", X, y, W, mm); y += mm + 8; };
  const table = (head, body, o = {}) => { doc.autoTable({ startY: y, margin: { left: X, right: X, top: 18, bottom: 16 }, head: [head.map(net)], body: body.map((l) => l.map(net)), styles: { fontSize: o.taille || 8.5, cellPadding: 1.4, textColor: [31, 41, 55] }, headStyles: { fillColor: [27, 42, 74], textColor: 255 },
    didParseCell: (c) => { if (c.column.index > 0 && !o.gauche) c.cell.styles.halign = "right"; const t = String(body[c.row.index]?.[0] ?? ""); if (c.section === "body" && /^(COÛT TOTAL|TOTAL)$/.test(t)) { c.cell.styles.fontStyle = "bold"; c.cell.styles.fillColor = [255, 244, 204]; } if (c.section === "body" && c.cell.raw === "HYPOTHÈSE") c.cell.styles.textColor = [185, 28, 28]; } }); y = doc.lastAutoTable.finalY + 8; };

  doc.setFillColor(245, 179, 1).rect(0, 0, 210, 4, "F");
  doc.setFont("helvetica", "bold").setFontSize(17).setTextColor(27, 42, 74).text(net(`Plan global de production ${etat.annee}`), X, y); y += 7;
  para(`Smart Armiky, conçu par RIMA. Édité le ${new Date().toLocaleDateString("fr-FR")}. Produits : ${etat.sel.map((id) => `${art(id).reference} ${art(id).designation}`).join(", ")}.`);
  if (hyp.length) { doc.setTextColor(185, 28, 28).setFont("helvetica", "bold").setFontSize(9.5); const l = doc.splitTextToSize(net(`SIMULATION : ${hyp.length} paramètre(s) sont des hypothèses inventées, signalées en fin de rapport.`), W); doc.text(l, X, y + 1); y += l.length * 4.6 + 4; }
  y += 2; titre("Recommandation : " + r.titre.toLowerCase()); para(r.texte);
  if (r.eco) para("Par rapport aux autres : " + r.eco.join(" ; ") + "."); if (r.plus.length) para("Avantages : " + r.plus.join(" ; ") + "."); para((res.recommandee ? "Risques : " : "Contraintes non respectées : ") + r.moins.join(" ; ") + "."); if (r.pistes) para(r.pistes);
  y += 3; titre("Comparaison des stratégies");
  table(["Critères", ...CLES.map((k) => STRAT[k].nom)], [...Object.keys(COUTS).map((c) => [COUTS[c][0], ...CLES.map((k) => (res[k].couts[c] ? dh(res[k].couts[c]) : "-"))]), ["COÛT TOTAL", ...CLES.map((k) => dh(res[k].total))], ...INDIC.map(([t, f]) => [t, ...CLES.map(f)])]);
  graphe("Coût total des trois stratégies", gCouts(), 300); graphe("Demande et production", gProduction()); graphe("Évolution des stocks", gStocks());
  CLES.forEach((k) => graphe("Capacité disponible et utilisée : " + STRAT[k].nom.toLowerCase(), gCapacite(k), 270));
  place(82); titre("Répartition des coûts"); // trois anneaux et une légende commune
  CLES.forEach((k, i) => { const w = W / 3; doc.setFont("helvetica", "bold").setFontSize(9).setTextColor(31, 41, 55).text(STRAT[k].nom, X + w * (i + 0.5), y + 3, { align: "center" }); doc.addImage(image(gRepartition(k), 420, 340), "JPEG", X + w * i + 3, y + 5, w - 6, (w - 6) * 340 / 420); });
  y += 60; let lx = X; doc.setFont("helvetica", "normal").setFontSize(8);
  composantes().forEach((c) => { const t = net(COUTS[c][0]), w = doc.getTextWidth(t) + 9; if (lx + w > X + W) { lx = X; y += 5; } doc.setFillColor(COUTS[c][1]).rect(lx, y - 2.4, 3, 3, "F"); doc.setTextColor(55, 65, 81).text(t, lx + 4.5, y); lx += w; }); y += 10;
  CLES.forEach((k) => {
    const s = res[k], col = colonnes(k, true); place(95); titre(`Stratégie ${STRAT[k].nom.toLowerCase()}, tous produits`); para(TEXTE[k]);
    table(["Mois", ...col.map((c) => c[0])], [...s.mois.map((m, i) => [P.MOIS[i], ...col.map((c) => nf(c[1](m), c[0].includes("(h)") ? 1 : 0))]), ["TOTAL", ...col.map((c) => (c[2] ? nf(s.mois.reduce((a, m) => a + c[1](m), 0), 0) : ""))]], { taille: 7.5 });
  });
  const ret = res.recommandee || "mixte";
  if (etat.sel.length > 1) res[ret].produits.forEach((p) => { const col = colonnes(ret, false); place(88); titre(`Plan ${STRAT[ret].nom.toLowerCase()} : ${p.reference} ${p.designation}`); table(["Mois", ...col.map((c) => c[0])], [...p.mois.map((m, i) => [P.MOIS[i], ...col.map((c) => nf(c[1](m), c[0].includes("(h)") ? 1 : 0))]), ["TOTAL", ...col.map((c) => (c[2] ? nf(p.mois.reduce((a, m) => a + c[1](m), 0), 0) : ""))]], { taille: 8 }); });
  place(60); titre("Paramètres et hypothèses"); table(["Paramètre", "Valeur", "Unité", "Origine"], lignesParametres(true).map((l) => [l[0], typeof l[1] === "number" ? nf(l[1], 4) : l[1], l[2], l[3]]), { gauche: true, taille: 8 });
  titre("Origine de la demande"); etat.sel.forEach((id) => para(`${art(id).reference} : ${etat.dem[id].source}${etat.coef ? `, variation simulée de ${etat.coef} %` : ""}.`));
  y += 3; titre("Règles de calcul"); CONVENTIONS.forEach((c) => para("- " + c));
  const n = doc.getNumberOfPages(); for (let i = 1; i <= n; i++) doc.setPage(i).setFont("helvetica", "normal").setFontSize(8).setTextColor(107, 114, 128).text(`Plan global de production ${etat.annee}${hyp.length ? " - SIMULATION" : ""}`, X, 291).text(`Page ${i} / ${n}`, 196, 291, { align: "right" });
  doc.save(`plan_global_production_${etat.annee}.pdf`);
}

// ---------- Démarrage ----------
function optionsAnnee() {
  const n = new Date().getFullYear(), l = new Set([etat.annee]); for (let a = n - 1; a <= n + 5; a++) l.add(a);
  $("annee").innerHTML = [...l].sort().map((a) => `<option>${a}</option>`).join("");
}
document.querySelector(".tabs").addEventListener("click", (e) => { const b = e.target.closest("[data-tab]"); if (b) { alerte(""); ouvrir(b.dataset.tab); } });
document.querySelector(".tabs").addEventListener("keydown", (e) => {
  const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (!d) return;
  ouvrir(ONGLETS[(ONGLETS.indexOf(etat.onglet) + d + ONGLETS.length) % ONGLETS.length]); document.querySelector('.tabs [aria-selected="true"]').focus();
});
window.addEventListener("hashchange", () => ouvrir(location.hash.slice(1)));
$("side-menu").innerHTML = MODULES.map((m) => `<a href="module.html?m=${m.id}" class="side-link${m.id === "production" ? " active" : ""}">${moduleIcon(m.id, 18)}<span>${m.name}</span></a>`).join("");

(async () => {
  const profil = await loadUser(); if (!profil) return;
  etat.canEdit = ["admin", "responsable_production"].includes(profil.role);
  await charger();
  const an = etat.previsions[0]?.annee ?? (etat.demandes.length ? Math.max(...etat.demandes.map((d) => d.annee)) + 1 : new Date().getFullYear() + 1);
  etat.annee = an; optionsAnnee();
  if (etat.scenarios[0]) { reprendreParametres(etat.scenarios[0]); }     // on repart des derniers paramètres enregistrés
  produitsParDefaut().forEach(ajouterProduit);
  ouvrir(location.hash.slice(1));
})();
