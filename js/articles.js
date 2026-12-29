// ===== Module Articles : Nos produits / Composants =====
// articles.html?type=produit   → produits finis
// articles.html?type=composant → composants achetés

const TYPE = new URLSearchParams(location.search).get("type") === "composant" ? "composant" : "produit";
const LABELS = {
  produit:   { titre: "Nos produits", nouveau: "+ Nouveau produit",   un: "produit",
               sous: "Produits finis fabriqués par ARMIKY (fiches mâles, prises femelles, rallonges…)." },
  composant: { titre: "Composants achetés", nouveau: "+ Nouveau composant", un: "composant",
               sous: "Matières premières et pièces achetées auprès de nos fournisseurs." },
}[TYPE];

let articles = [];   // données chargées
let editId = null;   // id en cours de modification (null = ajout)
let canEdit = false;
let fournisseurs = []; // pour la liste déroulante (composants)
const IS_COMP = TYPE === "composant";
const BUCKET = "articles-images";
const MAX_IMG = 2 * 1024 * 1024; // 2 Mo
let imgFile = null;      // nouvelle image choisie dans le formulaire
let imgRemoved = false;  // l'utilisateur a cliqué « Retirer l'image »

// Miniature (ou icône si pas d'image)
const PLACEHOLDER = '<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="M21 15l-5-5L5 21"/></svg>';
function thumb(url, alt) {
  return url
    ? `<a href="${esc(url)}" target="_blank" rel="noopener" class="thumb"><img src="${esc(url)}" alt="${esc(alt)}" loading="lazy"></a>`
    : `<span class="thumb thumb-empty" title="Pas d'image">${PLACEHOLDER}</span>`;
}

// Chemin du fichier dans le bucket à partir de l'URL publique
function storagePath(url) {
  const marker = "/storage/v1/object/public/" + BUCKET + "/";
  const i = (url || "").indexOf(marker);
  return i === -1 ? null : decodeURIComponent(url.slice(i + marker.length));
}

const $ = (id) => document.getElementById(id);

// Protège l'affichage contre le HTML saisi par un utilisateur
function esc(v) {
  return String(v ?? "").replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

function showAlert(text) {
  $("alert").textContent = text;
  $("alert").hidden = !text;
}

// ---------- Mise en page ----------
document.title = LABELS.titre + " — Smart Armiky";
$("page-title").textContent = LABELS.titre;
$("page-sub").textContent = LABELS.sous;
$("crumb").textContent = LABELS.titre;
$("btn-new").textContent = LABELS.nouveau;
$("side-menu").innerHTML = MODULES.map((m) => `
  <a href="module.html?m=${m.id}" class="side-link${m.id === "articles" ? " active" : ""}">
    ${moduleIcon(m.id, 18)}<span>${m.name}</span>
  </a>`).join("");

// ---------- Lecture ----------
async function load() {
  const { data, error } = await sb
    .from("articles")
    .select("id, reference, designation, description, unite, image_url, fournisseur_id, fournisseur:fournisseurs(nom)")
    .eq("type", TYPE)
    .order("reference");

  if (error) {
    console.error(error);
    showAlert("Impossible de charger les données.");
    return;
  }
  articles = data;
  render();
}

function render() {
  const q = $("search").value.trim().toLowerCase();
  const list = articles.filter((a) =>
    !q || a.reference.toLowerCase().includes(q) || a.designation.toLowerCase().includes(q) ||
    (a.fournisseur?.nom || "").toLowerCase().includes(q));

  if (list.length === 0) {
    $("rows").innerHTML = `<tr><td colspan="7" class="empty">Aucun ${LABELS.un} ${q ? "trouvé" : "pour le moment"}.</td></tr>`;
  } else {
    $("rows").innerHTML = list.map((a) => `
      <tr>
        <td class="td-img">${thumb(a.image_url, a.designation)}</td>
        <td class="ref">${esc(a.reference)}</td>
        <td><strong>${esc(a.designation)}</strong></td>
        <td class="desc">${esc(a.description) || '<span class="muted">—</span>'}</td>
        <td>${esc(a.unite)}</td>
        ${IS_COMP ? `<td>${a.fournisseur ? esc(a.fournisseur.nom) : '<span class="muted">Non renseigné</span>'}</td>` : ""}
        ${canEdit ? `<td class="actions">
          <button class="btn-link" data-edit="${a.id}">Modifier</button>
          <button class="btn-link danger" data-del="${a.id}">Supprimer</button>
        </td>` : ""}
      </tr>`).join("");
  }
  $("count").textContent = list.length + " " + LABELS.un + (list.length > 1 ? "s" : "");
}

// ---------- Ajout / modification ----------
function openForm(article) {
  editId = article ? article.id : null;
  $("dlg-title").textContent = article ? "Modifier " + article.reference : LABELS.nouveau.replace("+ ", "");
  $("f-ref").value = article?.reference ?? "";
  $("f-des").value = article?.designation ?? "";
  $("f-desc").value = article?.description ?? "";
  $("f-unite").value = article?.unite ?? "pièce";
  if (IS_COMP) $("f-four").value = article?.fournisseur_id ?? "";
  imgFile = null; imgRemoved = false; $("f-image").value = "";
  showPreview(article?.image_url || null);
  $("dlg-error").hidden = true;
  $("dlg").showModal();
  $("f-ref").focus();
}

// ---------- Image ----------
function showPreview(url) {
  $("img-preview").innerHTML = url ? `<img src="${esc(url)}" alt="Aperçu">` : PLACEHOLDER + "<span>Aucune image</span>";
  $("img-preview").classList.toggle("is-empty", !url);
  $("btn-img-remove").hidden = !url;
}

$("f-image").addEventListener("change", () => {
  const file = $("f-image").files[0];
  if (!file) return;
  $("dlg-error").hidden = true;
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
    $("dlg-error").textContent = "Format non accepté : choisissez une image JPG, PNG ou WEBP.";
    $("dlg-error").hidden = false; $("f-image").value = ""; return;
  }
  if (file.size > MAX_IMG) {
    $("dlg-error").textContent = "Image trop lourde (2 Mo maximum).";
    $("dlg-error").hidden = false; $("f-image").value = ""; return;
  }
  imgFile = file; imgRemoved = false;
  showPreview(URL.createObjectURL(file));
});

