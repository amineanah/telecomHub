import {auth} from "./firebase-config.js";
import {membershipStats} from "./community-stats.js";
import {onAuthStateChanged, signOut} from "https://www.gstatic.com/firebasejs/12.4.0/firebase-auth.js";
import {
  getFirestore, collection, doc, onSnapshot, getDocFromServer, setDoc, addDoc,
  updateDoc, deleteDoc, serverTimestamp, query, where, orderBy, limit
} from "https://www.gstatic.com/firebasejs/12.4.0/firebase-firestore.js";

const db = getFirestore(auth.app);
const $ = id => document.getElementById(id);
const owner = "wq68WfHSlzW1SNCeyIC2uoNwYvd2"; // UI only. Firestore authorizes every action.
const topics = ["All discussions","RF & RAN","Fiber & FTTH","Core & IP","Transmission","Career & Jobs","General Q&A"];
const posts = collection(db,"communityPosts");
const reports = collection(db,"communityReports");
const members = collection(db,"communityMembers");
const stamp = serverTimestamp;
const isAdmin = () => auth.currentUser?.uid === owner;
const displayTime = time => time.toDate().toLocaleString(undefined,{dateStyle:"medium",timeStyle:"short"});
const initials = name => name.trim().split(/\s+/).slice(0,2).map(s=>Array.from(s)[0]).join("").toUpperCase();
let session = 0, member = null, stopMembership, stopLatest, stopPinned, stopAdmin;
let latest, pinned, topic, batchSize, image = "", imageRequest = 0, noticeTimer;
const cards = new Map();

function el(tag, className = "", text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) {
    node.textContent = text;
    node.dir = "auto";
  }
  return node;
}
function notice(message) {
  clearTimeout(noticeTimer);
  $("notice").textContent = message;
  $("notice").hidden = false;
  noticeTimer = setTimeout(()=>{ $("notice").hidden = true; },5500);
}
function errorText(error) {
  if (error.code === "permission-denied") return "Access denied. Check your membership or contact the site owner.";
  if (error.code === "unavailable") return "Connection lost. Please try again.";
  return "Could not complete the request. Please try again.";
}
async function run(button, task) {
  if (button.disabled) return;
  const key = session;
  button.disabled = true;
  try { await task(); }
  catch (error) { if (key === session) notice(errorText(error)); }
  finally { button.disabled = false; }
}
function action(label, task, cls = "quiet") {
  const button = el("button",cls,label);
  button.type = "button";
  button.onclick = ()=>run(button,task);
  return button;
}
function selected(id, on) { $(id).setAttribute("aria-pressed", String(on)); }
function gate(title, text, control) {
  $("gateTitle").textContent = title;
  $("gateText").textContent = text;
  $("gate").hidden = false;
  for (const id of ["login","enroll","retry"]) $(id).hidden = id !== control;
}
function clearImage() {
  imageRequest++;
  image = "";
  $("photo").value = "";
  $("preview").removeAttribute("src");
  $("attachment").hidden = true;
  $("publish").disabled = false;
  $("attach").textContent = "＋ Photo";
}
function clearPrivateView() {
  session++;
  member = null;
  stopLatest?.(); stopPinned?.(); stopAdmin?.();
  for (const card of cards.values()) card.close();
  cards.clear();
  latest = pinned = null;
  $("feed").replaceChildren();
  $("adminRows").replaceChildren();
  $("adminTab").hidden = $("memberArea").hidden = true;
  $("notice").hidden = true;
  $("notice").textContent = "";
  $("postingAs").textContent = $("avatar").textContent = $("feedState").textContent = "";
  $("composer").inert = false;
  $("composer").reset();
  $("enroll").reset();
  $("enroll").onsubmit = null;
  clearImage();
}
function unavailable(error) {
  clearPrivateView();
  gate("Community is unavailable", error.code === "permission-denied"
    ? "We couldn’t verify member access. Joining and posting are paused until access is confirmed."
    : "Please check your connection and try again.", "retry");
}
function author() {
  if (!member || auth.currentUser?.uid !== member.uid) throw new Error("No membership");
  return {uid:member.uid,name:member.name,createdAt:stamp(),deleted:false};
}
function openMemberArea(user, data) {
  member = {uid:user.uid, name:data.name};
  $("gate").hidden = true;
  $("memberArea").hidden = false;
  $("adminTab").hidden = !isAdmin();
  $("name").value = "";
  $("postingAs").textContent = data.name;
  $("avatar").textContent = initials(data.name);
  if (isAdmin() && location.hash === "#admin") $("adminTab").click();
  else $("feedTab").click();
  topic = topics[0];
  batchSize = 15;
  $("more").hidden = true;
  $("feedState").textContent = "Loading discussions…";
  $("feedTitle").textContent = topic;
  $("topics").replaceChildren(...topics.map(label=>{
    const button = action(label,()=>{
      topic = label;
      $("feedTitle").textContent = label;
      if (topic !== topics[0]) $("topic").value = topic;
      renderFeed();
    });
    button.setAttribute("aria-pressed",String(topic === label));
    return button;
  }));
  const key = session;
  stopPinned = listen(query(posts,where("pinned","==",true)),snapshot=>{
    pinned = snapshot.docs;
    renderFeed();
  },error=>{ if (session === key) unavailable(error); });
  watchLatest();
}
// A cached snapshot, including one from a previous login, never grants access.
function listen(ref, render, fail) {
  const key = session;
  return onSnapshot(ref,{includeMetadataChanges:true},snap=>{
    if (key === session && !snap.metadata.fromCache && !snap.metadata.hasPendingWrites) render(snap);
  },err=>{ if (key === session) fail(err); });
}

