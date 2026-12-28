const fs=require("node:fs");
const path=require("node:path");
const data=require("./pen-config.json");
function validate(){
  if(data.version!==1||!Array.isArray(data.pens)||data.pens.length!==7)throw new Error("Pen config must define seven pens.");
  const ids=new Set();
  data.pens.forEach((pen,index)=>{
    if(pen.index!==index||typeof pen.id!=="string"||ids.has(pen.id))throw new Error("Pen ids and indices must be unique and ordered.");
    if(!Number.isFinite(pen.aspectRatio)||pen.aspectRatio<=0||!Array.isArray(pen.modelBounds)||pen.modelBounds.length!==3||pen.modelBounds.some(n=>!Number.isFinite(n)||n<=0))throw new Error("Invalid model geometry for "+pen.name+".");
    if(!Number.isFinite(pen.spriteVisibleWidth)||pen.spriteVisibleWidth<=0)throw new Error("Invalid sprite width for "+pen.name+".");
    for(const key of ["power","mass","grip","hitbox"])if(!Number.isFinite(pen.attributes?.[key])||pen.attributes[key]<=0)throw new Error("Invalid "+key+" attribute for "+pen.name+".");
    for(const file of [pen.modelFile,pen.spriteFile])if(!fs.statSync(path.join(__dirname,file)).isFile())throw new Error("Missing asset for "+pen.name+": "+file);
    ids.add(pen.id);
  });
  if(data.pens[0].id!=="common"||data.pens[0].unlock?.type!=="starter")throw new Error("The Common Pen must be the starter pen.");
  const ranks=data.pens.map(pen=>pen.strengthRank);
  if(ranks.some(rank=>!Number.isInteger(rank)||rank<1||rank>data.pens.length)||new Set(ranks).size!==data.pens.length)throw new Error("Pen strength ranks must be complete and unique.");
  return true;
}
validate();
module.exports={data,validate};