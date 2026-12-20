// A fixed catalogue keeps saved links and tool history on TelecomHub.
export const ARTICLES = Object.freeze({
  "networks": ["5G & 4G Network Fundamentals","5g"],
  "ran": ["RAN Technology Explained","ran"],
  "massive-mimo": ["What Is Massive MIMO?","ran"],
  "fiber-optics": ["Fiber Optics Technology","fiber"],
  "gpon-vs-xgs-pon": ["GPON vs XGS-PON","fiber"],
  "ftta-vs-fttb-vs-fttc": ["FTTA vs FTTB vs FTTC","fiber"],
  "telecom-site-installation-best-practices": ["Telecom Site Installation: Best Practices","site"],
  "site-visit-sbc-training": ["SBC Training: Field Commissioning","site"],
  "positive-site-inspection": ["Positive Site Inspection","ehs"],
  "ehs": ["EHS in Telecom Engineering","ehs"],
  "ai-and-automation-in-telecom": ["AI and Automation in Telecom","ai"],
  "ip-core": ["IP Core Networks","core"],
  "transmission": ["Transmission Systems","core"],
  "power-energy": ["Telecom Power & Energy","power"],
  "iot": ["Internet of Things (IoT)","power"]
});
export const CATEGORIES = Object.freeze({"5g":"5G Networks",ran:"RAN & Radio",fiber:"Fiber Optics",ehs:"EHS & Quality",site:"Site Engineering",ai:"AI & Automation",tools:"Tools & Practical",core:"Core & Transport",power:"Power & IoT"});
export const TOOLS = Object.freeze({
  "virtual-site": ["Virtual Site Inspector","/virtual-telecom-site.html.html","Engineering lab"],
  "3d-site": ["3D Telecom Site Simulator","/site-simulator.html","Engineering lab"],
  "project-simulator": ["Project Manager Simulator","/project-manager-simulator.html","Engineering lab"],
  "cv-career": ["CV & Career Hub","/cv-career.html","Career tool"],
  "interview": ["Telecom Interview Practice","/index.html#telecomInterview","Career tool"],
  "workspace": ["Smart Workspace","/smart-workspace.html#home","Workspace"],
  "tasks": ["Tasks & Notes","/smart-workspace.html#tasks","Workspace"],
  "compare": ["Spreadsheet Compare","/smart-workspace.html#compare","Workspace"],
  "pdf": ["PDF Studio","/smart-workspace.html#pdf","Workspace"],
  "gps": ["Geo Calculator","/smart-workspace.html#gps","Workspace"],
  "reports": ["Report Builder","/smart-workspace.html#reports","Workspace"]
});
const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
export function articleHref(id) {
  if(own(ARTICLES,id))return "/"+id+".html";
  if(/^dynamic-[A-Za-z0-9_-]{1,150}$/.test(id))return "/article.html?id="+encodeURIComponent(id.slice(8));
  return null;
}
export function bookmarkFromLink(raw,title,category) {
  try {
    const url=new URL(raw,location.href);
    if(url.origin!==location.origin)return null;
    let id=url.pathname.slice(1).replace(/\.html$/,"");
    if(id==="article"){
      const dynamicId=url.searchParams.get("id")||"";
      if(!/^[A-Za-z0-9_-]{1,150}$/.test(dynamicId))return null;
      id="dynamic-"+dynamicId;
    }
    if(!articleHref(id)||!own(CATEGORIES,category))return null;
    const name=String(title||"").trim().slice(0,150);
    return name?{id,title:name,category}:null;
  }catch{return null;}
}
export function toolForLocation(path,hash) {
  if(path==="/smart-workspace.html") {
    const key=hash.slice(1);
    return ["tasks","compare","pdf","gps","reports"].includes(key)?key:"workspace";
  }
  if((path==="/"||path==="/index.html")&&hash==="#telecomInterview")return "interview";
  return Object.keys(TOOLS).find(k=>TOOLS[k][1]===path)||null;
}
const focus={
  "5G / RAN": ["5g","ran"], "RF Optimization": ["ran","5g"],
  "Fiber / FTTH": ["fiber"], "IP / Core Networks": ["core"],
  "Transmission": ["core"], "Telecom Site Engineering": ["site","ehs"],
  "Power & Energy": ["power"], "Other": [],
  "QA/QC & EHS": ["ehs","site"]
};
export function recommendations(specialization,bookmarks,enrollments,courses) {
  const cats=focus[specialization]||[];
  const saved=new Set(bookmarks.map(b=>b.id));
  const started=new Set(enrollments.map(e=>e.id));
  const courseTags={"5g":"5g",fiber:"fiber",rf:"ran",ehs:"ehs",quality:"site"};
  const coursePool=courses.filter(c=>!started.has(c.id)).sort((a,b)=>Number(cats.includes(courseTags[b.id]))-Number(cats.includes(courseTags[a.id])));
  const articles=Object.entries(ARTICLES).filter(([id])=>!saved.has(id)).sort((a,b)=>Number(cats.includes(b[1][1]))-Number(cats.includes(a[1][1])));
  const result=[];
  if(coursePool.length)result.push({type:"Course",title:coursePool[0].title,href:"/course.html?id="+coursePool[0].id,description:cats.includes(courseTags[coursePool[0].id])?"Matches your specialization":"Build your telecom knowledge"});
  for(const [id,[title,cat]] of articles.slice(0,2))result.push({type:"Article",title,href:articleHref(id),description:cats.includes(cat)?"Matches your specialization":CATEGORIES[cat]});
  if(result.length<3)result.push({type:"Lab",title:"Virtual Site Inspector",href:TOOLS["virtual-site"][1],description:"Practice field engineering"});
  return result.slice(0,3);
}
