export const species=[
["문절망둑","Acanthogobius flavimanus",8,16,26,"all"],
["전갱이","Trachurus japonicus",14,30,43,"am"],
["고등어","Scomber japonicus",19,32,47,"day"],
["갈치","Trichiurus lepturus",48,86,142,"night"],
["방어","Seriola quinqueradiata",42,77,121,"pm"],
["보리멸","Sillago japonica",10,17,28,"all"],
["넙치","Paralichthys olivaceus",24,49,92,"am"],
["문치가자미","Pseudopleuronectes yokohamae",14,26,41,"day"],
["노랑가오리","Hemitrygon akajei",33,64,115,"night"],
["양태","Platycephalus indicus",21,44,74,"pm"],
["볼락","Sebastes inermis",10,18,28,"all"],
["쥐노래미","Hexagrammos otakii",19,32,51,"am"],
["돌돔","Oplegnathus fasciatus",19,36,67,"day"],
["조피볼락","Sebastes schlegelii",17,32,55,"night"],
["감성돔","Acanthopagrus schlegelii",22,34,49,"pm"],
["숭어","Mugil cephalus",22,41,66,"all"],
["학공치","Hyporhamphus sajori",16,26,38,"am"],
["정어리","Sardinops melanostictus",11,18,25,"day"],
["붕장어","Conger myriaster",33,58,95,"night"],
["농어","Lateolabrax japonicus",30,56,92,"pm"],
["쥐치","Stephanolepis cirrhifer",11,19,30,"all"],
["자리돔","Chromis notata",6,10,15,"am"],
["파랑돔","Pomacentrus coelestis",4,7,9,"day"],
["쏠배감펭","Pterois lunulata",15,25,34,"night"],
["참돔","Pagrus major",24,43,82,"pm"],
["벵에돔","Girella punctata",18,31,48,"all"],
["독가시치","Siganus fuscescens",13,25,36,"am"],
["용치놀래기","Parajulis poecilepterus",9,17,26,"day"],
["곰치","Gymnothorax kidako",38,64,91,"night"],
["능성어","Hyporthodus septemfasciatus",27,53,96,"pm"],
["삼치","Scomberomorus niphonius",38,71,106,"all"],
["가다랑어","Katsuwonus pelamis",34,68,92,"am"],
["만새기","Coryphaena hippurus",44,89,147,"day"],
["날치","Cheilopogon agoo",17,25,34,"night"],
["황다랑어","Thunnus albacares",54,128,185,"pm"],
["멸치","Engraulis japonicus",6,10,15,"all"],
["청어","Clupea pallasii",17,26,37,"am"],
["꽁치","Cololabis saira",19,28,37,"day"],
["대구","Gadus macrocephalus",35,63,98,"night"],
["연어","Oncorhynchus keta",48,68,91,"pm"]
];
export const phases=['종일','새벽 05–09시','낮 09–17시','밤 21–05시','저녁 17–21시'];
// x, z and seaward heading. An approach point is on dry ground, never on the water.
export const coast=[
 ['나무 선착장',1.6,11.87,0],
 ['조개 모래톱',-4.6,9.04,-.28],
 ['서쪽 갯바위',-10.66,1.4,-1.53],
 ['잔잔한 만',-7.62,-7.72,-2.84],
 ['산호 여울',8.45,5.9,1.32],
 ['해초 숲',-8.54,6.57,-.93],
 ['먼바다 곶',8.94,-1.6,1.82],
 ['북쪽 물골',.32,-8.92,3.14]
];
export const portrait=i=>'<span class="portrait" style="background-position:'+i%5*25+'% '+Math.floor(i/5)*100/7+'%"></span>';
const clamp=(x,lo=0,hi=1)=>Math.max(lo,Math.min(hi,x));
const mix=(a,b,u)=>a+(b-a)*u;
// The log keeps each angler's history. Only the family record is exhibited.
// Stable owner ordering makes tied lengths independent of the last catch timestamp.
export function bestBySpecies(rows){
 const winners=new Map();
 for(const row of rows){
   const old=winners.get(row.fish);
   const cm=row.best??0, previous=old?.best??0;
   if(!old || cm>previous || (cm===previous && row.owner<old.owner))winners.set(row.fish,row);
 }
 return winners;
}