$("retry").onclick = ()=>location.reload();
$("signOut").onclick = ()=>run($("signOut"),()=>signOut(auth));
// Toggle before the shared theme controller reads and persists the new mode.
$("themeToggle").addEventListener("click",()=>document.body.classList.toggle("dark-mode"),true);
$("leave").onclick = ()=>run($("leave"),async ()=>{
  if (member && confirm("Leave Community? Your contributions will remain visible to members. You can rejoin later.")) {
    await updateDoc(doc(members,member.uid),{status:"left",updatedAt:stamp()});
  }
});
$("topic").replaceChildren(...topics.slice(1).map(label=>el("option","",label)));
$("feedTab").onclick = ()=>{
  selected("feedTab",true); selected("adminTab",false);
  $("admin").hidden = true;
  $("discussions").hidden = false;
  stopAdmin?.();
  $("adminRows").replaceChildren();
};
$("adminTab").onclick = ()=>{
  if (!isAdmin() || !member) return;
  selected("feedTab",false); selected("adminTab",true);
  $("discussions").hidden = true;
  $("admin").hidden = false;
  showAdmin("members");
};
$("membersTab").onclick = ()=>showAdmin("members");
$("reportsTab").onclick = ()=>showAdmin("reports");
$("more").onclick = ()=>{
  batchSize += 15;
  $("more").disabled = true;
  watchLatest();
};
$("attach").onclick = ()=>$("photo").click();
$("clearImage").onclick = clearImage;

// Re-encode raster uploads locally. Only the bounded JPEG travels with the private post.
$("photo").onchange = async ()=>{
  const file = $("photo").files[0];
  if (!file) return;
  clearImage();
  const request = imageRequest;
  if (!["image/jpeg","image/png","image/webp"].includes(file.type) || file.size > 10*1024*1024) {
    notice("Choose a JPEG, PNG or WebP under 10 MB.");
    return;
  }
  $("publish").disabled = true;
  $("attach").textContent = "Preparing photo…";
  let bitmap;
  try {
    bitmap = await createImageBitmap(file);
    if (request !== imageRequest) return;
    if (bitmap.width*bitmap.height > 42000000) throw new Error("Oversized image");
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    for (const max of [1440,1100,840,640,420]) {
      const ratio = Math.min(1,max/Math.max(bitmap.width,bitmap.height));
      canvas.width = Math.max(1, Math.round(bitmap.width*ratio));
      canvas.height = Math.max(1, Math.round(bitmap.height*ratio));
      ctx.fillStyle = "white";
      ctx.fillRect(0,0,canvas.width,canvas.height);
      ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
      const data = canvas.toDataURL("image/jpeg",.78);
      if (data.startsWith("data:image/jpeg;base64,") && data.length <= 240000) {
        image = data;
        $("preview").src = image;
        $("attachment").hidden = false;
        $("attach").textContent = "Change photo";
        return;
      }
    }
    throw new Error("Image too large");
  } catch {
    if (request === imageRequest) { clearImage(); notice("Couldn’t prepare this photo. Try a smaller image."); }
  } finally {
    bitmap?.close();
    if (request === imageRequest) $("publish").disabled = false;
  }
};
$("composer").onsubmit = event=>{
  event.preventDefault();
  run($("publish"),async ()=>{
    const title = $("title").value.trim(), body = $("body").value.trim();
    if (!title || !body) return notice("Enter both a title and a message.");
    const key = session;
    const category = $("topic").value;
    const form = $("composer");
    form.inert = true;
    try {
      await addDoc(posts,{...author(),title,body,topic:category,image,pinned:false});
      if (key !== session) return;
      form.reset();
      clearImage();
      if (topic !== topics[0] && category !== topic) $("topics").firstElementChild.click();
      $("topic").value = category;
      notice("Published to Community.");
    } finally { form.inert = false; }
  });
};

