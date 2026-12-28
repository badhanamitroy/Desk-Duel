const fs=require("node:fs");
const path=require("node:path");
const crypto=require("node:crypto");
const validId=value=>typeof value==="string"&&/^[a-f0-9]{64}$/i.test(value);
const safeName=value=>String(value||"Player").replace(/[\x00-\x1f]/g,"").trim().slice(0,16)||"Player";
const safeListName=value=>String(value||"Player").replace(/[\x00-\x1f]/g,"").trim().slice(0,32)||"Player";

function createDatabase(options={}){
  const databaseUrl=options.databaseUrl??process.env.DATABASE_URL??"";
  const production=options.production??process.env.NODE_ENV==="production";
  const sqlitePath=options.sqlitePath||process.env.DESK_DUEL_DB_PATH||path.join(__dirname,"..",".deskduel","desk-duel.sqlite3");
  let sqlite=null,pool=null,dialect=databaseUrl?"postgres":"sqlite";
  const ready=initialize();
  async function initialize(){
    if(dialect==="postgres"){
      const {Pool}=require("pg");
      const ssl=process.env.DATABASE_SSL==="require"?{rejectUnauthorized:false}:undefined;
      pool=new Pool({connectionString:databaseUrl,ssl,max:5,idleTimeoutMillis:30000});
      const schema=[
        "CREATE TABLE IF NOT EXISTS players(profile_id TEXT PRIMARY KEY,display_name TEXT NOT NULL,progress INTEGER NOT NULL DEFAULT 0 CHECK(progress BETWEEN 0 AND 6),created_at BIGINT NOT NULL,updated_at BIGINT NOT NULL)",
        "CREATE TABLE IF NOT EXISTS match_results(result_id TEXT PRIMARY KEY,profile_id TEXT NOT NULL REFERENCES players(profile_id),mode TEXT NOT NULL CHECK(mode IN ('campaign','solo','local','online')),level_index INTEGER CHECK(level_index BETWEEN 0 AND 5),owner_index INTEGER NOT NULL CHECK(owner_index BETWEEN 0 AND 3),names_json TEXT NOT NULL,scores_json TEXT NOT NULL,outcome TEXT NOT NULL CHECK(outcome IN ('win','loss','draw')),rounds INTEGER NOT NULL CHECK(rounds BETWEEN 1 AND 100),shots INTEGER NOT NULL CHECK(shots BETWEEN 0 AND 10000),self_outs INTEGER NOT NULL CHECK(self_outs BETWEEN 0 AND 10000),duration_seconds INTEGER NOT NULL CHECK(duration_seconds BETWEEN 0 AND 604800),verified BOOLEAN NOT NULL DEFAULT FALSE,created_at BIGINT NOT NULL)",
        "CREATE INDEX IF NOT EXISTS match_results_profile_created ON match_results(profile_id,created_at DESC)"
      ];
      for(const statement of schema)await pool.query(statement);
      return;
    }
    if(production)throw new Error("DATABASE_URL is required in production; local SQLite files are not persistent on Render Free.");
    fs.mkdirSync(path.dirname(sqlitePath),{recursive:true});
    const {DatabaseSync}=require("node:sqlite");
    sqlite=new DatabaseSync(sqlitePath);
    sqlite.exec("PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL;");
    const schema=[
      "CREATE TABLE IF NOT EXISTS players(profile_id TEXT PRIMARY KEY,display_name TEXT NOT NULL,progress INTEGER NOT NULL DEFAULT 0 CHECK(progress BETWEEN 0 AND 6),created_at INTEGER NOT NULL,updated_at INTEGER NOT NULL)",
      "CREATE TABLE IF NOT EXISTS match_results(result_id TEXT PRIMARY KEY,profile_id TEXT NOT NULL REFERENCES players(profile_id),mode TEXT NOT NULL CHECK(mode IN ('campaign','solo','local','online')),level_index INTEGER CHECK(level_index BETWEEN 0 AND 5),owner_index INTEGER NOT NULL CHECK(owner_index BETWEEN 0 AND 3),names_json TEXT NOT NULL,scores_json TEXT NOT NULL,outcome TEXT NOT NULL CHECK(outcome IN ('win','loss','draw')),rounds INTEGER NOT NULL CHECK(rounds BETWEEN 1 AND 100),shots INTEGER NOT NULL CHECK(shots BETWEEN 0 AND 10000),self_outs INTEGER NOT NULL CHECK(self_outs BETWEEN 0 AND 10000),duration_seconds INTEGER NOT NULL CHECK(duration_seconds BETWEEN 0 AND 604800),verified INTEGER NOT NULL DEFAULT 0,created_at INTEGER NOT NULL)",
      "CREATE INDEX IF NOT EXISTS match_results_profile_created ON match_results(profile_id,created_at DESC)"
    ];
    for(const statement of schema)sqlite.exec(statement);
  }

  async function ensureProfile(profileId,name){
    await ready;const displayName=safeName(name),now=Date.now();
    if(profileId){
      if(!validId(profileId))return null;
      if(dialect==="postgres"){
        const updated=await pool.query("UPDATE players SET display_name=$1,updated_at=$2 WHERE profile_id=$3 RETURNING profile_id,display_name,progress,created_at,updated_at",[displayName,now,profileId]);
        return updated.rows[0]||null;
      }
      const result=sqlite.prepare("UPDATE players SET display_name=?,updated_at=? WHERE profile_id=?").run(displayName,now,profileId);
      if(!result.changes)return null;
      return sqlite.prepare("SELECT profile_id,display_name,progress,created_at,updated_at FROM players WHERE profile_id=?").get(profileId);
    }
    const id=crypto.randomBytes(32).toString("hex");
    if(dialect==="postgres"){
      const inserted=await pool.query("INSERT INTO players(profile_id,display_name,created_at,updated_at) VALUES($1,$2,$3,$3) RETURNING profile_id,display_name,progress,created_at,updated_at",[id,displayName,now]);
      return inserted.rows[0];
    }
    sqlite.prepare("INSERT INTO players(profile_id,display_name,created_at,updated_at) VALUES(?,?,?,?)").run(id,displayName,now,now);
    return sqlite.prepare("SELECT profile_id,display_name,progress,created_at,updated_at FROM players WHERE profile_id=?").get(id);
  }

  async function saveResult(input,{verified=false}={}){
    await ready;
    if(!input||!validId(input.profileId))throw new Error("Invalid result profile.");
    const resultId=String(input.resultId||"");
    if(!/^[A-Za-z0-9-]{8,96}$/.test(resultId))throw new Error("Invalid result id.");
    const mode=["campaign","solo","local","online"].includes(input.mode)?input.mode:null;
    if(!mode)throw new Error("Invalid match mode.");
    const names=Array.isArray(input.names)?input.names.map(safeListName):[];
    const scores=Array.isArray(input.scores)?input.scores:[];
    if(names.length<2||names.length>4||scores.length!==names.length||scores.some(score=>!Number.isInteger(score)||score<0||score>3))throw new Error("Invalid match score.");
    if(!Number.isInteger(input.ownerIndex)||input.ownerIndex<0||input.ownerIndex>=names.length)throw new Error("Invalid result owner.");
    const levelIndex=input.levelIndex===null||input.levelIndex===undefined?null:input.levelIndex;
    if(levelIndex!==null&&(!Number.isInteger(levelIndex)||levelIndex<0||levelIndex>5))throw new Error("Invalid level.");
    if(mode==="campaign"&&levelIndex===null)throw new Error("Campaign results require a level.");
    if(!["win","loss","draw"].includes(input.outcome))throw new Error("Invalid result outcome.");
    for(const [key,max] of [["rounds",100],["shots",10000],["selfOuts",10000],["durationSeconds",604800]]){
      if(!Number.isInteger(input[key])||input[key]<0||input[key]>max||key==="rounds"&&input[key]<1)throw new Error("Invalid "+key+".");
    }
    if(dialect==="postgres"){
      const saved=await pool.query("INSERT INTO match_results(result_id,profile_id,mode,level_index,owner_index,names_json,scores_json,outcome,rounds,shots,self_outs,duration_seconds,verified,created_at) SELECT $1,p.profile_id,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14 FROM players p WHERE p.profile_id=$2 ON CONFLICT(result_id) DO NOTHING RETURNING result_id",[resultId,input.profileId,mode,levelIndex,input.ownerIndex,JSON.stringify(names),JSON.stringify(scores),input.outcome,input.rounds,input.shots,input.selfOuts,input.durationSeconds,verified,Date.now()]);
      if(saved.rowCount)return {stored:true,resultId};
      const existing=await pool.query("SELECT profile_id FROM match_results WHERE result_id=$1",[resultId]);
      if(!existing.rows.length)throw new Error("Result profile not found.");
      if(existing.rows[0].profile_id!==input.profileId)throw new Error("Result id belongs to another profile.");
      return {stored:false,resultId};
    }
    const player=sqlite.prepare("SELECT profile_id FROM players WHERE profile_id=?").get(input.profileId);
    if(!player)throw new Error("Result profile not found.");
    const saved=sqlite.prepare("INSERT INTO match_results(result_id,profile_id,mode,level_index,owner_index,names_json,scores_json,outcome,rounds,shots,self_outs,duration_seconds,verified,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(result_id) DO NOTHING").run(resultId,input.profileId,mode,levelIndex,input.ownerIndex,JSON.stringify(names),JSON.stringify(scores),input.outcome,input.rounds,input.shots,input.selfOuts,input.durationSeconds,verified?1:0,Date.now());
    if(saved.changes)return {stored:true,resultId};
    const existing=sqlite.prepare("SELECT profile_id FROM match_results WHERE result_id=?").get(resultId);
    if(existing?.profile_id!==input.profileId)throw new Error("Result id belongs to another profile.");
    return {stored:false,resultId};
  }

  async function listResults(profileId,limit=20){
    await ready;if(!validId(profileId))return null;
    const count=Number.isInteger(limit)?Math.max(1,Math.min(limit,100)):20;
    let profile,rows;
    if(dialect==="postgres"){
      profile=(await pool.query("SELECT profile_id,display_name,progress FROM players WHERE profile_id=$1",[profileId])).rows[0];
      if(!profile)return null;
      rows=(await pool.query("SELECT result_id,mode,level_index,owner_index,names_json,scores_json,outcome,rounds,shots,self_outs,duration_seconds,verified,created_at FROM match_results WHERE profile_id=$1 ORDER BY created_at DESC LIMIT $2",[profileId,count])).rows;
    }else{
      profile=sqlite.prepare("SELECT profile_id,display_name,progress FROM players WHERE profile_id=?").get(profileId);
      if(!profile)return null;
      rows=sqlite.prepare("SELECT result_id,mode,level_index,owner_index,names_json,scores_json,outcome,rounds,shots,self_outs,duration_seconds,verified,created_at FROM match_results WHERE profile_id=? ORDER BY created_at DESC LIMIT ?").all(profileId,count);
    }
    return {profile:{profileId:profile.profile_id,name:profile.display_name,progress:profile.progress},results:rows.map(row=>({
      id:row.result_id,mode:row.mode,levelIndex:row.level_index,ownerIndex:row.owner_index,names:JSON.parse(row.names_json),scores:JSON.parse(row.scores_json),outcome:row.outcome,
      rounds:row.rounds,shots:row.shots,selfOuts:row.self_outs,durationSeconds:row.duration_seconds,verified:typeof row.verified==="boolean"?row.verified:!!row.verified,createdAt:Number(row.created_at)
    }))};
  }
  async function close(){try{await ready;}catch(_){}if(pool)await pool.end();if(sqlite)sqlite.close();}
  return {ready,ensureProfile,saveResult,listResults,close,get dialect(){return dialect}};
}
module.exports={createDatabase,database:createDatabase()};