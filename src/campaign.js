// Original story and mission rules for Last Bench League.
window.DESK_MISSIONS = [
  {
    title:"The First Flick", venue:"Window desk", rival:"Nila",
    color:"#ee7254", skin:1, level:"easy", maxSelfOut:0,
    story:"A new term begins. Nila spots your pen on the window desk and offers a friendly first match.",
    quote:"Every champion starts with one flick. Show me yours.",
    win:"Nila taps the desk in applause. Your name goes on the league board.",
    obstacles:[]
  },
  {
    title:"Backbench Rival", venue:"Last bench", rival:"Rafi",
    color:"#8e75ef", skin:2, level:"medium", maxSelfOut:0,
    story:"Rafi has held the backbench record all year. He likes to push from the side and let careless shots run long.",
    quote:"Power is easy. Stopping before the edge takes practice.",
    win:"Rafi gives up the record and points you toward the next table.",
    obstacles:[]
  },
  {
    title:"The Eraser Gate", venue:"Art room", rival:"Mira",
    color:"#f3a745", skin:4, level:"medium", maxSelfOut:0, background:"art",
    story:"The art room desk is crowded. Mira has placed a round eraser in the middle, turning a straight shot into a bank-shot puzzle.",
    quote:"Try the long way around. Or bounce off the eraser.",
    win:"Mira hands you the art-room badge. The league is watching now.",
    obstacles:[{x:0,y:0,r:.48,type:"eraser"}]
  },
  {
    title:"Lab Detour", venue:"Physics lab", rival:"Samir",
    color:"#47c8b0", skin:3, level:"hard", maxSelfOut:1, background:"physics",
    story:"Samir studies the paths between two round markers. The lab challenge rewards controlled shots and clean recoveries.",
    quote:"Measure the angle before you let go.",
    win:"Samir records your winning angle in his notebook and clears your path to the semifinal.",
    obstacles:[{x:-1.35,y:-.65,r:.39,type:"marker"},{x:1.35,y:.65,r:.39,type:"eraser"}]
  },
  {
    title:"Final Bell", venue:"Exam hall", rival:"Tara",
    color:"#db70ab", skin:5, level:"hard", maxSelfOut:1,
    story:"The bell is close. Tara controls the exam hall table, where two obstacles break up the narrow middle lane.",
    quote:"There are only so many flicks left. Make each one count.",
    win:"The bell rings as you win. Tara signs your semifinal card.",
    obstacles:[{x:-1.45,y:.1,r:.43,type:"marker"},{x:1.45,y:-.1,r:.43,type:"eraser"}]
  },
  {
    title:"Champion’s Desk", venue:"League final", rival:"Arman",
    color:"#d54b59", skin:6, level:"hard", maxSelfOut:1,
    story:"Arman, the reigning champion, waits at the final desk. Three markers leave a small opening through the center.",
    quote:"The whole class is here. Let’s finish this on the desk.",
    win:"The class cheers. You have earned the Last Bench League title and your champion’s card.",
    obstacles:[{x:-1.35,y:-.8,r:.4,type:"marker"},{x:1.35,y:-.8,r:.4,type:"eraser"},{x:0,y:.75,r:.36,type:"marker"}]
  }
];