$("btn-img-remove").addEventListener("click", () => {
  imgFile = null; imgRemoved = true; $("f-image").value = "";
  showPreview(null);
});

// Envoie l'image dans Supabase Storage et renvoie son URL publique
async function uploadImage(file, reference) {
  const ext = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" }[file.type];
  const safeRef = reference.normalize("NFD").replace(/[^\w-]+/g, "_").slice(0, 40);
  const path = `${TYPE}/${safeRef}-${Date.now()}.${ext}`;
  const { error } = await sb.storage.from(BUCKET).upload(path, file, { contentType: file.type, upsert: false });
  if (error) throw error;
  return sb.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
}

$("form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const row = {
    reference: $("f-ref").value.trim(),
    designation: $("f-des").value.trim(),
    description: $("f-desc").value.trim() || null,
    unite: $("f-unite").value.trim() || "pièce",
  };
  if (IS_COMP) row.fournisseur_id = $("f-four").value ? Number($("f-four").value) : null;
  if (!row.reference || !row.designation) return;

  $("btn-save").disabled = true;
  const oldUrl = editId ? articles.find((a) => a.id === editId)?.image_url : null;
  try {
    if (imgFile) row.image_url = await uploadImage(imgFile, row.reference);
    else if (imgRemoved) row.image_url = null;
  } catch (err) {
    console.error(err);
    $("btn-save").disabled = false;
    $("dlg-error").textContent = "Envoi de l'image impossible : " + err.message;
    $("dlg-error").hidden = false;
    return;
  }
  const { error } = editId
    ? await sb.from("articles").update(row).eq("id", editId)
    : await sb.from("articles").insert({ ...row, type: TYPE });
  $("btn-save").disabled = false;

  if (error) {
    $("dlg-error").textContent = error.code === "23505"
      ? "Cette référence existe déjà."
      : "Enregistrement impossible : " + error.message;
    $("dlg-error").hidden = false;
    return;
  }
  // L'ancienne image remplacée ou retirée est supprimée du stockage
  if (oldUrl && (imgFile || imgRemoved)) {
    const oldPath = storagePath(oldUrl);
    if (oldPath) sb.storage.from(BUCKET).remove([oldPath]);
  }
  $("dlg").close();
  load();
});

$("btn-cancel").addEventListener("click", () => $("dlg").close());
$("btn-new").addEventListener("click", () => openForm(null));
$("search").addEventListener("input", render);

$("rows").addEventListener("click", async (e) => {
  const editBtn = e.target.closest("[data-edit]");
  const delBtn = e.target.closest("[data-del]");

  if (editBtn) {
    openForm(articles.find((a) => a.id === Number(editBtn.dataset.edit)));
  }
  if (delBtn) {
    const a = articles.find((x) => x.id === Number(delBtn.dataset.del));
    if (!confirm(`Supprimer ${a.reference} — ${a.designation} ?`)) return;
    const { error } = await sb.from("articles").delete().eq("id", a.id);
    if (error) {
      showAlert(error.code === "23503"
        ? "Impossible : cet article est utilisé dans une nomenclature, un historique de demandes ou une prévision."
        : "Suppression impossible : " + error.message);
      return;
    }
    const path = storagePath(a.image_url);
    if (path) sb.storage.from(BUCKET).remove([path]);
    showAlert("");
    load();
  }
});

// ---------- Démarrage ----------
(async () => {
  const profil = await loadUser();
  if (!profil) return;
  canEdit = (IS_COMP ? ["admin", "acheteur"] : ["admin", "responsable_production"]).includes(profil.role);
  $("btn-new").hidden = !canEdit;
  $("th-actions").hidden = !canEdit;

  if (IS_COMP) {
    $("th-four").hidden = false;
    $("field-four").hidden = false;
    $("f-four").required = true;
    $("lbl-four").textContent = "Fournisseur *";
    $("link-four").hidden = false;
    $("search").placeholder = "Rechercher une référence, une désignation ou un fournisseur";
    const { data } = await sb.from("fournisseurs").select("id, nom").order("nom");
    fournisseurs = data || [];
    $("f-four").innerHTML = '<option value="">— Choisir un fournisseur —</option>' +
      fournisseurs.map((f) => `<option value="${f.id}">${esc(f.nom)}</option>`).join("");
  }
  load();
})();