function fishInk(T){
 // Same light thresholds as the constant ramp in Blender. Keep the tank's tinted fill light.
 const ramp=new T.DataTexture(new Uint8Array([0,0,126,255]),4,1,T.RedFormat);
 ramp.minFilter=ramp.magFilter=T.NearestFilter;
 ramp.needsUpdate=true;
 const mat=new T.MeshToonMaterial({vertexColors:true,gradientMap:ramp,side:T.DoubleSide});
 mat.onBeforeCompile=shader=>{
   shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
// Orthographic camera, so a grazing normal is nearly perpendicular to view Z.
float outline = 1.0 - smoothstep(.19,.26,abs(normal.z));
outgoingLight = mix(outgoingLight,vec3(.009,.021,.041),outline);
#include <opaque_fragment>`);
 };
 return mat;
}

export async function loadReef(T){
 const res=await fetch('./reef.bin?v=2');
 if(!res.ok)throw Error('reef');
 const src=await new Response(res.body.pipeThrough(new DecompressionStream('gzip'))).json();
 const toon=fishInk(T);
 const gear=new T.MeshStandardMaterial({vertexColors:true,roughness:.64,side:T.DoubleSide});
 const templates={};
 return key=>{
   const isFish=Number.isInteger(key);
   if(!templates[key]){
     const [v,faces,hex]=src[key],xyz=[],rgb=[],palette=hex.map(h=>new T.Color('#'+h));
     for(const [a,b,c,i] of faces)for(const ix of [a,b,c]){
       xyz.push(...v[ix].map(n=>n*.0005));rgb.push(...palette[i].toArray());
     }
     const g=new T.BufferGeometry();
     g.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
     g.setAttribute('color',new T.Float32BufferAttribute(rgb,3)); g.computeVertexNormals();
     if(isFish){
       // Average normals across each continuous loft, keeping separate fin and eye meshes sharp.
       // Expand again for the face colours, which can differ across a shared edge.
       const surface=new T.BufferGeometry();
       surface.setAttribute('position',new T.Float32BufferAttribute(v.flat(),3));
       surface.setIndex(faces.flatMap(([a,b,c])=>[a,b,c]));
       surface.computeVertexNormals();
       const smooth=surface.getAttribute('normal'), normals=g.getAttribute('normal');
       for(let i=0;i<normals.count;i++){
         const j=surface.index.getX(i);
         if(smooth.getX(j)||smooth.getY(j)||smooth.getZ(j))normals.copyAt(i,smooth,j);
       }
       surface.dispose();
     }
     templates[key]=g;
   }
   const mesh=new T.Mesh(templates[key],isFish?toon:gear);
   return mesh;
 };
}
// Deform only the tail. Shared geometry for the same species receives the same phase.
export function swim(mesh,t,amp=.1){
 const p=mesh.geometry.attributes.position;
 const orig=mesh.geometry.userData.rest??=p.array.slice();
 for(let i=0;i<p.count;i++){
   const x=orig[i*3],bend=Math.max(0,.26-x);
   p.setZ(i,orig[i*3+2]+amp*bend*bend*2*Math.sin(t+6*x));
 }
 p.needsUpdate=true;
}
function tone(freq,duration=.07,shift=1.45){
 try {
   const audio=tone.ctx??=new AudioContext();
   if(audio.state==='suspended')audio.resume();
   const osc=audio.createOscillator(), gain=audio.createGain(), t=audio.currentTime;
   osc.frequency.setValueAtTime(freq,t);osc.frequency.exponentialRampToValueAtTime(freq*shift,t+duration);
   gain.gain.setValueAtTime(.043,t);gain.gain.exponentialRampToValueAtTime(.0001,t+duration);
   osc.connect(gain);gain.connect(audio.destination);osc.start();osc.stop(t+duration);
 }catch{}
}
export function fishery(ctx,load,call,onTank){
 const {THREE:T,scene,player,camera,face,stop,standUp,toast}=ctx;
 const V=(...args)=>new T.Vector3(...args);
 const root=new T.Group();scene.add(root);root.visible=false;
 const lamp=new T.PointLight(0xffeed2,0,5,2);
 lamp.position.set(-1.3,1.87,1.7);root.add(lamp);
 const ctrl=document.createElement('div'), near=document.createElement('button');
 ctrl.id='angler';ctrl.hidden=true;near.id='shore-prompt';near.hidden=true;
 document.body.append(ctrl,near);
 ctrl.innerHTML='<div class="fishTop"><div><strong></strong><small></small></div><button data-x aria-label="낚시 그만하기">×</button></div>'+
 '<div class="fishDesk"><section class="reward" hidden></section><div class="fishMsg" role="status"></div><div class="track"><b></b><i></i></div><div class="measure"></div><div class="fishBtns"><button id="reel"></button><button id="seeTank" hidden>수족관</button></div></div>';
 const $=s=>ctrl.querySelector(s), key=$('#reel');
 let state='',spot=-1,nearest=-1,version=0,elapsed=0,power=0,target=0,token,bite=0,wide=false,held=false;
 let speciesId,cm,tension,progress,fightTime,pull,over=0,slack=0,hard=0,beat=0,previousBest=0;
 let make,rod,handle,float,fish,ringTime=99,splashPos=0;
 const fx=ctx.waterFX,water=-.219;
 const line=new T.Line(new T.BufferGeometry().setFromPoints(Array.from({length:15},()=>V())),new T.LineBasicMaterial({color:0x344e50}));
 line.frustumCulled=false;root.add(line);
 function attachHandle(){
   handle=new T.Group();
   const brass=new T.MeshStandardMaterial({color:0xffc24f,roughness:.38});
   const crank=new T.Mesh(new T.BoxGeometry(.082,.021,.024),brass);
   crank.position.x=.037;
   const knob=new T.Mesh(new T.CylinderGeometry(.02,.02,.068,10),new T.MeshStandardMaterial({color:0x253843}));
   knob.rotation.x=Math.PI/2;knob.position.set(.08,0,-.027);
   handle.position.set(.074,-.066,-.073);handle.add(crank,knob);rod.add(handle);
 }
 function flexRod(bend){
   const g=rod.geometry,p=g.attributes.position,orig=g.userData.rest??=p.array.slice();
   for(let i=0;i<p.count;i++){
     const x=orig[3*i],s=clamp((x-.16)/1.03);
     p.setY(i,orig[3*i+1]-s*s*bend);
   }
   p.needsUpdate=true;
 }
 const dropGeo=new T.SphereGeometry(.034,6,4),dropMat=new T.MeshBasicMaterial({color:0xe4ffff});
 const drops=Array.from({length:13},()=>{const d=new T.Mesh(dropGeo,dropMat);root.add(d);return d});
 function splash(z,x=0){
   ringTime=0;splashPos=z;tone(240,.18,.36);
   const a=root.rotation.y;
   fx.impact.value.set(root.position.x+Math.sin(a)*z+Math.cos(a)*x,
                       root.position.z+Math.cos(a)*z-Math.sin(a)*x,0);
 }
 // Only nearby schools need simulation. Pass actual positions and headings to the water shader.
 function scan(time,hide){
   let best=Infinity,count=0;nearest=-1;
   const p=player().hero.position;
   for(let i=0;i<coast.length;i++){
     const [,x,z,angle]=coast[i],d=Math.hypot(p.x-x,p.z-z);
     const aiming=state&&spot===i&&['ready','charge','flight','wait','bite'].includes(state);
     if(hide||(!aiming&&(state||d>=4.75)))continue;
     if(!aiming&&d<best){nearest=i;best=d}
     if(count>=fx.shoals.value.length)continue;
     const range=aiming?1.55+target*4.5:1.95;
     const cx=x+Math.sin(angle)*range,cz=z+Math.cos(angle)*range;
     const weight=aiming?1:clamp((4.75-d)/1.3);
     fx.shoals.value[count].set(cx,cz,weight*weight*(3-2*weight),i*3.87);
     for(let j=0;j<3;j++){
       const a=time*(.96+j*.173)+j*2.09+i*1.78;
       const u=.44+.042*Math.sin(time*.73+j),v=.36+.04*Math.cos(time*.65+i);
       const dx=Math.cos(a)*u,dz=-Math.sin(a)*v,n=Math.hypot(dx,dz);
       fx.swimmers.value[count*3+j].set(cx+u*Math.sin(a),cz+v*Math.cos(a),dx/n,dz/n);
     }
     count++;
   }
   fx.shoalCount.value=count;
   near.hidden=nearest<0;
   if(nearest>=0)near.textContent=best<1.05?'낚시 시작 · '+coast[nearest][0]:'물고기 떼 발견  ›';
 }
 function approach(){
   if(nearest<0||state)return;
   const i=nearest,[,x,z]=coast[i];
   ctx.walk(x,z,()=>start(i));
 }
 near.onclick=approach;
 function set(next,msg,label){
   state=next;elapsed=0;held=false;ctrl.dataset.step=next;
   $('.fishMsg').textContent=msg;key.textContent=label;key.disabled=['loading','flight','hooking','landing','saving'].includes(next);
   $('.track').hidden=!['ready','charge','fight','bite'].includes(next);
   $('.measure').textContent='';$('.reward').hidden=next!=='won';$('#seeTank').hidden=next!=='won';
 }
 function close(){
   version++;state='';held=false;fx.impact.value.z=2;root.visible=false;ctrl.hidden=true;
   document.body.classList.remove('angling');
   if(fish)root.remove(fish);fish=null;
 }
 $('[data-x]').onclick=close;
 $('#seeTank').onclick=()=>{close();onTank(speciesId)};
 async function start(i){
   const [,x,z,a]=coast[i];
   if(Math.hypot(player().hero.position.x-x,player().hero.position.z-z)>1.05)return;
   close();spot=i;const v=version;
   stop();standUp();face(a);root.position.set(x,0,z);root.rotation.y=a;
   document.body.classList.add('angling');ctrl.hidden=false;near.hidden=true;
   $('strong').textContent=coast[i][0];$('small').textContent='낚시 준비 중';
   set('loading','물살을 살피는 중…','준비 중');
   try{
     const [factory,r]=await Promise.all([load(),call('spot',{spot:i})]);
     if(v!==version)return;
     make=factory;
     if(!rod){rod=make('rod');attachHandle();float=make('float');float.rotation.z=Math.PI/2;root.add(rod,float)}
     lamp.intensity=ctx.isNight()?5.2:1.5;root.visible=true;power=0;target=r.target;token=r.token;ringTime=99;
     $('small').textContent=phases[r.phase]+' · 한국 시각';
     set('ready','길게 눌러 금색 구간에서 놓으세요','길게 눌러 던지기');
   }catch{if(v===version){close();toast('낚시 준비에 실패했어요. 다시 시도해 주세요.')}}
 }
 function lose(msg){set('lost',msg,'다시 던지기');tone(300,.24,.39)}
 async function act(op,args,cb){
   const v=version;
   try{const w=await call(op,{token,...args});if(v===version)cb(w)}
   catch{if(v===version){
     if(op==='land')set('retry','연결을 확인한 뒤 다시 저장해 주세요.','저장 재시도');
     else lose('연결이 끊겼어요. 다시 던져 주세요.');
   }}
 }
 function cast(){
   set('flight','찌가 물에 닿을 때까지…','던지는 중');tone(280,.32,2.6);bite=Infinity;
   act('cast',{power},r=>{bite=performance.now()+(Date.parse(r.bite)-Date.parse(r.time));wide=r.wide});
 }
 function hook(){
   set('hooking','낚싯줄을 당기는 중…','챔질 중');tone(510,.18,2.8);
   act('hook',{},r=>{
     if(r.miss)return lose('물고기가 미끼를 놓쳤어요.');
     speciesId=r.fish;cm=r.cm;
     previousBest=bestBySpecies(r.tank).get(speciesId)?.best??0;
     fish=make(speciesId);root.add(fish);
     const size=clamp((cm-species[speciesId][2])/(species[speciesId][4]-species[speciesId][2]));
     hard=clamp(.45*size+.55*cm/150);progress=0;tension=.32;over=slack=fightTime=beat=0;
     fish.scale.setScalar(.34+Math.sqrt(cm/185)*.81);
     set('fight','누르면 감고, 놓으면 줄을 풀어요','누르고 감기');
   });
 }
 function land(){
   set('saving','길이를 재고 있어요…','기록 중');
   act('land',{},r=>{
     const [name,latin]=species[r.fish],winner=bestBySpecies(r.tank).get(r.fish);
     const cm=winner.best.toFixed(1);
     const message=r.cm<winner.best?'수족관 최대어 '+cm+' cm 유지':
       r.cm===previousBest||winner.owner!==ctx.identity()?'가족 최고 기록과 같아요':
       previousBest?'가족 최고 기록! 수족관 최대어 교체':'가족 수족관에 전시했어요';
     set('won',message,'한 번 더');
     $('.reward').innerHTML=portrait(r.fish)+'<div><strong>'+name+' · '+r.cm.toFixed(1)+' cm</strong><small>'+latin+'</small></div>';
     tone(550,.37,2);setTimeout(()=>tone(830,.34,1.5),130);
   });
 }
 function press(){
   if(state==='ready'){set('charge','금색 가운데를 노리세요','놓아서 던지기');held=true;tone(330)}
   else if(state==='bite')hook();
   else if(state==='wait')lose('너무 빨랐어요. 찌가 잠길 때 낚아채세요.');
   else if(state==='fight')held=true;
   else if(state==='retry')land();
   else if(state==='lost'||state==='won')start(spot);
 }
 function release(){if(held&&state==='charge')cast();held=false}
 key.onpointerdown=e=>{if(e.button!==0||!e.isPrimary)return;e.preventDefault();key.setPointerCapture(e.pointerId);press()};
 key.onpointerup=e=>{if(e.isPrimary)release()};
 key.onpointercancel=()=>{held=false;if(state==='charge')set('ready','다시 길게 눌러 주세요','길게 눌러 던지기')};
 addEventListener('keydown',e=>{if(!state)return;if(e.key==='Escape')close();if(e.code==='Space'){e.preventDefault();if(!e.repeat)press()}});
 addEventListener('keyup',e=>{if(e.code==='Space')release()});
 addEventListener('blur',()=>key.onpointercancel());
 function fight(dt){
   fightTime+=dt;
   const speed=1.76+hard*.7;
   pull=clamp(.46+.45*Math.sin(fightTime*speed-1)+.18*Math.sin(fightTime*4.8+speciesId));
   tension=clamp(tension+dt*((held?.29+hard*.13:-.45)+pull*.29),0,1);
   progress=clamp(progress+dt*(held?(.276-.076*hard)*(1-pull*.48):-.059*pull));
   over=tension>.91?over+dt:0;slack=tension<.08?slack+dt:0;
   if(over>.53)return lose('줄이 끊어졌어요. 빨간 구간에서는 손을 떼세요.');
   if(slack>1.25||fightTime>53)return lose('줄이 느슨해져 물고기가 빠졌어요.');
   if(progress>=1){splash(.9);set('landing','잡았다!','끌어올리는 중');return}
   if(held && fightTime>beat){tone(390+tension*560,.037,.78);beat=fightTime+.105}
   $('.fishMsg').textContent=tension>.78?'손을 떼세요! 줄이 팽팽해요':tension<.2?'지금 감으세요!':pull>.73?'물고기가 버티고 있어요':'초록 구간에 장력을 유지하세요';
   key.textContent=held?'놓아서 풀기':'누르고 감기';
   key.classList.toggle('spinning',held);
   key.style.setProperty('--progress',(progress*100)+'%');
   $('.measure').textContent='장력 '+Math.round(tension*100)+'%   ·   남은 거리 '+(distance()*(1-progress)).toFixed(1)+' m';
   $('.track i').style.left=(tension*100)+'%';
 }
 const distance=()=>1.55+power*4.5;
 function tick(dt,hide){
   const t=performance.now()/1000;
   scan(t,hide);if(!state||!root.visible)return;
   elapsed+=dt;
   if(state==='charge')power=1-Math.abs(1-elapsed/1.15%2);
   if(state==='ready'||state==='charge'){
     $('.track b').style.left=(target*100)+'%';
     $('.track i').style.left=(power*100)+'%';
     $('.measure').textContent='강도 '+Math.round(power*100)+'%   ·   목표 '+(1.55+target*4.5).toFixed(1)+' m';
   }
   if(state==='flight'&&elapsed>.77){splash(distance());set('wait','툭… 찌가 쑥 잠길 때까지 기다리세요','기다리는 중')}
   if(state==='wait'&&performance.now()>=bite){
     if(wide)lose(power>target?'떼를 지나쳤어요. 조금 약하게 던져 보세요.':'거리가 짧았어요. 조금 더 세게 던져 보세요.');
     else {splash(distance());tone(920,.22,1.6);navigator.vibrate?.(55);set('bite','입질이 왔어요!','지금 낚아채기!')}
   }
   if(state==='bite'){
     $('.track i').style.left=100*clamp(1-elapsed/2.25)+'%';
     if(elapsed>2.25)lose('입질을 놓쳤어요.');
   }
   if(state==='fight')fight(dt);
   if(state==='landing'&&elapsed>1.18)land();
   pose(t,dt);
 }
 function pose(t,dt){
   const throwing=state==='flight', fishing=state==='fight', up=['landing','saving','won','retry'].includes(state);
   const pre=['ready','charge'].includes(state),u=throwing?clamp(elapsed/.77):1;
   const angle=pre?.74+power*1.32:throwing?mix(.74+power*1.32,.21,clamp(u*3)):up?1.03:fishing?.77-tension*.53+.065*Math.sin(t*11):state==='hooking'?1.17:.21;
   rod.rotation.order='YXZ';rod.rotation.y=-Math.PI/2;rod.rotation.z=angle;
   rod.position.set(-.24,.43,.26);
   const hero=player().hero;
   const joint=hero.userData.rig;
   if(joint?.armR)joint.armR.rotation.x=-1.12-angle*.5;
   if(joint?.armL)joint.armL.rotation.x=-1.06+(fishing&&held?.24*Math.sin(15*fightTime):0);
   if(joint?.hip&&fishing)joint.hip.rotation.z=.065*pull*Math.sin(fightTime*4);
   const bend=fishing?.27*tension+.04*pull:up?.08+hard*.09:throwing?.11*Math.sin(u*Math.PI):.01;
   flexRod(bend);
   if(fishing)handle.rotation.z+=dt*(held?15:-pull*4);
   const tip=V(1.19,-bend,0).applyQuaternion(rod.quaternion).add(rod.position);
   const z=fishing?mix(distance(),.91,progress):distance(),lift=state==='landing'?clamp(elapsed/1.13):up?1:0;
   const side=fishing?.41*Math.sin(t*5)*(1-progress):0;
   float.position.set(side,water+.047+.029*Math.sin(4*t),z);
   if(pre||throwing)float.position.lerpVectors(tip,V(0,water+.04,z),pre?0:u).add(V(0,pre?-.32:1.15*Math.sin(Math.PI*u),0));
   if(state==='bite')float.position.y-=.2+.06*Math.sin(t*13);
   float.visible=!up&&!fishing&&state!=='lost';
   if(fish){
     const wave=Math.sin(fightTime*3+speciesId);
     fish.visible=fishing||up;
     fish.position.set(side,up?mix(water,1.08,lift)+.39*Math.sin(Math.PI*lift)+.043*Math.sin(t*6):water-.125+.24*Math.max(0,wave),up?mix(.91,1.42,lift):z);
     fish.rotation.set([6,7,8].includes(speciesId)?1.08:0,up?-1.13+Math.sin(t*2)*.22:1.66+Math.sin(t*5)*.42,up?.19*Math.sin(t*4):wave*.34);
     swim(fish,t*(up?6:16),up?.11:.21);
     if(fishing&&wave>.95&&ringTime>.74)splash(z,side);
   }
   const dst=fish&&fish.visible?fish.localToWorld(V(.44,0,0)):null;
   if(dst)root.worldToLocal(dst);
   const end=dst||float.position, pos=line.geometry.attributes.position;
   line.visible=state!=='lost';
   for(let i=0;i<15;i++){const v=i/14;pos.setXYZ(i,mix(tip.x,end.x,v),mix(tip.y,end.y,v)-Math.sin(v*Math.PI)*(fishing?.06:.18),mix(tip.z,end.z,v))}
   pos.needsUpdate=true;
   ringTime+=dt;fx.impact.value.z=ringTime;
   drops.forEach((m,i)=>{m.visible=ringTime<.44;m.position.set(Math.sin(i*2.4)*ringTime,water+Math.sin(ringTime*Math.PI/.44)*(.13+i*.035),splashPos+Math.cos(i*2.4)*ringTime)});
 }
 function aim(){
   if(!state)return;
   root.updateMatrixWorld(true);
   const up=['landing','saving','won','retry'].includes(state), zoom=up?(state==='landing'?clamp(elapsed/.82):1):0;
   const end=up?mix(.91,1.1,zoom):state==='fight'?mix(distance(),.91,progress):5.7;
   const span=mix(Math.max(4.6,end+2.55),3.9,zoom);
   const center=root.localToWorld(V(0,mix(-.17,.46,zoom),end*.46));
   const dir=V(-.86,.66,.36).normalize().applyQuaternion(root.quaternion);
   camera.position.copy(center).addScaledVector(dir,60);
   camera.near=54;camera.zoom=Math.min((camera.right-camera.left)/span,(camera.top-camera.bottom)/mix(5.45,4.6,zoom));
   camera.lookAt(center);camera.updateProjectionMatrix();camera.updateMatrixWorld();
 }
 return {tick,close,aim,approach,get active(){return !!state},get nearby(){return nearest}};
}
