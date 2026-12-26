(() => {
  "use strict";
  const canvas = document.getElementById("game");
  const ctx = canvas.getContext("2d");
  const $ = id => document.getElementById(id);
  const overlay = $("overlay"), menuButton = $("menuButton");
  const W = 3.1, H = W*16/9, R = 0.13, HALF = 0.995, DT = 1 / 120;
  const V = (x, y) => ({x, y});
  const add = (a,b) => V(a.x+b.x,a.y+b.y);
  const sub = (a,b) => V(a.x-b.x,a.y-b.y);
  const mul = (a,s) => V(a.x*s,a.y*s);
  const dot = (a,b) => a.x*b.x+a.y*b.y;
  const cross = (a,b) => a.x*b.y-a.y*b.x;
  const perp = a => V(-a.y,a.x);
  const len = a => Math.hypot(a.x,a.y);
  const unit = a => len(a) > 1e-8 ? mul(a,1/len(a)) : V(1,0);
  const clamp = (n,a,b) => Math.max(a,Math.min(b,n));
  const rand = (a,b) => a+Math.random()*(b-a);
  const axis = p => V(Math.cos(p.angle),Math.sin(p.angle));
  const endpoints = p => [sub(p.pos,mul(axis(p),HALF)), add(p.pos,mul(axis(p),HALF))];
  const inertiaInv = 1 / 0.43;

  let online=null,roomEvents=null,balance=10,capacity=10,rewardOpen=false;
  const settings={local:false,level:"medium",count:2,skins:[0,1,2,3]};
  const missions=window.DESK_MISSIONS;
  const defaults=()=>({names:["Player","Rival","Player 3","Player 4"],colors:["#58b5ff","#ff6952","#72d49a","#e5a4f5"],skins:[0,1,2,3],progress:0});
  let profile=defaults();
  try {const p=JSON.parse(localStorage.getItem("deskDuelLastBenchV2")||"null");if(p)profile={...profile,...p};}catch(_){}
  for(const key of ["names","colors","skins"]){
    const fallback=defaults()[key];profile[key]=fallback.map((v,i)=>profile[key]?.[i]??v);
  }
  settings.skins=profile.skins.slice();
  function saveProfile(){try{localStorage.setItem("deskDuelLastBenchV2",JSON.stringify(profile));}catch(_){}}
  let pens=[],scores=[0,0],turn=0,round=1,phase="menu",phaseTime=0,simTime=0,settled=0,drag=null,message="";
  let wood,images=[],roomImages={},spriteCache=new Map(),audioCtx,lastHit=-1,penTouching=false;
  let campaign=false,activeMission=0,selectedMission=0,shots=0,selfOuts=0,menuView="home",editingPlayer=0,draft=null,resultWon=false;
  let localSession=false, inviteRoom="";
  const saveKey="deskDuelMatchV1";
  function readSave(){
    try {const s=JSON.parse(localStorage.getItem(saveKey)||"null");return s?.version===1&&["local","online"].includes(s.kind)?s:null;}
    catch(_){return null;}
  }
  function writeSave(s){try{localStorage.setItem(saveKey,JSON.stringify({...s,version:1,savedAt:Date.now()}));}catch(_){}}
  function clearSave(){try{localStorage.removeItem(saveKey);}catch(_){}}
  function saveLocalMatch(){
    if(!localSession||online||phase!=="aim")return;
    writeSave({kind:"local",campaign,activeMission,settings:{local:settings.local,level:settings.level,count:matchCount()},
      profile:{names:profile.names.slice(),colors:profile.colors.slice(),skins:profile.skins.slice()},
      scores:scores.slice(),turn,round,balance,capacity,shots,selfOuts,
      simTime,pens:pens.map(p=>({pos:{...p.pos},angle:p.angle,out:!!p.out,outAt:p.outAt||0}))});
  }
  function restoreLocal(s){
    const n=s?.settings?.count;
    const finite=Number.isFinite;
    if(s?.kind!=="local"||![2,3,4].includes(n)||!Array.isArray(s.pens)||s.pens.length!==n||
      !s.pens.every(p=>p&&finite(p.pos?.x)&&finite(p.pos?.y)&&finite(p.angle)&&Math.abs(p.pos.x)<=W+1&&Math.abs(p.pos.y)<=H+1&&
        (p.out===undefined||typeof p.out==="boolean")&&(p.outAt===undefined||finite(p.outAt)))||
      !Array.isArray(s.scores)||s.scores.length!==n||!s.scores.every(v=>Number.isInteger(v)&&v>=0&&v<3)||
      !Number.isInteger(s.turn)||s.turn<0||s.turn>=n||!Number.isInteger(s.round)||s.round<1||
      ![10,15].includes(s.capacity)||!Number.isInteger(s.balance)||s.balance<0||s.balance>s.capacity||
      !s.profile||!["names","colors","skins"].every(k=>Array.isArray(s.profile[k])&&s.profile[k].length===4)||
      (s.campaign&&(!Number.isInteger(s.activeMission)||s.activeMission<0||s.activeMission>=missions.length||n!==2)))return false;
    const d=defaults();
    profile.names=s.profile.names.map((v,i)=>typeof v==="string"&&v.trim()?v.trim().slice(0,16):d.names[i]);
    profile.colors=s.profile.colors.map((v,i)=>/^#[0-9a-f]{6}$/i.test(v)?v:d.colors[i]);
    profile.skins=s.profile.skins.map((v,i)=>Number.isInteger(v)&&v>=0&&v<7?v:d.skins[i]);
    settings.skins=profile.skins.slice();settings.local=!!s.settings.local;
    settings.level=["easy","medium","hard"].includes(s.settings.level)?s.settings.level:"medium";
    settings.count=n;setBoardLayout(n);campaign=!!s.campaign;activeMission=campaign?s.activeMission:0;
    scores=s.scores.slice();round=s.round;balance=s.balance;capacity=s.capacity;
    shots=Number.isInteger(s.shots)&&s.shots>=0?s.shots:0;selfOuts=Number.isInteger(s.selfOuts)&&s.selfOuts>=0?s.selfOuts:0;
    pens=s.pens.map((p,i)=>({...makePen(i,V(p.pos.x,p.pos.y),p.angle),out:!!p.out,outAt:Number.isFinite(p.outAt)?p.outAt:0}));
    drag=null;settled=0;simTime=Number.isFinite(s.simTime)?s.simTime:0;localSession=true;saveProfile();updateBalance();
    overlay.hidden=true;menuButton.hidden=false;beginTurn(s.turn);return true;
  }
  function refreshResume(){
    const s=readSave();$("resumeGame").disabled=!s;
    $("saveSummary").textContent=!s?"No saved game on this device.":s.kind==="online"?
      "Saved online room · "+(typeof s.room==="string"?s.room:"Unknown room"):
      "Saved match · Round "+(Number.isInteger(s.round)?s.round:"?")+" · "+(Array.isArray(s.scores)?s.scores.join(" – "):"score unavailable");
  }
  function saveOnlineSession(r){
    writeSave({kind:"online",room:r.room,token:r.token,seat:r.seat,name:profile.names[0]});
  }
  function currentMission(){return campaign?missions[activeMission]:null;}
  const seatColors=["#58b5ff","#ff6952","#72d49a","#e5a4f5"];
  function isBot(i){return !online && (campaign?i===1:!settings.local && i>0);}
  function nameFor(i){return online?.players?.[i]||((campaign&&i===1)?currentMission().rival:isBot(i)?"Bot "+i:profile.names[i]);}
  function colorFor(i){return online?seatColors[i]:(campaign&&i===1)?currentMission().color:profile.colors[i];}
  function skinFor(i){return online?i:(campaign&&i===1)?currentMission().skin:settings.skins[i];}
  function matchWinner(){const i=scores.findIndex(s=>s>=3);return i<0?null:i;}
  function matchCount(){return campaign?2:settings.count;}
  function setBoardLayout(count){const stage=$("stage");if(stage?.classList)stage.classList.toggle("wide-board",count>=3);}
  function nextActiveTurn(from){
    for(let step=1;step<=pens.length;step++){const i=(from+step)%pens.length;if(!pens[i].out)return i;}
    return from;
  }
  function flickLimit(){return campaign&&activeMission===missions.length-1?15:10;}
  function penSprite(skin,color){
    const key=skin+color;if(!images[skin])return null;
    if(!spriteCache.has(key)){if(spriteCache.size>30)spriteCache.clear();spriteCache.set(key,tint(images[skin],color));}
    return spriteCache.get(key);
  }
  function sound(kind) {
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      if (!audioCtx) audioCtx = new AC();
      if (audioCtx.state === "suspended") audioCtx.resume().catch(() => {});
      const t = audioCtx.currentTime, osc = audioCtx.createOscillator(), gain = audioCtx.createGain();
      const spec = {flick:[740,220,.10,.12],hit:[390,150,.07,.11],
        fall:[310,65,.42,.09],point:[520,880,.38,.12]}[kind];
      osc.type = kind === "hit" ? "triangle" : "sine";
      osc.frequency.setValueAtTime(spec[0],t);
      osc.frequency.exponentialRampToValueAtTime(spec[1],t+spec[2]);
      gain.gain.setValueAtTime(.001,t);
      gain.gain.exponentialRampToValueAtTime(spec[3],t+.003);
      gain.gain.exponentialRampToValueAtTime(.001,t+spec[2]);
      osc.connect(gain); gain.connect(audioCtx.destination);
      osc.start(t); osc.stop(t+spec[2]+.01);
    } catch (_) {}
  }

  function loadImage(src) {
    return new Promise((resolve,reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = src;
    });
  }
  function tint(img,color) {
    const c = document.createElement("canvas");
    c.width = img.width; c.height = img.height;
    const g = c.getContext("2d");
    g.drawImage(img,0,0);
    g.globalCompositeOperation = "multiply";
    g.fillStyle = color; g.fillRect(0,0,c.width,c.height);
    g.globalCompositeOperation = "destination-in";
    g.drawImage(img,0,0);
    return c;
  }
  function makePen(player,pos,angle) {
    return {player,pos,angle,vel:V(0,0),omega:0,out:false,outAt:0};
  }
  function placeRound() {
    const n=matchCount();
    const positions=n===2?[[0,2.8], [0,-2.8]]:n===3?
      [[0,2.8],[-1.6,-2.5],[1.6,-2.5]]:[[-1.6,2.5],[1.6,-2.5],[1.6,2.5],[-1.6,-2.5]];
    pens=positions.map(([x,y],i)=>makePen(i,V(x,y),i%2?.45:-.45));
    drag=null;settled=0;penTouching=false;
  }
  function setPhase(p) { phase = p; phaseTime = 0; }
  function beginTurn(p) { turn = p; drag = null; setPhase("aim");saveLocalMatch();
    if(!online&&!isBot(p))offerReward();
  }

  function showView(view){
    menuView=view;for(const v of ["home","name","mode","campaign","map","brief","custom","quick","result","online"])$(v+"View").hidden=v!==view;
    overlay.hidden=false;menuButton.hidden=true;setPhase(view==="result"?"end":"menu");
    refreshResume();
    $("homeProgress").textContent=profile.progress>=missions.length?"Campaign complete":"Mission "+String(profile.progress+1).padStart(2,"0")+" / 06";
    $("continue").textContent=profile.progress?"Continue campaign":"Start campaign";
    $("railProgress").textContent=profile.progress+" / "+missions.length+" missions";
    $("railBar").style.width=(profile.progress/missions.length*100)+"%";
    const list=$("railList");list.replaceChildren();
    missions.forEach((m,i)=>{const row=document.createElement("div");row.className="step";row.textContent=(i<profile.progress?"✓ ":"· ")+m.title;list.appendChild(row);});
    const m=missions[campaign?activeMission:selectedMission]||missions[0];
    $("sideChapter").textContent=m.venue;$("sideTitle").textContent=m.title;$("sideStory").textContent=m.story;
  }
  function showMenu(){
    if(online)disconnectRoom(false);
    localSession=false;
    $("pointsBadge").hidden=true;closeReward();campaign=false;settings.count=2;setBoardLayout(2);scores=[0,0];round=1;selectedMission=Math.min(profile.progress,missions.length-1);placeRound();showView("home");
  }
  function showBrief(i){
    if(i<0||i>profile.progress||i>=missions.length)return;
    campaign=false;selectedMission=i;const m=missions[i];
    $("briefChapter").textContent="Mission "+(i+1)+" / "+m.venue;$("briefTitle").textContent=m.title;
    $("briefStory").textContent=m.story;$("briefQuote").textContent=m.rival+" · "+m.quote;
    $("briefObjective").textContent="First to 3 points wins. "+(i===missions.length-1?"15 flicks.":"10 flicks.")+(m.maxSelfOut?" Limit self-outs to "+m.maxSelfOut+".":"");
    showView("brief");
  }
  function finishMatch(won,reason){
    if(localSession){clearSave();localSession=false;}
    resultWon=won;if(campaign&&won){profile.progress=Math.max(profile.progress,activeMission+1);saveProfile();}
    $("resultTag").textContent=campaign?"Campaign":"Start Fight";
    $("resultTitle").textContent=campaign?(won?"Match complete":"Match finished"):nameFor(matchWinner()??0)+" wins";
    $("resultStory").textContent=campaign&&won?currentMission().win:reason;
    $("resultScore").textContent=scores.map((s,i)=>nameFor(i)+" "+s).join(" · ");
    $("resultAction").textContent=campaign&&won&&activeMission<missions.length-1?"Next mission":"Play again";
    showView("result");
  }
  function startMatch(){
    localSession=!online;setBoardLayout(matchCount());capacity=flickLimit();balance=capacity;updateBalance();scores=Array(matchCount()).fill(0);round=1;shots=0;selfOuts=0;placeRound();overlay.hidden=true;menuButton.hidden=false;beginTurn(0);
  }
  function updateBalance(){
    $("pointsBadge").hidden=false;$("pointsBadge").textContent="Flicks: "+balance+" / "+capacity;
  }
  function closeReward(){rewardOpen=false;$("rewardGate").hidden=true;}
  function offerReward(){
    if(balance>=4||rewardOpen)return;
    rewardOpen=true;$("rewardGate").hidden=false;
    $("rewardText").textContent=balance+" points left. Complete the 8-second test placement for 5 points.";
    $("skipAd").hidden=balance===0;$("adStatus").textContent="";$("watchAd").disabled=false;
  }
  $("skipAd").addEventListener("click",closeReward);
  $("watchAd").addEventListener("click",async ()=>{
    $("watchAd").disabled=true;
    try{
      const reward=online?await roomPost("reward-start",{}):{duration:8};
      for(let n=reward.duration;n>0;n--){$("adStatus").textContent="Test placement · "+n+"s";await new Promise(r=>setTimeout(r,1000));}
      if(online){const r=await roomPost("reward-claim",{id:reward.id});balance=r.points;}
      else balance=Math.min(capacity,balance+5);
      updateBalance();saveLocalMatch();closeReward();
    }catch(e){$("adStatus").textContent=e.message;}
    finally{$("watchAd").disabled=false;}
  });
  function requestShot(dir,power,contact){
    if(online){roomPost("shot",{x:dir.x,y:dir.y,power,cx:contact.x,cy:contact.y}).catch(console.warn);return;}
    if(balance<=0){offerReward();return;}
    balance--;updateBalance();fire(dir,power,contact);
  }
  function fire(dir,power,contact) {
    const p = pens[turn], impulse = mul(unit(dir),power);
    p.vel = add(p.vel,impulse);
    p.omega = clamp(p.omega + cross(sub(contact,p.pos),impulse)*inertiaInv,-12,12);
    drag = null; settled = 0; setPhase("moving"); sound("flick");
  }
  function closestSegments(a,b,c,d) {
    const u=sub(b,a), v=sub(d,c), w=sub(a,c);
    const A=dot(u,u), B=dot(u,v), C=dot(v,v), D=dot(u,w), E=dot(v,w);
    const den=A*C-B*B;
    let s=den>1e-9 ? clamp((B*E-C*D)/den,0,1) : 0;
    let t=(B*s+E)/C;
    if (t<0) {t=0; s=clamp(-D/A,0,1);}
    else if (t>1) {t=1; s=clamp((B-D)/A,0,1);}
    return [add(a,mul(u,s)),add(c,mul(v,t))];
  }
  function collide(a,b) {
    const ea=endpoints(a), eb=endpoints(b);
    const pair=closestSegments(ea[0],ea[1],eb[0],eb[1]);
    const delta=sub(pair[1],pair[0]), dist=len(delta);
    if (dist >= 2*R) {penTouching=false;return;}
    if(!penTouching)sound("hit");penTouching=true;
    const n=dist>1e-7 ? mul(delta,1/dist) : unit(sub(b.pos,a.pos));
    const point=mul(add(pair[0],pair[1]),.5);
    const ra=sub(point,a.pos), rb=sub(point,b.pos);
    const relative=() => sub(add(b.vel,mul(perp(rb),b.omega)),add(a.vel,mul(perp(ra),a.omega)));
    const vn=dot(relative(),n);
    if (vn<0) {
      const k=2+cross(ra,n)**2*inertiaInv+cross(rb,n)**2*inertiaInv;
      const j=-(1+.42)*vn/k, impulse=mul(n,j);
      a.vel=sub(a.vel,impulse); b.vel=add(b.vel,impulse);
      a.omega-=cross(ra,impulse)*inertiaInv; b.omega+=cross(rb,impulse)*inertiaInv;
      const tangent=perp(n);
      const kt=2+cross(ra,tangent)**2*inertiaInv+cross(rb,tangent)**2*inertiaInv;
      const jt=clamp(-dot(relative(),tangent)/kt,-.12*j,.12*j), friction=mul(tangent,jt);
      a.vel=sub(a.vel,friction); b.vel=add(b.vel,friction);
      a.omega-=cross(ra,friction)*inertiaInv; b.omega+=cross(rb,friction)*inertiaInv;
      if (-vn>.45 && simTime-lastHit>.09) {sound("hit"); lastHit=simTime;}
    }
    const correction=mul(n,Math.max(0,2*R-dist-.001)*.45);
    a.pos=sub(a.pos,correction); b.pos=add(b.pos,correction);
  }
  function edgeDistance(p,d) {
    const x=Math.abs(d.x)<.001 ? 1000 : ((d.x>0?W:-W)-p.x)/d.x;
    const y=Math.abs(d.y)<.001 ? 1000 : ((d.y>0?H:-H)-p.y)/d.y;
    return Math.max(0,Math.min(x,y));
  }
  function aiShot() {
    const origin=pens[turn].pos, target=pens.filter(p=>p.player!==turn).sort((a,b)=>len(sub(a.pos,origin))-len(sub(b.pos,origin)))[0].pos;
    const direct=unit(sub(target,origin)), side=perp(direct);
    let best=direct, bestScore=-Infinity;
    for (let i=0;i<28;i++) {
      const dir=unit(sub(add(target,mul(side,i?rand(-.48,.48):0)),origin));
      const along=Math.max(0,dot(sub(target,origin),dir));
      let normal=sub(target,add(origin,mul(dir,along)));
      const miss=len(normal);
      normal=miss<.04 ? dir : mul(normal,1/miss);
      const score=4/(.7+edgeDistance(target,normal))+dot(dir,normal)
        -Math.max(0,miss-.3)*6-Math.max(0,2.7-edgeDistance(origin,dir))*1.4;
      if (score>bestScore) {bestScore=score; best=dir;}
    }
    const error={easy:20,medium:8,hard:3}[currentMission()?.level||settings.level]*Math.PI/180;
    const a=Math.atan2(best.y,best.x)+rand(-error,error);
    best=V(Math.cos(a),Math.sin(a));
    const power=Math.min(rand(6.5,9.2),Math.max(2.5,edgeDistance(origin,best)*1.65*.82));
    fire(best,power,origin);
  }

  function resolvePoint(){
    const survivors=pens.filter(p=>!p.out);
    if(!survivors.length||survivors.length===pens.length){message="Tie! Replay round";setPhase("point");return;}
    const winner=survivors.some(p=>p.player===turn)?turn:survivors[0].player;
    scores[winner]++;if(pens[0].out)selfOuts++;
    message="OUT! "+nameFor(winner)+" scores";setPhase("point");sound("point");
  }
  function collideObstacle(p,o){
    const e=endpoints(p),d=sub(e[1],e[0]),center=V(o.x,o.y);
    const t=clamp(dot(sub(center,e[0]),d)/dot(d,d),0,1);
    const near=add(e[0],mul(d,t)),delta=sub(near,center),dist=len(delta);
    if(dist>=R+o.r)return;
    const n=dist>1e-6?mul(delta,1/dist):unit(sub(p.pos,center)),arm=sub(near,p.pos);
    const vn=dot(add(p.vel,mul(perp(arm),p.omega)),n);
    if(vn<0){const j=mul(n,-1.45*vn/(1+cross(arm,n)**2*inertiaInv));p.vel=add(p.vel,j);p.omega+=cross(arm,j)*inertiaInv;}
    p.pos=add(p.pos,mul(n,(R+o.r-dist)*.85));
  }
  function step(dt) {
    if (online || phase==="menu" || phase==="end") return;
    simTime+=dt; phaseTime+=dt;
    if (phase==="aim") {
      if (isBot(turn) && phaseTime>=.8) aiShot();
      return;
    }
    if (phase==="point") {
      if (phaseTime>=1.8) {
        if (matchWinner()!==null) {
          message=nameFor(matchWinner())+" wins the match";
          finishMatch(matchWinner()===0,message);
        } else if(pens.every(p=>p.out)){const t=turn;placeRound();beginTurn(t);}
        else if(campaign&&currentMission().maxSelfOut&&selfOuts>currentMission().maxSelfOut){finishMatch(false,"Too many self-outs");}
        else {round++; placeRound(); beginTurn((round-1)%pens.length);}
      }
      return;
    }
    if (phase!=="moving") return;
    for (const p of pens) {
      if (p.out) continue;
      p.pos=add(p.pos,mul(p.vel,dt)); p.angle+=p.omega*dt;
      p.vel=mul(p.vel,Math.exp(-1.65*dt)); p.omega*=Math.exp(-2.2*dt);
    }
    for(let i=0;i<pens.length;i++)for(let j=i+1;j<pens.length;j++)
      if(!pens[i].out&&!pens[j].out)collide(pens[i],pens[j]);
    for(const o of currentMission()?.obstacles||[])for(const p of pens)if(!p.out)collideObstacle(p,o);
    for (const p of pens) {
      if (!p.out && (Math.abs(p.pos.x)>W || Math.abs(p.pos.y)>H)) {
        p.out=true; p.outAt=simTime; p.vel=V(0,0); p.omega=0; sound("fall");
      }
    }
    if (pens.some(p=>p.out)) {
      const alive=pens.filter(p=>!p.out);
      if(alive.length<=1){
        if(pens.every(p=>!p.out || simTime-p.outAt>=.55))resolvePoint();
        return;
      }
    }
    const moving=pens.some(p=>!p.out&&(len(p.vel)>.08 || Math.abs(p.omega)>.16));
    settled=moving?0:settled+dt;
    if (settled>=.35 || phaseTime>=14) {
      for (const p of pens) {p.vel=V(0,0); p.omega=0;}
      beginTurn(nextActiveTurn(turn));
    }
  }

  function worldPoint(e) {
    const r=canvas.getBoundingClientRect();
    return V(((e.clientX-r.left)*720/r.width-360)/100,
             ((e.clientY-r.top)*1280/r.height-640)/100);
  }
  function distanceToPen(point,p) {
    const e=endpoints(p), d=sub(e[1],e[0]);
    const t=clamp(dot(sub(point,e[0]),d)/dot(d,d),0,1);
    return len(sub(point,add(e[0],mul(d,t))));
  }
  canvas.addEventListener("pointerdown",e=>{
    if (phase!=="aim" || (online ? online.seat!==turn : isBot(turn)) || drag || e.button!==0) return;
    const point=worldPoint(e), p=pens[turn];
    if (distanceToPen(point,p)>(e.pointerType==="touch"?.38:.25)) return;
    drag={id:e.pointerId,start:point,current:point,contact:point};
    canvas.setPointerCapture(e.pointerId); e.preventDefault();
  });
  canvas.addEventListener("pointermove",e=>{
    if (drag && drag.id===e.pointerId) {drag.current=worldPoint(e); e.preventDefault();}
  });
  canvas.addEventListener("pointerup",e=>{
    if (!drag || drag.id!==e.pointerId) return;
    const pull=sub(drag.start,worldPoint(e)), power=clamp(len(pull)/2.1,0,1);
    const contact=drag.contact;
    if (power>=.08 && phase==="aim") requestShot(unit(pull),power*9.5,contact);
    else drag=null;
    e.preventDefault();
  });
  canvas.addEventListener("pointercancel",()=>{drag=null;});
  canvas.addEventListener("lostpointercapture",()=>{drag=null;});
  window.addEventListener("blur",()=>{drag=null;});
  window.addEventListener("keydown",e=>{
    if (e.key==="Escape" && phase!=="menu" && phase!=="end") showMenu();
  });
  menuButton.addEventListener("click",()=>showMenu());
  

  function rounded(x,y,w,h,r,color) {
    ctx.fillStyle=color; ctx.beginPath(); ctx.roundRect(x,y,w,h,r); ctx.fill();
  }
  function text(s,x,y,size,color,weight=500,align="center") {
    ctx.fillStyle=color; ctx.font=weight+" "+size+"px system-ui, Segoe UI, sans-serif";
    ctx.textAlign=align; ctx.textBaseline="middle"; ctx.fillText(s,x,y);
  }
  function drawDesk() {
    ctx.fillStyle="#101a22"; ctx.fillRect(0,0,720,1280);
    const room=roomImages[currentMission()?.background];
    const bg=ctx.createRadialGradient(360,600,90,360,600,760);
    bg.addColorStop(0,"#2a3a42"); bg.addColorStop(1,"#0e171f");
    ctx.fillStyle=bg; ctx.fillRect(-80,0,880,1280);
    if(room){const k=Math.max(880/room.width,1280/room.height),w=room.width*k,h=room.height*k;
      ctx.drawImage(room,360-w/2,640-h/2,w,h);ctx.fillStyle="#15231d30";ctx.fillRect(-80,0,880,1280);}
    ctx.save(); ctx.shadowColor="#000a"; ctx.shadowBlur=24; ctx.shadowOffsetY=9;
    const boardHeight=H*200,top=640-boardHeight/2;
    rounded(46,top-4,628,boardHeight+8,5,"#663c20"); ctx.restore();
    ctx.fillStyle="#b9864d"; ctx.fillRect(48,top-2,624,boardHeight+4);
    if (wood) ctx.drawImage(wood,50,top,620,boardHeight);
    ctx.save(); ctx.strokeStyle="#623d2470"; ctx.lineWidth=2;
    ctx.setLineDash([23,23]); ctx.beginPath(); ctx.moveTo(63,640);ctx.lineTo(657,640);ctx.stroke();
    ctx.restore();
  }
  function drawPen(p) {
    const t=p.out ? clamp((simTime-p.outAt)/.55,0,1) : 0;
    if (t>=1) return;
    ctx.save(); ctx.translate(p.pos.x,p.pos.y); ctx.rotate(p.angle);
    if (!p.out) {
      ctx.save(); ctx.translate(.025,.045); ctx.scale(1.15,.18);
      const shadow=ctx.createRadialGradient(0,0,.3,0,0,1);
      shadow.addColorStop(0,"#1b100c80");shadow.addColorStop(1,"#1b100c00");
      ctx.fillStyle=shadow;ctx.beginPath();ctx.arc(0,0,1,0,Math.PI*2);ctx.fill();ctx.restore();
    } else {
      ctx.translate(0,t*t*.45);ctx.rotate(t*.5);ctx.scale(1-t*.7,1-t*.7);ctx.globalAlpha=1-t;
    }
    ctx.rotate(Math.PI/2);
    const img=penSprite(skinFor(p.player),colorFor(p.player));
    if (img) ctx.drawImage(img,-160/290/2,-720/290/2,160/290,720/290);
    ctx.rotate(-Math.PI/2);ctx.font="700 .105px system-ui";ctx.textAlign="center";ctx.textBaseline="middle";
    ctx.lineWidth=.025;ctx.strokeStyle="#17232cbb";ctx.fillStyle="#fff5df";
    ctx.strokeText(nameFor(p.player),0,0,1.38);ctx.fillText(nameFor(p.player),0,0,1.38);ctx.restore();
  }
  function drawAim() {
    if (!drag || phase!=="aim") return;
    const pull=sub(drag.start,drag.current), power=clamp(len(pull)/2.1,0,1);
    if (power<.01) return;
    const dir=unit(pull), origin=pens[turn].pos, length=.95+power*2.65;
    ctx.save();ctx.strokeStyle="#7bffe1";ctx.lineWidth=.045;ctx.lineCap="round";
    ctx.setLineDash([.085,.075]);ctx.beginPath();
    const a=add(origin,mul(dir,.95)), b=add(origin,mul(dir,length));
    ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.stroke();
    ctx.setLineDash([]);ctx.fillStyle="#7bffe1";ctx.beginPath();ctx.arc(b.x,b.y,.075,0,Math.PI*2);ctx.fill();
    ctx.restore();
  }

  function drawHud(){
    rounded(20,4,680,80,12,"#1b2d37");
    text((online?"ONLINE":campaign?"CAMPAIGN":"FIGHT")+" / ROUND "+round,360,16,13,"#70dcc6",750);
    const n=matchCount();
    for(let i=0;i<n;i++){const x=20+(i+.5)*680/n;text(nameFor(i).slice(0,n>2?10:16),x,40,n>2?18:22,"#f5edda",750);const status=pens[i]?.out?"OUT · ":"";text(status+String(scores[i]??0)+" / 3",x,65,n>2?15:20,colorFor(i),800);}
    rounded(20,1198,680,78,12,"#1b2d37");
    text(phase==="moving"?"Pens moving":phase==="point"||phase==="end"?message:nameFor(turn)+"’s turn",360,1220,22,"#f5edda",750);
    text("Drag your pen back and release",360,1250,16,"#a9bdc1");
  }
  function render(){
    ctx.save();drawDesk();ctx.save();ctx.translate(360,640);ctx.scale(100,100);
    for(const o of currentMission()?.obstacles||[]){ctx.fillStyle=o.type==="eraser"?"#ba658b":"#394e64";ctx.beginPath();ctx.arc(o.x,o.y,o.r,0,Math.PI*2);ctx.fill();}
    drawAim();pens.forEach(drawPen);ctx.restore();drawHud();
    if(phase==="point"){rounded(120,578,480,95,18,"#14232ded");text(message,360,625,31,"#70dcc6",800);}
    ctx.restore();
  }
  let last=0,accumulator=0;
  function frame(now){if(!last)last=now;accumulator+=Math.min(.05,(now-last)/1000);last=now;
    while(accumulator>=DT){step(DT);accumulator-=DT;}render();requestAnimationFrame(frame);}
  function showMap(){
    const list=$("missionList");list.replaceChildren();
    missions.forEach((m,i)=>{const b=document.createElement("button");b.className="mission";b.disabled=i>profile.progress;
      b.textContent=(i+1)+". "+m.title+" · "+m.venue;b.addEventListener("click",()=>showBrief(i));list.appendChild(b);});
    showView("map");
  }
  function launchMission(){campaign=true;activeMission=selectedMission;settings.local=false;startMatch();}
  $("continue").addEventListener("click",()=>showBrief(Math.min(profile.progress,missions.length-1)));
  $("mapButton").addEventListener("click",showMap);
  $("launchMission").addEventListener("click",launchMission);
  let nameIntent="new";
  $("newGame").addEventListener("click",()=>{
    if(readSave()&&!confirm("Starting a new game will replace the saved match. Continue?"))return;
    nameIntent="new";$("nameError").textContent="";$("playerName").value="";showView("name");
  });
  $("nameForm").addEventListener("submit",e=>{
    e.preventDefault();const name=$("playerName").value.trim().slice(0,16);
    if(!name){$("nameError").textContent="Enter a name to continue.";return;}
    profile.names[0]=name;saveProfile();
    if(nameIntent==="invite"){
      const saved=readSave();
      if(saved?.kind==="online"&&saved.room===inviteRoom){
        showView("online");roomPost("reconnect",{room:saved.room,token:saved.token}).then(r=>{connectRoom(r);openRoomStream(r);}).catch(e=>$("roomStatus").textContent=e.message);return;
      }
      if(saved&&!confirm("Joining this room will replace the saved game. Continue?"))return;
      $("roomCode").value=inviteRoom;showView("online");enterRoom("join");
    }
    else showView("mode");
  });
  $("resumeGame").addEventListener("click",async ()=>{
    const s=readSave();if(!s)return;
    if(s.kind==="local"){
      if(!restoreLocal(s)){clearSave();refreshResume();$("saveSummary").textContent="That saved match could not be restored.";}
      return;
    }
    try{
      showView("online");
      const r=await roomPost("reconnect",{room:s.room,token:s.token});
      connectRoom(r);openRoomStream(r);
    }catch(e){
      if(/room not found|invalid room session/i.test(e.message)){clearSave();refreshResume();}
      showView("home");$("saveSummary").textContent=e.message+". The online room can only resume while it is still active.";
    }
  });
  $("quickButton").addEventListener("click",()=>{settings.local=false;setQuickMode(false);showView("quick");});
  $("localButton").addEventListener("click",()=>{settings.local=true;setQuickMode(true);showView("quick");});
  $("campaignButton").addEventListener("click",()=>showView("campaign"));
  function setQuickMode(local){
    document.querySelectorAll("[data-mode]").forEach(b=>b.classList.toggle("active",(b.dataset.mode==="local")===local));
    $("levels").hidden=local;$("levelLabel").hidden=local;
  }
  $("launchQuick").addEventListener("click",()=>{campaign=false;settings.count=Number($("playerCount").value)||2;startMatch();});
  document.querySelectorAll("[data-mode]").forEach(b=>b.addEventListener("click",()=>{
    settings.local=b.dataset.mode==="local";
    document.querySelectorAll("[data-mode]").forEach(x=>x.classList.toggle("active",x===b));
    $("levels").hidden=settings.local;$("levelLabel").hidden=settings.local;$("guestField").hidden=true;
  }));
  document.querySelectorAll("[data-level]").forEach(b=>b.addEventListener("click",()=>{
    settings.level=b.dataset.level;document.querySelectorAll("[data-level]").forEach(x=>x.classList.toggle("active",x===b));
  }));
  $("customButton").addEventListener("click",()=>{draft={names:profile.names.slice(),colors:profile.colors.slice(),skins:profile.skins.slice()};editingPlayer=0;showView("custom");fillDraft();});
  function captureDraft(){if(!draft)return;draft.names[editingPlayer]=$("penName").value.trim().slice(0,16)||"Player";
    draft.colors[editingPlayer]=$("penColor").value;draft.skins[editingPlayer]=Number($("penModel").value)||0;}
  function fillDraft(){
    $("penName").value=draft.names[editingPlayer];$("penColor").value=draft.colors[editingPlayer];$("penModel").value=draft.skins[editingPlayer];
    document.querySelectorAll("[data-player]").forEach(b=>b.classList.toggle("active",Number(b.dataset.player)===editingPlayer));
    drawPreview();
  }
  function drawPreview(){
    const c=$("preview"),g=c.getContext("2d");g.clearRect(0,0,c.width,c.height);
    const img=penSprite(Number($("penModel").value)||0,$("penColor").value);
    if(img){g.save();g.translate(c.width/2,c.height/2);g.rotate(Math.PI/2);g.drawImage(img,-34,-130,68,260);g.restore();}
  }
  document.querySelectorAll("[data-player]").forEach(b=>b.addEventListener("click",()=>{captureDraft();editingPlayer=Number(b.dataset.player);fillDraft();}));
  for(const id of ["penName","penColor","penModel"])$(id).addEventListener("input",drawPreview);
  $("saveCustom").addEventListener("click",()=>{captureDraft();Object.assign(profile,draft);settings.skins=profile.skins.slice();saveProfile();showMenu();});
  document.querySelectorAll("[data-back]").forEach(b=>b.addEventListener("click",()=>{
    if(online)disconnectRoom(false);
    const target=b.dataset.back;if(target==="map")showMap();else showView(target||"home");
  }));
  $("resultAction").addEventListener("click",()=>{
    if(online){roomPost("rematch",{}).then(()=>$("resultAction").textContent="Waiting for opponent").catch(console.warn);return;}
    if(campaign){if(resultWon&&activeMission<missions.length-1)showBrief(activeMission+1);else showBrief(activeMission);}
    else startMatch();
  });
  async function roomPost(action,extra){
    const body={name:profile.names[0],...(online?{room:online.room,token:online.token}:{}),...extra};
    const r=await fetch("/api/room/"+action,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
    const j=await r.json();if(!r.ok)throw Error(j.error||"Room request failed");return j;
  }
  function disconnectRoom(leave=false){
    closeReward();const old=online;online=null;if(roomEvents){roomEvents.close();roomEvents=null;}
    if(old&&leave){fetch("/api/room/leave",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({room:old.room,token:old.token})}).catch(()=>{});
      if(readSave()?.kind==="online")clearSave();}
    $("leaveRoom").hidden=true;$("readyRoom").hidden=true;$("readyRoom").disabled=false;$("createRoom").disabled=false;$("joinRoom").disabled=false;
    $("startRoom").hidden=true;$("inviteLink").value="";$("lobbyPlayers").replaceChildren();$("localButton").hidden=false;
  }
  function connectRoom(r){
    online=r;saveOnlineSession(r);$("roomCode").value=r.room;
    const url=new URL(location.href);url.search="";url.hash="";url.searchParams.set("room",r.room);
    $("inviteLink").value=url.toString();$("inviteStatus").textContent="";
    $("roomStatus").textContent="Room ID: "+r.room+" · Waiting for players";
    $("createRoom").disabled=true;$("joinRoom").disabled=true;$("leaveRoom").hidden=false;
    $("readyRoom").hidden=false;$("readyRoom").disabled=false;$("startRoom").hidden=r.seat!==0;$("startRoom").disabled=true;
    $("localButton").hidden=true;
  }
  function openRoomStream(r){
    const query="?room="+encodeURIComponent(r.room)+"&token="+encodeURIComponent(r.token);
    const receive=e=>{
      const data=JSON.parse(e.data);if(data.type==="closed"){disconnectRoom(false);showMenu();return;}
      if(!online||data.type!=="state")return;
      if(!data.started){
        $("roomStatus").textContent="Room ID: "+online.room+" · "+data.players.length+"/"+data.capacity+" · "+data.players.join(", ");
        $("lobbyPlayers").replaceChildren();data.players.forEach((name,i)=>{const row=document.createElement("li");row.textContent=name+(i===0?" · Host":"")+(data.ready?.[i]?" · Ready":" · Choosing");$("lobbyPlayers").appendChild(row);});
        $("readyRoom").disabled=!!data.ready?.[online.seat];
        $("startRoom").hidden=online.seat!==0;$("startRoom").disabled=data.players.length!==data.capacity||!data.ready?.every(Boolean);return;
      }
      online.players=data.players;settings.count=data.players.length;setBoardLayout(settings.count);capacity=data.capacityPoints||10;const st=data.state,previous=phase;
      pens=st.pens;scores=st.scores;turn=st.turn;round=st.round;message=st.message;simTime=st.simTime;
      campaign=false;settings.local=true;phase=st.phase;drag=null;
      balance=data.points?.[online.seat]??10;updateBalance();
      if(phase==="aim"&&turn===online.seat)offerReward();
      if(phase==="end"){
        resultWon=scores[online.seat]>=3;$("resultTag").textContent="Online match";
        $("resultTitle").textContent=resultWon?"You won":"Match complete";$("resultStory").textContent="Request a rematch to play again.";
        $("resultScore").textContent=scores.map((s,i)=>nameFor(i)+" "+s).join(" · ");
        $("resultAction").textContent="Rematch";showView("result");
      }else{
        $("overlay").hidden=true;$("menuButton").hidden=false;
        if(previous!==phase&&phase==="moving")sound("flick");
        if(previous!==phase&&phase==="point")sound("point");
      }
    };
    const fallback=()=>{
      if(!online)return;
      roomEvents=new EventSource("/api/events"+query);roomEvents.onmessage=receive;
      roomEvents.onerror=()=>{if(online)$("roomStatus").textContent="Connection interrupted. Reconnecting…";};
    };
    try{
      roomEvents=new WebSocket((location.protocol==="https:"?"wss://":"ws://")+location.host+"/api/socket"+query);
      roomEvents.onmessage=receive;roomEvents.onclose=()=>{if(online)fallback();};roomEvents.onerror=()=>{};
    }catch(_){fallback();}
  }
  async function enterRoom(action){
    if(online)return;$("roomStatus").textContent="Connecting…";
    try{
      const r=await roomPost(action,{room:$("roomCode").value.trim().toUpperCase(),count:Number($("roomCount").value)||2});
      connectRoom(r);openRoomStream(r);
    }catch(e){$("roomStatus").textContent=e.message;}
  }
  $("onlineButton").addEventListener("click",()=>showView("online"));
  $("createRoom").addEventListener("click",()=>enterRoom("create"));
  $("joinRoom").addEventListener("click",()=>enterRoom("join"));
  $("readyRoom").addEventListener("click",()=>roomPost("ready",{}).then(()=>$("readyRoom").disabled=true).catch(e=>$("roomStatus").textContent=e.message));
  $("startRoom").addEventListener("click",()=>roomPost("start",{}).catch(e=>$("roomStatus").textContent=e.message));
  $("copyInvite").addEventListener("click",async ()=>{
    if(!$("inviteLink").value)return;
    try{await navigator.clipboard.writeText($("inviteLink").value);$("inviteStatus").textContent="Invite link copied.";}
    catch(_){$("inviteLink").select();$("inviteStatus").textContent=document.execCommand("copy")?"Invite link copied.":"Select and copy the invite link.";}
  });
  $("shareInvite").addEventListener("click",async ()=>{
    if(!$("inviteLink").value)return;
    try{if(navigator.share)await navigator.share({title:"Desk Duel room",url:$("inviteLink").value});else await navigator.clipboard.writeText($("inviteLink").value);$("inviteStatus").textContent="Invite link ready to share.";}
    catch(e){if(e.name!=="AbortError")$("inviteStatus").textContent="Could not share the invite link.";}
  });
  $("leaveRoom").addEventListener("click",()=>{disconnectRoom(true);$("localButton").hidden=false;$("roomStatus").textContent="Left room.";});
  let splashDone=false;
  function finishSplash(){
    if(splashDone)return;splashDone=true;
    $("splash").hidden=true;$("gate").hidden=true;
    inviteRoom=new URLSearchParams(location.search).get("room")||"";
    if(/^[A-F0-9]{8}$/i.test(inviteRoom)){inviteRoom=inviteRoom.toUpperCase();nameIntent="invite";$("playerName").value=profile.names[0];showView("name");}
    else showMenu();
  }
  $("skipSplash").addEventListener("click",finishSplash);
  async function init(){
    try{
      const assets=window.DESK_ASSETS;wood=await loadImage(assets.wood);
      if(assets.logo)document.querySelectorAll("[data-game-logo]").forEach(img=>{
        img.addEventListener("load",()=>img.closest(".brand-heading").classList.add("brand-ready"),{once:true});
        img.src=assets.logo;
      });
      if(assets.developerPhoto)document.querySelectorAll("[data-developer-photo]").forEach(slot=>{
        const img=document.createElement("img");img.src=assets.developerPhoto;img.alt="Badhan Roy";slot.replaceChildren(img);
      });
      await Promise.all(Object.entries(assets.rooms||{}).map(async ([k,v])=>{try{roomImages[k]=await loadImage(v);}catch(_){}}));
      images=await Promise.all(assets.pens.map(p=>loadImage(p.src)));
      assets.pens.forEach((p,n)=>{const o=document.createElement("option");o.value=n;o.textContent=p.name;$("penModel").appendChild(o);});
      refreshResume();setTimeout(finishSplash,1500);requestAnimationFrame(frame);
    }catch(e){console.error(e);$("nameError").textContent="Could not load game assets.";}
  }
  init();
})();
