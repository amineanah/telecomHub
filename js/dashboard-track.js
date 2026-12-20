import {auth} from "./firebase-config.js";
import {onAuthStateChanged} from "https://www.gstatic.com/firebasejs/12.4.0/firebase-auth.js";
import {rememberTool} from "./dashboard-data.js";
import {toolForLocation} from "./dashboard-catalog.js";
let last=null,user=null;
async function record(){
  const key=toolForLocation(location.pathname,location.hash);
  if(!user||user.isAnonymous||!key)return;
  const signature=user.uid+":"+key;
  if(signature===last)return;
  last=signature;
  try{await rememberTool(user.uid,key);}catch{last=null;}
}
onAuthStateChanged(auth,u=>{user=u;last=null;record();});
window.addEventListener("hashchange",record);
