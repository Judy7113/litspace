/* LitSearch meeting room. PeerJS handles the invitation channel only.
   Every admitted pair uses one WebRTC connection with stable audio/camera/slides slots. */
(() => {
'use strict';
const kinds = ['mic','cam','screen'];
const labels = ['麥克風','鏡頭','螢幕'];
const tokenRE = /^[a-f0-9]{32}$/;
const peerRE = /^lit[a-f0-9]{32}$/;
const MAX = 4;
const hex = a => Array.from(new Uint8Array(a), b=>b.toString(16).padStart(2,'0')).join('');
const random = () => hex(crypto.getRandomValues(new Uint8Array(16)));
const bytes = v => new TextEncoder().encode(v);
const validName = n => String(n||'').trim().replace(/[\u0000-\u001f\u202a-\u202e\u2066-\u2069]/g,'').slice(0,24) || '訪客';
const stop = stream => stream?.getTracks().forEach(t=>t.stop());
const displayOK = () => !!navigator.mediaDevices?.getDisplayMedia;
const $ = selector => document.querySelector(selector);
let room=null, invite='', nickname='', services, peerLib, bannerTimer;
const ignored = new Set();
const svg = {
  cam:'<rect x="2" y="5" width="13" height="14" rx="3"/><path d="M15 10l7-4v12l-7-4"/>',
  mic:'<rect x="9" y="2" width="6" height="13" rx="3"/><path d="M5 11a7 7 0 0014 0M12 18v4M9 22h6"/>',
  phone:'<path d="M4 3h4l2 5-3 2a16 16 0 007 7l2-3 5 2v4c-1 4-10 1-15-4S0 3 4 3Z"/>',
  end:'<path d="M2 16v-4Q12 4 22 12v4l-5 1-1-4q-4-1-8 0l-1 4z"/>',
  screen:'<rect x="2" y="3" width="20" height="15" rx="2"/><path d="M12 18v3m-5 0h10M12 14V7m-3 3 3-3 3 3"/>',
  view:'<path d="M9 4H4v5M15 4h5v5M4 15v5h5m11-5v5h-5"/>',
  min:'<path d="M5 12h14"/>', copy:'<rect x="8" y="8" width="12" height="13" rx="2"/><path d="M15 5V3H4v12h1"/>'
};
const glyph = (key,off=false) => '<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" fill="none">'+svg[key]+(off?'<path d="M2 2l20 20"/>':'')+'</svg>';
function init(env) {
  services=env;
  document.body.insertAdjacentHTML('beforeend','<section id="lsCall" aria-label="研究會議" hidden></section><aside id="lsRing" aria-live="polite" hidden></aside>');
  window.addEventListener('pagehide',()=>room?.end());
  document.addEventListener('input',e=>{if(e.target.id==='meeting-name')nickname=e.target.value;});
  document.addEventListener('click',e=>{
    const btn=e.target.closest('[data-meet]'); if(!btn)return;
    const act=btn.dataset.meet;
    if (act==='open') {
      if(room) room.minimize(false);
      else if(location.hash==='#/meet') $('#meeting-name')?.focus();
      else location.hash='#/meet';
    } else if (['cam','mic','screen','listen'].includes(act)) {
      if(room) {room.minimize(false); if(act==='screen'&&!room.local[2])room.toggle(2);return;}
      const pid=btn.dataset.project || '';
      const name=validName($('#meeting-name')?.value || env.name());
      if(!window.RTCPeerConnection || !window.isSecureContext || !window.crypto?.subtle) return env.toast('請使用支援通話的瀏覽器並以 HTTPS 開啟網站');
      if(act==='screen'&&!displayOK())return env.toast('這個瀏覽器無法發起螢幕分享，請改用電腦版 Chrome 或 Edge',5000);
      room=new Room(name,pid,location.hash==='#/meet'?invite:'');
      room.start(act);
    } else if(act==='new') { invite=''; env.render(); }
    else room?.command(act,btn.dataset.who);
  });
  document.addEventListener('submit',e=>{
    if(!e.target.matches('#enter-call'))return;
    e.preventDefault();
    const raw=e.target.elements.link.value.trim();
    const key=raw.replace(/^.*#\/meet\//,'');
    if(!tokenRE.test(key))return env.toast('請貼上完整的 LitSearch 會議連結');
    invite=key;env.render();
  });
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&room&&!room.box.classList.contains('mini')&&$('#sheetWrap').hidden)room.minimize(true);});
}
function meetingPage(key) {
  if(key) {
    history.replaceState(history.state,'','#/meet');
    invite=tokenRE.test(key)?key:'';
    if(!invite)services.toast('連結格式不完整，請重新複製');
  }
  if(room)return ['研究會議','<div class="meet-lobby"><h2>會議進行中</h2><p>可以切換到專案或 PDF 繼續討論。會議控制列會留在畫面上。</p><div class="hstack"><button class="btn" data-meet="open">回到會議</button><a class="btn soft" href="#/projects">我的專案</a><a class="btn soft" href="#/library">我的書庫</a></div></div>'];
  const intro=invite?'已收到邀請，選擇加入方式後，等候主持人允許。':'先選一種方式，再複製會議連結給對方。通話時可以隨時切換。';
  const choices=[['cam','cam','視訊通話','鏡頭與麥克風'],['mic','phone','語音通話','只開麥克風'],['screen','screen','分享螢幕',displayOK()?'只分享選取的畫面':'請在電腦上分享']];
  return ['研究會議','<div class="meet-lobby"><div class="eyebrow">LitSearch AI　/　研究會議</div><h2>'+(invite?'加入會議':'研究會議')+'</h2><p>'+intro+'</p>'+
    '<label class="meet-name">顯示名稱<input class="field" maxlength="24" id="meeting-name" autocomplete="off" value="'+services.esc(nickname || services.name())+'"></label>'+
    '<div class="meet-modes">'+choices.map(([a,i,n,help])=>'<button data-meet="'+a+'" '+(a==='screen'&&!displayOK()?'disabled':'')+'><span>'+glyph(i)+'</span><b>'+n+'</b><small>'+help+'</small></button>').join('')+'</div>'+
    '<div class="hstack"><button class="btn soft" data-meet="listen">'+(invite?'只收聽與觀看':'先建立會議連結')+'</button>'+
    (invite?'<button class="btn plain" data-meet="new">改為發起新會議</button>':'')+'</div>'+
    (!invite?'<form id="enter-call"><label for="meeting-url">已有會議連結？</label><div><input class="field" required id="meeting-url" type="text" name="link" placeholder="貼上會議連結"><button class="btn">加入</button></div></form>':'')+
    '<div class="meet-info"><b>最多 4 人 · 免安裝 · 免登入</b><p>使用網路通話，無法撥打電話號碼。縮小會議即可繼續閱讀 PDF 或編輯整理表。分享螢幕時，請確認畫面中沒有私人資訊。</p><p>由 PeerJS 協助連線，音訊與畫面透過 WebRTC 傳送。參與者可能看見彼此的網路位址。只把連結給信任的人，主持人離開後會議結束。</p></div></div>'];
}
function projectButtons(pid) {
  const attr=' data-project="'+services.esc(pid)+'"';
  return '<div class="meet-strip"><b>研究會議</b><button data-meet="cam"'+attr+'>'+glyph('cam')+'視訊通話</button><button data-meet="mic"'+attr+'>'+glyph('phone')+'語音通話</button><button data-meet="screen"'+attr+'>'+glyph('screen')+'分享螢幕</button><button data-meet="listen"'+attr+'>建立連結</button></div>';
}
function incoming(teams,uid) {
  const box=$('#lsRing'); if(!box)return;
  box.hidden=true; clearTimeout(bannerTimer);
  if(!uid||room)return;
  for(const team of teams) for(const [from,m] of Object.entries(team.rings||{})) {
    if(!m || from===uid || !team.memberIds.includes(from)||!tokenRE.test(m.token)||ignored.has(m.token))continue;
    const left=m.time+90000-Date.now();
    if(!(left>0&&left<100000))continue;
    const esc=services.esc;
    box.innerHTML='<b>'+esc(team.name)+' · 收到會議邀請</b><p>'+esc(team.members[from]?.name||'組員')+' 邀請你加入網路通話</p><div class="hstack"><button class="btn soft">略過</button><button class="btn">查看邀請</button></div>';
    box.hidden=false;
    box.onclick=e=>{
      const b=e.target.closest('button');if(!b)return;
      ignored.add(m.token);box.hidden=true;
      if(!b.classList.contains('soft')) {invite=m.token;if(location.hash==='#/meet')services.render();else location.hash='#/meet';}
    };
    bannerTimer=setTimeout(()=>{box.hidden=true;},left); return;
  }
}
class Room {
  constructor(name,project,invitation) {
    this.name=name;this.project=project;this.host=!invitation;this.token=invitation||random();
    this.id='lit'+random();this.box=$('#lsCall');this.local=[null,null,null];this.busy=new Set();
    this.active=false;this.dead=false;this.links=new Map();this.channels=new Map();
    this.people=[];this.requests=new Map();this.tiles=new Map();this.timers=new Set();
  }
  later(fn,ms) {
    const timer=setTimeout(()=>{this.timers.delete(timer);if(!this.dead)fn();},ms);
    this.timers.add(timer);return timer;
  }
  async start(mode) {
    $('#lsRing').hidden=true;
    this.mount();
    if(location.hash==='#/meet')services.render();
    this.connectTimer=this.later(()=>this.end('連線逾時，請檢查網路後再試。'),30000);
    // getDisplayMedia needs the original click, before any script load or await.
    if(mode!=='listen')this.capture(mode==='cam'?[0,1]:[kinds.indexOf(mode)]);
    try {
      this.key=await crypto.subtle.importKey('raw',bytes(this.token),{name:'HMAC',hash:'SHA-256'},false,['sign']);
      this.owner='lit'+hex(await crypto.subtle.digest('SHA-256',bytes(this.token))).slice(0,32);
      if(this.dead)return;
      if(this.host){this.dropTile(this.id);this.id=this.owner;this.tile(this.id,this.name);this.update();}
      if(!window.Peer)await (peerLib ||= services.loadScript('vendor/peerjs.min.js').catch(e=>{peerLib=null;throw e;}));
      if(this.dead)return;
      const peer=this.peer=new window.Peer(this.id,{secure:true,debug:0});
      peer.on('open',()=>{
        if(this.dead)return;
        if(this.host) {clearTimeout(this.connectTimer);this.active=true;this.publish();}
        else if(!this.channels.size){
          this.status('正在聯絡主持人…');
          this.channel(peer.connect(this.owner,{reliable:true,serialization:'json'}));
        }
      });
      peer.on('connection',c=>this.host?this.channel(c):c.close());
      peer.on('call',c=>c.close());
      peer.on('error',err=>{
        if(this.dead)return;
        if(!this.active)return this.end(err.type==='peer-unavailable'?'找不到會議，主持人可能已離開。':'無法建立連線，請確認網路或稍後重試。');
        this.hint('有連線中斷，請確認網路。若無法重連，請重新加入。');
      });
      peer.on('disconnected',()=>{if(!this.dead)this.later(()=>{if(peer.disconnected&&!peer.destroyed)peer.reconnect();},1800);});
    } catch(e){if(!this.dead)this.end('通話元件載入失敗，請重新整理後再試。');}
  }
  async proof(msg) { return hex(await crypto.subtle.sign('HMAC',this.key,bytes(msg))); }
  channel(c) {
    if(!c||this.dead||!peerRE.test(c.peer)||this.channels.has(c.peer)||this.channels.size>=8){c?.close();return;}
    const id=c.peer;this.channels.set(id,c);
    const timeout=this.later(()=>{if(!c.admitted)c.close();},105000);
    let nonce,reply;
    c.on('open',()=>{
      if(this.host){nonce=random();c.send({type:'challenge',nonce});}
    });
    c.on('close',()=>{
      clearTimeout(timeout);if(this.dead||this.channels.get(id)!==c)return;
      this.channels.delete(id);this.requests.delete(id);
      if(!this.host)return this.end(this.active?'主持人已結束會議或連線中斷。':'未能加入，請確認會議連結及網路。');
      this.publish();this.waiting();
    });
    c.on('error',()=>c.close());
    c.on('data',async m=>{
      if(this.dead || !m || typeof m!=='object'||this.channels.get(id)!==c)return;
      if(!c.admitted) {
        if(this.host && m.type==='knock' && nonce && tokenRE.test(m.reply)) {
          const challenge=nonce;nonce=null;
          if(m.proof!==await this.proof('join'+challenge+m.reply+id))return c.close();
          if(this.dead||!c.open)return;
          c.name=validName(m.name);
          c.proof=await this.proof('accept'+m.reply+id);
          if(this.dead||!c.open)return;
          if(this.people.length>=MAX)return this.reject(c,'會議已滿，最多 4 人。');
          this.requests.set(id,c);c.send({type:'wait'});this.waiting();
        } else if(!this.host && m.type==='challenge' && tokenRE.test(m.nonce)&&!reply) {
          reply=random();
          const proof=await this.proof('join'+m.nonce+reply+this.id);
          if(c.open)c.send({type:'knock',reply,proof,name:this.name});
        } else if(!this.host && m.type==='wait') {
          this.status('等候主持人允許加入…'); clearTimeout(this.connectTimer);
        } else if(!this.host && m.type==='reject')this.end(String(m.reason).slice(0,70));
        else if(!this.host && m.type==='admit' && reply && m.proof===await this.proof('accept'+reply+this.id)){
          if(!c.open||this.dead)return;
          c.admitted=true;this.active=true;clearTimeout(this.connectTimer);c.send({type:'ready'});
        }
        return;
      }
      if(this.host&&m.type==='ready') {c.ready=true;this.publish();return;}
      if(!this.host&&m.type==='roster') {this.roster(m.people);return;}
      if(!this.host&&m.type==='end')return this.end('主持人已結束會議。');
      if(this.host&&m.type==='leave')return c.close();
      if(m.type==='signal'){
        if(this.host) {
          if(!c.ready || !peerRE.test(m.to) || id===m.to)return;
          if(m.to!==this.id)return this.forward(id,m.to,m.packet);
          this.receive(id,m.packet);
        }else this.receive(m.from,m.packet);
      }
    });
  }
  reject(c,reason='主持人未接受這次加入請求。') {
    this.requests.delete(c.peer);this.waiting();
    if(c.open)c.send({type:'reject',reason});
    this.later(()=>c.close(),400);
  }
  admit(id) {
    const c=this.requests.get(id);if(!c?.open)return;
    if([...this.channels.values()].filter(x=>x.admitted).length>=MAX-1)return this.reject(c,'會議已滿，最多 4 人。');
    this.requests.delete(id);c.admitted=true;c.send({type:'admit',proof:c.proof});this.waiting();
    this.later(()=>{if(!c.ready)c.close();},15000);
  }
  publish() {
    const users=[{id:this.id,name:this.name}];
    for(const [id,c] of this.channels)if(c.ready&&c.open)users.push({id,name:c.name});
    for(const c of this.channels.values())if(c.ready&&c.open)c.send({type:'roster',people:users});
    this.roster(users);
  }
  roster(users) {
    if(!Array.isArray(users)||users.length>MAX||!users.some(u=>u.id===this.id)||users.some(u=>!peerRE.test(u.id)))return;
    this.people=users;
    if(!this.started&&users.length>1){
      this.started=Date.now();
      const tick=()=>{
        if(this.dead)return;
        const s=Math.floor((Date.now()-this.started)/1000);
        this.box.querySelector('[data-time]').textContent=String(Math.floor(s/60)).padStart(2,'0')+':'+String(s%60).padStart(2,'0');
      };
      tick();this.clock=setInterval(tick,1000);
    }
    for(const [id,l] of this.links)if(!users.some(u=>u.id===id)){
      this.links.delete(id);l.pc.close();this.dropTile(id);
    }
    for(const user of users) {
      this.tile(user.id,validName(user.name));
      if(user.id!==this.id&&!this.links.has(user.id))this.pair(user.id);
    }
    this.update();
    this.status(users.length===1?'等候其他人加入':users.length+' 人在會議中');
    this.box.querySelector('[data-invite]').hidden=!this.host;
  }
  forward(from,to,packet) {
    const channel=this.channels.get(this.host?to:this.owner);
    if(channel?.open&&channel.admitted)channel.send({type:'signal',from,to,packet});
  }
  receive(id,packet) {
    const link=this.links.get(id); if(!link||!packet)return;
    link.queue=link.queue.then(async()=>{
      if(this.dead||link.pc.signalingState==='closed')return;
      const pc=link.pc;
      if(packet.sdp){
        await pc.setRemoteDescription(packet.sdp);
        if(packet.sdp.type==='offer'){
          link.slots=pc.getTransceivers().slice(0,3);
          link.slots.forEach(t=>t.direction='sendrecv');
          await this.attach(link);
          await pc.setLocalDescription(await pc.createAnswer());
          this.forward(this.id,id,{sdp:pc.localDescription});
        }
        for(const candidate of link.ice.splice(0))await pc.addIceCandidate(candidate);
      }else if(packet.ice) {
        if(pc.remoteDescription)await pc.addIceCandidate(packet.ice);else link.ice.push(packet.ice);
      }else if(Array.isArray(packet.on)){
        link.on=packet.on.slice(0,3).map(Boolean);this.update();
      }
    }).catch(()=>{if(!this.dead && this.links.has(id))this.hint('有一位成員連線失敗，請對方重新加入。');});
  }
  pair(id) {
    const pc=new RTCPeerConnection(this.peer.options.config);
    const link={id,pc,slots:[],remote:[null,null,null],on:[],queue:Promise.resolve(),ice:[]};
    this.links.set(id,link);
    pc.onicecandidate=e=>{if(e.candidate)this.forward(this.id,id,{ice:e.candidate.toJSON()});};
    pc.ontrack=e=>{
      const i=pc.getTransceivers().indexOf(e.transceiver);
      if(i<0||i>=3)return;
      link.remote[i]=new MediaStream([e.track]);
      e.track.onunmute=()=>this.update();this.update();
    };
    pc.onconnectionstatechange=()=>{
      if(this.dead||!this.links.has(id))return;
      if(pc.connectionState==='connected')this.sendState(link);
      if(pc.connectionState==='failed')this.hint('部分連線受阻，可請對方改用其他網路後重新加入。');
      this.update();
    };
    if(this.id<id)link.queue=link.queue.then(async()=>{
      link.slots=['audio','video','video'].map(kind=>pc.addTransceiver(kind,{direction:'sendrecv'}));
      await this.attach(link);
      await pc.setLocalDescription(await pc.createOffer());
      this.forward(this.id,id,{sdp:pc.localDescription});
    }).catch(()=>{if(!this.dead)this.hint('媒體連線失敗，請重新加入。');});
    this.sendState(link);
  }
  sendState(link) {this.forward(this.id,link.id,{on:this.local.map(Boolean)});}
  attach(link) {return Promise.all(link.slots.map((tr,i)=>tr.sender.replaceTrack(this.local[i]?.getTracks()[0]||null)));}
  changed() {
    if(this.dead)return;
    for(const link of this.links.values()){
      this.sendState(link);this.attach(link).catch(()=>{if(!this.dead)this.hint('無法切換媒體，請關閉再重試。');});
    }
    this.update();
  }
  toggle(i) {
    if(this.busy.has(i))return;
    if(this.local[i]){stop(this.local[i]);this.local[i]=null;this.changed();}
    else this.capture([i]);
  }
  async capture(indices) {
    indices.forEach(i=>this.busy.add(i));this.hint('');this.update();
    try {
      const stream=indices.includes(2)
        ?await navigator.mediaDevices.getDisplayMedia({video:{frameRate:{ideal:15,max:30}},audio:false})
        :await navigator.mediaDevices.getUserMedia({audio:indices.includes(0)?{echoCancellation:true,noiseSuppression:true}:false,video:indices.includes(1)?{width:{ideal:640},height:{ideal:360},frameRate:{ideal:20}}:false});
      if(this.dead)return stop(stream);
      for(const i of indices) {
        const track=i===0?stream.getAudioTracks()[0]:stream.getVideoTracks()[0];if(!track)continue;
        this.local[i]=new MediaStream([track]);
        track.onended=()=>{if(this.local[i]?.getTracks()[0]===track){this.local[i]=null;this.changed();}};
      }
      if(indices.includes(2))this.minimize(true);
    } catch(e) {
      if(this.dead)return;
      const n=indices.map(i=>labels[i]).join('與');
      this.hint(e.name==='NotAllowedError'||e.name==='AbortError'?n+'未開啟，可再按一次授權。':n+'無法使用，請確認裝置與瀏覽器權限。');
    } finally {indices.forEach(i=>this.busy.delete(i));this.changed();}
  }
  mount() {
    const b=this.box;
    b.hidden=false;b.className='stage';
    b.innerHTML='<div class="call-head"><div><b>研究會議</b><span data-status role="status">正在連線…</span><span data-time></span></div><div><button data-meet="stage" aria-label="切換大小" title="切換大小">'+glyph('view')+'</button><button data-meet="min" aria-label="縮小會議" title="縮小會議">'+glyph('min')+'</button></div></div>'+
      '<div data-waiting></div><div data-hint role="status"></div>'+
      '<div class="call-grid"></div>'+
      '<div class="call-actions">'+kinds.map((key,i)=>'<button data-meet="toggle" data-who="'+i+'"></button>').join('')+
      '<button class="hangup" data-meet="leave">'+glyph('end')+'<span>'+(this.host?'結束':'離開')+'</span></button></div>'+
      '<div data-invite hidden><label class="ls-link" hidden>會議連結<input readonly spellcheck="false" autocomplete="off" aria-label="會議連結"></label><button data-meet="copy">'+glyph('copy')+'複製會議連結</button>'+
      (services.team(this.project)?'<button data-meet="ring">'+glyph('phone')+'呼叫組員</button>':'')+'</div>'+
      '<div class="call-note">僅將連結傳給信任的人。主持人離開後會議結束。</div>';
    this.grid=b.querySelector('.call-grid');
    this.tile(this.id,this.name);
    this.box.querySelector('[data-meet=min]').focus({preventScroll:true});
    this.update();
  }
  status(msg) {if(!this.dead)this.box.querySelector('[data-status]').textContent=msg;}
  hint(msg) {if(!this.dead)this.box.querySelector('[data-hint]').textContent=msg;}
  waiting() {
    if(this.dead)return;
    const p=this.box.querySelector('[data-waiting]');
    p.innerHTML=[...this.requests].map(([id,c])=>'<div><span>'+services.esc(c.name)+' 想加入</span><button data-meet="reject" data-who="'+id+'">拒絕</button><button data-meet="admit" data-who="'+id+'">允許</button></div>').join('');
  }
  tile(id,name) {
    if(this.tiles.has(id))return;
    const card=document.createElement('div');card.className='call-tile';
    card.innerHTML='<b data-initial></b><video muted playsinline autoplay></video><span data-who-label></span>';
    card.querySelector('b').textContent=Array.from(name)[0];
    const screen=document.createElement('div');screen.className='call-display';screen.hidden=true;
    screen.innerHTML='<video muted playsinline autoplay></video><span></span><button data-meet="expand" aria-label="放大分享畫面">'+glyph('view')+'</button>';
    screen.querySelector('span').textContent=name+' 的螢幕';
    screen.querySelector('button').dataset.who=id;
    if(this.host&&id!==this.id) {
      const remove=document.createElement('button');
      remove.dataset.meet='remove';remove.dataset.who=id;
      remove.setAttribute('aria-label','移除 '+name);remove.title='移除 '+name;
      remove.textContent='移除';card.appendChild(remove);
    }
    const audio=document.createElement('audio');audio.autoplay=true;
    this.grid.prepend(screen);this.grid.append(card,audio);
    this.tiles.set(id,{card,name,screen,audio});
  }
  dropTile(id) {
    const t=this.tiles.get(id);if(!t)return;
    t.audio.srcObject=null;
    [t.card,t.screen,t.audio].forEach(x=>x.remove());this.tiles.delete(id);
  }
  play(el,stream) {
    if(el.srcObject===stream)return;
    el.srcObject=stream;
    if(stream)el.play().catch(e=>{
      if(!this.dead&&e.name==='NotAllowedError'&&!this.box.querySelector('[data-sound]')){
        const btn=document.createElement('button');btn.textContent='播放通話聲音';btn.dataset.sound='';
        btn.onclick=()=>{this.grid.querySelectorAll('audio,video').forEach(v=>{if(v.srcObject)v.play().catch(()=>{});});btn.remove();};
        this.grid.before(btn);
      }
    });
  }
  update() {
    if(this.dead)return;
    kinds.forEach((key,i)=>{
      const button=this.box.querySelector('[data-meet=toggle][data-who="'+i+'"]');
      const on=!!this.local[i];
      const label=this.busy.has(i)?'授權中':i===2?(on?'停止分享':'分享螢幕'):i===1?(on?'關閉鏡頭':'開啟鏡頭'):(on?'靜音':'開啟麥克風');
      button.innerHTML=glyph(key,i!==2&&!on)+'<span>'+label+'</span>';
      button.setAttribute('aria-label',label);button.title=label;button.setAttribute('aria-pressed',on);
      button.disabled=this.busy.has(i)||(i===2&&!displayOK());
    });
    this.box.classList.toggle('sharing',!!this.local[2]);
    this.grid.classList.toggle('multi',this.tiles.size>1);
    this.grid.dataset.count=this.tiles.size;
    for(const [id,t] of this.tiles){
      const mine=id===this.id;const link=this.links.get(id);
      if(!mine&&!link)continue;
      const sources=mine?this.local:link.remote;
      const on=mine?this.local.map(Boolean):link.on;
      const connected=mine||link.pc.connectionState==='connected';
      t.card.querySelector('[data-who-label]').textContent=t.name+(mine?'（你）':'')+(!connected?' · '+(link.pc.connectionState==='failed'?'連線失敗':'連線中'):!on[0]?' · 已靜音':'');
      const video=t.card.querySelector('video');
      video.hidden=!on[1];t.screen.hidden=!on[2];
      this.play(video,on[1]?sources[1]||null:null);
      this.play(t.screen.querySelector('video'),on[2]?sources[2]||null:null);
      if(!mine)this.play(t.audio,on[0]?sources[0]||null:null);
    }
    const displays=[...this.tiles.values()].filter(t=>!t.screen.hidden);
    if(!displays.some(t=>t.screen.classList.contains('focus-view'))) {
      this.tiles.forEach(t=>t.screen.classList.remove('focus-view'));
      displays[0]?.screen.classList.add('focus-view');
    }
    if(!displays.length)this.box.classList.remove('expanded');
    this.grid.classList.toggle('has-screen',!!displays.length);
  }
  minimize(flag) {
    if(this.dead)return;
    this.box.classList.toggle('mini',flag);this.box.classList.remove('expanded');
    this.box.classList.toggle('stage',!flag);
    this.box.querySelector('[data-meet=stage]').hidden=flag;
    const btn=this.box.querySelector('[data-meet=min]');
    btn.title=flag?'展開會議':'縮小會議';
    btn.innerHTML=glyph(flag?'view':'min');btn.setAttribute('aria-label',flag?'展開會議':'縮小會議');
  }
  async command(act,id) {
    if(act==='toggle')this.toggle(+id);
    if(act==='min')this.minimize(!this.box.classList.contains('mini'));
    if(act==='stage'){this.box.classList.remove('expanded');this.box.classList.toggle('stage');}
    if(act==='expand'){
      const tile=this.tiles.get(id);if(!tile)return;
      if(!tile.screen.classList.contains('focus-view')){
        this.tiles.forEach(t=>t.screen.classList.remove('focus-view'));
        tile.screen.classList.add('focus-view');this.box.classList.add('stage');
      }else if(this.box.classList.contains('stage')){
        this.box.classList.toggle('expanded');
      }else this.box.classList.add('stage');
    }
    if(act==='copy'&&this.host&&this.active){
      const link=location.origin+location.pathname+'#/meet/'+this.token;
      const button=this.box.querySelector('[data-meet=copy]');
      const field=this.box.querySelector('.ls-link input');
      field.value=link;
      field.parentElement.hidden=false;
      field.onfocus=field.onclick=()=>field.select();
      let copied=false;
      try {
        if(navigator.clipboard?.writeText){
          await navigator.clipboard.writeText(link);
          copied=true;
        }else{
          field.focus();field.select();
          copied=document.execCommand('copy');
        }
      } catch {}
      if(this.dead)return;
      field.focus();field.select();
      button.textContent=copied?'已複製連結':'請手動複製';
      services.toast(copied?'已複製會議連結。也可以直接選取連結複製。':'連結已選取，請手動複製後傳給對方。');
      this.later(()=>{button.innerHTML=glyph('copy')+'複製會議連結';},2300);
    }
    if(act==='remove'&&this.host){
      const c=this.channels.get(id);
      if(c?.admitted&&confirm('將「'+c.name+'」移出會議？'))c.close();
    }
    if(act==='admit')this.admit(id);
    if(act==='reject'&&this.requests.has(id))this.reject(this.requests.get(id));
    if(act==='leave')this.end(this.host?'已結束會議':'已離開會議');
    if(act==='ring'&&this.host&&this.active){
      const button=this.box.querySelector('[data-meet=ring]');button.disabled=true;
      this.rang=true;this.hint('正在呼叫共用專案的組員…');
      try {
        await services.ring(this.project,this.token);
        this.hint('已發出邀請，90 秒內開著網站的組員可接聽。');
        this.later(()=>{button.disabled=false;this.hint('');services.cancel(this.project,this.token);},90000);
      }catch{this.hint('無法呼叫，請改用會議連結邀請組員。');button.disabled=false;}
    }
  }
  end(msg) {
    if(this.dead)return;
    this.dead=true;clearInterval(this.clock);this.timers.forEach(t=>clearTimeout(t));
    for(const c of this.channels.values())if(c.open)c.send({type:this.host?'end':'leave'});
    this.local.forEach(stop);
    this.links.forEach(l=>l.pc.close());
    this.tiles.forEach((_,id)=>this.dropTile(id));
    this.box.hidden=true;this.box.replaceChildren();room=null;
    if(this.rang)services.cancel(this.project,this.token);
    setTimeout(()=>this.peer?.destroy(),180);
    if(location.hash==='#/meet')services.render();
    if(msg)services.toast(msg,4800);
  }
}
window.LitMeet={init,meetingPage,projectButtons,incoming};
})();
