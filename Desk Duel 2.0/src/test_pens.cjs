const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const config=require("./pen-config.cjs");
const game=fs.readFileSync(path.join(__dirname,"game.js"),"utf8");
const build=fs.readFileSync(path.join(__dirname,"build.cjs"),"utf8");
assert.equal(config.validate(),true);
assert.equal(config.data.pens.length,7);
assert.equal(config.data.pens[0].id,"common");
for(const pen of config.data.pens){
  assert.ok(fs.statSync(path.join(__dirname,pen.modelFile)).isFile(),pen.name+" model exists");
  assert.ok(fs.statSync(path.join(__dirname,pen.spriteFile)).isFile(),pen.name+" sprite exists");
  assert.deepEqual(pen.attributes,{power:1,mass:1,grip:1,hitbox:1},"unmeasured pen rankings stay neutral");
  assert.ok(pen.modelBounds.every(value=>value>0));
  assert.ok(pen.aspectRatio>0&&pen.spriteVisibleWidth>0);
}
assert.match(game,/const width=160\/290\*transform\.scaleY\*1\.32\/displayScale\.x/,"desktop pen width stays fixed");
assert.match(game,/const length=720\/290\*transform\.scaleX\*\.59\/displayScale\.y/,"desktop pen length is reduced independently");
assert.match(game,/g\.drawImage\(img,-34,-115,68,230\)/,"workshop preview matches the shorter desktop pen");
assert.match(build,/window\.DESK_PEN_CONFIG=/,"generated page includes the shared pen config");
console.log("Passed: seven 3D pen records, assets, neutral physics, and desktop pen proportions.");