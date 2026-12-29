// ===== Module Approvisionnement intelligent : affichage, base de données, exports =====
// Calculs : js/previsions.js — contrôle des fichiers Excel : js/import-demandes.js
const P = Previsions, I = ImportDemandes;
const $ = (id) => document.getElementById(id);
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const COUL = { reel: "#2F5FB3", prevu: "#D98200", add: "#1F9D78", mul: "#B0468F", bande: "rgba(217,130,0,.16)" };
const SLOTS = [COUL.reel, COUL.prevu, COUL.add, COUL.mul];
const COURT = ["Janv.", "Févr.", "Mars", "Avr.", "Mai", "Juin", "Juil.", "Août", "Sept.", "Oct.", "Nov.", "Déc."];
const ONGLETS = ["donnees", "analyse", "prevision", "besoins", "composants", "archives"];

const etat = { articles: [], nomenclatures: [], fournisseurs: [], type: "produit", demandes: [], previsions: [], id: null, annee: null, onglet: "donnees", canEdit: false, demo: null, compare: new Map() };
let editId = null, imp = null, charts = {}, archiveId = null;

// ---------- Formats ----------
const nf = (v, d = 0) => v === null || v === undefined || !Number.isFinite(v) ? "–" : v.toLocaleString("fr-FR", { maximumFractionDigits: d, minimumFractionDigits: 0 });
const dec = (a) => (/^(pi[eè]ces?|pcs?|u|unit[eé]s?)$/i.test((a?.unite || "pièce").trim()) ? 0 : 2);
const q = (v, a) => nf(v, dec(a));
const pc = (v) => (v === null || v === undefined || !Number.isFinite(v) ? "–" : nf(v, 1) + " %");
const lib = (a, m) => P.MOIS[m - 1] + " " + a;
const libT = (t) => COURT[P.moisDe(t) - 1] + " " + P.anneeDe(t);
const pval = (p) => (p < 0.001 ? "p < 0,001" : "p = " + p.toFixed(3).replace(".", ","));

function alerte(texte, type) {
  $("alert").textContent = texte || "";
  $("alert").className = "alert" + (type === "success" ? " success" : "");
  $("alert").hidden = !texte;
}

// ---------- Base de données ----------
// Supabase renvoie 1 000 lignes au maximum par appel : on lit page par page
async function toutLire(table, tris) {
  const out = [];
  for (let de = 0; ; de += 1000) {
    let r = sb.from(table).select("*");
    tris.forEach(([c, asc]) => { r = r.order(c, { ascending: asc }); });
    const { data, error } = await r.range(de, de + 999);
    if (error) throw error;
    out.push(...data);
    if (data.length < 1000) return out;
  }
}
const lireDemandes = () => toutLire("demandes_historique", [["article_id", true], ["annee", true], ["mois", true]])
  .then((l) => l.map((d) => ({ ...d, quantite: Number(d.quantite) })));
const lirePrevisions = () => toutLire("previsions", [["created_at", false], ["id", false]]);

async function charger() {
  try {
    const [a, n, f, d, p] = await Promise.all([toutLire("articles", [["reference", true], ["id", true]]), toutLire("nomenclatures", [["id", true]]),
      toutLire("fournisseurs", [["id", true]]), lireDemandes(), lirePrevisions()]);
    etat.articles = [...a.filter((x) => x.type === "produit"), ...a.filter((x) => x.type === "composant")];
    etat.nomenclatures = n; etat.fournisseurs = f; etat.demandes = d; etat.previsions = p;
    return true;
  } catch (e) {
    console.error(e);
    alerte(["42P01", "PGRST205"].includes(e.code)
      ? "Les tables du module n'existent pas encore : exécutez supabase/migrations/007_approvisionnement.sql dans Supabase."
      : "Impossible de charger les données : " + e.message);
    return false;
  }
}
const messageErreur = (e) => (e.code === "42501" ? "Votre rôle ne permet pas cette modification." : e.message);

// ---------- Démonstration (en mémoire seulement) ----------
function creerDemo() {
  const S = [0.92, 0.88, 1.05, 1.1, 1.02, 1.18, 1.3, 1.12, 1.0, 0.9, 0.78, 0.75];
  let graine = 11; // hasard reproductible : la démonstration est toujours la même
  const alea = () => (graine = (graine * 16807) % 2147483647) / 2147483647;
  const bruit = () => alea() + alea() + alea() - 1.5;
  const fin = new Date().getFullYear() - 1;
  const defs = [
    ["DÉMO-01", "Exemple : saisonnalité proportionnelle", (i) => (900 + 14 * i) * S[i % 12] * (1 + 0.025 * bruit(i, 1))],
    ["DÉMO-02", "Exemple : saisonnalité constante", (i) => 1500 + 25 * i + 900 * (S[i % 12] - 1) + 28 * bruit(i, 2)],
    ["DÉMO-03", "Exemple : demande sans saison", (i) => 420 + 45 * bruit(i, 3)],
    ["DÉMO-04", "Exemple : demande intermittente", (i) => ([1, 4, 9, 12, 17, 20, 26, 29, 33].includes(i) ? 60 + 20 * bruit(i, 4) : 0)],
  ];
  return {
    articles: [...defs.map(([reference, designation], i) => ({ id: -1 - i, type: "produit", reference, designation, unite: "pièce" })),
      { id: -11, type: "composant", reference: "DÉMO-C1", designation: "Exemple : corps isolant", unite: "pièce" },
      { id: -12, type: "composant", reference: "DÉMO-C2", designation: "Exemple : fil", unite: "mètre" },
      { id: -13, type: "composant", reference: "DÉMO-C3", designation: "Exemple : vis", unite: "pièce" }],
    // DÉMO-02 contient DÉMO-01 : nomenclature à deux niveaux
    nomenclatures: [[-1, -11, 1], [-1, -13, 2], [-2, -1, 1], [-2, -12, 1.5], [-3, -11, 1], [-3, -12, 3]].map(([produit_id, composant_id, quantite]) => ({ produit_id, composant_id, quantite })),
    fournisseurs: [],
    demandes: defs.flatMap(([, , f], k) => Array.from({ length: 36 }, (_, i) => ({
      id: -1000 * (k + 1) - i, article_id: -1 - k, annee: fin - 2 + Math.floor(i / 12), mois: (i % 12) + 1, quantite: Math.max(0, Math.round(f(i))), source: "demo" }))),
    previsions: [],
  };
}
const D = () => etat.demo || etat;
const art = (id) => D().articles.find((a) => a.id === id);
const demandesDe = (id) => D().demandes.filter((d) => d.article_id === id);
const viser = (id) => { etat.id = id; const a = art(id); if (a && etat.type !== "tous") etat.type = a.type; };
const optArticles = (l, texte) => [["produit", "Nos produits"], ["composant", "Composants achetés"]].map(([t, n]) => { const x = l.filter((a) => a.type === t); return x.length ? `<optgroup label="${n}">${x.map((a) => `<option value="${a.id}">${texte(a)}</option>`).join("")}</optgroup>` : ""; }).join("");
const peutEcrire = () => etat.canEdit && !etat.demo;

// ---------- Filtres ----------
function articlesFiltres() {
  const f = $("filtre").value.trim().toLowerCase();
  return D().articles.filter((a) => etat.type === "tous" || a.type === etat.type).filter((a) => !f || a.reference.toLowerCase().includes(f) || a.designation.toLowerCase().includes(f));
}
function majFiltres() {
  $("type").value = etat.type;
  const l = articlesFiltres(), avec = new Set(D().demandes.map((d) => d.article_id));
  if (!l.some((a) => a.id === etat.id)) etat.id = (l.find((a) => avec.has(a.id)) || l[0])?.id ?? null;
  $("article").innerHTML = l.length
    ? optArticles(l, (a) => `${esc(a.reference)} — ${esc(a.designation)}${avec.has(a.id) ? "" : " (sans historique)"}`)
    : '<option value="">Aucun article trouvé</option>';
  if (etat.id !== null) $("article").value = etat.id;
  const an = D().demandes.map((d) => d.annee), ici = new Date().getFullYear();
  const min = an.length ? Math.min(...an) + 1 : ici, max = an.length ? Math.max(...an) : ici;
  if (etat.annee === null) etat.annee = max + 1;
  const choix = [];
  for (let a = min; a <= max + 5; a++) choix.push(a);
  if (!choix.includes(etat.annee)) etat.annee = max + 1;
  $("annee").innerHTML = choix.map((a) => `<option>${a}</option>`).join("");
  $("annee").value = etat.annee;
}

