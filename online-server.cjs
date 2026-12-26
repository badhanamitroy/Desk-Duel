const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {create}=require('./src/online-engine.cjs');
const rooms=new Map(), root=__dirname;
const transport=require('./src/socket-transport.cjs');
const token=()=>crypto.randomBytes(24).toString('hex');
const send=(res,status,obj)=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(obj));};
const snapshot=r=>({type:'state',state:r.engine.state(),players:r.players.map(p=>p.name),points:r.players.map(p=>p.points),ready:r.players.map(p=>!!p.ready),started:r.started,capacity:r.capacity,capacityPoints:10});
function broadcast(r){transport.publish(r,snapshot(r));const msg='data: '+JSON.stringify(snapshot(r))+'\n\n';for(const p of r.players)for(const s of p.streams)s.write(msg);}
function profile(d){return {name:String(d.name||'Player').replace(/[\x00-\x1f]/g,'').trim().slice(0,16)||'Player'};}
function replyRoom(res,r,i){send(res,200,{room:r.id,token:r.players[i].token,seat:i});}
function player(d){return {...profile(d),token:token(),streams:new Set(),points:10,reward:null};}
const server=http.createServer((req,res)=>{handle(req,res).catch(()=>{
 if(!res.headersSent)send(res,400,{error:'Invalid request'});else res.destroy();
});});
async function handle(req,res){
 const url=new URL(req.url,'http://localhost');
 if(req.method==='GET'&&url.pathname==='/health')return send(res,200,{ok:true});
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
     const r={id,capacity:count,players:[player(d)],engine:create(),started:false,touched:Date.now()};rooms.set(id,r);return replyRoom(res,r,0);
   }
   const r=rooms.get(String(d.room||'').toUpperCase());
   if(!r)return send(res,404,{error:'Room not found'});
   r.touched=Date.now();
   if(action==='join'){
     if(r.players.length>=r.capacity)return send(res,409,{error:'Room is full'});
     r.players.push(player(d));replyRoom(res,r,r.players.length-1);broadcast(r);return;
   }
   const i=r.players.findIndex(p=>p.token===d.token);
   if(i<0)return send(res,403,{error:'Invalid room session'});
   if(action==='reconnect'){r.touched=Date.now();return replyRoom(res,r,i);}
   if(action==='leave'){transport.publish(r,{type:'closed'});transport.close(r);for(const p of r.players)for(const s of p.streams){s.write('data: '+JSON.stringify({type:'closed'})+'\n\n');s.end();}rooms.delete(r.id);return send(res,200,{ok:true});}
   if(action==='ready'){
     if(r.started)return send(res,409,{error:'Match already started'});
     r.players[i].ready=true;
     broadcast(r);return send(res,200,{ok:true});
   }
   if(action==='start'){
     if(i!==0)return send(res,403,{error:'Only the room host can start the match'});
     if(r.started)return send(res,409,{error:'Match already started'});
     if(r.players.length!==r.capacity||!r.players.every(p=>p.ready))return send(res,409,{error:'All players must be ready before the host starts'});
     r.engine.start(r.capacity);r.started=true;r.players.forEach(p=>p.ready=false);broadcast(r);return send(res,200,{ok:true});
   }
   if(action==='rematch'){
     if(r.engine.state().phase!=='end')return send(res,409,{error:'Match has not ended'});
     r.players[i].ready=true;
     if(r.players.every(p=>p.ready)){r.engine.start(r.capacity);r.players.forEach(p=>{p.ready=false;p.points=10;p.reward=null;});broadcast(r);}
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
     if(!r.started||!pen||Math.hypot(cx-pen.pos.x,cy-pen.pos.y)>1.5||!r.engine.shoot(i,{x,y},power,{x:cx,y:cy}))return send(res,409,{error:'Not your turn'});
     r.players[i].points--;broadcast(r);return send(res,200,{ok:true});
   }
   return send(res,404,{error:'Unknown action'});
 }
 const icons={'/favicon.ico':['favicon.ico','image/x-icon'],'/apple-touch-icon.png':['apple-touch-icon.png','image/png']};
 if(req.method==='GET'&&Object.hasOwn(icons,url.pathname)){
   const [file,type]=icons[url.pathname];res.writeHead(200,{'Content-Type':type,'Cache-Control':'public, max-age=86400'});
   return res.end(fs.readFileSync(path.join(root,'src','assets',file)));
 }
 if(req.method==='GET'&&(url.pathname==='/'||url.pathname==='/DeskDuel.html')){
   const html=fs.readFileSync(path.join(root,'DeskDuel.html'),'utf8');res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});res.end(html);return;
 }
 send(res,404,{error:'Not found'});
}
setInterval(()=>{
 for(const [id,r] of rooms){
   if(Date.now()-r.touched>30*60*1000){transport.publish(r,{type:'closed'});transport.close(r);for(const p of r.players)for(const s of p.streams)s.end();rooms.delete(id);continue;}
   if(!r.started)continue;
   const phase=r.engine.state().phase;
   if(phase==='end')continue;
   for(let n=0;n<6;n++)r.engine.tick();
   if(phase==='moving'||phase==='point')broadcast(r);
 }
},50).unref();
transport.attach(server,rooms,snapshot);
if(require.main===module)server.listen(Number(process.env.PORT)||10000,'0.0.0.0',()=>console.log('Desk Duel listening'));
module.exports={server,rooms};
