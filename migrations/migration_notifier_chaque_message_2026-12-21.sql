-- ═══════════════════════════════════════════════════════════════════════════
-- CHAQUE MESSAGE PRÉVIENT — plus de fenêtre de 5 minutes (2026-12-21)
--
-- Benjamin : « rajoute les notifications pour tous les messages, même ceux des
-- groupes et des événements ».
--
-- MESURE (production, 21 jours au 2026-12-21) : les messages privés et ceux des
-- discussions d'activité (`evgrp_…`) sont notifiés — 41 sur 44 ; il n'existe
-- aucun groupe hors activité. Deux des trois manquants ont la même cause :
-- `notifier_message_conversation` ne diffuse qu'UNE fois par conversation et par
-- expéditeur toutes les 5 minutes. Le 21/12 à 19 h 22, dans la discussion d'une
-- activité : trois messages en une minute, UNE notification, les deux suivants
-- muets (motif « fenetre »). Le troisième (un privé du 09/12, 70 minutes après le
-- précédent) n'a pas cette cause et n'est pas expliqué par cette mesure.
--
-- CE QUI CHANGE : la fenêtre est retirée. Chaque message d'une conversation
-- (privée, groupe, discussion d'activité) écrit sa ligne `notifications` par
-- destinataire, et le client en pousse la diffusion (`notify-call`).
--
-- CE QUI RESTE, inchangé : membre ET auteur d'un message de moins de 10 minutes ;
-- ni sourdine, ni blocage, ni compte en suppression ; texte dérivé sans contenu ;
-- identifiants `n_<msg>_<8 car.>` (un rejeu ne double rien : ON CONFLICT DO
-- NOTHING) ; 20 diffusions par minute et par compte ; budget du jour en lignes
-- (1 500 compte récent, 6 000 sinon) ; EXECUTE à `authenticated` seulement.
--
-- AUCUN PRÉREQUIS CLIENT : un client d'avant garde sa propre fenêtre de 5 minutes
-- (il appelle moins souvent, rien ne casse) ; le client du 21/12 appelle à chaque
-- message et recevait « fenetre » de la base d'avant, sans erreur.
--
-- REJOUABLE. Refuse un corps qui n'est ni celui du 2026-11-28 (v1) ni celui-ci.
-- Retour arrière : migration_notifier_chaque_message_retour_2026-12-21.sql.
-- VERROUS : `create or replace` d'UNE fonction — `lock_timeout` 3 s.
-- ═══════════════════════════════════════════════════════════════════════════
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';

do $garde$
declare emp text;
begin
  if to_regprocedure('public.notifier_message_conversation(text,text)') is null then
    raise exception 'notifier_chaque_message : notifier_message_conversation absente — appliquer d''abord migration_rencontrer_diffusion_2026-11-28.sql';
  end if;
  select md5(replace(p.prosrc, chr(13), '')) into emp from pg_proc p
   where p.oid = to_regprocedure('public.notifier_message_conversation(text,text)');
  if emp not in ('afe1c73464cb15d6667e0ce2ebf569f3', '4d2f06476ce95d48f5e9774c3148682a') then
    raise exception 'notifier_chaque_message : notifier_message_conversation a changé depuis la mesure du 2026-12-21 (md5 %) — relire avant de réécrire', emp;
  end if;
end
$garde$;

create or replace function public.notifier_message_conversation(p_conv_id text, p_msg_id text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
-- PASSIO notifier-message v2 (2026-12-21 : chaque message prévient, plus de fenêtre de 5 minutes)
declare
  moi      text := (auth.uid())::text;
  conv     record;
  nom      text;
  texte    text;
  ids      text[];
  idents   text[];
  autres   integer := 0;
  prec_srv text := pg_catalog.current_setting('passio.notification_serveur', true);
  prec_dif text := pg_catalog.current_setting('passio.diffusion_inscrits', true);
begin
  if moi is null then return jsonb_build_object('ok', false, 'motif', 'non_connecte'); end if;
  if public.suppression_de_mon_compte() then return jsonb_build_object('ok', false, 'motif', 'compte_en_suppression'); end if;
  -- L'identifiant de la notification en dérive : `notifications_id_forme` (120 caractères au plus).
  if p_conv_id is null or char_length(p_conv_id) > 200 or p_msg_id is null or p_msg_id !~ '^[A-Za-z0-9_-]{1,100}$' then
    return jsonb_build_object('ok', false, 'motif', 'parametres');
  end if;
  select c.id, c.is_group into conv from public.conversations c where c.id = p_conv_id;
  if not found then return jsonb_build_object('ok', false, 'motif', 'introuvable'); end if;
  -- MEMBRE, et AUTEUR d'un message RÉCENT de cette conversation (horodaté par le serveur).
  if not exists (select 1 from public.conv_members m where m.conv_id = p_conv_id and m.user_id = moi) then
    return jsonb_build_object('ok', false, 'motif', 'non_membre');
  end if;
  if not exists (select 1 from public.conv_messages x
                  where x.id = p_msg_id and x.conv_id = p_conv_id and x.from_id = moi
                    and x.created_at > pg_catalog.now() - interval '10 minutes') then
    return jsonb_build_object('ok', false, 'motif', 'message_inconnu');
  end if;

  -- CHAQUE message prévient (2026-12-21) : la fenêtre de 5 minutes par conversation
  -- et par expéditeur est retirée — le deuxième message d'une suite restait muet.
  -- Une rafale reste bornée par les débits ci-dessous (20 diffusions par minute et
  -- par compte, budget du jour). Le verrou range deux appels parallèles du même
  -- expéditeur dans la même conversation (débits lus et écrits l'un après l'autre).
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('notifier_message|' || p_conv_id || '|' || moi));

  -- Destinataires : les autres membres, hors sourdine, hors blocage, hors compte en
  -- suppression (sa ligne ferait refuser l'INSERT entier). Deux identifiants qui
  -- partagent leurs 8 premiers caractères ne se heurtent plus : `_2`, `_3`…
  select count(*) into autres from public.conv_members m where m.conv_id = p_conv_id and m.user_id is distinct from moi;
  select coalesce(array_agg(d.u order by d.u), '{}'),
         coalesce(array_agg('n_' || p_msg_id || '_' || left(d.u, 8)
                            || case when d.rang > 1 then '_' || d.rang::text else '' end order by d.u), '{}')
    into ids, idents
    from (select m.user_id as u,
                 pg_catalog.row_number() over (partition by left(m.user_id, 8) order by m.user_id) as rang
            from public.conv_members m
           where m.conv_id = p_conv_id and m.user_id is distinct from moi
             and m.muted is not true
             and not public.is_blocked_with(m.user_id)
             and not exists (select 1 from public.comptes_en_suppression c
                              where c.user_id = m.user_id and c.statut in ('en_cours', 'purgee', 'supprimee'))) d;

  -- Le texte est DÉRIVÉ : le nom du profil, échappé, et le gabarit. Ni le contenu du
  -- message, ni le nom du groupe (texte libre de son créateur).
  select nullif(btrim(p.username), '') into nom from public.profiles p where p.id = moi;
  texte := public.passio_echapper_html(left(coalesce(nom, 'Quelqu''un'), 60))
           || case when conv.is_group then ' a écrit dans un groupe' else ' t''a envoyé un message' end;

  -- Débits : le compteur de la conversation (mesure), 20 diffusions par minute et par
  -- compte (plafond du jour compris), et les LIGNES dans un budget du jour à part.
  begin
    perform public.debit_compter('notifier_message', p_conv_id || '|' || moi, 1000);
    perform public.debit_compter('notifier_message_compte', moi, 20);
    if cardinality(ids) > 0 then
      perform public.debit_jour_compter('notifications_messages', moi, cardinality(ids)::bigint,
        case when public.compte_recent(moi) then 1500 else 6000 end);
    end if;
  exception when sqlstate 'P0001' then
    return jsonb_build_object('ok', false, 'motif', 'debit');
  end;

  if cardinality(ids) > 0 then
    begin
      perform pg_catalog.set_config('passio.notification_serveur', '1', true);
      perform pg_catalog.set_config('passio.diffusion_inscrits', '1', true);
      insert into public.notifications (id, user_id, kind, from_id, ref_id, content, seen)
      select t.i, t.u, 'message', moi, p_conv_id, texte, false from unnest(idents, ids) as t(i, u)
      on conflict (id) do nothing;
      perform pg_catalog.set_config('passio.diffusion_inscrits', coalesce(prec_dif, ''), true);
      perform pg_catalog.set_config('passio.notification_serveur', coalesce(prec_srv, ''), true);
    exception when others then
      perform pg_catalog.set_config('passio.diffusion_inscrits', coalesce(prec_dif, ''), true);
      perform pg_catalog.set_config('passio.notification_serveur', coalesce(prec_srv, ''), true);
      raise warning 'notifier_message_conversation : diffusion non écrite (%)', sqlstate;
      return jsonb_build_object('ok', false, 'motif', 'echec_ecriture');
    end;
  end if;
  -- Les AUTRES membres, tous : un compte exact révélerait qui a coupé la conversation,
  -- bloqué l'expéditeur ou demandé sa suppression (ASTRA-25). La mesure se fait en base.
  return jsonb_build_object('ok', true, 'prevenus', autres);
end
$function$;
revoke all on function public.notifier_message_conversation(text, text) from public, anon, authenticated;
grant execute on function public.notifier_message_conversation(text, text) to authenticated;

-- ── VERDICT ────────────────────────────────────────────────────────────────
create temp table _verdict_notifier_chaque_message on commit drop as
select * from (values
  (1, 'notifier_message_conversation : SECURITY DEFINER, search_path figé, corps de cette migration',
     exists (select 1 from pg_proc p where p.oid = to_regprocedure('public.notifier_message_conversation(text,text)')
              and p.prosecdef and p.proconfig @> array['search_path=""']
              and md5(replace(p.prosrc, chr(13), '')) = '4d2f06476ce95d48f5e9774c3148682a')),
  (2, 'notifier_message_conversation : EXECUTE à authenticated seulement (ni anon, ni public)',
     has_function_privilege('authenticated', 'public.notifier_message_conversation(text,text)', 'execute')
     and not has_function_privilege('anon', 'public.notifier_message_conversation(text,text)', 'execute')
     and not exists (select 1 from pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
                      where p.oid = to_regprocedure('public.notifier_message_conversation(text,text)')
                        and a.grantee = 0 and a.privilege_type = 'EXECUTE')),
  (3, 'la fenêtre de 5 minutes n''est plus lue (aucun motif « fenetre »)',
     (select p.prosrc not like '%fenetre%' from pg_proc p where p.oid = to_regprocedure('public.notifier_message_conversation(text,text)')))
) as v(n, controle, ok_bool);

alter table _verdict_notifier_chaque_message add column verdict text;
update _verdict_notifier_chaque_message set verdict = case when ok_bool then 'OK' else 'ECHEC' end;

select n, controle, verdict from _verdict_notifier_chaque_message order by n;

do $verdict$
begin
  if exists (select 1 from _verdict_notifier_chaque_message where verdict like 'ECHEC%') then
    raise exception 'notifier_chaque_message : verdict en ECHEC — rien n''est validé (%)',
      (select string_agg(n::text || ' ' || controle, ' ; ') from _verdict_notifier_chaque_message where verdict like 'ECHEC%');
  end if;
end
$verdict$;

commit;