onAuthStateChanged(auth,user=>{
  stopMembership?.();
  clearPrivateView();
  $("profile").hidden = $("signOut").hidden = !user;
  if (!user || user.isAnonymous) {
    gate("Join the conversation","Use your TelecomHub account to join instantly. Only members can read and post discussions.","login");
    return;
  }
  gate("Checking membership…","Waiting for confirmation from the server.");
  const ref = doc(members,user.uid);
  stopMembership = onSnapshot(ref,{includeMetadataChanges:true},snap=>{
    if (auth.currentUser?.uid !== user.uid || snap.metadata.hasPendingWrites) return;
    if (snap.metadata.fromCache) {
      if (member) clearPrivateView();
      gate("Checking membership…","Reconnect to confirm access to private discussions.","retry");
      return;
    }
    const data = snap.data();
    if (data?.status === "active" && member?.uid === user.uid) return;
    clearPrivateView();
    if (data?.status === "active") return openMemberArea(user,data);
    if (data && data.status !== "left") {
      gate("Membership "+data.status,"Contact the site administrator if you need help with your membership.");
      return;
    }
    gate("Join the conversation","Your chosen name will appear with your posts and comments. Any registered user can join. Only share information that you have permission to publish.","enroll");
    $("name").value = (data?.name || user.displayName || "").slice(0,60);
    $("name").readOnly = !!data;
    $("enroll").onsubmit = event=>{
      event.preventDefault();
      run(event.submitter || $("enroll").querySelector("button"), async ()=>{
        const name = $("name").value.trim();
        if (!name) return notice("Enter a name to show other members.");
        const fields = {status:"active",updatedAt:stamp()};
        if (data) await updateDoc(ref,fields);
        else await setDoc(ref,{...fields,name,joinedAt:stamp()});
      });
    };
  },unavailable);
},unavailable);
window.addEventListener("pagehide",()=>{
  stopMembership?.();
  clearPrivateView();
});
window.addEventListener("pageshow",event=>{ if (event.persisted) location.reload(); });

function watchLatest() {
  stopLatest?.();
  stopLatest = listen(query(posts,orderBy("createdAt","desc"),limit(batchSize)),snap=>{
    latest = snap.docs;
    $("more").disabled = false;
    $("more").hidden = snap.size < batchSize;
    renderFeed();
  },unavailable);
}

