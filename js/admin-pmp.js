import {auth} from "./firebase-config.js";
import {onAuthStateChanged} from "https://www.gstatic.com/firebasejs/12.4.0/firebase-auth.js";
const ADMIN_UID="wq68WfHSlzW1SNCeyIC2uoNwYvd2";
const $=id=>document.getElementById(id);
const allowed=()=>auth.currentUser?.uid===ADMIN_UID;
const esc=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let dataset=null,request=0,view="questions";
const letter=n=>String.fromCharCode(65+n);
function active(){return allowed()&&dataset!==null&&!$("manager").hidden}
function clearManager(){
 $("manager").hidden=true;dataset=null;request++;
 for(const id of ["questionList","weekList","cardList","formulaList","configList"]){$(id).replaceChildren()}
 for(const id of ["statQuestions","statWeeks","statCards","statFormulas"]){$(id).textContent="—"}
 $("status").classList.remove("error");
}
function selectView(next){
 if(!active()||!["questions","roadmap","flashcards","formulas","config"].includes(next))return;
 view=next;document.querySelectorAll(".view").forEach(el=>el.hidden=el.id!==next);
 document.querySelectorAll(".tab").forEach(el=>el.setAttribute("aria-selected",String(el.dataset.view===next)));
}
function renderQuestions(){
 if(!active())return;
 const {bank}=dataset,q=$("query").value.trim().toLowerCase(),d=$("domain").value,a=$("approach").value;
 const matches=bank.filter(v=>(!d||v[1]===d)&&(!a||v[2]===a)&&(!q||[v[0],v[1],v[2],v[3],...v[4],v[6]].join(" ").toLowerCase().includes(q)));
 $("resultCount").textContent=matches.length+" of "+bank.length+" questions";
 $("questionList").innerHTML=matches.length?matches.map(([id,domain,approach,question,options,answer,rationale])=>
 '<details class="question"><summary><span class="qid">'+esc(id)+'</span><span class="q-title"><b>'+esc(question)+'</b><span class="q-meta">'+esc(domain)+' · '+esc(approach)+' · '+(answer.length>1?'Multiple response':'Single response')+' · Answer: '+answer.map(letter).join(", ")+'</span></span><span class="toggle-indicator" aria-hidden="true">+</span></summary><div class="question-body"><ol class="options">'+options.map((option,i)=>'<li class="'+(answer.includes(i)?'correct':'')+'"><b>'+letter(i)+'.</b><span>'+esc(option)+(answer.includes(i)?' <strong>✓ Correct</strong>':'')+'</span></li>').join("")+'</ol><div class="answer"><strong>Correct answer: '+answer.map(letter).join(", ")+'</strong><p>'+esc(rationale)+'</p></div></div></details>').join(""):'<div class="panel muted">No questions match your filters.</div>';
}
function renderContent(){
 if(!active())return;const {bank,weeks,cards,formulas,examInfo}=dataset;
 $("statQuestions").textContent=bank.length;$("statWeeks").textContent=weeks.length;$("statCards").textContent=cards.length;$("statFormulas").textContent=formulas.length;
 $("domain").innerHTML='<option value="">All domains</option>'+[...new Set(bank.map(v=>v[1]))].map(s=>'<option>'+esc(s)+'</option>').join("");
 $("approach").innerHTML='<option value="">All approaches</option>'+[...new Set(bank.map(v=>v[2]))].map(s=>'<option>'+esc(s)+'</option>').join("");
 $("query").value="";renderQuestions();
 $("weekList").innerHTML=weeks.map(([title,desc,domain],i)=>'<article class="material"><h3>Week '+(i+1)+' · '+esc(title)+'</h3><p>'+esc(desc)+'</p><small>Practice domain: '+esc(domain)+'</small></article>').join("");
 $("cardList").innerHTML=cards.map(([category,q,a],i)=>'<article class="material"><span class="tag">'+esc(category)+'</span><h3 style="margin-top:7px">'+(i+1)+'. '+esc(q)+'</h3><p><strong style="color:var(--good)">Answer:</strong> '+esc(a)+'</p></article>').join("");
 $("formulaList").innerHTML=formulas.map(([f,desc])=>'<article class="material"><code>'+esc(f)+'</code><p>'+esc(desc)+'</p></article>').join("");
 $("configList").innerHTML='<article class="panel"><h3>Official outline · '+esc(examInfo.outline)+'</h3><ul class="detail-list"><li>'+examInfo.official.questions+' questions</li><li>'+examInfo.official.minutes+' minutes</li>'+examInfo.official.domains.map(([d,n])=>'<li>'+esc(d)+': '+n+'%</li>').join("")+'</ul><p class="muted">Official references: <a href="https://www.pmi.org/certifications/project-management-pmp/new-exam/" target="_blank" rel="noopener noreferrer">PMI exam updates</a>.</p></article><article class="panel"><h3>Free beta mini mock</h3><ul class="detail-list"><li>'+examInfo.beta.mockQuestions+' questions</li><li>'+examInfo.beta.mockMinutes+' minutes</li>'+examInfo.beta.domainSample.map(([d,n])=>'<li>'+esc(d)+': '+n+' questions</li>').join("")+'</ul><p class="muted" style="margin-top:8px">'+esc(examInfo.beta.scoring)+'</p></article><article class="panel"><h3>Planned premium pack</h3><ul class="detail-list"><li>'+examInfo.premium.targetQuestions+' target questions</li><li>'+examInfo.premium.fullMockExams+' full mock exams, '+examInfo.premium.fullMockQuestions+' questions each</li><li>$'+examInfo.premium.proposedPriceUSD.toFixed(2)+' proposed one-time price</li><li>'+esc(examInfo.premium.status)+'</li></ul></article><article class="panel"><h3>Data handling</h3><p class="muted" style="margin-top:8px">The beta saves learner progress solely on the learner’s browser. The admin workspace reads only public preparation content. No individual learner answers or scores are received or stored on a server by this feature.</p></article>';
 selectView("questions");
}
function download(filename,type,body){
 if(!active())return;const url=URL.createObjectURL(new Blob([body],{type})),a=document.createElement("a");a.href=url;a.download=filename;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function normalized(){
 const {bank,weeks,cards,formulas,examInfo}=dataset;
 return {schemaVersion:1,status:"Published free beta content, read-only export",examInfo,questions:bank.map(([id,domain,approach,question,options,answers,rationale])=>({id,domain,approach,question,options:options.map((text,index)=>({letter:letter(index),text})),correctAnswers:answers.map(index=>letter(index)),correctAnswerText:answers.map(index=>options[index]),rationale})),studyPlan:weeks.map(([title,description,practiceDomain],index)=>({week:index+1,title,description,practiceDomain})),flashcards:cards.map(([category,question,answer])=>({category,question,answer})),formulas:formulas.map(([formula,description])=>({formula,description}))}
}
function csvCell(value){let s=String(value??"");if(/^[=+@\-\t\r]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"'}
$("exportAll").onclick=()=>{if(active())download("TelecomHub-PMP-Complete-Content.json","application/json;charset=utf-8",JSON.stringify(normalized(),null,2))};
$("exportCsv").onclick=()=>{if(!active())return;const columns=["ID","Domain","Approach","Question","Option A","Option B","Option C","Option D","Correct answer(s)","Correct answer text","Explanation"],rows=dataset.bank.map(([id,d,a,q,opts,correct,reason])=>[id,d,a,q,...opts,correct.map(letter).join(", "),correct.map(i=>opts[i]).join(" | "),reason]);download("TelecomHub-PMP-Answer-Key.csv","text/csv;charset=utf-8","\uFEFF"+[columns,...rows].map(row=>row.map(csvCell).join(",")).join("\r\n"))};
$("expandAll").onclick=()=>{if(active())$("questionList").querySelectorAll("details").forEach(d=>d.open=true)};
$("collapseAll").onclick=()=>{if(active())$("questionList").querySelectorAll("details").forEach(d=>d.open=false)};
$("printView").onclick=()=>{if(!active())return;const nodes=view==="questions"?[...$("questionList").querySelectorAll("details")]:[],old=nodes.map(n=>n.open);nodes.forEach(n=>n.open=true);window.addEventListener("afterprint",()=>nodes.forEach((n,i)=>n.open=old[i]),{once:true});window.print()};
for(const id of ["query","domain","approach"])$(id).addEventListener(id==="query"?"input":"change",renderQuestions);
document.querySelectorAll(".tab").forEach(b=>b.onclick=()=>selectView(b.dataset.view));
onAuthStateChanged(auth,async user=>{
 clearManager();const token=request;
 $("gate").hidden=!!user;
 if(!user){$("status").textContent="Please sign in with your administrator account.";return}
 if(user.uid!==ADMIN_UID){$("status").textContent="Access denied: this content-review workspace is for the site administrator."; $("status").classList.add("error");return}
 $("status").textContent="Loading published preparation content…";
 try{const content=await import("./pmp-preparation-content.js?v=20261220-1");if(token!==request||!allowed())return;dataset=content;$("manager").hidden=false;renderContent();$("status").textContent="Administrator access confirmed. Showing the live free-beta content."}
 catch(e){if(token!==request||!allowed())return;clearManager();$("status").textContent="The content could not be loaded. Refresh and try again.";$("status").classList.add("error");console.error("PMP content load:",e)}
},()=>{clearManager();$("gate").hidden=false;$("status").textContent="Unable to verify administrator access. Please sign in again.";$("status").classList.add("error")});
