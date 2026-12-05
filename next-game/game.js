import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js';

const $=id=>document.getElementById(id);
const stageDefs=[
 {name:'مقابر الجيزة',subtitle:'البداية — فخاخ حجرية',target:3,hp:100,enemies:1,trap:1,desc:'اجمع 3 تمائم، وتجنب ألواح الضغط، ثم افتح بوابة المقبرة.',color:0x8c7656,night:0x171b20},
 {name:'القرية المهجورة',subtitle:'مطاردة في الأزقة',target:4,hp:90,enemies:2,trap:2,desc:'اجمع 4 شظايا قبل أن تحاصرك الكائنات في الأزقة الضيقة.',color:0x79624a,night:0x111922},
 {name:'معبد الأعماق',subtitle:'المتاهة والحراس',target:5,hp:85,enemies:3,trap:3,desc:'اجمع 5 رموز، فعّل الأعمدة بالترتيب، ولا تلمس الأرضية المضيئة.',color:0x6d6250,night:0x0b1420},
 {name:'مقبرة الفرعون',subtitle:'المواجهة الأخيرة',target:6,hp:80,enemies:4,trap:4,desc:'اجمع 6 جواهر، اهرب من الحارس الأكبر، وافتح التابوت المختوم.',color:0x8a673a,night:0x160e12}
];
let unlocked=Number(localStorage.getItem('curse-next-unlocked')||1),stage=0,scene,camera,renderer,clock,player,velocity=0,health=100,relics=0,items=[],enemies=[],traps=[],gate,keys={},jumping=false,gameOn=false,interactNear=null,damageCooldown=0;
const mat=(c,r=.9,m=0)=>new THREE.MeshStandardMaterial({color:c,roughness:r,metalness:m});
const stone=mat(0x78664d),darkStone=mat(0x302b27),sand=mat(0xb39a6c),gold=mat(0xd2a34d,.34,.55),cloth=mat(0x40372d),skin=mat(0x987456),glow=mat(0x7ad6c9,.3,.1);
function box(w,h,d,material,x,y,z){const o=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),material);o.position.set(x,y,z);o.castShadow=true;o.receiveShadow=true;scene.add(o);return o}
function cylinder(rt,rb,h,material,x,y,z,n=12){const o=new THREE.Mesh(new THREE.CylinderGeometry(rt,rb,h,n),material);o.position.set(x,y,z);o.castShadow=true;scene.add(o);return o}
function makePlayer(){const g=new THREE.Group();const torso=new THREE.Mesh(new THREE.CapsuleGeometry(.34,.7,4,8),cloth);torso.position.y=1.18;g.add(torso);const head=new THREE.Mesh(new THREE.SphereGeometry(.25,12,10),skin);head.position.y=1.88;g.add(head);const hair=new THREE.Mesh(new THREE.SphereGeometry(.255,12,8,0,Math.PI*2,0,Math.PI*.55),mat(0x211a15));hair.position.y=2.0;g.add(hair);for(const x of [-.19,.19]){const leg=new THREE.Mesh(new THREE.CapsuleGeometry(.12,.55,3,6),mat(0x282b2c));leg.position.set(x,.43,0);g.add(leg)}const pack=new THREE.Mesh(new THREE.BoxGeometry(.48,.52,.2),mat(0x55422d));pack.position.set(0,1.25,.28);g.add(pack);g.position.set(0,0,8);scene.add(g);return g}
function buildLevel(i){stage=i;const d=stageDefs[i];scene=new THREE.Scene();scene.background=new THREE.Color(d.night);scene.fog=new THREE.Fog(d.night,18,48);scene.add(new THREE.HemisphereLight(0xc6d7e0,0x493a2b,1.4));const sun=new THREE.DirectionalLight(0xffd49a,2.1);sun.position.set(-9,16,8);sun.castShadow=true;sun.shadow.mapSize.set(1024,1024);scene.add(sun);const fill=new THREE.PointLight(0xe0a75d,18,25);fill.position.set(0,5,0);scene.add(fill);
 const floor=box(42,.5,42,mat(d.color),0,-.35,0);floor.receiveShadow=true;
 // Ruined walls and columns form a distinct level layout.
 for(let z=-18;z<=18;z+=6){box(1.2,4,1.2,stone,-19,1.7,z);box(1.2,4,1.2,stone,19,1.7,z)}
 for(let x=-15;x<=15;x+=6){box(1.2,4,1.2,stone,x,1.7,-19);box(1.2,4,1.2,stone,x,1.7,19)}
 for(let n=0;n<7+i*2;n++){let x=((n*7)%25)-12,z=((n*11)%25)-12;if(Math.abs(x)<3&&z>3)continue;const h=1.4+(n%3)*.55;box(1.5+((n%2)*.5),h,1.2,darkStone,x,h/2,z);if(i>0&&n%2===0)cylinder(.38,.48,2.5,stone,x+1,1.25,z+1,10)}
 // Tomb structures and level-specific landmark.
 if(i===0){for(let n=0;n<3;n++){const x=-8+n*8;cylinder(1.8,2.4,3,sand,x,1.5,-8,4).rotation.y=Math.PI/4;box(2,1,2,darkStone,x,3,-8)}}
 if(i===1){for(let n=0;n<5;n++){const x=-12+(n%3)*12,z=-10+Math.floor(n/3)*17;box(5,3.8,4,stone,x,1.9,z);box(2,2.6,.25,darkStone,x,1.3,z+2.05);box(5.2,.35,4.2,darkStone,x,3.9,z)}}
 if(i===2){for(let n=0;n<4;n++){const x=-9+(n%2)*18,z=-8+Math.floor(n/2)*16;cylinder(.8,1,5,stone,x,2.5,z,16);cylinder(1.1,1.1,.35,gold,x,5.1,z,16)}}
 if(i===3){cylinder(4,5,2,darkStone,0,1,-9,12);for(let n=0;n<8;n++){const a=n*Math.PI/4;cylinder(.5,.7,5,gold,Math.cos(a)*8,2.5,Math.sin(a)*8,10)}}
 player=makePlayer();player.position.set(0,0,13);camera=new THREE.PerspectiveCamera(62,innerWidth/innerHeight,.1,100);camera.position.set(0,5,20);camera.lookAt(0,1,0);
 items=[];enemies=[];traps=[];relics=0;health=d.hp;damageCooldown=0;
 for(let n=0;n<d.target;n++){const a=n*2.399;const x=Math.cos(a)*(5+(n%2)*5),z=Math.sin(a)*(5+(n%2)*5);const gem=new THREE.Group();const core=new THREE.Mesh(new THREE.OctahedronGeometry(.42,0),gold);gem.add(core);const ring=new THREE.Mesh(new THREE.TorusGeometry(.62,.045,6,20),gold);ring.rotation.x=Math.PI/2;gem.add(ring);gem.position.set(x,.95,z);scene.add(gem);items.push(gem)}
 for(let n=0;n<d.enemies;n++){const e=new THREE.Group();const body=new THREE.Mesh(new THREE.CapsuleGeometry(.34,.9,4,7),mat(i===3?0x25171a:0x252c30));body.position.y=1.1;e.add(body);const eyes=mat(0xff493d,.3);for(const x of [-.13,.13]){const eye=new THREE.Mesh(new THREE.SphereGeometry(.055,8,6),eyes);eye.position.set(x,1.75,-.24);e.add(eye)}e.position.set(-12+n*8,0,-12+(n%2)*5);e.userData={speed:.65+i*.22,phase:n*2};scene.add(e);enemies.push(e)}
 for(let n=0;n<d.trap;n++){const t=new THREE.Mesh(new THREE.CylinderGeometry(1.1,1.1,.08,16),mat(0x8b3026));t.position.set(-10+n*6,.03,1+(n%2)*-7);t.userData={active:false};scene.add(t);traps.push(t)}
 gate=box(3.4,4,.5,gold,0,2,-17);gate.material=mat(0x85612f,.45,.5);
 $('levelName').textContent=d.name;$('relics').textContent='0';$('target').textContent=d.target;$('stageCount').textContent='المرحلة '+(i+1)+' من 4';$('objective').textContent='الهدف: '+d.desc;updateHealth();clock=new THREE.Clock();gameOn=true;showToast(d.name+' — '+d.subtitle,2400);
}
function updateHealth(){$('health').style.width=Math.max(0,health)+'%';$('healthText').textContent='الصحة '+Math.max(0,Math.ceil(health))+'%'}
let toastTimer;function showToast(t,ms=1500){$('toast').textContent=t;$('toast').classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').classList.remove('show'),ms)}
function menu(){gameOn=false;$('menu').classList.remove('hidden');$('levels').innerHTML='';stageDefs.forEach((d,i)=>{const b=document.createElement('button');b.className='level';b.disabled=i+1>unlocked;b.innerHTML='<b>المرحلة '+(i+1)+' · '+d.name+'</b><span>'+d.subtitle+'<br>آثار مطلوبة: '+d.target+' · خطر: '+(i+1)+'/4</span>';b.onclick=()=>{$('menu').classList.add('hidden');buildLevel(i)};$('levels').appendChild(b)})}
function collect(){let nearest=null,dist=2.0;for(const it of items){if(!it.visible)continue;const d=player.position.distanceTo(it.position);if(d<dist){dist=d;nearest=it}}if(nearest){nearest.visible=false;relics++;$('relics').textContent=relics;showToast('تم جمع قطعة أثرية ('+relics+'/'+stageDefs[stage].target+')');if(relics>=stageDefs[stage].target){gate.material=mat(0x35a68a,.35,.2);showToast('البوابة فُتحت! اقترب منها واضغط تفاعل.',2400)}return}
 if(player.position.distanceTo(gate.position)<4){if(relics>=stageDefs[stage].target){if(stage===3){showToast('انتصرت! أنهيت لعنة الفرعون.',4000);setTimeout(menu,4200)}else{unlocked=Math.max(unlocked,stage+2);localStorage.setItem('curse-next-unlocked',unlocked);showToast('اكتملت المرحلة! تم فتح المرحلة التالية.',2200);setTimeout(menu,2300)}}else showToast('البوابة مختومة — اجمع كل القطع أولاً.');return}
 showToast('اقترب من الأثر أو البوابة للتفاعل.')}
function step(dt){if(!gameOn)return;const forward=(keys.KeyW||keys.ArrowUp?1:0)-(keys.KeyS||keys.ArrowDown?1:0),side=(keys.KeyD||keys.ArrowRight?1:0)-(keys.KeyA||keys.ArrowLeft?1:0);const dir=new THREE.Vector3(side,0,-forward);if(dir.lengthSq()>0){dir.normalize();player.position.addScaledVector(dir,dt*5.2);player.rotation.y=Math.atan2(dir.x,dir.z)+Math.PI}player.position.x=THREE.MathUtils.clamp(player.position.x,-17,17);player.position.z=THREE.MathUtils.clamp(player.position.z,-17,17);if(jumping){velocity-=19*dt;player.position.y+=velocity*dt;if(player.position.y<=0){player.position.y=0;velocity=0;jumping=false}}
 const targetCam=new THREE.Vector3(player.position.x,player.position.y+5.2,player.position.z+8);camera.position.lerp(targetCam,1-Math.pow(.001,dt));camera.lookAt(player.position.x,player.position.y+1,player.position.z-1);
 for(const e of enemies){const v=new THREE.Vector3().subVectors(player.position,e.position);const dist=v.length();if(dist>1.25){v.normalize();e.position.addScaledVector(v,dt*e.userData.speed);e.rotation.y=Math.atan2(v.x,v.z)+Math.PI}if(dist<1.45&&damageCooldown<=0){health-=stageDefs[stage].hp*.09;damageCooldown=1.1;updateHealth();showToast('الكائن أمسك بك! ابتعد بسرعة.')} }
 damageCooldown=Math.max(0,damageCooldown-dt);
 for(const t of traps){const dist=player.position.distanceTo(t.position);if(dist<1.15&&!t.userData.active){t.userData.active=true;t.material=mat(0xe13c2f);health-=12;updateHealth();showToast('فخ أرضي! خسرت 12 من الصحة.')}if(dist>2)t.userData.active=false}
 for(const it of items)if(it.visible){it.rotation.y+=dt*1.1;it.position.y=.95+Math.sin(clock.elapsedTime*2+it.position.x)*.12}
 if(health<=0){health=0;gameOn=false;showToast('سقط كريم! أعد المحاولة من المرحلة نفسها.',2500);setTimeout(()=>buildLevel(stage),2600)}
 if(relics>=stageDefs[stage].target&&player.position.distanceTo(gate.position)<3.2){gate.material.emissive=new THREE.Color(0x286e5b)}
}
function animate(){requestAnimationFrame(animate);const dt=Math.min(clock?clock.getDelta():.016,.04);step(dt);if(renderer&&scene&&camera)renderer.render(scene,camera)}
renderer=new THREE.WebGLRenderer({antialias:false,powerPreference:'high-performance'});renderer.setPixelRatio(Math.min(devicePixelRatio,1.5));renderer.setSize(innerWidth,innerHeight);renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.05;document.body.appendChild(renderer.domElement);
addEventListener('resize',()=>{if(!camera)return;camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();renderer.setSize(innerWidth,innerHeight);renderer.setPixelRatio(Math.min(devicePixelRatio,1.5))});
addEventListener('keydown',e=>{keys[e.code]=true;if(e.code==='Space'&&!jumping&&gameOn){jumping=true;velocity=7.4}if(e.code==='KeyE'&&gameOn)collect()});addEventListener('keyup',e=>keys[e.code]=false);
document.querySelectorAll('[data-key]').forEach(b=>{const k=b.dataset.key;const on=e=>{e.preventDefault();keys[k]=true};const off=e=>{e.preventDefault();keys[k]=false};b.addEventListener('pointerdown',on);['pointerup','pointercancel','pointerleave'].forEach(n=>b.addEventListener(n,off))});
$('jump').addEventListener('pointerdown',e=>{e.preventDefault();if(gameOn&&!jumping){jumping=true;velocity=7.4}});$('interact').addEventListener('pointerdown',e=>{e.preventDefault();if(gameOn)collect()});
menu();animate();