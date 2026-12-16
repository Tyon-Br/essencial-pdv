-- Foto opcional por produto (Supabase Storage)
alter table public.produtos add column if not exists foto_url text;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('produtos', 'produtos', true, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;

-- bucket público só para leitura (a foto aparece no caixa); enviar e apagar só para membros
create policy "fotos_produtos_enviar" on storage.objects for insert to authenticated
  with check (bucket_id = 'produtos' and (select public.is_membro()));
create policy "fotos_produtos_trocar" on storage.objects for update to authenticated
  using (bucket_id = 'produtos' and (select public.is_membro()));
create policy "fotos_produtos_apagar" on storage.objects for delete to authenticated
  using (bucket_id = 'produtos' and (select public.is_membro()));
create policy "fotos_produtos_ver" on storage.objects for select to authenticated
  using (bucket_id = 'produtos' and (select public.is_membro()));
