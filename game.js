(() => {
'use strict';
const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const canvas = $('#gameCanvas'), ctx = canvas.getContext('2d');
const store = {
  get(k, fallback){try{const v=localStorage.getItem('yara_'+k);return v===null?fallback:JSON.parse(v)}catch{return fallback}},
  set(k,v){try{localStorage.setItem('yara_'+k,JSON.stringify(v))}catch{}}
};
const state = {
  page:'play', running:false, paused:false, over:false, started:false,
  score:0,best:store.get('best',0),runs:store.get('runs',0),username:store.get('username','PLAYER'),
  accent:store.get('accent','#70f0cf'), jumpKey:store.get('jumpKey','Space'),
  shake:store.get('shake',true),audioPulse:store.get('audioPulse',true),particles:store.get('particles',true),
  musicOn:store.get('musicOn',true),sfxOn:store.get('sfxOn',true),
  speed:5.2, tier:0, distance:0, lastTime:0, raf:0, quotePending:0,
  player:{x:120,y:0,w:25,h:25,vy:0,grounded:true,rotation:0,mode:'cube',gravity:1},
  obstacles:[],particlesList:[],stars:[],lastSpawn:0,world:0,shakeTime:0,
  coyote:0,buffer:0,backgroundUrl:null,media:{music:null,jump:null,crash:null},
  audioCtx:null,analyser:null,source:null,frequency:0
};
const tiers=[{name:'STANDARD',mult:1,at:0},{name:'OVERDRIVE',mult:1.35,at:500},{name:'APEX',mult:1.7,at:1200}];
const groundRatio=.79;
let dpr=1,W=900,H=480,ground=H*groundRatio, lastSpawnX=0;
const rnd=(a,b)=>a+Math.random()*(b-a);
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
function setAccent(hex){state.accent=hex;store.set('accent',hex);document.documentElement.style.setProperty('--accent',hex);const n=parseInt(hex.slice(1),16);document.documentElement.style.setProperty('--accent-rgb',`${n>>16},${(n>>8)&255},${n&255}`);$('#themePicker').value=hex;$('#colorValue').textContent=hex.toUpperCase()}
function nameUI(){const n=(state.username||'PLAYER').trim().slice(0,18)||'PLAYER';$('#hudName').textContent=n.toUpperCase();$('#previewName').textContent=n.toUpperCase();$('#hudAvatar').textContent=n[0].toUpperCase();$('#previewAvatar').textContent=n[0].toUpperCase();$('#usernameInput').value=n}
function format(v){return Math.floor(v).toString().padStart(6,'0')}
function resize(){const r=canvas.getBoundingClientRect();dpr=Math.min(devicePixelRatio||1,2);W=Math.max(320,r.width);H=Math.max(260,r.height);canvas.width=Math.round(W*dpr);canvas.height=Math.round(H*dpr);ctx.setTransform(dpr,0,0,dpr,0,0);ground=H*groundRatio;state.player.x=clamp(W*.14,55,140);if(state.player.grounded)state.player.y=ground-state.player.h}
new ResizeObserver(resize).observe(canvas);
function showPage(name){if(state.running&&!state.paused&&name!=='play')pause();state.page=name;$$('.page').forEach(p=>p.classList.toggle('active',p.id===`page-${name}`));$$('.nav-tab').forEach(b=>b.classList.toggle('active',b.dataset.page===name));if(name==='leaderboard')renderLeaderboard();if(name==='play')resize()}
$$('.nav-tab').forEach(b=>b.addEventListener('click',()=>showPage(b.dataset.page)));
function toast(t){const el=$('#gameToast');el.textContent=t;el.classList.add('show');clearTimeout(toast.timer);toast.timer=setTimeout(()=>el.classList.remove('show'),1500)}
function setStatus(t,live=false){$('#statusText').textContent=t;$('#statusDot').style.background=live?accent:'#75818b'}
function clearModals(){$$('.modal-backdrop').forEach(m=>m.hidden=true)}
function openMessage(title,body){$('#messageTitle').textContent=title;$('#messageBody').textContent=body;$('#messageModal').hidden=false}
function resetRun(){state.score=0;state.distance=0;state.speed=5.2;state.tier=0;state.world=0;state.obstacles=[];state.particlesList=[];state.lastSpawn=0;state.player.vy=0;state.player.gravity=1;state.player.mode='cube';state.player.grounded=true;state.player.rotation=0;state.player.y=ground-state.player.h;state.coyote=0;state.buffer=0;state.running=false;state.paused=false;state.over=false;state.started=false;$('#startOverlay').classList.remove('hidden');$('#scoreReadout').textContent='000000';$('#sideScore').textContent='0';$('#tierReadout').textContent='STANDARD · 1.0×';$('#hudMode').textContent='CUBE MODE';$('#bestReadout').textContent=format(state.best);$('#sideBest').textContent=state.best;setStatus('READY TO RUN');draw()}
function startRun(){if(state.over)resetRun();clearModals();state.running=true;state.paused=false;state.started=true;$('#startOverlay').classList.add('hidden');setStatus('RUN IN PROGRESS',true);state.lastTime=performance.now();if(state.musicOn)startMusic();cancelAnimationFrame(state.raf);state.raf=requestAnimationFrame(loop)}
function pause(){if(!state.running||state.over)return;state.paused=true;state.running=false;$('#pauseModal').hidden=false;setStatus('PAUSED');stopMusic()}
function resume(){if(state.over)return;$('#pauseModal').hidden=true;state.paused=false;state.running=true;state.lastTime=performance.now();setStatus('RUN IN PROGRESS',true);if(state.musicOn)startMusic();state.raf=requestAnimationFrame(loop)}
function inputJump(){if(state.paused){resume();return}if(!state.running){startRun();return}state.buffer=.13}
function doJump(){const p=state.player;if(p.mode==='ship'){p.vy=-7.8*p.gravity;playSfx('jump');return}if(p.grounded||state.coyote>0){p.vy=-10.7;p.grounded=false;state.coyote=0;burst(p.x+p.w/2,p.y+p.h,'jump');playSfx('jump')}}
function keyName(code){return code==='Space'?'SPACE':code.replace('Key','').replace('Arrow','').toUpperCase()}
window.addEventListener('keydown',e=>{if(e.code==='Escape'){e.preventDefault();if($('#quoteModal').hidden===false||$('#gameOverModal').hidden===false)return;if(state.running)pause();else if(state.paused)resume();return}if(state.rebinding){e.preventDefault();if(['Escape','Tab','F5','F12'].includes(e.key)){state.rebinding=false;$('#rebindButton').classList.remove('listening');$('#rebindButton').textContent=keyName(state.jumpKey);return}state.jumpKey=e.code;store.set('jumpKey',e.code);state.rebinding=false;$('#rebindButton').classList.remove('listening');$('#rebindButton').textContent=keyName(e.code);$('#startKeyHint').textContent=keyName(e.code);$('#controlKeyHint').textContent=keyName(e.code);$('#bindStatus').textContent='Keybind saved on this device.';return}if(e.code===state.jumpKey){e.preventDefault();if(!e.repeat)inputJump()}});
let pointerDown=false;
canvas.addEventListener('pointerdown',e=>{e.preventDefault();pointerDown=true;inputJump()},{passive:false});
canvas.addEventListener('pointerup',()=>pointerDown=false);
canvas.addEventListener('pointercancel',()=>pointerDown=false);
$('#startButton').onclick=startRun;$('#pauseButton').onclick=pause;$('#resumeButton').onclick=resume;
$('#pauseRestart').onclick=()=>{clearModals();resetRun();startRun()};
$('#pauseExit').onclick=()=>{clearModals();resetRun();showPage('play')};
$('#quickRestart').onclick=()=>{resetRun();startRun()};
$('#gameOverRestart').onclick=()=>{clearModals();resetRun();startRun()};
$('#gameOverBoard').onclick=()=>{clearModals();showPage('leaderboard')};
$('#closeMessage').onclick=()=>$('#messageModal').hidden=true;
function physicsReach(){const v=10.7,g=.58,air=2*v/g;const worstCaseSpeed=5.2*1.7;return {air,reach:air*worstCaseSpeed}}
function spawnObstacle(){const p=state.player,reach=physicsReach(),speed=state.speed;const safeGap=Math.max(190,reach+90);let type=Math.random();let width=26,height=30;
 if(type<.43){const count=Math.random()<.25?2:1;width=count*25+Math.max(0,count-1)*7;state.obstacles.push({type:'spike',x:W+20,w:width,h:height,count})}
 else if(type<.66){state.obstacles.push({type:'deck',x:W+20,w:Math.max(78,reach*.38),h:16,y:ground-rnd(75,105),passed:false});state.obstacles.push({type:'orb',x:W+20+Math.max(35,reach*.2),y:ground-rnd(135,170),r:10,used:false})}
 else if(type<.83){state.obstacles.push({type:'pad',x:W+20,w:28,h:8})}
 else{state.obstacles.push({type:'portal',x:W+20,w:18,h:130,mode:Math.random()<.5?'ship':'cube'})}
 const last=state.obstacles[state.obstacles.length-1];lastSpawnX=W+20;state.lastSpawn=0;
 // Gaps are clamped above the current-speed physical reach and include reaction margin.
 state.nextGap=safeGap+rnd(0,reach*.22);
}
function burst(x,y,kind){if(!state.particles)return;const n=kind==='crash'?22:9;for(let i=0;i<n;i++)state.particlesList.push({x,y,vx:rnd(-3,3),vy:rnd(-4,1),life:rnd(.25,.65),max:.65,size:rnd(2,4)})}
function playSfx(which){if(!state.sfxOn)return;const el=which==='jump'?$('#jumpAudio'):$('#crashAudio');if(el.src){try{el.currentTime=0;el.play().catch(()=>{})}catch{}}else if(state.audioCtx){try{const o=state.audioCtx.createOscillator(),g=state.audioCtx.createGain();o.frequency.value=which==='jump'?460:115;g.gain.setValueAtTime(.035,state.audioCtx.currentTime);g.gain.exponentialRampToValueAtTime(.001,state.audioCtx.currentTime+.11);o.connect(g);g.connect(state.audioCtx.destination);o.start();o.stop(state.audioCtx.currentTime+.12)}catch{}}}
function setupAudio(){if(state.audioCtx)return;const AC=window.AudioContext||window.webkitAudioContext;if(!AC)return;state.audioCtx=new AC();state.analyser=state.audioCtx.createAnalyser();state.analyser.fftSize=128;state.analyser.connect(state.audioCtx.destination)}
function startMusic(){const a=$('#musicAudio');if(a.src){setupAudio();if(state.audioCtx?.state==='suspended')state.audioCtx.resume();a.play().catch(()=>{});if(state.audioCtx&&!state.source){try{state.source=state.audioCtx.createMediaElementSource(a);state.source.connect(state.analyser)}catch{}}}else{setupAudio();if(state.audioCtx?.state==='suspended')state.audioCtx.resume()}}
function stopMusic(){const a=$('#musicAudio');a.pause()}
function updateAudio(){if(!state.analyser||!state.audioPulse)return;const data=new Uint8Array(state.analyser.frequencyBinCount);state.analyser.getByteFrequencyData(data);state.frequency=data.reduce((a,b)=>a+b,0)/(data.length*255)}
function crash(){if(state.over)return;state.over=true;state.running=false;state.runs++;store.set('runs',state.runs);$('#runsCount').textContent=state.runs;playSfx('crash');burst(state.player.x+12,state.player.y+12,'crash');if(state.shake)state.shakeTime=.3;stopMusic();state.best=Math.max(state.best,Math.floor(state.score));store.set('best',state.best);$('#bestReadout').textContent=format(state.best);$('#sideBest').textContent=state.best;$('#finalScore').textContent=format(state.score);$('#resultMessage').textContent=state.score>0?'A new distance to chase.':'The first beat is always the hardest.';setStatus('RUN COMPLETE');state.quotePending=Math.floor(state.score);$('#gameOverModal').hidden=false;setTimeout(()=>{if(!$('#gameOverModal').hidden){const current=getLocalBoard();if(state.quotePending>0&&wouldEnterTop(state.quotePending,current)){$('#gameOverModal').hidden=true;$('#quoteModal').hidden=false}}},220)}
function loop(now){if(!state.running)return;const dt=clamp((now-state.lastTime)/1000,0,.033);state.lastTime=now;update(dt);draw();state.raf=requestAnimationFrame(loop)}
function update(dt){const p=state.player;state.world+=state.speed*dt*60;state.score+=state.speed*dt*2.2;const t=tiers.reduce((a,x,i)=>state.score>=x.at?i:a,0);if(t!==state.tier){state.tier=t;toast(tiers[t].name+' TIER');}state.speed=(5.2+state.tier*.0)*tiers[state.tier].mult;$('#scoreReadout').textContent=format(state.score);$('#sideScore').textContent=Math.floor(state.score);$('#tierReadout').textContent=`${tiers[state.tier].name} · ${tiers[state.tier].mult.toFixed(2)}×`;
 if(state.buffer>0){state.buffer-=dt;if(state.buffer>0)doJump()}
 if(!p.grounded)state.coyote=Math.max(0,state.coyote-dt);else state.coyote=.1;
 const gravity=p.mode==='ship'?.48:.58;p.vy+=gravity*p.gravity*dt*60;p.y+=p.vy*dt*60;
 if(p.y+p.h>=ground&&p.gravity>0){p.y=ground-p.h;p.vy=0;p.grounded=true}else if(p.y<=25&&p.gravity<0){p.y=25;p.vy=0;p.grounded=true}else p.grounded=false;
 if(p.mode==='cube'){if(!p.grounded)p.rotation+=dt*7;else p.rotation=Math.round(p.rotation/(Math.PI/2))*Math.PI/2}
 if(p.mode==='ship'){p.y=clamp(p.y,25,ground-p.h);if(pointerDown)p.vy-=.16}
 if(state.lastSpawn<=0){spawnObstacle();state.lastSpawn=state.nextGap||230}
 state.lastSpawn-=state.speed*dt*60;
 for(const o of state.obstacles){o.x-=state.speed*dt*60;if(o.type==='orb'&&!o.used&&Math.abs((p.x+p.w/2)-o.x)<30&&Math.abs((p.y+p.h/2)-o.y)<30){o.used=true;p.vy=-12.5*p.gravity;burst(o.x,o.y,'jump');toast('ORB BOOST')}if(o.type==='pad'&&hit(p,{x:o.x,y:ground-o.h,w:o.w,h:o.h})){p.vy=-13;p.grounded=false;o.used=true;burst(o.x,ground,'jump')}if(o.type==='portal'&&hit(p,{x:o.x,y:ground-150,w:o.w,h:150})){p.mode=o.mode;o.used=true;$('#hudMode').textContent=o.mode.toUpperCase()+' MODE';toast(o.mode.toUpperCase()+' MODE')}}
 state.obstacles=state.obstacles.filter(o=>o.x+o.w>-30&&!o.used);
 for(const o of state.obstacles){if(o.type==='spike'){for(let i=0;i<o.count;i++){const sx=o.x+i*32;if(hit(p,{x:sx+5,y:ground-o.h+8,w:18,h:o.h-8}))return crash()}}else if(o.type==='deck'){if(p.x+p.w>o.x&&p.x<o.x+o.w&&p.y+p.h>o.y&&p.y+p.h<o.y+20&&p.vy>=0){p.y=o.y-p.h;p.vy=0;p.grounded=true}}}
 state.particlesList=state.particlesList.filter(q=>q.life>0);for(const q of state.particlesList){q.life-=dt;q.x+=q.vx;q.y+=q.vy;q.vy+=.12}
 updateAudio();if(state.shakeTime>0)state.shakeTime-=dt;
}
function hit(a,b){return a.x+a.w>b.x&&a.x<b.x+b.w&&a.y+a.h>b.y&&a.y<b.y+b.h}
function draw(){if(!ctx)return;const accent=state.accent;const rgb=(()=>{const n=parseInt(accent.slice(1),16);return `${n>>16},${(n>>8)&255},${n&255}`})();ctx.save();if(state.shakeTime>0&&state.shake)ctx.translate(rnd(-4,4),rnd(-3,3));ctx.clearRect(-10,-10,W+20,H+20);const pulse=state.audioPulse?state.frequency:0;const bg=ctx.createLinearGradient(0,0,0,H);bg.addColorStop(0,'#0a1724');bg.addColorStop(1,'#0a101a');ctx.fillStyle=bg;ctx.fillRect(0,0,W,H);
 if(state.backgroundUrl){const img=draw.bgImage;if(img?.complete){ctx.globalAlpha=.28;ctx.drawImage(img,0,0,W,H);ctx.globalAlpha=1}}
 // parallax sky particles and grid
 for(let i=0;i<55;i++){const x=((i*137-state.world*.16)%(W+30)+W+30)%(W+30),y=(i*71)%Math.max(1,ground-30);ctx.fillStyle=`rgba(180,220,230,${.08+(i%4)*.025})`;ctx.fillRect(x,y,1.2,1.2)}
 ctx.strokeStyle=`rgba(${rgb},${.07+pulse*.12})`;ctx.lineWidth=1;const grid=42,offset=(state.world*.35)%grid;for(let x=-grid;x<W+grid;x+=grid){ctx.beginPath();ctx.moveTo(x-offset,0);ctx.lineTo(x-offset,ground);ctx.stroke()}for(let y=30;y<ground;y+=grid){ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(W,y);ctx.stroke()}
 ctx.fillStyle='#101e2a';ctx.fillRect(0,ground,W,H-ground);ctx.fillStyle=`rgba(${rgb},${.12+pulse*.25})`;ctx.fillRect(0,ground,W,1.5);ctx.strokeStyle='rgba(160,190,205,.08)';for(let x=-80+(state.world%80);x<W;x+=80){ctx.beginPath();ctx.moveTo(x,ground);ctx.lineTo(x-45,H);ctx.stroke()}
 for(const o of state.obstacles){if(o.type==='spike'){for(let i=0;i<o.count;i++){const x=o.x+i*32;ctx.fillStyle='#d9e8ed';ctx.shadowColor=`rgba(${rgb},.4)`;ctx.shadowBlur=10;ctx.beginPath();ctx.moveTo(x,ground);ctx.lineTo(x+15,ground-o.h);ctx.lineTo(x+30,ground);ctx.closePath();ctx.fill();ctx.shadowBlur=0}}else if(o.type==='deck'){ctx.fillStyle='#1d3442';ctx.fillRect(o.x,o.y,o.w,o.h);ctx.fillStyle=accent;ctx.fillRect(o.x,o.y,o.w,2)}else if(o.type==='orb'){ctx.beginPath();ctx.arc(o.x,o.y,o.r,0,Math.PI*2);ctx.fillStyle=`rgba(${rgb},.15)`;ctx.fill();ctx.strokeStyle=accent;ctx.lineWidth=2;ctx.stroke();ctx.beginPath();ctx.arc(o.x,o.y,3,0,Math.PI*2);ctx.fillStyle='#eafff8';ctx.fill()}else if(o.type==='pad'){ctx.fillStyle=accent;ctx.fillRect(o.x,ground-8,o.w,8);ctx.fillStyle=`rgba(${rgb},.22)`;ctx.fillRect(o.x-3,ground-15,o.w+6,7)}else if(o.type==='portal'){ctx.strokeStyle=accent;ctx.lineWidth=3;ctx.shadowColor=accent;ctx.shadowBlur=14;ctx.strokeRect(o.x,ground-150,o.w,150);ctx.shadowBlur=0}}
 const p=state.player;ctx.save();ctx.translate(p.x+p.w/2,p.y+p.h/2);ctx.rotate(p.rotation);ctx.fillStyle=accent;ctx.shadowColor=accent;ctx.shadowBlur=18;ctx.fillRect(-p.w/2,-p.h/2,p.w,p.h);ctx.shadowBlur=0;ctx.fillStyle='#0a1720';ctx.fillRect(-p.w/2+6,-p.h/2+6,5,5);ctx.fillRect(p.w/2-11,-p.h/2+6,5,5);ctx.restore();
 for(const q of state.particlesList){ctx.globalAlpha=clamp(q.life/q.max,0,1);ctx.fillStyle=accent;ctx.fillRect(q.x,q.y,q.size,q.size)}ctx.globalAlpha=1;ctx.restore()}
function wouldEnterTop(score,board){return board.length<10||score>board[board.length-1].score}
function getLocalBoard(){const b=store.get('leaderboard',[]);return Array.isArray(b)?b.filter(validEntry).sort((a,b)=>b.score-a.score).slice(0,10):[]}
function validEntry(x){return x&&typeof x.username==='string'&&Number.isFinite(Number(x.score))&&Number(x.score)>=0}
function cleanEntry(x){return {username:String(x.username).slice(0,18),score:Math.floor(Number(x.score)),quote:String(x.quote||'').slice(0,100),date:String(x.date||new Date().toISOString()).slice(0,30)}}
function mergeBoards(...boards){const map=new Map();for(const b of boards)if(Array.isArray(b))for(const raw of b){if(!validEntry(raw))continue;const x=cleanEntry(raw),k=x.username.toLowerCase();const old=map.get(k);if(!old||x.score>old.score)map.set(k,x)}return [...map.values()].sort((a,b)=>b.score-a.score).slice(0,10)}
async function addScore(quote=''){const entry=cleanEntry({username:state.username,score:state.quotePending,quote,date:new Date().toISOString()});let board=mergeBoards(getLocalBoard(),[entry]);store.set('leaderboard',board);state.quotePending=0;$('#quoteModal').hidden=true;$('#gameOverModal').hidden=false;renderLeaderboard();const adapter=window.YARA_LEADERBOARD_ADAPTER;if(adapter&&typeof adapter.submit==='function'){try{const response=await adapter.submit(entry);const remote=Array.isArray(response)?response:response?.players;if(!Array.isArray(remote)||remote.some(x=>!validEntry(x)))throw new Error('Adapter returned invalid leaderboard data');board=mergeBoards(board,remote);store.set('leaderboard',board);$('#leaderSource').textContent='LIVE + LOCAL CACHE';$('#feedState').textContent='Live submission synced.';renderLeaderboard()}catch(err){$('#feedState').textContent='Live write failed; score kept locally.';}}}
$('#saveQuote').onclick=()=>addScore($('#quoteInput').value.trim());$('#skipQuote').onclick=()=>addScore('');
function renderLeaderboard(){const board=getLocalBoard();$('#leaderRows').innerHTML='';if(!board.length){$('#leaderRows').innerHTML='<div class="leader-row"><span class="leader-rank">—</span><div class="leader-person"><b>No runs recorded yet</b><small>Finish a run to claim the first place.</small></div><span class="leader-score">—</span></div>';return}board.forEach((x,i)=>{const row=document.createElement('div');row.className='leader-row';const rank=document.createElement('span');rank.className='leader-rank';rank.textContent=String(i+1).padStart(2,'0');const person=document.createElement('div');person.className='leader-person';const name=document.createElement('b');name.textContent=x.username;const quote=document.createElement('small');quote.textContent=x.quote||'No quote submitted';person.append(name,quote);const score=document.createElement('span');score.className='leader-score';score.textContent=Math.floor(x.score).toLocaleString();row.append(rank,person,score);$('#leaderRows').append(row)})}
function boardJson(){return JSON.stringify({version:1,updatedAt:new Date().toISOString(),players:getLocalBoard()},null,2)}
async function refreshBoard(){const url=store.get('feedUrl','./leaderboard.json');$('#feedState').textContent='Fetching leaderboard…';try{const res=await fetch(url+(url.includes('?')?'&':'?')+'t='+Date.now(),{cache:'no-store'});if(!res.ok)throw new Error('HTTP '+res.status);const data=await res.json();const incoming=Array.isArray(data)?data:data.players;if(!Array.isArray(incoming)||incoming.some(x=>!validEntry(x)))throw new Error('Invalid leaderboard schema');const merged=mergeBoards(getLocalBoard(),incoming);store.set('leaderboard',merged);$('#leaderSource').textContent='FEED + LOCAL CACHE';$('#feedState').textContent=`Feed loaded · ${merged.length} ranked entries`;renderLeaderboard()}catch(err){$('#leaderSource').textContent='LOCAL CACHE';$('#feedState').textContent='Feed unavailable or invalid. Showing local cache.';renderLeaderboard()}}
$('#refreshLeaderboard').onclick=refreshBoard;$('#saveFeedUrl').onclick=()=>{const v=$('#feedUrl').value.trim()||'./leaderboard.json';try{new URL(v,location.href);store.set('feedUrl',v);$('#feedState').textContent='Feed URL saved.';refreshBoard()}catch{$('#feedState').textContent='Enter a valid URL.'}};
$('#exportLeaderboard').onclick=()=>{const blob=new Blob([boardJson()],{type:'application/json'});const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='yara-leaderboard-export.json';a.click();URL.revokeObjectURL(a.href)};
$('#downloadLeaderboard').onclick=()=>{const blob=new Blob([boardJson()],{type:'application/json'});const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='leaderboard.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)};
$('#copyLeaderboard').onclick=async()=>{try{await navigator.clipboard.writeText(boardJson());toast('JSON COPIED')}catch{openMessage('Clipboard unavailable','Use Export JSON to download the leaderboard snapshot.')}};
function setMedia(kind,file){const max=200*1024*1024;if(!file)return;if(kind!=='background'&&(file.size>max||!(file.type==='audio/mpeg'||file.name.toLowerCase().endsWith('.mp3')))){showNotice('Choose an MP3 file no larger than 200 MB.');return}if(kind==='background'&&!['image/png','image/jpeg','image/webp'].includes(file.type)){showNotice('Choose a PNG, JPG, or WEBP image.');return}const old=state.media[kind]||state.backgroundUrl;if(old)URL.revokeObjectURL(old);const url=URL.createObjectURL(file);if(kind==='background'){state.backgroundUrl=url;const img=new Image();img.onload=()=>{draw.bgImage=img};img.src=url;$('#backgroundFileName').textContent=file.name}else{state.media[kind]=url;const el=kind==='music'?$('#musicAudio'):kind==='jump'?$('#jumpAudio'):$('#crashAudio');el.src=url;$('#'+kind+'FileName').textContent=file.name;if(kind==='music'&&state.running&&state.musicOn)startMusic()}showNotice(`${file.name} loaded for this session.`)}
function showNotice(t){$('#customizeNotice').textContent=t}
[['background','backgroundUpload'],['music','musicUpload'],['jump','jumpUpload'],['crash','crashUpload']].forEach(([k,id])=>$('#'+id).addEventListener('change',e=>setMedia(k,e.target.files[0])));
function resetMedia(k){const old=k==='background'?state.backgroundUrl:state.media[k];if(old)URL.revokeObjectURL(old);if(k==='background'){state.backgroundUrl=null;draw.bgImage=null;$('#backgroundFileName').textContent='Choose an image'}else{state.media[k]=null;const el=k==='music'?$('#musicAudio'):k==='jump'?$('#jumpAudio'):$('#crashAudio');el.pause();el.removeAttribute('src');$('#'+k+'FileName').textContent='Choose MP3'}showNotice('Custom '+k+' reset.')}
$('#resetBackground').onclick=()=>resetMedia('background');$('#resetMusic').onclick=()=>resetMedia('music');$('#resetJump').onclick=()=>resetMedia('jump');$('#resetCrash').onclick=()=>resetMedia('crash');
$('#usernameInput').addEventListener('input',e=>{state.username=e.target.value.slice(0,18)||'PLAYER';store.set('username',state.username);nameUI()});
$('#themePicker').addEventListener('input',e=>setAccent(e.target.value));$$('.swatch').forEach(b=>b.onclick=()=>setAccent(b.dataset.color));
state.rebinding=false;$('#rebindButton').onclick=()=>{state.rebinding=true;$('#rebindButton').classList.add('listening');$('#rebindButton').textContent='PRESS KEY';$('#bindStatus').textContent='Listening… press a key.'};
function toggle(id,key){$('#'+id).checked=state[key];$('#'+id).addEventListener('change',e=>{state[key]=e.target.checked;store.set(key,state[key])})}
toggle('shakeToggle','shake');toggle('audioPulseToggle','audioPulse');toggle('particlesToggle','particles');toggle('musicToggle','musicOn');toggle('sfxToggle','sfxOn');
$('#testAudio').onclick=()=>{setupAudio();if(state.audioCtx?.state==='suspended')state.audioCtx.resume();playSfx('jump');toast('AUDIO ENGINE READY')};
$('#feedUrl').value=store.get('feedUrl','./leaderboard.json');
function init(){setAccent(state.accent);nameUI();$('#bestReadout').textContent=format(state.best);$('#sideBest').textContent=state.best;$('#runsCount').textContent=state.runs;$('#rebindButton').textContent=keyName(state.jumpKey);$('#startKeyHint').textContent=keyName(state.jumpKey);$('#controlKeyHint').textContent=keyName(state.jumpKey);resize();resetRun();renderLeaderboard();refreshBoard()}
document.addEventListener('visibilitychange',()=>{if(document.hidden&&state.running)pause()});
init();
})();