// ---------- Onglets ----------
function ouvrir(o) {
  etat.onglet = ONGLETS.includes(o) ? o : "donnees";
  document.querySelectorAll(".tabs button").forEach((b) => {
    const actif = b.dataset.tab === etat.onglet;
    b.setAttribute("aria-selected", actif); b.tabIndex = actif ? 0 : -1;
  });
  ONGLETS.forEach((x) => { $("tab-" + x).hidden = x !== etat.onglet; });
  $("field-annee").hidden = !["prevision", "besoins", "composants"].includes(etat.onglet);
  $("field-type").hidden = etat.onglet === "besoins";
  $("field-article").hidden = ["besoins", "composants", "archives"].includes(etat.onglet);
  history.replaceState(null, "", "#" + etat.onglet);
  afficher();
}
function afficher() {
  Object.values(charts).forEach((c) => c.destroy()); charts = {};
  $("demo-banner").hidden = !etat.demo;
  $("choix-saisie").hidden = !peutEcrire();
  $("btn-demo").hidden = !!etat.demo;
  majFiltres();
  ({ donnees: vueDonnees, analyse: vueAnalyse, prevision: vuePrevision, besoins: vueBesoins, composants: vueComposants, archives: vueArchives })[etat.onglet]();
}
function tracer(id, config) { charts[id] = new Chart($(id), config); }
const vide = (titre, texte) => `<div class="panel vide"><h2>${titre}</h2><p>${texte}</p></div>`;
const stat = (l, v, s) => `<div class="stat"><span>${l}</span><strong>${v}</strong>${s ? `<small>${s}</small>` : ""}</div>`;

// ---------- Graphiques ----------
function options(a, { legende = true, zero = true } = {}) {
  return {
    responsive: true, maintainAspectRatio: false, animation: false, interaction: { mode: "index", intersect: false },
    plugins: {
      legend: { display: legende, position: "top", align: "start",
        labels: { boxWidth: 22, boxHeight: 2, color: "#1F2937", font: { family: "Inter, sans-serif", size: 12 }, filter: (i) => !i.text.startsWith("_") } },
      tooltip: { filter: (i) => i.parsed.y !== null && !i.dataset.label.startsWith("_"),
        callbacks: { label: (i) => ` ${i.dataset.label} : ${q(i.parsed.y, a)} ${a?.unite || ""}` } },
    },
    scales: {
      x: { grid: { display: false }, ticks: { color: "#6B7280", maxRotation: 0, autoSkipPadding: 14, font: { size: 11 } } },
      y: { beginAtZero: zero, border: { display: false }, grid: { color: "#EEF0F3" }, title: { display: true, text: "Quantité (" + (a?.unite || "pièce") + ")", color: "#6B7280", font: { size: 11 } },
        ticks: { color: "#6B7280", font: { size: 11 }, callback: (v) => nf(v, 2) } },
    },
  };
}
const ligne = (label, data, color, extra = {}) => ({ type: "line", label, data, borderColor: color, backgroundColor: color, borderWidth: 2, pointRadius: 0, pointHoverRadius: 5, tension: 0, ...extra });
const etendue = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);

function grapheHistorique(an, a) {
  const T = etendue(an.debut, an.fin), v = new Map(an.serie.map((p) => [p.t, p.y]));
  return { data: { labels: T.map(libT), datasets: [ligne("Demande réelle", T.map((t) => v.get(t) ?? null), COUL.reel, { pointRadius: T.length <= 48 ? 2.5 : 0 })] }, options: options(a, { legende: false }) };
}
function grapheSaison(an, a) {
  return { type: "bar", data: { labels: COURT, datasets: [{ label: "Demande moyenne du mois", data: an.moyMois, backgroundColor: COUL.reel, borderRadius: 4, maxBarThickness: 34 }] }, options: options(a, { legende: false }) };
}
function grapheModeles(an, a) {
  const T = etendue(an.debut, an.fin), v = new Map(an.serie.map((p) => [p.t, p.y])), c = an.choix;
  const ds = [ligne("Demande réelle", T.map((t) => v.get(t) ?? null), COUL.reel)];
  if (c.additif) ds.push(ligne("Modèle additif", T.map((t) => Math.max(0, c.additif.f(t))), COUL.add, { borderDash: [6, 4] }));
  if (c.multiplicatif) ds.push(ligne("Modèle multiplicatif", T.map((t) => Math.max(0, c.multiplicatif.f(t))), COUL.mul, { borderDash: [2, 3] }));
  return { data: { labels: T.map(libT), datasets: ds }, options: options(a) };
}
function grapheErreurs(an, a) {
  const c = an.choix, bar = (label, m, color) => ({ type: "bar", label, data: an.serie.map((p) => p.y - Math.max(0, m.f(p.t))), backgroundColor: color, borderRadius: 2, maxBarThickness: 10 });
  const ds = [];
  if (c.additif) ds.push(bar("Erreur additif", c.additif, COUL.add));
  if (c.multiplicatif) ds.push(bar("Erreur multiplicatif", c.multiplicatif, COUL.mul));
  const o = options(a); o.plugins.legend.labels.boxHeight = 10; o.plugins.legend.labels.boxWidth = 10; o.scales.y.title.text = "Réel − modèle";
  return { type: "bar", data: { labels: an.serie.map((p) => libT(p.t)), datasets: ds }, options: o };
}
function graphePrevision(pr, a, lignes) {
  const s = P.serie(lignes), v = new Map(s.map((p) => [p.t, p.y])), d0 = P.indice(pr.annee, 1);
  const T = etendue(Math.max(s[0].t, d0 - 48), Math.max(d0 + 11, s[s.length - 1].t));
  const L = (t) => (t >= d0 && t < d0 + 12 && !pr.lignes[t - d0].connu ? pr.lignes[t - d0] : null);
  const avant = pr.fin; // on relie la prévision au dernier mois réel
  const prevu = T.map((t) => (L(t) ? L(t).prevision : t === avant && t === d0 - 1 + pr.lignes.filter((l) => l.connu).length ? v.get(t) : null));
  const ds = [ligne("Demande réelle", T.map((t) => v.get(t) ?? null), COUL.reel, { pointRadius: 2 }),
    ligne("Prévision", prevu, COUL.prevu, { borderDash: [6, 4], pointRadius: T.map((t) => (L(t) ? 3 : 0)), pointStyle: "rectRot" })];
  if (pr.lignes.some((l) => l.bas !== null)) {
    ds.push(ligne("_haut", T.map((t) => L(t)?.haut ?? null), "transparent", { pointHoverRadius: 0, fill: false }));
    ds.push({ ...ligne("Intervalle de prévision à 95 %", T.map((t) => L(t)?.bas ?? null), "transparent", { pointHoverRadius: 0 }), backgroundColor: COUL.bande, fill: "-1" });
  }
  const o = options(a);
  o.plugins.legend.labels.generateLabels = (ch) => Chart.defaults.plugins.legend.labels.generateLabels(ch).map((l) =>
    l.text.startsWith("Intervalle") ? { ...l, strokeStyle: COUL.bande, fillStyle: COUL.bande, lineWidth: 8 } : l);
  o.plugins.tooltip.filter = (i) => i.parsed.y !== null && !i.dataset.label.startsWith("_") && !i.dataset.label.startsWith("Intervalle") && !(i.datasetIndex === 1 && !L(T[i.dataIndex]));
  o.plugins.tooltip.callbacks.afterBody = (it) => { const l = it[0] && L(T[it[0].dataIndex]); return l && l.bas !== null ? [`Intervalle à 95 % : ${q(l.bas, a)} à ${q(l.haut, a)}`] : []; };
  return { data: { labels: T.map(libT), datasets: ds }, options: o };
}

// ---------- 1. Données ----------
function vueDonnees() {
  const ed = peutEcrire(), l = etat.id === null ? [] : demandesDe(etat.id).sort((x, y) => y.annee - x.annee || y.mois - x.mois), a = art(etat.id);
  document.querySelectorAll(".col-edit").forEach((c) => { c.hidden = !ed; });
  if (!D().articles.length) $("rows").innerHTML = '<tr><td colspan="7" class="empty">Aucun article. Ajoutez d\'abord vos produits dans « Articles et nomenclatures ».</td></tr>';
  else $("rows").innerHTML = l.length ? l.map((d) => `<tr><td class="ref">${esc(a.reference)}</td><td>${esc(a.designation)}</td><td>${lib(d.annee, d.mois)}</td><td class="num">${nf(d.quantite, 3)}</td><td>${esc(a.unite)}</td>
      <td>${{ manuel: "Saisie", excel: "Excel", demo: "Démonstration" }[d.source]}</td>${ed ? `<td class="actions"><button class="btn-link" data-edit="${d.id}">Modifier</button><button class="btn-link danger" data-del="${d.id}">Supprimer</button></td>` : ""}</tr>`).join("")
    : `<tr><td colspan="7" class="empty">Aucune demande enregistrée pour cet article.</td></tr>`;
  $("count").textContent = `${l.length} mois pour cet article · ${nf(D().demandes.length)} au total`;
}

