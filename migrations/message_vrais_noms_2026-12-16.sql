-- ═══════════════════════════════════════════════════════════════════════════
-- MESSAGE À TOUS LES MEMBRES — passage aux vrais noms (2026-12-16)
--
-- À appliquer APRÈS migration_vrais_noms_2026-12-16.sql, et seulement une fois
-- le texte validé par Benjamin. Envoyé depuis SON compte (« ben_fondateur »),
-- dans la conversation privée qu'il a déjà avec chaque membre, ou dans une
-- conversation créée pour l'occasion. Une notification « message » par membre,
-- au même format que celles du serveur (le contenu du message n'y voyage pas).
--
-- Deux textes : le membre qui doit encore donner son nom, et celui dont le nom
-- est déjà posé (comptes Google). Rejouable : un membre qui a déjà reçu ce
-- message (marqueur `vn` dans le contenu) ne le reçoit pas deux fois.
-- ═══════════════════════════════════════════════════════════════════════════
begin;

-- Le fondateur signe de son vrai nom, comme tout le monde.
update public.profiles set first_name = 'Benjamin', last_name = 'Ladame'
 where handle = 'ben_fondateur';

do $$
declare
  moi public.profiles%rowtype;
  m record;
  conv text;
  msg text;
  texte text;
  corps jsonb;
  envoyes int := 0;
  rnd text;
begin
  -- Les notifications posées ici sont celles du SERVEUR (trg_notifications_origine).
  perform set_config('passio.notification_serveur', '1', true);
  select * into moi from public.profiles where handle = 'ben_fondateur';
  if moi.id is null then raise exception 'compte ben_fondateur introuvable'; end if;

  for m in select p.id, p.identite_statut from public.profiles p where p.id <> moi.id loop
    -- Déjà reçu ?
    if exists (
      select 1 from public.conv_messages x
        join public.conv_members a on a.conv_id = x.conv_id and a.user_id = m.id
       where x.from_id = moi.id and x.content ~ '"vn": ?"2026-12-16"'
    ) then continue; end if;

    -- La conversation privée existante, sinon une neuve.
    select c.id into conv
      from public.conversations c
      join public.conv_members a on a.conv_id = c.id and a.user_id = moi.id
      join public.conv_members b on b.conv_id = c.id and b.user_id = m.id
     where not c.is_group
       and (select count(*) from public.conv_members z where z.conv_id = c.id) = 2
     order by c.created_at desc limit 1;
    if conv is null then
      rnd := substr(replace(gen_random_uuid()::text, '-', ''), 1, 17);
      conv := 'conv_x' || rnd;
      -- ⚠️ `trg_rate_limit` borne à 10 conversations par minute et par `created_by`,
      -- et la minute est celle de la TRANSACTION (now()) : une boucle sur tous les
      -- membres depuis le seul compte du fondateur dépasse ce plafond et annule tout
      -- (premier essai du 16/12 : 14 conversations à créer). Une conversation à deux
      -- est posée au nom du MEMBRE (une par membre, donc jamais au-delà du plafond) ;
      -- les deux participants y sont membres à part égale.
      insert into public.conversations (id, is_group, created_by) values (conv, false, m.id);
      insert into public.conv_members (conv_id, user_id) values (conv, moi.id), (conv, m.id);
    end if;

    texte := E'Bonjour ! 👋\n\nGrande nouvelle sur PASSIO : à partir d''aujourd''hui, plus de pseudo ni d''anonymat. Chaque membre apparaît sous son vrai prénom et son vrai nom.\n\nPourquoi ? Parce que sur PASSIO on se rencontre en vrai, et qu''on n''écrit pas de la même façon quand on signe de son nom : moins de haters, plus de confiance.\n\n'
      || case when m.identite_statut = 'a_completer'
           then E'En attendant, ton pseudo est masqué et ton compte s''affiche « Membre en vérification ». À ta prochaine ouverture de l''app, il te suffit d''indiquer ton prénom et ton nom : 30 secondes.\n\n'
           else E'Ton compte affiche déjà ton prénom et ton nom : tu n''as rien à faire.\n\n' end
      || E'Plus tard, une pièce d''identité pourra être demandée pour confirmer les noms.\n\nMerci d''être là depuis le début !\nBenjamin, fondateur de PASSIO';

    corps := jsonb_build_object('type', 'text', 'text', texte, 'vn', '2026-12-16',
               'sp', jsonb_build_object('n', moi.username, 'e', coalesce(moi.emoji, '✨'), 'c', coalesce(moi.color, '#7c3aed')));
    if not public.conv_message_forme_valide(corps::text) then
      raise exception 'forme de message refusée par conv_message_forme_valide';
    end if;

    msg := 'msg_x' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 17);
    insert into public.conv_messages (id, conv_id, from_id, content) values (msg, conv, moi.id, corps::text);
    insert into public.notifications (id, user_id, kind, from_id, ref_id, content, seen, origine)
    values ('n_' || msg || '_' || left(m.id, 8), m.id, 'message', moi.id, conv,
            moi.username || ' t''a envoyé un message', false, 'serveur')
    on conflict (id) do nothing;
    envoyes := envoyes + 1;
    conv := null;
  end loop;
  raise notice 'messages envoyés : %', envoyes;
end $$;

select 'Un message par membre' as controle,
       case when (select count(distinct a.user_id)
                    from public.conv_messages x
                    join public.conv_members a on a.conv_id = x.conv_id
                    join public.profiles f on f.id = x.from_id and f.handle = 'ben_fondateur'
                   where x.content ~ '"vn": ?"2026-12-16"' and a.user_id <> f.id)
                 = (select count(*) - 1 from public.profiles)
            then 'OK' else 'ECHEC' end as valeur
union all
select 'Le fondateur signe de son vrai nom',
       case when (select username from public.profiles where handle = 'ben_fondateur') = 'Benjamin Ladame'
            then 'OK' else 'ECHEC' end;

commit;
