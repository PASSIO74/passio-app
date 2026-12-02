-- ═══════════════════════════════════════════════════════════════════════════
-- PASSIONS · UNE PHOTO PAR PASSION, LA MÊME POUR TOUT LE MONDE (2026-12-02)
--
-- Demande de Benjamin : « associer une photo à une bulle et que tout le monde
-- voie la même » ; « si je crée une passion, je peux quand même personnaliser
-- la photo, visible par tous » ; « toutes les passions enregistrées dans l'app
-- ont une photo représentative ».
--
-- Jusqu'ici la photo d'une bulle était PERSONNELLE (state.user.profiles[].photoUrl,
-- recopiée dans profiles.passions) : la même passion changeait de visage d'un
-- profil à l'autre. Désormais :
--
--   · passion du CATALOGUE (source curated/legacy, 5 001) : photo d'illustration
--     servie par PASSIO (img/passions/<id>.webp, sous licence libre, crédits dans
--     data/passions-photos-credits.json). `photo_url` reste NULL : NULL veut dire
--     « l'image du catalogue ». Un ÉDITEUR peut la remplacer.
--   · passion CRÉÉE par un compte (source user_suggested) : son CRÉATEUR choisit
--     la photo, visible par tous. Un éditeur peut la remplacer ou la retirer.
--
-- ⚠️ AUCUNE ÉCRITURE DIRECTE. `passions` n'a toujours qu'une policy SELECT : la
-- photo ne s'écrit que par `definir_photo_passion` (SECURITY DEFINER), qui
-- vérifie le DROIT (créateur ou éditeur) et la FORME de l'URL :
--   · une image du seau `content` DE PASSIO (hôte épinglé), rangée sous
--     `passion_photos/<l'appelant>/` —
--     `storage_chemin_autorise` impose déjà que ce dossier soit le sien : l'URL
--     prouve que l'appelant a lui-même déposé ce fichier ;
--   · ou le chemin d'une image du catalogue (`/img/passions/<slug>.webp`) ;
--   · ou NULL (retour à l'image du catalogue, ou à l'emoji).
-- Jamais une adresse tierce : l'image s'affiche chez tout le monde, une URL
-- libre serait un pisteur ou une image hors modération.
--
-- Les ÉDITEURS : table `passion_photo_editeurs`, sans policy d'écriture (le
-- service_role ou l'éditeur SQL l'accordent). Le compte « editeur » de
-- `passion_quotas` y est inscrit.
--
-- IDEMPOTENTE. Retour arrière :
--   drop function if exists public.definir_photo_passion(text, text);
--   drop table if exists public.passion_photo_editeurs;
--   alter table public.passions drop column if exists photo_url,
--     drop column if exists photo_par, drop column if exists photo_maj;
-- ═══════════════════════════════════════════════════════════════════════════
begin;

alter table public.passions add column if not exists photo_url text;
alter table public.passions add column if not exists photo_par uuid;
alter table public.passions add column if not exists photo_maj timestamptz;

comment on column public.passions.photo_url is
  'Photo partagée de la passion. NULL = image du catalogue (img/passions/<id>.webp) pour une passion du référentiel, emoji pour une passion créée. Écrite UNIQUEMENT par definir_photo_passion.';

-- Clé étrangère ON DELETE CASCADE : la ligne part avec le compte supprimé,
-- sans passer par la purge (même règle que `activite_jour`).
create table if not exists public.passion_photo_editeurs (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  note       text,
  created_at timestamptz not null default now()
);
alter table public.passion_photo_editeurs enable row level security;
drop policy if exists passion_photo_editeurs_select_own on public.passion_photo_editeurs;
create policy passion_photo_editeurs_select_own on public.passion_photo_editeurs
  for select using (user_id = (select auth.uid()));
revoke insert, update, delete on public.passion_photo_editeurs from anon, authenticated;
grant select on public.passion_photo_editeurs to authenticated;

insert into public.passion_photo_editeurs (user_id, note)
select q.user_id, 'editeur (passion_quotas)' from public.passion_quotas q
 where q.note = 'editeur' and exists (select 1 from auth.users u where u.id = q.user_id)