function ouvrirForm(d) {
  editId = d ? d.id : null;
  $("dlg-title").textContent = d ? "Modifier la demande" : "Ajouter une demande";
  $("f-article").innerHTML = optArticles(etat.articles, (a) => `${esc(a.reference)} — ${esc(a.designation)}`);
  $("f-article").value = d?.article_id ?? etat.id ?? "";
  const der = demandesDe(Number($("f-article").value)).map((x) => P.indice(x.annee, x.mois));
  const now = new Date(), t = d ? P.indice(d.annee, d.mois) : Math.min(der.length ? Math.max(...der) + 1 : Infinity, P.indice(now.getFullYear(), now.getMonth() + 1));
  $("f-mois").value = P.moisDe(t); $("f-annee").value = P.anneeDe(t); $("f-qte").value = d?.quantite ?? "";
  $("dlg-error").hidden = true; majUnite();
  if (!$("dlg").open) $("dlg").showModal();
  $("f-qte").focus();
}
const majUnite = () => { const a = etat.articles.find((x) => x.id === Number($("f-article").value)); $("f-unite").textContent = a ? `(${a.unite})` : ""; };
function erreurForm(t) { $("dlg-error").className = "alert"; $("dlg-error").textContent = t; $("dlg-error").hidden = false; }

$("form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const row = { article_id: Number($("f-article").value), annee: Number($("f-annee").value), mois: Number($("f-mois").value), quantite: Number($("f-qte").value) };
  const now = new Date();
  if (P.indice(row.annee, row.mois) > P.indice(now.getFullYear(), now.getMonth() + 1)) return erreurForm("Cette période est dans le futur : l'historique ne contient que des demandes passées.");
  $("btn-save").disabled = true;
  const { error } = editId !== null
    ? await sb.from("demandes_historique").update(row).eq("id", editId)
    : await sb.from("demandes_historique").insert({ ...row, source: "manuel" });
  $("btn-save").disabled = false;
  if (error) return erreurForm(error.code === "23505" ? "Une demande existe déjà pour cet article et ce mois. Modifiez-la dans le tableau." : "Enregistrement impossible : " + messageErreur(error));
  const ajout = editId === null;
  viser(row.article_id);
  await charger(); afficher();
  if (ajout) { // saisie en série : on propose le mois suivant
    ouvrirForm(null);
    $("dlg-error").className = "alert success"; $("dlg-error").textContent = lib(row.annee, row.mois) + " enregistré."; $("dlg-error").hidden = false;
  } else $("dlg").close();
});
$("btn-cancel").addEventListener("click", () => $("dlg").close());
$("f-article").addEventListener("change", majUnite);
$("btn-new").addEventListener("click", () => {
  if (!etat.articles.length) return alerte("Ajoutez d'abord vos produits dans « Articles et nomenclatures ».");
  ouvrirForm(null);
});
$("rows").addEventListener("click", async (e) => {
  const m = e.target.closest("[data-edit]"), s = e.target.closest("[data-del]");
  if (m) ouvrirForm(etat.demandes.find((d) => d.id === Number(m.dataset.edit)));
  if (s) {
    const d = etat.demandes.find((x) => x.id === Number(s.dataset.del));
    if (!confirm(`Supprimer la demande de ${lib(d.annee, d.mois)} (${art(d.article_id).reference}) ?`)) return;
    const { error } = await sb.from("demandes_historique").delete().eq("id", d.id);
    if (error) return alerte("Suppression impossible : " + messageErreur(error));
    await charger(); afficher();
  }
});

// ---------- Import Excel ----------
$("btn-modele").addEventListener("click", () => {
  if (!biblio("XLSX")) return;
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet([["Référence", "Désignation", "Période", "Quantité demandée"], ...etat.articles.filter((a) => etat.type === "tous" || a.type === etat.type).map((a) => [a.reference, a.designation, "", ""])]);
  ws["!cols"] = [{ wch: 16 }, { wch: 34 }, { wch: 14 }, { wch: 20 }];
  XLSX.utils.book_append_sheet(wb, ws, "Demandes");
  const aide = XLSX.utils.aoa_to_sheet([["Une ligne par article et par mois."], ["Période acceptée : 2025-03, 03/2025, 15/03/2025, mars 2025 ou une date Excel."],
    ["Demande nulle : écrire 0. Une case vide est signalée comme erreur."], ["La référence doit exister dans « Articles et nomenclatures » (produit ou composant)."]]);
  aide["!cols"] = [{ wch: 80 }];
  XLSX.utils.book_append_sheet(wb, aide, "Aide");
  XLSX.writeFile(wb, "modele_historique_demandes.xlsx");
});
function biblio(nom) {
  if (nom === "XLSX" ? window.XLSX : window.jspdf) return true;
  alerte("La bibliothèque nécessaire n'a pas pu être chargée. Vérifiez la connexion Internet puis rechargez la page.");
  return false;
}
$("file").addEventListener("change", async () => {
  const f = $("file").files[0]; $("file").value = "";
  if (!f || !biblio("XLSX")) return;
  if (!/\.xlsx?$/i.test(f.name)) return alerte("Choisissez un fichier .xlsx ou .xls.");
  if (f.size > 10 * 1024 * 1024) return alerte("Fichier trop lourd (10 Mo maximum).");
  try {
    const wb = XLSX.read(await f.arrayBuffer(), { type: "array" });
    imp = { nom: f.name, wb };
  } catch (e) { console.error(e); return alerte("Ce fichier ne peut pas être lu. Vérifiez qu'il s'agit bien d'un classeur Excel non protégé."); }
  alerte("");
  $("imp-nom").textContent = f.name;
  $("imp-feuille").innerHTML = imp.wb.SheetNames.map((n) => `<option>${esc(n)}</option>`).join("");
  $("import-panel").hidden = false;
  lireFeuille();
  $("import-panel").scrollIntoView({ block: "start" });
});
function lireFeuille() {
  const ws = imp.wb.Sheets[$("imp-feuille").value];
  // blankrows : garde les numéros de ligne d'Excel ; date1904 : anciens fichiers Mac
  const g = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: null, blankrows: true });
  const dec0 = ws["!ref"] ? XLSX.utils.decode_range(ws["!ref"]).s.r : 0;
  imp.grille = [...Array(dec0).fill([]), ...g];
  imp.d1904 = !!imp.wb.Workbook?.WBProps?.date1904;
  $("imp-entete").value = I.trouverEntete(imp.grille) + 1;
  lireEntete();
}
function lireEntete() {
  const i = Math.max(0, Math.min(imp.grille.length - 1, Number($("imp-entete").value) - 1 || 0));
  imp.entete = i;
  const t = Array.from(imp.grille[i] || []), larg = Math.max(0, ...imp.grille.map((l) => l.length));
  while (t.length < larg) t.push(null);
  imp.titres = t;
  Object.assign(imp, I.proposer(t));
  $("imp-format").value = imp.large ? "large" : "lignes";
  champsImport(); controlerImport();
}
function champsImport() {
  const ch = imp.large ? [["reference", "Référence *"], ["designation", "Désignation"]]
    : [["reference", "Référence *"], ["designation", "Désignation"], ["periode", "Date ou période"], ["annee", "Année (si séparée)"], ["mois", "Mois (si séparé)"], ["quantite", "Quantité demandée *"]];
  $("imp-map").innerHTML = ch.map(([k, l]) => `<div class="field"><label for="map-${k}">${l}</label><select id="map-${k}" class="select" data-map="${k}"><option value="-1">— Aucune —</option>${
    imp.titres.map((h, i) => `<option value="${i}"${imp.map[k] === i ? " selected" : ""}>${esc(I.vide(h) ? "Colonne " + XLSX.utils.encode_col(i) : h)}</option>`).join("")}</select></div>`).join("");
}
function controlerImport() {
  let g = imp.grille;
  if (imp.d1904 && !imp.large && imp.map.periode > -1) g = g.map((l) => { const c = [...l]; if (typeof c[imp.map.periode] === "number") c[imp.map.periode] += 1462; return c; });
  const r = I.controler(g, { map: imp.map, large: imp.large, colonnesMois: imp.colonnesMois, entete: imp.entete, doublons: $("imp-doublons").value, articles: etat.articles, maintenant: new Date() });
  Object.assign(imp, r);
  const n = (e) => r.lignes.filter((x) => x.etat === e).length;
  const dejaCle = new Set(etat.demandes.map((d) => d.article_id + "|" + d.annee + "|" + d.mois));
  const deja = r.demandes.filter((d) => dejaCle.has(d.article.id + "|" + d.annee + "|" + d.mois)).length;
  $("imp-bilan").innerHTML = stat("Lignes lues", nf(r.lignes.length)) + stat("Erreurs", nf(n("erreur")), "non importées") + stat("Doublons", nf(n("cumul") + n("ignore")), "additionnés ou ignorés") +
    stat("Mois à enregistrer", nf(r.demandes.length), `${new Set(r.demandes.map((d) => d.article.id)).size} article(s), ${deja} mois déjà connus`);
  $("imp-valider").disabled = !r.demandes.length;
  $("imp-valider").textContent = r.demandes.length ? `Enregistrer ${nf(r.demandes.length)} mois` : "Rien à enregistrer";
  apercu();
}
function apercu() {
  const l = imp.lignes.filter((x) => !$("imp-pb").checked || x.etat !== "ok"), MAX = 300;
  $("imp-rows").innerHTML = l.slice(0, MAX).map((r) => `<tr><td>${r.ligne}</td><td class="ref">${esc(r.reference)}</td><td>${esc(r.designation || r.article?.designation)}</td><td>${r.periode ? lib(r.periode.annee, r.periode.mois) : esc(r.brut) || "–"}</td>
    <td class="num">${r.quantite === null ? esc(r.q) || "–" : nf(r.quantite, 3)}</td><td class="etat ${r.etat}">${esc(r.message) || "Valide"}</td></tr>`).join("") || '<tr><td colspan="6" class="empty">Aucune ligne à afficher.</td></tr>';
  $("imp-count").textContent = l.length > MAX ? `Aperçu des ${MAX} premières lignes sur ${nf(l.length)}. Toutes les lignes sont contrôlées.` : "";
}
$("imp-feuille").addEventListener("change", lireFeuille);
$("imp-entete").addEventListener("change", lireEntete);
$("imp-format").addEventListener("change", () => {
  imp.large = $("imp-format").value === "large";
  imp.colonnesMois = imp.titres.map((h, i) => ({ i, p: I.lirePeriode(h) })).filter((x) => x.p);
  champsImport(); controlerImport();
});
$("imp-map").addEventListener("change", (e) => { imp.map[e.target.dataset.map] = Number(e.target.value); controlerImport(); });
$("imp-doublons").addEventListener("change", controlerImport);
$("imp-pb").addEventListener("change", apercu);
$("imp-annuler").addEventListener("click", () => { imp = null; $("import-panel").hidden = true; });

