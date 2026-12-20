import {auth} from "./firebase-config.js";
import {onAuthStateChanged} from "https://www.gstatic.com/firebasejs/12.4.0/firebase-auth.js";
import {bookmarkFromLink} from "./dashboard-catalog.js";
import {getBookmarks,saveBookmark,removeBookmark} from "./dashboard-data.js";
let user=null,known=new Set(),ready=false,revision=0,loadFailed=false;
const buttons=new Map(),busyIds=new Set();
function sync(){
  for(const [button,{item}] of buttons){
    const saved=known.has(item.id);
    button.disabled=!ready||busyIds.has(item.id);
    button.textContent=!user?"Sign in to save":loadFailed?"Retry loading saves":saved?"✓ Saved":"＋ Save article";
    button.setAttribute("aria-pressed",String(saved)); 
    button.setAttribute("aria-label",(saved?"Remove saved article: ":"Save article: ")+item.title);
  }
}
async function load(u){
  const rev=++revision;
  user=u&&!u.isAnonymous?u:null;known=new Set();busyIds.clear();ready=!user;loadFailed=false;sync();
  if(!user)return;
  try{const records=await getBookmarks(user.uid);if(rev!==revision)return;known=new Set(records.map(r=>r.id));}
  catch{if(rev!==revision)return;loadFailed=true;}
  if(rev===revision){ready=true;sync();}
}
function attach(container,item,before=null){
  if(!item||container.querySelector(":scope > .hub-bookmark"))return;
  const button=document.createElement("button");button.type="button";button.className="hub-bookmark";button.disabled=true;
  const status=document.createElement("p");status.className="hub-save-status";status.setAttribute("role","status");
  if(container.classList.contains('hub-card'))container.classList.add('hub-has-bookmark');
  container.insertBefore(button,before);container.insertBefore(status,before);
  buttons.set(button,{item,status});sync();
  button.addEventListener("click",async()=>{
    if(!user){location.href="/login.html";return;}
    if(loadFailed){await load(user);return;}
    if(!ready||busyIds.has(item.id))return;
    const uid=user.uid,rev=revision,saved=known.has(item.id);
    busyIds.add(item.id);
    const affected=[...buttons].filter(([,v])=>v.item.id===item.id);
    affected.forEach(([b])=>b.disabled=true);
    status.textContent="";
    try{
      if(saved)await removeBookmark(uid,item.id);else await saveBookmark(uid,item);
      if(rev!==revision)return;
      if(saved)known.delete(item.id);else known.add(item.id);
      status.textContent=saved?"Removed from your dashboard.":"Saved to your dashboard.";
    }catch{if(rev===revision)status.textContent="Could not update saved articles. Please try again.";}
    finally{if(rev===revision){busyIds.delete(item.id);sync();}}
  });
}
function scan(){
  document.querySelectorAll(".hub-card[data-hub-category]").forEach(card=>{
    const a=card.querySelector("a.hub-card-link"),title=card.querySelector("h3");
    if(a&&title)attach(card,bookmarkFromLink(a.href,title.textContent,card.dataset.hubCategory));
  });
  const article=document.getElementById("article");
  if(article&&!article.hidden){
    const title=document.getElementById("title");
    attach(article,bookmarkFromLink(location.href,title?.textContent,article.dataset.dashboardCategory),document.getElementById("summary"));
  }
}
scan();
document.addEventListener("telecom:articles-loaded",scan);
document.addEventListener("telecom:article-ready",scan);
onAuthStateChanged(auth,load);
