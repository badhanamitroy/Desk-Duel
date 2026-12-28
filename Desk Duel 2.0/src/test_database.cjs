const assert=require("node:assert/strict");
const fs=require("node:fs");
const os=require("node:os");
const path=require("node:path");
const {createDatabase}=require("./database.cjs");
(async()=>{
  const directory=fs.mkdtempSync(path.join(os.tmpdir(),"desk-duel-db-"));
  const database=createDatabase({sqlitePath:path.join(directory,"results.sqlite3"),production:false});
  try{
    await database.ready;
    assert.equal(database.dialect,"sqlite");
    const profile=await database.ensureProfile(null,"Test Player");
    assert.match(profile.profile_id,/^[a-f0-9]{64}$/);
    assert.equal(profile.display_name,"Test Player");
    const result={profileId:profile.profile_id,resultId:"test-result-0001",mode:"campaign",levelIndex:0,ownerIndex:0,
      names:["Test Player","Nila"],scores:[3,1],outcome:"win",rounds:4,shots:8,selfOuts:0,durationSeconds:37};
    assert.deepEqual(await database.saveResult(result),{stored:true,resultId:result.resultId});
    assert.deepEqual(await database.saveResult(result),{stored:false,resultId:result.resultId},"retry is idempotent");
    const online={...result,resultId:"test-online-0001",mode:"online",levelIndex:null,outcome:"loss"};
    assert.deepEqual(await database.saveResult(online,{verified:true}),{stored:true,resultId:online.resultId});
    const history=await database.listResults(profile.profile_id,20);
    assert.equal(history.results.length,2);
    const campaignResult=history.results.find(item=>item.id===result.resultId);
    assert.equal(campaignResult.mode,"campaign");
    assert.equal(campaignResult.levelIndex,0);
    assert.equal(history.results.find(item=>item.id===result.resultId).verified,false,"client-reported results are explicitly unverified");
    assert.equal(history.results.find(item=>item.id===online.resultId).verified,true,"server-verified online results remain marked verified");
    assert.deepEqual(Array.from(history.results.find(item=>item.id===result.resultId).scores),[3,1]);
    assert.equal(await database.listResults("not-a-profile"),null);
    await assert.rejects(database.saveResult({...result,resultId:"bad",scores:[4,0]}),/Invalid result id|Invalid match score/);
    assert.equal(await database.ensureProfile(profile.profile_id,"Renamed Player").then(x=>x.display_name),"Renamed Player");
    console.log("Passed: SQLite profile, match result, history, ownership and idempotency.");
  }finally{
    await database.close();
    fs.rmSync(directory,{recursive:true,force:true});
  }
})().catch(error=>{console.error(error);process.exitCode=1;});