$("imp-valider").addEventListener("click", async () => {
  $("imp-valider").disabled = true; $("imp-valider").textContent = "Enregistrement…";
  try {
    const mode = $("imp-existant").value;
    // Relecture juste avant l'écriture : un autre utilisateur a pu modifier l'historique
    const deja = new Map((await lireDemandes()).map((d) => [d.article_id + "|" + d.annee + "|" + d.mois, d.quantite]));
    const rows = imp.demandes.map((d) => ({ article_id: d.article.id, annee: d.annee, mois: d.mois, quantite: d.quantite, source: "excel" }))
      .filter((r) => mode !== "garder" || !deja.has(r.article_id + "|" + r.annee + "|" + r.mois))
      .map((r) => (mode === "ajouter" ? { ...r, quantite: r.quantite + (deja.get(r.article_id + "|" + r.annee + "|" + r.mois) || 0) } : r));
    if (rows.length) { // un seul appel : tout est enregistré, ou rien
      const { error } = await sb.from("demandes_historique").upsert(rows, { onConflict: "article_id,annee,mois" });
      if (error) throw error;
    }
    const ids = [...new Set(rows.map((r) => r.article_id))];
    imp = null; $("import-panel").hidden = true;
    if (ids.length) viser(ids[0]);
    etat.annee = null;
    await charger();
    let maj = 0, texteMaj = "";
    try { maj = await actualiserPrevisions(ids); } catch (e) { console.error(e); texteMaj = " Les prévisions enregistrées n'ont pas pu être mises à jour : " + messageErreur(e); }
    afficher();
    alerte(`${nf(rows.length)} mois enregistrés pour ${ids.length} article(s).` + (maj ? ` ${maj} prévision(s) enregistrée(s) mise(s) à jour, les anciennes versions sont conservées.` : "") + texteMaj, "success");
  } catch (e) {
    console.error(e);
    alerte("Importation impossible, rien n'a été enregistré : " + messageErreur(e));
    controlerImport();
  }
});

// Après un import : nouvelle version des prévisions déjà enregistrées, pour les années non terminées
async function actualiserPrevisions(ids) {
  const cles = new Set(etat.previsions.filter((p) => ids.includes(p.article_id)).map((p) => p.article_id + "|" + p.annee)), rows = [];
  for (const c of cles) {
    const [id, an] = c.split("|").map(Number), pr = P.prevoir(demandesDe(id), an, dec(art(id)));
    if (!pr.erreur && !pr.complete) rows.push(versBase(pr, id, "automatique"));
  }
  if (!rows.length) return 0;
  const { error } = await sb.from("previsions").insert(rows);
  if (error) throw error;
  etat.previsions = await lirePrevisions();
  return rows.length;
}

