const fs=require('node:fs'),path=require('node:path');
const here=__dirname, read=p=>fs.readFileSync(path.join(here,p),'utf8');
const uri=(p,m)=>'data:'+m+';base64,'+fs.readFileSync(path.join(here,p)).toString('base64');
const pens=[['The Common Pen','The_Common_Pen'],['Iron Pen','Iron_Pen'],['All Time Glossy','All_Time_Glossy'],['Black Pen-Thor','Black_Pen-Thor'],['Econo Pen-Point','Econo_Pen-Point'],['Pen of Steel','Pen_of_Steel'],['Good Luck Mecha','good_luck_Mecha']];
const assets={wood:uri('backgrounds/wood.png','image/png'),rooms:Object.fromEntries(['art','physics'].map(k=>[k,uri('backgrounds/'+k+'.jpg','image/jpeg')])),pens:pens.map(([name,file])=>({name,src:uri('sprites/'+file+'.png','image/png')}))};
if(fs.existsSync(path.join(here,'assets','Badhan Roy.png')))assets.developerPhoto=uri('assets/Badhan Roy.png','image/png');
const html=read('index.template.html').replace('/*__ASSETS__*/','window.DESK_ASSETS='+JSON.stringify(assets)+';').replace('/*__CAMPAIGN__*/',read('campaign.js')).replace('/*__GAME__*/',read('game.js'));
fs.writeFileSync(path.join(here,'..','DeskDuel.html'),html);
console.log('Built DeskDuel.html');
