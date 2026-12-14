-- One shared child in this household. Studio aliases both guardian profiles without changing other apps.
create function private.studio_members() returns table(id text, kind text, label text, via text, mine boolean)
 language sql stable security definer set search_path='' as $$
 with household as (
   select f.family_id from public.family_members f join public.profile_access a on f.profile_id=a.profile_id
   where public.house_is_family() and a.auth_user_id=auth.uid() and a.role='self'
     and a.revoked_at is null and f.role in ('guardian','adult')
 ), parents as (
   select a.auth_user_id, f.profile_id, case f.role when 'guardian' then 'dad' else 'mom' end as kind
   from household h join public.family_members f using(family_id)
   join public.profile_access a on a.profile_id=f.profile_id and a.role='self' and a.revoked_at is null
   where f.role in ('guardian','adult')
 )
 select p.profile_id::text,p.kind,case p.kind when 'dad' then '아빠' else '엄마' end,
        p.kind, p.auth_user_id=auth.uid() from parents p
 union all
 select 'kid:'||f.family_id::text,'kid',
        (array_agg(coalesce(nullif(p.nickname,''),'아이') order by q.kind,p.id))[1],
        'family', bool_or(q.auth_user_id=auth.uid())
 from parents q join public.profile_access a on a.auth_user_id=q.auth_user_id
 join public.profiles p on p.id=a.profile_id
 join public.family_members f on p.id=f.profile_id and f.family_id in (select family_id from household)
 where a.revoked_at is null and a.role='guardian' and p.is_child
 group by f.family_id
$$;
create function public.studio_identity() returns jsonb language sql stable security invoker set search_path=''
 as $$ select coalesce(jsonb_agg(m order by kind,via),'[]') from private.studio_members() m $$;

-- Everyone in this home can watch. Only the profile's own login can publish.
create policy studio_read on realtime.messages for select to authenticated
 using (extension in ('broadcast','presence') and (select realtime.topic()) in
        (select 'studio:v1:'||id from private.studio_members()));
create policy studio_publish on realtime.messages for insert to authenticated
 with check (extension in ('broadcast','presence') and (select realtime.topic()) in
        (select 'studio:v1:'||id from private.studio_members() where mine));

create table private.studio_items (
 owner text not null, item text not null, qty int not null check(qty>=0), primary key(owner,item)
);
create table private.studio_book (
 item text primary key, finder text not null, found_at timestamptz default now(), total int not null default 1
);
create table private.studio_farm (
 plot int primary key check(plot between 1 and 6), crop text not null, farmer text not null,
 ready timestamptz not null, watered boolean not null default false
);
create table private.studio_letters (
 id uuid primary key default gen_random_uuid(), sender text not null, recipient text not null,
 body text not null, gift text, sent_at timestamptz default now(), opened boolean not null default false
);
create index studio_inbox on private.studio_letters(recipient,sent_at desc);
create table private.studio_round (
 actor text primary key, token uuid not null, kind text not null, bite timestamptz not null, deadline timestamptz not null
);
alter table private.studio_items enable row level security;
alter table private.studio_book enable row level security;
alter table private.studio_farm enable row level security;
alter table private.studio_letters enable row level security;
alter table private.studio_round enable row level security;
revoke all on private.studio_items, private.studio_book, private.studio_farm, private.studio_letters,
 private.studio_round from public,anon,authenticated;

create table private.studio_avatars (
 owner text primary key, animal text not null
);
alter table private.studio_avatars enable row level security;
revoke all on private.studio_avatars from public,anon,authenticated;

