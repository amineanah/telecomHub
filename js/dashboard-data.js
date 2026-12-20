import {auth} from "./firebase-config.js";
import {getFirestore,collection,doc,getDoc,getDocs,setDoc,deleteDoc,query,where,limit,serverTimestamp,writeBatch} from "https://www.gstatic.com/firebasejs/12.4.0/firebase-firestore.js";
import {articleHref,TOOLS} from "./dashboard-catalog.js";
const db=getFirestore(auth.app);
const own=(uid,path,id)=>doc(db,"users",uid,path,id);
const list=(uid,path)=>collection(db,"users",uid,path);
const data=snap=>snap.docs.map(d=>({...d.data(),id:d.id}));
export async function getBookmarks(uid){return data(await getDocs(list(uid,"dashboardBookmarks"))).filter(b=>articleHref(b.id));}
export async function saveBookmark(uid,item){
  if(!articleHref(item.id))throw Error("Unsupported article");
  await setDoc(own(uid,"dashboardBookmarks",item.id),{title:item.title,category:item.category,savedAt:serverTimestamp()});
}
export const removeBookmark=(uid,id)=>deleteDoc(own(uid,"dashboardBookmarks",id));
export async function getPreferences(uid){const s=await getDoc(own(uid,"dashboardSettings","preferences"));return {rememberTools:s.exists()&&s.data().rememberTools===true};}
export const setToolPreference=(uid,enabled)=>setDoc(own(uid,"dashboardSettings","preferences"),{rememberTools:enabled,updatedAt:serverTimestamp()});
export async function getTools(uid){return data(await getDocs(list(uid,"dashboardTools"))).filter(t=>Object.prototype.hasOwnProperty.call(TOOLS,t.id));}
export async function rememberTool(uid,id){
  if(!Object.prototype.hasOwnProperty.call(TOOLS,id))return;
  const prefs=await getPreferences(uid);
  if(prefs.rememberTools&&auth.currentUser?.uid===uid)
    await setDoc(own(uid,"dashboardTools",id),{openedAt:serverTimestamp()});
}
export async function clearTools(uid){
  // Only the fixed catalogue IDs are valid, so this is bounded to eleven entries.
  const tools=await getTools(uid);
  if(!tools.length)return;
  const batch=writeBatch(db);
  for(const tool of tools)batch.delete(own(uid,"dashboardTools",tool.id));
  await batch.commit();
}
export async function getProfile(uid){const s=await getDoc(own(uid,"profile","details"));return s.exists()?s.data():{};}
export async function getEnrollments(uid){
  return data(await getDocs(query(collection(db,"courseEnrollments"),where("uid","==",uid)))).map(e=>({...e,id:e.courseId}));
}
export async function getCommunity(uid){
  const membership=await getDoc(doc(db,"communityMembers",uid));
  if(!membership.exists()||membership.data().status!=="active")return {active:false,status:membership.exists()?membership.data().status:"not-joined",posts:[]};
  const snap=await getDocs(query(collection(db,"communityPosts"),where("uid","==",uid),limit(100)));
  return {active:true,posts:data(snap).filter(p=>!p.deleted),limited:snap.size===100};
}
