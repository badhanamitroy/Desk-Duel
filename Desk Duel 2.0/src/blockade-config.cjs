const data = require("./blockade-config.json");
const classroom = require("./classroom-config.json");
const geometry = require("./classroom-geometry.js");

function validate() {
  if (!Number.isInteger(data.version) || data.version < 1) throw new Error("Blockade config needs a positive version.");
  if (!Array.isArray(data.levels) || data.levels.length !== classroom.levels.length) throw new Error("Blockade levels must match classroom levels.");
  for (let i=0;i<data.levels.length;i++) {
    const level=data.levels[i], expected=classroom.levels[i];
    if (level.id!==expected.id || !Array.isArray(level.obstacles)) throw new Error("Blockade level order or id does not match classroom config.");
    const seen=new Set();
    for (const obstacle of level.obstacles) {
      if (!obstacle || typeof obstacle.id!=="string" || seen.has(obstacle.id)) throw new Error("Blockade ids must be unique within a level.");
      if (!["eraser","barrier"].includes(obstacle.type)) throw new Error("Unknown blockade type: "+obstacle.type);
      for (const key of ["u","v","width","depth","height"]) if (!Number.isFinite(obstacle[key])) throw new Error("Blockade "+obstacle.id+" has invalid "+key+".");
      if (obstacle.u<0 || obstacle.u>1 || obstacle.v<0 || obstacle.v>1 || obstacle.width<=0 || obstacle.depth<=0 || obstacle.height<=0) throw new Error("Blockade "+obstacle.id+" has invalid position or dimensions.");
      const points=geometry.obstacleUVPolygon(obstacle);
      if (points.some(p=>p.u< -1e-9 || p.u>1+1e-9 || p.v< -1e-9 || p.v>1+1e-9)) throw new Error("Blockade "+obstacle.id+" extends outside the playable table.");
      seen.add(obstacle.id);
    }
  }
  return true;
}
function forLevel(id) {
  const level=data.levels.find(item=>item.id===id);
  if (!level) throw new Error("Unknown blockade level: "+id);
  return level.obstacles;
}
validate();
module.exports={data,forLevel,validate};