const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const config=require("./progression-config.cjs");
const pens=require("./pen-config.cjs").data;
const template=fs.readFileSync(path.join(__dirname,"index.template.html"),"utf8");
const game=fs.readFileSync(path.join(__dirname,"game.js"),"utf8");
assert.equal(config.validate(),true);
assert.equal(config.data.levels.length,6);
assert.deepEqual(config.data.levels.map(x=>x.index),[0,1,2,3,4,5]);
assert.deepEqual(config.data.levels.map(x=>x.classroomId),["english","geography","art","maths","biology","physics"]);
assert.deepEqual(config.data.levels.map(x=>x.botPen),[2,4,1,5,3,6],"bot pens follow the supplied strength order from Glossy through Mecha");
assert.deepEqual(config.data.levels.map(x=>pens.pens[x.botPen].unlock.mission),[1,2,3,4,5,6],"each rival defeat unlocks that rival pen");
for(let i=1;i<config.data.levels.length;i++){
  const previous=config.data.levels[i-1],level=config.data.levels[i],a=previous.ai,b=level.ai;
  assert.ok(b.error<a.error,"aim becomes more accurate");
  assert.ok(b.think<a.think,"bot reacts faster");
  assert.ok(b.power[0]>=a.power[0]&&b.power[1]>=a.power[1],"bot power range rises");
  assert.ok(pens.pens[level.botPen].strengthRank>pens.pens[previous.botPen].strengthRank,"bot pen strength rank rises");
}
assert.doesNotMatch(template,/<button[^>]*data-level="(?:easy|medium|hard)"/i,"the old three-tier level selector is gone");
assert.match(game,/button\.disabled=index>profile\.progress/,"locked level buttons follow stored progression");
assert.match(game,/index>profile\.progress\)return/,"locked level selection is rejected");
assert.match(game,/const oldLevel=\{easy:0,medium:2,hard:5\}/,"saved old difficulty selection maps into the six-level system");
console.log("Passed: six sequential levels, rising AI profiles, bot pen ranks and locked level selection.");