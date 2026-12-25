const crypto=require('node:crypto');
// Server-to-client WebSocket transport. Game commands use authenticated HTTP POSTs.
function frame(op,data=Buffer.alloc(0)){
 data=Buffer.isBuffer(data)?data:Buffer.from(data);
 const n=data.length,head=Buffer.alloc(n<126?2:n<65536?4:10);head[0]=0x80|op;
 if(n<126)head[1]=n;else if(n<65536){head[1]=126;head.writeUInt16BE(n,2);}
 else{head[1]=127;head.writeBigUInt64BE(BigInt(n),2);}
 return Buffer.concat([head,data]);
}
exports.attach=(server,rooms,snapshot)=>{
 server.on('upgrade',(req,socket,head)=>{
  let url;try{url=new URL(req.url,'http://localhost');}catch{socket.destroy();return;}
  const r=rooms.get(url.searchParams.get('room')),p=r?.players.find(p=>p.token===url.searchParams.get('token'));
  const key=req.headers['sec-websocket-key'];
  let originOK=false;try{originOK=!!req.headers.origin&&new URL(req.headers.origin).host===req.headers.host;}catch{}
  if(url.pathname!=='/api/socket'||!p||!originOK||req.headers['sec-websocket-version']!=='13'||typeof key!=='string'||Buffer.from(key,'base64').length!==16){
   socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');return;
  }
  const accept=crypto.createHash('sha1').update(key+'258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
  socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: '+accept+'\r\n\r\n');
  p.sockets??=new Set();p.sockets.add(socket);
  socket.write(frame(1,JSON.stringify(snapshot(r))));
  let buf=Buffer.alloc(0);
  function receive(chunk){
   buf=Buffer.concat([buf,chunk]);if(buf.length>4096){socket.destroy();return;}
   while(buf.length>=2){
    const op=buf[0]&15,n=buf[1]&127;
    if(!(buf[0]&128)||(buf[0]&112)||!(buf[1]&128)||n>125||![8,9,10].includes(op)){socket.destroy();return;}
    if(buf.length<6+n)return;
    const mask=buf.subarray(2,6),payload=Buffer.from(buf.subarray(6,6+n));
    for(let i=0;i<n;i++)payload[i]^=mask[i%4];buf=buf.subarray(6+n);
    if(op===8){socket.end(frame(8,payload));return;}
    if(op===9)socket.write(frame(10,payload));
   }
  }
  socket.on('data',receive);socket.on('error',()=>socket.destroy());
  socket.on('close',()=>p.sockets.delete(socket));if(head.length)receive(head);
 });
};
exports.publish=(r,data)=>{const msg=frame(1,JSON.stringify(data));for(const p of r.players)for(const s of p.sockets||[])if(!s.destroyed&&s.writableLength<65536)s.write(msg);};
exports.close=r=>{for(const p of r.players)for(const s of p.sockets||[])s.end(frame(8,Buffer.from([3,232])));};
