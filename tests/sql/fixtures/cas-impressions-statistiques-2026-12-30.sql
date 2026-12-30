-- Cas du banc tests/sql/migration-impressions-statistiques.test.sh. Identités simulées, données synthétiques.
-- Tout passe par anon / authenticated : un test sous un compte administrateur ne prouve rien.
set client_min_messages = warning;
create schema banc;
create table banc.resultats (n serial primary key, cas text not null, obtenu text, attendu text, ok boolean);
create function banc.sous(p_uid text, p_sql text) returns text language plpgsql as $f$
declare n bigint;
begin
  begin
    perform set_config('request.jwt.claims', case when p_uid is null then '' else json_build_object('sub', p_uid, 'role', 'authenticated')::text end, true);
    execute case when p_uid is null then 'set local role anon' else 'set local role authenticated' end;
    execute p_sql;
    get diagnostics n = row_count;
    execute 'reset role';
    perform set_config('request.jwt.claims', '', true);
    return 'ok:' || n;
  exception when others then
    execute 'reset role';
    return 'err:' || sqlstate;
  end;
end $f$;
create function banc.val(p_uid text, p_sql text) returns text language plpgsql as $f$
declare v text;
begin
  begin
    perform set_config('request.jwt.claims', case when p_uid is null then '' else json_build_object('sub', p_uid, 'role', 'authenticated')::text end, true);
    execute case when p_uid is null then 'set local role anon' else 'set local role authenticated' end;
    execute p_sql into v;
    execute 'reset role';
    perform set_config('request.jwt.claims', '', true);
    return coalesce(v, 'nul');
  exception when others then
    execute 'reset role';
    return 'err:' || sqlstate;
  end;
end $f$;
create function banc.cas(p_cas text, p_obtenu text, p_attendu text) returns void language sql as $f$
  insert into banc.resultats (cas, obtenu, attendu, ok) values (p_cas, p_obtenu, p_attendu, p_obtenu is not distinct from p_attendu);
$f$;
create function banc.id(c text) returns text language sql immutable as $f$
  select case c when 'A' then 'aaaaaaaa-0000-4000-8000-000000000001' when 'B' then 'bbbbbbbb-0000-4000-8000-000000000002'
    when 'M' then 'cccccccc-0000-4000-8000-000000000003' when 'P' then '22222222-0000-4000-8000-000000000008'
    when 'F' then '44444444-0000-4000-8000-00000000000a' when 'K' then '33333333-0000-4000-8000-000000000009'
    when 'C' then '55555555-0000-4000-8000-00000000000b' when 'D' then '66666666-0000-4000-8000-00000000000c'
    when 'E' then '77777777-0000-4000-8000-00000000000d' when 'S' then '88888888-0000-4000-8000-00000000000e' end
$f$;
create function banc.auj() returns date language sql stable as $f$ select (now() at time zone 'Europe/Paris')::date $f$;
-- Le détail et les totaux, lus par l'administrateur du banc (aucun client ne les lit : c'est un des cas).
-- VOLATILE : lus après l'écriture faite plus tôt dans la même instruction, pas dans son instantané.
create function banc.detail(p_post text, c text) returns text language sql volatile as $f$
  select coalesce((select i.n || '/' || i.visites_profil from public.post_impressions i
                    where i.post_id = p_post and i.user_id = banc.id(c) and i.jour = banc.auj()), 'aucune')
$f$;
create function banc.total(p_post text) returns text language sql volatile as $f$
  select coalesce((select s.impressions || '/' || s.personnes from public.post_statistiques s where s.post_id = p_post), 'aucun')
$f$;
create function banc.stat(c text, p_post text, p_cle text) returns text language sql as $f$
  select banc.val(banc.id(c), format('select public.statistiques_publication(%L) ->> %L', p_post, p_cle))
$f$;
create function banc.createur(c text, p_jours integer, p_cle text) returns text language sql as $f$
  select banc.val(banc.id(c), format('select public.statistiques_createur(%s) ->> %L', p_jours, p_cle))
$f$;

-- A : auteur public · P : auteur PRIVÉ · F : abonné accepté de P · B, M, C, D : lecteurs · K : bloqué par A
-- E : compte au débit épuisé · S : compte en cours de suppression
insert into auth.users (id, email, email_confirmed_at, created_at)
  select banc.id(c)::uuid, lower(c) || '@passio-e2e.test', now(), now() - interval '30 days' from unnest(array['A','B','M','P','F','K','C','D','E','S']) c;
