const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'game.js'),'utf8');
const geometrySource=fs.readFileSync(path.join(__dirname,'classroom-geometry.js'),'utf8');
const classroomConfig=JSON.parse(fs.readFileSync(path.join(__dirname,'classroom-config.json'),'utf8'));
const blockadeConfig=require('./blockade-config.cjs');
const penConfig=require('./pen-config.cjs');
const progressionConfig=require('./progression-config.cjs');
const hooks="globalThis.engine={"+
  "start(n=2,portrait=false,roomConfig={}){serverClassroomId=roomConfig.classroomId||'art';serverBlockades=Array.isArray(roomConfig.obstacles)?roomConfig.obstacles:(window.DESK_BLOCKADES.levels.find(level=>level.id===serverClassroomId)?.obstacles||[]);portraitLayoutActive=!!portrait;portraitPhysicsOverride=!!portrait;settings.local=true;settings.count=n;settings.skins=Array.from({length:n},(_,i)=>Number.isInteger(roomConfig.skins?.[i])&&roomConfig.skins[i]>=0&&roomConfig.skins[i]<window.DESK_PEN_CONFIG.pens.length?roomConfig.skins[i]:0);campaign=false;scores=Array(n).fill(0);round=1;shots=0;selfOuts=0;placeRound();beginTurn(0);},"+
  "shoot(i,d,p,c){if(phase!=='aim'||turn!==i)return false;fire(d,p,c);return true;},"+
  "tick(){step(1/120);},"+
  "state(){return{pens,scores,turn,round,phase,message,simTime,shots,selfOuts,classroomId:currentClassroom().id,blockadeVersion:window.DESK_BLOCKADES.version,obstacles:currentObstacles()};}"+
"};";
exports.create=()=>{
  const elements=new Map();
  const el=id=>{if(!elements.has(id))elements.set(id,{hidden:false,style:{},classList:{toggle(){},add(){},remove(){}},addEventListener(){},replaceChildren(){},appendChild(){},getContext(){return{};}});return elements.get(id)};
  const box={document:{getElementById:el,querySelectorAll:()=>[],createElement:()=>el('new')},addEventListener(){},localStorage:{getItem(){return null},setItem(){}},console,Math};
  box.window=box;box.DESK_CLASSROOMS=classroomConfig;box.DESK_BLOCKADES=blockadeConfig.data;box.DESK_PEN_CONFIG=penConfig.data;box.DESK_PROGRESSION=progressionConfig.data;
  vm.runInNewContext(geometrySource,box);
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'campaign.js'),'utf8'),box);
  vm.runInNewContext(source.replace('  init();',hooks),box,{timeout:1000});
  return box.engine;
};