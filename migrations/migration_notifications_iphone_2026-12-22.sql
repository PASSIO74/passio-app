-- ═══════════════════════════════════════════════════════════════════════════
-- NOTIFICATIONS DE L'APPLICATION iPHONE (2026-12-22)
--
-- L'app iPhone n'a pas d'abonnement de navigateur : Apple lui donne un JETON d'appareil,
-- rangé dans `push_subscriptions` sous une adresse à forme fermée,
--   https://api.push.apple.com/3/device/<jeton hexadécimal minuscule>
-- (c'est l'adresse d'envoi elle-même : `_shared/apple-serveur.js`).
--
-- ① `push_endpoint_service_connu` admet cette forme EN PLUS des quatre services des
--    navigateurs, inchangés. L'hôte seul ne suffit pas : tout autre chemin est refusé.
-- ② `enregistrer_iphone(adresse)` pose la ligne pour le compte de la session, et REPREND celle
--    d'un autre compte resté sur le même téléphone (déconnexion hors ligne) : le jeton est celui
--    de l'appareil, le même pour tous ses comptes, et la policy `push_update_own` refuserait
--    l'upsert à jamais. Sans cette reprise, les notifications de l'ancien compte continueraient
--    de s'afficher chez le nouveau. Le compte vient de `auth.uid()`, jamais d'un argument.
--    Déjà à moi : rien n'est écrit (l'app l'appelle à chaque ouverture ; le débit est de 20/min).
--    Les trois gardes de la table (débit, 10 appareils, suppression en cours) sont des triggers :
--    elles s'appliquent ici aussi.
--
-- Canal ③ d'ADR-012 : `npm run migration:appliquer -- migrations/migration_notifications_iphone_2026-12-22.sql`
-- REJOUABLE. RETOUR ARRIÈRE :
--   drop function if exists public.enregistrer_iphone(text);
--   delete from public.push_subscriptions where endpoint like 'https://api.push.apple.com/%';
--   (puis reposer la contrainte de migration_securite_lot1_2026-11-06.sql, § ⑨)
-- BANC : tests/sql/migration-notifications-iphone.test.sh
-- ═══════════════════════════════════════════════════════════════════════════
begin;

alter table public.push_subscriptions drop constraint if exists push_endpoint_service_connu;
alter table public.push_subscriptions add constraint push_endpoint_service_connu check (
  (endpoint ~ '^https://(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com|[a-z0-9-]+\.notify\.windows\.com)/'
   or endpoint ~ '^https://api\.push\.apple\.com/3/device/[0-9a-f]{64,200}$')
  and char_length(endpoint) <= 1024
  and subscription->>'endpoint' = endpoint
  and octet_length(subscription::text) <= 2048
) not valid;
alter table public.push_subscriptions validate constraint push_endpoint_service_connu;

create or replace function public.enregistrer_iphone(p_endpoint text) returns boolean
language plpgsql security definer set search_path = '' as $fn$
declare moi text := (auth.uid())::text;
begin
  if moi is null then raise exception 'compte requis' using errcode = '42501'; end if;
  if p_endpoint is null or p_endpoint !~ '^https://api\.push\.apple\.com/3/device/[0-9a-f]{64,200}$' then
    raise exception 'adresse iPhone hors forme' using errcode = '22023';
  end if;
  if exists (select 1 from public.push_subscriptions s where s.endpoint = p_endpoint and s.user_id = moi) then
    return true;
  end if;
  insert into public.push_subscriptions as s (endpoint, user_id, subscription)
  values (p_endpoint, moi, jsonb_build_object('endpoint', p_endpoint))
  on conflict (endpoint) do update
    set user_id = excluded.user_id, subscription = excluded.subscription, created_at = now();
  return true;
end $fn$;
revoke all on function public.enregistrer_iphone(text) from public, anon, authenticated;
grant execute on function public.enregistrer_iphone(text) to authenticated;

-- ── VERDICT ────────────────────────────────────────────────────────────────
do $v$
declare c text;
begin
  select pg_get_constraintdef(oid) into c from pg_constraint
   where conrelid = 'public.push_subscriptions'::regclass and conname = 'push_endpoint_service_connu' and convalidated;
  if c is null then raise exception 'ECHEC : la liste des services push n''est plus posée (ou pas validée)'; end if;
  if c not like '%fcm%' or c not like '%mozilla%' or c not like '%web%push%apple%' or c not like '%notify%windows%' then
    raise exception 'ECHEC : un service de navigateur a disparu de la liste';
  end if;
  if c not like '%/3/device/[0-9a-f]{64,200}$%' then raise exception 'ECHEC : la forme iPhone n''est pas admise, ou pas fermée'; end if;
  if has_function_privilege('anon', 'public.enregistrer_iphone(text)', 'EXECUTE') then
    raise exception 'ECHEC : un visiteur peut enregistrer un iPhone';
  end if;
  if not has_function_privilege('authenticated', 'public.enregistrer_iphone(text)', 'EXECUTE') then
    raise exception 'ECHEC : un compte ne peut pas enregistrer son iPhone';
  end if;
end
$v$;

select 'notifications_iphone' as controle, 'OK' as verdict,
       'forme iPhone admise, services des navigateurs inchangés, enregistrement réservé aux comptes' as detail;

commit;
