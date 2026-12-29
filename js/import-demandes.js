// ===== Lecture et contrôle des lignes d'un fichier Excel (sans affichage ni base de données) =====
(function (root) {
  const vide = (v) => v === null || v === undefined || String(v).trim() === "";
  const norm = (v) => String(v ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

  const MOTS = {
    reference: ["reference", "ref", "code article", "code", "article", "reference article", "code composant", "sku", "item"],
    designation: ["designation", "libelle", "description", "nom", "composant", "matiere premiere", "matiere", "produit"],
    periode: ["periode", "date", "date demande", "mois annee", "date de demande", "period", "month"],
    annee: ["annee", "an", "year"],
    mois: ["mois"],
    quantite: ["quantite demandee", "quantite", "qte", "qte demandee", "demande", "quantity", "qty", "demand", "consommation"],
  };
  const NOMS = { jan: 1, janv: 1, janvier: 1, january: 1, fev: 2, fevr: 2, fevrier: 2, feb: 2, february: 2, mar: 3, mars: 3, march: 3,
    avr: 4, avril: 4, apr: 4, april: 4, mai: 5, may: 5, juin: 6, jun: 6, june: 6, juil: 7, juillet: 7, jul: 7, july: 7,
    aou: 8, aout: 8, aug: 8, august: 8, sep: 9, sept: 9, septembre: 9, september: 9, oct: 10, octobre: 10, october: 10,
    nov: 11, novembre: 11, november: 11, dec: 12, decembre: 12, december: 12 };

  const an4 = (a) => (a < 100 ? 2000 + a : a);
  const ok = (annee, mois) => (annee >= 2000 && annee <= 2100 && mois >= 1 && mois <= 12 ? { annee, mois } : null);

  function lireMois(v) {
    if (vide(v)) return null;
    const n = Number(v);
    if (Number.isInteger(n) && n >= 1 && n <= 12) return n;
    return NOMS[norm(v)] || null;
  }

  // Date Excel (numéro de série), 2024-03, 03/2024, 15/03/2024, mars 2024, janv-24, 202403…
  function lirePeriode(v) {
    if (vide(v)) return null;
    const s = String(v).trim();
    if (/^\d+([.,]\d+)?$/.test(s)) {
      const n = Math.floor(Number(s.replace(",", ".")));
      if (n >= 200001 && n <= 210012) return ok(Math.floor(n / 100), n % 100);
      if (n >= 36526 && n <= 73415) {                       // 01/01/2000 → 31/12/2100
        const d = new Date(Date.UTC(1899, 11, 30) + n * 864e5);
        return ok(d.getUTCFullYear(), d.getUTCMonth() + 1);
      }
      return null;
    }
    let m;
    if ((m = s.match(/^(\d{4})[-/. ]?[mM]?(\d{1,2})(?:[-/.](\d{1,2}))?(?:[T ].*)?$/))) return ok(+m[1], +m[2]);
    if ((m = s.match(/^(\d{1,2})[-/. ](\d{4})$/))) return ok(+m[2], +m[1]);
    if ((m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2}|\d{4})(?: .*)?$/))) return +m[1] <= 31 ? ok(an4(+m[3]), +m[2]) : null; // jj/mm/aaaa
    const w = norm(s).split(" ");
    const nom = w.find((x) => NOMS[x]), a = [...w].reverse().find((x) => /^\d{4}$/.test(x)) || (/^\d{2}$/.test(w[w.length - 1]) ? w[w.length - 1] : null);
    return nom && a ? ok(an4(+a), NOMS[nom]) : null;
  }

  // Nombre : 1234,5 — 1 234,5 — 1.234,5 — 1,234.5
  function lireNombre(v) {
    if (typeof v === "number") return Number.isFinite(v) ? v : null;
    if (vide(v)) return null;
    let s = String(v).replace(/[\s\u00a0\u202f]/g, "");
    const p = s.lastIndexOf("."), c = s.lastIndexOf(",");
    if (p > -1 && c > -1) s = c > p ? s.replace(/\./g, "").replace(",", ".") : s.replace(/,/g, "");
    else s = s.replace(",", ".");
    return /^[+-]?\d+(\.\d+)?$/.test(s) ? Number(s) : null;
  }

  // Ligne d'en-tête = celle qui ressemble le plus à nos champs (dans les 15 premières lignes)
  function trouverEntete(grille) {
    let best = 0, score = 0;
    grille.slice(0, 15).forEach((l, i) => {
      const n = l.filter((c) => !vide(c) && Object.values(MOTS).some((m) => m.includes(norm(c)))).length +
        (l.filter((c) => lirePeriode(c)).length >= 3 ? 2 : 0);
      if (n > score) { score = n; best = i; }
    });
    return best;
  }

  function proposer(entete) {
    const pris = new Set(), map = {};
    for (const champ of ["reference", "quantite", "annee", "mois", "periode", "designation"]) {
      map[champ] = -1;
      for (const mot of MOTS[champ]) {
        const i = entete.findIndex((h, k) => !pris.has(k) && norm(h) === mot);
        if (i > -1) { map[champ] = i; pris.add(i); break; }
      }
      if (map[champ] === -1) {
        const i = entete.findIndex((h, k) => !pris.has(k) && !lirePeriode(h) && MOTS[champ].some((mot) => mot.length > 3 && norm(h).includes(mot)));
        if (i > -1) { map[champ] = i; pris.add(i); }
      }
    }
    // « Mois » sans colonne « Année » : la colonne contient sans doute la période complète
    if (map.mois > -1 && map.annee === -1 && map.periode === -1) { map.periode = map.mois; map.mois = -1; }
    const colonnesMois = entete.map((h, i) => ({ i, p: lirePeriode(h) })).filter((x) => x.p && !pris.has(x.i));
    return { map, colonnesMois, large: colonnesMois.length >= 3 };
  }

  // Transforme la grille en lignes contrôlées
  // options : { map, large, colonnesMois, entete, doublons: 'ignorer'|'additionner'|'derniere', articles, maintenant }
  function controler(grille, o) {
    const parRef = new Map(o.articles.map((a) => [norm(a.reference), a]));
    const parDes = new Map();
    o.articles.forEach((a) => { const k = norm(a.designation); parDes.set(k, parDes.has(k) ? null : a); }); // null = ambigu
    const lignes = [];
    const cellule = (l, i) => (i > -1 ? l[i] : null);
    const limite = o.maintenant.getFullYear() * 12 + o.maintenant.getMonth();

    grille.slice(o.entete + 1).forEach((l, k) => {
      if (l.every(vide)) return;
      const sources = o.large ? o.colonnesMois.map((c) => ({ brut: grille[o.entete][c.i], p: c.p, q: l[c.i] }))
        : [{ q: cellule(l, o.map.quantite), ...(o.map.periode > -1
            ? { brut: cellule(l, o.map.periode), p: lirePeriode(cellule(l, o.map.periode)) }
            : { brut: [cellule(l, o.map.mois), cellule(l, o.map.annee)].filter((x) => !vide(x)).join(" "),
                p: (() => { const m = lireMois(cellule(l, o.map.mois)), a = lireNombre(cellule(l, o.map.annee)); return m && Number.isInteger(a) ? ok(a, m) : null; })() }) }];
      for (const s of sources) {
        const ref = cellule(l, o.map.reference), des = cellule(l, o.map.designation);
        const r = { ligne: o.entete + k + 2, reference: ref, designation: des, brut: s.brut, q: s.q, periode: s.p,
          article: null, quantite: null, etat: "ok", message: "" };
        const err = (t) => { r.etat = "erreur"; r.message += (r.message ? " · " : "") + t; };
        if (vide(ref) && vide(des)) err("Référence vide");
        else {
          r.article = (!vide(ref) && parRef.get(norm(ref))) || (vide(ref) && parDes.get(norm(des))) || null;
          if (!r.article) err(vide(ref) ? "Désignation inconnue ou ambiguë" : "Référence absente de « Articles et nomenclatures »");
        }
        if (vide(s.brut)) err("Période vide");
        else if (!s.p) err("Période illisible");
        else if (s.p.annee * 12 + s.p.mois - 1 > limite) err("Période future");
        if (vide(s.q)) { if (o.large) continue; err("Quantité vide"); }   // tableau par mois : case vide = pas de donnée
        else {
          r.quantite = lireNombre(s.q);
          if (r.quantite === null) err("Quantité non numérique");
          else if (r.quantite < 0) err("Quantité négative");
        }
        lignes.push(r);
      }
    });

    // Doublons
    const vus = new Map(), groupes = new Map();
    for (const r of lignes) {
      if (r.etat !== "ok") continue;
      const mois = r.article.id + "|" + r.periode.annee + "|" + r.periode.mois;
      const exact = mois + "|" + String(r.brut).trim() + "|" + r.quantite;
      if (o.doublons === "ignorer" && vus.has(exact)) {
        r.etat = "ignore"; r.message = `Doublon de la ligne ${vus.get(exact)}, ignoré`; continue;
      }
      vus.set(exact, r.ligne);
      const g = groupes.get(mois);
      if (!g) { groupes.set(mois, { article: r.article, ...r.periode, quantite: r.quantite, lignes: [r] }); continue; }
      if (o.doublons === "derniere") {
        g.lignes.forEach((x) => { if (x.etat !== "ignore") { x.etat = "ignore"; x.message = `Remplacée par la ligne ${r.ligne}`; } });
        g.quantite = r.quantite;
      } else {
        g.quantite += r.quantite;
        r.etat = "cumul"; r.message = `Même mois que la ligne ${g.lignes[0].ligne}, quantités additionnées`;
      }
      g.lignes.push(r);
    }
    return { lignes, demandes: [...groupes.values()].map(({ lignes: _, ...d }) => d) };
  }

  const api = { lirePeriode, lireNombre, lireMois, trouverEntete, proposer, controler, vide };
  root.ImportDemandes = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
