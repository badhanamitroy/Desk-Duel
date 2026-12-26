const assert=require('node:assert/strict');
const http=require('node:http'),crypto=require('node:crypto');
const {server,rooms}=require('../online-server.cjs');
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const base='http://127.0.0.1:'+server.address().port;
 const post=async(action,data)=>{const r=await fetch(base+'/api/room/'+action,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});return [r.status,await r.json()];};
 try{
  const icon=await fetch(base+'/favicon.ico');assert.equal(icon.status,200);
  assert.match(icon.headers.get('content-type'),/image\/x-icon/);
  const touch=await fetch(base+'/apple-touch-icon.png');assert.equal(touch.status,200);
  const page=await (await fetch(base+'/')).text();
  assert.match(page,/rel="icon" type="image\/png"/);assert.ok(page.includes('data-game-logo'));
  let [s,a]=await post('create',{name:'Alpha'});assert.equal(s,200);
  let [t,b]=await post('join',{room:a.room,name:'Beta'});assert.equal(t,200);assert.equal(b.seat,1);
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
  const shot={room:a.room,token:b.token,x:0,y:-1,power:5,cx:0,cy:-2.8};
  assert.equal((await post('shot',shot))[0],409);
  Object.assign(shot,{token:a.token,cx:0,cy:2.8});
  assert.equal((await post('shot',shot))[0],200);
  assert.equal((await post('shot',shot))[0],409);
  const stream=await fetch(base+'/api/events?room='+a.room+'&token='+b.token);
  assert.equal(stream.status,200);
  const reader=stream.body.getReader();const chunk=await reader.read();
  assert.match(new TextDecoder().decode(chunk.value),/Alpha/);await reader.cancel();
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
  console.log('Passed: create, join, capacity, turn validation, WebSocket, events and leave.');
 }finally{server.closeAllConnections();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