function renderFeed() {
  for (const button of $("topics").children) button.setAttribute("aria-pressed",String(topic === button.textContent));
  if (!member || !latest || !pinned) return;
  const items = new Map([...latest,...pinned].map(s=>[s.id,s]));
  const results = [...items.values()].filter(s=>{
    const d = s.data();
    return !d.deleted && (topic === topics[0] || topic === d.topic);
  }).sort((a,b)=>Number(b.data().pinned)-Number(a.data().pinned)
      || b.data().createdAt.toMillis()-a.data().createdAt.toMillis());
  const ids = new Set(results.map(s=>s.id));
  for (const [id,card] of cards) {
    if (!ids.has(id)) { card.close(); cards.delete(id); }
  }
  const feed = $("feed");
  feed.querySelector(".empty")?.remove();
  $("feedState").textContent = results.length+" shown";
  if (!results.length) {
    feed.append(el("p","panel empty",!$("more").hidden ? "No matches here. Load older discussions to keep looking."
      : "No discussions yet. Start one with a question or field observation."));
  }
  results.forEach((snap,i)=>{
    const card = cards.get(snap.id) || createCard(snap);
    cards.set(snap.id,card);
    card.pinState(snap.data().pinned);
    if (feed.children[i] !== card.node) feed.insertBefore(card.node,feed.children[i] || null);
  });
}
async function removeContent(snap,kind) {
  if (!confirm("Permanently remove this "+kind+"?")) return;
  await setDoc(snap.ref,{deleted:true,createdAt:snap.data().createdAt});
  notice("Removed from Community.");
}
function reportButton(post,comment = "") {
  const button = action("Report",async ()=>{
    const reason = prompt("What should the administrator review? (300 characters maximum)")?.trim();
    if (!reason) return;
    if (reason.length > 300) return notice("Please limit your report to 300 characters.");
    const uid = member.uid;
    await setDoc(doc(reports,[uid,post,comment].join("_")),{uid,post,comment,reason,createdAt:stamp()});
    button.textContent = "Reported";
    button.hidden = true;
    notice("Report sent to the administrator.");
  });
  return button;
}
function createCard(snap) {
  const d = snap.data();
  const node = el("article","panel post");
  const metadata = el("div","row meta");
  const by = el("div");
  by.append(el("strong","",d.name),el("small","",displayTime(d.createdAt)));
  const marker = el("span","tag","Pinned");
  metadata.append(el("span","avatar",initials(d.name)),by,el("span","space"),marker,el("span","tag",d.topic));
  node.append(metadata,el("h3","",d.title),el("p","copy",d.body));
  if (d.image?.startsWith("data:image/jpeg;base64,")) {
    const photo = el("img");
    photo.loading = "lazy";
    photo.src = d.image;
    photo.alt = "Image shared with "+d.title;
    node.append(photo);
  }
  const bar = el("div","row actions");
  const uid = member.uid;
  const likes = collection(snap.ref,"likes");
  const mine = doc(likes,uid);
  let liked = false, pinnedNow = d.pinned, thread;
  const like = action("Like",async ()=>{
    if (liked) await deleteDoc(mine);
    else await setDoc(mine,{createdAt:stamp()});
  });
  like.disabled = true;
  const unwatch = listen(likes,collectionSnap=>{
    liked = collectionSnap.docs.some(s=>s.id === uid);
    like.disabled = false;
    like.textContent = (liked ? "♥ Liked" : "♡ Like")+" · "+collectionSnap.size;
    like.setAttribute("aria-pressed", String(liked));
    like.classList.toggle("liked",liked);
  },()=>{ like.disabled = true; like.textContent = "Likes unavailable"; });
  const comments = action("Comments",()=>{
    if (thread) { thread.close(); thread = null; }
    else { thread = openThread(snap); node.append(thread.node); }
    comments.textContent = thread ? "Hide comments" : "Comments";
    comments.setAttribute("aria-expanded",String(!!thread));
  });
  comments.setAttribute("aria-expanded","false");
  const pin = action("Pin",()=>updateDoc(snap.ref,{pinned:!pinnedNow}));
  bar.append(like,comments,el("span","space"));
  if (isAdmin()) bar.append(pin);
  if (d.uid !== uid && !isAdmin()) bar.append(reportButton(snap.id));
  if (d.uid === uid || isAdmin()) bar.append(action("Delete",()=>removeContent(snap,"discussion and its thread"),"quiet danger"));
  node.append(bar);
  return {
    node,
    pinState(value) {
      pinnedNow = value;
      marker.hidden = !value;
      pin.textContent = value ? "Unpin" : "Pin";
    },
    close(){ unwatch(); thread?.close(); node.remove(); }
  };
}