// ---------- 2. Analyse ----------
function blocVerdict(c) {
  return `<div class="panel verdict"><span class="mot">${c.statut === "NON DÉTERMINÉ" ? "Modèle non déterminé" : c.statut}</span><div><p>${esc(c.raison)}</p>${
    c.statut === "NON DÉTERMINÉ" && c.modele ? `<p><strong>Méthode alternative utilisée :</strong> ${esc(c.methode)}.</p>` : ""}</div></div>`;
}
function vueAnalyse() {
  const a = art(etat.id), an = a && P.analyser(demandesDe(a.id));
  if (!an) { $("analyse").innerHTML = vide("Pas encore d'historique", "Ajoutez ou importez des demandes pour cet article dans l'onglet Données."); return; }
  const c = an.choix, tr = c.tendance, sig = tr && an.serie.length >= 12 && tr.p < 0.05, notes = [];
  if (an.manquants.length) notes.push(`${an.manquants.length} mois manquant(s) : ${an.manquants.slice(0, 8).map((m) => lib(m.annee, m.mois)).join(", ")}${an.manquants.length > 8 ? "…" : ""}. Ils sont ignorés par le calcul. Si la demande était nulle, saisissez 0.`);
  const now = new Date();
  if (an.fin === P.indice(now.getFullYear(), now.getMonth() + 1)) notes.push("Le dernier mois est le mois en cours : sa quantité est peut-être incomplète.");
  const max = Math.max(...an.serie.map((p) => p.y)) || 1;
  const cellule = (v) => (v === null ? '<td class="muted">–</td>' : `<td style="background:rgba(47,95,179,${(0.28 * v / max).toFixed(3)})">${q(v, a)}</td>`);
  const coef = c.multiplicatif && c.statut === "MULTIPLICATIF" ? c.multiplicatif : c.additif;
  $("analyse").innerHTML = `
    <div class="stat-row">
      ${stat("Total demandé", q(an.total, a), `${an.serie.length} mois observés`)}
      ${stat("Moyenne mensuelle", q(an.moyenne, a), esc(a.unite))}
      ${stat("Tendance", !tr ? "–" : sig ? (tr.pente > 0 ? "+" : "−") + nf(Math.abs(tr.pente), 1) + " / mois" : "Stable", !tr ? "" : an.serie.length < 12 ? "moins de 12 mois" : pval(tr.p))}
      ${stat("Saisonnalité", c.saison ? (c.saison.p < 0.05 ? "Présente" : "Non démontrée") : "Non mesurable", c.saison ? `${pval(c.saison.p)} · explique ${nf(100 * c.saison.force)} % des écarts` : "24 mois nécessaires")}
    </div>
    ${notes.length ? `<ul class="notes">${notes.map((n) => `<li>${n}</li>`).join("")}</ul>` : ""}
    ${blocVerdict(c)}
    <div class="panel"><h2>Historique des demandes</h2><div class="chart"><canvas id="c-hist" role="img" aria-label="Évolution mensuelle de la demande"></canvas></div></div>
    <div class="panel"><h2>Saisonnalité</h2><p>Demande moyenne de chaque mois de l'année. Le tableau donne le détail par année.</p><div class="chart"><canvas id="c-saison" role="img" aria-label="Demande moyenne par mois"></canvas></div>
      <div class="table-wrap"><table class="data-table compact heat"><thead><tr><th>Année</th>${COURT.map((m) => `<th class="num">${m}</th>`).join("")}<th class="num">Total</th><th class="num">Évolution</th></tr></thead><tbody>
        ${an.annees.map((y) => `<tr><td style="text-align:left"><strong>${y.annee}</strong></td>${y.mois.map(cellule).join("")}<td><strong>${q(y.total, a)}</strong></td><td>${y.evolution === null ? "–" : (y.evolution > 0 ? "+" : "") + pc(y.evolution)}</td></tr>`).join("")}
        ${coef && c.saison.p < 0.05 ? `<tr><td style="text-align:left">Coefficient ${coef.type}</td>${coef.S.map((s) => `<td>${coef.type === "additif" ? (s > 0 ? "+" : "") + nf(s, dec(a) || 0) : "× " + nf(s, 2)}</td>`).join("")}<td></td><td></td></tr>` : ""}
      </tbody></table></div></div>
    <div class="panel"><h2>Comparaison des modèles</h2>${c.additif ? `
      <div class="chart"><canvas id="c-mod" role="img" aria-label="Demande réelle, modèle additif et modèle multiplicatif"></canvas></div>
      <h3>Erreur de chaque modèle, mois par mois</h3><div class="chart small"><canvas id="c-err" role="img" aria-label="Erreurs mensuelles des deux modèles"></canvas></div>
      ${tableErreurs(an, a)}` : `<p>${esc(c.raison)}</p>`}</div>
    <div class="panel"><h2>Variations importantes</h2>${an.variations.length ? `<p>Mois où la demande s'écarte fortement du niveau attendu. À vérifier : erreur de saisie, commande exceptionnelle ou rupture.</p>
      <div class="table-wrap"><table class="data-table compact"><thead><tr><th>Période</th><th class="num">Demande réelle</th><th class="num">Niveau attendu</th><th class="num">Écart</th></tr></thead><tbody>
      ${an.variations.map((v) => `<tr><td>${lib(v.annee, v.mois)}</td><td class="num">${q(v.reel, a)}</td><td class="num">${q(v.attendu, a)}</td><td class="num">${v.reel > v.attendu ? "+" : "−"}${q(Math.abs(v.reel - v.attendu), a)}</td></tr>`).join("")}</tbody></table></div>`
      : `<p>${an.serie.length < 12 ? "Il faut au moins 12 mois pour les détecter." : "Aucune variation inhabituelle détectée."}</p>`}</div>`;
  tracer("c-hist", grapheHistorique(an, a)); tracer("c-saison", grapheSaison(an, a));
  if (c.additif) { tracer("c-mod", grapheModeles(an, a)); tracer("c-err", grapheErreurs(an, a)); }
}
function lignesErreurs(an, a) {
  const c = an.choix, p = an.precision, f = (nom, e) => [nom, e ? nf(e.mae, 1) : "–", e ? nf(e.rmse, 1) : "–", e ? pc(e.mape) : "–"];
  const l = [f("Additif, sur l'historique", c.errAdd), f("Multiplicatif, sur l'historique", c.errMul)];
  if (p?.type === "test") l.push(f("Additif, test sur les 12 derniers mois", p.additif), f("Multiplicatif, test sur les 12 derniers mois", p.multiplicatif));
  return l;
}
const tableErreurs = (an, a) => `<div class="table-wrap"><table class="data-table compact"><thead><tr><th>Modèle</th><th class="num">MAE</th><th class="num">RMSE</th><th class="num">MAPE</th></tr></thead><tbody>${
  lignesErreurs(an, a).map((l) => `<tr><td>${l[0]}</td>${l.slice(1).map((x) => `<td class="num">${x}</td>`).join("")}</tr>`).join("")}</tbody></table></div>
  <p class="count">MAE et RMSE en ${esc(a.unite)}. Plus la valeur est basse, meilleur est le modèle.${an.precision?.type === "test" ? " Le test cache les 12 derniers mois et les prévoit avec le reste de l'historique." : ""}</p>`;

// ---------- 3. Prévision ----------
function notesPrevision(pr) {
  const n = [];
  if (pr.complete) n.push(`${pr.annee} est déjà connue : la prévision utilise seulement les mois d'avant ${pr.annee}, pour la comparer au réel.`);
  if (pr.partielle) n.push(`Les mois déjà connus de ${pr.annee} sont repris tels quels. Seuls les autres mois sont prévus.`);
  if (pr.horizon > 2) n.push(`${pr.annee} est loin du dernier mois connu (${lib(P.anneeDe(pr.fin), P.moisDe(pr.fin))}) : la prévision est fragile.`);
  if (pr.negatif) n.push("La tendance mène à des quantités négatives : elles sont ramenées à 0.");
  if (pr.precision?.type !== "test") n.push("La précision est mesurée sur l'historique qui a servi au calcul, donc plutôt optimiste. Avec 36 mois d'historique, un vrai test est fait.");
  if (pr.precision?.mapeMoisExclus) n.push(`MAPE calculé sans ${pr.precision.mapeMoisExclus} mois à demande nulle (division par 0 impossible).`);
  return n;
}
function vuePrevision() {
  const a = art(etat.id), dem = a ? demandesDe(a.id) : [];
  if (!dem.length) { $("prevision").innerHTML = vide("Pas encore d'historique", "Ajoutez ou importez des demandes pour cet article dans l'onglet Données."); return; }
  const pr = P.prevoir(dem, etat.annee, dec(a));
  if (pr.erreur) { $("prevision").innerHTML = vide("Prévision impossible", esc(pr.erreur)); return; }
  const n = notesPrevision(pr), p = pr.precision;
  $("prevision").innerHTML = `
    <div class="actions-bar">${peutEcrire() ? '<button id="pr-save" class="btn-primary btn-small">Enregistrer cette prévision</button>' : ""}
      <button id="pr-xls" class="btn-outline">Exporter en Excel</button><button id="pr-pdf" class="btn-outline">Exporter en PDF</button></div>
    <div class="stat-row">
      ${stat("Total prévu " + pr.annee, q(pr.total, a), esc(a.unite))}
      ${stat("Moyenne mensuelle", q(pr.moyenne, a), esc(a.unite))}
      ${stat("Mois de forte demande", pr.moisFort ? pr.moisFort.nom : "Aucun", pr.moisFort ? q(pr.moisFort.prevision, a) : "prévision constante")}
      ${stat("Mois de faible demande", pr.moisFaible ? pr.moisFaible.nom : "Aucun", pr.moisFaible ? q(pr.moisFaible.prevision, a) : "prévision constante")}
    </div>
    <div class="stat-row">${stat("MAE", nf(p.mae, 1), esc(a.unite))}${stat("RMSE", nf(p.rmse, 1), esc(a.unite))}${stat("MAPE", pc(p.mape), p.type === "test" ? "test sur 12 mois cachés" : "sur l'historique")}
      ${pr.ecartReel ? stat("Écart au réel " + pr.annee, pc(pr.ecartReel.mape), "MAPE sur 12 mois") : ""}</div>
    ${n.length ? `<ul class="notes">${n.map((x) => `<li>${x}</li>`).join("")}</ul>` : ""}
    ${blocVerdict(pr.choix)}
    <div class="panel"><h2>Demande réelle et prévision ${pr.annee}</h2><div class="chart"><canvas id="c-prev" role="img" aria-label="Demande réelle et prévision"></canvas></div></div>
    <div class="table-wrap"><table class="data-table compact"><thead><tr><th>Mois</th><th class="num">Quantité historique</th><th class="num">Quantité prévisionnelle</th><th class="num">Intervalle à 95 %</th></tr></thead><tbody>
      ${pr.lignes.map((l) => `<tr${l.connu ? ' class="est-reel"' : ""}><td>${l.nom}</td><td class="num">${q(l.historique, a)}</td><td class="num">${l.connu ? q(l.prevision, a) + " (réel)" : `<strong>${q(l.prevision, a)}</strong>`}</td><td class="num">${l.bas === null ? "–" : q(l.bas, a) + " à " + q(l.haut, a)}</td></tr>`).join("")}
      </tbody><tfoot><tr><td>TOTAL</td><td class="num">${q(pr.totalHistorique, a)}</td><td class="num">${q(pr.total, a)}</td><td></td></tr></tfoot></table></div>`;
  tracer("c-prev", graphePrevision(pr, a, dem));
  $("pr-xls").onclick = () => exporterExcel(a, pr);
  $("pr-pdf").onclick = () => exporterPDF(a, pr);
  if ($("pr-save")) $("pr-save").onclick = async (e) => {
    e.target.disabled = true;
    const { error } = await sb.from("previsions").insert(versBase(pr, a.id, "manuel"));
    if (error) { e.target.disabled = false; return alerte("Enregistrement impossible : " + messageErreur(error)); }
    etat.previsions = await lirePrevisions();
    e.target.textContent = "Prévision enregistrée";
    alerte(`Prévision ${pr.annee} de ${a.reference} enregistrée.`, "success");
  };
}
const arr3 = (v) => (Number.isFinite(v) ? Math.round(v * 1000) / 1000 : null);
const date1 = (t) => `${P.anneeDe(t)}-${String(P.moisDe(t)).padStart(2, "0")}-01`;
function versBase(pr, id, origine) {
  return { article_id: id, annee: pr.annee, modele: pr.choix.statut, methode: pr.choix.methode, total: arr3(pr.total),
    mae: arr3(pr.precision?.mae), rmse: arr3(pr.precision?.rmse), mape: arr3(pr.precision?.mape), hist_debut: date1(pr.debut), hist_fin: date1(pr.fin), origine,
    lignes: pr.lignes.map((l) => ({ mois: l.mois, prevision: l.prevision, bas: l.bas, haut: l.haut, connu: l.connu })) };
}

