// Run in an isolated local database with @electric-sql/pglite installed. No external accounts or data.
import {PGlite} from '@electric-sql/pglite';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const db=new PGlite();
try{
await db.exec(`create schema auth; create schema realtime; create schema private; create role anon;create role authenticated;
create function auth.uid() returns text language sql as $$select current_setting('test.viewer')$$;
create function realtime.topic() returns text language sql as $$select current_setting('test.topic')$$;
create function public.house_is_family() returns boolean language sql as $$select auth.uid() in ('a','b')$$;
create table realtime.messages(extension text);
alter table realtime.messages enable row level security;
grant usage on schema realtime,auth to authenticated; grant select,insert on realtime.messages to authenticated;
create table profile_access(auth_user_id text,profile_id text,role text,revoked_at timestamptz);
create table family_members(profile_id text,family_id text,role text);
create table profiles(id text, nickname text, is_child boolean);
insert into profile_access values('a','D','self',null),('b','M','self',null),('a','K1','guardian',null),('b','K2','guardian',null);
insert into profiles values('K1','테스트 아이',true),('K2','테스트 아이',true);
insert into family_members values('D','1','guardian'),('M','1','adult'),('K1','1','child'),('K2','1','child');`)
await db.exec(readFileSync(new URL('../supabase/studio_world.sql',import.meta.url),'utf8'))
await db.exec(readFileSync(new URL("../supabase/studio_coast.sql",import.meta.url),"utf8"))
const login=u=>db.exec("reset role;set role authenticated; set test.viewer='"+u+"';")
const action=async(a,o,arg={})=>(await db.query("select studio_play($1,$2,$3) as x",[a,o,JSON.stringify(arg)])).rows[0].x
await db.exec(`insert into private.studio_aquarium values ('foreign','stranger',0,2,50,50,now()),('foreign','D',3,1,60,60,now()),('1','stranger',5,1,70,70,now());
 insert into private.studio_book(item,finder) values ('ray','stranger');
 insert into private.studio_letters(sender,recipient,body) values ('stranger','D','private');`)
await login('a')
assert.deepEqual((await action('D','read')).tank,[])
assert.deepEqual((await action('D','read')).mail,[])
const members=async()=>(await db.query('select studio_identity() x')).rows[0].x;
assert.deepEqual((await members()).filter(p=>p.mine).map(p=>p.id),['D','kid:1']);
await action('kid:1','outfit',{item:'pinkcat'});
await action('D','outfit',{item:'pinkcat'});
await db.exec("set test.topic='studio:v1:D';insert into realtime.messages values('broadcast');set test.topic='studio:v1:M'")
await assert.rejects(db.exec("insert into realtime.messages values('broadcast')"),/security/)
assert.equal((await db.query('select * from realtime.messages')).rows.length,1)
await assert.rejects(action('M','read'),/denied/);await action('kid:1','read')
await assert.rejects(action('D','plant',{plot:1,item:'berry'}),/bad_op/)
await action('kid:1','send',{to:'M',body:'test'})
assert.deepEqual((await action('D','read')).mail,[])
const bad=await action('D','spot',{spot:0});
assert.equal((await action('D','cast',{token:bad.token,power:0})).wide,true)
assert.equal((await action('D','hook',{token:bad.token})).miss,true)
for(let spot=0;spot<8;spot++){
 const {token,target}=await action('kid:1','spot',{spot})
 await action('kid:1','cast',{token,power:target})
 await assert.rejects(action('kid:1','land',{token}),/expired_cast/)
 await db.exec("reset role;update private.studio_tides set bite=clock_timestamp()-interval '1 second';set role authenticated")
 const {fish,cm,phase}=await action('kid:1','hook',{token})
 assert.ok(cm>0 && [spot*5,spot*5+phase].includes(fish))
 await db.exec("reset role;update private.studio_tides set hooked=clock_timestamp()-interval '6 seconds';set role authenticated")
 await action('kid:1','land',{token})
 const {tank}=await action('kid:1','land',{token})
 assert.equal(tank.find(x=>x.fish===fish).qty,1)
}
await login('b')
assert.deepEqual((await members()).filter(p=>p.mine).map(p=>p.id),['kid:1','M'])
const data=await action('kid:1','read')
assert.equal(data.animal,'pinkcat')
assert.equal(data.spots.length,8)
assert.equal(data.tank.length,8)
await assert.rejects(action('D','read'),/denied/)
let letter=(await action('M','read')).mail[0]
assert.equal((await action('M','open',letter)).mail[0].opened,true)
await login('g');assert.deepEqual(await members(),[]);await assert.rejects(action('D','read'),/denied/)
console.log('PASS')
}catch(e){console.error(e.message,e.where,e.detail,e.stack.split('\n').slice(-2));process.exitCode=1}
await db.close()
