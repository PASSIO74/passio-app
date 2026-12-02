-- ═══════════════════════════════════════════════════════════════════════════
-- PURGE PONCTUELLE — discussion d'activité orpheline (2026-11-28)
--
-- Mesuré en production le 2026-11-28 (canal ①, lecture seule) : UNE conversation
-- `evgrp_xpqncmda2mwhl1v1j`, créée le 2026-11-15, sans activité `xpqncmda2mwhl1v1j`,
-- sans aucun membre, 3 messages. Elle date d'avant la migration « activités » du
-- 2026-11-28 (purge de `evgrp_<id>` même sans `conv_id`), qui empêche désormais
-- qu'une suppression d'activité en laisse une.
--
-- Données seulement (ni structure, ni droits). Canal ② (PostgREST, service_role)
-- indisponible ce jour (clé locale refusée en 401) : passage par le canal ③, revu.
--
-- Gardes : on ne supprime QUE si la conversation est toujours orpheline (aucune
-- activité de cet identifiant) ET sans membre. Rejouable : rien à faire = OK.
-- ═══════════════════════════════════════════════════════════════════════════
begin;

do $p$
declare
  v_id constant text := 'evgrp_xpqncmda2mwhl1v1j';
begin
  if exists (select 1 from public.conversations c where c.id = v_id) then
    if exists (select 1 from public.events e where 'evgrp_' || e.id = v_id) then
      raise exception 'purge orpheline : l''activité existe — rien n''est supprimé';
    end if;
    if exists (select 1 from public.conv_members m where m.conv_id = v_id) then
      raise exception 'purge orpheline : la conversation a des membres — rien n''est supprimé';
    end if;
    delete from public.conv_messages where conv_id = v_id;
    delete from public.conversations where id = v_id;
  end if;
end
$p$;

-- Verdict.
select 'discussion orpheline evgrp_xpqncmda2mwhl1v1j : supprimée, messages compris' as controle,
  case when not exists (select 1 from public.conversations where id = 'evgrp_xpqncmda2mwhl1v1j')
        and not exists (select 1 from public.conv_messages where conv_id = 'evgrp_xpqncmda2mwhl1v1j')
       then 'OK' else 'ECHEC' end as valeur;

commit;
