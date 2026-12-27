/* LitSpace meeting room. PeerJS handles the invitation channel only.
   Every admitted pair uses one WebRTC connection with stable audio/camera/slides slots. */
(() => {
'use strict';
const kinds = ['mic','cam','screen'];
const labels = ['麥克風','鏡頭','螢幕'];
const tokenRE = /^[a-f0-9]{32}$/;
const peerRE = /^lit[a-f0-9]{32}$/;
const REACTS = ['👍','👏','😂','❤️','🎉','🤔'];
const STICKERS = ["🎉|太棒了！","💯|完美引用","📈|顯著了！p<.05","😵|p 值不顯著…","🧪|實驗成功","💡|靈感來了","📚|讀到天荒地老","🍵|茶（查）文獻中","🌽|玉（遇）見好文獻","🐳|鯨（驚）喜！","🐮|你真牛","🦑|魷（有）問題問我","🦆|鴨力山大","🍑|桃（逃）不過 deadline","🐝|蜂（瘋）狂趕稿","🐑|羊（佯）裝很懂","🍋|檸檬了，好想中稿","☕|咖啡因續命中","🦉|熬夜貓頭鷹","🐢|進度龜速中","🧠|腦袋當機","🤔|這有文獻嗎？","📊|數據會說話","🙏|求老師手下留情","🫡|遵命，教授","👀|我看看","✅|收到！","🎓|畢業在望"];
const hex = a => Array.from(new Uint8Array(a), b=>b.toString(16).padStart(2,'0')).join('');
const random = () => hex(crypto.getRandomValues(new Uint8Array(16)));
const bytes = v => new TextEncoder().encode(v);
const validName = n => String(n||'').trim().replace(/[\u0000-\u001f\u202a-\u202e\u2066-\u2069]/g,'').slice(0,24) || '訪客';
const stop = stream => stream?.getTracks().forEach(t=>t.stop());
const displayOK = () => !!navigator.mediaDevices?.getDisplayMedia;
const $ = selector => document.querySelector(selector);
let room=null, invite='', nickname='', services, peerLib, bannerTimer;
const ignored = new Set();
const clampAv = n => (Number.isInteger(+n)&&+n>=0&&+n<10000)?+n:0;
const face = (n,size) => services.avatarHtml?services.avatarHtml(clampAv(n),size):'';
const svg = {
  cam:'<rect x="2" y="5" width="13" height="14" rx="3"/><path d="M15 10l7-4v12l-7-4"/>',
  mic:'<rect x="9" y="2" width="6" height="13" rx="3"/><path d="M5 11a7 7 0 0014 0M12 18v4M9 22h6"/>',
  phone:'<path d="M4 3h4l2 5-3 2a16 16 0 007 7l2-3 5 2v4c-1 4-10 1-15-4S0 3 4 3Z"/>',
  end:'<path d="M2 16v-4Q12 4 22 12v4l-5 1-1-4q-4-1-8 0l-1 4z"/>',
  screen:'<rect x="2" y="3" width="20" height="15" rx="2"/><path d="M12 18v3m-5 0h10M12 14V7m-3 3 3-3 3 3"/>',
  view:'<path d="M9 4H4v5M15 4h5v5M4 15v5h5m11-5v5h-5"/>',
  min:'<path d="M5 12h14"/>', x:'<path d="M6 6l12 12M18 6L6 18"/>',
  info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
  people:'<circle cx="9" cy="8" r="3.2"/><path d="M3 19c.8-3.2 3-5 6-5s5.2 1.8 6 5M16 5.5a3 3 0 010 5.6M18 14c1.6.6 2.6 2.2 3 5"/>',
  chat:'<path d="M4 5h16v11H9l-5 4z"/>',
  hand:'<path d="M8 13V5.5a1.5 1.5 0 013 0V11M11 10V4a1.5 1.5 0 013 0v7M14 10.5V5.5a1.5 1.5 0 013 0V13M17 12.5v-2a1.5 1.5 0 013 0V15c0 4-3 7-7 7h-1c-3 0-4.5-1.5-6-4l-2.5-4.2a1.5 1.5 0 012.5-1.6L8 14"/>',
  pip:'<rect x="2" y="4" width="20" height="16" rx="2"/><rect x="12" y="11" width="8" height="7" rx="1"/>',
  full:'<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>', down:'<path d="M6 9l6 6 6-6"/>', up:'<path d="M6 15l6-6 6 6"/>', send:'<path d="M4 12l16-8-6 16-2-7z"/>',
  smile:'<circle cx="12" cy="12" r="9"/><path d="M8 14c1 1.5 2.3 2.2 4 2.2s3-.7 4-2.2M9 9.5h.01M15 9.5h.01"/>', copy:'<rect x="8" y="8" width="12" height="13" rx="2"/><path d="M15 5V3H4v12h1"/>'
};
const glyph = (key,off=false) => '<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" fill="none">'+svg[key]+(off?'<path d="M2 2l20 20"/>':'')+'</svg>';
function init(env) {
  services=env;
  document.body.insertAdjacentHTML('beforeend','<section id="lsCall" aria-label="會議" hidden></section><aside id="lsRing" aria-live="polite" hidden></aside>');
  window.addEventListener('pagehide',()=>room?.end(null,true));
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
    if(e.target.matches('#mt-chat')){e.preventDefault();const f=e.target.elements.text;const v=f.value.trim();if(v&&room){room.say({type:'chat',text:v});f.value='';}return;}
    if(!e.target.matches('#enter-call'))return;
    e.preventDefault();
    const raw=e.target.elements.link.value.trim();
    const key=raw.replace(/^.*#\/meet\//,'');
    if(!tokenRE.test(key))return env.toast('請貼上完整的 LitSpace 會議連結');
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
  const esc=services.esc;
  if(room)return ['會議','<div class="meet-lobby"><div class="ml-card"><h2>會議進行中</h2><p>會議縮小在畫面角落，可以一邊看文獻一邊討論。</p><button class="btn ml-main" data-meet="open">'+glyph('cam')+'回到會議</button></div></div>'];
  const name='<label class="ml-name"><span>你的名稱</span><input class="field" maxlength="24" id="meeting-name" autocomplete="off" value="'+esc(nickname||services.name())+'"></label>';
  const body=invite
    ?'<h2>加入會議</h2><p>主持人允許後就會進入通話。</p>'+name+'<button class="btn ml-main" data-meet="listen">'+glyph('cam')+'加入會議</button><button class="btn plain ml-new" data-meet="new">改為開新會議</button>'
    :'<h2>會議</h2>'+name+'<button class="btn ml-main" data-meet="listen">'+glyph('cam')+'開新會議</button>'+
     '<div class="ml-or"><span>或</span></div><form id="enter-call" class="ml-join"><input class="field" required id="meeting-url" type="text" name="link" placeholder="貼上會議連結" aria-label="會議連結"><button class="btn soft">加入</button></form>';
  return ['會議','<div class="meet-lobby"><div class="ml-card">'+body+'</div></div>'];
}
function projectButtons(pid) {
  return '<div class="meet-strip"><span class="ms-ic">'+glyph('cam')+'</span><div><b>和組員開會議</b><small>進入會議後再開鏡頭或分享螢幕，把連結傳給組員就能加入</small></div><button class="btn" data-meet="listen" data-project="'+services.esc(pid)+'">開會議</button></div>';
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
    this.av=clampAv(services.avatar?.());this.id='lit'+random();this.box=$('#lsCall');this.local=[null,null,null];this.busy=new Set();
    this.active=false;this.dead=false;this.links=new Map();this.channels=new Map();
    this.people=[];this.hands=new Set();this.requests=new Map();this.tiles=new Map();this.timers=new Set();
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
      if(this.host){this.dropTile(this.id);this.id=this.owner;this.tile(this.id,this.name,this.av);this.update();}
      if(!window.Peer)await (peerLib ||= services.loadScript('vendor/peerjs.min.js').catch(e=>{peerLib=null;throw e;}));
      if(this.dead)return;
      const peer=this.peer=new window.Peer(this.id,{secure:true,debug:0});
      peer.on('open',()=>{
        if(this.dead)return;
        if(this.host) {clearTimeout(this.connectTimer);this.active=true;this.publish();this.pane='info';this.renderPanel();}
        else if(!this.channels.size){
          this.status('正在聯絡主持人…');
          this.channel(peer.connect(this.owner,{reliable:true,serialization:'json'}));
        }
      });
      peer.on('connection',c=>this.host?this.channel(c):c.close());
      peer.on('call',c=>c.close());
      peer.on('error',err=>{
        if(this.dead||(this.migrating&&err.type==='peer-unavailable'))return;
        if(!this.active)return this.end(err.type==='peer-unavailable'?'找不到會議，主持人可能已離開。':'無法建立連線，請確認網路或稍後重試。');
        this.hint('有連線中斷，請確認網路。若無法重連，請重新加入。');
      });
      peer.on('disconnected',()=>{if(!this.dead)this.later(()=>{if(peer.disconnected&&!peer.destroyed)peer.reconnect();},1800);});
    } catch(e){if(!this.dead)this.end('通話元件載入失敗，請重新整理後再試。');}
  }
  async proof(msg) { return hex(await crypto.subtle.sign('HMAC',this.key,bytes(msg))); }
  channel(c) {
    if(!c||this.dead||!peerRE.test(c.peer)||this.channels.has(c.peer)){c?.close();return;}
    const id=c.peer;this.channels.set(id,c);
    const timeout=this.later(()=>{if(!c.admitted)c.close();},105000);
    let nonce,reply;
    c.on('open',()=>{
      if(this.host){nonce=random();c.send({type:'challenge',nonce});}
    });
    c.on('close',()=>{
      clearTimeout(timeout);if(this.dead||this.channels.get(id)!==c)return;
      this.channels.delete(id);this.requests.delete(id);
      if(!this.host){
        if(this.migrating)return;
        if(this.active&&this.people.length>1)return this.migrate();
        return this.end(this.active?'主持人已結束會議或連線中斷。':'未能加入，請確認會議連結及網路。');
      }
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
          c.name=validName(m.name);c.av=clampAv(m.avatar);
          c.proof=await this.proof('accept'+m.reply+id);
          if(this.dead||!c.open)return;
          this.requests.set(id,c);c.send({type:'wait'});
          if(this.trusted?.has(id)){this.trusted.delete(id);this.admit(id);}else this.waiting();
        } else if(!this.host && m.type==='challenge' && tokenRE.test(m.nonce)&&!reply) {
          reply=random();
          const proof=await this.proof('join'+m.nonce+reply+this.id);
          if(c.open)c.send({type:'knock',reply,proof,name:this.name,avatar:this.av});
        } else if(!this.host && m.type==='wait') {
          this.status('等候主持人允許加入…'); clearTimeout(this.connectTimer);
        } else if(!this.host && m.type==='reject')this.end(String(m.reason).slice(0,70));
        else if(!this.host && m.type==='admit' && reply && m.proof===await this.proof('accept'+reply+this.id)){
          if(!c.open||this.dead)return;
          c.admitted=true;this.active=true;clearTimeout(this.connectTimer);c.send({type:'ready'});
          if(this.migrating){this.migrating=false;this.hint('');}
        }
        return;
      }
      if(this.host&&m.type==='ready') {c.ready=true;this.publish();return;}
      if(!this.host&&m.type==='roster') {this.roster(m.people);return;}
      if(!this.host&&m.type==='end')return this.end('主持人已結束會議。');
      if(!this.host&&m.type==='kick')return this.end('主持人已將你移出會議。');
      if(this.host&&m.type==='leave')return c.close();
      if(m.type==='chat'||m.type==='react'||m.type==='hand'){
        if(this.host){const pkt=this.clean(m,id,c.name,c.av);if(pkt){this.relay(pkt,id);this.heard(pkt);}}
        else if(peerRE.test(m.from)&&m.from!==this.id){const pkt=this.clean(m,m.from,m.name,m.av);if(pkt)this.heard(pkt);}
        return;
      }
      if(m.type==='signal'){
        if(this.host) {
          if(!c.ready || !peerRE.test(m.to) || id===m.to)return;
          if(m.to!==this.id)return this.forward(id,m.to,m.packet);
          this.receive(id,m.packet);
        }else this.receive(m.from,m.packet);
      }
    });
  }
  migrate() {
    // 主持人離開但沒有結束會議：名單上的下一位接手當主持人，其他人自動重新連上
    if(this.dead||this.migrating)return;
    this.migrating=true;
    const old=this.owner, others=this.people.filter(u=>u.id!==old);
    this.hands.delete(old);this.channels.clear();this.requests.clear();
    this.links.forEach(l=>l.pc.close());this.links.clear();
    for(const id of [...this.tiles.keys()])if(id!==this.id)this.dropTile(id);
    this.people=this.people.filter(u=>u.id===this.id);
    this.update();this.status('主持人已離開，正在交接…');this.hint('主持人已離開，會議繼續進行，正在重新連線…');
    if(others[0]?.id===this.id)this.becomeHost(others.map(u=>u.id));
    else {
      const attempt=n=>{
        if(this.dead||!this.migrating)return;
        if(n>14)return this.end('無法重新連上會議，請用原連結重新加入。');
        if(![...this.channels.values()].some(c=>c.open)){this.channels.clear();this.channel(this.peer.connect(this.owner,{reliable:true,serialization:'json'}));}
        this.later(()=>attempt(n+1),2500);
      };
      this.later(()=>attempt(0),1800);
    }
  }
  becomeHost(members) {
    this.trusted=new Set(members.filter(id=>id!==this.id));
    const oldPeer=this.peer;
    this.dropTile(this.id);this.host=true;this.id=this.owner;this.tile(this.id,this.name,this.av);
    setTimeout(()=>oldPeer?.destroy(),150);
    const open=n=>{
      if(this.dead)return;
      const p=this.peer=new window.Peer(this.owner,{secure:true,debug:0});
      p.on('open',()=>{
        if(this.dead||this.peer!==p)return p.destroy();
        this.migrating=false;this.active=true;this.publish();this.hint('');
        services.toast('原主持人已離開，你現在是主持人',4500);
        this.later(()=>{this.trusted=null;},60000);
      });
      p.on('error',err=>{
        if(this.dead||this.peer!==p)return;
        if(err.type==='unavailable-id'&&n<12){p.destroy();this.later(()=>open(n+1),2000);}
        else if(this.migrating)this.end('無法接手會議，請用原連結重新加入。');
        else this.hint('有連線中斷，請確認網路。');
      });
      p.on('connection',c=>this.channel(c));p.on('call',c=>c.close());
      p.on('disconnected',()=>{if(!this.dead)this.later(()=>{if(p.disconnected&&!p.destroyed)p.reconnect();},1800);});
    };
    this.later(()=>open(0),600);
  }
  reject(c,reason='主持人未接受這次加入請求。') {
    this.requests.delete(c.peer);this.waiting();
    if(c.open)c.send({type:'reject',reason});
    this.later(()=>c.close(),400);
  }
  admit(id) {
    const c=this.requests.get(id);if(!c?.open)return;
    this.requests.delete(id);c.admitted=true;c.send({type:'admit',proof:c.proof});this.waiting();
    this.later(()=>{if(!c.ready)c.close();},15000);
  }
  publish() {
    const users=[{id:this.id,name:this.name,avatar:this.av,hand:this.hands.has(this.id)}];
    for(const [id,c] of this.channels)if(c.ready&&c.open)users.push({id,name:c.name,avatar:c.av,hand:this.hands.has(id)});
    for(const c of this.channels.values())if(c.ready&&c.open)c.send({type:'roster',people:users});
    this.roster(users);
  }
  roster(users) {
    if(!Array.isArray(users)||!users.some(u=>u.id===this.id)||users.some(u=>!peerRE.test(u.id)))return;
    this.people=users;
    if(!this.host){this.hands=new Set(users.filter(u=>u.hand).map(u=>u.id));}
    for(const h of [...this.hands])if(!users.some(u=>u.id===h))this.hands.delete(h);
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
      this.tile(user.id,validName(user.name),user.avatar);
      if(user.id!==this.id&&!this.links.has(user.id))this.pair(user.id);
    }
    this.update();
    this.status(users.length===1?'等候其他人加入':users.length+' 人在會議中');
    this.renderPanel();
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
      }else if(packet.restart){
        this.restart(link);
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
      const st=pc.connectionState;
      if(st==='connected'){this.sendState(link);this.resume();if(link.lost){link.lost=false;this.hint('');}}
      if(st==='disconnected'){link.lost=true;this.later(()=>{if(this.links.get(id)===link&&['disconnected','failed'].includes(pc.connectionState))this.restart(link);},3500);}
      if(st==='failed'){link.lost=true;this.hint('連線中斷，正在重新連線…');this.restart(link);}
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
  restart(link) {
    if(this.dead||link.pc.signalingState==='closed'||Date.now()-(link.rs||0)<6000)return;
    link.rs=Date.now();
    if(this.id<link.id){
      link.queue=link.queue.then(async()=>{
        link.pc.restartIce?.();
        await link.pc.setLocalDescription(await link.pc.createOffer({iceRestart:true}));
        this.forward(this.id,link.id,{sdp:link.pc.localDescription});
      }).catch(()=>{});
    } else this.forward(this.id,link.id,{restart:true});
  }
  resume() {
    if(this.dead)return;
    this.box.querySelectorAll('audio,video').forEach(v=>{if(v.srcObject&&v.paused)v.play().catch(()=>{});});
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
    } catch(e) {
      if(this.dead)return;
      const n=indices.map(i=>labels[i]).join('與');
      this.hint(e.name==='NotAllowedError'||e.name==='AbortError'?n+'未開啟，可再按一次授權。':n+'無法使用，請確認裝置與瀏覽器權限。');
    } finally {indices.forEach(i=>this.busy.delete(i));this.changed();}
  }
  mount() {
    const b=this.box;
    b.hidden=false;b.className='full';
    this.pane=null;this.chat=[];this.unread=0;
    const ctl=kinds.map((key,i)=>'<button class="mt-btn" data-meet="toggle" data-who="'+i+'"></button>').join('');
    const end=this.host?'結束會議':'離開會議';
    b.innerHTML='<div class="mt-top"><div class="mt-title"><b>會議</b><span data-status role="status">正在連線…</span></div>'+
      '<div class="mt-tools"><button class="mt-ico" data-meet="pip" aria-label="子母畫面" title="子母畫面：離開網站或切到其他 App 時，畫面仍浮在最上層">'+glyph('pip')+'</button><button class="mt-ico mt-only-mini" data-meet="tiny" aria-label="收合" title="收合成小條">'+glyph('down')+'</button><button class="mt-ico" data-meet="min" aria-label="縮小會議" title="縮小，繼續使用網站">'+glyph('min')+'</button></div></div>'+
      '<div class="mt-body"><div class="mt-stage"><div data-waiting class="mt-wait"></div><div data-hint role="status" class="mt-hint"></div><div class="mt-sharebar"><button class="mt-strip-tg" data-meet="multi" data-multi hidden></button><button class="mt-strip-tg" data-meet="strip" data-strip hidden></button></div><div class="call-grid"></div><div class="mt-caps" aria-live="polite"></div></div><aside class="mt-panel" hidden></aside></div>'+
      '<div class="mt-react" hidden><div class="mr-row">'+REACTS.map(e=>'<button data-meet="react" data-who="'+e+'" aria-label="送出 '+e+'">'+e+'</button>').join('')+'</div>'+
      '<div class="mr-grid">'+STICKERS.map(x=>{const [e,t]=x.split('|');return '<button data-meet="react" data-who="'+services.esc(x)+'" aria-label="送出：'+services.esc(t)+'"><span>'+e+'</span><small>'+services.esc(t)+'</small></button>';}).join('')+'</div></div>'+
      '<div class="mt-bar"><div class="mt-left"><span data-time></span></div>'+
      '<div class="mt-ctl">'+ctl+'<button class="mt-btn" data-meet="hand" aria-label="舉手" title="舉手">'+glyph('hand')+'</button><button class="mt-btn" data-meet="reacts" aria-label="表情" title="送出表情">'+glyph('smile')+'</button>'+
      '<div class="mt-leave" hidden><button data-meet="quit"><b>只有我離開</b><small>會議繼續，之後可用原連結回來</small></button><button data-meet="endall" class="danger"><b>結束會議</b><small>所有人都會離開</small></button></div><button class="mt-btn hangup" data-meet="leave" aria-label="'+end+'" title="'+end+'">'+glyph('end')+'</button></div>'+
      '<div class="mt-right"><button class="mt-ico" data-meet="panel" data-who="info" aria-label="會議資訊" title="會議資訊與邀請連結">'+glyph('info')+'</button>'+
      '<button class="mt-ico" data-meet="panel" data-who="people" aria-label="參與者" title="參與者">'+glyph('people')+'<i data-badge="people" hidden></i></button>'+
      '<button class="mt-ico" data-meet="panel" data-who="chat" aria-label="聊天" title="聊天">'+glyph('chat')+'<i data-badge="chat" hidden></i></button></div></div>';
    this.grid=b.querySelector('.call-grid');this.panel=b.querySelector('.mt-panel');
    const now=new Date();b.querySelector('[data-time]').textContent=String(now.getHours()).padStart(2,'0')+':'+String(now.getMinutes()).padStart(2,'0');
    this.tile(this.id,this.name,this.av);
    this.drag();
    try{navigator.mediaSession?.setActionHandler?.('enterpictureinpicture',()=>this.pip());}catch{}
    this.onVis=()=>{if(!document.hidden)this.resume();};document.addEventListener('visibilitychange',this.onVis);
    b.querySelector('[data-meet=min]').focus({preventScroll:true});
    this.update();
  }
  status(msg) {if(!this.dead)this.box.querySelector('[data-status]').textContent=msg;}
  hint(msg) {if(!this.dead)this.box.querySelector('[data-hint]').textContent=msg;}
  link() {return (services.siteUrl?services.siteUrl():location.origin+location.pathname)+'#/meet/'+this.token;}
  waiting() {
    if(this.dead)return;
    const esc=services.esc;
    this.box.querySelector('[data-waiting]').innerHTML=[...this.requests].map(([id,c])=>'<div class="mt-req"><span><b>'+esc(c.name)+'</b> 想加入會議</span><button class="mt-pill" data-meet="reject" data-who="'+id+'">拒絕</button><button class="mt-pill ok" data-meet="admit" data-who="'+id+'">允許</button></div>').join('');
    this.renderPanel();
  }
  openPanel(which) {this.pane=this.pane===which?null:which;if(this.pane==='chat')this.unread=0;this.renderPanel();if(this.pane==='chat')this.panel.querySelector('input')?.focus({preventScroll:true});}
  renderPanel() {
    if(this.dead)return;
    const esc=services.esc,p=this.panel;
    this.box.querySelectorAll('[data-meet=panel]').forEach(x=>x.classList.toggle('on',x.dataset.who===this.pane));
    const setBadge=(k,n)=>{const i=this.box.querySelector('[data-badge='+k+']');i.hidden=!n;i.textContent=n>9?'9+':n;};
    setBadge('people',this.requests.size);setBadge('chat',this.pane==='chat'?0:this.unread);
    this.box.classList.toggle('panel-open',!!this.pane);
    if(!this.pane){p.hidden=true;p.replaceChildren();return;}
    p.hidden=false;
    const head=t=>'<div class="mp-head"><b>'+t+'</b><button class="mt-ico" data-meet="panel" data-who="'+this.pane+'" aria-label="關閉">'+glyph('x')+'</button></div>';
    if(this.pane==='info') {
      p.innerHTML=head('會議資訊')+(this.host
        ?(this.active?'<p>把連結傳給要加入的人，對方加入前會先問你。</p><input class="field mt-link" readonly spellcheck="false" value="'+esc(this.link())+'" aria-label="會議連結"><button class="btn mt-wide" data-meet="copy">'+glyph('copy')+'<span>複製連結</span></button>'+
          (services.team(this.project)?'<button class="btn soft mt-wide" data-meet="ring" '+(this.ringing?'disabled':'')+'>'+glyph('phone')+'<span>'+(this.ringing?'已呼叫組員':'呼叫專案組員')+'</span></button>':''):'<p>正在建立會議連結…</p>')
        :'<p>你是受邀加入的成員，要邀請其他人請找主持人拿連結。</p>');
      const f=p.querySelector('.mt-link');if(f)f.onfocus=f.onclick=()=>f.select();
    } else if(this.pane==='people') {
      const req=[...this.requests].map(([id,c])=>'<li><span class="mp-av">'+face(c.av,32)+'</span><span class="mp-nm">'+esc(c.name)+'<small>等候加入</small></span><button class="mt-pill" data-meet="reject" data-who="'+id+'">拒絕</button><button class="mt-pill ok" data-meet="admit" data-who="'+id+'">允許</button></li>').join('');
      const ppl=(this.people.length?this.people:[{id:this.id,name:this.name,avatar:this.av}]).slice().sort((a,b)=>this.hands.has(b.id)-this.hands.has(a.id)).map(u=>{
        const nm=validName(u.name);
        return '<li><span class="mp-av">'+face(u.avatar,32)+'</span><span class="mp-nm">'+esc(nm)+(u.id===this.id?'（你）':'')+(this.hands.has(u.id)?' ✋':'')+(u.id===this.owner?'<small>主持人</small>':'')+'</span>'+
          (this.host&&u.id!==this.id?'<button class="mt-pill" data-meet="remove" data-who="'+u.id+'">移除</button>':'')+'</li>';
      }).join('');
      p.innerHTML=head('參與者')+(req?'<div class="mp-sec">等候加入</div><ul class="mp-list">'+req+'</ul>':'')+'<div class="mp-sec">會議中 · '+Math.max(1,this.people.length)+' 人</div><ul class="mp-list">'+ppl+'</ul>';
    } else {
      p.innerHTML=head('聊天')+'<div class="mp-chat" aria-live="polite">'+(this.chat.length?'':'<p class="mp-empty">訊息只有會議中的人看得到，離開會議後就會消失。</p>')+'</div>'+
        '<div class="mp-stickers" hidden>'+STICKERS.map(s=>{const [e,t]=s.split('|');return '<button data-meet="sticker" data-who="'+esc(s)+'" aria-label="貼圖：'+esc(t)+'"><span>'+e+'</span><small>'+esc(t)+'</small></button>';}).join('')+'</div>'+
        '<form class="mp-send" id="mt-chat"><button type="button" class="mt-ico" data-meet="stickers" aria-label="貼圖" title="貼圖">'+glyph('smile')+'</button><input name="text" maxlength="500" autocomplete="off" placeholder="傳送訊息給所有人" aria-label="訊息"><button class="mt-ico send" aria-label="送出">'+glyph('send')+'</button></form>';
      const list=p.querySelector('.mp-chat');this.chat.forEach(m=>list.insertAdjacentHTML('beforeend',this.chatRow(m)));list.scrollTop=list.scrollHeight;
    }
  }
  chatRow(m) {
    const esc=services.esc,d=new Date(m.t);
    const t=String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0');
    return '<div class="cm'+(m.from===this.id?' mine':'')+'"><span class="cm-av">'+face(m.av,28)+'</span><div class="cm-b"><div class="cm-h"><b>'+esc(m.from===this.id?'你':m.name)+'</b><small>'+t+'</small></div>'+(m.sticker?'<div class="cm-st"><span>'+m.sticker.split('|')[0]+'</span><b>'+esc(m.sticker.split('|')[1])+'</b></div>':'<p>'+esc(m.text)+'</p>')+'</div></div>';
  }
  clean(m,from,name,av) {
    const base={type:m.type,from,name:validName(name),av:clampAv(av),t:Date.now()};
    if(m.type==='chat'){
      if(typeof m.sticker==='string'&&STICKERS.includes(m.sticker))return {...base,sticker:m.sticker};
      const text=String(m.text||'').replace(/[\u0000-\u0008\u000b-\u001f\u202a-\u202e\u2066-\u2069]/g,'').trim().slice(0,500);
      return text?{...base,text}:null;
    }
    if(m.type==='react'&&(REACTS.includes(m.emoji)||STICKERS.includes(m.emoji)))return {...base,emoji:m.emoji};
    if(m.type==='hand')return {...base,up:!!m.up};
    return null;
  }
  relay(pkt,except) {
    for(const [id,c] of this.channels)if(id!==except&&c.admitted&&c.ready&&c.open)c.send(pkt);
  }
  say(raw) {
    if(this.dead||!this.active)return services.toast('連線完成後才能傳訊息');
    const pkt=this.clean(raw,this.id,this.name,this.av);if(!pkt)return;
    if(this.host)this.relay(pkt,null);
    else {const c=this.channels.get(this.owner);if(c?.open&&c.admitted)c.send({type:raw.type,text:raw.text,sticker:raw.sticker,emoji:raw.emoji,up:raw.up});}
    this.heard(pkt);
  }
  heard(m) {
    if(this.dead)return;
    if(m.type==='react')return this.fly(m);
    if(m.type==='hand'){
      if(m.up)this.hands.add(m.from);else this.hands.delete(m.from);
      if(this.host)this.publish();else{this.update();this.renderPanel();}
      if(m.up&&m.from!==this.id)this.caption({name:m.name,av:m.av,text:'✋ 舉手了'},true);
      return;
    }
    this.chat.push(m);if(this.chat.length>300)this.chat.shift();
    const list=this.pane==='chat'&&this.panel.querySelector('.mp-chat');
    if(list){list.querySelector('.mp-empty')?.remove();list.insertAdjacentHTML('beforeend',this.chatRow(m));list.scrollTop=list.scrollHeight;}
    else if(m.from!==this.id){this.unread++;this.renderPanel();}
    if(m.from!==this.id&&!list)this.caption(m);
  }
  caption(m,hand) {
    const box=this.box.querySelector('.mt-caps');const el=document.createElement('button');
    el.className='mt-cap'+(hand?' hand':'');el.dataset.meet='panel';el.dataset.who=hand?'people':'chat';
    el.innerHTML='<span class="cap-av">'+face(m.av,28)+'</span><span class="cap-t"><b></b><span></span></span>';
    el.querySelector('b').textContent=m.name;el.querySelector('.cap-t span').textContent=m.sticker?m.sticker.replace('|',' '):m.text;
    box.append(el);while(box.children.length>3)box.firstChild.remove();
    this.later(()=>{el.classList.add('out');this.later(()=>el.remove(),300);},9000);
  }
  fly(m) {
    const stage=this.box.querySelector('.mt-stage');const el=document.createElement('div');
    el.className='mt-fly';el.style.left=(12+Math.random()*60)+'%';
    const [e,cap]=m.emoji.split('|');el.innerHTML='<span></span>'+(cap?'<b></b>':'')+'<small></small>';el.querySelector('span').textContent=e;if(cap){el.querySelector('b').textContent=cap;el.classList.add('cap');}el.querySelector('small').textContent=m.from===this.id?'你':m.name;
    stage.append(el);setTimeout(()=>el.remove(),3900);
  }
  tile(id,name,av=0) {
    if(this.tiles.has(id))return;
    const card=document.createElement('div');card.className='call-tile';
    card.innerHTML='<div class="mt-face"><b data-initial>'+face(av,96)+'</b><em></em></div><video muted playsinline autoplay></video><span data-who-label></span><i class="mt-handb" hidden>✋</i><i class="mt-muted" hidden>'+glyph('mic',true)+'</i>';
    if(!services.avatarHtml)card.querySelector('b').textContent=Array.from(name)[0];
    card.querySelector('em').textContent=name;
    const screen=document.createElement('div');screen.className='call-display';screen.hidden=true;
    screen.innerHTML='<video muted playsinline autoplay></video><span></span><button data-meet="expand" aria-label="放大這個分享畫面">'+glyph('view')+'</button><button class="mt-fs" data-meet="fs" aria-label="全螢幕" title="全螢幕">'+glyph('full')+'</button>';
    screen.querySelector('span').textContent=name+' 正在分享螢幕';
    screen.querySelectorAll('button').forEach(x=>x.dataset.who=id);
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
        const btn=document.createElement('button');btn.className='mt-pill ok mt-sound';btn.textContent='點這裡播放通話聲音';btn.dataset.sound='';
        btn.onclick=()=>{this.grid.querySelectorAll('audio,video').forEach(v=>{if(v.srcObject)v.play().catch(()=>{});});btn.remove();};
        this.box.querySelector('.mt-stage').append(btn);
      }
    });
  }
  update() {
    if(this.dead)return;
    kinds.forEach((key,i)=>{
      const button=this.box.querySelector('[data-meet=toggle][data-who="'+i+'"]');
      const on=!!this.local[i];
      const label=this.busy.has(i)?'等待授權…':i===2?(on?'停止分享螢幕':'分享螢幕'):i===1?(on?'關閉鏡頭':'開啟鏡頭'):(on?'關閉麥克風':'開啟麥克風');
      button.innerHTML=glyph(key,i!==2&&!on);
      button.setAttribute('aria-label',label);button.title=label;button.setAttribute('aria-pressed',on);
      button.classList.toggle('off',i!==2&&!on);button.classList.toggle('on',i===2&&on);
      button.disabled=this.busy.has(i)||(i===2&&!displayOK());
    });
    const n=this.tiles.size;
    this.grid.dataset.count=n>9?'many':n;
    for(const [id,t] of this.tiles){
      const mine=id===this.id;const link=this.links.get(id);
      if(!mine&&!link)continue;
      const sources=mine?this.local:link.remote;
      const on=mine?this.local.map(Boolean):link.on;
      const connected=mine||link.pc.connectionState==='connected';
      t.card.querySelector('[data-who-label]').textContent=t.name+(mine?'（你）':'')+(!connected?' · '+(link.pc.connectionState==='failed'?'連線失敗':'連線中'):'');
      t.card.querySelector('.mt-muted').hidden=!connected||!!on[0];
      t.card.querySelector('.mt-handb').hidden=!this.hands.has(id);t.card.classList.toggle('hand-up',this.hands.has(id));
      const video=t.card.querySelector('video');
      video.hidden=!on[1];t.card.classList.toggle('cam-on',!!on[1]);t.screen.hidden=!on[2];
      this.play(video,on[1]?sources[1]||null:null);
      this.play(t.screen.querySelector('video'),on[2]?sources[2]||null:null);
      if(!mine)this.play(t.audio,on[0]?sources[0]||null:null);
    }
    const displays=[...this.tiles.values()].filter(t=>!t.screen.hidden);
    if(!displays.some(t=>t.screen.classList.contains('focus-view'))) {
      this.tiles.forEach(t=>t.screen.classList.remove('focus-view'));
      displays[0]?.screen.classList.add('focus-view');
    }
    const sharing=!!displays.length;
    if(sharing&&!this.wasSharing)this.stripHidden=true;
    this.wasSharing=sharing;
    this.grid.classList.toggle('has-screen',sharing);
    this.grid.classList.toggle('hide-strip',sharing&&!!this.stripHidden);
    const multi=displays.length>1&&!!this.multi;
    this.grid.classList.toggle('multi',multi);
    if(displays.length>(this.shareCount||0)&&this.shareCount>=1){const nm=[...this.tiles.values()].filter(t=>!t.screen.hidden&&!t.screen.classList.contains('focus-view')).pop()?.name;if(nm)this.caption({name:nm,av:0,text:'也開始分享螢幕了，可以點畫面切換或並排一起看'},true);}
    this.shareCount=displays.length;
    const mb=this.box.querySelector('[data-multi]');mb.hidden=displays.length<2;
    mb.innerHTML=glyph(multi?'full':'view')+'<span>'+(multi?'只看一個':'並排看全部分享（'+displays.length+'）')+'</span>';
    const tg=this.box.querySelector('[data-strip]');tg.hidden=!sharing;
    tg.innerHTML=glyph(this.stripHidden?'people':'x')+'<span>'+(this.stripHidden?'顯示參與者（'+this.tiles.size+'）':'隱藏參與者')+'</span>';
    const hb=this.box.querySelector('[data-meet=hand]');const up=this.hands.has(this.id);
    hb.classList.toggle('on',up);hb.setAttribute('aria-pressed',up);hb.title=up?'放下手':'舉手';hb.setAttribute('aria-label',hb.title);
  }
  drag() {
    const b=this.box,top=b.querySelector('.mt-top');
    top.addEventListener('pointerdown',e=>{
      if(!b.classList.contains('mini')||e.target.closest('button'))return;
      const r=b.getBoundingClientRect(),sx=e.clientX,sy=e.clientY;top.setPointerCapture(e.pointerId);
      const move=ev=>{
        const x=Math.min(innerWidth-r.width-6,Math.max(6,r.left+ev.clientX-sx)),y=Math.min(innerHeight-40,Math.max(6,r.top+ev.clientY-sy));
        b.style.left=x+'px';b.style.top=y+'px';b.style.right='auto';b.style.bottom='auto';
      };
      const up=()=>{top.removeEventListener('pointermove',move);top.removeEventListener('pointerup',up);};
      top.addEventListener('pointermove',move);top.addEventListener('pointerup',up);
    });
  }
  async pip() {
    if(this.dead)return;
    try{
      if(document.pictureInPictureElement){await document.exitPictureInPicture();return;}
      const vids=[...this.grid.querySelectorAll('.call-display.focus-view video, .call-tile video')].filter(v=>v.srcObject&&!v.closest('[hidden]')&&!v.hidden);
      let v=vids.find(x=>x.closest('.call-display'))||vids.find(x=>!x.closest('.call-tile')?.isSameNode(this.tiles.get(this.id)?.card))||vids[0];
      if(!v)v=this.pipCanvas();
      if(!v.requestPictureInPicture)return services.toast('這個瀏覽器不支援子母畫面，請改用縮小視窗',4000);
      if(v.readyState<1)await new Promise(r=>v.addEventListener('loadedmetadata',r,{once:true}));
      await v.requestPictureInPicture();
    }catch(e){services.toast('無法開啟子母畫面：'+(e.message||e.name),4000);}
  }
  pipCanvas() {
    // 沒有人開鏡頭或分享時，用一張會議資訊卡當子母畫面
    if(!this.pc2){
      const c=document.createElement('canvas');c.width=480;c.height=270;
      const v=document.createElement('video');v.muted=true;v.playsInline=true;v.srcObject=c.captureStream(2);v.play().catch(()=>{});
      v.className='mt-pipsrc';this.box.append(v);this.pc2={c,v};
      const draw=()=>{if(this.dead)return;const g=c.getContext('2d');g.fillStyle='#1f2024';g.fillRect(0,0,480,270);
        g.fillStyle='#b9b0ff';g.font='600 22px system-ui,sans-serif';g.fillText('LitSpace 會議',24,46);
        g.fillStyle='#e8eaed';g.font='18px system-ui,sans-serif';
        (this.people.length?this.people:[{name:this.name,id:this.id}]).slice(0,6).forEach((u,i)=>g.fillText((this.hands.has(u.id)?'✋ ':'')+validName(u.name)+(u.id===this.id?'（你）':''),24,90+i*28));
        const last=this.chat[this.chat.length-1];if(last){g.fillStyle='#9aa0a6';g.font='15px system-ui,sans-serif';g.fillText((last.name+'：'+(last.text||last.sticker.replace('|',' '))).slice(0,32),24,254);}
      };
      draw();this.pcTimer=setInterval(draw,1000);
    }
    return this.pc2.v;
  }
  minimize(flag) {
    if(this.dead)return;
    this.box.classList.toggle('mini',flag);this.box.classList.toggle('full',!flag);this.box.classList.remove('tiny');
    if(!flag){this.box.style.left=this.box.style.top=this.box.style.right=this.box.style.bottom='';}
    if(flag){this.pane=null;this.renderPanel();this.box.querySelector('.mt-react').hidden=true;}
    const btn=this.box.querySelector('[data-meet=min]');
    const label=flag?'展開會議':'縮小會議';
    btn.title=flag?'展開會議':'縮小，繼續使用網站';btn.innerHTML=glyph(flag?'view':'min');btn.setAttribute('aria-label',label);
  }
  async command(act,id) {
    if(act==='toggle')this.toggle(+id);
    if(act==='hand')this.say({type:'hand',up:!this.hands.has(this.id)});
    if(act==='strip'){this.stripHidden=!this.stripHidden;this.update();}
    if(act==='pip')this.pip();
    if(act==='tiny'){const t=this.box.classList.toggle('tiny');const b=this.box.querySelector('[data-meet=tiny]');b.innerHTML=glyph(t?'up':'down');b.title=t?'展開小視窗':'收合成小條';}
    if(act==='fs'){const el=this.tiles.get(id)?.screen||this.grid.querySelector('.focus-view');try{document.fullscreenElement?await document.exitFullscreen():await el?.requestFullscreen?.();}catch{}}
    if(act==='min')this.minimize(!this.box.classList.contains('mini'));
    if(act==='panel'){if(this.box.classList.contains('mini'))this.minimize(false);this.openPanel(id);}
    if(act==='reacts'){const r=this.box.querySelector('.mt-react');r.hidden=!r.hidden;}
    if(act==='react'){this.say({type:'react',emoji:id});this.box.querySelector('.mt-react').hidden=true;}
    if(act==='stickers'){const s=this.panel.querySelector('.mp-stickers');if(s)s.hidden=!s.hidden;}
    if(act==='sticker'){this.say({type:'chat',sticker:id});const s=this.panel.querySelector('.mp-stickers');if(s)s.hidden=true;}
    if(act==='expand'){
      const tile=this.tiles.get(id);if(!tile)return;this.multi=false;
      this.tiles.forEach(t=>t.screen.classList.remove('focus-view'));
      tile.screen.classList.add('focus-view');this.update();
    }
    if(act==='copy'&&this.host&&this.active){
      const link=this.link();
      const field=this.panel.querySelector('.mt-link');const label=this.panel.querySelector('[data-meet=copy] span');
      let copied=false;
      try {
        if(navigator.clipboard?.writeText){await navigator.clipboard.writeText(link);copied=true;}
        else if(field){field.focus();field.select();copied=document.execCommand('copy');}
      } catch {}
      if(this.dead)return;
      field?.focus();field?.select();
      if(label)label.textContent=copied?'已複製':'請手動複製上面的連結';
      services.toast(copied?'已複製會議連結':'連結已選取，請手動複製後傳給對方');
      this.later(()=>{const l=this.panel.querySelector('[data-meet=copy] span');if(l)l.textContent='複製連結';},2300);
    }
    if(act==='remove'&&this.host){
      const c=this.channels.get(id);
      if(c?.admitted&&confirm('將「'+c.name+'」移出會議？')){c.send({type:'kick'});this.later(()=>c.close(),300);}
    }
    if(act==='admit')this.admit(id);
    if(act==='reject'&&this.requests.has(id))this.reject(this.requests.get(id));
    if(act==='leave'){
      const menu=this.box.querySelector('.mt-leave');
      if(this.host&&this.people.length>1)menu.hidden=!menu.hidden;
      else this.end(this.host?'已結束會議':'已離開會議，會議仍在進行，可用原連結回來',!this.host);
    }
    if(act==='quit')this.end('你已離開，會議仍在進行。可用原連結重新加入',true);
    if(act==='endall')this.end('已結束會議');
    if(act==='multi'){this.multi=!this.multi;this.update();}
    if(act==='ring'&&this.host&&this.active&&!this.ringing){
      this.ringing=true;this.renderPanel();
      this.rang=true;this.hint('正在呼叫共用專案的組員…');
      try {
        await services.ring(this.project,this.token);
        this.hint('已發出邀請，90 秒內開著網站的組員可以接聽。');
        this.later(()=>{this.ringing=false;this.renderPanel();this.hint('');services.cancel(this.project,this.token);},90000);
      }catch{this.hint('無法呼叫，請改用會議連結邀請組員。');this.ringing=false;this.renderPanel();}
    }
  }
  end(msg,keep) {
    if(this.dead)return;
    if(keep&&this.active)invite=this.token;
    this.dead=true;clearInterval(this.clock);clearInterval(this.pcTimer);document.removeEventListener('visibilitychange',this.onVis);if(document.pictureInPictureElement)document.exitPictureInPicture().catch(()=>{});this.timers.forEach(t=>clearTimeout(t));
    for(const c of this.channels.values())if(c.open)c.send({type:this.host&&!keep?'end':'leave'});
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
