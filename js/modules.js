// ===== Liste des modules de l'ERP Smart Armiky =====
// Pour ajouter / renommer un module : modifier uniquement ce fichier.
// "features" = les fonctions du module (slide « Les modules choisis »).

const ICONS = {
  articles: '<path d="M21 8l-9-5-9 5 9 5 9-5z"/><path d="M3 8v8l9 5 9-5V8"/><path d="M12 13v8"/>',
  gammes: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  ventes: '<path d="M3 3v18h18"/><path d="M7 15l4-4 3 3 6-7"/>',
  achats: '<circle cx="9" cy="21" r="1"/><circle cx="20" cy="21" r="1"/><path d="M1 1h4l2.7 13.4a2 2 0 0 0 2 1.6h9.7a2 2 0 0 0 2-1.6L23 6H6"/>',
  stocks: '<rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/>',
  production: '<path d="M3 21h18"/><path d="M5 21V9l5 3V9l5 3V5h4v16"/>',
  livraisons: '<rect x="1" y="3" width="15" height="13"/><path d="M16 8h4l3 3v5h-7V8z"/><circle cx="5.5" cy="18.5" r="2.5"/><circle cx="18.5" cy="18.5" r="2.5"/>',
  tableau: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M8 17v-5"/><path d="M12 17V7"/><path d="M16 17v-3"/>',
  appro: '<path d="M3 3v18h18"/><path d="M7 14l3-4 3 2"/><path d="M13 12l3-4 4-3" stroke-dasharray="2 3"/><circle cx="20" cy="5" r="1.5"/>',
  contact: '<path d="M4 4h16v16H4z" fill="none"/><path d="M22 6l-10 7L2 6"/><rect x="2" y="4" width="20" height="16" rx="2"/>',
};

window.MODULES = [
  { id: "articles",   name: "Articles et nomenclatures", features: [
      { name: "Nos produits (fabriqués)", href: "articles.html?type=produit", icon: "production" },
      { name: "Composants achetés", href: "articles.html?type=composant", icon: "achats" },
      { name: "Nomenclature", href: "nomenclature.html", icon: "articles" },
    ] },
  { id: "gammes",     name: "Gammes et postes",          features: ["Opérations et temps", "Postes de travail", "Capacités"] },
  { id: "ventes",     name: "Ventes",                    features: ["Devis client", "Commandes client", "Prévision des ventes"] },
  { id: "achats",     name: "Achats",                    features: [
      { name: "Fournisseurs", href: "fournisseurs.html", icon: "achats" },
      "Demande de devis", "Bon d'achat", "Réception", "Risque de retard",
    ] },
  { id: "appro",      name: "Approvisionnement intelligent", features: [
      { name: "Historique des demandes", href: "approvisionnement.html#donnees", icon: "articles" },
      { name: "Analyse de la demande", href: "approvisionnement.html#analyse", icon: "tableau" },
      { name: "Prévision annuelle", href: "approvisionnement.html#prevision", icon: "appro" },
      { name: "Besoins en composants", href: "approvisionnement.html#besoins", icon: "achats" },
      { name: "Comparer les articles", href: "approvisionnement.html#composants", icon: "ventes" },
      { name: "Prévisions enregistrées", href: "approvisionnement.html#archives", icon: "stocks" },
    ] },
  { id: "stocks",     name: "Stocks",                    features: ["Niveaux et mouvements", "Stock de sécurité", "Alertes de rupture"] },
  { id: "production", name: "Production",                features: [
      { name: "Planification globale (PGP)", href: "planification.html", icon: "production" },
      "PDP et calcul des besoins", "Ordres de fabrication", "Planning optimisé"] },
  { id: "livraisons", name: "Livraisons",                features: ["Bons de livraison", "Expéditions", "Tournées"] },
  { id: "tableau",    name: "Tableau de bord",           features: ["Indicateurs", "Alertes", "Actions du jour"] },
  { id: "contact",    name: "Contact",                   features: ["Support RIMA", "Signaler un problème"] },
];

window.moduleIcon = function (id, size = 28) {
  return '<svg aria-hidden="true" width="' + size + '" height="' + size +
    '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
    (ICONS[id] || ICONS.articles) + "</svg>";
};
