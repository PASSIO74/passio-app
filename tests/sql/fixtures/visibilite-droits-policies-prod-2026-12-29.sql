-- ═══════════════════════════════════════════════════════════════════════════
-- FIXTURE — les 27 policies de PRODUCTION de `comment_likes`, `post_comments`,
-- `post_likes` et `posts`, relevées le 2026-12-29 par le canal ① (`pg_policy`,
-- `pg_get_expr`) : nom, table, commande, PERMISSIVE ou RESTRICTIVE, rôles et
-- expressions, à l'identique. Huit d'entre elles appellent un des trois prédicats
-- de visibilité ; les autres sont là parce qu'une policy restrictive ne se juge
-- qu'avec les permissives qui l'accompagnent.
-- GÉNÉRÉE : ne pas la retoucher à la main, la relever de nouveau.
-- ═══════════════════════════════════════════════════════════════════════════

create policy "comment_likes_insert_own" on public.comment_likes as permissive for insert to public
  with check (((user_id = (( SELECT auth.uid() AS uid))::text) AND (NOT suppression_de_mon_compte()) AND (NOT (EXISTS ( SELECT 1
   FROM post_comments k
  WHERE ((k.id = comment_likes.comment_id) AND is_blocked_with(k.author_id)))))));

create policy "comment_likes_visibilite_insert" on public.comment_likes as restrictive for insert to authenticated
  with check (comment_target_visible(comment_id));

create policy "comment_likes_delete_own" on public.comment_likes as permissive for delete to public
  using ((user_id = (( SELECT auth.uid() AS uid))::text));

create policy "comment_likes_lecture_hors_blocage" on public.comment_likes as restrictive for select to authenticated
  using (((user_id = (( SELECT auth.uid() AS uid))::text) OR (NOT is_blocked_with(user_id))));

create policy "comment_likes_select" on public.comment_likes as permissive for select to anon,authenticated
  using (((user_id = (( SELECT auth.uid() AS uid))::text) OR comment_target_visible(comment_id)));

create policy "Ecriture propre" on public.post_comments as permissive for insert to authenticated
  with check (((author_id = (( SELECT auth.uid() AS uid))::text) AND (NOT post_auteur_bloque(post_id)) AND (NOT suppression_de_mon_compte())));

create policy "post_comments_visibilite_insert" on public.post_comments as restrictive for insert to authenticated
  with check (post_is_visible(post_id));

create policy "Suppression propre" on public.post_comments as permissive for delete to public
  using ((author_id = (( SELECT auth.uid() AS uid))::text));

create policy "post_comments_delete_auteur_publication" on public.post_comments as permissive for delete to authenticated
  using ((EXISTS ( SELECT 1
   FROM posts p
  WHERE ((p.id = post_comments.post_id) AND (p.author_id = (( SELECT auth.uid() AS uid))::text)))));

create policy "Lecture selon visibilite du post" on public.post_comments as permissive for select to public
  using (((author_id = (( SELECT auth.uid() AS uid))::text) OR post_is_visible(post_id)));

create policy "post_comments_privee_lecture_anon" on public.post_comments as restrictive for select to anon
  using ((NOT publication_privee_pour_visiteur(post_id)));

create policy "post_comments_select_auteur_publication" on public.post_comments as permissive for select to authenticated
  using ((EXISTS ( SELECT 1
   FROM posts p
  WHERE ((p.id = post_comments.post_id) AND (p.author_id = (( SELECT auth.uid() AS uid))::text)))));

create policy "Update propre" on public.post_comments as permissive for update to authenticated
  using ((author_id = (( SELECT auth.uid() AS uid))::text))
  with check (((author_id = (( SELECT auth.uid() AS uid))::text) AND (NOT post_auteur_bloque(post_id)) AND (NOT suppression_de_mon_compte())));

create policy "post_comments_visibilite_update" on public.post_comments as restrictive for update to authenticated
  using (post_is_visible(post_id))
  with check (post_is_visible(post_id));

create policy "Ecriture propre" on public.post_likes as permissive for insert to authenticated
  with check (((user_id = (( SELECT auth.uid() AS uid))::text) AND (NOT post_auteur_bloque(post_id)) AND (NOT suppression_de_mon_compte())));

create policy "post_likes_visibilite_insert" on public.post_likes as restrictive for insert to authenticated
  with check (post_is_visible(post_id));

create policy "Suppression propre" on public.post_likes as permissive for delete to public
  using ((user_id = (( SELECT auth.uid() AS uid))::text));

create policy "Lecture selon visibilite du post" on public.post_likes as permissive for select to public
  using (((user_id = (( SELECT auth.uid() AS uid))::text) OR post_is_visible(post_id)));

create policy "post_likes_privee_lecture_anon" on public.post_likes as restrictive for select to anon
  using ((NOT publication_privee_pour_visiteur(post_id)));

create policy "Ecriture propre" on public.posts as permissive for insert to public
  with check (((author_id = (( SELECT auth.uid() AS uid))::text) AND (NOT suppression_de_mon_compte())));

create policy "Suppression propre" on public.posts as permissive for delete to public
  using ((author_id = (( SELECT auth.uid() AS uid))::text));

create policy "Lecture respectant les comptes prives" on public.posts as permissive for select to public
  using (((author_id = (( SELECT auth.uid() AS uid))::text) OR (NOT (EXISTS ( SELECT 1
   FROM profiles pr
  WHERE ((pr.id = posts.author_id) AND (pr.is_private = true))))) OR abonne_accepte_non_bloque(author_id)));

create policy "Masquage apres signalements" on public.posts as restrictive for select to public
  using (((author_id = (( SELECT auth.uid() AS uid))::text) OR (NOT post_masque(id))));

create policy "posts_lecture_hors_blocage" on public.posts as restrictive for select to authenticated
  using (((author_id = (( SELECT auth.uid() AS uid))::text) OR (NOT publication_masquee_pour_moi(id))));

create policy "posts_privee_lecture_anon" on public.posts as restrictive for select to anon
  using ((NOT publication_privee_pour_visiteur(id)));

create policy "posts_edition_sans_moderation" on public.posts as restrictive for update to authenticated
  using ((NOT (EXISTS ( SELECT 1
   FROM contenus_masques m
  WHERE ((m.target_type = 'post'::text) AND (m.target_id = posts.id))))))
  with check ((NOT (EXISTS ( SELECT 1
   FROM contenus_masques m
  WHERE ((m.target_type = 'post'::text) AND (m.target_id = posts.id))))));

create policy "posts_modifier_texte_auteur" on public.posts as permissive for update to authenticated
  using ((author_id = (( SELECT auth.uid() AS uid))::text))
  with check ((author_id = (( SELECT auth.uid() AS uid))::text));
