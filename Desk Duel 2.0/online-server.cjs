const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {create}=require('./src/online-engine.cjs');
const blockadeConfig=require('./src/blockade-config.cjs');
const penConfig=require('./src/pen-config.cjs');
const defaultRoomClassroom='art';
const rooms=new Map(), root=__dirname;
const transport=require('./src/socket-transport.cjs');
const platformProxy=require('./src/platform-proxy.cjs');
const {database}=require('./src/database.cjs');
const token=()=>crypto.randomBytes(24).toString('hex');
const validProfileId=value=>typeof value==='string'&&/^[a-f0-9]{64}$/i.test(value);
const send=(res,status,obj)=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(obj));};
const snapshot=r=>({type:'state',state:r.engine.state(),players:r.players.map(p=>p.name),skins:r.players.map(p=>p.skin),points:r.players.map(p=>p.points),ready:r.players.map(p=>!!p.ready),started:r.started,portraitPhysics:!!r.portraitPhysics,paused:!!r.paused,pauseReason:r.pauseReason||'',capacity:r.capacity,capacityPoints:10,classroomId:r.classroomId,blockadeVersion:r.blockadeVersion,obstacles:r.obstacles});
function broadcast(r){transport.publish(r,snapshot(r));const msg='data: '+JSON.stringify(snapshot(r))+'\n\n';for(const p of r.players)for(const s of p.streams)s.write(msg);}
function profile(d){return {name:String(d.name||'Player').replace(/[\x00-\x1f]/g,'').trim().slice(0,16)||'Player'};}
function replyRoom(res,r,i){send(res,200,{room:r.id,token:r.players[i].token,seat:i});}
function player(d){const skin=Number.isInteger(d.skin)&&d.skin>=0&&d.skin<penConfig.data.pens.length?d.skin:0;return {...profile(d),profileId:d.profileId||'',skin,portrait:d.layout==='portrait',token:token(),streams:new Set(),points:10,reward:null};}
async function roomPlayer(d){if(d.profileId&&!validProfileId(d.profileId))throw new Error('Invalid player profile');if(d.profileId&&!await database.ensureProfile(d.profileId,d.name))throw new Error('Player profile not found');return player(d);}
async function persistOnlineResults(r){
 const state=r.engine.state();if(state.phase!=='end'||r.resultsSaved||r.savingResults||Date.now()<(r.nextSaveAttemptAt||0))return;
 r.savingResults=true;
 try{
  const scores=state.scores.map(value=>Number.isInteger(value)?value:0),highest=Math.max(...scores),winners=scores.map((value,index)=>value===highest?index:-1).filter(index=>index>=0);
  const durationSeconds=Math.max(0,Math.min(604800,Math.floor((Date.now()-(r.startedAt||Date.now()))/1000)));
  await Promise.all(r.players.map((entry,index)=>entry.profileId?database.saveResult({
    resultId:'room-'+r.id+'-match-'+(r.matchNumber||1)+'-seat-'+index,profileId:entry.profileId,mode:'online',levelIndex:null,ownerIndex:index,
    names:r.players.map(item=>item.name),scores,outcome:winners.length!==1?'draw':winners[0]===index?'win':'loss',
    rounds:Math.max(1,Math.min(100,state.round||1)),shots:Math.max(0,Math.min(10000,state.shots||0)),selfOuts:Math.max(0,Math.min(10000,state.selfOuts||0)),durationSeconds
  },{verified:true}):Promise.resolve()));
  r.resultsSaved=true;
 }catch(error){r.nextSaveAttemptAt=Date.now()+5000;console.error('Could not persist online match results:',error.message);}
 finally{r.savingResults=false;}
}
const server=http.createServer((req,res)=>{handle(req,res).catch(()=>{
 if(!res.headersSent)send(res,400,{error:'Invalid request'});else res.destroy();
});});
async function handle(req,res){
 await database.ready;
 const url=new URL(req.url,'http://localhost');
 if(req.method==='GET'&&url.pathname==='/health')return send(res,200,{ok:true,storage:database.dialect});
 if(req.method==='POST'&&['/api/results/profile','/api/results/save','/api/results/list'].includes(url.pathname)){
   if(req.headers.origin&&new URL(req.headers.origin).host!==req.headers.host)return send(res,403,{error:'Invalid origin'});
   let raw='';for await(const chunk of req){raw+=chunk;if(raw.length>16384)return send(res,413,{error:'Too large'});}
   let d;try{d=JSON.parse(raw)}catch{return send(res,400,{error:'Invalid JSON'});}
   if(!d||typeof d!=='object'||Array.isArray(d))return send(res,400,{error:'Invalid request'});
   if(url.pathname==='/api/results/profile'){
     if(d.profileId&&!validProfileId(d.profileId))return send(res,400,{error:'Invalid profile id'});
     const saved=await database.ensureProfile(d.profileId||null,d.name);
     if(!saved)return send(res,404,{error:'Profile not found'});
     return send(res,200,{profile:{profileId:saved.profile_id,name:saved.display_name,progress:saved.progress}});
   }
   if(url.pathname==='/api/results/save'){
     const saved=await database.saveResult(d);
     return send(res,200,{ok:true,...saved,verified:false});
   }
   const history=await database.listResults(d.profileId,d.limit);
   return history?send(res,200,history):send(res,404,{error:'Profile not found'});
 }
 if(req.method==='GET'&&url.pathname==='/platform/sdk.js'){
   const script=fs.readFileSync(path.join(root,'platform.js'));
   res.writeHead(200,{'Content-Type':'text/javascript; charset=utf-8','Cache-Control':'no-cache'});return res.end(script);
 }
 if(url.pathname.startsWith('/platform/'))return platformProxy(req,res,url);
 if(req.method==='GET'&&url.pathname==='/api/events'){
   const r=rooms.get(url.searchParams.get('room')),p=r?.players.find(p=>p.token===url.searchParams.get('token'));
   if(!p)return send(res,403,{error:'Invalid room session'});
   res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-cache, no-transform','Connection':'keep-alive','X-Accel-Buffering':'no'});
   p.streams.add(res);broadcast(r);
   const heartbeat=setInterval(()=>res.write(': heartbeat\n\n'),15000);
   req.on('close',()=>{clearInterval(heartbeat);p.streams.delete(res);});return;
 }
 if(req.method==='POST'&&url.pathname.startsWith('/api/room/')){
   if(req.headers.origin&&new URL(req.headers.origin).host!==req.headers.host)return send(res,403,{error:'Invalid origin'});
   let raw='';for await(const chunk of req){raw+=chunk;if(raw.length>4096){return send(res,413,{error:'Too large'});}}
   let d;try{d=JSON.parse(raw)}catch{return send(res,400,{error:'Invalid JSON'});}
   if(!d||typeof d!=='object'||Array.isArray(d))return send(res,400,{error:'Invalid request'});
   const action=url.pathname.split('/').pop();
   if(action==='create'){
     if(rooms.size>=500)return send(res,503,{error:'Room limit reached'});
     let id;do{id=crypto.randomBytes(4).toString('hex').toUpperCase();}while(rooms.has(id));
     const count=d.count??2;
     if(![2,3,4].includes(count))return send(res,400,{error:'Choose 2 to 4 players'});
     const classroomId=defaultRoomClassroom,obstacles=blockadeConfig.forLevel(classroomId);const r={id,capacity:count,players:[await roomPlayer(d)],engine:create(),classroomId,blockadeVersion:blockadeConfig.data.version,obstacles,started:false,portraitPhysics:false,paused:false,pauseReason:'',startedAt:0,matchNumber:1,resultsSaved:false,savingResults:false,nextSaveAttemptAt:0,touched:Date.now()};rooms.set(id,r);return replyRoom(res,r,0);
   }
   const r=rooms.get(String(d.room||'').toUpperCase());
   if(!r)return send(res,404,{error:'Room not found'});
   r.touched=Date.now();
   if(action==='join'){
     if(r.players.length>=r.capacity)return send(res,409,{error:'Room is full'});
     r.players.push(await roomPlayer(d));replyRoom(res,r,r.players.length-1);broadcast(r);return;
   }
   const i=r.players.findIndex(p=>p.token===d.token);
   if(i<0)return send(res,403,{error:'Invalid room session'});
   if(action==='reconnect'){r.touched=Date.now();return replyRoom(res,r,i);}
   if(action==='leave'){
     if(r.engine.state().phase==='end'&&!r.resultsSaved){await persistOnlineResults(r);if(!r.resultsSaved)return send(res,503,{error:'Match result is not saved yet. Please retry.'});}
     transport.publish(r,{type:'closed'});transport.close(r);for(const p of r.players)for(const s of p.streams){s.write('data: '+JSON.stringify({type:'closed'})+'\n\n');s.end();}rooms.delete(r.id);return send(res,200,{ok:true});
   }
   if(action==='ready'){
     if(r.started)return send(res,409,{error:'Match already started'});
     r.players[i].portrait=d.layout==='portrait';r.players[i].ready=true;
     broadcast(r);return send(res,200,{ok:true});
   }
   if(action==='start'){
     if(i!==0)return send(res,403,{error:'Only the room host can start the match'});
     if(r.started)return send(res,409,{error:'Match already started'});
     if(r.players.length!==r.capacity||!r.players.every(p=>p.ready))return send(res,409,{error:'All players must be ready before the host starts'});
     r.portraitPhysics=r.players.some(p=>p.portrait);r.engine.start(r.capacity,r.portraitPhysics,{classroomId:r.classroomId,obstacles:r.obstacles,skins:r.players.map(p=>p.skin)});r.startedAt=Date.now();r.resultsSaved=false;r.savingResults=false;r.nextSaveAttemptAt=0;r.started=true;r.paused=false;r.pauseReason='';r.players.forEach(p=>p.ready=false);broadcast(r);return send(res,200,{ok:true});
   }
   if(action==='pause'||action==='resume'){
     if(!r.started||r.engine.state().phase==='end')return send(res,409,{error:'Match cannot be paused right now'});
     r.paused=action==='pause';r.pauseReason=r.paused?String(d.reason||'').slice(0,100):'';broadcast(r);return send(res,200,{ok:true,paused:r.paused});
   }
   if(action==='rematch'){
     if(r.engine.state().phase!=='end')return send(res,409,{error:'Match has not ended'});
     if(!r.resultsSaved){await persistOnlineResults(r);if(!r.resultsSaved)return send(res,503,{error:'Match result is not saved yet. Please retry.'});}
     r.players[i].portrait=d.layout==='portrait';r.players[i].ready=true;
     if(r.players.every(p=>p.ready)){r.portraitPhysics=r.players.some(p=>p.portrait);r.engine.start(r.capacity,r.portraitPhysics,{classroomId:r.classroomId,obstacles:r.obstacles,skins:r.players.map(p=>p.skin)});r.startedAt=Date.now();r.matchNumber=(r.matchNumber||1)+1;r.resultsSaved=false;r.savingResults=false;r.nextSaveAttemptAt=0;r.players.forEach(p=>{p.ready=false;p.points=10;p.reward=null;});broadcast(r);}
     return send(res,200,{ok:true});
   }
   if(action==='reward-start'){
     const p=r.players[i];if(p.points>=4)return send(res,409,{error:'Reward unavailable'});
     p.reward={id:token(),ready:Date.now()+8000,expires:Date.now()+120000};
     return send(res,200,{id:p.reward.id,duration:8});
   }
   if(action==='reward-claim'){
     const p=r.players[i],a=p.reward;
     if(!a||a.id!==d.id||Date.now()<a.ready||Date.now()>a.expires||p.points>=4)return send(res,409,{error:'Reward not ready'});
     p.points=Math.min(10,p.points+5);p.reward=null;broadcast(r);return send(res,200,{points:p.points});
   }
   if(action==='shot'){
     const {x,y,power,cx,cy}=d;
     if(![x,y,power,cx,cy].every(Number.isFinite)||power<.76||power>9.5||Math.abs(Math.hypot(x,y)-1)>.01)return send(res,400,{error:'Invalid shot'});
     if(r.players[i].points<=0)return send(res,409,{error:'No flicker points left'});
     const pen=r.engine.state().pens[i];
     if(!r.started||r.paused||!pen||Math.hypot(cx-pen.pos.x,cy-pen.pos.y)>1.5||!r.engine.shoot(i,{x,y},power,{x:cx,y:cy}))return send(res,409,{error:r.paused?'Match is paused':'Not your turn'});
     r.players[i].points--;broadcast(r);return send(res,200,{ok:true});
   }
   return send(res,404,{error:'Unknown action'});
 }
 if(req.method==='GET'&&(url.pathname.startsWith('/assets/')||url.pathname.startsWith('/sprites/'))){
   let relative;try{relative=decodeURIComponent(url.pathname.slice(url.pathname.startsWith('/assets/')?8:9));}catch{return send(res,400,{error:'Invalid asset path'});}
   const base=path.resolve(root,url.pathname.startsWith('/assets/')?'src/assets':'src/sprites');
   const target=path.resolve(base,relative);
   if(!relative||target!==base&&!target.startsWith(base+path.sep))return send(res,404,{error:'Not found'});
   let stat;try{stat=fs.statSync(target);}catch{return send(res,404,{error:'Not found'});}
   if(!stat.isFile())return send(res,404,{error:'Not found'});
   const type=({'.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp','.ico':'image/x-icon','.mp3':'audio/mpeg','.glb':'model/gltf-binary'})[path.extname(target).toLowerCase()]||'application/octet-stream';
   res.writeHead(200,{'Content-Type':type,'Cache-Control':'public, max-age=86400'});return res.end(fs.readFileSync(target));
 }
 const icons={'/favicon.ico':['Logo and icon/favicon.ico','image/x-icon'],'/apple-touch-icon.png':['Logo and icon/apple-touch-icon.png','image/png']};
 if(req.method==='GET'&&Object.hasOwn(icons,url.pathname)){
   const [file,type]=icons[url.pathname];res.writeHead(200,{'Content-Type':type,'Cache-Control':'public, max-age=86400'});
   return res.end(fs.readFileSync(path.join(root,'src','assets',file)));
 }
 if(req.method==='GET'&&(url.pathname==='/'||url.pathname==='/DeskDuel.html')){
   const html=fs.readFileSync(path.join(root,'dist','DeskDuel.html'),'utf8');res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});res.end(html);return;
 }
 send(res,404,{error:'Not found'});
}
setInterval(()=>{
 for(const [id,r] of rooms){
   if(Date.now()-r.touched>30*60*1000){transport.publish(r,{type:'closed'});transport.close(r);for(const p of r.players)for(const s of p.streams)s.end();rooms.delete(id);continue;}
   if(!r.started||r.paused)continue;
   const phase=r.engine.state().phase;
   if(phase==='end'){void persistOnlineResults(r);continue;}
   for(let n=0;n<6;n++)r.engine.tick();
   if(phase==='moving'||phase==='point')broadcast(r);
 }
},50).unref();
transport.attach(server,rooms,snapshot);
async function startServer(){try{await database.ready;server.listen(Number(process.env.PORT)||10000,'0.0.0.0',()=>console.log('Desk Duel listening with '+database.dialect+' storage'));}catch(error){console.error('Desk Duel could not start:',error.message);process.exitCode=1;}}
if(require.main===module)void startServer();
module.exports={server,rooms,database,persistOnlineResults};