create function private.studio_play(actor text, op text, arg jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 t timestamptz;
 goods text := arg->>'item';
 dest text := arg->>'to';
 msg text := btrim(arg->>'body');
 src text;
 slot int := (arg->>'plot')::int;
 new_item text;
 r private.studio_round;
 notice jsonb := '{}';
begin
 if not exists(select 1 from private.studio_members() where id=actor and mine)
 then raise exception 'studio_denied' using errcode='42501'; end if;
 -- A single short transaction serializes the three characters' competing actions.
 if op is distinct from 'read' then perform pg_advisory_xact_lock(324543, 102); end if;
 t := clock_timestamp();
 case
 when op='read' then null;
 when op='outfit' then
   if goods is null or goods not in ('bear','cat','tiger','dog','penguin','rabbit','siamese','lion','otter','hoonjay','kitten','pinkcat')
     then raise exception 'bad_animal'; end if;
   insert into private.studio_avatars values(actor,goods)
     on conflict(owner) do update set animal=excluded.animal;
 when op in ('fish','bug') then
   r.bite := t + case when op='fish' then (1.8+random()*3.2)*interval '1 second' else interval '0 seconds' end;
   r.deadline := r.bite + case when op='fish' then interval '3.5 seconds' else interval '8 seconds' end;
   r.token := gen_random_uuid();
   insert into private.studio_round values(actor,r.token,op,r.bite,r.deadline)
      on conflict on constraint studio_round_pkey do update set token=excluded.token,kind=excluded.kind,bite=excluded.bite,deadline=excluded.deadline;
   notice := jsonb_build_object('token',r.token,'bite',r.bite,'deadline',r.deadline);
 when op='catch' then
   delete from private.studio_round where studio_round.actor=studio_play.actor and token=(arg->>'token')::uuid returning * into r;
   if not found or t<r.bite or t>r.deadline then
     notice := '{"miss":true}';
   else
     new_item := (case when r.kind='fish' then array['goby','goby','bream','ray']
                 else array['ladybug','ladybug','butterfly','beetle'] end)[1+floor(random()*4)::int];
   end if;
 when op='plant' then
   if goods is null or goods not in ('carrot','berry','corn') then raise exception 'bad_seed'; end if;
   insert into private.studio_farm(plot,crop,farmer,ready) values(slot,goods,actor,
     t+case goods when 'carrot' then interval '1 minute' when 'berry' then interval '5 minutes' else interval '15 minutes' end)
     on conflict do nothing;
   if not found then raise exception 'plot_changed'; end if;
 when op='water' then
   update private.studio_farm set watered=true, ready=t+(ready-t)*0.5 where plot=slot and not watered and ready>t;
   if not found then raise exception 'plot_changed'; end if;
 when op='harvest' then
   delete from private.studio_farm where plot=slot and ready<=t returning crop into new_item;
   if not found then raise exception 'plot_changed'; end if;
 when op in ('store','take','send') then
   if op='send' then
     if dest is null or not exists(select 1 from private.studio_members() where id=dest) or dest=actor or msg is null or length(msg) not between 1 and 300
        then raise exception 'bad_letter'; end if;
     insert into private.studio_letters(sender,recipient,body,gift) values(actor,dest,msg,goods);
   end if;
   if op<>'send' or goods is not null then
     src := case when op='take' then 'shared' else actor end;
     update private.studio_items set qty=qty-1 where owner=src and item=goods and qty>0;
     if not found then raise exception 'empty_bag'; end if;
     if op<>'send' then
       insert into private.studio_items values(case when op='take' then actor else 'shared' end,goods,1)
         on conflict(owner,item) do update set qty=studio_items.qty+1;
     end if;
   end if;
 when op='open' then
   update private.studio_letters set opened=true where id=(arg->>'id')::uuid and recipient=actor and not opened returning gift into goods;
   if found and goods is not null then
     insert into private.studio_items values(actor,goods,1) on conflict(owner,item) do update set qty=studio_items.qty+1;
   end if;
 else raise exception 'bad_op';
 end case;
 if new_item is not null then
   insert into private.studio_items values(actor,new_item,1) on conflict(owner,item) do update set qty=studio_items.qty+1;
   insert into private.studio_book(item,finder) values(new_item,actor) on conflict(item) do update set total=studio_book.total+1;
   notice := jsonb_build_object('won',new_item);
 end if;
 return notice || jsonb_build_object('time',t,
   'animal',(select animal from private.studio_avatars where owner=actor),
   'bag',coalesce((select jsonb_object_agg(item,qty) from private.studio_items where owner=actor and qty>0),'{}'),
   'stock',coalesce((select jsonb_object_agg(item,qty) from private.studio_items where owner='shared' and qty>0),'{}'),
   'book',coalesce((select jsonb_object_agg(item,to_jsonb(b)) from private.studio_book b),'{}'),
   'plots',coalesce((select jsonb_object_agg(plot,to_jsonb(f)) from private.studio_farm f),'{}'),
   'mail',coalesce((select jsonb_agg(l order by sent_at desc) from (
     select * from private.studio_letters where recipient=actor order by opened, sent_at desc limit 80
   ) l),'[]'));
end $$;
create function public.studio_play(actor text, op text, arg jsonb default '{}') returns jsonb
 language sql security invoker set search_path='' as $$ select private.studio_play(actor,op,arg) $$;
revoke all on function private.studio_members(),public.studio_identity(),private.studio_play(text,text,jsonb),
 public.studio_play(text,text,jsonb) from public,anon;
grant usage on schema private to authenticated;
grant execute on function private.studio_members(),public.studio_identity(),private.studio_play(text,text,jsonb),
 public.studio_play(text,text,jsonb) to authenticated;
