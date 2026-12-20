import {auth} from "./firebase-config.js";
import {onAuthStateChanged} from "https://www.gstatic.com/firebasejs/12.4.0/firebase-auth.js";
import {courses} from "./course-data.js";
import {articleHref,CATEGORIES,TOOLS,recommendations} from "./dashboard-catalog.js";
import {getBookmarks,removeBookmark,getTools,getPreferences,setToolPreference,clearTools,getProfile,getEnrollments,getCommunity} from "./dashboard-data.js";
const $=id=>document.getElementById(id);
let generation=0,user=null;
let state={bookmarks:[],tools:[],enrollments:[],specialization:"",rememberTools:false};
const timestamp=x=>typeof x?.toMillis==="function"?x.toMillis():Number(x?.seconds||0)*1000;
const newest=(items,field)=>[...items].sort((a,b)=>timestamp(b[field])-timestamp(a[field]));
const date=x=>timestamp(x)?new Date(timestamp(x)).toLocaleDateString(undefined,{month:"short",day:"numeric",year:"numeric"}):"Just now";
const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;};
const link=(href,cls,text)=>{const a=el("a",cls,text);a.href=href;return a;};
function item(title,href,meta){
  const row=el("li","pd-item"),detail=el("div","pd-item-detail");
  detail.append(href?link(href,"pd-item-title",title):el("div","pd-item-title",title),el("p","pd-meta",meta));row.append(detail);return {row,detail};
}
function message(list,text){$(list).replaceChildren(el("li","pd-empty",text));}
function status(id,text){$(id).textContent=text;}
function enrolledCourses(enrollments){
  return enrollments.map(e=>{
    const course=courses.find(c=>c.id===e.id);
    if(!course)return null;
    const done=[...new Set(Array.isArray(e.completed)?e.completed.filter(i=>Number.isInteger(i)&&i>=0&&i<course.lessons.length):[])].length;
    return {course,done,percent:Math.round(100*done/course.lessons.length),updatedAt:e.updatedAt};
  }).filter(Boolean).sort((a,b)=>timestamp(b.updatedAt)-timestamp(a.updatedAt));
}
function renderCourses(){
  const list=enrolledCourses(state.enrollments);$("pd-course-count").textContent=list.length;
  if(!list.length){message("pd-courses","No account-linked courses yet. Enroll in a course to see your progress here.");return;}
  $("pd-courses").replaceChildren();
  for(const {course,done,percent} of list){
    const {row,detail}=item(course.title,"/course.html?id="+encodeURIComponent(course.id),done+" of "+course.lessons.length+" lessons completed");
    const bar=el("div","pd-progress"),fill=el("span");fill.style.width=percent+"%";bar.append(fill);bar.setAttribute("role","progressbar");bar.setAttribute("aria-label",course.title+" lesson progress");bar.setAttribute("aria-valuemin","0");bar.setAttribute("aria-valuemax","100");bar.setAttribute("aria-valuenow",String(percent));detail.append(bar);row.append(el("span","pd-percentage",percent+"%"));$("pd-courses").append(row);
  }
}
function renderBookmarks(){
  $("pd-saved-count").textContent=state.bookmarks.length;
  if(!state.bookmarks.length){message("pd-saved","Save an article from the Knowledge Hub to build your personal reading list.");return;}
  $("pd-saved").replaceChildren();
  for(const b of newest(state.bookmarks,"savedAt")){
    const href=articleHref(b.id);if(!href)continue;
    const {row}=item(b.title||"Saved article",href,(CATEGORIES[b.category]||"Article")+" · "+date(b.savedAt));
    const remove=el("button","pd-quiet","Remove");remove.type="button";remove.setAttribute("aria-label","Remove "+b.title);
    remove.addEventListener("click",async()=>{
      const u=user,g=generation;if(!u)return;remove.disabled=true;
      try{await removeBookmark(u.uid,b.id);if(g!==generation)return;state.bookmarks=state.bookmarks.filter(x=>x.id!==b.id);renderBookmarks();renderRecommendations();status("pd-saved-status","Article removed.");}
      catch{if(g===generation){remove.disabled=false;status("pd-saved-status","Could not remove article. Try again.");}}
    });
    row.append(remove);$("pd-saved").append(row);
  }
}
function renderTools(){
  $("pd-tool-count").textContent=state.tools.length;
  $("pd-remember").checked=state.rememberTools;
  $("pd-clear").disabled=!state.tools.length;
  if(!state.tools.length){message("pd-tools",state.rememberTools?"Your recently opened tools will appear here.":"Enable tool history to remember the tools you open.");return;}
  $("pd-tools").replaceChildren();
  for(const t of newest(state.tools,"openedAt")){
    const tool=TOOLS[t.id];if(!tool)continue;
    $("pd-tools").append(item(tool[0],tool[1],tool[2]+" · "+date(t.openedAt)).row);
  }
}
function renderCommunity(value){
  $("pd-community-count").textContent=value.active?(value.limited?"100+":String(value.posts.length)):"—";
  if(!value.active){
    message("pd-community",value.status==="not-joined"||value.status==="left"?"Join the TelecomHub Community to participate in discussions.":"Your community membership is not active.");
    status("pd-community-status","");return;
  }
  if(!value.posts.length){message("pd-community","No discussions yet. Start a conversation or ask a technical question.");status("pd-community-status","");return;}
  $("pd-community").replaceChildren();
  for(const p of newest(value.posts,"createdAt").slice(0,4))$("pd-community").append(item(p.title||"Discussion",null,(p.topic||"General")+" · "+date(p.createdAt)).row);
  status("pd-community-status",value.limited?"Showing four of up to 100 loaded discussions.":"Showing your latest "+Math.min(value.posts.length,4)+" discussions.");
}
function renderRecommendations(){
  const cards=recommendations(state.specialization,state.bookmarks,state.enrollments,courses);
  $("pd-recommendations").replaceChildren();
  for(const r of cards){
    const a=link(r.href,"pd-recommendation","");a.append(el("span","",r.type),el("strong","",r.title),el("p","",r.description));$("pd-recommendations").append(a);
  }
  $("pd-recommendation-note").textContent=state.specialization?"Suggested using your specialization and learning activity.":"Select your specialization in profile settings for more relevant suggestions.";
}
function reset(){
  state={bookmarks:[],tools:[],enrollments:[],specialization:"",rememberTools:false};
  for(const id of ["pd-course-count","pd-saved-count","pd-tool-count","pd-community-count"])$(id).textContent="—";
  for(const id of ["pd-courses","pd-saved","pd-tools","pd-community"])message(id,"Loading…");
  for(const id of ["pd-saved-status","pd-tool-status","pd-community-status","pd-recommendation-note"])status(id,"");
  $("pd-recommendations").replaceChildren();
  $("pd-remember").checked=false;$("pd-remember").disabled=true;$("pd-clear").disabled=true;
}
async function session(u){
  const g=++generation;user=u&&!u.isAnonymous?u:null;reset();
  $("member-content").hidden=!user;$("dashboard-signin").hidden=!!user;
  if(!user){$("dashboard-signin-text").textContent="Sign in to see your private dashboard, saved articles and learning progress.";return;}
  const uid=user.uid;
  const first=(user.displayName||"").trim().split(/\s+/)[0];
  $("pd-greeting").textContent=first?"Welcome back, "+first+"!":"Welcome back!";
  const current=()=>g===generation;
  await Promise.allSettled([
    getEnrollments(uid).then(v=>{if(current()){state.enrollments=v;renderCourses();}}).catch(()=>{if(current())message("pd-courses","Could not load account-linked courses. Please refresh.");}),
    getBookmarks(uid).then(v=>{if(current()){state.bookmarks=v;renderBookmarks();}}).catch(()=>{if(current())message("pd-saved","Could not load saved articles. Please refresh.");}),
    Promise.all([getPreferences(uid),getTools(uid)]).then(([prefs,tools])=>{if(current()){state.rememberTools=prefs.rememberTools;state.tools=tools;renderTools();$("pd-remember").disabled=false;}}).catch(()=>{if(current())message("pd-tools","Unable to load your tool history. Please refresh.");}),
    getCommunity(uid).then(v=>{if(current())renderCommunity(v);}).catch(()=>{if(current())message("pd-community","Could not load your community activity. Please refresh.");}),
    getProfile(uid).then(v=>{if(current())state.specialization=v.specialization||"";}).catch(()=>{})
  ]);
  if(current())renderRecommendations();
}
$("pd-remember").addEventListener("change",async()=>{
  if(!user)return;
  const g=generation,uid=user.uid,target=$("pd-remember").checked;
  $("pd-remember").disabled=true;$("pd-clear").disabled=true;
  try{
    await setToolPreference(uid,target);
    if(g!==generation)return;
    state.rememberTools=target;
    status("pd-tool-status",target?"Tool history enabled.":"Tool history paused. Use Clear history to remove saved entries.");
  }catch{if(g===generation)status("pd-tool-status","Could not save your preference. Try again.");}
  finally{if(g===generation){renderTools();$("pd-remember").disabled=false;}}
});
$("pd-clear").addEventListener("click",async()=>{
  if(!user)return;
  const g=generation,uid=user.uid;$("pd-clear").disabled=true;$("pd-remember").disabled=true;
  try{await clearTools(uid);if(g!==generation)return;state.tools=[];renderTools();status("pd-tool-status","Tool history cleared.");}
  catch{if(g===generation){renderTools();status("pd-tool-status","Could not clear history. Try again.");}}
  finally{if(g===generation)$("pd-remember").disabled=false;}
});
document.addEventListener("telecom:profile-saved",event=>{
  if(!user)return;
  state.specialization=event.detail.specialization||"";
  const first=String(event.detail.name||"").trim().split(/\s+/)[0];
  $("pd-greeting").textContent=first?"Welcome back, "+first+"!":"Welcome back!";
  renderRecommendations();
});
onAuthStateChanged(auth,session,()=>{reset();$("member-content").hidden=true;$("dashboard-signin").hidden=false;$("dashboard-signin-text").textContent="Could not verify your account. Please try signing in again.";});
