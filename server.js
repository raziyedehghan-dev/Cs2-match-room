const express = require("express");
const session = require("express-session");
const http = require("http");
const { Server } = require("socket.io");
const bcrypt = require("bcryptjs");
const fs = require("fs");
const path = require("path");

const app = express(), server = http.createServer(app), io = new Server(server);
const PORT = process.env.PORT || 3000;
const DATA_FILE = process.env.DATA_FILE || path.join(__dirname, "data.json");
const ADMIN_USER = process.env.ADMIN_USER || "admin";
const ADMIN_PASS = process.env.ADMIN_PASS || "CS2admin123!";

app.use(express.json({limit:"30kb"}));
app.use(session({
  secret: process.env.SESSION_SECRET || "change-this-session-secret",
  resave:false, saveUninitialized:false,
  cookie:{httpOnly:true,sameSite:"lax",secure:process.env.NODE_ENV==="production",maxAge:12*60*60*1000}
}));
app.use(express.static(path.join(__dirname,"public")));

function loadDB(){
  try {
    const data=JSON.parse(fs.readFileSync(DATA_FILE,"utf8"));
    return {users:data.users||[],match:data.match||null,serverIp:data.serverIp||""};
  } catch { return {users:[],match:null,serverIp:""}; }
}
const db=loadDB();
function saveDB(){fs.mkdirSync(path.dirname(DATA_FILE),{recursive:true});fs.writeFileSync(DATA_FILE,JSON.stringify(db,null,2));}
function safeUser(u){
  return {id:u.id,username:u.username,isAdmin:!!u.isAdmin,avatar:u.avatar||"",stats:u.stats||{matches:0,wins:0,losses:0,kills:0,deaths:0,mvp:0,rating:"—"}};
}
function current(req,res,next){
  if(!req.session.userId)return res.status(401).json({error:"ابتدا وارد شوید."});
  const user=db.users.find(x=>x.id===req.session.userId);
  if(!user)return res.status(401).json({error:"نشست معتبر نیست."});
  req.user=user;next();
}
function admin(req,res,next){if(!req.user.isAdmin)return res.status(403).json({error:"فقط ادمین اجازه دارد."});next();}
function publicMatch(){
  if(!db.match)return null;const m=db.match;
  return {id:m.id,status:m.status,participants:m.participants,ready:m.ready||[],
    participantUsers:m.participants.map(id=>db.users.find(u=>u.id===id)).filter(Boolean).map(safeUser),
    teams:m.teams,maps:m.maps,banned:m.banned,turn:m.turn,winnerMap:m.winnerMap,createdAt:m.createdAt};
}
function broadcast(){io.emit("state",{match:publicMatch(),serverIp:db.serverIp});}
function broadcastProfiles(){io.emit("profiles",{users:db.users.map(safeUser),serverIp:db.serverIp});}

(async()=>{
  if(!db.users.some(u=>u.username===ADMIN_USER)){
    db.users.push({id:"admin",username:ADMIN_USER,password:await bcrypt.hash(ADMIN_PASS,10),isAdmin:true,stats:{matches:0,wins:0,losses:0,kills:0,deaths:0,mvp:0,rating:"—"}});
    saveDB();
  }
  // Fill defaults for databases created by earlier versions.
  db.users.forEach(u=>{if(!u.stats)u.stats={matches:0,wins:0,losses:0,kills:0,deaths:0,mvp:0,rating:"—"};});
  saveDB();
})();

