import {connectFamily,familyActors} from './studio-live.js?v=1';

const items={
  goby:['🐟','망둑어'],bream:['🐠','참돔'],ray:['🪽','가오리'],
  ladybug:['🐞','무당벌레'],butterfly:['🦋','호랑나비'],beetle:['🪲','장수풍뎅이'],
  carrot:['🥕','당근'],berry:['🍓','딸기'],corn:['🌽','옥수수']
};
const titles={farm:'공동 농장',fish:'낚시',bug:'곤충 채집',stock:'공동 창고',book:'가족 도감',mail:'우편함'};
const spots={farm:[3.9,6.18],fish:[1.6,11.85],bug:[3.84,4.5],mail:[2.39,4.07],stock:[1.23,5.02]};
const icons={farm:'🌱',fish:'🎣',bug:'🦋',stock:'🧺',book:'📖',mail:'✉️'};
const item=k=>items[k]?.join(' ')||'';
const names=Object.keys(items);
const esc=s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const button=(id,label,cls='')=>'<button type="button" data-do="'+id+'" class="'+cls+'">'+label+'</button>';
const stamp=t=>new Date(t).toLocaleDateString('ko-KR',{month:'long',day:'numeric'});

export function initIsland(ctx) {
  const {members,sb,rpc,walk,stop,toast,player}=ctx;
  const dock=document.createElement('button'), panel=document.createElement('dialog');
  dock.id='isle'; panel.id='island';
  document.body.append(dock,panel);
  const name=id=>members.find(m=>m.id===id)?.label||'가족';
  const actors=familyActors({...ctx,name}), garden=buildGarden(ctx);
  let id, live, ids=[], conflict=false, connected=false, view='', world, seed='carrot', round;
  let restore=true, saving=Promise.resolve();
  let busy=false, revision=0, pending, offset=0, result='', refreshAfter=false;
  const now=()=>Date.now()+offset;
  const count=()=>world?.mail.filter(l=>!l.opened).length||0;
  function status(list=ids,dup=conflict,ok=connected) {
    ids=list; conflict=dup; connected=ok;
    dock.innerHTML='<b class="'+(dup?'warn':ok?'on':'')+'"></b> '+(dup?'다른 기기에서 접속 중':ok?'섬 생활 · '+list.length+'명':'섬 생활 · 연결 중')+
      (count()?'<em>'+count()+'</em>':'');
    if(dup && panel.open) panel.close();
    if(panel.open && !view) render();
  }
  function changed() {
    clearTimeout(pending);
    pending=setTimeout(()=>request('read'),180);
  }
  async function request(op,arg={}) {
    if(!id || conflict && op!=='read') return;
    if(busy && op==='read') { refreshAfter=true; return; }
    if(busy && busy!=='read')return;
    if(busy==='read')refreshAfter=true;
    const serial=++revision, page=view;
    busy=op;
    try {
      const w=await rpc('studio_play',{actor:id,op,arg});
      if(serial!==revision)return;
      if(restore) {restore=false;ctx.restoreAnimal(w.animal);}
      world=w;offset=Date.parse(w.time)-Date.now();
      if(op!=='read' && !w.token && !w.miss) live.notify();
      if(panel.open && page===view){
        if(w.token) round=w;
        else if(op==='catch') round=null;
        if(op==='send'){ view='mail';result='편지를 보냈어요.'; }
        else if(w.won) result=item(w.won)+' 획득!';
        else if(w.miss) result='아쉽게 놓쳤어요.';
        else if(op==='water') result='물을 줬어요. 남은 시간이 반으로 줄었어요.';
        else if(op==='plant') result=item(arg.item)+' 심기 완료';
        else if(op==='store'||op==='take')result=item(arg.item)+(op==='store'?' 보관 완료':' 꺼내기 완료');
        else if(op!=='read') result='';
      }
      garden.update(w.plots,now());
      status();
      if(panel.open && !(op==='read' && (round || panel.querySelector('textarea')))) render();
    }catch(e){
      if(serial!==revision)return;
      const retry=['plot_changed','empty_bag'].includes(e.message);
      result=retry?'다른 가족이 먼저 처리했어요.':'저장 상태를 확인하지 못했어요. 다시 열어 주세요.';
      if(op==='catch') round=null;
      if(panel.open) {
        const el=panel.querySelector('.result');
        if(el)el.textContent=result;
        if(view!=='write')render();
      }
      if(retry)refreshAfter=true;
    }finally{
      if(serial===revision){
        busy=false;
        if(refreshAfter) {refreshAfter=false;changed();}
      }
    }
  }
  function setProfile(kind) {
    const next=members.find(m=>m.mine&&m.kind===kind)?.id;
    if(!next || id===next)return;
    if(panel.open)panel.close();
    revision++; restore=true; busy=false; id=next; world=round=null; view=result='';refreshAfter=false;
    live.switchTo(id);
    request('read');
  }
  function open(key='') {
    if(conflict){toast('다른 기기에서 이 프로필을 사용 중이에요. 왼쪽 위에서 프로필을 바꿔 주세요.');return;}
    stop(); view=key; result='';round=null;render();
    if(!panel.open)panel.showModal();
    if(!world || !key) changed();
  }
  function go(key) {
    if(panel.open) panel.close();
    if(!spots[key])return open(key);
    walk(...spots[key],()=>open(key));
  }
  function inventory(bag,op) {
    return names.filter(k=>bag[k]).map(k=>'<div class="pair"><span>'+item(k)+' × '+bag[k]+'</span>'+button(op+':'+k,op==='store'?'맡기기':'꺼내기')+'</div>').join('')||'<p>아직 비어 있어요.</p>';
  }
  function body(){
    if(!world)return button('retry','섬 소식 불러오기');
    switch(view){
    case 'stock':return '<h3>내 가방</h3>'+inventory(world.bag,'store')+'<h3>가족이 함께 쓰는 창고</h3>'+inventory(world.stock,'take');
    case 'book':return '<p>처음 발견한 가족 · 모두 모은 횟수</p><div class="album">'+names.map(k=>{
      const b=world.book[k];return b?'<div><i>'+items[k][0]+'</i>'+items[k][1]+'<small>'+esc(name(b.finder))+' · '+b.total+'회</small></div>':'<div class="missing"><i>?</i>미발견</div>';
    }).join('')+'</div>';
    case 'mail':return button('write','새 편지 쓰기','primary')+ (world.mail.map(l=>'<article><strong>'+esc(name(l.sender))+'</strong><small>'+stamp(l.sent_at)+'</small>'+
        (l.opened?'<p>'+esc(l.body)+'</p>'+(l.gift?'<small>'+item(l.gift)+' 받음</small>':''):button('open:'+l.id,l.gift?'열고 선물 받기':'읽기'))+'</article>').join('')||'<p>아직 도착한 편지가 없어요.</p>');
    case 'write':return '<form><label>받는 사람<select name="to">'+members.filter(m=>m.id!==id).map(m=>'<option value="'+esc(m.id)+'">'+esc(m.label)+'</option>').join('')+'</select></label>'+
      '<textarea name="body" aria-label="편지 내용" required maxlength="300" placeholder="하고 싶은 이야기를 남겨 보세요."></textarea><label>선물<select name="item"><option value="">편지만 보내기</option>'+
      names.filter(k=>world.bag[k]).map(k=>'<option value="'+k+'">'+item(k)+' 한 개</option>').join('')+'</select></label><button class="primary">보내기</button></form>';
    case 'farm':return '<div class="seeds">'+['carrot','berry','corn'].map((k,i)=>button('seed:'+k,item(k)+'<small>'+[1,5,15][i]+'분</small>',k===seed?'active':'')).join('')+'</div>'+
      '<div class="album plots">'+Array.from({length:6},(_,i)=>{
        const n=i+1,p=world.plots[n];
        if(!p)return button('plant:'+n,'<i>＋</i>'+n+'번 밭<small>심기</small>');
        const left=Math.ceil((Date.parse(p.ready)-now())/1000);
        return button((left<=0?'harvest':p.watered?'wait':'water')+':'+n,'<i>'+items[p.crop][0]+'</i>'+esc(name(p.farmer))+'<small>'+(left<=0?'수확하기':(p.watered?'성장 중 ':'물 주기 ')+Math.floor(left/60)+'분 '+left%60+'초')+'</small>',left<=0?'active':'');
      }).join('')+'</div><p>물을 한 번 주면 남은 시간이 절반으로 줄어요.</p>';
    case 'fish':case 'bug':{
      const fish=view==='fish';
      return '<div class="pond '+(fish?'sea':'field')+'">'+(round&&!fish?button('catch','🦋','flutter'):'<span>'+(fish?'🎣':'🌼')+'</span>')+'</div>'+
        (round?(fish?button('catch','입질을 기다리세요…','primary hook'):'<p>날아다니는 나비를 눌러 보세요.</p>'):'<p>'+(fish?'찌가 움직이면 바로 낚아채세요.':'8초 안에 움직이는 곤충을 잡아 보세요.')+'</p>'+button(view,fish?'낚싯줄 던지기':'채집 시작','primary'));
    }
    default:return '<p class="online">'+esc(ids.map(name).join(' · ')||name(id))+'</p><div class="activities">'+Object.keys(titles).map(k=>
      button('go:'+k,'<i>'+icons[k]+'</i>'+titles[k]+'<small>'+({farm:Object.keys(world.plots).length+' / 6칸',fish:'선착장',bug:'꽃밭',stock:'가방 · 보관',book:Object.keys(world.book).length+' / 9종',mail:count()?'새 편지 '+count()+'통':'편지 쓰기'})[k]+'</small>')).join('')+'</div>';
    }
  }
  function render(){
    const scroll=panel.querySelector('section')?.scrollTop||0;
    panel.innerHTML='<header>'+(view?button('back','‹','back'):'')+'<h2>'+(titles[view]||(view==='write'?'편지 쓰기':'우리 가족의 섬'))+'</h2>'+button('close','×','close')+'</header><section><div class="result" role="status">'+esc(result)+'</div>'+body()+'</section>';
    panel.querySelector('section').scrollTop=scroll;
  }
  panel.addEventListener('submit',e=>{
    e.preventDefault();
    const data=Object.fromEntries(new FormData(e.target));
    data.body=data.body.trim();
    if(!data.body){e.target.elements.body.focus();return;}
    if(!data.item)delete data.item;
    request('send',data);
  });
  panel.onclick=e=>{
    const cmd=e.target.closest('[data-do]')?.dataset.do;
    if(!cmd)return;
    const [op,k]=cmd.split(':');
    if(op==='close')return panel.close();
    if(op==='back')return open(view==='write'?'mail':'');
    if(op==='go')return go(k);
    if(op==='write')return open('write');
    if(op==='retry')return request('read');
    if(op==='seed'){seed=k;render();return;}
    if(op==='wait')return;
    if(op==='catch') {if(round)request(op,{token:round.token});return;}
    if(op==='open')return request(op,{id:k});
    if(['water','plant','harvest'].includes(op))return request(op,{plot:+k,item:seed});
    request(op,k?{item:k}:{});
  };
  panel.addEventListener('close',()=>{if(!panel.open){view='';round=null;result='';}});
  dock.onclick=()=>open();
  setInterval(()=>{
    if(document.hidden)return;
    if(world)garden.update(world.plots,now());
    if(panel.open && view==='farm' && !panel.matches(':active'))render();
  },1000);
  setInterval(()=>{
    if(!panel.open || !round || (busy && busy!=='read'))return;
    if(now()>Date.parse(round.deadline)){round=null;result='다음 기회를 노려 보세요.';render();return;}
    const hook=panel.querySelector('.hook');
    if(hook && now()>=Date.parse(round.bite)){
      hook.textContent='지금 낚아채기!';hook.classList.add('bite');panel.querySelector('.pond').classList.add('bite');
    }
  },80);
  live=connectFamily({sb,members,...actors,changed,status,local:()=>{
    const {hero,kind}=player(),{x,y,z}=hero.position, quant=n=>Math.round(n*100)/100;
    return [quant(x),quant(y),quant(z),quant(hero.rotation.y),kind,hero.userData.pose?.it.kind||'',panel.open?view:''];
  }});
  function outfit(kind) {
    const actor=id;
    restore=false;
    saving=saving.then(()=>rpc('studio_play',{actor,op:'outfit',arg:{item:kind}}))
      .catch(()=>toast('캐릭터를 이 기기에만 저장했어요.'));
  }
  return {setProfile,outfit,blocked:()=>conflict||panel.open,tap(ray){
    const hit=ray.intersectObjects(garden.hits,false)[0];
    if(hit)go(hit.object.userData.spot);
    return !!hit;
  },tick(dt,stage){
    dock.hidden=stage;
    actors.draw(dt,stage);live.tick(performance.now());
  }};
}

