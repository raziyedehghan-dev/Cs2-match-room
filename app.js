const $=id=>document.getElementById(id);
let me=null,match=null,users=[],serverIp="";
async function api(url,body,method){
 const r=await fetch(url,{method:method||(body?"POST":"GET"),headers:{"Content-Type":"application/json"},body:body?JSON.stringify(body):undefined});
 const d=await r.json();if(!r.ok)throw new Error(d.error||"خطا");return d;
}
function toast(s){$("toast").textContent=s;$("toast").style.display="block";setTimeout(()=>$("toast").style.display="none",3000)}
function esc(s){return String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}
function initials(s){return (s||"?").slice(0,2).toUpperCase()}
async function loadUsers(){try{users=await api("/api/users");renderUsers();}catch{}}
function showApp(user,m,ip){
 me=user;match=m;serverIp=ip||"";$("login").hidden=true;$("app").hidden=false;
 $("who").textContent=`${me.username}${me.isAdmin?" · ADMIN":""}`;
 $("adminPanel").hidden=!me.isAdmin;$("playerPanel").hidden=me.isAdmin;
 $("ipForm").elements.ip.value=serverIp;renderIp();render();loadUsers();
}
function renderIp(){$("serverIp").textContent=serverIp||"هنوز ثبت نشده";$("serverIp").title=serverIp||""}
function renderUsers(){
 $("users").innerHTML=users.map(u=>`<button class="user-tag" data-profile="${esc(u.id)}">${esc(u.username)}${u.isAdmin?" ★":""}</button>`).join("")||'<span class="muted">هنوز بازیکنی اضافه نشده.</span>';
 $("profileGrid").innerHTML=users.map(u=>`<button class="profile-card" data-profile="${esc(u.id)}"><span class="avatar">${esc(initials(u.username))}</span><span><strong>${esc(u.username)}</strong><small>${u.isAdmin?"ADMIN":"PLAYER"} · ${Number(u.stats?.matches||0)} MATCH</small></span></button>`).join("")||'<p class="muted">بازیکنی ثبت نشده است.</p>';
 document.querySelectorAll("[data-profile]").forEach(b=>b.onclick=()=>openProfile(b.dataset.profile));
 const q=$("profileSearch")?.value?.trim().toLowerCase()||"";
 if(q) { document.querySelectorAll(".profile-card,.user-tag").forEach(b=>{b.hidden=!b.textContent.toLowerCase().includes(q)}) }
}
function openProfile(id){
 const u=users.find(x=>x.id===id);if(!u)return;
 const s=u.stats||{},stats=[["بازی‌ها",s.matches],["برد",s.wins],["باخت",s.losses],["کیل",s.kills],["دث",s.deaths],["MVP",s.mvp],["ریتینگ",s.rating||"—"]];
 $("profileContent").innerHTML=`<div class="profile-head"><span class="avatar">${esc(initials(u.username))}</span><div><h2>${esc(u.username)}</h2><span class="muted">${u.isAdmin?"مدیر":"بازیکن"} · آمار عمومی</span></div></div><div class="stat-grid">${stats.map(([k,v])=>`<div class="stat"><small>${k}</small><b>${esc(v??0)}</b></div>`).join("")}</div>${me.isAdmin&&!u.isAdmin?`<form id="statsForm" class="admin-stats"><h3>ثبت / ویرایش آمار بازیکن</h3><div class="fields">${[["matches","تعداد بازی"],["wins","برد"],["losses","باخت"],["kills","کیل"],["deaths","دث"],["mvp","MVP"],["rating","ریتینگ"]].map(([k,label])=>`<label>${label}<input name="${k}" ${k==="rating"?'type="text"':'type="number" min="0" step="1"'} value="${esc(s[k]??(k==="rating"?"":"0"))}" required></label>`).join("")}</div><button class="primary">ذخیره آمار</button></form>`:""}`;
 $("profileModal").hidden=false;
 const form=$("statsForm");if(form)form.onsubmit=async e=>{e.preventDefault();const f=new FormData(form),data={};["matches","wins","losses","kills","deaths","mvp"].forEach(k=>data[k]=Number(f.get(k)));data.rating=f.get("rating");try{await api(`/api/users/${encodeURIComponent(id)}/stats`,data,"PUT");await loadUsers();openProfile(id);toast("آمار بازیکن ذخیره شد و برای همه قابل مشاهده است.");}catch(x){toast(x.message)}};
}
function render(){
 const m=match;$("empty").hidden=!!m;$("lobby").hidden=!m||m.status!=="lobby";
 $("teams").hidden=!m||!m.teams;$("veto").hidden=!m||m.status!=="veto";$("winner").hidden=!m||m.status!=="finished";
 $("matchTitle").textContent=!m?"هنوز مسابقه‌ای ساخته نشده":`مسابقه #${m.id.slice(-6)}`;
 $("status").textContent=!m?"OFFLINE":({lobby:"LOBBY",veto:"MAP VETO",finished:"FINISHED"}[m.status]);
 if(!m){$("join").disabled=true;return}
 const readyIds=m.ready||[];
 $("participants").innerHTML=(m.participantUsers||[]).map(u=>`<span class="chip ${readyIds.includes(u.id)?"is-ready":""}">${esc(u.username)} ${readyIds.includes(u.id)?"✓ READY":"· WAITING"}</span>`).join("");
 $("count").textContent=`(${m.participants.length} نفر)`;
 $("readyCount").textContent=`${readyIds.length} / ${m.participants.length} آماده`;
 const allReady=m.participants.length>=2&&m.participants.every(id=>readyIds.includes(id));
 $("readyHint").textContent=allReady&&m.participants.length%2?"همه آماده‌اند؛ برای تقسیم مساوی باید تعداد بازیکنان زوج باشد.":allReady?"همه آماده‌اند؛ در حال قرعه‌کشی تیم‌ها…":"همه بازیکنان باید دکمه Ready را بزنند.";
 $("readyButton").hidden=!m.participants.includes(me.id);
 $("readyButton").disabled=m.status!=="lobby";
 $("readyButton").textContent=readyIds.includes(me.id)?"✓ آماده‌ام (لغو)":"✓ Ready";
 $("readyButton").classList.toggle("ready-active",readyIds.includes(me.id));
 if(m.teams){$("teamA").innerHTML=m.teams.A.map(u=>`<span class="chip">${esc(u.username)}</span>`).join("");$("teamB").innerHTML=m.teams.B.map(u=>`<span class="chip">${esc(u.username)}</span>`).join("")}
 if(m.status==="veto"){
  const team=m.turn%2===0?"A":"B";$("turn").textContent=`نوبت TEAM ${team}`;
  const myTeam=m.teams.A.some(u=>u.id===me.id)?"A":m.teams.B.some(u=>u.id===me.id)?"B":null;
  $("maps").innerHTML=m.maps.map(map=>`<button class="map-card" data-map="${esc(map)}" ${myTeam!==team?"disabled":""}><img src="/maps/${map.toLowerCase().replace(" ","-")}.svg" alt="${esc(map)} map"><span class="map-label"><b>${esc(map)}</b><small>BAN MAP</small></span></button>`).join("");
  $("maps").querySelectorAll("button").forEach(b=>b.onclick=async()=>{try{const d=await api("/api/match/ban",{map:b.dataset.map});match=d.match;render()}catch(e){toast(e.message)}});
 }
 $("banned").innerHTML=m.banned.map(x=>`<span class="chip">${esc(x.map)} · TEAM ${x.team}</span>`).join("")||'<span class="muted">هنوز مپی بن نشده.</span>';
 if(m.status==="finished")$("winnerMap").textContent=m.winnerMap;
 $("join").disabled=m.status!=="lobby"||m.participants.includes(me.id);
 $("join").textContent=m.participants.includes(me.id)?"شما وارد لابی شده‌اید":"ورود به مسابقه";

}
$("loginForm").onsubmit=async e=>{e.preventDefault();const f=new FormData(e.target);try{const d=await api("/api/login",{username:f.get("username"),password:f.get("password")});showApp(d.user,d.match,d.serverIp)}catch(x){$("loginError").textContent=x.message}};
$("addUser").onsubmit=async e=>{e.preventDefault();const f=new FormData(e.target);try{await api("/api/users",{username:f.get("username"),password:f.get("password")});e.target.reset();await loadUsers();toast("بازیکن اضافه شد.")}catch(x){toast(x.message)}};
$("ipForm").onsubmit=async e=>{e.preventDefault();const f=new FormData(e.target);try{const d=await api("/api/server-ip",{ip:f.get("ip")},"PUT");serverIp=d.serverIp;renderIp();toast("IP سرور برای همه به‌روزرسانی شد.")}catch(x){toast(x.message)}};
$("newMatch").onclick=async()=>{try{const d=await api("/api/match/new",{});match=d.match;render();toast("لابی جدید برای همه ساخته شد.")}catch(e){toast(e.message)}};
$("join").onclick=async()=>{try{const d=await api("/api/match/join",{});match=d.match;render()}catch(e){toast(e.message)}};
$("readyButton").onclick=async()=>{try{const d=await api("/api/match/ready",{});match=d.match;render();if(match.status==="veto")toast("همه آماده شدند! تیم‌ها به‌صورت شانسی انتخاب شدند.");}catch(e){toast(e.message)}};
$("resetMatch").onclick=async()=>{if(!confirm("مسابقه بسته شود؟"))return;try{await api("/api/match/reset",{});match=null;render()}catch(e){toast(e.message)}};
$("logout").onclick=async()=>{await api("/api/logout",{});location.reload()};
$("closeProfile").onclick=()=>$("profileModal").hidden=true;
$("profileModal").onclick=e=>{if(e.target===$("profileModal"))$("profileModal").hidden=true};
(async()=>{try{const d=await api("/api/me");showApp(d.user,d.match,d.serverIp)}catch{}})();
const socket=io();
socket.on("state",d=>{if(me){match=d.match;serverIp=d.serverIp||"";$("ipForm").elements.ip.value=serverIp;renderIp();render()}});
socket.on("profiles",d=>{if(me){users=d.users||[];serverIp=d.serverIp??serverIp;$("ipForm").elements.ip.value=serverIp;renderIp();renderUsers();}});

$("profileSearch").addEventListener("input",e=>{const q=e.target.value.trim().toLowerCase();document.querySelectorAll(".profile-card,.user-tag").forEach(b=>{b.hidden=!b.textContent.toLowerCase().includes(q)})});
$("copyIp").onclick=async()=>{if(!serverIp){toast("هنوز IP سرور ثبت نشده است.");return}try{await navigator.clipboard.writeText(serverIp);toast("IP سرور کپی شد.")}catch{toast("کپی خودکار ممکن نیست؛ IP را دستی انتخاب کن.")}};