app.post("/api/login",async(req,res)=>{
  const {username,password}=req.body||{};
  const user=db.users.find(u=>u.username===String(username||"").trim());
  if(!user||!await bcrypt.compare(String(password||""),user.password))return res.status(401).json({error:"نام کاربری یا رمز عبور اشتباه است."});
  req.session.userId=user.id;res.json({user:safeUser(user),match:publicMatch(),serverIp:db.serverIp});
});
app.post("/api/logout",(req,res)=>req.session.destroy(()=>res.json({ok:true})));
app.get("/api/me",current,(req,res)=>res.json({user:safeUser(req.user),match:publicMatch(),serverIp:db.serverIp}));
app.get("/api/users",current,(req,res)=>res.json(db.users.map(safeUser)));
app.post("/api/users",current,admin,async(req,res)=>{
  const username=String(req.body.username||"").trim(),password=String(req.body.password||"");
  if(!/^[\w.-]{3,24}$/.test(username))return res.status(400).json({error:"نام کاربری باید ۳ تا ۲۴ حرف انگلیسی، عدد، نقطه یا خط تیره باشد."});
  if(password.length<6)return res.status(400).json({error:"رمز عبور باید حداقل ۶ کاراکتر باشد."});
  if(db.users.some(u=>u.username.toLowerCase()===username.toLowerCase()))return res.status(409).json({error:"این نام کاربری قبلاً ثبت شده است."});
  const user={id:Date.now().toString(36)+Math.random().toString(36).slice(2,7),username,password:await bcrypt.hash(password,10),isAdmin:false,stats:{matches:0,wins:0,losses:0,kills:0,deaths:0,mvp:0,rating:"—"}};
  db.users.push(user);saveDB();broadcastProfiles();res.json({user:safeUser(user)});
});
app.put("/api/users/:id/stats",current,admin,(req,res)=>{
  const u=db.users.find(x=>x.id===req.params.id);
  if(!u)return res.status(404).json({error:"بازیکن پیدا نشد."});
  const input=req.body||{}, fields=["matches","wins","losses","kills","deaths","mvp"];
  const stats={};
  for(const key of fields){const n=Number(input[key]??0);if(!Number.isInteger(n)||n<0||n>10000000)return res.status(400).json({error:"مقادیر آمار باید عدد صحیح و غیرمنفی باشند."});stats[key]=n;}
  stats.rating=String(input.rating??"—").slice(0,12);
  u.stats=stats;saveDB();broadcastProfiles();res.json({user:safeUser(u)});
});
app.put("/api/server-ip",current,(req,res)=>{
  const ip=String(req.body.ip||"").trim();
  if(ip.length>100||!/^[a-zA-Z0-9.:[\]-]*(?::\d{1,5})?$/.test(ip))return res.status(400).json({error:"فرمت IP یا آدرس سرور معتبر نیست."});
  db.serverIp=ip;saveDB();broadcast();broadcastProfiles();res.json({serverIp:db.serverIp});
});
app.post("/api/match/new",current,admin,(req,res)=>{
  if(db.match&&db.match.status!=="finished")return res.status(409).json({error:"یک مسابقه فعال وجود دارد."});
  db.match={id:Date.now().toString(),status:"lobby",participants:[],ready:[],maps:["Mirage","Dust2","Inferno","Nuke","Ancient","Anubis","Overpass","Train"],banned:[],turn:0,winnerMap:null,createdAt:new Date().toISOString()};
  saveDB();broadcast();res.json({match:publicMatch()});
});
app.post("/api/match/join",current,(req,res)=>{
  const m=db.match;if(!m||m.status!=="lobby")return res.status(400).json({error:"در حال حاضر لابی بازی فعالی وجود ندارد."});
  if(!m.participants.includes(req.user.id))m.participants.push(req.user.id);
  saveDB();broadcast();res.json({match:publicMatch()});
});
app.post("/api/match/ready",current,(req,res)=>{
  const m=db.match;if(!m||m.status!=="lobby")return res.status(400).json({error:"لابی فعالی وجود ندارد."});
  if(!m.participants.includes(req.user.id))return res.status(403).json({error:"ابتدا وارد لابی شوید."});
  if(!Array.isArray(m.ready))m.ready=[];
  if(m.ready.includes(req.user.id))m.ready=m.ready.filter(id=>id!==req.user.id);
  else m.ready.push(req.user.id);
  const allReady=m.participants.length>=2&&m.participants.every(id=>m.ready.includes(id));
  if(allReady&&m.participants.length%2===0){
    const players=m.participants.map(id=>db.users.find(u=>u.id===id)).filter(Boolean);
    for(let i=players.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[players[i],players[j]]=[players[j],players[i]];}
    const mid=players.length/2;m.teams={A:players.slice(0,mid).map(safeUser),B:players.slice(mid).map(safeUser)};
    m.status="veto";m.turn=0;
  }
  saveDB();broadcast();res.json({match:publicMatch()});
});
app.post("/api/match/teams",current,admin,(req,res)=>{
  const m=db.match;if(!m||m.status!=="lobby")return res.status(400).json({error:"لابی فعالی وجود ندارد."});
  const players=m.participants.map(id=>db.users.find(u=>u.id===id)).filter(Boolean);
  if(players.length<2)return res.status(400).json({error:"حداقل دو نفر باید وارد لابی شوند."});
  if(!Array.isArray(m.ready)||!m.participants.every(id=>m.ready.includes(id)))return res.status(400).json({error:"همه بازیکنان باید Ready شوند."});
  if(players.length%2)return res.status(400).json({error:"برای تیم‌های مساوی تعداد بازیکنان باید زوج باشد."});
  for(let i=players.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[players[i],players[j]]=[players[j],players[i]];}
  const mid=players.length/2;m.teams={A:players.slice(0,mid).map(safeUser),B:players.slice(mid).map(safeUser)};
  m.status="veto";m.turn=0;saveDB();broadcast();res.json({match:publicMatch()});
});
app.post("/api/match/ban",current,(req,res)=>{
  const m=db.match;if(!m||m.status!=="veto")return res.status(400).json({error:"مرحله بن مپ فعال نیست."});
  const team=m.teams.A.some(u=>u.id===req.user.id)?"A":m.teams.B.some(u=>u.id===req.user.id)?"B":null;
  if(!team)return res.status(403).json({error:"شما عضو هیچ‌کدام از تیم‌ها نیستید."});
  const expected=m.turn%2===0?"A":"B";if(team!==expected)return res.status(403).json({error:`نوبت تیم ${expected} است.`});
  const map=String(req.body.map||"");if(!m.maps.includes(map))return res.status(400).json({error:"این مپ در لیست نیست یا قبلاً بن شده است."});
  m.maps=m.maps.filter(x=>x!==map);m.banned.push({map,team});
  if(m.maps.length===1){m.winnerMap=m.maps[0];m.status="finished";}else m.turn++;
  saveDB();broadcast();res.json({match:publicMatch()});
});
app.post("/api/match/reset",current,admin,(req,res)=>{db.match=null;saveDB();broadcast();res.json({ok:true});});
io.on("connection",socket=>socket.emit("state",{match:publicMatch(),serverIp:db.serverIp}));
server.listen(PORT,()=>console.log(`CS2 Match Room listening on ${PORT}`));
