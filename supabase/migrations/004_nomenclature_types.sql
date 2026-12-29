-- Vérifie que la nomenclature relie toujours un produit fini à un composant acheté.
-- À exécuter après 002_articles.sql et 003_fournisseurs.sql.

create or replace function public.validate_nomenclature_article_types()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  product_type text;
  component_type text;
begin
  select type into product_type from public.articles where id = new.produit_id;
  select type into component_type from public.articles where id = new.composant_id;

  if product_type is distinct from 'produit' then
    raise exception 'La nomenclature doit être liée à un article de type produit.';
  end if;
  if component_type is distinct from 'composant' then
    raise exception 'La nomenclature ne peut contenir que des composants achetés.';
  end if;
  if new.produit_id = new.composant_id then
    raise exception 'Un produit ne peut pas être son propre composant.';
  end if;
  if new.quantite <= 0 then
    raise exception 'La quantité doit être strictement positive.';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_validate_nomenclature_article_types on public.nomenclatures;
create trigger trg_validate_nomenclature_article_types
before insert or update on public.nomenclatures
for each row execute function public.validate_nomenclature_article_types();

-- Index utiles pour charger rapidement la composition d'un produit.
create index if not exists idx_nomenclatures_produit_id on public.nomenclatures(produit_id);
create index if not exists idx_nomenclatures_composant_id on public.nomenclatures(composant_id);
