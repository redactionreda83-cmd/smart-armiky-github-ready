// Nomenclature multi-niveaux : un produit fabriqué contient des composants achetés
// et/ou d'autres produits fabriqués (ex. Rallonge = Prise mâle + Prise femelle + Fil).
let products = [], components = [], bom = [], allBom = [], selectedProductId = null;
let canEditBom = false, editingBomId = null;
const $ = (id) => document.getElementById(id);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function alertMessage(message) { $('alert').textContent = message; $('alert').hidden = !message; }

$('side-menu').innerHTML = MODULES.map(m => `<a href="module.html?m=${m.id}" class="side-link${m.id === 'articles' ? ' active' : ''}">${moduleIcon(m.id,18)}<span>${m.name}</span></a>`).join('');

async function loadInitial() {
  const profile = await loadUser();
  if (!profile) return;
  canEditBom = ['admin','responsable_production'].includes(profile.role);
  $('btn-add').hidden = !canEditBom;
  $('actions-head').hidden = !canEditBom;
  const [pRes, cRes] = await Promise.all([
    sb.from('articles').select('id, reference, designation, unite, image_url').eq('type','produit').order('reference'),
    sb.from('articles').select('id, reference, designation, unite').eq('type','composant').order('reference')
  ]);
  if (pRes.error || cRes.error) { alertMessage('Impossible de charger les produits ou les composants. Vérifiez les tables et les droits Supabase.'); console.error(pRes.error, cRes.error); return; }
  products = pRes.data || []; components = cRes.data || [];
  $('product-select').innerHTML = '<option value="">— Choisir un produit —</option>' + products.map(p => `<option value="${p.id}">${esc(p.reference)} — ${esc(p.designation)}</option>`).join('');
  fillComponentSelect();
  if (!products.length) alertMessage('Aucun produit fabriqué enregistré. Ajoutez d’abord un produit dans « Nos produits ».');
  if (!components.length) alertMessage('Aucun composant acheté enregistré. Ajoutez d’abord les composants dans « Composants achetés ».');
}

// Liste du formulaire : produits fabriqués (sauf le produit choisi) + composants achetés
function fillComponentSelect() {
  const opt = a => `<option value="${a.id}">${esc(a.reference)} — ${esc(a.designation)}</option>`;
  const subProducts = products.filter(p => String(p.id) !== String(selectedProductId));
  $('component-select').innerHTML = '<option value="">— Choisir un article —</option>' +
    (subProducts.length ? `<optgroup label="Produits fabriqués (sous-ensembles)">${subProducts.map(opt).join('')}</optgroup>` : '') +
    (components.length ? `<optgroup label="Composants achetés">${components.map(opt).join('')}</optgroup>` : '');
}

async function loadBom() {
  selectedProductId = $('product-select').value || null;
  const product = products.find(p => String(p.id) === String(selectedProductId));
  $('bom-summary').hidden = !product;
  $('calculator').hidden = !product;
  if (!product) { bom = []; $('bom-rows').innerHTML = '<tr><td colspan="5" class="empty">Sélectionnez un produit.</td></tr>'; $('bom-count').textContent = ''; $('bom-tree').innerHTML = ''; return; }
  $('selected-product').textContent = product.designation;
  $('selected-reference').textContent = product.reference;
  fillComponentSelect();
  // Toutes les lignes, pour dérouler les sous-produits dans l'arbre
  const { data, error } = await sb.from('nomenclatures').select('id, produit_id, composant_id, quantite, composant:articles!nomenclatures_composant_id_fkey(reference, designation, unite, type, image_url)').order('id');
  if (error) { console.error(error); alertMessage('Impossible de charger la nomenclature : ' + error.message); return; }
  allBom = data || [];
  bom = allBom.filter(r => String(r.produit_id) === String(selectedProductId));
  renderBom();
}

function renderBom() {
  if (!bom.length) $('bom-rows').innerHTML = '<tr><td colspan="5" class="empty">Aucun composant défini pour ce produit. Ajoutez les composants nécessaires à sa fabrication.</td></tr>';
  else $('bom-rows').innerHTML = bom.map(row => `<tr><td class="ref">${esc(row.composant?.reference)}</td><td><strong>${esc(row.composant?.designation)}</strong> ${row.composant?.type === 'produit' ? '<span class="badge badge-fab">Fabriqué</span>' : '<span class="badge badge-achat">Acheté</span>'}</td><td>${Number(row.quantite).toLocaleString('fr-FR')}</td><td>${esc(row.composant?.unite || 'pièce')}</td>${canEditBom ? `<td class="actions"><button class="btn-link" data-edit="${row.id}">Modifier</button><button class="btn-link danger" data-delete="${row.id}">Supprimer</button></td>` : ''}</tr>`).join('');
  $('bom-count').textContent = `${bom.length} article${bom.length > 1 ? 's' : ''} dans la nomenclature`;
  renderNeeds();
}

