// Run only against the local Firestore emulator (see COMMUNITY.md).
import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
import {initializeTestEnvironment, assertFails, assertSucceeds} from "@firebase/rules-unit-testing";
import {collection, getDocs, getDoc, setDoc, doc, updateDoc, deleteDoc, serverTimestamp, setLogLevel, query, orderBy, where, limit} from "firebase/firestore";

setLogLevel("silent");
const addr = process.env.FIRESTORE_EMULATOR_HOST || "";
assert.match(addr, /^(localhost|127\.0\.0\.1):\d+$/);
const rules = readFileSync(new URL("../firestore.rules", import.meta.url), "utf8");
const env = await initializeTestEnvironment({projectId:"demo-community",firestore:{rules, host:addr.split(":")[0],port:Number(addr.split(":")[1])}});
const owner = "wq68WfHSlzW1SNCeyIC2uoNwYvd2";
const db = uid => env.authenticatedContext(uid).firestore();
const [admin,a,b,other] = [owner,"a","b","other"].map(db);
const guest = env.unauthenticatedContext().firestore();
const when = serverTimestamp();
const m = (d,u) => doc(d,"communityMembers",u);
const join = (d,u) => setDoc(m(d,u),{name:u,status:"active",joinedAt:when,updatedAt:when});
const status = (d,u,s) => updateDoc(m(d,u),{status:s,updatedAt:when});
const postId = doc(collection(a,"communityPosts")).id;
const ref = (d,...parts) => doc(d,"communityPosts",postId,...parts);
const post = {uid:"a",name:"a",title:"Test",topic:"RF & RAN",body:"Test",image:"",pinned:false,deleted:false,createdAt:when};
const cid = doc(collection(ref(b),"comments")).id;
const rid = doc(collection(ref(b),"comments")).id;
const comment = {uid:"b",name:"b",body:"Test",parent:"",createdAt:when,deleted:false};
const report = d => doc(d,"communityReports","a_"+postId+"_"+cid);
const remove = async r => setDoc(r,{createdAt:(await getDoc(r)).data().createdAt,deleted:true});
let passed=0;
async function yes(p){await assertSucceeds(p); passed++}
async function no(p){await assertFails(p); passed++}
try {
  await env.clearFirestore();
  await no(join(guest,"a"));
  await no(join(a,"b"));
  await yes(getDoc(m(a,"a")));
  await no(getDocs(collection(a,"communityPosts")));
  await no(setDoc(ref(a),post));
  await yes(join(a,"a"));
  await yes(join(b,"b"));
  await yes(join(admin,owner));
  await no(getDoc(m(b,"a")));
  await no(getDocs(collection(a,"communityMembers")));
  await yes(getDocs(collection(admin,"communityMembers")));
  await no(updateDoc(m(a,"a"),{role:"admin",updatedAt:when}));
  for (const changes of [{uid:"b"},{name:"b"},{pinned:true},{body:"  "},{image:"https://example.org"},{body:"x".repeat(3001)},{image:"data:image/jpeg;base64,"+"a".repeat(240000)}]) {
    await no(setDoc(ref(a),{...post,...changes}));
  }
  await yes(setDoc(ref(a),post));
  await no(getDoc(ref(guest)));
  await no(getDoc(ref(other)));
  await yes(getDoc(ref(b)));
  await yes(getDocs(query(collection(b,"communityPosts"),orderBy("createdAt","desc"),limit(15))));
  await no(updateDoc(ref(a),{pinned:true}));
  await no(updateDoc(ref(admin),{title:"Edited"}));
  await yes(updateDoc(ref(admin),{pinned:true}));
  await yes(getDocs(query(collection(a,"communityPosts"),where("pinned","==",true))));
  await no(setDoc(ref(b,"likes","a"),{createdAt:when}));
  await yes(setDoc(ref(b,"likes","b"),{createdAt:when}));
  await no(deleteDoc(ref(a,"likes","b")));
  await yes(deleteDoc(ref(b,"likes","b")));
  await no(setDoc(ref(b,"comments",cid),{...comment,parent:rid}));
  await yes(setDoc(ref(b,"comments",cid),comment));
  await yes(setDoc(ref(b,"comments",rid),{...comment,parent:cid}));
  await no(getDocs(collection(ref(other),"comments")));
  await no(remove(ref(a,"comments",cid)));
  await yes(setDoc(report(a),{post:postId,comment:cid,uid:"a",reason:"Test",createdAt:when}));
  await no(getDoc(report(a)));
  await yes(getDoc(report(admin)));
  await yes(deleteDoc(report(admin)));
  await yes(remove(ref(admin,"comments",cid)));
  await yes(status(b,"b","left"));
  await no(getDoc(ref(b)));
  await yes(status(b,"b","active"));
  await no(status(a,"b","suspended"));
  await yes(status(admin,"b","suspended"));
  await no(getDoc(ref(b)));
  await no(setDoc(ref(b,"likes","b"),{createdAt:when}));
  await no(status(b,"b","active"));
  await no(deleteDoc(m(b,"b")));
  await yes(status(admin,"b","removed"));
  await no(status(b,"b","left"));
  await yes(status(admin,"b","left"));
  await yes(status(b,"b","active"));
  await no(remove(ref(b)));
  await yes(remove(ref(admin)));
  await no(getDoc(ref(b,"comments",rid)));
  await no(setDoc(ref(a),post));
  await no(setDoc(ref(a,"likes","a"),{createdAt:when}));
  await yes(getDocs(query(collection(guest,"articles"),where("status","==","published"))));
  console.log(passed+" community rule checks passed");
} finally {
  await env.cleanup();
}
