const fs = require("node:fs");
const path = require("node:path");
const source = __dirname;
const root = path.resolve(source, "..");
const read = file => fs.readFileSync(path.join(source, file));
const dataUri = (file, mime) => "data:" + mime + ";base64," + read(file).toString("base64");
const penConfig = require("./pen-config.cjs").data;
const progressionConfig = require("./progression-config.cjs").data;
const pens = penConfig.pens;
const assetUrl = file => "/assets/" + file.split("/").map(encodeURIComponent).join("/");
const classroomSource = JSON.parse(read("classroom-config.json").toString("utf8"));
const blockadeConfig = require("./blockade-config.cjs").data;
const classrooms = {
  transform: classroomSource.transform,
  table: { ...classroomSource.table, image: assetUrl(classroomSource.table.file) },
  levels: classroomSource.levels.map(level => ({
    id: level.id,
    title: level.title,
    image: assetUrl(level.file)
  }))
};
const assets = {
  pens: pens.map(pen => ({
    name: pen.name,
    src: dataUri(pen.spriteFile, "image/png")
  })),
  logo: dataUri("assets/Logo and icon/desk_duel_logo_web.webp", "image/webp"),
  developerPhoto: dataUri("assets/Badhan Roy.png", "image/png")
};
const template = read("index.template.html").toString("utf8")
  .replace("__DESK_FAVICON__", dataUri("assets/Logo and icon/desk_duel_favicon.png", "image/png"))
  .replace("/*__ASSETS__*/", "window.DESK_ASSETS=" + JSON.stringify(assets) + ";")
  .replace("/*__CLASSROOM__*/", "window.DESK_CLASSROOMS=" + JSON.stringify(classrooms) + ";")
  .replace("/*__BLOCKADES__*/", "window.DESK_BLOCKADES=" + JSON.stringify(blockadeConfig) + ";")
  .replace("/*__PEN_CONFIG__*/", "window.DESK_PEN_CONFIG=" + JSON.stringify(penConfig) + ";")
  .replace("/*__PROGRESSION__*/", "window.DESK_PROGRESSION=" + JSON.stringify(progressionConfig) + ";")
  .replace("/*__GEOMETRY__*/", read("classroom-geometry.js").toString("utf8"))
  .replace("/*__CAMPAIGN__*/", read("campaign.js").toString("utf8"))
  .replace("/*__GAME__*/", read("game.js").toString("utf8"));
if (template.includes("/*__ASSETS__*/") || template.includes("/*__CLASSROOM__*/") || template.includes("/*__BLOCKADES__*/") ||
    template.includes("/*__PEN_CONFIG__*/") || template.includes("/*__PROGRESSION__*/") || template.includes("/*__GEOMETRY__*/") || template.includes("/*__CAMPAIGN__*/") ||
    template.includes("/*__GAME__*/") || template.includes("__DESK_FAVICON__")) {
  throw new Error("Build placeholders remain unresolved.");
}
const dist = path.join(root, "dist");
fs.mkdirSync(dist, { recursive: true });
fs.writeFileSync(path.join(dist, "DeskDuel.html"), template);
console.log("Built Desk Duel 2.0 baseline into dist/DeskDuel.html");