import {species,coast,portrait,swim} from './angling.js?v=3';
export function aquarium({THREE:T,renderer},make,name){
 const scene=new T.Scene(),cam=new T.OrthographicCamera(-5,5,3,-3,.1,40);
 cam.position.z=9;
 const ui=document.createElement('div');ui.id='tank';ui.hidden=true;document.body.append(ui);
 ui.innerHTML='<div class="fishTop"><div><strong>가족 수족관</strong><small></small></div><button aria-label="수족관 닫기">×</button></div><div class="tankInfo"><div></div><nav><button aria-label="이전 물고기">‹</button><button aria-label="다음 물고기">›</button></nav></div>';
 const sky=new T.ShaderMaterial({
   uniforms:{clock:{value:0}},
   vertexShader:'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.999,1.);}',
   fragmentShader:`varying vec2 v;uniform float clock;
   void main(){
     float h=v.y,t=clock*.44,x=v.x+.30*h;
     vec3 col=mix(vec3(.005,.051,.104),vec3(.026,.46,.54),h*h);
     float caustic=sin(48.*x+sin(t+9.*x)*2.)+sin(19.*x+t)+sin(84.*x-t*.72);
     col+=pow(max(.0,caustic*.32+.14),2.)*vec3(.14,.28,.24)*h*h;
     col+=vec3(.1,.24,.16)*pow(h,12.)*(.5+.5*sin(54.*x+6.*sin(v.x*11.+t)));
     gl_FragColor=vec4(col,1.);
     #include <colorspace_fragment>
   }`
 });
 const bg=new T.Mesh(new T.PlaneGeometry(2,2),sky);bg.frustumCulled=false;bg.renderOrder=-5;scene.add(bg);
 scene.add(new T.HemisphereLight(0xdffaff,0x71b5c1,1.75));
 const sun=new T.DirectionalLight(0xfff7db,2.05);sun.position.set(2,6,4);scene.add(sun);
 const rock=new T.IcosahedronGeometry(1,0), mats={};
 function pebble(x,y,z,a,b,c,color){
   const mat=mats[color]??=new T.MeshStandardMaterial({color,flatShading:true});
   const o=new T.Mesh(rock,mat);o.scale.set(a,b,c);o.position.set(x,y,z);scene.add(o);return o;
 }
 const kelp=[];
 for(let i=0;i<56;i++){
   const x=-14+i*.51,j=Math.sin(i*32.73),y=-2.78+.16*j;
   pebble(x,y,-.5,.91,.47+.12*j,.6,[0x155660,0x216577,0x174e67][i%3]);
   pebble(x,-3.02,1,.7,.37+.09*j,.5,0x44767b);
   if(i%3===0)for(let k=-2;k<=2;k++){
     const stem=pebble(x+k*.115,y+.27,-.38,.084,.52+Math.sin(k*1.2+i)*.23,.08,[0x238f7f,0x25ad90,0x57b398][(k+3)%3]);
     stem.rotation.z=-k*.23;kelp.push([stem,stem.rotation.z]);
   }
   if(i%4===1)for(let k=0;k<5;k++){
     const coral=pebble(x+.13*k,y+.24,-.1,.083,.19+.27*Math.abs(Math.sin(i+k)),.093,i%3?0xff8569:0xffc766);
     coral.rotation.z=.52-.25*k;
   }
 }
 const points=new T.BufferGeometry(),xyz=new Float32Array(3*135);
 for(let i=0;i<135;i++){xyz[3*i]=Math.sin(i*63.4)*12;xyz[3*i+2]=Math.sin(i)*2}
 points.setAttribute('position',new T.BufferAttribute(xyz,3));
 const motes=new T.Points(points,new T.PointsMaterial({size:.026,transparent:true,opacity:.54,color:0xc5fffa}));
 motes.frustumCulled=false;scene.add(motes);
 let school=[],list=[],focus=0,rows=[],opened=false;
 const info=ui.querySelector('.tankInfo>div');
 function select(i){
   focus=(i+list.length)%list.length;
   if(!list.length){
     info.innerHTML='<strong>첫 물고기를 기다리고 있어요</strong><small>해안에서 물결을 찾아보세요.</small>';return;
   }
   const f=list[focus], rec=rows.filter(r=>r.fish===f);
   const best=rec.sort((a,b)=>b.best-a.best)[0];
   info.innerHTML='<strong>'+species[f][0]+' · '+(best.best?best.best.toFixed(1)+' cm':'이전 기록')+'</strong><small></small>';
   info.querySelector('small').textContent=coast[Math.floor(f/5)][0]+'  ·  '+rec.reduce((n,r)=>n+r.qty,0)+'마리'+(best.best?'  ·  최고 '+name(best.owner):'');
 }
 function update(data){
   const prior=list[focus];
   rows=data;list=[...new Set(rows.map(r=>r.fish))];
   ui.querySelector('small').textContent=list.length+' / 40종  ·  '+rows.reduce((n,r)=>n+r.qty,0)+'마리';
   ui.querySelector('nav').hidden=list.length<2;
   for(const m of school)scene.remove(m);
   school=list.map(f=>{const m=make(f);scene.add(m);return m});
   select(Math.max(0,list.indexOf(prior)));
 }
 function close(){opened=false;ui.hidden=true;document.body.classList.remove('inTank')}
 const buttons=ui.querySelectorAll('button');
 buttons[0].onclick=close;buttons[1].onclick=()=>select(focus-1);buttons[2].onclick=()=>select(focus+1);
 addEventListener('keydown',e=>{if(opened&&e.key==='Escape')close()});
 ui.onpointerdown=e=>{
   if(e.target!==ui||!list.length)return;
   const ray=new T.Raycaster();ray.setFromCamera({x:2*e.clientX/innerWidth-1,y:1-2*e.clientY/innerHeight},cam);
   const hit=ray.intersectObjects(school,false)[0];if(hit)select(school.indexOf(hit.object));
 };
 function render(){
   if(!opened)return false;
   const t=performance.now()/1000,w=3*innerWidth/innerHeight;
   cam.left=-w;cam.right=w;cam.updateProjectionMatrix();sky.uniforms.clock.value=t;
   kelp.forEach(([m,z],i)=>m.rotation.z=z+.12*Math.sin(t*1.5+i*.24));
   for(let i=0;i<135;i++)xyz[3*i+1]=(i*1.51+t*(.12+.021*(i%6)))%6-3;
   points.attributes.position.needsUpdate=true;
   school.forEach((m,i)=>{
     const f=list[i],flat=[6,7,8].includes(f),featured=i===focus;
     const a=t*(.27+.041*(f%6))+i*2.4;
     const length=rows.find(r=>r.fish===f)?.best||species[f][3];
     const size=Math.min(w*1.25,(.36+Math.sqrt(length/90))*(featured?1.5:Math.min(.86,3.1/Math.sqrt(list.length))));
     const radius=Math.max(w-size*.55,.08);
     m.position.set(Math.sin(a)*radius*(featured?.64:1),featured?.18+.26*Math.sin(1.6*a):flat?-1.54+.13*Math.sin(2*a):1.88*Math.sin(i*3.64+a*.47),featured?2.1:.9*Math.cos(a));
     m.rotation.set(flat?.85:.08,Math.atan2(.34*Math.sin(a),Math.cos(a)),.12*Math.cos(a));
     m.scale.setScalar(size);swim(m,t*(4+f%4)+i);
   });
   renderer.setRenderTarget(null);renderer.render(scene,cam);return true;
 }
 return {open(data){opened=true;ui.hidden=false;document.body.classList.add('inTank');update(data)},update,close,render,get active(){return opened}};
}
