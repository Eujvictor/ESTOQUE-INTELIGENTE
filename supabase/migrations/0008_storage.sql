-- =============================================================================
-- 0008 — Armazenamento de imagens (produtos e fotos de perdas)
-- Bucket PRIVADO. Convenção de caminho: "<empresa_id>/<arquivo>".
-- Cada empresa só lê e grava dentro da própria pasta.
-- =============================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('imagens', 'imagens', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create policy imagens_select on storage.objects for select to authenticated
  using (
    bucket_id = 'imagens'
    and (storage.foldername(name))[1] in (select e::text from public.empresas_do_usuario() e)
  );

create policy imagens_insert on storage.objects for insert to authenticated
  with check (
    bucket_id = 'imagens'
    and (storage.foldername(name))[1] in (select e::text from public.empresas_do_usuario() e)
  );

create policy imagens_update on storage.objects for update to authenticated
  using (
    bucket_id = 'imagens'
    and public.tem_papel(
      case when (storage.foldername(name))[1] ~ '^[0-9a-f-]{36}$'
           then (storage.foldername(name))[1]::uuid end,
      array['dono', 'gerente']::public.papel_membro[])
  );

create policy imagens_delete on storage.objects for delete to authenticated
  using (
    bucket_id = 'imagens'
    and public.tem_papel(
      case when (storage.foldername(name))[1] ~ '^[0-9a-f-]{36}$'
           then (storage.foldername(name))[1]::uuid end,
      array['dono', 'gerente']::public.papel_membro[])
  );