insert into public.profiles (id, username, is_private)
  select banc.id(c), 'compte' || lower(c), c = 'P' from unnest(array['A','B','M','P','F','K','C','D','E','S']) c;
insert into public.follows (follower_id, following_id, status) values (banc.id('F'), banc.id('P'), 'accepted');
update public.follows set status = 'accepted' where follower_id = banc.id('F') and following_id = banc.id('P');
select banc.cas('décor : F est abonné ACCEPTÉ de P', (select status from public.follows where follower_id = banc.id('F') and following_id = banc.id('P')), 'accepted');
insert into public.blocks (blocker_id, blocked_id) values (banc.id('A'), banc.id('K'));
insert into public.comptes_en_suppression (user_id, statut) values (banc.id('S'), 'en_cours');
insert into public.posts (id, author_id, content) values
  ('pA', banc.id('A'), 'publication publique'), ('pA2', banc.id('A'), 'seconde publication'), ('pP', banc.id('P'), 'publication privée');
insert into public.passions (id, label, emoji) values ('moto', 'Moto', '🏍'), ('cuisine', 'Cuisine', '🍳');
insert into public.user_passions (user_id, passion_id, archived) values
  (banc.id('B'), 'moto', false), (banc.id('M'), 'moto', false), (banc.id('D'), 'moto', false),
  (banc.id('C'), 'cuisine', false), (banc.id('F'), 'cuisine', false), (banc.id('F'), 'moto', true);

-- ── Ce qui se compte ─────────────────────────────────────────────────────────────────────────
select banc.cas('B a la publication de A à l''écran : 1 écriture', banc.val(banc.id('B'), $s$select public.enregistrer_vues(array['pA'])::text$s$), '1');
select banc.cas('le détail du jour : 1 impression, 0 visite', banc.detail('pA', 'B'), '1/0');
select banc.cas('le total : 1 impression, 1 personne', banc.total('pA'), '1/1');
select banc.cas('B la revoit : 2 impressions, toujours 1 personne', banc.val(banc.id('B'), $s$select public.enregistrer_vues(array['pA'])::text$s$) || ' ' || banc.total('pA'), '1 2/1');
select banc.cas('le même identifiant deux fois dans un lot ne compte qu''une fois', banc.val(banc.id('B'), $s$select public.enregistrer_vues(array['pA','pA'])::text$s$) || ' ' || banc.total('pA'), '1 3/1');
select banc.cas('M la voit : 2 personnes', banc.val(banc.id('M'), $s$select public.enregistrer_vues(array['pA'])::text$s$) || ' ' || banc.total('pA'), '1 4/2');
select banc.cas('F voit la publication PRIVÉE de P, qu''il suit', banc.val(banc.id('F'), $s$select public.enregistrer_vues(array['pP'])::text$s$) || ' ' || banc.total('pP'), '1 1/1');

-- ── Ce qui ne se compte pas ──────────────────────────────────────────────────────────────────
select banc.cas('A ne compte pas sur SA publication', banc.val(banc.id('A'), $s$select public.enregistrer_vues(array['pA'])::text$s$) || ' ' || banc.total('pA'), '0 4/2');
select banc.cas('B ne compte pas sur une publication PRIVÉE qu''il ne peut pas voir', banc.val(banc.id('B'), $s$select public.enregistrer_vues(array['pP'])::text$s$) || ' ' || banc.total('pP'), '0 1/1');
select banc.cas('une publication inexistante ne compte pas', banc.val(banc.id('B'), $s$select public.enregistrer_vues(array['p_absente'])::text$s$), '0');
select banc.cas('un compte en cours de suppression ne compte pas', banc.val(banc.id('S'), $s$select public.enregistrer_vues(array['pA'])::text$s$) || ' ' || banc.total('pA'), '0 4/2');
select banc.cas('le visiteur n''exécute pas enregistrer_vues', banc.val(null, $s$select public.enregistrer_vues(array['pA'])::text$s$), 'err:42501');

