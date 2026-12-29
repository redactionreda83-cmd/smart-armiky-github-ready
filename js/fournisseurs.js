// ===== Fournisseurs =====
let fournisseurs = [];
let editId = null;
let canEdit = false;

const $ = (id) => document.getElementById(id);
function esc(v) {
  return String(v ?? "").replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
function showAlert(t) { $("alert").textContent = t; $("alert").hidden = !t; }

$("side-menu").innerHTML = MODULES.map((m) => `
  <a href="module.html?m=${m.id}" class="side-link${m.id === "achats" ? " active" : ""}">
    ${moduleIcon(m.id, 18)}<span>${m.name}</span>
  </a>`).join("");

async function load() {
  // Chaque fournisseur avec la liste de ses composants
  const { data, error } = await sb
    .from("fournisseurs")
    .select("id, nom, contact, telephone, email, ville, articles(reference, designation)")
    .order("nom");
  if (error) { console.error(error); showAlert("Impossible de charger les fournisseurs."); return; }
  fournisseurs = data;
  render();
}

function render() {
  const q = $("search").value.trim().toLowerCase();
  const list = fournisseurs.filter((f) =>
    !q || f.nom.toLowerCase().includes(q) || (f.ville || "").toLowerCase().includes(q));

  $("rows").innerHTML = list.length === 0
    ? `<tr><td colspan="7" class="empty">Aucun fournisseur ${q ? "trouvé" : "pour le moment"}.</td></tr>`
    : list.map((f) => `
      <tr>
        <td><strong>${esc(f.nom)}</strong></td>
        <td>${esc(f.contact) || '<span class="muted">—</span>'}</td>
        <td>${esc(f.telephone) || '<span class="muted">—</span>'}</td>
        <td>${f.email ? `<a href="mailto:${esc(f.email)}">${esc(f.email)}</a>` : '<span class="muted">—</span>'}</td>
        <td>${esc(f.ville) || '<span class="muted">—</span>'}</td>
        <td>${f.articles.length
          ? f.articles.map((a) => `<span class="chip" title="${esc(a.designation)}">${esc(a.reference)}</span>`).join(" ")
          : '<span class="muted">Aucun</span>'}</td>
        ${canEdit ? `<td class="actions">
          <button class="btn-link" data-edit="${f.id}">Modifier</button>
          <button class="btn-link danger" data-del="${f.id}">Supprimer</button>
        </td>` : ""}
      </tr>`).join("");
  $("count").textContent = list.length + " fournisseur" + (list.length > 1 ? "s" : "");
}

function openForm(f) {
  editId = f ? f.id : null;
  $("dlg-title").textContent = f ? "Modifier " + f.nom : "Nouveau fournisseur";
  $("f-nom").value = f?.nom ?? "";
  $("f-contact").value = f?.contact ?? "";
  $("f-tel").value = f?.telephone ?? "";
  $("f-email").value = f?.email ?? "";
  $("f-ville").value = f?.ville ?? "";
  $("dlg-error").hidden = true;
  $("dlg").showModal();
  $("f-nom").focus();
}

$("form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const row = {
    nom: $("f-nom").value.trim(),
    contact: $("f-contact").value.trim() || null,
    telephone: $("f-tel").value.trim() || null,
    email: $("f-email").value.trim() || null,
    ville: $("f-ville").value.trim() || null,
  };
  if (!row.nom) return;
  $("btn-save").disabled = true;
  const { error } = editId
    ? await sb.from("fournisseurs").update(row).eq("id", editId)
    : await sb.from("fournisseurs").insert(row);
  $("btn-save").disabled = false;
  if (error) {
    $("dlg-error").textContent = error.code === "23505" ? "Ce fournisseur existe déjà." : "Enregistrement impossible : " + error.message;
    $("dlg-error").hidden = false;
    return;
  }
  $("dlg").close();
  load();
});

$("btn-cancel").addEventListener("click", () => $("dlg").close());
$("btn-new").addEventListener("click", () => openForm(null));
$("search").addEventListener("input", render);

$("rows").addEventListener("click", async (e) => {
  const ed = e.target.closest("[data-edit]");
  const del = e.target.closest("[data-del]");
  if (ed) openForm(fournisseurs.find((f) => f.id === Number(ed.dataset.edit)));
  if (del) {
    const f = fournisseurs.find((x) => x.id === Number(del.dataset.del));
    const msg = f.articles.length
      ? `Supprimer ${f.nom} ? Ses ${f.articles.length} composant(s) n'auront plus de fournisseur.`
      : `Supprimer ${f.nom} ?`;
    if (!confirm(msg)) return;
    const { error } = await sb.from("fournisseurs").delete().eq("id", f.id);
    if (error) { showAlert("Suppression impossible : " + error.message); return; }
    showAlert("");
    load();
  }
});

(async () => {
  const profil = await loadUser();
  if (!profil) return;
  canEdit = ["admin", "acheteur"].includes(profil.role);
  $("btn-new").hidden = !canEdit;
  $("th-actions").hidden = !canEdit;
  load();
})();
