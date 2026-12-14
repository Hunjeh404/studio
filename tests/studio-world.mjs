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
const login=u=>db.exec("reset role;set role authenticated; set test.viewer='"+u+"';")
const action=async(a,o,arg={})=>(await db.query("select studio_play($1,$2,$3) as x",[a,o,JSON.stringify(arg)])).rows[0].x
await login('a')
const members=async()=>(await db.query('select studio_identity() x')).rows[0].x;
assert.deepEqual((await members()).filter(p=>p.mine).map(p=>p.id),['D','kid:1']);
await action('kid:1','outfit',{item:'pinkcat'});
await action('D','outfit',{item:'pinkcat'});
await db.exec("set test.topic='studio:v1:D';insert into realtime.messages values('broadcast');set test.topic='studio:v1:M'")
await assert.rejects(db.exec("insert into realtime.messages values('broadcast')"),/security/)
assert.equal((await db.query('select * from realtime.messages')).rows.length,1)
await assert.rejects(action('M','read'),/denied/);await action('kid:1','read')
await action('kid:1','plant',{plot:1,item:'berry'})
await action('D','water',{plot:1})
await assert.rejects(action('kid:1','water',{plot:1}),/changed/)
let x=await action('D','bug')
let {won:item}=await action('D','catch',x)
assert.ok(item);assert.ok((await action('D','catch',x)).miss)
await action('D','store',{item});await action('kid:1','take',{item})
await assert.rejects(action('D','take',{item}),/empty/)
await action('kid:1','send',{item,to:'M',body:'test'})
assert.deepEqual((await action('D','read')).mail,[])
await db.exec("reset role; update private.studio_farm set ready=now()-interval '1 minute'")
await login('b')
assert.deepEqual((await members()).filter(p=>p.mine).map(p=>p.id),['kid:1','M']);
assert.equal((await action('kid:1','read')).animal,'pinkcat');
assert.equal((await action('kid:1','read')).plots[1].farmer,'kid:1');
await assert.rejects(action('D','read'),/denied/);
await action('M','harvest',{plot:1});await assert.rejects(action('kid:1','harvest',{plot:1}),/changed/)
let letter=(await action('M','read')).mail[0]
await action('M','open',letter);assert.equal((await action('M','open',letter)).bag[item],1)
let fish=await action('kid:1','fish');assert.ok((await action('kid:1','catch',fish)).miss)
await login('g');assert.deepEqual(await members(),[]);await assert.rejects(action('D','read'),/denied/)
console.log('PASS')
}catch(e){console.error(e.message,e.where,e.detail,e.stack.split('\n').slice(-2));process.exitCode=1}
await db.close()