function openThread(post) {
  const node = el("div","thread");
  const list = el("div","","Loading comments…");
  const form = el("form","row comment-form");
  const replyTo = el("div","row line");
  const input = el("input");
  input.placeholder = "Write a comment";
  input.dir = "auto";
  input.setAttribute("aria-label","Comment or reply");
  input.required = true;
  input.maxLength = 800;
  const send = el("button","","Send");
  form.append(replyTo,input,send);
  node.append(list,form);
  let parent = "";
  function resetParent() {
    parent = "";
    replyTo.hidden = true;
    replyTo.replaceChildren();
    input.placeholder = "Write a comment";
  }
  resetParent();
  const comments = collection(post.ref,"comments");
  function entry(snap) {
    const c = snap.data();
    const item = el("div",c.parent ? "reply" : "comment");
    const line = el("div","row line");
    line.append(el("strong","",c.name),el("small","",displayTime(c.createdAt)),el("span","space"));
    if (!c.parent) line.append(action("Reply",()=>{
      parent = snap.id;
      replyTo.replaceChildren(el("small","","Replying to "+c.name),action("Cancel",resetParent));
      replyTo.hidden = false;
      input.placeholder = "Write a reply";
      input.focus();
    }));
    if (c.uid !== member.uid && !isAdmin()) line.append(reportButton(post.id,snap.id));
    if (c.uid === member.uid || isAdmin()) line.append(action("Delete",()=>removeContent(snap,"comment"),"quiet danger"));
    item.append(line,el("p","copy",c.body));
    return item;
  }
  const stop = listen(query(comments,orderBy("createdAt")),snap=>{
    const roots = new Map();
    const replies = [];
    for (const s of snap.docs) {
      if (s.data().deleted) continue;
      if (s.data().parent) replies.push(s);
      else roots.set(s.id,entry(s));
    }
    if (parent && !roots.has(parent)) resetParent();
    for (const reply of replies) {
      const id = reply.data().parent;
      if (!roots.has(id)) roots.set(id,el("div","comment","Comment removed"));
      roots.get(id).append(entry(reply));
    }
    list.replaceChildren(...roots.values());
    if (!roots.size) list.append(el("small","","No comments yet."));
  },()=>{list.textContent = "Comments unavailable."; form.hidden = true;});
  form.onsubmit = event=>{
    event.preventDefault();
    run(send,async ()=>{
      const body = input.value.trim();
      if (!body) return;
      input.readOnly = true;
      try {
        await addDoc(comments,{...author(),body,parent});
        input.value = "";
        resetParent();
      } finally { input.readOnly = false; }
    });
  };
  return {node,close(){stop();node.remove();}};
}

function showAdmin(tab) {
  if (!member || !isAdmin()) return;
  stopAdmin?.();
  const users = tab === "members";
  selected("membersTab",users);
  selected("reportsTab",!users);
  const rows = $("adminRows");
  rows.textContent = "Loading…";
  const failed = ()=>{ rows.textContent = "Could not load administration data."; };
  if (users) {
    stopAdmin = watchMembers(rows,failed);
  } else {
    stopAdmin = listen(query(reports,orderBy("createdAt","desc")),snapshot=>{
      rows.replaceChildren(...snapshot.docs.map(reportRow));
      if (snapshot.empty) rows.textContent = "No open reports.";
    },failed);
  }
}

