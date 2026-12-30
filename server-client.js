/* Dream real-server client. Server mode only when served by Dream server;
   standalone HTML keeps local rooms/games and never mixes their data. */
(() => {
"use strict";
const $=(id)=>document.getElementById(id);
const els={accountButton:$("serverAccountButton"),modeButton:$("serverModeButton"),overlay:$("serverAccountOverlay"),close:$("serverAccountClose"),form:$("serverAccountForm"),name:$("serverDisplayName"),email:$("serverEmail"),password:$("serverPassword"),login:$("serverLoginButton"),register:$("serverRegisterButton"),logout:$("serverLogoutButton"),status:$("serverAccountStatus"),profileFields:$("serverProfileFields"),avatar:$("serverAvatarUrl"),bio:$("serverBio"),profileSave:$("serverProfileSaveButton"),balance:$("balanceValue"),dailyCoins:$("dailyCoinsButton"),roomsGrid:$("roomsGrid"),roomsSyncNote:$("roomsSyncNote"),createToggle:$("createRoomToggle"),createForm:$("createRoomForm"),newName:$("newRoomName"),newTopic:$("newRoomTopic"),newPrivacy:$("newRoomPrivacy"),newPasswordWrap:$("newRoomPasswordWrap"),newPassword:$("newRoomPassword"),newSeatCount:$("newRoomSeatCount"),newImage:$("newRoomImageUrl"),newBackground:$("newRoomBackgroundUrl"),joinForm:$("joinRoomForm"),joinCode:$("joinRoomCode"),roomTitle:$("roomTitle"),roomTopic:$("roomTopic"),roomId:$("roomIdLabel"),roomPrivacy:$("roomPrivacyBadge"),roomInvite:$("roomInviteBadge"),ownerChip:$("roomOwnerProfileButton"),ownerAvatar:document.querySelector(".room-owner-avatar"),ownerName:$("roomOwnerName"),follow:$("roomFollowButton"),privateBtn:$("roomPrivateButton"),share:$("shareRoomButton"),settingsToggle:$("roomSettingsToggle"),exit:$("exitRoomButton"),settingsForm:$("roomSettingsForm"),settingsName:$("settingsRoomName"),settingsTopic:$("settingsRoomTopic"),settingsPrivacy:$("settingsRoomPrivacy"),settingsPassword:$("settingsRoomPassword"),settingsSeatCount:$("settingsRoomSeatCount"),settingsImage:$("settingsRoomImageUrl"),settingsBackground:$("settingsRoomBackgroundUrl"),copyInvite:$("copyInviteButton"),regenerateInvite:$("regenerateInviteButton"),deleteRoom:$("deleteRoomButton"),adminActions:$("serverRoomAdminActions"),seats:$("seatsGrid"),listeners:document.querySelector(".listeners-row"),raiseHand:$("raiseHandButton"),chatMessages:$("chatMessages"),chatForm:$("chatForm"),chatInput:$("chatInput"),seatMenu:$("seatMenu"),seatMenuTitle:$("seatMenuTitle"),seatMove:$("seatMoveButton"),seatLock:$("seatLockButton"),seatCancel:$("seatMenuCancel"),profileOverlay:$("profileOverlay"),profileClose:$("profileCloseButton"),profileAvatar:$("profileAvatar"),profileName:$("profileName"),profileMeta:$("profileMeta"),profileFollow:$("profileFollowButton"),profilePrivate:$("profilePrivateButton"),privateOverlay:$("privateOverlay"),privateClose:$("privateCloseButton"),privateTitle:$("privateTitle"),privateMessages:$("privateMessages"),privateForm:$("privateForm"),privateInput:$("privateInput"),panel:$("serverPanelOverlay"),panelTitle:$("serverPanelTitle"),panelSubtitle:$("serverPanelSubtitle"),panelBody:$("serverPanelBody"),panelClose:$("serverPanelClose")};
if(!els.accountButton||!els.overlay)return;
const S={available:false,mode:false,user:null,wallet:null,rooms:[],section:"all",roomState:null,messages:[],gifts:[],notifications:[],voiceConfig:null,events:null,heartbeat:null,privateUser:null,profileUser:null,locallyMuted:new Set(),muteAll:false,speaking:new Set(),selectedSeat:null,giftSending:false};
const esc=(v)=>String(v??"").replace(/[&<>"']/g,(c)=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const fmt=(n)=>Number(n||0).toLocaleString("ar-EG");
const time=(iso)=>{try{return new Date(iso).toLocaleTimeString("ar-EG",{hour:"2-digit",minute:"2-digit"})}catch{return""}};
const age=(iso)=>{const m=Math.max(0,Math.floor((Date.now()-Date.parse(iso))/60000));if(m<60)return`فُتحت قبل ${m||1} دقيقة`;const h=Math.floor(m/60);return h<48?`فُتحت قبل ${h} ساعة`:`فُتحت قبل ${Math.floor(h/24)} يوم`};
const toast=(m)=>window.DreamLocal?.toast?.(m);
const roleLabel=(r)=>r==="owner"?"صاحب الغرفة":r==="supervisor"?"مشرف":"عضو";
const initials=(n)=>String(n||"D").trim().slice(0,2)||"D";
const avatarHtml=(u,cls="")=>u?.avatarUrl?`<img class="${cls}" src="${esc(u.avatarUrl)}" alt="" loading="lazy" referrerpolicy="no-referrer">`:`<span class="${cls}">${esc(initials(u?.displayName))}</span>`;
async function api(path,options={}){const res=await fetch(path,{method:options.method||"GET",credentials:"same-origin",headers:{"content-type":"application/json"},body:options.body?JSON.stringify(options.body):undefined});const data=await res.json().catch(()=>({}));if(!res.ok)throw new Error(data?.message||data?.error?.message||"تعذر تنفيذ الطلب على السيرفر");return data}
const post=(path,body={})=>api(path,{method:"POST",body});
const roomId=()=>S.roomState?.room?.id||null;
const myRole=()=>S.roomState?.me?.role||"member";
const isManager=()=>myRole()!=="member";
const memberById=(id)=>S.roomState?.members?.find((m)=>m.userId===id)||null;
function setBalance(){if(!S.mode)return;els.balance.textContent=S.wallet?fmt(S.wallet.balance):"—";els.balance.title="رصيد محفظة السيرفر للهدايا";if(els.dailyCoins)els.dailyCoins.hidden=true}
async function refreshWallet(){if(!S.user){S.wallet=null;setBalance();return}S.wallet={balance:(await api("/api/wallet")).balance};setBalance()}
function renderAccount(){
 els.accountButton.textContent=S.user?S.user.displayName:"حساب السيرفر";
 els.logout.hidden=!S.user;els.profileFields.hidden=!S.user;els.login.disabled=els.register.disabled=Boolean(S.user);
 if(S.user){els.name.value=S.user.displayName||"";els.email.value=S.user.email||"";els.avatar.value=S.user.avatarUrl||"";els.bio.value=S.user.bio||"";els.status.textContent=`مسجل كـ ${S.user.displayName}. وضع السيرفر يربط الغرف والمقاعد والدردشة والهدايا والصوت بالحساب.`}
 else els.status.textContent=S.available?"سجّل حساباً أو ادخل لاستخدام غرف السيرفر الحقيقية.":"السيرفر غير متصل. شغّل npm start وافتح Dream من localhost بدل فتح الملف منفرداً.";
 if(els.modeButton){els.modeButton.hidden=!S.available;els.modeButton.textContent=S.mode?"الوضع المحلي":"وضع السيرفر";els.modeButton.setAttribute("aria-pressed",String(S.mode))}
 document.body.dataset.serverMode=S.mode?"true":"false";const pm=$("privateMeta");if(pm)pm.textContent=S.mode?"محادثة خاصة حقيقية على السيرفر":"محادثة خاصة محلية";
 document.querySelectorAll("[data-server-field]").forEach((el)=>{el.hidden=!S.mode});
 if(els.roomsSyncNote){els.roomsSyncNote.hidden=false;els.roomsSyncNote.textContent=S.mode?"وضع السيرفر: الغرف والحضور والمقاعد والدردشة والهدايا حقيقية ومشتركة بين الحسابات. ألعاب الغرفة تستخدم عملات لعب محلية منفصلة عن محفظة الهدايا.":"الوضع المحلي: غرف وألعاب تجريبية على هذا الجهاز فقط."}
 setBalance();
}
function sectionRooms(){const now=Date.now();if(S.section==="mine")return S.rooms.filter((r)=>r.myRole==="owner"||r.myRole==="supervisor");if(S.section==="new")return S.rooms.filter((r)=>now-Date.parse(r.createdAt)<48*3600e3).sort((a,b)=>Date.parse(b.createdAt)-Date.parse(a.createdAt));return S.rooms}
function renderRooms(){
 if(!S.mode)return;
 const counts={mine:S.rooms.filter((r)=>r.myRole!=="member").length,all:S.rooms.length,new:S.rooms.filter((r)=>Date.now()-Date.parse(r.createdAt)<48*3600e3).length};
 document.querySelectorAll("[data-room-section]").forEach((tab)=>{const active=tab.dataset.roomSection===S.section;tab.classList.toggle("active",active);tab.setAttribute("aria-selected",String(active));const c=tab.querySelector("[data-room-count]");if(c)c.textContent=counts[tab.dataset.roomSection]??0});
 const own=S.rooms.find((r)=>r.ownerId===S.user?.id);els.createToggle.textContent=own?"تعديل غرفتي":"إنشاء غرفتي";
 if(!S.user){els.roomsGrid.innerHTML=`<article class="room-card server-empty-card"><h3>ادخل بحسابك أولاً</h3><p>غرف السيرفر لا تظهر قبل تسجيل الدخول، ولا توجد أشخاص أو غرف وهمية.</p><button class="primary-button" type="button" data-server-action="open-account">تسجيل / دخول</button></article>`;return}
 const rooms=sectionRooms();
 els.roomsGrid.innerHTML=rooms.length?rooms.map((room)=>`<article class="room-card server-room-card" data-server-room="${esc(room.id)}" tabindex="0" role="button" aria-label="دخول غرفة ${esc(room.name)}">${room.imageUrl?`<img class="server-room-image" src="${esc(room.imageUrl)}" alt="" loading="lazy" referrerpolicy="no-referrer">`:""}<div class="room-card-head"><h3>${esc(room.name)}</h3><span class="room-badge">${room.myRole==="owner"?"غرفتي":room.myRole==="supervisor"?"إشراف":room.privacy==="private"?"خاصة":"عامة"}</span></div><p>${esc(room.description||"غرفة صوتية على سيرفر Dream")}</p><div class="room-meta"><span>${avatarHtml(room.owner,"mini-avatar")} ${esc(room.owner?.displayName||"")}</span><span>${fmt(room.presentCount)} حاضر</span><span>${room.status==="closed"?"مغلقة مؤقتاً":"نشطة"}</span><span>${age(room.createdAt)}</span></div><small dir="ltr">${esc(room.id)}</small></article>`).join(""):`<article class="room-card server-empty-card"><h3>${S.section==="mine"?"لا غرفة لك ولا إشراف بعد":S.section==="new"?"لا غرف جديدة خلال 48 ساعة":"لا غرف على السيرفر بعد"}</h3><p>أنشئ غرفتك الوحيدة أو انتظر غرفاً حقيقية من مستخدمين آخرين.</p></article>`;
}
async function refreshRooms(){if(!S.user){S.rooms=[];renderRooms();return}S.rooms=(await api("/api/rooms")).rooms;renderRooms()}
function openPanel(title,subtitle,html){els.panelTitle.textContent=title;els.panelSubtitle.textContent=subtitle||"";els.panelBody.innerHTML=html;els.panel.hidden=false}
function closePanel(){els.panel.hidden=true}
els.panelClose.addEventListener("click",closePanel);
els.panel.addEventListener("click",(e)=>{if(e.target===els.panel)closePanel()});
function ensureRoomTools(){
 if($("serverRoomTools"))return;
 const tools=document.createElement("span");tools.id="serverRoomTools";tools.className="server-room-tools";
 tools.innerHTML=`<button type="button" data-server-action="members">الموجودون</button><button type="button" data-server-action="requests">طلبات المايك <b id="serverRequestCount"></b></button><button type="button" data-server-action="notifications">الإشعارات <b id="serverNotificationCount"></b></button><button type="button" data-server-action="voice-status">الصوت</button>`;
 els.listeners.appendChild(tools);
}
function renderRoom(){
 if(!S.mode||!S.roomState)return;
 ensureRoomTools();
 const {room,members,seats,me}=S.roomState;
 els.roomTitle.textContent=room.name;
 els.roomTopic.textContent=room.description||"غرفة صوتية";
 els.roomId.textContent=room.id;
 els.roomPrivacy.textContent=room.privacy==="private"?"خاصة":"عامة";
 els.roomInvite.textContent=room.status==="closed"?"مغلقة":"نشطة";
 els.ownerName.textContent=room.owner?.displayName||"صاحب الغرفة";
 els.ownerAvatar.innerHTML=room.owner?.avatarUrl?`<img src="${esc(room.owner.avatarUrl)}" alt="" referrerpolicy="no-referrer">`:esc(initials(room.owner?.displayName));
 els.ownerChip.dataset.serverUser=room.ownerId;
 const own=room.ownerId===S.user.id;
 els.follow.hidden=own;els.privateBtn.hidden=own;
 els.follow.querySelector("span").textContent=me.followingOwner?"إلغاء":"متابعة";
 els.follow.setAttribute("aria-pressed",String(Boolean(me.followingOwner)));
 els.settingsToggle.hidden=!isManager();
 $("listenersCount").textContent=`${fmt(members.length)} حاضر · ${roleLabel(me.role)}`;const live=document.querySelector(".live-pill");if(live)live.innerHTML="<i></i> غرفة خادمية حقيقية";
 const reqCount=$("serverRequestCount");if(reqCount)reqCount.textContent=S.roomState.micRequests?.length?`(${S.roomState.micRequests.length})`:"";
 const unread=S.notifications.filter((n)=>!n.readAt).length;const nCount=$("serverNotificationCount");if(nCount)nCount.textContent=unread?`(${unread})`:"";
 els.raiseHand.hidden=Boolean(me.seatNo);
 els.raiseHand.textContent=me.micRequest?"إلغاء طلب المايك":me.seatBanned?"ممنوع من المقاعد":"طلب المايك";
 els.raiseHand.disabled=Boolean(me.seatBanned);
 els.seats.classList.toggle("server-many-seats",seats.length>10);
 els.seats.innerHTML=seats.map((seat)=>{
  const member=seat.userId?memberById(seat.userId):null;
  const mic=member?(member.adminMuted?"mic-muted":member.micState==="on"?"mic-on":member.micState==="muted"?"mic-muted":"mic-off"):"mic-empty";
  const speaking=seat.userId&&S.speaking.has(seat.userId)?" speaking":"";
  const mine=seat.userId===S.user.id?" mine":"";
  return `<button type="button" class="seat${seat.userId?" occupied":" empty"}${mine}${speaking}" data-server-seat="${seat.seatNo}" aria-label="${seat.userId?esc(seat.displayName):seat.locked?"مقعد مقفل":"مقعد فارغ"} ${seat.seatNo}">
   <span class="seat-avatar">${seat.userId?avatarHtml({displayName:seat.displayName,avatarUrl:seat.avatarUrl},"seat-avatar-img"):seat.locked?`<span class="seat-lock-label">قفل</span>`:`<svg viewBox="0 0 24 24" aria-hidden="true"><use href="#icon-mic"></use></svg>`}<span class="seat-mic ${mic}"><svg viewBox="0 0 24 24" aria-hidden="true"><use href="#icon-mic"></use></svg></span></span>
   <span class="seat-name">${seat.userId?esc(seat.displayName):seat.locked?"مقفل":"فارغ"}</span><span class="seat-number">${seat.seatNo}</span></button>`;
 }).join("");
 renderChat();fillSettings();updateMicButtons();setBalance();
 const scene=document.querySelector(".room-scene");
 if(scene){scene.style.backgroundImage=room.backgroundUrl?`linear-gradient(rgba(3,6,20,.35),rgba(3,6,20,.55)),url("${room.backgroundUrl.replace(/"/g,"%22")}")`:"";scene.style.backgroundSize="cover";scene.style.backgroundPosition="center";const art=scene.querySelector(".room-scene-art");if(art)art.style.opacity=room.backgroundUrl?".22":""}
}
function renderChat(){
 if(!S.mode||!S.roomState)return;
 els.chatMessages.innerHTML=S.messages.map((m)=>{
  if(m.kind==="system")return `<div class="chat-message system"><span>${esc(m.body)}</span><time>${time(m.createdAt)}</time></div>`;
  const canDelete=m.userId===S.user.id||isManager();
  return `<div class="chat-message${m.userId===S.user.id?" mine":""}">${avatarHtml({displayName:m.displayName,avatarUrl:m.avatarUrl},"chat-avatar")}<div><button type="button" class="chat-sender" data-server-user="${esc(m.userId)}">${esc(m.displayName||"مستخدم")}</button><p>${esc(m.body)}</p></div><time>${time(m.createdAt)}</time>${canDelete?`<button type="button" class="chat-delete" data-delete-message="${esc(m.id)}" aria-label="حذف الرسالة">×</button>`:""}</div>`;
 }).join("")||`<div class="chat-message system"><span>لا رسائل بعد. كن أول من يكتب.</span></div>`;
 els.chatMessages.scrollTop=els.chatMessages.scrollHeight;
}
function fillSettings(){
 if(!S.roomState)return;const room=S.roomState.room;
 els.settingsName.value=room.name;els.settingsTopic.value=room.description||"";
 els.settingsPrivacy.value=room.privacy;els.settingsPassword.value="";
 els.settingsSeatCount.value=room.seatCount;els.settingsImage.value=room.imageUrl||"";els.settingsBackground.value=room.backgroundUrl||"";
 els.copyInvite.textContent="نسخ معرف الغرفة";els.regenerateInvite.hidden=true;
 els.deleteRoom.hidden=myRole()!=="owner";els.deleteRoom.textContent="حذف غرفتي نهائياً";
 els.settingsForm.querySelectorAll("input,select").forEach((el)=>el.disabled=myRole()!=="owner");
 const saveBtn=els.settingsForm.querySelector('button[type="submit"]');if(saveBtn)saveBtn.hidden=myRole()!=="owner";
 els.adminActions.hidden=!isManager();
 els.adminActions.innerHTML=isManager()?`
  ${myRole()==="owner"?`<button type="button" data-server-action="toggle-closed">${room.status==="closed"?"إعادة فتح الغرفة":"إغلاق مؤقت"}</button>
  <button type="button" data-server-action="supervisors">المشرفون</button>
  <button type="button" data-server-action="transfer-owner">نقل الملكية</button>`:""}
  <button type="button" data-server-action="bans">الحظر والمنع</button>
  <button type="button" data-server-action="reports">البلاغات</button>
  <button type="button" data-server-action="audit">سجل التدقيق</button>
  <button type="button" data-server-action="report-room">الإبلاغ عن الغرفة</button>`:"";
}
async function loadRoomMessages(){S.messages=(await api(`/api/rooms/${roomId()}/messages`)).messages;renderChat()}
async function refreshRoomState(){if(!roomId())return;S.roomState=await api(`/api/rooms/${roomId()}`);renderRoom();voice.sync()}
async function enterRoom(id,password=""){
 if(!S.user){els.overlay.hidden=false;return}
 const data=await post(`/api/rooms/${id}/join`,{password});
 S.roomState=data;S.messages=[];
 window.DreamLocal.enterRoomShell(data.room.name);
 renderRoom();await loadRoomMessages();voice.start();startHeartbeat();
 toast(`دخلت غرفة ${data.room.name}`);
}
async function joinRoom(room){
 try{
  if(room.privacy==="private"&&room.myRole==="member"){
   const password=prompt(`غرفة «${room.name}» خاصة. أدخل كلمة السر:`);if(password===null)return;
   await enterRoom(room.id,password);
  }else await enterRoom(room.id);
 }catch(e){toast(e.message)}
}
async function leaveRoom(callServer=true){
 stopHeartbeat();voice.stop();
 const id=roomId();S.roomState=null;S.messages=[];els.seatMenu.hidden=true;closePanel();
 if(callServer&&id)try{await post(`/api/rooms/${id}/leave`)}catch{}
 window.DreamLocal.showHome();renderAccount();await refreshRooms().catch(()=>{});
}
function startHeartbeat(){
 stopHeartbeat();
 S.heartbeat=setInterval(async()=>{
  if(!S.mode||!roomId())return;
  try{S.roomState=await post(`/api/rooms/${roomId()}/heartbeat`);renderRoom();voice.sync()}
  catch{try{await enterRoom(roomId())}catch{}}
 },25000);
}
function stopHeartbeat(){if(S.heartbeat)clearInterval(S.heartbeat);S.heartbeat=null}
function memberRow(m,actions=true){
 const seat=S.roomState.seats.find((x)=>x.userId===m.userId);
 return `<article class="server-list-row">${avatarHtml(m,"server-avatar")}<div><strong>${esc(m.displayName)}</strong><small>${roleLabel(m.role)}${seat?` · مقعد ${seat.seatNo}`:""} · ${m.adminMuted?"مكتوم إدارياً":m.micState==="on"?"يتكلم/المايك يعمل":m.micState==="muted"?"المايك مكتوم":"المايك مطفي"}</small></div>${actions?`<button type="button" data-server-user="${esc(m.userId)}">خيارات</button>`:""}</article>`;
}
function showMembers(){openPanel("الموجودون الآن",`${S.roomState.members.length} حاضر، مرتبين بالأدوار`,S.roomState.members.map((m)=>memberRow(m)).join("")||"<p>لا أحد حاضر.</p>")}
function showRequests(){
 if(!isManager()){toast(S.roomState.me.micRequest?"طلبك في قائمة الانتظار":"لا طلبات لديك");return}
 const rows=S.roomState.micRequests.map((r)=>`<article class="server-list-row">${avatarHtml(r,"server-avatar")}<div><strong>${esc(r.displayName)}</strong><small>طلب قبل ${age(r.createdAt).replace("فُتحت ","")}</small></div><span class="server-row-actions"><button type="button" data-request-accept="${esc(r.id)}">قبول</button><button type="button" data-request-reject="${esc(r.id)}">رفض</button></span></article>`).join("");
 openPanel("طلبات المايك","قبول الطلب يجلس المستخدم في أول مقعد فارغ مفتوح",rows||"<p>لا طلبات انتظار.</p>");
}
async function refreshNotifications(){if(!S.user)return;S.notifications=(await api("/api/notifications")).notifications;if(S.roomState)renderRoom()}
async function showNotifications(){
 await refreshNotifications();
 openPanel("الإشعارات","إشعارات حسابك على السيرفر",S.notifications.map((n)=>`<article class="server-list-row${n.readAt?"":" unread"}"><div><strong>${esc(n.title)}</strong><small>${esc(n.body||"")} · ${time(n.createdAt)}</small></div></article>`).join("")||"<p>لا إشعارات.</p>");
 await post("/api/notifications/read");S.notifications.forEach((n)=>n.readAt=new Date().toISOString());if(S.roomState)renderRoom();
}
async function toggleFollow(userId){
 const profile=await api(`/api/users/${userId}`);
 const following=profile.following;
 await api(`/api/users/${userId}/follow`,{method:following?"DELETE":"POST",body:following?undefined:{}});
 toast(following?"ألغيت المتابعة":"أصبحت تتابع المستخدم");
 if(S.roomState)await refreshRoomState();
 return !following;
}
async function showProfile(userId){
 const data=await api(`/api/users/${userId}`);S.profileUser=data.user;
 const member=memberById(userId);
 els.profileAvatar.innerHTML=data.user.avatarUrl?`<img src="${esc(data.user.avatarUrl)}" alt="" referrerpolicy="no-referrer">`:esc(initials(data.user.displayName));
 els.profileName.textContent=data.user.displayName;
 els.profileMeta.textContent=[data.user.bio,member?roleLabel(member.role):"",`${fmt(data.user.followers)} متابِع`].filter(Boolean).join(" · ");
 const self=userId===S.user.id;
 els.profileFollow.hidden=self;els.profilePrivate.hidden=self;
 els.profileFollow.textContent=data.following?"إلغاء المتابعة":"متابعة";
 els.profileFollow.dataset.serverUser=userId;els.profilePrivate.dataset.serverUser=userId;
 els.profileOverlay.hidden=false;
}
function renderPrivate(){
 els.privateMessages.innerHTML=(S.privateUser?.messages||[]).map((m)=>`<div class="private-message${m.senderId===S.user.id?" mine":""}"><p>${esc(m.body)}</p><time>${time(m.createdAt)}</time></div>`).join("")||"<p>لا رسائل خاصة بعد.</p>";
 els.privateMessages.scrollTop=els.privateMessages.scrollHeight;
}
async function openPrivate(userId){
 const data=await api(`/api/users/${userId}/messages`);
 S.privateUser={id:userId,user:data.user,messages:data.messages};
 els.privateTitle.textContent=`الخاص مع ${data.user.displayName}`;
 els.privateOverlay.hidden=false;renderPrivate();
}
async function showGifts(recipientId=""){
 if(!S.gifts.length)S.gifts=(await api("/api/gifts")).gifts;
 await refreshWallet();
 const others=S.roomState.members.filter((m)=>m.userId!==S.user.id);
 openPanel("إرسال هدية",`رصيد محفظة السيرفر: ${fmt(S.wallet?.balance)} عملة`,`
  <form id="serverGiftForm" class="server-form">
   <label>الهدية<select id="serverGiftId">${S.gifts.map((g)=>`<option value="${esc(g.id)}">${esc(g.name)} — ${fmt(g.price)} عملة</option>`).join("")}</select></label>
   <label>المستلم<select id="serverGiftRecipient"><option value="all">كل الموجودين (${others.length})</option>${others.map((m)=>`<option value="${esc(m.userId)}" ${m.userId===recipientId?"selected":""}>${esc(m.displayName)} · ${roleLabel(m.role)}</option>`).join("")}</select></label>
   <p>يُخصم المبلغ مرة واحدة فقط حتى مع الضغط المتكرر، ويُسجل في سجل المحفظة.</p>
   <button class="primary-button" type="submit" ${others.length?"":"disabled"}>إرسال الهدية</button>
  </form>`);
 $("serverGiftForm").addEventListener("submit",async(e)=>{
  e.preventDefault();if(S.giftSending)return;S.giftSending=true;
  const btn=e.submitter;btn.disabled=true;
  try{
   const recipient=$("serverGiftRecipient").value;
   const body={giftId:$("serverGiftId").value,idempotencyKey:crypto.randomUUID()};
   if(recipient==="all")body.all=true;else body.recipientId=recipient;
   const result=await post(`/api/rooms/${roomId()}/gifts`,body);
   S.wallet={balance:result.balance};setBalance();closePanel();toast("أُرسلت الهدية وسُجلت في المحفظة");
   window.DreamLocal.giftEffect();
  }catch(err){toast(err.message)}finally{S.giftSending=false;btn.disabled=false}
 });
}
function canModerate(target){
 if(!target||target.userId===S.user.id||target.role==="owner")return false;
 if(myRole()==="owner")return true;
 return myRole()==="supervisor"&&target.role==="member";
}
function showMemberActions(userId){
 const m=memberById(userId);if(!m){showProfile(userId);return}
 const self=userId===S.user.id,moderate=canModerate(m);
 const emptySeats=S.roomState.seats.filter((s)=>!s.userId&&!s.locked);
 openPanel(m.displayName,`${roleLabel(m.role)}${m.adminMuted?" · مكتوم إدارياً":""}`,`
  <div class="server-action-grid">
   <button type="button" data-member-action="profile" data-user="${esc(userId)}">البروفيل</button>
   ${self?"":`<button type="button" data-member-action="follow" data-user="${esc(userId)}">متابعة / إلغاء</button>
   <button type="button" data-member-action="private" data-user="${esc(userId)}">رسالة خاصة</button>
   <button type="button" data-member-action="gift" data-user="${esc(userId)}">إرسال هدية</button>
   <button type="button" data-member-action="local-mute" data-user="${esc(userId)}">${S.locallyMuted.has(userId)?"إلغاء الكتم المحلي":"كتم عندي فقط"}</button>
   <button type="button" data-member-action="report" data-user="${esc(userId)}">إبلاغ</button>`}
   ${self&&S.roomState.me.seatNo?`<button type="button" data-member-action="leave-seat" data-user="${esc(userId)}">مغادرة مقعدي</button>`:""}
   ${moderate?`
    <label>نقل إلى مقعد<select id="serverMoveSeat">${emptySeats.map((s)=>`<option value="${s.seatNo}">${s.seatNo}</option>`).join("")}</select></label>
    <button type="button" data-member-action="move" data-user="${esc(userId)}" ${emptySeats.length?"":"disabled"}>نقل للمقعد</button>
    <button type="button" data-member-action="remove-seat" data-user="${esc(userId)}">إنزال من المقعد</button>
    <button type="button" data-member-action="seat-ban" data-user="${esc(userId)}">منع من المقاعد</button>
    <button type="button" data-member-action="seat-unban" data-user="${esc(userId)}">رفع منع المقاعد</button>
    <button type="button" data-member-action="admin-mute" data-user="${esc(userId)}">${m.adminMuted?"رفع الكتم الإداري":"كتم إداري"}</button>
    <button type="button" data-member-action="kick" data-user="${esc(userId)}">طرد من الغرفة</button>
    <button type="button" data-member-action="ban" data-user="${esc(userId)}">حظر من الغرفة</button>
    ${myRole()==="owner"?`<button type="button" data-member-action="supervisor" data-user="${esc(userId)}">${m.role==="supervisor"?"إزالة الإشراف":"تعيين مشرف"}</button>`:""}`:""}
  </div>`);
}
async function moderate(action,userId){
 const m=memberById(userId);
 if(action==="profile")return showProfile(userId);
 if(action==="follow"){await toggleFollow(userId);closePanel();return}
 if(action==="private"){closePanel();return openPrivate(userId)}
 if(action==="gift")return showGifts(userId);
 if(action==="local-mute"){S.locallyMuted.has(userId)?S.locallyMuted.delete(userId):S.locallyMuted.add(userId);voice.applyLocalMutes();toast(S.locallyMuted.has(userId)?"كتمته عندك فقط":"ألغيت الكتم المحلي");closePanel();return}
 if(action==="report"){const reason=prompt("سبب الإبلاغ:");if(!reason)return;await post(`/api/rooms/${roomId()}/reports`,{targetUserId:userId,reason});toast("وصل البلاغ إلى إدارة الغرفة");closePanel();return}
 if(action==="leave-seat"){await post(`/api/rooms/${roomId()}/seats/${S.roomState.me.seatNo}/leave`);await refreshRoomState();closePanel();return}
 if(action==="move"){await post(`/api/rooms/${roomId()}/move-user`,{userId,seatNo:Number($("serverMoveSeat").value)});await refreshRoomState();closePanel();return}
 if(action==="supervisor"){await post(`/api/rooms/${roomId()}/supervisors`,{userId,enabled:m.role!=="supervisor"});await refreshRoomState();closePanel();return}
 const endpoint={"remove-seat":"remove-seat","seat-ban":"seat-ban","seat-unban":"seat-unban","admin-mute":"admin-mute",kick:"kick",ban:"ban"}[action];
 if(!endpoint)return;
 if(["kick","ban","seat-ban"].includes(action)&&!confirm("تأكيد تنفيذ الإجراء؟"))return;
 await post(`/api/rooms/${roomId()}/${endpoint}`,{userId,muted:action==="admin-mute"?!m.adminMuted:undefined});
 await refreshRoomState();closePanel();toast("نُفذ الإجراء وسُجل في التدقيق");
}
async function showAdminList(kind){
 if(kind==="bans"){
  const bans=S.roomState.bans||[],seatBans=S.roomState.seatBans||[];
  openPanel("الحظر والمنع","رفع الحظر متاح للمالك والمشرفين حسب الصلاحيات",
   `<h3>محظورون من الغرفة</h3>${bans.map((b)=>`<article class="server-list-row"><div><strong>${esc(b.displayName)}</strong><small>${esc(b.reason||"")}</small></div><button type="button" data-unban="${esc(b.userId)}">رفع الحظر</button></article>`).join("")||"<p>لا أحد.</p>"}
    <h3>ممنوعون من المقاعد</h3>${seatBans.map((b)=>`<article class="server-list-row"><div><strong>${esc(b.displayName)}</strong><small>${esc(b.reason||"")}</small></div><button type="button" data-seat-unban="${esc(b.userId)}">رفع المنع</button></article>`).join("")||"<p>لا أحد.</p>"}`);
 }else if(kind==="reports"){
  const {reports}=await api(`/api/rooms/${roomId()}/reports`);
  openPanel("بلاغات الغرفة","مراجعة البلاغات الحقيقية",reports.map((r)=>`<article class="server-list-row"><div><strong>${esc(r.reason)}</strong><small>من ${esc(r.reporterName)}${r.targetName?` عن ${esc(r.targetName)}`:""} · ${r.status} · ${time(r.createdAt)}</small></div>${r.status==="open"?`<span class="server-row-actions"><button type="button" data-report-review="${esc(r.id)}" data-status="reviewed">تمت المراجعة</button><button type="button" data-report-review="${esc(r.id)}" data-status="dismissed">رفض</button></span>`:""}</article>`).join("")||"<p>لا بلاغات.</p>");
 }else if(kind==="audit"){
  const {audit}=await api(`/api/rooms/${roomId()}/audit`);
  openPanel("سجل التدقيق","عمليات الإدارة والهدايا المسجلة على السيرفر",audit.map((a)=>`<article class="server-list-row"><div><strong dir="ltr">${esc(a.action)}</strong><small>${esc(a.actorName||"")} · ${new Date(a.createdAt).toLocaleString("ar-EG")}</small></div></article>`).join("")||"<p>لا عمليات مسجلة.</p>");
 }else if(kind==="supervisors"){
  openPanel("مشرفو الغرفة","التعيين والإزالة للمالك فقط",S.roomState.members.filter((m)=>m.userId!==S.user.id).map((m)=>`<article class="server-list-row">${avatarHtml(m,"server-avatar")}<div><strong>${esc(m.displayName)}</strong><small>${roleLabel(m.role)}</small></div><button type="button" data-supervisor-toggle="${esc(m.userId)}">${m.role==="supervisor"?"إزالة الإشراف":"تعيين مشرف"}</button></article>`).join("")||"<p>لا أعضاء آخرون حاضرون.</p>");
 }else if(kind==="transfer-owner"){
  openPanel("نقل ملكية الغرفة","يجب ألا يملك المستلم غرفة أخرى",S.roomState.members.filter((m)=>m.userId!==S.user.id).map((m)=>`<article class="server-list-row">${avatarHtml(m,"server-avatar")}<div><strong>${esc(m.displayName)}</strong><small>${roleLabel(m.role)}</small></div><button type="button" data-transfer-owner="${esc(m.userId)}">نقل الملكية</button></article>`).join("")||"<p>لا أعضاء آخرون حاضرون.</p>");
 }
}
/* Real voice: WebRTC mesh through server signaling for trial/small rooms.
   If LiveKit keys are configured on the server, the client connects to the
   SFU with a server-issued token instead. No fake voice state is shown. */
const voice={
 peers:new Map(),stream:null,desired:false,muted:false,audioCtx:null,localAnalyser:null,
 levelTimer:null,livekit:null,livekitTrack:null,mode:"webrtc-mesh",status:"الصوت غير متصل",
 async config(){if(!S.voiceConfig)S.voiceConfig=await api("/api/voice-config");this.mode=S.voiceConfig.mode;return S.voiceConfig},
 canPublish(){return Boolean(S.roomState?.me?.seatNo&&!S.roomState.me.adminMuted)},
 async start(){
  if(!roomId())return;
  try{
   const cfg=await this.config();
   if(cfg.mode==="livekit"){await this.startLiveKit();return}
   this.status=cfg.turnConfigured?"WebRTC mesh مع TURN":"WebRTC mesh للتجربة/الغرف الصغيرة (بدون TURN)";
   this.sync();this.startLevelLoop();
  }catch(e){this.status=`تعذر بدء الصوت: ${e.message}`;toast(this.status)}
 },
 async startLiveKit(){
  const {url,token,canPublish}=await post(`/api/rooms/${roomId()}/voice-token`);
  const LK=await import("https://cdn.jsdelivr.net/npm/livekit-client@2/+esm");
  const room=new LK.Room({adaptiveStream:true,dynacast:true});
  this.livekit=room;this.mode="livekit";this.livekitCanPublish=canPublish;
  room.on(LK.RoomEvent.TrackSubscribed,(track,publication,participant)=>{
   if(track.kind!=="audio")return;
   const el=track.attach();el.dataset.voiceUser=participant.identity;el.autoplay=true;
   el.muted=S.muteAll||S.locallyMuted.has(participant.identity);
   document.body.appendChild(el);
  });
  room.on(LK.RoomEvent.TrackUnsubscribed,(track)=>track.detach().forEach((el)=>el.remove()));
  room.on(LK.RoomEvent.Disconnected,()=>{this.status="انقطع اتصال LiveKit؛ جارٍ محاولة الاستعادة";setTimeout(()=>{if(roomId())this.start()},2000)});
  await room.connect(url,token);
  this.status="متصل صوتياً عبر LiveKit SFU";
  this.startLevelLoop();await this.syncLiveKitPublish();
 },
 async syncLiveKitPublish(){
  if(!this.livekit)return;
  if(this.canPublish()!==this.livekitCanPublish){this.livekit.disconnect();this.livekit=null;this.livekitTrack=null;await this.startLiveKit();return}
  const should=this.desired&&this.canPublish()&&!this.muted;
  if(should&&!this.livekitTrack){
   const stream=await this.getStream();const track=stream.getAudioTracks()[0];
   this.livekitTrack=await this.livekit.localParticipant.publishTrack(track);
   await post(`/api/rooms/${roomId()}/mic-state`,{state:"on"});
  }else if(!should&&this.livekitTrack){
   await this.livekit.localParticipant.unpublishTrack(this.livekitTrack.track);this.livekitTrack=null;
   this.stopStream();
   await post(`/api/rooms/${roomId()}/mic-state`,{state:this.desired?"muted":"off"}).catch(()=>{});
  }
  updateMicButtons();
 },
 async getStream(){
  if(this.stream?.active)return this.stream;
  window.DreamLocal.stopLocalMicrophone();
  if(!navigator.mediaDevices?.getUserMedia)throw new Error(window.isSecureContext?"المتصفح لا يدعم الميكروفون":"الميكروفون يحتاج HTTPS أو localhost");
  try{this.stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true}})}
  catch(e){if(e?.name!=="OverconstrainedError"&&e?.name!=="ConstraintNotSatisfiedError")throw e;this.stream=await navigator.mediaDevices.getUserMedia({audio:true})}
  this.attachAnalyser(this.stream,null);
  return this.stream;
 },
 stopStream(){this.stream?.getTracks().forEach((t)=>t.stop());this.stream=null;this.localAnalyser=null;S.speaking.delete(S.user?.id)},
 attachAnalyser(stream,userId){
  try{
   this.audioCtx=this.audioCtx||new (window.AudioContext||window.webkitAudioContext)();
   const source=this.audioCtx.createMediaStreamSource(stream);
   const analyser=this.audioCtx.createAnalyser();analyser.fftSize=512;source.connect(analyser);
   if(userId){const peer=this.peers.get(userId);if(peer)peer.analyser=analyser}
   else this.localAnalyser=analyser;
  }catch{}
 },
 createPeer(userId){
  if(this.peers.has(userId))return this.peers.get(userId);
  const pc=new RTCPeerConnection({iceServers:S.voiceConfig?.iceServers||[]});
  const peer={pc,userId,polite:S.user.id>userId,makingOffer:false,ignoreOffer:false,pendingIce:[],audio:null,analyser:null,sender:null};
  this.peers.set(userId,peer);
  pc.addTransceiver("audio",{direction:"recvonly"});
  pc.onicecandidate=({candidate})=>{if(candidate)this.signal(userId,"ice",candidate.toJSON())};
  pc.ontrack=({streams})=>{
   const stream=streams[0];if(!stream)return;
   if(!peer.audio){peer.audio=document.createElement("audio");peer.audio.autoplay=true;peer.audio.dataset.voiceUser=userId;document.body.appendChild(peer.audio)}
   peer.audio.srcObject=stream;peer.audio.muted=S.muteAll||S.locallyMuted.has(userId);
   peer.audio.play().catch(()=>{});
   this.attachAnalyser(stream,userId);
  };
  pc.onnegotiationneeded=async()=>{
   try{peer.makingOffer=true;await pc.setLocalDescription();this.signal(userId,"offer",pc.localDescription)}
   catch(e){console.warn("WebRTC negotiation",e)}finally{peer.makingOffer=false}
  };
  pc.onconnectionstatechange=()=>{
   if(["failed","disconnected"].includes(pc.connectionState)){
    this.status=`اتصال الصوت مع أحد الأعضاء ${pc.connectionState==="failed"?"فشل":"انقطع"}؛ إعادة المحاولة`;
    setTimeout(()=>{if(roomId()&&memberById(userId)){this.closePeer(userId);this.createPeer(userId);this.sync()}},1500);
   }else if(pc.connectionState==="connected")this.status="الصوت متصل عبر WebRTC";
  };
  return peer;
 },
 closePeer(userId){const peer=this.peers.get(userId);if(!peer)return;peer.pc.close();peer.audio?.remove();this.peers.delete(userId);S.speaking.delete(userId)},
 async signal(toUserId,type,payload){try{await post(`/api/rooms/${roomId()}/signal`,{toUserId,type,payload})}catch{}},
 async onSignal({fromUserId,type,payload}){
  if(!roomId()||!memberById(fromUserId))return;
  const peer=this.createPeer(fromUserId),pc=peer.pc;
  try{
   if(type==="hangup"){this.closePeer(fromUserId);return}
   if(type==="ice"){
    if(pc.remoteDescription)await pc.addIceCandidate(payload);else peer.pendingIce.push(payload);
    return;
   }
   if(type==="offer"){
    const collision=peer.makingOffer||pc.signalingState!=="stable";
    peer.ignoreOffer=!peer.polite&&collision;
    if(peer.ignoreOffer)return;
    if(collision)await pc.setLocalDescription({type:"rollback"});
    await pc.setRemoteDescription(payload);
    for(const ice of peer.pendingIce.splice(0))await pc.addIceCandidate(ice).catch(()=>{});
    await pc.setLocalDescription();this.signal(fromUserId,"answer",pc.localDescription);
   }else if(type==="answer"){
    await pc.setRemoteDescription(payload);
    for(const ice of peer.pendingIce.splice(0))await pc.addIceCandidate(ice).catch(()=>{});
   }
  }catch(e){console.warn("WebRTC signal",e)}
 },
 async sync(){
  if(!S.mode||!roomId()||this.mode==="livekit"){if(this.mode==="livekit")this.syncLiveKitPublish().catch(()=>{});return}
  const others=S.roomState.members.filter((m)=>m.userId!==S.user.id).map((m)=>m.userId);
  for(const id of [...this.peers.keys()])if(!others.includes(id))this.closePeer(id);
  for(const id of others)this.createPeer(id);
  const shouldPublish=this.desired&&this.canPublish()&&!this.muted;
  if(shouldPublish){
   const stream=await this.getStream();const track=stream.getAudioTracks()[0];
   for(const peer of this.peers.values()){
    if(peer.sender)await peer.sender.replaceTrack(track);
    else peer.sender=peer.pc.addTrack(track,stream);
   }
  }else{
   for(const peer of this.peers.values())if(peer.sender)await peer.sender.replaceTrack(null);
   if(this.stream&&(!this.desired||!this.canPublish()))this.stopStream();
   else if(this.stream)this.stream.getAudioTracks().forEach((t)=>t.enabled=false);
  }
  if(this.stream&&shouldPublish)this.stream.getAudioTracks().forEach((t)=>t.enabled=true);
  updateMicButtons();
 },
 async toggleMic(){
  if(!S.roomState?.me?.seatNo){toast("اجلس على مقعد أو اطلب المايك أولاً");return}
  if(S.roomState.me.adminMuted){toast("أنت مكتوم إدارياً من إدارة الغرفة");return}
  if(!this.desired||this.muted){
   this.desired=true;this.muted=false;
   try{await this.getStream()}catch(e){this.desired=false;this.muted=false;updateMicButtons();toast(!window.isSecureContext?"الميكروفون يحتاج HTTPS أو localhost":e?.name==="NotAllowedError"?"تم رفض إذن الميكروفون؛ اسمح به من إعدادات المتصفح ثم حاول":"تعذر تشغيل الميكروفون");return}
   await this.sync();
   await post(`/api/rooms/${roomId()}/mic-state`,{state:"on"});
  }else{
   this.muted=true;await this.sync();
   await post(`/api/rooms/${roomId()}/mic-state`,{state:"muted"});
  }
  await refreshRoomState().catch(()=>{});
 },
 async stopMic(){
  this.desired=false;this.muted=false;await this.sync();
  if(roomId())await post(`/api/rooms/${roomId()}/mic-state`,{state:"off"}).catch(()=>{});
  updateMicButtons();
 },
 applyLocalMutes(){
  for(const peer of this.peers.values())if(peer.audio)peer.audio.muted=S.muteAll||S.locallyMuted.has(peer.userId);
  document.querySelectorAll("audio[data-voice-user]").forEach((el)=>{el.muted=S.muteAll||S.locallyMuted.has(el.dataset.voiceUser)});
 },
 startLevelLoop(){
  if(this.levelTimer)return;
  const data=new Uint8Array(256);
  this.levelTimer=setInterval(()=>{
   const level=(analyser)=>{if(!analyser)return 0;analyser.getByteTimeDomainData(data);let sum=0;for(const v of data)sum+=(v-128)**2;return Math.sqrt(sum/data.length)/128};
   const before=[...S.speaking].join(",");
   S.speaking.clear();
   if(this.desired&&!this.muted&&level(this.localAnalyser)>.035)S.speaking.add(S.user.id);
   for(const peer of this.peers.values())if(level(peer.analyser)>.035)S.speaking.add(peer.userId);
   if(this.livekit)for(const p of this.livekit.remoteParticipants.values())if(p.isSpeaking)S.speaking.add(p.identity);
   const bar=$("micLevelBar");if(bar)bar.style.width=`${Math.min(100,level(this.localAnalyser)*500)}%`;
   if(before!==[...S.speaking].join(","))document.querySelectorAll("[data-server-seat]").forEach((el)=>{
    const seat=S.roomState?.seats.find((s)=>s.seatNo===Number(el.dataset.serverSeat));
    el.classList.toggle("speaking",Boolean(seat?.userId&&S.speaking.has(seat.userId)));
   });
  },200);
 },
 stop(){
  for(const id of [...this.peers.keys()])this.closePeer(id);
  if(this.livekit){this.livekit.disconnect();this.livekit=null;this.livekitTrack=null}
  document.querySelectorAll("audio[data-voice-user]").forEach((el)=>el.remove());
  this.stopStream();this.desired=false;this.muted=false;S.speaking.clear();
  if(this.levelTimer)clearInterval(this.levelTimer);this.levelTimer=null;
  this.status="الصوت غير متصل";
 }
};
function updateMicButtons(){
 const btn=$("enableMicButton");if(!btn||!S.mode)return;
 const seated=Boolean(S.roomState?.me?.seatNo),adminMuted=Boolean(S.roomState?.me?.adminMuted);
 btn.setAttribute("aria-pressed",String(voice.desired&&!voice.muted));
 btn.querySelector("span").textContent=adminMuted?"مكتوم":voice.desired&&!voice.muted?"المايك يعمل":voice.desired?"مكتوم":"مايك";
 btn.title=!seated?"اجلس على مقعد لتفعيل المايك":adminMuted?"مكتوم إدارياً":"تشغيل/كتم الميكروفون";
 if(els.micStatus)els.micStatus.textContent=!seated?"اجلس على مقعد أو اطلب المايك. الصوت لا يُنشر وأنت خارج مقعد.":adminMuted?"إدارة الغرفة كتمت مايكك.":voice.desired&&!voice.muted?"ميكروفونك يُنشر الآن لبقية الغرفة.":voice.desired?"ميكروفونك مكتوم ولا يُنشر صوتك.":"الميك مغلق. لن يعمل إلا إذا ضغطت الزر.";
 const panel=$("micPanel");if(panel&&S.roomState)panel.hidden=false;
 if(els.micStart)els.micStart.textContent=voice.desired&&!voice.muted?"المايك يعمل":"تشغيل المايك";
 if(els.micMute){els.micMute.disabled=!voice.desired;els.micMute.textContent=voice.muted?"إلغاء الكتم":"كتم"}
 if(els.micStop)els.micStop.disabled=!voice.desired;
}
function showVoiceStatus(){
 openPanel("حالة الصوت",voice.status,`<div class="server-action-grid">
  <p>الوضع: <strong>${voice.mode==="livekit"?"LiveKit SFU":"WebRTC mesh"}</strong></p>
  <p>${S.voiceConfig?.turnConfigured?"TURN مهيأ على السيرفر.":"لا TURN مهيأ؛ قد يفشل الصوت خلف بعض الشبكات. الإنتاج يحتاج TURN أو SFU واستضافة HTTPS."}</p>
  <button type="button" data-server-action="toggle-mute-all">${S.muteAll?"إلغاء كتم كل الأصوات عندي":"كتم كل الأصوات عندي"}</button>
  <button type="button" data-server-action="reconnect-voice">إعادة اتصال الصوت</button></div>`);
}
function connectEvents(){
 if(S.events||!S.user)return;
 const events=new EventSource("/api/events");S.events=events;
 events.addEventListener("room_state",(e)=>{
  const data=JSON.parse(e.data);if(!S.roomState||data.room.id!==roomId())return;
  const wasSeated=Boolean(S.roomState.me?.seatNo);
  S.roomState=data;
  if(!data.members.some((m)=>m.userId===S.user.id)){toast("لم تعد داخل الغرفة");leaveRoom(false);return}
  renderRoom();voice.sync().catch(()=>{});
  if(wasSeated&&!data.me.seatNo)toast("تم إنزالك من المقعد وتوقف نشر مايكك");
 });
 events.addEventListener("message",(e)=>{
  const {message}=JSON.parse(e.data);
  if(message.roomId!==roomId()||S.messages.some((m)=>m.id===message.id))return;
  S.messages.push(message);renderChat();
 });
 events.addEventListener("message_deleted",(e)=>{
  const {messageId}=JSON.parse(e.data);S.messages=S.messages.filter((m)=>m.id!==messageId);renderChat();
 });
 events.addEventListener("gift",(e)=>{
  const data=JSON.parse(e.data);if(data.roomId!==roomId())return;
  refreshWallet().catch(()=>{});
  if(data.senderId!==S.user.id)window.DreamLocal.giftEffect();
 });
 events.addEventListener("notification",(e)=>{
  const n=JSON.parse(e.data);S.notifications.unshift(n);toast(n.title);
  if(S.roomState)renderRoom();
 });
 events.addEventListener("private_message",(e)=>{
  const {message,sender}=JSON.parse(e.data);
  toast(`رسالة خاصة من ${sender.displayName}`);
  if(S.privateUser?.id===sender.id&&!els.privateOverlay.hidden){S.privateUser.messages.push(message);renderPrivate()}
  refreshNotifications().catch(()=>{});
 });
 events.addEventListener("webrtc_signal",(e)=>voice.onSignal(JSON.parse(e.data)));
 events.addEventListener("room_deleted",(e)=>{
  if(JSON.parse(e.data).roomId===roomId()){toast("حذف صاحب الغرفة الغرفة");leaveRoom(false)}
 });
 events.onopen=async()=>{
  if(S.mode&&roomId()){
   try{S.roomState=await post(`/api/rooms/${roomId()}/heartbeat`);renderRoom();await loadRoomMessages();voice.sync()}
   catch{try{await enterRoom(roomId())}catch{}}
  }
 };
 events.onerror=()=>{if(S.roomState)toast("انقطع الاتصال اللحظي؛ تتم إعادة المحاولة تلقائياً")};
}
function disconnectEvents(){S.events?.close();S.events=null}
async function afterAuth(){
 renderAccount();connectEvents();
 await Promise.all([refreshRooms(),refreshWallet(),refreshNotifications(),
  api("/api/gifts").then((d)=>S.gifts=d.gifts),api("/api/voice-config").then((d)=>S.voiceConfig=d)]);
}
async function submitAuth(path){
 try{
  const data=await post(path,{displayName:els.name.value.trim(),email:els.email.value.trim(),password:els.password.value});
  S.user=data.user;els.password.value="";els.overlay.hidden=true;
  if(!S.mode)await setMode(true);else await afterAuth();
  toast(`مرحباً ${S.user.displayName}`);
 }catch(e){els.status.textContent=e.message}
}
async function setMode(server){
 if(server===S.mode&&S.available){renderAccount();if(server)renderRooms();return}
 if(S.roomState)await leaveRoom(true);
 S.mode=server;localStorage.setItem("dream-mode",server?"server":"local");
 window.DreamLocal.showHome();
 if(server){renderAccount();if(S.user)await afterAuth();else renderRooms()}
 else{
  document.body.dataset.serverMode="false";
  document.querySelectorAll("[data-server-field]").forEach((el)=>el.hidden=true);
  if(els.dailyCoins)els.dailyCoins.hidden=false;
  window.DreamLocal.renderLocalWallet();renderAccount();
  els.modeButton.textContent="وضع السيرفر";
 }
}
els.accountButton.addEventListener("click",()=>{els.overlay.hidden=false;renderAccount()});
els.close.addEventListener("click",()=>els.overlay.hidden=true);
els.overlay.addEventListener("click",(e)=>{if(e.target===els.overlay)els.overlay.hidden=true});
els.form.addEventListener("submit",(e)=>{e.preventDefault();submitAuth("/api/auth/login")});
els.register.addEventListener("click",()=>submitAuth("/api/auth/register"));
els.logout.addEventListener("click",async()=>{
 if(S.roomState)await leaveRoom(true);
 try{await post("/api/auth/logout")}catch{}
 disconnectEvents();S.user=null;S.wallet=null;S.rooms=[];S.notifications=[];
 renderAccount();renderRooms();toast("سجلت الخروج");
});
els.profileSave.addEventListener("click",async()=>{
 try{
  const data=await api("/api/me",{method:"PATCH",body:{displayName:els.name.value.trim(),avatarUrl:els.avatar.value.trim(),bio:els.bio.value.trim()}});
  S.user=data.user;renderAccount();if(S.roomState)await refreshRoomState();toast("حُفظ البروفيل");
 }catch(e){toast(e.message)}
});
els.modeButton?.addEventListener("click",()=>setMode(!S.mode).catch((e)=>toast(e.message)));

async function handleServerAction(action,target){
 if(action==="open-account")els.overlay.hidden=false;
 else if(action==="members")showMembers();
 else if(action==="requests")showRequests();
 else if(action==="notifications")await showNotifications();
 else if(action==="voice-status")showVoiceStatus();
 else if(action==="toggle-mute-all"){S.muteAll=!S.muteAll;voice.applyLocalMutes();showVoiceStatus()}
 else if(action==="reconnect-voice"){voice.stop();await voice.start();showVoiceStatus()}
 else if(action==="toggle-closed"){
  const closed=S.roomState.room.status==="closed";
  await post(`/api/rooms/${roomId()}/${closed?"reopen":"close"}`);await refreshRoomState();els.settingsForm.hidden=true;
 }else if(["bans","reports","audit","supervisors","transfer-owner"].includes(action))await showAdminList(action);
 else if(action==="report-room"){
  const reason=prompt("سبب الإبلاغ عن الغرفة:");if(!reason)return;
  await post(`/api/rooms/${roomId()}/reports`,{reason});toast("وصل البلاغ إلى إدارة الغرفة");
 }
}
document.addEventListener("click",async(e)=>{
 if(!S.mode)return;
 const stop=()=>{e.preventDefault();e.stopPropagation();e.stopImmediatePropagation()};
 try{
  const actionEl=e.target.closest("[data-server-action]");
  if(actionEl){stop();await handleServerAction(actionEl.dataset.serverAction,actionEl);return}
  const roomCard=e.target.closest("[data-server-room]");
  if(roomCard){stop();const room=S.rooms.find((r)=>r.id===roomCard.dataset.serverRoom);if(room)await joinRoom(room);return}
  const tab=e.target.closest("[data-room-section]");
  if(tab){stop();S.section=tab.dataset.roomSection;renderRooms();return}
  const viewTab=e.target.closest("[data-room-view]");
  if(viewTab&&S.roomState){stop();
   if(viewTab.dataset.roomView==="games")window.DreamLocal.openGames(S.roomState.room.name);
   else{window.DreamLocal.closeGamesToRoom(S.roomState.room.name);renderRoom()}
   return}
  const seatEl=e.target.closest("[data-server-seat]");
  if(seatEl&&S.roomState){stop();
   const seat=S.roomState.seats.find((s)=>s.seatNo===Number(seatEl.dataset.serverSeat));
   if(seat.userId)showMemberActions(seat.userId);
   else{
    S.selectedSeat=seat;els.seatMenuTitle.textContent=`مقعد ${seat.seatNo}${seat.locked?" — مقفل":""}`;
    els.seatMove.textContent=S.roomState.me.seatNo?"انتقال":"جلوس";els.seatMove.disabled=seat.locked;
    els.seatLock.textContent=seat.locked?"فتح":"إغلاق";els.seatLock.hidden=!isManager();
    els.seatMenu.hidden=false;
   }return}
  const deleteMsg=e.target.closest("[data-delete-message]");
  if(deleteMsg){stop();await post(`/api/rooms/${roomId()}/messages/${deleteMsg.dataset.deleteMessage}/delete`);S.messages=S.messages.filter((m)=>m.id!==deleteMsg.dataset.deleteMessage);renderChat();return}
  const reqAccept=e.target.closest("[data-request-accept]"),reqReject=e.target.closest("[data-request-reject]");
  if(reqAccept||reqReject){stop();const id=(reqAccept||reqReject).dataset.requestAccept||(reqReject).dataset.requestReject;
   await post(`/api/rooms/${roomId()}/mic-requests/${id}/${reqAccept?"accept":"reject"}`);await refreshRoomState();showRequests();return}
  const memberAction=e.target.closest("[data-member-action]");
  if(memberAction){stop();await moderate(memberAction.dataset.memberAction,memberAction.dataset.user);return}
  const unban=e.target.closest("[data-unban]"),seatUnban=e.target.closest("[data-seat-unban]");
  if(unban||seatUnban){stop();await post(`/api/rooms/${roomId()}/${unban?"unban":"seat-unban"}`,{userId:(unban||seatUnban).dataset.unban||(seatUnban).dataset.seatUnban});await refreshRoomState();await showAdminList("bans");return}
  const reportReview=e.target.closest("[data-report-review]");
  if(reportReview){stop();await post(`/api/rooms/${roomId()}/reports/${reportReview.dataset.reportReview}/review`,{status:reportReview.dataset.status});await showAdminList("reports");return}
  const supervisorToggle=e.target.closest("[data-supervisor-toggle]");
  if(supervisorToggle){stop();const m=memberById(supervisorToggle.dataset.supervisorToggle);
   await post(`/api/rooms/${roomId()}/supervisors`,{userId:m.userId,enabled:m.role!=="supervisor"});await refreshRoomState();await showAdminList("supervisors");return}
  const transfer=e.target.closest("[data-transfer-owner]");
  if(transfer){stop();if(!confirm("نقل ملكية الغرفة نهائياً؟"))return;
   await post(`/api/rooms/${roomId()}/transfer-owner`,{userId:transfer.dataset.transferOwner});await refreshRoomState();closePanel();toast("نُقلت الملكية");return}
  const userEl=e.target.closest("[data-server-user]");
  if(userEl&&S.roomState&&!e.target.closest("#profileOverlay")){stop();
   if(userEl.id==="roomOwnerProfileButton"||userEl.classList.contains("chat-sender"))await showProfile(userEl.dataset.serverUser);
   else showMemberActions(userEl.dataset.serverUser);
   return}
  const id=e.target.closest("button")?.id;
  if(!id)return;
  if(id==="createRoomToggle"){stop();
   if(!S.user){els.overlay.hidden=false;return}
   const own=S.rooms.find((r)=>r.ownerId===S.user.id);
   if(own){await enterRoom(own.id);els.settingsForm.hidden=false}
   else els.createForm.hidden=!els.createForm.hidden;
  }else if(id==="exitRoomButton"&&S.roomState){stop();await leaveRoom(true)}
  else if(id==="shareRoomButton"&&S.roomState){stop();
   const text=`غرفة Dream: ${S.roomState.room.name}\nالمعرف: ${roomId()}\n${location.origin}${location.pathname}`;
   try{await navigator.share({title:S.roomState.room.name,text})}catch{await navigator.clipboard?.writeText(text);toast("نُسخ معرف الغرفة ورابطها")}
  }else if(id==="roomSettingsToggle"&&S.roomState){stop();els.settingsForm.hidden=!els.settingsForm.hidden;fillSettings()}
  else if(id==="copyInviteButton"&&S.roomState){stop();await navigator.clipboard?.writeText(roomId());toast("نُسخ معرف الغرفة")}
  else if(id==="deleteRoomButton"&&S.roomState){stop();if(!confirm("حذف غرفتك نهائياً من السيرفر؟"))return;
   const rid=roomId();stopHeartbeat();voice.stop();S.roomState=null;await api(`/api/rooms/${rid}`,{method:"DELETE"});
   window.DreamLocal.showHome();renderAccount();await refreshRooms();toast("حُذفت الغرفة")}
  else if(id==="roomFollowButton"&&S.roomState){stop();await toggleFollow(S.roomState.room.ownerId)}
  else if(id==="roomPrivateButton"&&S.roomState){stop();await openPrivate(S.roomState.room.ownerId)}
  else if(id==="sidePrivateButton"&&S.roomState){stop();showMembers()}
  else if((id==="giftButton"||id==="sideGiftButton")&&S.roomState){stop();await showGifts()}
  else if(id==="raiseHandButton"&&S.roomState){stop();
   if(S.roomState.me.micRequest)await post(`/api/rooms/${roomId()}/mic-requests/${S.roomState.me.micRequest.id}/cancel`);
   else await post(`/api/rooms/${roomId()}/mic-requests`);
   await refreshRoomState()}
  else if((id==="toolbarGamesButton"||id==="sideGamesButton")&&S.roomState){stop();window.DreamLocal.openGames(S.roomState.room.name);toast("الألعاب بعملات لعب محلية منفصلة عن محفظة الهدايا")}
  else if(id==="toolbarMenuButton"&&S.roomState){stop();showMembers()}
  else if(id==="enableMicButton"&&S.roomState){stop();await voice.toggleMic()}
  else if(id==="micStartButton"&&S.roomState){stop();if(!voice.desired||voice.muted)await voice.toggleMic()}
  else if(id==="micMuteButton"&&S.roomState){stop();await voice.toggleMic()}
  else if(id==="micStopButton"&&S.roomState){stop();await voice.stopMic();await refreshRoomState()}
  else if(id==="soundToggleButton"&&S.roomState&&document.body.dataset.screen==="room"){stop();S.muteAll=!S.muteAll;voice.applyLocalMutes();toast(S.muteAll?"كتمت كل أصوات الغرفة عندك":"ألغيت كتم أصوات الغرفة")}
  else if(id==="seatMoveButton"&&S.selectedSeat){stop();
   await post(`/api/rooms/${roomId()}/seats/${S.selectedSeat.seatNo}/${S.roomState.me.seatNo?"move":"sit"}`);
   els.seatMenu.hidden=true;await refreshRoomState()}
  else if(id==="seatLockButton"&&S.selectedSeat){stop();
   await post(`/api/rooms/${roomId()}/seats/${S.selectedSeat.seatNo}/${S.selectedSeat.locked?"unlock":"lock"}`);
   els.seatMenu.hidden=true;await refreshRoomState()}
  else if(id==="seatMenuCancel"){stop();els.seatMenu.hidden=true}
  else if(id==="profileFollowButton"&&S.profileUser){stop();const following=await toggleFollow(S.profileUser.id);els.profileFollow.textContent=following?"إلغاء المتابعة":"متابعة"}
  else if(id==="profilePrivateButton"&&S.profileUser){stop();els.profileOverlay.hidden=true;await openPrivate(S.profileUser.id)}
 }catch(err){toast(err.message)}
},true);
document.addEventListener("submit",async(e)=>{
 if(!S.mode)return;
 const id=e.target.id;
 if(!["createRoomForm","joinRoomForm","roomSettingsForm","chatForm","privateForm"].includes(id))return;
 e.preventDefault();e.stopPropagation();e.stopImmediatePropagation();
 try{
  if(id==="createRoomForm"){
   if(!S.user){els.overlay.hidden=false;return}
   const data=await post("/api/rooms",{name:els.newName.value.trim(),description:els.newTopic.value.trim(),
    privacy:els.newPrivacy.value,password:els.newPassword.value,seatCount:Number(els.newSeatCount.value),
    imageUrl:els.newImage.value.trim(),backgroundUrl:els.newBackground.value.trim()});
   els.createForm.hidden=true;await refreshRooms();await enterRoom(data.room.id,els.newPassword.value);
  }else if(id==="joinRoomForm"){
   const wanted=els.joinCode.value.trim();
   const room=S.rooms.find((r)=>r.id===wanted);
   if(room)await joinRoom(room);
   else{const password=prompt("إذا كانت الغرفة خاصة أدخل كلمة السر، أو اتركها فارغة:");if(password!==null)await enterRoom(wanted,password)}
  }else if(id==="roomSettingsForm"){
   const body={name:els.settingsName.value.trim(),description:els.settingsTopic.value.trim(),
    privacy:els.settingsPrivacy.value,seatCount:Number(els.settingsSeatCount.value),
    imageUrl:els.settingsImage.value.trim(),backgroundUrl:els.settingsBackground.value.trim()};
   if(els.settingsPassword.value)body.password=els.settingsPassword.value;
   await api(`/api/rooms/${roomId()}`,{method:"PATCH",body});
   els.settingsForm.hidden=true;await refreshRoomState();await refreshRooms();toast("حُفظت إعدادات الغرفة على السيرفر");
  }else if(id==="chatForm"){
   const body=els.chatInput.value.trim();if(!body)return;
   const data=await post(`/api/rooms/${roomId()}/messages`,{body});
   els.chatInput.value="";
   if(!S.messages.some((m)=>m.id===data.message.id)){S.messages.push(data.message);renderChat()}
  }else if(id==="privateForm"){
   const body=els.privateInput.value.trim();if(!body||!S.privateUser)return;
   const data=await post(`/api/users/${S.privateUser.id}/messages`,{body});
   els.privateInput.value="";S.privateUser.messages.push(data.message);renderPrivate();
  }
 }catch(err){toast(err.message)}
},true);
els.newPrivacy.addEventListener("change",()=>{if(S.mode)els.newPasswordWrap.hidden=els.newPrivacy.value!=="private"});
document.addEventListener("visibilitychange",()=>{
 if(!document.hidden&&S.mode&&roomId())post(`/api/rooms/${roomId()}/heartbeat`).then((d)=>{S.roomState=d;renderRoom();voice.sync()}).catch(()=>{});
});
window.addEventListener("beforeunload",()=>voice.stop());
async function init(){
 try{
  await api("/api/health");S.available=true;
  try{S.user=(await api("/api/me")).user}catch{S.user=null}
  S.mode=localStorage.getItem("dream-mode")!=="local";
  if(S.mode){window.DreamLocal.showHome();renderAccount();if(S.user)await afterAuth();else renderRooms()}
  else renderAccount();
 }catch{S.available=false;S.mode=false;renderAccount()}
}
window.DreamServer={api,refresh:init,get user(){return S.user},get mode(){return S.mode},state:S,voice};
init();
})();
