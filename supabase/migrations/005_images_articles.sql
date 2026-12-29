-- ===== Smart Armiky : images des produits et des composants =====
-- À exécuter UNE SEULE FOIS dans Supabase > SQL Editor,
-- après 004_separation_produits_composants.sql.

-- 1) Colonne qui garde le lien (URL publique) de l'image de chaque article.
ALTER TABLE public.articles ADD COLUMN IF NOT EXISTS image_url text;

-- 2) Dossier de stockage (bucket) des images.
--    Public = les images s'affichent par simple lien, sans connexion.
--    Limite : 2 Mo par image, formats JPG, PNG, WEBP.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('articles-images', 'articles-images', true, 2097152,
        ARRAY['image/jpeg', 'image/png', 'image/webp'])
ON CONFLICT (id) DO UPDATE
  SET public = EXCLUDED.public,
      file_size_limit = EXCLUDED.file_size_limit,
      allowed_mime_types = EXCLUDED.allowed_mime_types;

-- 3) Droits sur les fichiers.
--    Dossier "produit/"   : admin et responsable de production.
--    Dossier "composant/" : admin et acheteur.
DROP POLICY IF EXISTS "Images articles lecture"     ON storage.objects;
DROP POLICY IF EXISTS "Images articles ajout"       ON storage.objects;
DROP POLICY IF EXISTS "Images articles modif"       ON storage.objects;
DROP POLICY IF EXISTS "Images articles suppression" ON storage.objects;

CREATE POLICY "Images articles lecture" ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'articles-images');

CREATE POLICY "Images articles ajout" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'articles-images' AND (
      ((storage.foldername(name))[1] = 'produit'   AND public.can_manage_products()) OR
      ((storage.foldername(name))[1] = 'composant' AND public.can_manage_components())
    )
  );

CREATE POLICY "Images articles modif" ON storage.objects
  FOR UPDATE TO authenticated
  USING (
    bucket_id = 'articles-images' AND (
      ((storage.foldername(name))[1] = 'produit'   AND public.can_manage_products()) OR
      ((storage.foldername(name))[1] = 'composant' AND public.can_manage_components())
    )
  );

CREATE POLICY "Images articles suppression" ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'articles-images' AND (
      ((storage.foldername(name))[1] = 'produit'   AND public.can_manage_products()) OR
      ((storage.foldername(name))[1] = 'composant' AND public.can_manage_components())
    )
  );