function watchMembers(rows,failed) {
  const stats = $("memberStats");
  const filters = $("memberFilters");
  let records = [], filter = "all", rollover;
  function renderRows() {
    for (const button of filters.children) {
      button.setAttribute("aria-pressed",String(button.dataset.status === filter));
    }
    const visible = filter === "all" ? records : records.filter(r=>r.status === filter);
    rows.replaceChildren(...visible.map(r=>memberRow(r.snap)));
    if (!visible.length) rows.textContent = records.length ? "No members with this status." : "No members yet.";
  }
  function renderStats() {
    clearTimeout(rollover);
    const {statuses,days,today,week,month,tomorrow} = membershipStats(records);
    $("activeCount").textContent = statuses.active.toLocaleString();
    $("allTimeCount").textContent = statuses.all.toLocaleString();
    $("todayCount").textContent = today.toLocaleString();
    $("weekCount").textContent = week.toLocaleString();
    $("monthCount").textContent = month.toLocaleString();
    for (const button of filters.children) {
      button.querySelector("span").textContent = statuses[button.dataset.status].toLocaleString();
    }
    const peak = Math.max(1,...days.map(day=>day.count));
    $("joinChart").replaceChildren(...days.map(({date,count},i)=>{
      const column = el("li");
      const label = date.toLocaleDateString("en",{weekday:"short"});
      column.title = date.toLocaleDateString(undefined,{dateStyle:"full"}) + " · " + count;
      const bar = el("span","join-bar");
      bar.style.height = (count / peak * 100)+"%";
      column.append(el("b","",count.toLocaleString()),bar,el("small","",i === days.length-1 ? "Today" : label));
      return column;
    }));
    stats.hidden = false;
    rollover = setTimeout(renderStats,tomorrow.getTime()-Date.now()+100);
  }
  function clearStats() {
    clearTimeout(rollover);
    records = [];
    stats.hidden = true;
    filters.onclick = null;
    $("joinChart").replaceChildren();
    stats.querySelectorAll("[id$='Count'],button span").forEach(node=>{ node.textContent = ""; });
  }
  filters.onclick = event=>{
    const button = event.target.closest("button[data-status]");
    if (!button) return;
    filter = button.dataset.status;
    renderRows();
  };
  // The totals and the directory share the same admin-only server snapshot.
  const unsubscribe = listen(query(members,orderBy("joinedAt","desc")),snapshot=>{
    records = snapshot.docs.map(snap=>{
      const {status,joinedAt} = snap.data();
      return {snap,status,joinedAt:joinedAt.toDate()};
    });
    renderStats();
    renderRows();
  },()=>{ clearStats(); failed(); });
  return ()=>{ unsubscribe(); clearStats(); };
}
function memberRow(snap) {
  const d = snap.data();
  const row = el("div","admin-row");
  const line = el("div","row line");
  line.append(el("strong","",d.name),el("span","tag",snap.id === owner ? "Administrator" : d.status),el("span","space"));
  function change(label,status) {
    return action(label,async ()=>{
      if (confirm(label+" "+d.name+"?")) await updateDoc(snap.ref,{status,updatedAt:stamp()});
    },status === "left" ? "muted" : "quiet danger");
  }
  if (snap.id !== owner) {
    if (["suspended","removed"].includes(d.status)) line.append(change("Restore","left"));
    else line.append(change("Suspend","suspended"));
    if (d.status !== "removed") line.append(change("Remove","removed"));
  }
  row.append(line,el("small","","Joined "+displayTime(d.joinedAt)+" · "+snap.id));
  return row;
}
function reportRow(snap) {
  const d = snap.data();
  const row = el("div","admin-row");
  const line = el("div","row line");
  const content = el("div");
  const key = session;
  const kind = d.comment ? "comment" : "post";
  line.append(el("strong","","Reported "+kind),el("small","",displayTime(d.createdAt)),el("span","space"),
    action("Review",async ()=>{
      const post = doc(posts,d.post);
      const parent = await getDocFromServer(post);
      if (key !== session) return;
      if (!parent.exists() || parent.data().deleted) { content.textContent = "Discussion removed."; return; }
      const target = d.comment ? await getDocFromServer(doc(post,"comments",d.comment)) : parent;
      if (key !== session) return;
      if (!target.exists() || target.data().deleted) { content.textContent = "Content removed."; return; }
      const subject = target.data();
      content.replaceChildren(el("h3","",parent.data().title),el("small","",subject.name+" · "+subject.uid),
        el("p","copy",subject.body));
      if (subject.image?.startsWith("data:image/jpeg;base64,")) {
        const img = el("img");
        img.alt = "Reported attachment";
        img.src = subject.image;
        img.style.maxWidth = "100%";
        content.append(img);
      }
      content.append(action("Delete "+kind,async ()=>{
        await removeContent(target,kind);
        if (key === session) content.replaceChildren();
      },"quiet danger"));
    },"muted"),action("Dismiss",async ()=>{
      if (confirm("Close this report?")) await deleteDoc(snap.ref);
    }));
  row.append(line,el("p","copy",d.reason),el("small","","Reported by "+d.uid),content);
  return row;
}
