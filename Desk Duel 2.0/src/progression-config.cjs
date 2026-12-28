const fs=require("node:fs");
const path=require("node:path");
const data=require("./progression-config.json");
const penConfig=require("./pen-config.cjs").data;
const classroom=require("./classroom-config.json");
function validate(){
  if(data.version!==1||!Array.isArray(data.levels)||data.levels.length!==6)throw new Error("Progression config must define six levels.");
  if(data.strengthOrder.join(",")!==penConfig.pens.slice().sort((a,b)=>a.strengthRank-b.strengthRank).map(p=>p.id).join(","))throw new Error("Progression strength order must match pen ranks.");
  const classrooms=new Set(classroom.levels.map(level=>level.id));
  data.levels.forEach((level,index)=>{
    if(level.index!==index||!level.id||!level.title||!level.rival)throw new Error("Level ids must be complete and sequential.");
    if(!classrooms.has(level.classroomId))throw new Error("Unknown classroom for "+level.title+".");
    if(!Number.isInteger(level.botPen)||!penConfig.pens[level.botPen])throw new Error("Invalid bot pen for "+level.title+".");
    if(penConfig.pens[level.botPen].unlock?.type!=="campaign-win"||penConfig.pens[level.botPen].unlock.mission!==index+1)throw new Error("Defeating "+level.rival+" must unlock that rival's pen.");
    if(!Number.isFinite(level.ai?.error)||level.ai.error<=0||!Number.isFinite(level.ai?.think)||level.ai.think<=0||!Array.isArray(level.ai?.power)||level.ai.power.length!==2||level.ai.power.some(n=>!Number.isFinite(n)||n<=0)||level.ai.power[0]>=level.ai.power[1])throw new Error("Invalid bot profile for "+level.title+".");
    if(index){
      const previous=data.levels[index-1],before=previous.ai,now=level.ai;
      if(now.error>=before.error||now.think>=before.think||now.power[0]<before.power[0]||now.power[1]<before.power[1])throw new Error("Bot challenge must rise at every level.");
      if(penConfig.pens[level.botPen].strengthRank<=penConfig.pens[previous.botPen].strengthRank)throw new Error("Bot pen ranks must rise at every level.");
    }
    for(const file of [penConfig.pens[level.botPen].spriteFile])if(!fs.statSync(path.join(__dirname,file)).isFile())throw new Error("Missing bot pen asset.");
  });
  return true;
}
validate();
module.exports={data,validate};