// ---------- 4. Besoins en composants ----------
// Prévision de chaque produit fini × nomenclature (tous niveaux) = quantité brute à acheter
function calculerBesoins() {
  const produits = D().articles.filter((a) => a.type === "produit"), ids = new Set(produits.map((a) => a.id));
  const plans = [], sans = [];
  for (const a of produits) {
    const d = demandesDe(a.id), pr = d.length ? P.prevoir(d, etat.annee, dec(a)) : null;
    if (pr && !pr.erreur) plans.push({ id: a.id, a, pr, mois: pr.lignes.map((l) => l.prevision) }); else sans.push(a);
  }
  const { composants, sansNomenclature } = P.besoins(plans, D().nomenclatures, (id) => ids.has(id));
  const lignes = [...composants].map(([id, b]) => {
    const a = art(id), k = 10 ** dec(a), m = b.mois.map((v) => Math.ceil(Math.round(v * k * 1e6) / 1e6) / k); // arrondi au-dessus : on n'achète pas 0,4 vis
    return { a, mois: m, total: m.reduce((s, v) => s + v, 0), produits: [...b.produits].map(([p]) => art(p)), fournisseur: D().fournisseurs.find((f) => f.id === a.fournisseur_id)?.nom ?? "" };
  }).sort((x, y) => x.a.reference.localeCompare(y.a.reference));
  return { plans, sans, lignes, sansNomenclature: [...sansNomenclature].map(art) };
}
function vueBesoins() {
  const b = calculerBesoins(), f = $("filtre").value.trim().toLowerCase(), refs = (l) => l.slice(0, 8).map((a) => esc(a.reference)).join(", ") + (l.length > 8 ? "…" : "");
  if (!b.plans.length) { $("besoins").innerHTML = vide("Pas encore de prévision de produits", `Ajoutez ou importez l'historique des demandes de vos produits finis, ou choisissez une autre année que ${etat.annee}.`); return; }
  const l = b.lignes.filter((x) => !f || [x.a.reference, x.a.designation, x.fournisseur].some((t) => t.toLowerCase().includes(f))), n = [];
  if (b.sansNomenclature.length) n.push(`Sans nomenclature, donc non comptés : ${refs(b.sansNomenclature)}. Complétez-les dans « Nomenclature ».`);
  if (b.sans.length) n.push(`Produits sans prévision possible pour ${etat.annee} : ${refs(b.sans)}.`);
  if (b.plans.some((p) => p.pr.complete || p.pr.partielle)) n.push(`Une partie de ${etat.annee} est déjà passée. Pour une année entamée, les mois connus utilisent la demande réelle.`);
  n.push("Ce sont des besoins bruts : le stock disponible, les commandes en cours et le stock de sécurité ne sont pas encore déduits.");
  $("besoins").innerHTML = `
    <div class="toolbar"><p class="page-sub nomargin">Prévision ${etat.annee} de ${b.plans.length} produit(s) × quantités de la nomenclature, sous-ensembles compris.</p><button id="bes-xls" class="btn-outline">Exporter en Excel</button></div>
    <ul class="notes">${n.map((x) => `<li>${x}</li>`).join("")}</ul>
    <div class="table-wrap"><table class="data-table compact heat"><thead><tr><th>Composant</th><th>Fournisseur</th><th>Utilisé dans</th><th class="num">Total</th><th>Unité</th>${COURT.map((m) => `<th class="num">${m}</th>`).join("")}</tr></thead><tbody>
    ${l.map((x) => `<tr><td style="text-align:left"><span class="ref">${esc(x.a.reference)}</span><br>${esc(x.a.designation)}</td><td style="text-align:left">${esc(x.fournisseur) || "–"}</td><td style="text-align:left">${refs(x.produits)}</td><td><strong>${q(x.total, x.a)}</strong></td><td style="text-align:left">${esc(x.a.unite)}</td>${x.mois.map((v) => `<td>${q(v, x.a)}</td>`).join("")}</tr>`).join("") || '<tr><td colspan="17" class="empty" style="text-align:center">Aucun composant trouvé.</td></tr>'}
    </tbody></table></div>`;
  $("bes-xls").onclick = () => {
    if (!biblio("XLSX")) return;
    const wb = XLSX.utils.book_new();
    feuille(wb, "Besoins " + etat.annee, [[`Besoins bruts en composants ${etat.annee}`], [DEMO()], ["Référence", "Désignation", "Fournisseur", "Unité", "Utilisé dans", ...P.MOIS, "Total"],
      ...l.map((x) => [x.a.reference, x.a.designation, x.fournisseur, x.a.unite, x.produits.map((p) => p.reference).join(", "), ...x.mois, arr3(x.total)])], [14, 30, 22, 10, 26, ...P.MOIS.map(() => 11), 12]);
    feuille(wb, "Produits prévus", [["Référence", "Désignation", "Unité", "Modèle", ...P.MOIS, "Total"], ...b.plans.map((p) => [p.a.reference, p.a.designation, p.a.unite, p.pr.choix.statut, ...p.mois, arr3(p.pr.total)])], [14, 30, 10, 18, ...P.MOIS.map(() => 11), 12]);
    XLSX.writeFile(wb, `besoins_composants_${etat.annee}.xlsx`);
  };
}

// ---------- 5. Tous les articles ----------
const toutesPrevisions = () => articlesFiltres().map((a) => { const d = demandesDe(a.id); return { a, pr: d.length ? P.prevoir(d, etat.annee, dec(a)) : { erreur: "Pas d'historique" } }; });
function vueComposants() {
  const l = toutesPrevisions();
  $("tous-rows").innerHTML = l.map(({ a, pr }) => pr.erreur
    ? `<tr><td></td><td class="ref">${esc(a.reference)}</td><td>${esc(a.designation)}</td><td colspan="6" class="muted">${esc(pr.erreur)}</td></tr>`
    : `<tr><td><input type="checkbox" data-cmp="${a.id}" aria-label="Comparer ${esc(a.reference)}"${etat.compare.has(a.id) ? " checked" : ""}></td><td class="ref">${esc(a.reference)}</td><td>${esc(a.designation)}</td><td>${pr.choix.statut === "NON DÉTERMINÉ" ? "Non déterminé" : pr.choix.statut}</td>
      <td class="num"><strong>${q(pr.total, a)}</strong> ${esc(a.unite)}</td><td class="num">${q(pr.moyenne, a)}</td><td>${pr.moisFort?.nom ?? "–"}</td><td>${pr.moisFaible?.nom ?? "–"}</td><td class="num">${pc(pr.precision?.mape)}</td></tr>`).join("")
    || '<tr><td colspan="9" class="empty">Aucun article trouvé.</td></tr>';
  grapheComparaison();
}
function grapheComparaison() {
  charts["c-cmp"]?.destroy(); delete charts["c-cmp"];
  const sel = [...etat.compare].map(([id, slot]) => ({ a: art(id), slot, pr: art(id) && P.prevoir(demandesDe(id), etat.annee, dec(art(id))) })).filter((x) => x.a && !x.pr.erreur);
  $("cmp-panel").hidden = !sel.length;
  if (!sel.length) return;
  const unites = [...new Set(sel.map((x) => x.a.unite))];
  $("cmp-titre").textContent = `Prévisions mensuelles ${etat.annee}` + (unites.length > 1 ? " (attention : unités différentes)" : "");
  const o = options(sel[0].a);
  o.plugins.tooltip.callbacks.label = (i) => ` ${i.dataset.label} : ${q(i.parsed.y, sel[i.datasetIndex].a)} ${sel[i.datasetIndex].a.unite}`;
  o.scales.y.title.text = "Quantité" + (unites.length > 1 ? "" : ` (${unites[0]})`);
  tracer("c-cmp", { data: { labels: COURT, datasets: sel.map((x) => ligne(x.a.reference, x.pr.lignes.map((l) => l.prevision), SLOTS[x.slot], { pointRadius: 3, pointStyle: ["circle", "rectRot", "triangle", "rect"][x.slot] })) }, options: o });
}
$("tous-rows").addEventListener("change", (e) => {
  const id = Number(e.target.dataset.cmp);
  if (!e.target.checked) etat.compare.delete(id);
  else {
    const libre = [0, 1, 2, 3].find((s) => ![...etat.compare.values()].includes(s));
    if (libre === undefined) { e.target.checked = false; return alerte("Vous pouvez comparer 4 articles au maximum."); }
    etat.compare.set(id, libre);
  }
  alerte(""); grapheComparaison();
});