-- ── Les bornes ───────────────────────────────────────────────────────────────────────────────
select banc.cas('un lot de 51 publications est refusé', banc.val(banc.id('B'), $s$select public.enregistrer_vues((select array_agg('p' || g) from generate_series(1, 51) g))::text$s$), 'err:22023');
select banc.cas('un lot de 11 profils est refusé', banc.val(banc.id('B'), $s$select public.enregistrer_vues('{}', '{}', (select array_agg('u' || g) from generate_series(1, 11) g))::text$s$), 'err:22023');
-- Le plafond du jour : 10 par compte et par publication, atteint par le chemin réel.
select banc.cas('C voit pA2 dix fois : 10 impressions, 1 personne', (select sum(banc.val(banc.id('C'), $s$select public.enregistrer_vues(array['pA2'])::text$s$)::int)::text from generate_series(1, 10)) || ' ' || banc.detail('pA2', 'C') || ' ' || banc.total('pA2'), '10 10/0 10/1');
select banc.cas('au-delà de 10 dans la journée, l''affichage ne compte plus — ni au détail, ni au total', banc.val(banc.id('C'), $s$select public.enregistrer_vues(array['pA2'])::text$s$) || ' ' || banc.detail('pA2', 'C') || ' ' || banc.total('pA2'), '0 10/0 10/1');
select banc.cas('une ligne de détail au-delà de 10 est refusée par la table elle-même', (select case when exists (select 1 from pg_constraint where conname = 'post_impressions_n_borne' and pg_get_constraintdef(oid) like '%10%') then 'bornée' else 'libre' end), 'bornée');
-- Le débit : 30 appels par minute et par compte (la minute en cours ET la suivante, pour ne pas dépendre de l'horloge).
insert into public.debit_ecritures (minute, table_nom, source, n)
  select date_trunc('minute', now()) + (g || ' minute')::interval, 'enregistrer_vues', banc.id('E'), 30 from generate_series(0, 1) g;
select banc.cas('le 31e appel de la minute est refusé', banc.val(banc.id('E'), $s$select public.enregistrer_vues(array['pA'])::text$s$), 'err:P0001');
select banc.cas('et il n''a rien écrit', banc.detail('pA', 'E') || ' ' || banc.total('pA'), 'aucune 4/2');

-- ── Visites du profil depuis une publication, vues de profil ─────────────────────────────────
select banc.cas('M va de la publication au profil de A : 1 visite, les impressions ne bougent pas', banc.val(banc.id('M'), $s$select public.enregistrer_vues('{}', array['pA'])::text$s$) || ' ' || banc.detail('pA', 'M') || ' ' || banc.total('pA'), '1 1/1 4/2');
select banc.cas('M voit le profil de A', banc.val(banc.id('M'), $s$select public.enregistrer_vues('{}', '{}', array['aaaaaaaa-0000-4000-8000-000000000001'])::text$s$), '1');
select banc.cas('B aussi, deux fois', banc.val(banc.id('B'), $s$select (public.enregistrer_vues('{}', '{}', array['aaaaaaaa-0000-4000-8000-000000000001']) + public.enregistrer_vues('{}', '{}', array['aaaaaaaa-0000-4000-8000-000000000001']))::text$s$), '2');
select banc.cas('A ne compte pas sur SON profil', banc.val(banc.id('A'), $s$select public.enregistrer_vues('{}', '{}', array['aaaaaaaa-0000-4000-8000-000000000001'])::text$s$), '0');
select banc.cas('K, bloqué par A, ne compte pas sur son profil', banc.val(banc.id('K'), $s$select public.enregistrer_vues('{}', '{}', array['aaaaaaaa-0000-4000-8000-000000000001'])::text$s$), '0');
select banc.cas('un profil inexistant ne compte pas', banc.val(banc.id('B'), $s$select public.enregistrer_vues('{}', '{}', array['u_absent'])::text$s$), '0');
select banc.cas('profil de A : 3 vues, 2 visiteurs', (select sum(n) || '/' || count(distinct user_id) from public.profil_vues where profil_id = banc.id('A')), '3/2');

-- ── Personne ne lit le détail ────────────────────────────────────────────────────────────────
select banc.cas('A (auteur) ne lit PAS la table du détail', banc.val(banc.id('A'), $s$select count(*)::text from public.post_impressions$s$), 'err:42501');
select banc.cas('B ne lit pas ses propres lignes de détail', banc.val(banc.id('B'), $s$select count(*)::text from public.post_impressions where user_id = (auth.uid())::text$s$), 'err:42501');
select banc.cas('personne ne lit les totaux en direct', banc.val(banc.id('A'), $s$select count(*)::text from public.post_statistiques$s$), 'err:42501');
select banc.cas('personne ne lit les vues de profil en direct', banc.val(banc.id('A'), $s$select count(*)::text from public.profil_vues$s$), 'err:42501');
select banc.cas('le visiteur non plus', banc.val(null, $s$select count(*)::text from public.post_impressions$s$), 'err:42501');
select banc.cas('B n''écrit pas une impression en direct', banc.sous(banc.id('B'), $s$insert into public.post_impressions (post_id, user_id, jour, n) values ('pA', (auth.uid())::text, current_date, 40)$s$), 'err:42501');
select banc.cas('A ne gonfle pas ses totaux en direct', banc.sous(banc.id('A'), $s$update public.post_statistiques set impressions = 100000 where post_id = 'pA'$s$), 'err:42501');

-- ── La ligne sous mes publications ───────────────────────────────────────────────────────────
select banc.cas('A lit les impressions de SES publications', banc.val(banc.id('A'), $s$select string_agg(post_id || '=' || impressions, ',' order by post_id) from public.impressions_de_mes_publications(array['pA','pA2','pP'])$s$), 'pA=4,pA2=10');
select banc.cas('B ne lit pas celles de A', banc.val(banc.id('B'), $s$select count(*)::text from public.impressions_de_mes_publications(array['pA','pA2'])$s$), '0');
select banc.cas('le visiteur n''exécute pas la lecture', banc.val(null, $s$select count(*)::text from public.impressions_de_mes_publications(array['pA'])$s$), 'err:42501');

-- ── Les statistiques d'une publication ───────────────────────────────────────────────────────
select banc.cas('B ne lit pas les statistiques de la publication de A', banc.val(banc.id('B'), $s$select public.statistiques_publication('pA')::text$s$), 'nul');
select banc.cas('le visiteur ne les exécute pas', banc.val(null, $s$select public.statistiques_publication('pA')::text$s$), 'err:42501');
select banc.cas('A : 4 impressions', banc.stat('A', 'pA', 'impressions'), '4');
select banc.cas('A : 2 personnes touchées', banc.stat('A', 'pA', 'personnes'), '2');
select banc.cas('A : 1 visite du profil depuis la publication', banc.stat('A', 'pA', 'visites_profil'), '1');
select banc.cas('A : la courbe porte le jour', banc.val(banc.id('A'), $s$select (public.statistiques_publication('pA') -> 'par_jour' -> 0 ->> 'impressions') || '@' || ((public.statistiques_publication('pA') -> 'par_jour' -> 0 ->> 'jour') = ((now() at time zone 'Europe/Paris')::date)::text)$s$), '4@true');
select banc.cas('2 personnes : pas de répartition par passion (seuil de 5)', banc.stat('A', 'pA', 'passions'), 'nul');
select banc.cas('2 personnes : pas de part d''abonnés non plus', banc.stat('A', 'pA', 'abonnes_touches'), 'nul');
-- Trois lecteurs de plus : C, D, F.
select banc.cas('C, D et F la voient', banc.val(banc.id('C'), $s$select public.enregistrer_vues(array['pA'])::text$s$) || banc.val(banc.id('D'), $s$select public.enregistrer_vues(array['pA'])::text$s$) || banc.val(banc.id('F'), $s$select public.enregistrer_vues(array['pA'])::text$s$), '111');
select banc.cas('5 personnes : la répartition apparaît, sans la passion ARCHIVÉE de F', banc.val(banc.id('A'), $s$select string_agg((e ->> 'id') || '=' || (e ->> 'personnes'), ',' order by (e ->> 'personnes')::int desc) from jsonb_array_elements(public.statistiques_publication('pA') -> 'passions') e$s$), 'moto=3,cuisine=2');
select banc.cas('la répartition ne nomme AUCUN compte', banc.val(banc.id('A'), $s$select (public.statistiques_publication('pA')::text ~ '[0-9a-f]{8}-0000-4000-8000')::text$s$), 'false');
-- Abonnés gagnés : M est venu sur le profil depuis la publication, D non.
insert into public.follows (follower_id, following_id, status) values (banc.id('M'), banc.id('A'), 'accepted'), (banc.id('D'), banc.id('A'), 'accepted');
select banc.cas('abonnés gagnés : M (venu par la publication), pas D', banc.stat('A', 'pA', 'abonnes_gagnes'), '1');
select banc.cas('abonnés parmi les personnes touchées : M et D', banc.stat('A', 'pA', 'abonnes_touches'), '2');
-- Commentaires et partages : ceux des AUTRES.
insert into public.post_comments (id, post_id, author_id, content) values ('c1', 'pA', banc.id('B'), 'Bravo'), ('c2', 'pA', banc.id('A'), 'Merci');
insert into public.posts (id, author_id, content, shared_from_post_id) values ('pM', banc.id('M'), 'regardez', 'pA');
select banc.cas('1 commentaire (celui de l''auteur ne compte pas)', banc.stat('A', 'pA', 'commentaires'), '1');
select banc.cas('1 partage', banc.stat('A', 'pA', 'partages'), '1');

-- ── Le tableau de bord de l'auteur ───────────────────────────────────────────────────────────
insert into public.post_impressions (post_id, user_id, jour, n) values ('pA', banc.id('C'), banc.auj() - 8, 6);
-- L'ordre d'écriture d'un lot : celui des identifiants, quel que soit l'ordre reçu (pas d'interblocage entre comptes).
select banc.cas('un lot écrit ses lignes dans l''ordre des identifiants', (select (position('order by a.id' in prosrc) > 0)::text || '/' || (position('order by pr.id' in prosrc) > 0)::text from pg_proc where proname = 'enregistrer_vues'), 'true/true');
insert into public.profil_vues (profil_id, user_id, jour, n) values (banc.id('A'), banc.id('C'), banc.auj() - 9, 2);
select banc.cas('7 jours : 17 impressions (pA 7 + pA2 10)', banc.createur('A', 7, 'impressions'), '17');
select banc.cas('7 jours précédents : 6', banc.createur('A', 7, 'impressions_avant'), '6');
select banc.cas('28 jours : 23, la période englobe les deux', banc.createur('A', 28, 'impressions'), '23');
select banc.cas('personnes touchées sur 7 jours : 5', banc.createur('A', 7, 'personnes'), '5');
select banc.cas('abonnés : 2, tous nouveaux', banc.createur('A', 7, 'abonnes') || '/' || banc.createur('A', 7, 'abonnes_nouveaux'), '2/2');
select banc.cas('vues du profil : 3 sur 7 jours, 2 avant', banc.createur('A', 7, 'vues_profil') || '/' || banc.createur('A', 7, 'vues_profil_avant'), '3/2');
select banc.cas('une durée inconnue retombe sur 7 jours', banc.createur('A', 5, 'jours'), '7');
select banc.cas('les publications les plus vues, dans l''ordre', banc.val(banc.id('A'), $s$select string_agg((e ->> 'post_id') || '=' || (e ->> 'impressions'), ',') from jsonb_array_elements(public.statistiques_createur(7) -> 'publications') e$s$), 'pA2=10,pA=7');
select banc.cas('B a son propre tableau, vide', banc.createur('B', 7, 'impressions') || '/' || banc.createur('B', 7, 'vues_profil'), '0/0');
select banc.cas('le visiteur ne l''exécute pas', banc.val(null, $s$select public.statistiques_createur(7)::text$s$), 'err:42501');

-- ── La purge du détail garde les totaux ──────────────────────────────────────────────────────
insert into public.post_impressions (post_id, user_id, jour, n) values ('pA', banc.id('B'), banc.auj() - 430, 3);
insert into public.profil_vues (profil_id, user_id, jour, n) values (banc.id('A'), banc.id('B'), banc.auj() - 430, 1);
select banc.cas('un compte n''exécute pas la purge', banc.val(banc.id('A'), $s$select public.purger_vues_detail()::text$s$), 'err:42501');
do $d$ begin
  begin
    perform public.purger_vues_detail(interval '7 days');
    perform banc.cas('purge à 7 jours : refusée', 'acceptée', 'err:22023');
  exception when others then
    perform banc.cas('purge à 7 jours : refusée', 'err:' || sqlstate, 'err:22023');
  end;
end $d$;
select banc.cas('la purge retire les 2 lignes de plus de 13 mois', public.purger_vues_detail()::text, '2');
select banc.cas('le détail récent est toujours là', (select count(*)::text from public.post_impressions where post_id = 'pA' and jour = banc.auj()), '5');
select banc.cas('les totaux n''ont pas bougé', banc.total('pA'), '7/5');

-- ── Cascade ──────────────────────────────────────────────────────────────────────────────────
delete from public.posts where id = 'pA2';
select banc.cas('supprimer la publication emporte son détail et son total', (select count(*) from public.post_impressions where post_id = 'pA2') || '/' || (select count(*) from public.post_statistiques where post_id = 'pA2'), '0/0');
select banc.cas('décor : C a du détail et une vue de profil', (select (count(*) > 0)::text from public.post_impressions where user_id = banc.id('C')) || '/' || (select count(*) from public.profil_vues where user_id = banc.id('C')), 'true/1');
delete from public.profiles where id = banc.id('C');
select banc.cas('supprimer un profil emporte ce qu''il a vu', (select count(*) from public.post_impressions where user_id = banc.id('C')) || '/' || (select count(*) from public.profil_vues where user_id = banc.id('C')), '0/0');
select banc.cas('le total de la publication, lui, reste (un nombre, sans personne)', banc.total('pA'), '7/5');
