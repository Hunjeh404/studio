import {connectFamily,familyActors} from './studio-live.js?v=2';
import {fishery,bestBySpecies,loadReef,species,phases,coast,portrait} from './angling.js?v=4';
import {aquarium} from './aquarium.js?v=4';
const esc=s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const button=(id,label,cls='')=>'<button type="button" data-do="'+id+'" class="'+cls+'">'+label+'</button>';
export function initIsland(ctx){
 const {members,sb,rpc,player,toast,stop}=ctx;
 const dock=document.createElement('button'),panel=document.createElement('dialog');
 dock.id='isle';panel.id='island';document.body.append(dock,panel);
 const name=id=>members.find(m=>m.id===id)?.label||'가족';
 let id,world,live,tank,reef,revision=0,restore=false,conflict=false,view='',timer,writing=false;
 let online=[],linked=false,saving=Promise.resolve(),epoch=0;
 const actors=familyActors({...ctx,name});
 const load=()=>reef??=loadReef(ctx.THREE).catch(e=>{reef=null;throw e});
 const fish=fishery({...ctx,identity:()=>id},load,call,showTank);
 const mail=mailbox(ctx);
 const unread=()=>world?.mail.filter(r=>!r.opened).length||0;
 function status(ids=online,dup=conflict,on=linked){
   online=ids;conflict=dup;linked=on;
   dock.innerHTML='<b class="'+(dup?'warn':on?'on':'')+'"></b> '+(dup?'다른 기기에서 접속 중':'바다 수첩 · '+(linked?online.length+'명':'연결 중'))+(unread()?'<em>'+unread()+'</em>':'');
   if(dup){panel.close();fish.close();tank?.close()}
   if(panel.open&&view==='home')render();
 }
 function changed(){clearTimeout(timer);timer=setTimeout(()=>call('read').catch(()=>{}),220)}
 async function call(op,arg={}){
   if(conflict&&op!=='read')throw Error('duplicate');
   const who=id,seq=++revision;
   const r=await rpc('studio_play',{actor:who,op,arg});
   if(id!==who)throw Error('profile');
   if(op!=='read')live.notify();
   if(seq===revision||!world){
     world=r;
     if(restore){restore=false;ctx.restoreAnimal(r.animal)}
     status();if(tank?.active)tank.update(world.tank);
     if(panel.open&&view!=='write')render();
   }else changed();
   return r;
 }
 function setProfile(kind){
   const next=members.find(m=>m.mine&&m.kind===kind)?.id;
   if(!next||next===id)return;
   epoch++;fish.close();panel.close();tank?.close();id=next;restore=true;world=null;live.switchTo(id);
   call('read').catch(()=>toast('기록을 불러오지 못했어요. 수첩에서 다시 열어 주세요.'));
 }
 function outfit(kind){
   const actor=id;restore=false;
   saving=saving.then(()=>rpc('studio_play',{actor,op:'outfit',arg:{item:kind}})).catch(()=>toast('캐릭터를 이 기기에만 저장했어요.'));
 }
 async function showTank(preferred){
   const n=epoch;
   try{
     const factory=await load();if(epoch!==n||conflict)return;
     panel.close();stop();
     tank??=aquarium(ctx,factory,name);tank.open(world.tank,preferred);
   }catch{toast('수족관을 불러오지 못했어요.')}
 }
 function body(){
   if(!world)return button('retry','다시 불러오기');
   const caught=bestBySpecies(world.tank);
   if(view==='mail')return button('write','새 편지 쓰기','primary')+(world.mail.map(l=>'<article><strong>'+esc(name(l.sender))+'</strong><small>'+new Date(l.sent_at).toLocaleDateString('ko-KR')+'</small>'+(l.opened?'<p>'+esc(l.body)+'</p>':button('open:'+l.id,'읽기'))+'</article>').join('')||'<p>아직 도착한 편지가 없어요.</p>');
   if(view==='write')return '<form><label>받는 사람<select name="to">'+members.filter(m=>m.id!==id).map(m=>'<option value="'+esc(m.id)+'">'+esc(m.label)+'</option>').join('')+'</select></label><textarea name="body" aria-label="편지 내용" required maxlength="300" placeholder="가족에게 남길 이야기"></textarea><button class="primary">보내기</button></form>';
   if(view==='book')return '<p>한국 시각 · '+phases[world.phase]+'　|　가족 '+caught.size+' / 40종</p>'+coast.map(([title],i)=>{
     const seen=world.spots.includes(i);
     return '<h3>'+(seen?title:'미발견 해안 '+(i+1))+'</h3>'+species.slice(i*5,i*5+5).map(([n,latin,min,mid,max],j)=>{
       const k=i*5+j,found=caught.has(k),own=world.tank.find(r=>r.fish===k&&r.owner===id);
       const best=caught.get(k)?.best;
       const total=world.tank.reduce((n,r)=>r.fish===k?n+r.qty:n,0);
       return '<div class="entry '+(found?'':'unknown')+'">'+portrait(k)+'<div><strong>'+(found||seen?n:'???')+'</strong><small>'+phases[j]+' · '+(found||seen?min+'–'+max+' cm':'미발견')+'</small>'+
       (found?'<small>가족 '+total+'마리 · 최대 '+(best?best.toFixed(1)+' cm':'미측정')+'</small>'+(own?'<small>나 '+own.qty+'마리 · 최대 '+own.best.toFixed(1)+' cm</small>':''):'')+'</div></div>';
     }).join('');
   }).join('');
   return '<div class="cover">'+portrait(world.tank[0]?.fish??24)+'<strong>가족 수족관</strong><small>'+caught.size+' / 40종</small>'+button('tank','수족관 입장')+'</div>'+
   '<div class="pages">'+button('book','어류 도감 <small>내가 찾은 포인트 '+world.spots.length+' / 8</small>')+button('mail','우편함 <small>새 편지 '+unread()+'통</small>')+'</div>'+
   '<h3>출현 시간대</h3><p>'+phases[world.phase]+' · 한국 시각<br>정원 대문을 지나 모래사장을 걸어 보세요. 물고기 떼 주변에 둥근 물결이 생겨요.</p>'+
   '<p>금색 구간에서 놓기 → 찌가 잠기면 낚아채기 → 장력이 높을 때 손을 떼고 낮을 때 감기</p><small>접속 중　'+esc(online.map(name).join(' · '))+'</small>';
 }
 function render(){
   const top=panel.querySelector('section')?.scrollTop||0;
   panel.innerHTML='<header>'+(view!=='home'?button('back','‹','back'):'')+'<h2>'+({home:'바다 수첩',book:'어류 도감',mail:'우편함',write:'편지 쓰기'})[view]+'</h2>'+button('close','×','close')+'</header><section>'+body()+'</section>';
   panel.querySelector('section').scrollTop=top;
 }
 function open(page){
   if(conflict)return toast('왼쪽 위에서 다른 프로필을 선택해 주세요.');
   stop();view=page;render();panel.querySelector('section').scrollTop=0;
   if(!panel.open)panel.showModal();if(page!=='write')changed();
 }
 dock.onclick=()=>open('home');
 panel.onclick=e=>{
   const cmd=e.target.closest('[data-do]')?.dataset.do;if(!cmd)return;
   const [op,k]=cmd.split(':');
   if(op==='close')panel.close();
   else if(op==='back')open(view==='write'?'mail':'home');
   else if(op==='tank')showTank();
   else if(op==='open')call('open',{id:k}).catch(()=>toast('편지를 열지 못했어요.'));
   else if(op==='retry')changed();
   else open(op);
 };
 panel.onsubmit=async e=>{
   e.preventDefault();if(writing)return;
   const data=Object.fromEntries(new FormData(e.target));data.body=data.body.trim();if(!data.body)return;
   writing=true;
   try{await call('send',data);if(panel.open&&view==='write')open('mail')}
   catch{e.target.querySelector('button').textContent='전송 실패 · 다시 보내기'}
   finally{writing=false}
 };
 live=connectFamily({sb,members,...actors,changed,status,local:()=>{
   const {hero,kind}=player(),{x,y,z}=hero.position,q=n=>Math.round(n*100)/100;
   return [q(x),q(y),q(z),q(hero.rotation.y),kind,hero.userData.pose?.it.kind||'',fish.active?'fish':tank?.active?'tank':''];
 }});
 return {setProfile,outfit,blocked:()=>conflict||panel.open||tank?.active||fish.active,
   aim:fish.aim,renderTank:()=>tank?.render(),
   tap(ray){
     if(ray.intersectObject(mail,false).length){ctx.walk(2.39,4.07,()=>open('mail'));return true}
     if(fish.nearby>=0){
       const [,x,z,a]=coast[fish.nearby],pt=new ctx.THREE.Vector3(x+Math.sin(a)*1.95,-.27,z+Math.cos(a)*1.95);
       if(ray.ray.distanceToPoint(pt)<.95){fish.approach();return true}
     }
     return false;
   },
   tick(dt,stage){
     dock.hidden=stage||fish.active||tank?.active;
     fish.tick(dt,stage||panel.open||tank?.active||conflict);
     actors.draw(dt,stage||tank?.active||fish.active);live.tick(performance.now());
   }};
}
function mailbox({THREE:T,add,scene,box}){
 const g=new T.Group();g.position.set(2.63,0,3.55);scene.add(g);
 add(g,box(.12,.84,.12),'#c38d61',0,.43,0);add(g,box(.5,.38,.44),'#dd634f',0,.88,0);
 add(g,box(.33,.048,.025),'#70392d',0,.92,.23);add(g,box(.03,.3,.032),'#7a493d',.28,1.03,0);
 add(g,box(.15,.1,.04),'#ffd05f',.33,1.15,0);
 const hit=new T.Mesh(box(.56,1.15,.55));hit.layers.set(2);hit.position.y=.58;g.add(hit);return hit;
}
