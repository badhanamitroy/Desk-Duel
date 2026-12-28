// Run with: node PenFightBrowser/src/test_logic.cjs
// Exercises the real game loop with a minimal DOM stub, without a browser.
const fs = require("node:fs");
const vm = require("node:vm");
const assert = require("node:assert/strict");
const path = require("node:path");
const source = fs.readFileSync(path.join(__dirname, "game.js"), "utf8");
const geometry = require("./classroom-geometry.js");
const blockadeConfig = require("./blockade-config.cjs");
const penConfig = require("./pen-config.cjs");
const progressionConfig = require("./progression-config.cjs");
const elements = new Map();
function element(id) {
  if (!elements.has(id)) {
    elements.set(id, {
      events: {}, hidden: false, style: {}, children: [], value: "", width:1280, height:720,
      replaceChildren() { this.children=[]; },
      appendChild(child) { this.children.push(child); },
      append(...children) { this.children.push(...children); },
      addEventListener(type, fn) { this.events[type] = fn; },
      getContext() { return {}; },
      getBoundingClientRect() { return {left:0, top:0, width:1280, height:720}; },
      setPointerCapture() {}
    });
  }
  return elements.get(id);
}
const sandbox = {
  document: {getElementById:element, querySelectorAll:()=>[], createElement:()=>({append(){},addEventListener(){}})},
  addEventListener(){}, matchMedia(){return {matches:false}}, localStorage:{getItem:()=>null,setItem(){}}, console, Math
};
sandbox.window=sandbox;
sandbox.DESK_CLASSROOMS=JSON.parse(fs.readFileSync(path.join(__dirname,"classroom-config.json"),"utf8"));
sandbox.DESK_BLOCKADES=blockadeConfig.data;
sandbox.DESK_PEN_CONFIG=penConfig.data;
sandbox.DESK_PROGRESSION=progressionConfig.data;
vm.runInNewContext(fs.readFileSync(path.join(__dirname,"classroom-geometry.js"),"utf8"),sandbox);
vm.runInNewContext(fs.readFileSync(path.join(__dirname,"campaign.js"),"utf8"),sandbox);
const hooks = "globalThis.testGame = {" +
  "startMatch, showMenu, step, fire, collide, placeRound, beginTurn, resolvePoint, showBrief, launchMission," +
  "getProfile:()=>profile, getShots:()=>shots, collideObstacle," +
  "settings, V, getPens:()=>pens, getScores:()=>scores, getPhase:()=>phase," +
  "getTurn:()=>turn, getDrag:()=>drag, getRound:()=>round,getCapacity:()=>capacity,getObstacles:currentObstacles,getArena:()=>arenaPolygon};";