// ---------- 6. Prévisions enregistrées ----------
function comparerReel(p) {
  const reel = new Map(demandesDe(p.article_id).filter((d) => d.annee === p.annee).map((d) => [d.mois, d.quantite]));
  const l = p.lignes.map((x) => ({ ...x, reel: x.connu ? null : reel.get(x.mois) ?? null }));
  const k = l.filter((x) => x.reel !== null);
  return { l, k, err: P.erreurs(k.map((x) => x.reel), k.map((x) => x.prevision)), prevu: k.reduce((s, x) => s + x.prevision, 0), reel: k.reduce((s, x) => s + x.reel, 0) };
}
function vueArchives() {
  const ids = new Set(articlesFiltres().map((a) => a.id)), l = D().previsions.filter((p) => ids.has(p.article_id));
  $("arch-rows").innerHTML = l.map((p) => {
    const a = art(p.article_id), c = comparerReel(p);
    return `<tr><td>${new Date(p.created_at).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" })}${p.origine === "automatique" ? '<br><span class="muted">mise à jour automatique</span>' : ""}</td><td class="ref">${esc(a.reference)}</td><td>${esc(a.designation)}</td><td>${p.annee}</td>
      <td>${p.modele === "NON DÉTERMINÉ" ? "Non déterminé" : esc(p.modele)}</td><td class="num">${q(Number(p.total), a)}</td><td class="num">${c.k.length ? `${c.reel ? (c.prevu >= c.reel ? "+" : "") + pc(100 * (c.prevu / c.reel - 1)) : "–"} <span class="muted">(${c.k.length} mois)</span>` : "–"}</td>
      <td class="actions"><button class="btn-link" data-voir="${p.id}">Comparer au réel</button>${peutEcrire() ? `<button class="btn-link danger" data-sup="${p.id}">Supprimer</button>` : ""}</td></tr>`;
  }).join("") || `<tr><td colspan="8" class="empty">${etat.demo ? "Rien n'est enregistré en démonstration." : "Aucune prévision enregistrée. Utilisez « Enregistrer cette prévision » dans l'onglet Prévision."}</td></tr>`;
  detailArchive(l.find((p) => p.id === archiveId));
}
function detailArchive(p) {
  charts["c-arch"]?.destroy(); delete charts["c-arch"];
  if (!p) { $("arch-detail").innerHTML = ""; return; }
  const a = art(p.article_id), c = comparerReel(p);
  $("arch-detail").innerHTML = `<div class="panel" style="margin-top:20px"><h2>${esc(a.reference)} — prévision ${p.annee} comparée au réel</h2><p>${esc(p.methode)}. Historique utilisé jusqu'à ${lib(+p.hist_fin.slice(0, 4), +p.hist_fin.slice(5, 7))}.${
    c.err ? ` Sur ${c.k.length} mois : MAE ${nf(c.err.mae, 1)}, RMSE ${nf(c.err.rmse, 1)}, MAPE ${pc(c.err.mape)}.` : " Aucune demande réelle n'est encore connue pour les mois prévus."}</p>
    <div class="chart"><canvas id="c-arch" role="img" aria-label="Prévision enregistrée et demande réelle"></canvas></div>
    <div class="table-wrap"><table class="data-table compact"><thead><tr><th>Mois</th><th class="num">Prévu</th><th class="num">Réel</th><th class="num">Écart</th></tr></thead><tbody>${
      c.l.map((x) => `<tr${x.connu ? ' class="est-reel"' : ""}><td>${P.MOIS[x.mois - 1]}</td><td class="num">${q(x.prevision, a)}${x.connu ? " (déjà connu)" : ""}</td><td class="num">${q(x.reel, a)}</td><td class="num">${x.reel === null ? "–" : (x.prevision > x.reel ? "+" : "") + q(x.prevision - x.reel, a)}</td></tr>`).join("")}</tbody></table></div></div>`;
  tracer("c-arch", { data: { labels: COURT, datasets: [ligne("Demande réelle", c.l.map((x) => x.reel), COUL.reel, { pointRadius: 3 }), ligne("Prévision", c.l.map((x) => x.prevision), COUL.prevu, { borderDash: [6, 4], pointRadius: 3, pointStyle: "rectRot" })] }, options: options(a) });
}
$("arch-rows").addEventListener("click", async (e) => {
  const v = e.target.closest("[data-voir]"), s = e.target.closest("[data-sup]");
  if (v) { archiveId = Number(v.dataset.voir); detailArchive(etat.previsions.find((p) => p.id === archiveId)); $("arch-detail").scrollIntoView({ block: "nearest" }); }
  if (s) {
    if (!confirm("Supprimer définitivement cette prévision enregistrée ?")) return;
    const { error } = await sb.from("previsions").delete().eq("id", Number(s.dataset.sup));
    if (error) return alerte("Suppression impossible : " + messageErreur(error));
    etat.previsions = await lirePrevisions(); afficher();
  }
});

// ---------- Exports ----------
const nomFichier = (t) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^\w-]+/g, "_");
const DEMO = () => (etat.demo ? "DONNÉES DE DÉMONSTRATION" : "");
function feuille(wb, nom, aoa, larg) {
  const ws = XLSX.utils.aoa_to_sheet(aoa); ws["!cols"] = larg.map((wch) => ({ wch })); XLSX.utils.book_append_sheet(wb, ws, nom);
}
function exporterExcel(a, pr) {
  if (!biblio("XLSX")) return;
  const an = P.analyser(demandesDe(a.id)), wb = XLSX.utils.book_new(), p = pr.precision, r = (v) => arr3(v);
  feuille(wb, "Prévision " + pr.annee, [[`Prévision ${pr.annee} : ${a.reference} — ${a.designation}`], [DEMO()], ["Mois", "Quantité historique", "Quantité prévisionnelle", "Borne basse 95 %", "Borne haute 95 %", "Type"],
    ...pr.lignes.map((l) => [l.nom, l.historique, l.prevision, l.bas, l.haut, l.connu ? "Réel" : "Prévu"]), ["TOTAL", pr.totalHistorique, r(pr.total)]], [16, 20, 24, 18, 18, 10]);
  feuille(wb, "Indicateurs", [["Indicateur", "Valeur"], ["Référence", a.reference], ["Désignation", a.designation], ["Unité", a.unite], ["Modèle retenu", pr.choix.statut], ["Méthode de calcul", pr.choix.methode], ["Explication", pr.choix.raison],
    ["Total prévu", r(pr.total)], ["Moyenne mensuelle prévue", r(pr.moyenne)], ["Mois de forte demande", pr.moisFort?.nom ?? "Aucun"], ["Mois de faible demande", pr.moisFaible?.nom ?? "Aucun"],
    ["MAE", r(p.mae)], ["RMSE", r(p.rmse)], ["MAPE (%)", r(p.mape)], ["Mesure de la précision", p.type === "test" ? "Test sur les 12 derniers mois cachés" : "Sur l'historique utilisé"],
    ["Historique utilisé", `${lib(P.anneeDe(pr.debut), P.moisDe(pr.debut))} à ${lib(P.anneeDe(pr.fin), P.moisDe(pr.fin))}`]], [28, 90]);
  feuille(wb, "Historique", [["Année", "Mois", "Quantité demandée", "Modèle additif", "Modèle multiplicatif"], ...an.serie.map((s) => [P.anneeDe(s.t), P.MOIS[P.moisDe(s.t) - 1], s.y,
    an.choix.additif ? r(Math.max(0, an.choix.additif.f(s.t))) : null, an.choix.multiplicatif ? r(Math.max(0, an.choix.multiplicatif.f(s.t))) : null])], [10, 14, 20, 18, 20]);
  XLSX.writeFile(wb, nomFichier(`prevision_${a.reference}_${pr.annee}`) + ".xlsx");
}
$("btn-xls-tous").addEventListener("click", () => {
  if (!biblio("XLSX")) return;
  const wb = XLSX.utils.book_new(), l = toutesPrevisions();
  feuille(wb, "Prévisions " + etat.annee, [[`Prévisions ${etat.annee} des articles`], [DEMO()], ["Référence", "Désignation", "Unité", "Modèle", "Méthode", ...P.MOIS, "Total", "Moyenne", "MAPE (%)"],
    ...l.map(({ a, pr }) => pr.erreur ? [a.reference, a.designation, a.unite, pr.erreur] : [a.reference, a.designation, a.unite, pr.choix.statut, pr.choix.methode, ...pr.lignes.map((x) => x.prevision), arr3(pr.total), arr3(pr.moyenne), arr3(pr.precision.mape)])],
    [14, 30, 10, 18, 34, ...P.MOIS.map(() => 11), 12, 12, 10]);
  XLSX.writeFile(wb, `previsions_articles_${etat.annee}.xlsx`);
});

