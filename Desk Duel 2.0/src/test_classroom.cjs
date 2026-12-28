const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const config = require("./classroom-config.json");
const geometry = require("./classroom-geometry.js");

const polygon = geometry.tableWorldPolygon(config.table,config.transform);
assert.equal(polygon.length, 4, "table boundary has four corners");
for (const p of [{x:0,y:-2.8},{x:0,y:2.8},{x:-1.6,y:-2.5},{x:1.6,y:2.5}]) {
  assert.equal(geometry.pointInPolygon(p, polygon), true, "all existing start positions are on the table");
}
assert.equal(geometry.pointInPolygon({x:2.9,y:-3.8}, polygon), false, "upper bevel is not rectangular");
assert.equal(geometry.pointInPolygon({x:3.2,y:0}, polygon), false, "right side is outside the table");
assert.equal(geometry.pointInPolygon({x:3.0,y:0}, polygon), false, "upper table edge stays trapezoidal");
assert.equal(geometry.pointInPolygon(polygon[0], polygon), true, "the visible edge is playable");

const edge = geometry.rayDistanceToPolygon({x:0,y:0},{x:1,y:0},polygon);
assert.ok(Number.isFinite(edge) && edge > 2.6 && edge < 3.2, "AI edge distance follows the table polygon");

const smallRect = {left:0,top:0,width:640,height:360};
const largeRect = {left:0,top:0,width:1280,height:720};
const viewport = {width:1280,height:720};
const smallCenter = geometry.clientToWorld(320,180,smallRect,viewport,config.transform);
const largeCenter = geometry.clientToWorld(640,360,largeRect,viewport,config.transform);
const expectedCenter = geometry.screenToWorld(640,360,config.transform);
assert.deepEqual(smallCenter,expectedCenter,"scaled landscape canvas center maps consistently to world space");
assert.deepEqual(largeCenter,smallCenter,"responsive scale preserves pointer mapping");
const portraitRect = {left:0,top:0,width:360,height:640};
const portraitCenter = geometry.clientToWorld(180,320,portraitRect,viewport,config.transform,true);
assert.deepEqual(portraitCenter,smallCenter,"rotated portrait stage preserves pointer mapping");
assert.equal(config.levels.length,6,"six classroom backgrounds are configured");
for (const level of config.levels) assert.equal(fs.statSync(path.join(__dirname,"assets",level.file)).isFile(),true,level.title+" asset exists");
assert.equal(fs.statSync(path.join(__dirname,"assets",config.table.file)).isFile(),true,"supplied table asset exists");
assert.deepEqual(config.levels.map(level=>level.title),[
  "English Classroom","Geography Classroom","Art Classroom",
  "Math Classroom","Biology Labroom","Physics Labroom"
]);
console.log("Passed: six classroom assets, trapezoid geometry, edge distance and responsive pointer mapping.");