function buildGarden({scene,THREE,box,sph,add}) {
  const hits=[], beds=[];
  const colors=Object.fromEntries(Object.entries({carrot:'#ff9247',corn:'#ffcf4a',berry:'#eb535b'}).map(([k,color])=>[k,new THREE.MeshToonMaterial({color})]));
  function spot(key,x,z,w,h,d) {
    const g=new THREE.Group();
    g.position.set(x,0,z);scene.add(g);
    const hit=new THREE.Mesh(new THREE.BoxGeometry(w,h,d));
    hit.layers.set(2); hit.position.y=h/2;hit.userData.spot=key;g.add(hit);hits.push(hit);
    return g;
  }
  const boxAt=(g,x,y,z,w,h,d,c)=>add(g,box(w,h,d),c,x,y,z);
  const ball=(g,x,y,z,r,c)=>add(g,sph(r),c,x,y,z);
  const farm=spot('farm',4.02,7.14,2.02,.54,1.35);
  boxAt(farm,0,.068,0,2.02,.13,1.33,'#cd9064');
  for(let i=0;i<6;i++){
    const x=(i%3-1)*.65,z=(Math.floor(i/3)-.5)*.64;
    boxAt(farm,x,.15,z,.59,.1,.57,'#90593d');
    const plant=new THREE.Group();farm.add(plant);plant.position.set(x,.2,z);
    for(const sign of [-1,1]){
      const leaf=ball(plant,sign*.085,.215,0,.09,'#83b458');
      leaf.scale.set(.75,1.55,.65);leaf.rotation.z=-sign*.86;
    }
    const fruit=ball(plant,0,.1,0,.125,'#f49542');
    beds.push({plant,fruit});plant.visible=false;
  }
  const mail=spot('mail',2.63,3.55,.56,1.15,.55);
  boxAt(mail,0,.43,0,.12,.84,.12,'#c38d61');
  boxAt(mail,0,.88,0,.5,.38,.44,'#dd634f');
  boxAt(mail,0,.923,.23,.33,.048,.025,'#70392d');
  boxAt(mail,.28,1.03,0,.03,.3,.032,'#7a493d');
  boxAt(mail,.33,1.15,0,.15,.1,.04,'#ffd05f');
  const chest=spot('stock',.69,4.89,.72,.58,.47);
  boxAt(chest,0,.21,0,.67,.4,.44,'#ad7356');
  boxAt(chest,0,.46,0,.72,.15,.47,'#e2a65e');
  boxAt(chest,0,.35,.25,.13,.16,.04,'#ffe48b');
  const meadow=spot('bug',4.1,3.7,1.44,.85,.75);
  for(let i=0;i<7;i++){
    const x=(i-3)*.18,z=Math.sin(i*4)*.16;
    ball(meadow,x,.15,z,.18,'#6da764');
    ball(meadow,x,.3,z,.09,['#ffe37b','#f7ada9','#fff6df'][i%3]);
  }
  for(const s of [-1,1]){
    const wing=ball(meadow,.1*s,.71,0,.14,'#84c9f5');
    wing.scale.set(.58,1,.35);wing.rotation.z=-.6*s;
  }
  const pier=spot('fish',1.6,11.92,1.15,1,.88);
  const rod=boxAt(pier,.36,.45,.14,.035,1.13,.035,'#81543a');rod.rotation.x=.68;
  boxAt(pier,.36,.42,.5,.009,.94,.009,'#fff4ce');
  ball(pier,.36,.05,.5,.07,'#ec5840');
  return {hits,update(plots,time){
    beds.forEach(({plant,fruit},i)=>{
      const p=plots[i+1];plant.visible=!!p;
      if(!p)return;
      const ripe=Date.parse(p.ready)<=time;
      plant.scale.setScalar(ripe?1.18:p.watered ? .88 : .6);
      fruit.visible=ripe;
      fruit.material=colors[p.crop]||fruit.material;
    });
  }};
}
