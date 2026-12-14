// One private topic per profile. Supabase RLS authorizes the publisher,
// while the session key distinguishes tabs competing for the same profile.
export function connectFamily({sb, members, local, show, remove, changed, status}) {
  const tabs = new Map(), online = new Map(), seen = new Map();
  const key = crypto.randomUUID();
  let active, joined, last = '', next = 0, duplicate = false;
  function update() {
    const ids = [...online.keys()];
    const other = online.get(active);
    duplicate = !!other && other.key !== key;
    status(ids, duplicate, tabs.get(active)?.ready && !!other);
  }
  function sync(id) {
    const ch = tabs.get(id).ch;
    const candidates = Object.entries(ch.presenceState()).flatMap(([key, states]) =>
      states.filter(p=>Number.isFinite(p.joined)).map(p=>({...p,key})));
    candidates.sort((a,b)=>a.joined-b.joined || a.key.localeCompare(b.key));
    const winner = candidates[0], old = online.get(id);
    if (old?.key === winner?.key && old?.joined === winner?.joined) return;
    if (winner) online.set(id,winner); else online.delete(id);
    seen.delete(id);
    remove(id);
    if (winner && id !== active) show(id, winner.point);
    last = '';
    update();
    if (winner && id !== active) changed();
  }
  function track() {
    const t = tabs.get(active);
    if (t?.ready && !document.hidden) {
      t.ch.track({joined,point:local()}).catch(()=>{});
      last = '';
    }
  }
  function leave() {
    const t=tabs.get(active);
    if(t?.ready) t.ch.untrack().catch(()=>{});
  }
  function switchTo(id) {
    if (active === id) return;
    const previous = active;
    leave();
    active=id;
    joined=Date.now();
    remove(id);
    if (online.has(previous) && online.get(previous).key !== key) show(previous,online.get(previous).point);
    update(); track();
  }
  function publish(event,payload) {
    const t=tabs.get(active);
    if (t?.ready && !duplicate && online.size>1)
      t.ch.send({type:'broadcast',event,payload}).catch(()=>{});
  }
  function tick(now) {
    if(now<next || document.hidden || online.size<2 || duplicate || !tabs.get(active)?.ready) return;
    next=now+230;
    const point=local(), packed=JSON.stringify(point);
    if(packed===last) return;
    last=packed;
    publish('walk',{key,point,seq:now});
  }
  for(const {id} of members) {
    const ch=sb.channel('studio:v1:'+id,{config:{private:true,presence:{key,enabled:true},broadcast:{self:false}}});
    const tab={ch,ready:false};
    tabs.set(id,tab);
    ch.on('presence',{event:'sync'},()=>sync(id))
      .on('broadcast',{event:'walk'},({payload:p})=>{
        if (id===active || !p || online.get(id)?.key!==p.key || !Number.isFinite(p.seq) || p.seq<=(seen.get(id)||0)) return;
        seen.set(id,p.seq);
        show(id,p.point);
      }).on('broadcast',{event:'changed'},()=>changed())
      .subscribe(s=>{
        tab.ready=s==='SUBSCRIBED';
        if (!tab.ready) { online.delete(id); remove(id); seen.delete(id); }
        else {
          if(id===active) track();
          changed();
        }
        update();
      });
  }
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden) leave();
    else { joined=Date.now(); track(); changed(); }
  });
  addEventListener('pagehide',leave);
  addEventListener('pageshow',e=>{if(e.persisted) track()});
  return {switchTo,tick,notify:()=>publish('changed',{}),get duplicate(){return duplicate}};
}

export function familyActors({THREE,scene,camera,loadGlb,rigFromGlb,animate,allowed,name}) {
  const peers=new Map();
  function remove(id) {
    const p=peers.get(id);
    if(!p) return;
    scene.remove(p.group);
    p.group.traverse(o=>{if(o.isMesh)o.material.dispose()});
    p.badge.remove();
    peers.delete(id);
  }
  function show(id,data) {
    if(!Array.isArray(data)) return;
    const [x,y,z,angle,kind,pose,action]=data;
    if(!allowed.has(kind) || ![x,y,z,angle].every(n=>Number.isFinite(n)&&Math.abs(n)<40))return;
    let p=peers.get(id);
    if(!p || p.kind!==kind){
      remove(id);
      const group=new THREE.Group(),badge=document.createElement('span');
      badge.className='isle-name';badge.hidden=true;
      document.body.append(badge);
      group.position.set(x,y,z); group.rotation.y=angle;
      scene.add(group);
      p={group,badge,kind,target:new THREE.Vector3(),phase:0};
      peers.set(id,p);
      loadGlb(kind).then(src=>{
        if(peers.get(id)!==p)return;
        const {model,J}=rigFromGlb(src);
        group.add(model); p.model=model;p.rig=J;
      }).catch(()=>{});
    }
    p.target.set(x,y,z);p.angle=angle;p.pose=pose;
    p.badge.textContent=name(id)+({fish:' · 낚시',bug:' · 채집',farm:' · 농장'}[action]||'');
  }
  const screen=new THREE.Vector3();
  function draw(dt,stage) {
    const ease=1-Math.exp(-dt*11);
    for(const p of peers.values()) {
      const g=p.group;
      g.visible=!stage;
      const dist=g.position.distanceTo(p.target);
      g.position.lerp(p.target,dist>3?1:ease);
      const turn=p.angle-g.rotation.y;
      g.rotation.y+=Math.atan2(Math.sin(turn),Math.cos(turn))*ease;
      const moving=dist>.035 && !p.pose;
      p.phase=moving?p.phase+dt*11:0;
      if(p.rig){
        animate(p.rig,p.kind==='hoonjay',Math.sin(p.phase),performance.now()/1000,moving,p.pose);
        p.model.rotation.x+=((p.pose==='lie'?-Math.PI/2:0)-p.model.rotation.x)*ease;
      }
      screen.copy(g.position);screen.y+=1.08;screen.project(camera);
      p.badge.hidden=stage || Math.abs(screen.x)>1 || Math.abs(screen.y)>1;
      p.badge.style.transform='translate(-50%,-100%) translate('+Math.round((screen.x+1)*innerWidth/2)+'px,'+Math.round((1-screen.y)*innerHeight/2)+'px)';
    }
  }
  return {show,remove,draw};
}
