const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
// Run the same simulation functions used by the browser in an isolated room context.
const source=fs.readFileSync(path.join(__dirname,'game.js'),'utf8');
const hooks=`globalThis.engine={
  start(n=2){ settings.local=true;settings.count=n; campaign=false; scores=Array(n).fill(0);round=1;shots=0;selfOuts=0;
    placeRound();beginTurn(0); },
  shoot(i,d,p,c){if(phase!=='aim'||turn!==i)return false; fire(d,p,c);return true;},
  tick(){step(1/120);},
  state(){return {pens, scores,turn,round,phase,message,simTime};}
};`;
exports.create=()=>{
 const elements=new Map();
 const el=id=>{if(!elements.has(id))elements.set(id,{hidden:false,style:{},classList:{toggle(){},add(){},remove(){}},addEventListener(){},replaceChildren(){},appendChild(){},getContext(){return {};}});return elements.get(id)};
 const box={document:{getElementById:el,querySelectorAll:()=>[],createElement:()=>el('new')},
 window:{DESK_MISSIONS:[],addEventListener(){}},localStorage:{getItem(){return null},setItem(){}},console,Math};
 vm.runInNewContext(fs.readFileSync(path.join(__dirname,'campaign.js'),'utf8'),box);
 vm.runInNewContext(source.replace('  init();',hooks),box,{timeout:1000});
 return box.engine;
};