assert(source.includes("  init();"));
vm.runInNewContext(source.replace("  init();", hooks), sandbox);
const g = sandbox.testGame;
g.startMatch();
assert.deepEqual(Array.from(g.getProfile().ownedPens),[0],"new profiles start with the Common Pen only");
assert.deepEqual(Array.from(g.getProfile().skins),[0,0,0,0],"new profiles equip the Common Pen in each local seat");
assert.equal(g.getPhase(), "aim");
assert.equal(g.getCapacity(),10);
const canvas = element("game");
function pointer(x,y) {
  return {clientX:x,clientY:y,pointerId:1,pointerType:"mouse",button:0,preventDefault(){}};
}
canvas.events.pointerdown(pointer(360,514));
assert(g.getDrag());
canvas.events.pointermove(pointer(470,514));
canvas.events.pointerup(pointer(470,514));
assert.equal(g.getPhase(), "moving");
assert(g.getPens()[0].vel.y < 0);
for (let i=0;i<1800 && g.getPhase()==="moving";i++) g.step(1/120);
assert.notEqual(g.getPhase(), "moving");
g.settings.local=true;
g.startMatch();
const [a,b]=g.getPens();
a.pos=g.V(-.1,0); a.angle=Math.PI/2; a.vel=g.V(2,0);
b.pos=g.V(.1,0); b.angle=Math.PI/2; b.vel=g.V(0,0);
g.collide(a,b);
assert(b.vel.x > 0, "collision transfers momentum");
for (let n=0;n<3;n++) {
  g.getPens()[1].pos=g.V(3.2,0);
  g.fire(g.V(1,0),1,g.getPens()[0].pos);
  for (let i=0;i<80 && g.getPhase()==="moving";i++) g.step(1/120);
  assert.equal(g.getPhase(),"point");
  assert.equal(g.getScores()[0],n+1);
  for (let i=0;i<230;i++) g.step(1/120);
}
assert.equal(g.getPhase(),"end");
g.showMenu();
assert.equal(g.getPhase(),"menu");
g.settings.local=false;
g.startMatch();
g.beginTurn(1);
for (let i=0;i<150;i++) g.step(1/120);
assert.equal(g.getPhase(),"moving", "Level 1 bot takes its configured turn");
g.showMenu(); g.showBrief(0); g.launchMission();
for (let round=1;round<=3;round++) {
  g.getPens()[1].out=true; g.resolvePoint();
  for (let i=0;i<230;i++) g.step(1/120);
  if (round<3) assert.equal(g.getRound(),round+1);
}
assert.equal(g.getPhase(),"end");
assert.equal(g.getProfile().progress,1,"campaign unlocks next mission");
assert(g.getProfile().ownedPens.includes(progressionConfig.data.levels[0].botPen),"campaign victory unlocks the progressive rival pen");
g.showMenu(); g.showBrief(1); g.launchMission();
g.getPens()[1].out=true;g.resolvePoint();
for (let i=0;i<230;i++) g.step(1/120);
assert.equal(g.getPhase(),"aim","a round win does not end the match");
assert.equal(g.getProfile().progress,1,"unfinished match does not unlock a mission");
g.getProfile().progress=3;g.showMenu();g.showBrief(3);g.launchMission();
const obstacle=g.getObstacles()[0],obstaclePolygon=geometry.obstacleWorldPolygon(obstacle,g.getArena());
const obstacleCenter=obstaclePolygon.reduce((sum,p)=>g.V(sum.x+p.x/obstaclePolygon.length,sum.y+p.y/obstaclePolygon.length),g.V(0,0));
const obstaclePen={pos:g.V(obstacleCenter.x+.2,obstacleCenter.y),angle:0,vel:g.V(-1,0),omega:0};
g.collideObstacle(obstaclePen,obstacle);
assert(obstaclePen.vel.x>0,"reference eraser rebounds a pen through the shared polygon collision shape");
g.getProfile().progress=4;g.showMenu();g.showBrief(4);g.launchMission();
const rail=g.getObstacles().find(item=>item.type==="barrier"),railPolygon=geometry.obstacleWorldPolygon(rail,g.getArena());
const railCenter=railPolygon.reduce((sum,p)=>g.V(sum.x+p.x/railPolygon.length,sum.y+p.y/railPolygon.length),g.V(0,0));
const railPen={pos:g.V(railCenter.x+.2,railCenter.y),angle:0,vel:g.V(-1,0),omega:0};
g.collideObstacle(railPen,rail);
assert(railPen.vel.x>0,"reference wooden rail rebounds a pen with its polygon collision shape");
g.showMenu();g.startMatch();
g.getPens()[0].out=true;g.getPens()[1].out=true;g.resolvePoint();
assert.equal(g.getScores()[0]+g.getScores()[1],0,"double fall is a tie");
for (let i=0;i<230;i++) g.step(1/120);
assert.equal(g.getRound(),1,"tie replays the round");
g.showMenu();g.startMatch();
for (const [i,winner] of [0,1,0,1,0].entries()) {
  g.getPens()[1-winner].out=true;g.resolvePoint();
  for (let j=0;j<230;j++) g.step(1/120);
  if (i<4) assert.equal(g.getPhase(),"aim","fewer than three points keeps the match alive");
}
assert.equal(g.getPhase(),"end");
assert.equal(g.getScores()[0],3);
assert.equal(g.getScores()[1],2);
g.showMenu();g.settings.count=4;g.settings.local=false;g.startMatch();
assert.equal(g.getPens().length,4);
assert.equal(g.getScores().length,4);
g.beginTurn(2);for(let i=0;i<110;i++)g.step(1/120);
assert.equal(g.getPhase(),"moving","each bot can take a turn");
g.showMenu();g.settings.count=4;g.settings.local=true;g.startMatch();g.beginTurn(2);
g.fire(g.V(0,1),.8,g.getPens()[2].pos);
for(let i=0;i<500&&g.getPhase()==="moving";i++)g.step(1/120);
assert.equal(g.getTurn(),3,"turns advance through all four seats");
g.showMenu();g.getProfile().progress=5;g.showBrief(5);g.launchMission();
assert.equal(g.getCapacity(),15,"final campaign mission has 15 flicks");
g.getProfile().progress=0;
console.log("Passed: controls, collisions, AI, scoring, campaign, obstacles and ties.");