on conflict (user_id) do nothing;

create or replace function public.definir_photo_passion(p_id text, p_url text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid     uuid := auth.uid();
  v_p       public.passions%rowtype;
  v_editeur boolean;
  v_url     text := nullif(btrim(coalesce(p_url, '')), '');
begin
  if v_uid is null then
    raise exception 'auth_requise' using errcode = '42501';
  end if;
  select * into v_p from public.passions where id = p_id;
  if not found or v_p.status <> 'active' then
    raise exception 'passion_inconnue' using errcode = '22023';
  end if;
  v_editeur := exists (select 1 from public.passion_photo_editeurs e where e.user_id = v_uid);
  if not (v_editeur or (v_p.created_by is not null and v_p.created_by = v_uid)) then
    raise exception 'photo_reservee' using errcode = '42501';
  end if;
  if v_url is not null
     -- Hôte ÉPINGLÉ aux projets de PASSIO (prod, préproduction) : un motif
     -- `[a-z0-9]+.supabase.co` laissait pointer un projet tiers, contrôlé par
     -- l'appelant, avec ce même chemin — une image hors de toute modération.
     and v_url !~ ('^https://(njkiyoklssvefstljemx|fcksxofaelcdmmifnwjo)\.supabase\.co/storage/v1/object/public/content/passion_photos/'
                   || v_uid::text || '/[A-Za-z0-9._-]{1,120}$')
     and v_url !~ '^/img/passions/[a-z0-9-]{1,80}\.webp$' then
    raise exception 'url_refusee' using errcode = '22023';
  end if;
  update public.passions
     set photo_url = v_url, photo_par = v_uid, photo_maj = now()
   where id = p_id;
  return v_url;
end;
$$;

revoke all on function public.definir_photo_passion(text, text) from public, anon;
grant execute on function public.definir_photo_passion(text, text) to authenticated;

-- ── Verdict ───────────────────────────────────────────────────────────────
create temp table passio_pp_verdict (n int, bloquant boolean, controle text, valeur text) on commit drop;
insert into passio_pp_verdict
select 1, true, 'colonnes photo_url, photo_par, photo_maj présentes',
       case when (select count(*) from information_schema.columns where table_schema = 'public'
                   and table_name = 'passions' and column_name in ('photo_url', 'photo_par', 'photo_maj')) = 3
            then 'OK' else 'ECHEC' end
union all select 2, true, 'passions : toujours aucune policy d''écriture',
       case when not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'passions' and cmd <> 'SELECT')
            then 'OK' else 'ECHEC' end
union all select 3, true, 'definir_photo_passion : authenticated oui, anon non',
       case when has_function_privilege('authenticated', 'public.definir_photo_passion(text,text)', 'EXECUTE')
             and not has_function_privilege('anon', 'public.definir_photo_passion(text,text)', 'EXECUTE')
            then 'OK' else 'ECHEC' end
union all select 4, true, 'definir_photo_passion est SECURITY DEFINER',
       case when (select prosecdef from pg_proc where oid = 'public.definir_photo_passion(text,text)'::regprocedure)
            then 'OK' else 'ECHEC' end
union all select 5, true, 'passion_photo_editeurs : RLS active, aucune écriture client',
       case when (select relrowsecurity from pg_class where oid = 'public.passion_photo_editeurs'::regclass)
             and not has_table_privilege('authenticated', 'public.passion_photo_editeurs', 'INSERT')
             and not has_table_privilege('anon', 'public.passion_photo_editeurs', 'INSERT')
            then 'OK' else 'ECHEC' end
union all select 6, false, 'information — éditeurs inscrits',
       (select count(*)::text from public.passion_photo_editeurs);

do $$
declare numeros text;
begin
  select string_agg(n::text, ',' order by n) into numeros
    from passio_pp_verdict where bloquant and valeur is distinct from 'OK';
  if numeros is not null then
    raise exception 'photo partagée des passions : contrôle en échec — RIEN n''est appliqué. Lignes : %', numeros
      using errcode = 'object_not_in_prerequisite_state';
  end if;
end $$;

select controle, valeur from passio_pp_verdict order by n;

commit;
