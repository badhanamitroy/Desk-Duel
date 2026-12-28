// Original story and mission rules for Last Bench League.
const blockadesFor=id=>window.DESK_BLOCKADES?.levels?.find(level=>level.id===id)?.obstacles||[];
window.DESK_MISSIONS = [
  {
    title:"The First Flick", venue:"Window desk", rival:"Nila",
    color:"#ee7254", maxSelfOut:0,
    story:"A new term begins. Nila spots your pen on the window desk and offers a friendly first match.",
    quote:"Every champion starts with one flick. Show me yours.",
    win:"Nila taps the desk in applause. Your name goes on the league board.",
    obstacles:blockadesFor("english")
  },
  {
    title:"Backbench Rival", venue:"Last bench", rival:"Rafi",
    color:"#8e75ef", maxSelfOut:0,
    story:"Rafi has held the backbench record all year. He likes to push from the side and let careless shots run long.",
    quote:"Power is easy. Stopping before the edge takes practice.",
    win:"Rafi gives up the record and points you toward the next table.",
    obstacles:blockadesFor("geography")
  },
  {
    title:"The Eraser Gate", venue:"Art room", rival:"Mira",
    color:"#f3a745", maxSelfOut:0,
    story:"Mira has cleared the art-room desk and challenges your aim in an open lane.",
    quote:"A clean angle and a careful flick will do the work.",
    win:"Mira hands you the art-room badge. The league is watching now.",
    obstacles:blockadesFor("art")
  },
  {
    title:"Lab Detour", venue:"Physics lab", rival:"Samir",
    color:"#47c8b0", maxSelfOut:1,
    story:"A single eraser sits in the middle lane. Samir rewards controlled angles and clean recoveries.",
    quote:"Measure the angle before you let go.",
    win:"Samir records your winning angle in his notebook and clears your path to the semifinal.",
    obstacles:blockadesFor("maths")
  },
  {
    title:"Final Bell", venue:"Exam hall", rival:"Tara",
    color:"#db70ab", maxSelfOut:1,
    story:"Two opposite-corner wooden rails and a central eraser break up the lane.",
    quote:"There are only so many flicks left. Make each one count.",
    win:"The bell rings as you win. Tara signs your semifinal card.",
    obstacles:blockadesFor("biology")
  },
  {
    title:"Champion’s Desk", venue:"League final", rival:"Arman",
    color:"#d54b59", maxSelfOut:1,
    story:"Two opposite-corner wooden rails and three erasers leave a small opening through the center.",
    quote:"The whole class is here. Let’s finish this on the desk.",
    win:"The class cheers. You have earned the Last Bench League title and your champion’s card.",
    obstacles:blockadesFor("physics")
  }
];
