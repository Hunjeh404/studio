-- Apply after studio_world.sql. Old game tables stay private and untouched.
create table private.studio_tides (
 owner text primary key, token uuid not null, spot int not null, fish int, cm numeric, target real,
 bite timestamptz, hooked timestamptz, landed boolean not null default false
);
create table private.studio_shores (
 owner text not null, spot int not null check(spot between 0 and 7), primary key(owner,spot)
);
create table private.studio_aquarium (
 household text not null, owner text not null, fish int not null check(fish between 0 and 39), qty int not null,
 best numeric, recent numeric, caught timestamptz, primary key(household,owner,fish)
);
alter table private.studio_tides enable row level security;
alter table private.studio_shores enable row level security;
alter table private.studio_aquarium enable row level security;
revoke all on private.studio_tides,private.studio_shores,private.studio_aquarium from public,anon,authenticated;
create or replace function private.studio_play(actor text, op text, arg jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 home text; permitted text[];
 t timestamptz;
 r private.studio_tides;
 outbox jsonb:='{}';
 kind text:=arg->>'item';
 dest text:=arg->>'to';
 msg text:=btrim(arg->>'body');
 loc int:=(arg->>'spot')::int;
 power real:=(arg->>'power')::real;
 hr int; phase int; accuracy real; f int; u real; limits int[];
 -- Species order matches public/angling.js. Each row gives small, typical and trophy lengths in cm.
 sizes int[][]:=array[[8,16,26],
 [14,30,43],
 [19,32,47],
 [48,86,142],
 [42,77,121],
 [10,17,28],
 [24,49,92],
 [14,26,41],
 [33,64,115],
 [21,44,74],
 [10,18,28],
 [19,32,51],
 [19,36,67],
 [17,32,55],
 [22,34,49],
 [22,41,66],
 [16,26,38],
 [11,18,25],
 [33,58,95],
 [30,56,92],
 [11,19,30],
 [6,10,15],
 [4,7,9],
 [15,25,34],
 [24,43,82],
 [18,31,48],
 [13,25,36],
 [9,17,26],
 [38,64,91],
 [27,53,96],
 [38,71,106],
 [34,68,92],
 [44,89,147],
 [17,25,34],
 [54,128,185],
 [6,10,15],
 [17,26,37],
 [19,28,37],
 [35,63,98],
 [48,68,91]];
begin
 if not exists(select 1 from private.studio_members() where id=actor and mine)
 then raise exception 'studio_denied' using errcode='42501'; end if;
 -- Refuse ambiguous membership. A client cannot choose a household or supply its roster.
 select case when count(distinct f.family_id)=1 then min(f.family_id::text) end into home
 from public.family_members f join public.profile_access p on p.profile_id=f.profile_id
 where p.auth_user_id=auth.uid() and p.role='self' and p.revoked_at is null
 and f.role in ('guardian','adult') and public.house_is_family();
 if home is null then raise exception 'studio_denied' using errcode='42501';end if;
 select array_agg(m.id) into permitted from private.studio_members() m where
   m.id='kid:'||home or exists(select 1 from public.family_members fm
     where fm.family_id::text=home and fm.profile_id::text=m.id);
 if permitted is null or not (actor=any(permitted)) then
   raise exception 'studio_denied' using errcode='42501';
 end if;
 if op is distinct from 'read' then perform pg_advisory_xact_lock(324543,102); end if;
 t:=clock_timestamp();
 hr:=extract(hour from t at time zone 'Asia/Seoul');
 phase:=case when hr between 5 and 8 then 1 when hr between 9 and 16 then 2 when hr between 17 and 20 then 4 else 3 end;
 case
 when op='read' then null;
 when op='outfit' then
   if kind is null or kind not in ('bear','cat','tiger','dog','penguin','rabbit','siamese','lion','otter','hoonjay','kitten','pinkcat')
     then raise exception 'bad_animal'; end if;
   insert into private.studio_avatars values(actor,kind) on conflict(owner) do update set animal=excluded.animal;
 when op='send' then
   if dest is null or not (dest=any(permitted)) or dest=actor or msg is null or length(msg) not between 1 and 300
      then raise exception 'bad_letter'; end if;
   insert into private.studio_letters(sender,recipient,body) values(actor,dest,msg);
 when op='open' then
   update private.studio_letters set opened=true where id=(arg->>'id')::uuid and recipient=actor and sender=any(permitted) and not opened;
 when op='spot' then
   insert into private.studio_shores values(actor,loc) on conflict do nothing;
   insert into private.studio_tides(owner,token,spot,target) values(actor,gen_random_uuid(),loc,.29+random()*.58)
   on conflict(owner) do update set token=excluded.token,spot=excluded.spot,target=excluded.target,
    bite=null,hooked=null,fish=null,cm=null,landed=false returning * into r;
   outbox:=jsonb_build_object('token',r.token,'target',r.target);
 when op in ('cast','hook','land') then
   select * into r from private.studio_tides where owner=actor and token=(arg->>'token')::uuid for update;
   if not found then raise exception 'expired_cast';end if;
   if op='cast' then
     if r.bite is not null or power is null or power not between 0 and 1 then raise exception 'bad_cast';end if;
     accuracy:=abs(power-r.target);
     f:=r.spot*5+case when random()<case when accuracy<.055 then .76 else .45 end then phase else 0 end;
     u:=(random()+random()+random())/3;
     if random()<.045 then u:=.87+.13*random();end if;
     r.cm:=round((sizes[f+1][2]+(u-.5)*2*(case when u<.5 then sizes[f+1][2]-sizes[f+1][1]
                                                 else sizes[f+1][3]-sizes[f+1][2] end))::numeric,1);
     r.bite:=t+(2.2+random()*2.6+accuracy*4)*interval '1 second';
     update private.studio_tides set bite=r.bite,fish=case when accuracy<=.15 then f end,cm=r.cm where owner=actor;
     outbox:=jsonb_build_object('bite',r.bite,'wide',accuracy>.15);
   elsif op='hook' then
     if r.fish is null or r.hooked is not null or t<r.bite or t>r.bite+interval '2.6 seconds' then
       delete from private.studio_tides where owner=actor and not landed;
       outbox:='{"miss":true}';
     else
       update private.studio_tides set hooked=t where owner=actor;
       outbox:=jsonb_build_object('fish',r.fish,'cm',r.cm);
     end if;
   else
     if r.hooked is null or t<r.hooked+interval '2 seconds' or t>r.hooked+interval '70 seconds' then raise exception 'expired_cast';end if;
     if not r.landed then
       update private.studio_tides set landed=true where owner=actor;
       insert into private.studio_aquarium values(home,actor,r.fish,1,r.cm,r.cm,t)
        on conflict(household,owner,fish) do update set qty=studio_aquarium.qty+1,best=greatest(studio_aquarium.best,excluded.best),
         recent=excluded.recent,caught=t;
     end if;
     outbox:=jsonb_build_object('fish',r.fish,'cm',r.cm);
   end if;
 else raise exception 'bad_op';
 end case;
 return outbox || jsonb_build_object('time',t,'phase',phase,
  'animal',(select animal from private.studio_avatars where owner=actor),
  'spots',coalesce((select jsonb_agg(spot) from private.studio_shores where owner=actor),'[]'),
  'tank',coalesce((select jsonb_agg(a order by caught desc) from (
    select q.owner,q.fish,q.qty,q.best,q.recent,q.caught
      from private.studio_aquarium q where q.household=home and q.owner=any(permitted)
    union all
    -- Only show historical entries whose finder belongs to the verified household.
    select 'legacy',case b.item when 'goby' then 0 when 'bream' then 24 else 8 end,
      b.total,null::numeric,null::numeric,b.found_at
      from private.studio_book b where b.item in ('goby','bream','ray') and b.finder=any(permitted)
   ) a),'[]'),
  'mail',coalesce((select jsonb_agg(l order by sent_at desc) from (
     select id,sender,body,sent_at,opened from private.studio_letters where recipient=actor and sender=any(permitted) order by opened,sent_at desc limit 80
   ) l),'[]'));
end $$;
