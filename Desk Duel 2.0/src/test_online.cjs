const assert=require('node:assert/strict');
const http=require('node:http'),crypto=require('node:crypto'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const testDbDir=fs.mkdtempSync(path.join(os.tmpdir(),'desk-duel-http-db-'));
process.env.DESK_DUEL_DB_PATH=path.join(testDbDir,'results.sqlite3');
const {server,rooms,database,persistOnlineResults}=require('../online-server.cjs');
const blockadeConfig=require('./blockade-config.cjs');
const {create:createEngine}=require('./online-engine.cjs');
(async()=>{
 const mathEngine=createEngine(),mathObstacles=blockadeConfig.forLevel('maths');mathEngine.start(2,false,{classroomId:'maths',obstacles:mathObstacles});
 assert.equal(mathEngine.state().classroomId,'maths');assert.deepEqual(mathEngine.state().obstacles,mathObstacles);assert.equal(mathEngine.state().blockadeVersion,blockadeConfig.data.version);
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const base='http://127.0.0.1:'+server.address().port;
 const post=async(action,data)=>{const r=await fetch(base+'/api/room/'+action,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});return [r.status,await r.json()];};
 const postResult=async(action,data)=>{const r=await fetch(base+'/api/results/'+action,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});return [r.status,await r.json()];};
 try{
  const [profileStatus,profileReply]=await postResult('profile',{name:'Online Host'});assert.equal(profileStatus,200);assert.match(profileReply.profile.profileId,/^[a-f0-9]{64}$/);
  const [rivalStatus,rivalReply]=await postResult('profile',{name:'Online Rival'});assert.equal(rivalStatus,200);
  const [storedStatus,storedReply]=await postResult('save',{profileId:profileReply.profile.profileId,resultId:'http-result-0001',mode:'solo',levelIndex:null,ownerIndex:0,names:['Online Host','Bot'],scores:[3,1],outcome:'win',rounds:4,shots:9,selfOuts:0,durationSeconds:42});assert.equal(storedStatus,200);assert.equal(storedReply.verified,false);
  const [historyStatus,history]=await postResult('list',{profileId:profileReply.profile.profileId});assert.equal(historyStatus,200);assert.equal(history.results.length,1);assert.equal(history.results[0].verified,false);
  const trustedRoom={id:'TEST0001',matchNumber:1,startedAt:Date.now()-2500,players:[{name:'Online Host',profileId:profileReply.profile.profileId},{name:'Online Rival',profileId:rivalReply.profile.profileId}],engine:{state:()=>({phase:'end',scores:[3,1],round:4,shots:8,selfOuts:0})},resultsSaved:false,savingResults:false};
  await persistOnlineResults(trustedRoom);assert.equal(trustedRoom.resultsSaved,true);
  const trustedHistory=await database.listResults(profileReply.profile.profileId);const verifiedResult=trustedHistory.results.find(item=>item.mode==='online');assert.ok(verifiedResult);assert.equal(verifiedResult.verified,true);assert.equal(verifiedResult.outcome,'win');
  const sdk=await fetch(base+'/platform/sdk.js');assert.equal(sdk.status,200);
  const sdkSource=await sdk.text();assert.match(sdkSource,/location\.origin \+ '\/platform'/);assert.doesNotMatch(sdkSource,/:8082/);
  const savedPlatformBase=process.env.CLASSROOM_PLATFORM_API_BASE_URL;
  delete process.env.CLASSROOM_PLATFORM_API_BASE_URL;
  const disabledPlatform=await fetch(base+'/platform/api/ads?game=desk-duel');
  assert.equal(disabledPlatform.status,503);
  assert.match((await disabledPlatform.json()).error,/not configured/i);
  const platformUpstream=http.createServer((req,res)=>{res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify({path:req.url}));});
  await new Promise(r=>platformUpstream.listen(0,'127.0.0.1',r));
  process.env.CLASSROOM_PLATFORM_API_BASE_URL='http://127.0.0.1:'+platformUpstream.address().port;
  const proxiedPlatform=await fetch(base+'/platform/api/ads?game=desk-duel');
  assert.equal(proxiedPlatform.status,200);assert.deepEqual(await proxiedPlatform.json(),{path:'/api/ads?game=desk-duel'});
  await new Promise(r=>platformUpstream.close(r));
  if(savedPlatformBase===undefined)delete process.env.CLASSROOM_PLATFORM_API_BASE_URL;else process.env.CLASSROOM_PLATFORM_API_BASE_URL=savedPlatformBase;
  const icon=await fetch(base+'/favicon.ico');assert.equal(icon.status,200);
  const classroomImage=await fetch(base+'/assets/backgrounds/English%20Classroom.png');
  assert.equal(classroomImage.status,200);
  assert.equal(classroomImage.headers.get('content-type'),'image/png');
  assert.equal((await fetch(base+'/assets/..%2Fpackage.json')).status,404);
  assert.match(icon.headers.get('content-type'),/image\/x-icon/);
  const touch=await fetch(base+'/apple-touch-icon.png');assert.equal(touch.status,200);
  const page=await (await fetch(base+'/')).text();
  assert.match(page,/rel="icon" type="image\/png"/);assert.ok(page.includes('data-game-logo'));
  let [s,a]=await post('create',{name:'Alpha',skin:2});assert.equal(s,200);
  let [t,b]=await post('join',{room:a.room,name:'Beta',skin:3});assert.equal(t,200);assert.equal(b.seat,1);
  assert.equal((await post('join',{room:a.room,name:'Third'}))[0],409);
  const socket=await new Promise((resolve,reject)=>{
   const req=http.request(base+'/api/socket?room='+a.room+'&token='+a.token,{headers:{
    Connection:'Upgrade',Upgrade:'websocket',Origin:base,'Sec-WebSocket-Version':'13',
    'Sec-WebSocket-Key':crypto.randomBytes(16).toString('base64')
   }});
   req.on('upgrade',(res,s,head)=>resolve(s));req.on('error',reject);req.on('response',r=>reject(Error('Upgrade failed '+r.statusCode)));req.end();
  });
  socket.on('error',()=>{});
  assert.equal((await post('ready',{room:a.room,token:a.token}))[0],200);
  assert.equal((await post('ready',{room:a.room,token:b.token}))[0],200);
  assert.equal((await post('start',{room:a.room,token:a.token}))[0],200);
  const liveRoom=rooms.get(a.room);assert.deepEqual(liveRoom.players.map(p=>p.skin),[2,3]);assert.equal(liveRoom.classroomId,'art');assert.equal(liveRoom.blockadeVersion,blockadeConfig.data.version);assert.deepEqual(liveRoom.obstacles,blockadeConfig.forLevel('art'));assert.deepEqual(liveRoom.engine.state().obstacles,liveRoom.obstacles);
  const shot={room:a.room,token:b.token,x:0,y:-1,power:5,cx:0,cy:2.8};
  assert.equal((await post('shot',shot))[0],409);
  Object.assign(shot,{token:a.token,cx:0,cy:-2.8});
  assert.equal((await post('shot',shot))[0],200);
  assert.equal((await post('shot',shot))[0],409);
  const stream=await fetch(base+'/api/events?room='+a.room+'&token='+b.token);
  assert.equal(stream.status,200);
  const reader=stream.body.getReader();const chunk=await reader.read();
  const snapshotText=new TextDecoder().decode(chunk.value);assert.match(snapshotText,/Alpha/);assert.ok(snapshotText.includes('"skins":[2,3]'));assert.ok(snapshotText.includes('"classroomId":"art"'));assert.ok(snapshotText.includes('"blockadeVersion":1'));await reader.cancel();
  assert.equal((await post('leave',{room:a.room,token:a.token}))[0],200);
  assert.equal(rooms.size,0);socket.destroy();
  const [,four]=await post('create',{name:'One',count:4});
  const seats=[four];
  for(const name of ['Two','Three','Four']){
    const [status,seat]=await post('join',{room:four.room,name});
    assert.equal(status,200);seats.push(seat);
  }
  assert.equal((await post('join',{room:four.room,name:'Five'}))[0],409);
  for(const seat of seats)assert.equal((await post('ready',{room:four.room,token:seat.token}))[0],200);
  assert.equal((await post('start',{room:four.room,token:four.token}))[0],200);
  assert.equal(rooms.get(four.room).engine.state().pens.length,4);
  assert.equal(rooms.get(four.room).engine.state().scores.length,4);
  await post('leave',{room:four.room,token:four.token});
  console.log('Passed: result profiles/history, verified online results, create, join, capacity, turn validation, WebSocket, events and leave.');
 }finally{
   server.closeAllConnections();await new Promise(resolve=>server.close(resolve));await database.close();fs.rmSync(testDbDir,{recursive:true,force:true});
 }
})().catch(e=>{console.error(e);process.exitCode=1;});
