(() => {
  "use strict";
  const canvas = document.getElementById("game");
  const ctx = canvas.getContext("2d");
  const $ = id => document.getElementById(id);
  const overlay = $("overlay"), menuButton = $("menuButton");
  const W = 3.1, H = W*16/9, R = 0.13, HALF = 0.995, DT = 1 / 120;
  const classroomConfig = window.DESK_CLASSROOMS;
  const geometry = window.DESK_CLASSROOM_GEOMETRY;
  const penConfig = window.DESK_PEN_CONFIG;
  const progression = window.DESK_PROGRESSION;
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
  const collisionEndpoints = p => {
    const half=(portraitPhysicsOverride===null?portraitLayoutActive:portraitPhysicsOverride)?.77:HALF;
    return [sub(p.pos,mul(axis(p),half)),add(p.pos,mul(axis(p),half))];
  };
  const inertiaInv = 1 / 0.43;

  let online=null,roomEvents=null,balance=10,capacity=10,rewardOpen=false,portraitPhysicsOverride=null,serverClassroomId=null,serverBlockades=null;
  const settings={local:false,challengeLevel:0,count:2,skins:[0,0,0,0]};
  const missions=window.DESK_MISSIONS;
  const defaults=()=>({serverId:"",names:["Player","Rival","Player 3","Player 4"],colors:["#58b5ff","#ff6952","#72d49a","#e5a4f5"],skins:[0,0,0,0],ownedPens:[0],progress:0,
    stats:{played:0,wins:0,losses:0,streak:0,bestStreak:0,achievements:[]},daily:{day:"",complete:false}});
  let profile=defaults(),storedProfile=null;
  try {storedProfile=JSON.parse(localStorage.getItem("deskDuelLastBenchV2")||"null");if(storedProfile)profile={...profile,...storedProfile};}catch(_){}
  for(const key of ["names","colors","skins"]){
    const fallback=defaults()[key];profile[key]=fallback.map((v,i)=>profile[key]?.[i]??v);
  }
  const validPenIndex=v=>Number.isInteger(v)&&v>=0&&v<penConfig.pens.length;
  const previousOwnership=Array.isArray(storedProfile?.ownedPens)?storedProfile.ownedPens:Array.isArray(storedProfile?.skins)?storedProfile.skins:[0];
  profile.ownedPens=[...new Set([0,...previousOwnership.filter(validPenIndex)])];
  profile.skins=profile.skins.map(v=>validPenIndex(v)&&profile.ownedPens.includes(v)?v:0);
  profile.serverId=typeof profile.serverId==="string"&&/^[a-f0-9]{64}$/i.test(profile.serverId)?profile.serverId:"";
  profile.progress=Number.isInteger(profile.progress)?clamp(profile.progress,0,progression.levels.length):0;
  const baseStats=defaults().stats,storedStats=profile.stats||{},safeCount=v=>Number.isInteger(v)&&v>=0?Math.min(v,1000000):0;
  profile.stats={played:safeCount(storedStats.played),wins:safeCount(storedStats.wins),losses:safeCount(storedStats.losses),streak:safeCount(storedStats.streak),bestStreak:safeCount(storedStats.bestStreak),
    achievements:Array.isArray(storedStats.achievements)?storedStats.achievements.filter(x=>["first-win","clean-win","five-wins"].includes(x)):baseStats.achievements};
  profile.daily=profile.daily&&typeof profile.daily==="object"?{day:String(profile.daily.day||""),complete:!!profile.daily.complete}:defaults().daily;
  settings.skins=profile.skins.slice();
  function saveProfile(){try{localStorage.setItem("deskDuelLastBenchV2",JSON.stringify(profile));}catch(_){}}
  const pendingResultKey="deskDuelPendingResultsV1";
  function pendingResults(){try{const items=JSON.parse(localStorage.getItem(pendingResultKey)||"[]");return Array.isArray(items)?items.filter(item=>item&&typeof item.resultId==="string").slice(-50):[];}catch(_){return[];}}
  function queueResult(payload){try{const items=pendingResults().filter(item=>item.resultId!==payload.resultId);items.push(payload);localStorage.setItem(pendingResultKey,JSON.stringify(items.slice(-50)));}catch(_){}}
  function removeQueuedResult(id){try{localStorage.setItem(pendingResultKey,JSON.stringify(pendingResults().filter(item=>item.resultId!==id)));}catch(_){}}
  async function uploadResult(payload){
    if(!profile.serverId)throw Error("Result profile is not ready");
    const response=await fetch("/api/results/save",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({...payload,profileId:profile.serverId})});
    if(!response.ok){const data=await response.json();throw Error(data.error||"Could not save match result");}
    removeQueuedResult(payload.resultId);
  }
  async function flushPendingResults(){
    if(!profile.serverId)return;
    for(const payload of pendingResults()){try{await uploadResult(payload);}catch(error){console.warn("Could not sync saved match result:",error.message);break;}}
  }
  async function ensureResultProfile(){
    const request=async body=>{const response=await fetch("/api/results/profile",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});return{response,data:await response.json()};};
    try{
      let result=await request({profileId:profile.serverId||null,name:profile.names[0]});
      if(!result.response.ok&&profile.serverId)result=await request({name:profile.names[0]});
      if(!result.response.ok)throw Error(result.data.error||"Could not create result profile");
      profile.serverId=result.data.profile.profileId;saveProfile();await flushPendingResults();
    }catch(error){console.warn("Match result storage is unavailable:",error.message);}
  }
  function resultId(){return globalThis.crypto?.randomUUID?.()||Date.now().toString(36)+"-"+Math.random().toString(36).slice(2)+"-"+Math.random().toString(36).slice(2);}
  async function persistMatchResult(won){
    if(online||practiceMode)return;
    const winner=matchWinner(),payload={resultId:matchResultId||resultId(),mode:campaign?"campaign":settings.local?"local":"solo",levelIndex:campaign?activeMission:null,ownerIndex:0,
      names:scores.map((_,index)=>nameFor(index)),scores:scores.slice(),outcome:winner===null?"draw":won?"win":"loss",rounds:Math.max(1,round),shots,selfOuts,durationSeconds:Math.max(0,Math.floor((Date.now()-matchStartedAt)/1000))};
    queueResult(payload);if(!profile.serverId)return;
    try{await uploadResult(payload);}catch(error){console.warn("Could not save match result; it will retry on the next load:",error.message);}
  }
  function localDay(){const d=new Date();return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0");}
  function refreshDaily(){const day=localDay();if(profile.daily.day!==day){profile.daily={day,complete:false};saveProfile();}}
  function refreshHomeMeta(){
    refreshDaily();const s=profile.stats;
    $("dailySummary").textContent=profile.daily.complete?"Complete · come back tomorrow":"Win a bot match today · "+(profile.daily.complete?"1":"0")+" / 1";
    $("recordSummary").textContent=s.wins+" wins · "+s.losses+" losses · "+s.streak+" streak · "+s.achievements.length+" / 3 badges";
  }
  function unlockAchievement(id){if(!profile.stats.achievements.includes(id))profile.stats.achievements.push(id);}
  function recordLocalMatch(won){
    if(online||campaign||practiceMode)return;
    const s=profile.stats;s.played++;if(won){s.wins++;s.streak++;s.bestStreak=Math.max(s.bestStreak,s.streak);unlockAchievement("first-win");if(selfOuts===0)unlockAchievement("clean-win");if(s.wins>=5)unlockAchievement("five-wins");}
    else{s.losses++;s.streak=0;}
    if(won&&!settings.local){refreshDaily();profile.daily.complete=true;}
    saveProfile();
  }
  let pens=[],scores=[0,0],turn=0,round=1,phase="menu",phaseTime=0,simTime=0,settled=0,drag=null,message="";
  let tableImage,images=[],roomImages={},spriteCache=new Map(),audioCtx,lastHit=-1,penTouching=false;
  let campaign=false,activeMission=0,selectedMission=0,shots=0,selfOuts=0,menuView="home",editingPlayer=0,draft=null,resultWon=false;
  let practiceMode=false,matchStartedAt=0,matchResultId="";
  let localSession=false, inviteRoom="", paused=false, pauseRequestPending=false;
  const saveKey="deskDuelMatchV1";
  function readSave(){
    try {const s=JSON.parse(localStorage.getItem(saveKey)||"null");return s?.version===1&&["local","online"].includes(s.kind)?s:null;}
    catch(_){return null;}
  }
  function writeSave(s){try{localStorage.setItem(saveKey,JSON.stringify({...s,version:1,savedAt:Date.now()}));}catch(_){}}
  function clearSave(){try{localStorage.removeItem(saveKey);}catch(_){}}
  function saveLocalMatch(){
    if(!localSession||online||phase!=="aim")return;
    writeSave({kind:"local",layout:2,campaign,activeMission,settings:{local:settings.local,challengeLevel:campaign?activeMission:selectedMission,count:matchCount()},
      profile:{names:profile.names.slice(),colors:profile.colors.slice(),skins:profile.skins.slice(),ownedPens:profile.ownedPens.slice()},
      scores:scores.slice(),turn,round,balance,capacity,shots,selfOuts,matchResultId,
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
    profile.ownedPens=Array.isArray(s.profile.ownedPens)?[...new Set([0,...s.profile.ownedPens.filter(validPenIndex)])]:profile.ownedPens;
    profile.skins=s.profile.skins.map((v,i)=>validPenIndex(v)&&profile.ownedPens.includes(v)?v:d.skins[i]);
    settings.skins=profile.skins.slice();settings.local=!!s.settings.local;
    const oldLevel={easy:0,medium:2,hard:5}[s.settings.level];
    settings.challengeLevel=clamp(Number.isInteger(s.settings.challengeLevel)?s.settings.challengeLevel:Number.isInteger(oldLevel)?oldLevel:0,0,progression.levels.length-1);
    selectedMission=Number.isInteger(s.activeMission)?clamp(s.activeMission,0,progression.levels.length-1):settings.challengeLevel;
    settings.count=n;setBoardLayout(n);campaign=!!s.campaign;activeMission=campaign?s.activeMission:0;
    scores=s.scores.slice();round=s.round;balance=s.balance;capacity=s.capacity;
    shots=Number.isInteger(s.shots)&&s.shots>=0?s.shots:0;selfOuts=Number.isInteger(s.selfOuts)&&s.selfOuts>=0?s.selfOuts:0;
    const migrateInitialLayout=s.layout!==2&&s.round===1&&s.shots===0&&s.scores.every(v=>v===0);
    if(migrateInitialLayout)placeRound();
    else pens=s.pens.map((p,i)=>({...makePen(i,V(p.pos.x,p.pos.y),p.angle),out:!!p.out,outAt:Number.isFinite(p.outAt)?p.outAt:0}));
    drag=null;settled=0;simTime=Number.isFinite(s.simTime)?s.simTime:0;localSession=true;practiceMode=false;matchStartedAt=Date.now();matchResultId=typeof s.matchResultId==="string"?s.matchResultId:resultId();saveProfile();updateBalance();setPaused(false);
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
  function currentClassroom(){
    const roomId=online?.classroomId||serverClassroomId;
    if(roomId){const shared=classroomConfig.levels.find(level=>level.id===roomId);if(shared)return shared;}
    const index=campaign?activeMission:(!settings.local?selectedMission:0);
    return classroomConfig.levels.find(level=>level.id===progression.levels[index]?.classroomId)||classroomConfig.levels[0];
  }
  function currentObstacles(){
    if(online&&Array.isArray(online.obstacles))return online.obstacles;
    if(Array.isArray(serverBlockades))return serverBlockades;
    return window.DESK_BLOCKADES?.levels?.find(level=>level.id===currentClassroom().id)?.obstacles||[];
  }
  const arenaPolygon=geometry.tableWorldPolygon(classroomConfig.table,classroomConfig.transform);
  let portraitLayoutActive=false,portraitMap=null,mobileTableCanvas=null;
  function portraitPhysicsActive(){return portraitPhysicsOverride===null?portraitLayoutActive:portraitPhysicsOverride;}
  function portraitLayout(){
    const rect=canvas.getBoundingClientRect();
    return rect.height>rect.width&&window.innerWidth<900;
  }
  function configureCanvas(){
    const rect=canvas.getBoundingClientRect();
    const portrait=portraitLayout();
    portraitLayoutActive=portrait;
    const width=portrait?720:1280;
    const height=portrait?Math.max(1280,Math.round(width*rect.height/Math.max(1,rect.width))):720;
    if(canvas.width!==width||canvas.height!==height){canvas.width=width;canvas.height=height;portraitMap=null;mobileTableCanvas=null;}
  }
  function quadMap(from,to){
    const rows=[],values=[];
    for(let i=0;i<4;i++){
      const x=from[i].x,y=from[i].y,u=to[i].x,v=to[i].y;
      rows.push([x,y,1,0,0,0,-u*x,-u*y]);values.push(u);
      rows.push([0,0,0,x,y,1,-v*x,-v*y]);values.push(v);
    }
    for(let col=0;col<8;col++){
      let pivot=col;
      for(let row=col+1;row<8;row++)if(Math.abs(rows[row][col])>Math.abs(rows[pivot][col]))pivot=row;
      [rows[col],rows[pivot]]=[rows[pivot],rows[col]];[values[col],values[pivot]]=[values[pivot],values[col]];
      const divisor=rows[col][col];
      for(let j=col;j<8;j++)rows[col][j]/=divisor;values[col]/=divisor;
      for(let row=0;row<8;row++)if(row!==col){const factor=rows[row][col];for(let j=col;j<8;j++)rows[row][j]-=factor*rows[col][j];values[row]-=factor*values[col];}
    }
    const h=values;
    return point=>{const z=h[6]*point.x+h[7]*point.y+1;return{x:(h[0]*point.x+h[1]*point.y+h[2])/z,y:(h[3]*point.x+h[4]*point.y+h[5])/z};};
  }
  function portraitProjection(){
    if(!portraitLayoutActive)return null;
    if(!portraitMap){
      const width=canvas.width,height=canvas.height;
      const tableTop=height*.365,tableBottom=height*.985;
      const quad=[{x:width*.28,y:tableTop},{x:width*.72,y:tableTop},{x:width*.93,y:tableBottom},{x:width*.07,y:tableBottom}];
      const worldCorners=[arenaPolygon[2],arenaPolygon[1],arenaPolygon[0],arenaPolygon[3]];
      portraitMap={quad,to:quadMap(worldCorners,quad),from:quadMap(quad,worldCorners)};
    }
    return portraitMap;
  }
  window.addEventListener("resize",()=>{configureCanvas();});
  window.addEventListener("orientationchange",()=>setTimeout(configureCanvas,80));
  const seatColors=["#58b5ff","#ff6952","#72d49a","#e5a4f5"];
  function isBot(i){return !online && (campaign?i===1:!settings.local && i>0);}
  function challengeLevelIndex(){return campaign?activeMission:clamp(selectedMission,0,progression.levels.length-1);}
  function nameFor(i){return online?.players?.[i]||((campaign&&i===1)||isBot(i)?progression.levels[challengeLevelIndex()].rival:profile.names[i]);}
  function difficultyProfile(){return progression.levels[challengeLevelIndex()].ai;}
  function colorFor(i){return online?seatColors[i]:(campaign&&i===1)?currentMission().color:profile.colors[i];}
  function skinFor(i){return online?(online.skins?.[i]??0):(isBot(i)?progression.levels[challengeLevelIndex()].botPen:(settings.skins[i]??0));}
  function attributesFor(p){return penConfig.pens[skinFor(p.player)]?.attributes||penConfig.pens[0].attributes;}
  function inverseMass(p){return 1/attributesFor(p).mass;}
  function inverseInertia(p){return inertiaInv/attributesFor(p).mass;}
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
    const positions=n===2?[[0,-2.8],[0,2.8]]:n===3?
      [[0,-3.2],[1.4,0],[-1.4,3.2]]:[[-1.2,-3.5],[1.2,-1.2],[-1.2,1.2],[1.2,3.5]];
    pens=positions.map(([x,y],i)=>makePen(i,V(x,y),portraitLayoutActive?0:i%2?.45:-.45));
    drag=null;settled=0;penTouching=false;
  }
  function updatePauseControls(){
    const active=phase!=="menu"&&phase!=="end";
    $("pauseOverlay").hidden=!paused;
    $("pauseButton").hidden=!active||paused;
    menuButton.hidden=!active||paused;
    $("pauseMenuButton").hidden=!!online;
  }
  function setPaused(value,note=""){
    paused=!!value&&phase!=="menu"&&phase!=="end";
    if(paused)drag=null;
    accumulator=0;last=0;
    $("pauseMessage").textContent=note||(paused?"The game will wait here until you are ready.":"");
    updatePauseControls();
  }
  async function togglePause(note=""){
    if(phase==="menu"||phase==="end"||pauseRequestPending)return;
    const next=!paused;
    if(!online){setPaused(next,note);return;}
    pauseRequestPending=true;setPaused(next,note);
    try{await roomPost(next?"pause":"resume",next?{reason:note}:{});setPaused(next,note);}
    catch(e){setPaused(!next,e.message||"Could not synchronize the pause state.");}
    finally{pauseRequestPending=false;}
  }
  function pauseWhenInactive(){
    if(phase==="menu"||phase==="end"||paused||pauseRequestPending)return;
    void togglePause("Paused because the game is out of view.");
  }
  function setPhase(p) { phase = p; phaseTime = 0; updatePauseControls(); }
  function beginTurn(p) { turn = p; drag = null; setPhase("aim");saveLocalMatch();
    if(!practiceMode&&!online&&!isBot(p))offerReward();
  }

  function showView(view){
    menuView=view;for(const v of ["home","name","mode","campaign","map","brief","custom","quick","result","online"])$(v+"View").hidden=v!==view;
    overlay.hidden=false;setPaused(false);menuButton.hidden=true;setPhase(view==="result"?"end":"menu");
    refreshResume();
    refreshHomeMeta();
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
    setPaused(false);localSession=false;practiceMode=false;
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
    setPaused(false);
    if(localSession){clearSave();localSession=false;}
    recordLocalMatch(won);
    let unlockedPen=null;
    resultWon=won;void persistMatchResult(won);if(campaign&&won){
      profile.progress=Math.max(profile.progress,activeMission+1);
      unlockedPen=progression.levels[activeMission].botPen;
      if(!profile.ownedPens.includes(unlockedPen))profile.ownedPens.push(unlockedPen);
      refreshPenOptions();saveProfile();
    }
    $("resultTag").textContent=campaign?"Campaign":"Start Fight";
    $("resultTitle").textContent=campaign?(won?"Match complete":"Match finished"):nameFor(matchWinner()??0)+" wins";
    $("resultStory").textContent=campaign&&won?currentMission().win+(unlockedPen!==null?" Unlocked: "+penConfig.pens[unlockedPen].name+".":""):reason;
    $("resultScore").textContent=scores.map((s,i)=>nameFor(i)+" "+s).join(" · ");
    const elapsed=Math.max(1,Math.round((Date.now()-matchStartedAt)/1000)),metrics=$("resultMetrics");metrics.replaceChildren();
    [[String(round),"Rounds"],[String(shots),"Flicks"],[String(selfOuts),"Self-outs"],[Math.floor(elapsed/60)+":"+String(elapsed%60).padStart(2,"0"),"Duration"],[String(profile.stats.wins),"Local wins"],[String(profile.stats.bestStreak),"Best streak"]].forEach(([value,label])=>{
      const item=document.createElement("div"),strong=document.createElement("b"),small=document.createElement("span");item.className="result-stat";strong.textContent=value;small.textContent=label;item.append(strong,small);metrics.appendChild(item);
    });
    $("resultAction").textContent=campaign&&won&&activeMission<missions.length-1?"Next mission":"Play again";
    showView("result");
  }
  function startMatch(){
    setPaused(false);localSession=!online&&!practiceMode;setBoardLayout(matchCount());capacity=flickLimit();balance=capacity;matchStartedAt=Date.now();matchResultId=resultId();updateBalance();scores=Array(matchCount()).fill(0);round=1;shots=0;selfOuts=0;placeRound();overlay.hidden=true;menuButton.hidden=false;beginTurn(0);
  }
  function updateBalance(){
    $("pointsBadge").hidden=practiceMode;$("pointsBadge").textContent="Flicks: "+balance+" / "+capacity;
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
    if(!practiceMode&&balance<=0){offerReward();return;}
    if(!practiceMode){balance--;updateBalance();}fire(dir,power,contact);
  }
  function fire(dir,power,contact) {
    shots++;
    const p = pens[turn], impulse = mul(unit(dir),power*attributesFor(p).power),invI=inverseInertia(p);
    p.vel = add(p.vel,impulse);
    p.omega = clamp(p.omega + cross(sub(contact,p.pos),impulse)*invI,-12,12);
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
    const ea=collisionEndpoints(a),eb=collisionEndpoints(b);
    const pair=closestSegments(ea[0],ea[1],eb[0],eb[1]);
    const delta=sub(pair[1],pair[0]),dist=len(delta),contactRadius=collisionRadius(a)+collisionRadius(b);
    const invA=inverseMass(a),invB=inverseMass(b),inertiaA=inverseInertia(a),inertiaB=inverseInertia(b);
    if (dist >= contactRadius) {penTouching=false;return;}
    if(!penTouching)sound("hit");penTouching=true;
    const n=dist>1e-7 ? mul(delta,1/dist) : unit(sub(b.pos,a.pos));
    const point=mul(add(pair[0],pair[1]),.5);
    const ra=sub(point,a.pos), rb=sub(point,b.pos);
    const relative=() => sub(add(b.vel,mul(perp(rb),b.omega)),add(a.vel,mul(perp(ra),a.omega)));
    const vn=dot(relative(),n);
    if (vn<0) {
      const k=invA+invB+cross(ra,n)**2*inertiaA+cross(rb,n)**2*inertiaB;
      const j=-(1+.42)*vn/k, impulse=mul(n,j);
      a.vel=sub(a.vel,mul(impulse,invA)); b.vel=add(b.vel,mul(impulse,invB));
      a.omega-=cross(ra,impulse)*inertiaA; b.omega+=cross(rb,impulse)*inertiaB;
      const tangent=perp(n);
      const kt=invA+invB+cross(ra,tangent)**2*inertiaA+cross(rb,tangent)**2*inertiaB;
      const grip=Math.sqrt(attributesFor(a).grip*attributesFor(b).grip);
      const jt=clamp(-dot(relative(),tangent)/kt,-.12*grip*j,.12*grip*j), friction=mul(tangent,jt);
      a.vel=sub(a.vel,mul(friction,invA)); b.vel=add(b.vel,mul(friction,invB));
      a.omega-=cross(ra,friction)*inertiaA; b.omega+=cross(rb,friction)*inertiaB;
      if (-vn>.45 && simTime-lastHit>.09) {sound("hit"); lastHit=simTime;}
    }
    const correction=mul(n,Math.max(0,contactRadius-dist-.001)*.45);
    a.pos=sub(a.pos,correction); b.pos=add(b.pos,correction);
  }
  function edgeDistance(p,d) {
    return geometry.rayDistanceToPolygon(p,d,arenaPolygon);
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
    const profile=difficultyProfile(),error=profile.error*Math.PI/180;
    const a=Math.atan2(best.y,best.x)+rand(-error,error);
    best=V(Math.cos(a),Math.sin(a));
    const power=Math.min(rand(profile.power[0],profile.power[1]),Math.max(2.5,edgeDistance(origin,best)*1.65*.82));
    fire(best,power,origin);
  }

  function resolvePoint(){
    const survivors=pens.filter(p=>!p.out);
    if(practiceMode){message=!survivors.length||survivors.length===pens.length?"Practice round · try another angle":"Practice round · "+nameFor(survivors[0].player)+" stayed on the desk";setPhase("point");return;}
    if(!survivors.length||survivors.length===pens.length){message="Tie! Replay round";setPhase("point");return;}
    const winner=survivors.some(p=>p.player===turn)?turn:survivors[0].player;
    scores[winner]++;if(pens[0].out)selfOuts++;
    message="OUT! "+nameFor(winner)+" scores";setPhase("point");sound("point");
  }
  function collideObstacle(p,o){
    const e=endpoints(p),polygon=geometry.obstacleWorldPolygon(o,arenaPolygon),radius=collisionRadius(p);
    const invM=inverseMass(p),invI=inverseInertia(p);
    const contact=geometry.closestSegmentPolygon(e[0],e[1],polygon),dist=contact.distance;
    if(dist>=radius)return;
    let n,penetration=radius-dist;
    if(dist>1e-6)n=mul(sub(contact.first,contact.second),1/dist);
    else{
      const center=polygon.reduce((sum,point)=>add(sum,point),V(0,0));
      n=unit(sub(p.pos,mul(center,1/polygon.length)));
      if(len(n)<1e-6)n=unit(perp(sub(e[1],e[0])));
      if(geometry.pointInPolygon(p.pos,polygon))penetration=radius+geometry.pointPolygonBoundaryDistance(p.pos,polygon);
    }
    const arm=sub(contact.first,p.pos),vn=dot(add(p.vel,mul(perp(arm),p.omega)),n);
    if(vn<0){const j=mul(n,-1.45*vn/(invM+cross(arm,n)**2*invI));p.vel=add(p.vel,mul(j,invM));p.omega+=cross(arm,j)*invI;}
    p.pos=add(p.pos,mul(n,penetration*.85));
  }
  function step(dt) {
    if (paused || online || phase==="menu" || phase==="end") return;
    simTime+=dt; phaseTime+=dt;
    if (phase==="aim") {
      if (isBot(turn) && phaseTime>=difficultyProfile().think) aiShot();
      return;
    }
    if (phase==="point") {
      if (phaseTime>=1.8) {
        if(practiceMode){round++;placeRound();beginTurn(0);}
        else if (matchWinner()!==null) {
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
    for(const o of currentObstacles())for(const p of pens)if(!p.out)collideObstacle(p,o);
    for (const p of pens) {
      if (!p.out && !geometry.pointInPolygon(p.pos,arenaPolygon)) {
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
    const rect=canvas.getBoundingClientRect();
    if(portraitLayoutActive){
      const view=portraitProjection(),screen={x:(e.clientX-rect.left)*canvas.width/rect.width,y:(e.clientY-rect.top)*canvas.height/rect.height};
      return view.from(screen);
    }
    const p=geometry.clientToWorld(e.clientX,e.clientY,rect,
      {width:canvas.width,height:canvas.height},classroomConfig.transform,false);
    return V(p.x,p.y);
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
  $("pauseButton").addEventListener("click",()=>togglePause());
  $("resumeButton").addEventListener("click",()=>{if(paused)togglePause();});
  $("pauseMenuButton").addEventListener("click",()=>showMenu());
  if(document.addEventListener)document.addEventListener("visibilitychange",()=>{if(document.hidden)pauseWhenInactive();});
  window.addEventListener("blur",pauseWhenInactive);
  window.addEventListener("keydown",e=>{
    if (e.key==="Escape" && phase!=="menu" && phase!=="end") togglePause();
  });
  menuButton.addEventListener("click",()=>showMenu());


  function rounded(x,y,w,h,r,color) {
    ctx.fillStyle=color; ctx.beginPath(); ctx.roundRect(x,y,w,h,r); ctx.fill();
  }
  function text(s,x,y,size,color,weight=500,align="center") {
    ctx.fillStyle=color; ctx.font=weight+" "+size+"px system-ui, Segoe UI, sans-serif";
    ctx.textAlign=align; ctx.textBaseline="middle"; ctx.fillText(s,x,y);
  }
  function chalkText(s,x,y,size,color,weight=500,align="center") {
    ctx.fillStyle=color;ctx.font=weight+" "+size+"px 'Bradley Hand ITC','Segoe Print',cursive";
    ctx.textAlign=align;ctx.textBaseline="middle";ctx.fillText(s,x,y);
  }
  function drawPortraitDesk(){
    const width=canvas.width,height=canvas.height,room=roomImages[currentClassroom().id],view=portraitProjection();
    ctx.fillStyle="#8e8269";ctx.fillRect(0,0,width,height);
    const wallBottom=height*.445;
    if(room){ctx.drawImage(room,0,0,width,wallBottom);ctx.fillStyle="#0b130f35";ctx.fillRect(0,0,width,wallBottom);}
    else{ctx.fillStyle="#26362a";ctx.fillRect(0,0,width,wallBottom);}
    const horizon=height*.405;
    const floor=ctx.createLinearGradient(0,horizon,0,height);floor.addColorStop(0,"#c8bb9d");floor.addColorStop(.45,"#a49779");floor.addColorStop(1,"#746b58");
    ctx.fillStyle=floor;ctx.fillRect(0,horizon,width,height-horizon);
    ctx.save();ctx.strokeStyle="#514a3b88";ctx.lineWidth=Math.max(1,width*.0025);
    for(let i=0;i<=12;i++){const t=i/12,y=horizon+(height-horizon)*Math.pow(t,1.65);ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(width,y);ctx.stroke();}
    for(let i=-6;i<=6;i++){ctx.beginPath();ctx.moveTo(width*.5,horizon);ctx.lineTo(width*(i+6)/12,height);ctx.stroke();}
    ctx.restore();
    const q=view.quad;
    ctx.save();ctx.beginPath();q.forEach((point,i)=>i?ctx.lineTo(point.x,point.y):ctx.moveTo(point.x,point.y));ctx.closePath();
    ctx.fillStyle="#57331e";ctx.shadowColor="#000b";ctx.shadowBlur=width*.035;ctx.shadowOffsetY=height*.012;ctx.fill();ctx.restore();
    ctx.save();ctx.beginPath();q.forEach((point,i)=>i?ctx.lineTo(point.x,point.y):ctx.moveTo(point.x,point.y));ctx.closePath();ctx.clip();
    const c=mobileTableCanvas||(mobileTableCanvas=document.createElement("canvas"));
    if(tableImage&&c.width!==tableImage.height){c.width=tableImage.height;c.height=tableImage.width;const g=c.getContext("2d");g.translate(0,c.height);g.rotate(-Math.PI/2);g.drawImage(tableImage,0,0);}
    if(tableImage){
      const source=[{x:367,y:0},{x:60,y:120},{x:60,y:1161},{x:367,y:1280}];
      const drawTriangle=(s0,s1,s2,t0,t1,t2)=>{
        const sx1=s1.x-s0.x,sy1=s1.y-s0.y,sx2=s2.x-s0.x,sy2=s2.y-s0.y;
        const tx1=t1.x-t0.x,ty1=t1.y-t0.y,tx2=t2.x-t0.x,ty2=t2.y-t0.y,det=sx1*sy2-sx2*sy1;
        if(Math.abs(det)<1e-8)return;
        const a=(tx1*sy2-tx2*sy1)/det,cx=(sx1*tx2-sx2*tx1)/det,b=(ty1*sy2-ty2*sy1)/det,d=(sx1*ty2-sx2*ty1)/det;
        const e=t0.x-a*s0.x-cx*s0.y,f=t0.y-b*s0.x-d*s0.y;
        ctx.save();ctx.beginPath();ctx.moveTo(t0.x,t0.y);ctx.lineTo(t1.x,t1.y);ctx.lineTo(t2.x,t2.y);ctx.closePath();ctx.clip();ctx.setTransform(a,b,cx,d,e,f);ctx.drawImage(c,0,0);ctx.restore();
      };
      drawTriangle(source[0],source[1],source[2],q[0],q[1],q[2]);drawTriangle(source[0],source[2],source[3],q[0],q[2],q[3]);
    }else{const wood=ctx.createLinearGradient(0,0,width,height);wood.addColorStop(0,"#70421f");wood.addColorStop(.5,"#bb773a");wood.addColorStop(1,"#75421f");ctx.fillStyle=wood;ctx.fillRect(0,0,width,height);}
    ctx.restore();
    ctx.save();ctx.beginPath();q.forEach((point,i)=>i?ctx.lineTo(point.x,point.y):ctx.moveTo(point.x,point.y));ctx.closePath();
    ctx.strokeStyle="#4b260e";ctx.lineWidth=width*.018;ctx.stroke();ctx.strokeStyle="#d78a43";ctx.lineWidth=width*.006;ctx.stroke();ctx.restore();
  }
  function drawDesk() {
    if(portraitLayoutActive){drawPortraitDesk();return;}
    const width=canvas.width,height=canvas.height,room=roomImages[currentClassroom().id];
    ctx.fillStyle="#101a22";ctx.fillRect(0,0,width,height);
    if(room){
      const scale=Math.max(width/room.width,height/room.height);
      const imageWidth=room.width*scale,imageHeight=room.height*scale;
      ctx.drawImage(room,(width-imageWidth)/2,(height-imageHeight)/2,imageWidth,imageHeight);
      ctx.fillStyle="#10191455";ctx.fillRect(0,0,width,height);
    }else{
      const bg=ctx.createRadialGradient(width/2,height*.48,90,width/2,height*.48,760);
      bg.addColorStop(0,"#2a3a42");bg.addColorStop(1,"#0e171f");ctx.fillStyle=bg;ctx.fillRect(0,0,width,height);
    }
    const table=classroomConfig.table;
    ctx.save();ctx.beginPath();
    table.surface.forEach(([u,v],i)=>{
      const x=table.x+u*table.width,y=table.y+v*table.height;
      if(i===0)ctx.moveTo(x,y);else ctx.lineTo(x,y);
    });
    ctx.closePath();ctx.fillStyle="#57331e";ctx.shadowColor="#000b";ctx.shadowBlur=26;ctx.shadowOffsetY=12;ctx.fill();ctx.restore();
    if(tableImage)ctx.drawImage(tableImage,table.x,table.y,table.width,table.height);
    else{
      ctx.save();ctx.beginPath();
      table.surface.forEach(([u,v],i)=>{
        const x=table.x+u*table.width,y=table.y+v*table.height;
        if(i===0)ctx.moveTo(x,y);else ctx.lineTo(x,y);
      });
      ctx.closePath();ctx.fillStyle="#aa6b35";ctx.fill();ctx.restore();
    }
  }
  function drawPen(p,displayScale) {
    const t=p.out ? clamp((simTime-p.outAt)/.55,0,1) : 0;
    if (t>=1) return;
    const transform=classroomConfig.transform;
    const px=transform.centerX+transform.scaleX*p.pos.y;
    const py=transform.centerY-transform.scaleY*p.pos.x;
    const axisX=transform.scaleX*Math.sin(p.angle)*displayScale.x;
    const axisY=-transform.scaleY*Math.cos(p.angle)*displayScale.y;
    const angle=Math.atan2(axisY,axisX);
    const width=160/290*transform.scaleY*1.32/displayScale.x;
    const length=720/290*transform.scaleX*.59/displayScale.y;
    const unitScale=Math.min(displayScale.x,displayScale.y);
    ctx.save();ctx.translate(px,py);
    if (!p.out) {
      ctx.save();ctx.translate(width*.12,length*.018);ctx.rotate(angle);ctx.scale(length*.53,width*.95);
      const shadow=ctx.createRadialGradient(0,0,.2,0,0,1);
      shadow.addColorStop(0,"#1b100c80");shadow.addColorStop(1,"#1b100c00");
      ctx.fillStyle=shadow;ctx.beginPath();ctx.arc(0,0,1,0,Math.PI*2);ctx.fill();ctx.restore();
    }
    ctx.rotate(angle);
    if(p.out){ctx.translate(0,t*t*45/unitScale);ctx.rotate(t*.5);ctx.scale(1-t*.7,1-t*.7);ctx.globalAlpha=1-t;}
    ctx.rotate(Math.PI/2);
    const img=penSprite(skinFor(p.player),colorFor(p.player));
    if (img) ctx.drawImage(img,-width/2,-length/2,width,length);
    ctx.restore();
  }
  const mobileModelRatios=penConfig.pens.map(p=>p.aspectRatio);
  const mobileSpriteFill=penConfig.pens.map(p=>p.spriteVisibleWidth/652);
  function collisionRadius(p){return portraitPhysicsActive()?.77/(mobileModelRatios[skinFor(p.player)]||11)*attributesFor(p).hitbox:R*attributesFor(p).hitbox;}
  function drawPortraitPen(p){
    const t=p.out?clamp((simTime-p.outAt)/.55,0,1):0;if(t>=1)return;
    const view=portraitProjection(),ends=endpoints(p),a=view.to(ends[0]),b=view.to(ends[1]),center=view.to(p.pos),q=view.quad;
    const dx=b.x-a.x,dy=b.y-a.y,depth=clamp((center.y-q[0].y)/(q[3].y-q[0].y),0,1);
    const tableWidth=(q[1].x-q[0].x)*(1-depth)+(q[2].x-q[3].x)*depth,length=tableWidth/4;
    const skin=skinFor(p.player),modelRatio=mobileModelRatios[skin]||11,spriteFill=mobileSpriteFill[skin]||.1;
    const width=length/modelRatio/(spriteFill*4.5),angle=Math.atan2(dy,dx);
    ctx.save();ctx.translate(center.x,center.y);
    if(!p.out){ctx.save();ctx.translate(width*.15,length*.025);ctx.rotate(angle);ctx.fillStyle="#1b100c55";ctx.beginPath();ctx.ellipse(0,0,length*.52,width*1.15,0,0,Math.PI*2);ctx.fill();ctx.restore();}
    ctx.rotate(angle);if(p.out){ctx.translate(0,t*t*length*.3);ctx.rotate(t*.5);ctx.scale(1-t*.7,1-t*.7);ctx.globalAlpha=1-t;}
    ctx.rotate(Math.PI/2);const img=penSprite(skinFor(p.player),colorFor(p.player));if(img)ctx.drawImage(img,-width/2,-length/2,width,length);
    ctx.restore();
  }
  function drawPortraitAim(){
    if(!drag||phase!=="aim")return;
    const pull=sub(drag.start,drag.current),power=clamp(len(pull)/2.1,0,1);if(power<.01)return;
    const dir=unit(pull),origin=pens[turn].pos,range=.95+power*2.65,view=portraitProjection();
    const a=view.to(add(origin,mul(dir,.95))),b=view.to(add(origin,mul(dir,range)));
    ctx.save();ctx.strokeStyle="#7bffe1";ctx.lineWidth=Math.max(2,canvas.width*.005);ctx.lineCap="round";ctx.setLineDash([canvas.width*.012,canvas.width*.01]);
    ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.stroke();ctx.setLineDash([]);ctx.fillStyle="#7bffe1";ctx.beginPath();ctx.arc(b.x,b.y,canvas.width*.012,0,Math.PI*2);ctx.fill();ctx.restore();
  }
  function drawPortraitHud(){
    const width=canvas.width,height=canvas.height,mode=online?"LIVE MATCH":practiceMode?"TRAINING":campaign?"LEVEL "+(activeMission+1):"FRIENDLY MATCH";
    const n=matchCount(),unit=width/720,boardLeft=width*.34,boardWidth=width*.48;
    chalkText(mode+" · ROUND "+round,width*.58,height*.105,24*unit,"#f5eebd",750);
    for(let i=0;i<n;i++){
      const x=boardLeft+(i+.5)*boardWidth/n,status=pens[i]?.out?"OUT · ":"";
      chalkText(nameFor(i).slice(0,n>2?8:13),x,height*.145,n>2?18*unit:22*unit,"#f5eebd",750);
      chalkText(practiceMode?status+(pens[i]?.out?"OUT":"PRACTICE"):status+String(scores[i]??0)+" / 3",x,height*.185,n>2?19*unit:23*unit,colorFor(i),800);
    }
    const status=paused?"Match paused":phase==="moving"?"Pens moving":phase==="point"||phase==="end"?message:nameFor(turn)+"’s turn";
    chalkText(status,width*.58,height*.22,19*unit,"#fff4d3",700);
    chalkText(practiceMode?"Practice · no score or flick limit":"Drag your pen back and release",width/2,height*.975,15*unit,"#fff4d3",650);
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
    const mode=online?"LIVE MATCH":practiceMode?"TRAINING":campaign?"LEVEL "+(activeMission+1):"FRIENDLY MATCH";
    chalkText(mode+" · ROUND "+round,740,164,20,"#f5eebd",750);
    const n=matchCount(),boardLeft=450,boardWidth=580;
    for(let i=0;i<n;i++){
      const x=boardLeft+(i+.5)*boardWidth/n;
      const status=pens[i]?.out?"OUT · ":"";
      chalkText(nameFor(i).slice(0,n>2?10:16),x,218,n>2?18:24,"#f5eebd",750);
      chalkText(practiceMode?status+(pens[i]?.out?"OUT":"PRACTICE"):status+String(scores[i]??0)+" / 3",x,261,n>2?18:24,colorFor(i),800);
    }
    const status=paused?"Match paused":phase==="moving"?"Pens moving":phase==="point"||phase==="end"?message:nameFor(turn)+"’s turn";
    chalkText(status,740,314,19,"#f5eebd",700);
    chalkText(practiceMode?"Practice · no score or flick limit":"Drag your pen back and release",640,704,15,"#fff4d3",600);
  }
  function blockadeScreenPoint(point,view){
    if(view)return view.to(point);
    const transform=classroomConfig.transform;
    return{x:transform.centerX+transform.scaleX*point.y,y:transform.centerY-transform.scaleY*point.x};
  }
  function drawBlockade(obstacle,view){
    const footprint=geometry.obstacleWorldPolygon(obstacle,arenaPolygon).map(point=>blockadeScreenPoint(point,view));
    const lift=Math.max(4,canvas.width*(obstacle.height||.01)),top=footprint.map(point=>({x:point.x,y:point.y-lift}));
    const path=points=>{ctx.beginPath();points.forEach((point,i)=>i?ctx.lineTo(point.x,point.y):ctx.moveTo(point.x,point.y));ctx.closePath();};
    ctx.save();path(footprint);ctx.fillStyle="#51301c";ctx.shadowColor="#130b08b8";ctx.shadowBlur=canvas.width*.01;ctx.shadowOffsetX=canvas.width*.003;ctx.shadowOffsetY=canvas.width*.008;ctx.fill();ctx.restore();
    ctx.save();
    for(let i=0;i<footprint.length;i++){
      const j=(i+1)%footprint.length;
      ctx.beginPath();ctx.moveTo(footprint[i].x,footprint[i].y);ctx.lineTo(footprint[j].x,footprint[j].y);ctx.lineTo(top[j].x,top[j].y);ctx.lineTo(top[i].x,top[i].y);ctx.closePath();
      ctx.fillStyle=obstacle.type==="eraser"?(i%2?"#70472d":"#8c5c39"):(i%2?"#70472d":"#85552f");ctx.fill();
    }
    path(top);
    const gradient=ctx.createLinearGradient(top[0].x,top[0].y,top[Math.floor(top.length/2)].x,top[Math.floor(top.length/2)].y);
    if(obstacle.type==="eraser"){gradient.addColorStop(0,"#efc28a");gradient.addColorStop(.5,"#c99761");gradient.addColorStop(1,"#a97143");}
    else{gradient.addColorStop(0,"#dcb17a");gradient.addColorStop(.5,"#b9824d");gradient.addColorStop(1,"#97633a");}
    ctx.fillStyle=gradient;ctx.fill();ctx.lineWidth=Math.max(1,canvas.width*.0018);ctx.strokeStyle="#55351f";ctx.stroke();
    ctx.beginPath();ctx.moveTo(top[0].x,top[0].y);ctx.lineTo(top[1].x,top[1].y);ctx.strokeStyle="#ffe2ac99";ctx.lineWidth=Math.max(1,canvas.width*.001);ctx.stroke();
    ctx.restore();
  }
  function render(){
    configureCanvas();ctx.save();drawDesk();
    const obstacles=currentObstacles();
    if(portraitLayoutActive){
      const view=portraitProjection();
      for(const obstacle of obstacles)drawBlockade(obstacle,view);
      drawPortraitAim();pens.forEach(drawPortraitPen);drawPortraitHud();
      if(phase==="point"){rounded(canvas.width*.15,canvas.height*.53,canvas.width*.7,64,18,"#14232ded");text(message,canvas.width/2,canvas.height*.53+32,24,"#70dcc6",800);}
    }else{
      for(const obstacle of obstacles)drawBlockade(obstacle,null);
      ctx.save();ctx.translate(classroomConfig.transform.centerX,classroomConfig.transform.centerY);ctx.rotate(-Math.PI/2);ctx.scale(classroomConfig.transform.scaleY,classroomConfig.transform.scaleX);
      drawAim();ctx.restore();
      const rect=canvas.getBoundingClientRect(),displayScale={x:rect.width/canvas.width||1,y:rect.height/canvas.height||1};
      pens.forEach(p=>drawPen(p,displayScale));drawHud();
      if(phase==="point"){rounded(450,520,380,86,18,"#14232ded");text(message,640,563,28,"#70dcc6",800);}
    }
    ctx.restore();
  }
  let last=0,accumulator=0;
  function frame(now){if(!last)last=now;const delta=Math.min(.05,(now-last)/1000);last=now;
    if(document.hidden){accumulator=0;requestAnimationFrame(frame);return;}
    if(!paused){accumulator+=delta;while(accumulator>=DT){step(DT);accumulator-=DT;}}else accumulator=0;
    render();requestAnimationFrame(frame);}
  function showMap(){
    const list=$("missionList");list.replaceChildren();
    missions.forEach((m,i)=>{const b=document.createElement("button");b.className="mission";b.disabled=i>profile.progress;
      b.textContent=(i+1)+". "+m.title+" · "+m.venue;b.addEventListener("click",()=>showBrief(i));list.appendChild(b);});
    showView("map");
  }
  function launchMission(){campaign=true;practiceMode=false;activeMission=selectedMission;settings.local=false;startMatch();}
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
  $("quickButton").addEventListener("click",()=>{settings.local=false;practiceMode=false;selectedMission=Math.min(profile.progress,progression.levels.length-1);setQuickMode(false);showView("quick");});
  $("localButton").addEventListener("click",()=>{settings.local=true;setQuickMode(true);showView("quick");});
  $("campaignButton").addEventListener("click",()=>showView("campaign"));
  function refreshLevelCards(){
    const list=$("levels");if(!list)return;list.replaceChildren();
    const unlocked=Math.min(profile.progress,progression.levels.length-1);
    if(selectedMission>unlocked)selectedMission=unlocked;
    progression.levels.forEach((level,index)=>{
      const button=document.createElement("button"),strong=document.createElement("strong"),small=document.createElement("small");
      button.type="button";button.className="level-card";button.dataset.level=String(index);button.disabled=index>profile.progress;
      button.classList.toggle("active",index===selectedMission);
      strong.textContent="Level "+(index+1)+" · "+level.title;
      small.textContent=level.venue+" · "+level.rival+(index>profile.progress?" · Locked":index<profile.progress?" · Completed":" · Next challenge");
      button.append(strong,small);
      button.addEventListener("click",()=>{if(index>profile.progress)return;selectedMission=index;refreshLevelCards();});
      list.appendChild(button);
    });
    $("levelProgressCopy").textContent=profile.progress>=progression.levels.length?"All six levels unlocked · choose any replay":"Unlocked through Level "+(profile.progress+1)+" of "+progression.levels.length;
  }
  function setQuickMode(local){
    document.querySelectorAll("[data-mode]").forEach(b=>b.classList.toggle("active",(b.dataset.mode==="local")===local));
    $("levels").hidden=local;$("levelLabel").hidden=local;$("levelProgressCopy").hidden=local;$("sessionModes").hidden=local;
    refreshLevelCards();
    if(local){practiceMode=false;document.querySelectorAll("[data-session]").forEach(b=>b.classList.toggle("active",b.dataset.session==="match"));$("trainingHint").hidden=true;}
    $("launchQuick").textContent=practiceMode?"Start training":"Start Fight";
  }
  $("launchQuick").addEventListener("click",()=>{
    settings.count=Number($("playerCount").value)||2;
    if(settings.local){campaign=false;practiceMode=false;}
    else{activeMission=selectedMission;campaign=!practiceMode;}
    startMatch();
  });
  document.querySelectorAll("[data-mode]").forEach(b=>b.addEventListener("click",()=>{
    settings.local=b.dataset.mode==="local";setQuickMode(settings.local);$("guestField").hidden=true;
  }));
  document.querySelectorAll("[data-session]").forEach(b=>b.addEventListener("click",()=>{
    practiceMode=b.dataset.session==="practice";document.querySelectorAll("[data-session]").forEach(x=>x.classList.toggle("active",x===b));
    $("trainingHint").hidden=!practiceMode;$("launchQuick").textContent=practiceMode?"Start training":"Start Fight";if(practiceMode)selectedMission=Math.min(profile.progress,progression.levels.length-1);refreshLevelCards();
  }));
  $("customButton").addEventListener("click",()=>{draft={names:profile.names.slice(),colors:profile.colors.slice(),skins:profile.skins.slice()};editingPlayer=0;showView("custom");fillDraft();});
  function captureDraft(){if(!draft)return;draft.names[editingPlayer]=$("penName").value.trim().slice(0,16)||"Player";
    draft.colors[editingPlayer]=$("penColor").value;const selected=Number($("penModel").value)||0;draft.skins[editingPlayer]=profile.ownedPens.includes(selected)?selected:0;}
  function fillDraft(){
    $("penName").value=draft.names[editingPlayer];$("penColor").value=draft.colors[editingPlayer];$("penModel").value=draft.skins[editingPlayer];
    document.querySelectorAll("[data-player]").forEach(b=>b.classList.toggle("active",Number(b.dataset.player)===editingPlayer));
    drawPreview();
  }
  function refreshPenOptions(){
    const select=$("penModel");if(!select)return;
    const previous=Number(select.value);select.replaceChildren();
    penConfig.pens.forEach((pen,index)=>{
      const option=document.createElement("option");option.value=index;option.disabled=!profile.ownedPens.includes(index);
      option.textContent=pen.name+" · Rank "+pen.strengthRank+"/"+penConfig.pens.length+(option.disabled?" · Locked":"");select.appendChild(option);
    });
    select.value=String(profile.ownedPens.includes(previous)?previous:0);
  }
  function drawPreview(){
    const c=$("preview"),g=c.getContext("2d");g.clearRect(0,0,c.width,c.height);
    const img=penSprite(Number($("penModel").value)||0,$("penColor").value);
    if(img){g.save();g.translate(c.width/2,c.height/2);g.rotate(Math.PI/2);g.drawImage(img,-34,-115,68,230);g.restore();}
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
    const body={name:profile.names[0],profileId:profile.serverId||undefined,layout:portraitLayoutActive?"portrait":"landscape",...(online?{room:online.room,token:online.token}:{}),...extra};
    const r=await fetch("/api/room/"+action,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
    const j=await r.json();if(!r.ok)throw Error(j.error||"Room request failed");return j;
  }
  function disconnectRoom(leave=false){
    closeReward();const old=online;online=null;portraitPhysicsOverride=null;if(roomEvents){roomEvents.close();roomEvents=null;}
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
      online.classroomId=data.classroomId||data.state?.classroomId||"art";online.blockadeVersion=data.blockadeVersion||data.state?.blockadeVersion||1;online.obstacles=Array.isArray(data.obstacles)?data.obstacles:(data.state?.obstacles||[]);online.skins=Array.isArray(data.skins)?data.skins:[];
      if(!data.started){
        $("roomStatus").textContent="Room ID: "+online.room+" · "+data.players.length+"/"+data.capacity+" · "+data.players.join(", ");
        $("lobbyPlayers").replaceChildren();data.players.forEach((name,i)=>{const row=document.createElement("li");row.textContent=name+(i===0?" · Host":"")+(data.ready?.[i]?" · Ready":" · Choosing");$("lobbyPlayers").appendChild(row);});
        $("readyRoom").disabled=!!data.ready?.[online.seat];
        $("startRoom").hidden=online.seat!==0;$("startRoom").disabled=data.players.length!==data.capacity||!data.ready?.every(Boolean);return;
      }
      online.players=data.players;settings.count=data.players.length;setBoardLayout(settings.count);capacity=data.capacityPoints||10;const st=data.state,previous=phase;
      pens=st.pens;scores=st.scores;turn=st.turn;round=st.round;message=st.message;simTime=st.simTime;
      campaign=false;settings.local=true;phase=st.phase;drag=null;portraitPhysicsOverride=!!data.portraitPhysics;
      if(data.paused!==paused&&(!pauseRequestPending||data.paused))setPaused(!!data.paused,data.pauseReason||"");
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
      const r=await roomPost(action,{room:$("roomCode").value.trim().toUpperCase(),count:Number($("roomCount").value)||2,skin:profile.skins[0]});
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
      configureCanvas();
      await ensureResultProfile();
      const assets=window.DESK_ASSETS;
      try{tableImage=await loadImage(classroomConfig.table.image);}catch(_){}
      if(assets.logo)document.querySelectorAll("[data-game-logo]").forEach(img=>{
        img.addEventListener("load",()=>img.closest(".brand-heading").classList.add("brand-ready"),{once:true});
        img.src=assets.logo;
      });
      if(assets.developerPhoto)document.querySelectorAll("[data-developer-photo]").forEach(slot=>{
        const img=document.createElement("img");img.src=assets.developerPhoto;img.alt="Badhan Roy";slot.replaceChildren(img);
      });
      await Promise.all(classroomConfig.levels.map(async level=>{try{roomImages[level.id]=await loadImage(level.image);}catch(_){}}));
      images=await Promise.all(assets.pens.map(p=>loadImage(p.src)));
      refreshPenOptions();
      refreshResume();setTimeout(finishSplash,1500);requestAnimationFrame(frame);
    }catch(e){console.error(e);$("nameError").textContent="Could not load game assets.";}
  }
  init();
})();