// Image d'un nœud de l'arbre (ou icône si pas d'image)
const TREE_PLACEHOLDER = '<svg aria-hidden="true" width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="M21 15l-5-5L5 21"/></svg>';
const treeImg = (url, alt) => `<div class="tree-img${url ? '' : ' is-empty'}">${url ? `<img src="${esc(url)}" alt="${esc(alt)}" loading="lazy">` : TREE_PLACEHOLDER}</div>`;

// Arbre : le produit en haut, en dessous ses composants achetés et ses sous-produits,
// eux-mêmes dépliés avec leurs propres composants.
const fmtQty = (q, u) => `× ${Number(q).toLocaleString('fr-FR', {maximumFractionDigits: 6})} ${esc(u || 'pièce')}`;

function treeChildren(produitId, path) {
  const rows = allBom.filter(r => String(r.produit_id) === String(produitId));
  if (!rows.length) return '';
  const items = rows.map(row => {
    const c = row.composant || {};
    const isProduct = c.type === 'produit';
    const loop = path.has(String(row.composant_id)); // sécurité anti-boucle
    const sub = isProduct && !loop ? treeChildren(row.composant_id, new Set([...path, String(row.composant_id)])) : '';
    return `<li><span class="tree-stem" aria-hidden="true"></span>
      <div class="tree-node ${isProduct ? 'tree-produit tree-sous-produit' : 'tree-composant'}">${treeImg(c.image_url, c.designation)}
        <span class="tree-kind">${isProduct ? 'Produit fabriqué' : 'Composant acheté'}</span>
        <strong>${esc(c.designation)}</strong><span class="tree-ref">${esc(c.reference)}</span>
        <span class="tree-qty">${fmtQty(row.quantite, c.unite)}</span>
      </div>${sub}</li>`;
  }).join('');
  return `<ul class="tree-children${rows.length === 1 ? ' single' : ''}">${items}</ul>`;
}

function renderNeeds() {
  const product = products.find(p => String(p.id) === String(selectedProductId));
  if (!product) { $('bom-tree').innerHTML = ''; return; }
  const root = `<div class="tree-node tree-produit">${treeImg(product.image_url, product.designation)}<span class="tree-kind">Produit fabriqué</span><strong>${esc(product.designation)}</strong><span class="tree-ref">${esc(product.reference)}</span></div>`;
  if (!bom.length) {
    $('bom-tree').innerHTML = `<div class="tree">${root}<p class="tree-empty">Aucun composant pour l’instant. Ajoutez-les avec « + Ajouter un composant ».</p></div>`;
    return;
  }
  $('bom-tree').innerHTML = `<div class="tree">${root}${treeChildren(product.id, new Set([String(product.id)]))}</div>`;
}

function openBomDialog(row = null) {
  editingBomId = row?.id ?? null;
  $('dialog-title').textContent = row ? 'Modifier la quantité' : 'Ajouter un composant';
  $('component-select').disabled = !!row;
  $('component-select').value = row ? String(row.composant_id) : '';
  $('component-quantity').value = row ? row.quantite : '';
  $('dialog-error').hidden = true;
  $('bom-dialog').showModal();
}

$('product-select').addEventListener('change', loadBom);
$('btn-add').addEventListener('click', () => {
  if (!selectedProductId) { alertMessage('Sélectionnez d’abord un produit.'); return; }
  if (!components.length && products.length < 2) { alertMessage('Ajoutez d’abord des composants achetés ou d’autres produits.'); return; }
  openBomDialog();
});
$('dialog-cancel').addEventListener('click', () => $('bom-dialog').close());
$('bom-form').addEventListener('submit', async e => {
  e.preventDefault();
  const componentId = $('component-select').value;
  const quantity = Number($('component-quantity').value);
  if (!selectedProductId || !componentId || !Number.isFinite(quantity) || quantity <= 0) return;
  $('dialog-save').disabled = true;
  const payload = { produit_id: Number(selectedProductId), composant_id: Number(componentId), quantite: quantity };
  const result = editingBomId
    ? await sb.from('nomenclatures').update({quantite: quantity}).eq('id', editingBomId)
    : await sb.from('nomenclatures').insert(payload);
  $('dialog-save').disabled = false;
  if (result.error) {
    $('dialog-error').textContent = result.error.code === '23505' ? 'Cet article existe déjà dans la nomenclature. Modifiez sa quantité.' : 'Enregistrement impossible : ' + result.error.message;
    $('dialog-error').hidden = false; return;
  }
  $('bom-dialog').close(); alertMessage(''); await loadBom();
});

$('bom-rows').addEventListener('click', async e => {
  const edit = e.target.closest('[data-edit]');
  const del = e.target.closest('[data-delete]');
  if (edit) { const row = bom.find(x => String(x.id) === edit.dataset.edit); if (row) openBomDialog(row); }
  if (del) {
    const row = bom.find(x => String(x.id) === del.dataset.delete);
    if (!row || !confirm(`Retirer ${row.composant?.designation} de la nomenclature ?`)) return;
    const { error } = await sb.from('nomenclatures').delete().eq('id', row.id);
    if (error) { alertMessage('Suppression impossible : ' + error.message); return; }
    alertMessage(''); await loadBom();
  }
});
loadInitial();
