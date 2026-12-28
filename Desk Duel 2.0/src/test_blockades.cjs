const assert=require('node:assert/strict');
const classroom=require('./classroom-config.json');
const blockade=require('./blockade-config.cjs');
const geometry=require('./classroom-geometry.js');

assert.equal(blockade.validate(),true);
assert.deepEqual(blockade.data.levels.map(level=>level.id),classroom.levels.map(level=>level.id));
assert.deepEqual(blockade.data.levels.map(level=>level.obstacles.length),[0,0,0,1,5,7]);
for(const level of blockade.data.levels){
  const arena=geometry.tableWorldPolygon(classroom.table,classroom.transform);
  for(const obstacle of level.obstacles){
    const polygon=geometry.obstacleWorldPolygon(obstacle,arena);
    assert.ok(polygon.length>=4,level.id+' blockade has a collision polygon');
    assert.ok(polygon.every(point=>geometry.pointInPolygon(point,arena)),level.id+' blockade remains on the table');
    assert.ok(obstacle.height>0,level.id+' blockade has visible depth');
  }
}
const biology=blockade.forLevel('biology');
assert.equal(biology.filter(o=>o.type==='eraser').length,1,'Level 5 has its center eraser');
assert.equal(biology.filter(o=>o.type==='barrier').length,4,'Level 5 has two L-shaped corner barriers');
const physics=blockade.forLevel('physics');
assert.equal(physics.filter(o=>o.type==='eraser').length,3,'Level 6 has three erasers');
assert.equal(physics.filter(o=>o.type==='barrier').length,4,'Level 6 keeps both corner barriers');
const box=[{x:-1,y:-.5},{x:1,y:-.5},{x:1,y:.5},{x:-1,y:.5}];
assert.equal(geometry.closestSegmentPolygon({x:-2,y:0},{x:2,y:0},box).distance,0,'a crossing pen segment hits the blockade');
assert.ok(geometry.closestSegmentPolygon({x:-2,y:1},{x:2,y:1},box).distance>.49,'a clear segment does not hit the blockade');
console.log('Passed: six fixed reference layouts, table bounds and polygon collision geometry.');
