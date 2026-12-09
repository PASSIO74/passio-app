-- Les profils existants et les créations par les anciens clients reçoivent
-- chacun une valeur. Une restauration peut réinsérer l'identifiant sauvegardé.
begin;

alter table public.profiles add column handle text collate "C"
  default ('membre.' || right(replace(gen_random_uuid()::text, '-', ''), 18))
  not null
  constraint profiles_handle_forme check (
    handle ~ '^[a-z0-9._]{3,30}$' and handle ~ '[a-z0-9]'
    and handle !~ '(^|[^a-z0-9_])(passio|moderation|moderateur|administrateur|admin|support|securite)($|[^a-z0-9_])'
  );

-- L'ordre C sert à la fois l'unicité et la recherche par préfixe.
create unique index profiles_handle_unique on public.profiles (handle);

grant select (handle) on public.profiles to anon, authenticated;
grant update (handle) on public.profiles to authenticated;

select 'Identifiant attribué à chaque profil' as controle,
       case when count(*) = count(distinct handle) then 'OK' else 'ECHEC' end as valeur
from public.profiles;

commit;