// Graphique dessiné hors écran, taille fixe, fond blanc
function image(config, w = 1100, h = 380) {
  const cv = document.createElement("canvas"); cv.width = w; cv.height = h;
  const c = new Chart(cv, { ...config, options: { ...config.options, responsive: false, devicePixelRatio: 2 },
    plugins: [{ id: "fond", beforeDraw: (ch) => { ch.ctx.save(); ch.ctx.fillStyle = "#fff"; ch.ctx.fillRect(0, 0, ch.width, ch.height); ch.ctx.restore(); } }] });
  const u = cv.toDataURL("image/jpeg", 0.92); c.destroy(); return u;
}
function exporterPDF(a, pr) {
  if (!biblio("jspdf")) return;
  const doc = new jspdf.jsPDF({ unit: "mm", format: "a4" }), W = 182, X = 14, dem = demandesDe(a.id), an = P.analyser(dem);
  const net = (s) => String(s).replace(/[\u202f\u00a0]/g, " ").replace(/−/g, "-").replace(/–/g, "-");  // caractères absents de la police PDF
  let y = 18;
  const place = (h) => { if (y + h > 282) { doc.addPage(); y = 18; } };
  const titre = (t) => { place(14); doc.setFont("helvetica", "bold").setFontSize(12).setTextColor(27, 42, 74).text(net(t), X, y); y += 6; };
  const para = (t) => { doc.setFont("helvetica", "normal").setFontSize(9.5).setTextColor(55, 65, 81); const l = doc.splitTextToSize(net(t), W); place(l.length * 4.6 + 2); doc.text(l, X, y); y += l.length * 4.6 + 3; };
  const graphe = (t, conf, h = 380) => { const mm = W * h / 1100; place(mm + 12); titre(t); doc.addImage(image(conf, 1100, h), "JPEG", X, y, W, mm); y += mm + 8; };
  const table = (head, body, foot) => { doc.autoTable({ startY: y, margin: { left: X, right: X, top: 18 }, head: [head.map(net)], body: body.map((l) => l.map(net)), foot: foot ? [foot.map(net)] : undefined, showFoot: "lastPage",
    styles: { fontSize: 9, cellPadding: 1.7, textColor: [31, 41, 55] }, headStyles: { fillColor: [27, 42, 74], textColor: 255 }, footStyles: { fillColor: [245, 179, 1], textColor: [27, 42, 74] },
    didParseCell: (c) => { if (c.column.index > 0 && head.length > 2) c.cell.styles.halign = "right"; } }); y = doc.lastAutoTable.finalY + 9; };

  doc.setFillColor(245, 179, 1).rect(0, 0, 210, 4, "F");
  doc.setFont("helvetica", "bold").setFontSize(16).setTextColor(27, 42, 74);
  const t0 = doc.splitTextToSize(net(`Prévision ${pr.annee} : ${a.reference} - ${a.designation}`), W); doc.text(t0, X, y); y += t0.length * 7;
  para(`Smart Armiky, approvisionnement intelligent. Édité le ${new Date().toLocaleDateString("fr-FR")}. Historique de ${lib(P.anneeDe(pr.debut), P.moisDe(pr.debut))} à ${lib(P.anneeDe(pr.fin), P.moisDe(pr.fin))}.`);
  if (etat.demo) { doc.setFont("helvetica", "bold").setFontSize(11).setTextColor(185, 28, 28).text("DONNÉES DE DÉMONSTRATION : valeurs inventées.", X, y); y += 7; }
  titre(pr.choix.statut === "NON DÉTERMINÉ" ? "Modèle non déterminé" : "Modèle retenu : " + pr.choix.statut);
  para(pr.choix.raison + (pr.choix.statut === "NON DÉTERMINÉ" ? ` Méthode alternative : ${pr.choix.methode}.` : ""));
  const p = pr.precision;
  table(["Indicateur", "Valeur"], [["Total prévu", `${q(pr.total, a)} ${a.unite}`], ["Moyenne mensuelle", `${q(pr.moyenne, a)} ${a.unite}`], ["Mois de forte / faible demande", pr.moisFort ? `${pr.moisFort.nom} / ${pr.moisFaible.nom}` : "Prévision constante"],
    ["MAE / RMSE / MAPE", `${nf(p.mae, 1)} / ${nf(p.rmse, 1)} / ${pc(p.mape)} (${p.type === "test" ? "test sur les 12 derniers mois cachés" : "sur l'historique utilisé"})`]]);
  graphe(`Demande réelle et prévision ${pr.annee}`, graphePrevision(pr, a, dem));
  place(90); titre("Tableau prévisionnel");
  table(["Mois", "Quantité historique", "Quantité prévisionnelle", "Intervalle à 95 %"], pr.lignes.map((l) => [l.nom, q(l.historique, a), q(l.prevision, a) + (l.connu ? " (réel)" : ""), l.bas === null ? "–" : `${q(l.bas, a)} à ${q(l.haut, a)}`]), ["TOTAL", q(pr.totalHistorique, a), q(pr.total, a), ""]);
  graphe("Historique des demandes", grapheHistorique(an, a));
  graphe("Saisonnalité : demande moyenne par mois", grapheSaison(an, a));
  if (an.choix.additif) {
    graphe("Comparaison des modèles", grapheModeles(an, a));
    graphe("Erreur de chaque modèle, mois par mois", grapheErreurs(an, a), 300);
    place(40); table(["Modèle", "MAE", "RMSE", "MAPE"], lignesErreurs(an, a));
  }
  const nb = doc.getNumberOfPages();
  for (let i = 1; i <= nb; i++) { doc.setPage(i).setFont("helvetica", "normal").setFontSize(8).setTextColor(107, 114, 128).text(`${net(a.reference)}${etat.demo ? " - DÉMONSTRATION" : ""}`, X, 291).text(`Page ${i} / ${nb}`, 196, 291, { align: "right" }); }
  doc.save(nomFichier(`prevision_${a.reference}_${pr.annee}`) + ".pdf");
}

// ---------- Démarrage ----------
document.querySelector(".tabs").addEventListener("click", (e) => { const b = e.target.closest("[data-tab]"); if (b) { alerte(""); ouvrir(b.dataset.tab); } });
document.querySelector(".tabs").addEventListener("keydown", (e) => {
  const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (!d) return;
  ouvrir(ONGLETS[(ONGLETS.indexOf(etat.onglet) + d + ONGLETS.length) % ONGLETS.length]);
  document.querySelector('.tabs [aria-selected="true"]').focus();
});
window.addEventListener("hashchange", () => ouvrir(location.hash.slice(1)));
$("filtre").addEventListener("input", afficher);
$("type").addEventListener("change", () => { etat.type = $("type").value; alerte(""); afficher(); });
$("article").addEventListener("change", () => { etat.id = Number($("article").value); alerte(""); afficher(); });
$("annee").addEventListener("change", () => { etat.annee = Number($("annee").value); alerte(""); afficher(); });
function basculerDemo(on) { etat.demo = on ? creerDemo() : null; etat.id = null; etat.annee = null; etat.type = "produit"; etat.compare.clear(); $("filtre").value = ""; imp = null; $("import-panel").hidden = true; alerte(""); }
$("btn-demo").addEventListener("click", () => { basculerDemo(true); ouvrir("analyse"); });
$("btn-demo-off").addEventListener("click", () => { basculerDemo(false); ouvrir("donnees"); });

$("side-menu").innerHTML = MODULES.map((m) => `<a href="module.html?m=${m.id}" class="side-link${m.id === "appro" ? " active" : ""}">${moduleIcon(m.id, 18)}<span>${m.name}</span></a>`).join("");
$("f-mois").innerHTML = P.MOIS.map((m, i) => `<option value="${i + 1}">${m}</option>`).join("");

(async () => {
  const profil = await loadUser();
  if (!profil) return;
  etat.canEdit = ["admin", "acheteur", "responsable_production"].includes(profil.role);
  await charger();
  ouvrir(location.hash.slice(1));
})();
