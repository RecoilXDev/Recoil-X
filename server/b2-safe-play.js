/* Safety Center for signed-in players and their private channels. */
(()=>{'use strict';
 if(window.RXSafePlay)return;
 const $=id=>document.getElementById(id);
 const translations={
 en:['Safety & Voice','Player account name','Report player','Block','Unblock','Mute','Unmute','Reason','Submit report','Close','Voice channel','Master voice volume','Microphone volume','Push to talk','Open mic','Party','1v1','5v5 team','Mute everyone','Sign in to use account safety tools.','Microphone mode','Saved','Reports are reviewed by moderators.','Blocked / muted players','Harassment','Threats','Inappropriate contact','Cheating','Spam','Other','Details (optional)','Refresh','Individual voice volume','Moderation reports','Resolve report','View reports'],
 ar:['الأمان والصوت','اسم حساب اللاعب','الإبلاغ عن لاعب','حظر','إلغاء الحظر','كتم','إلغاء الكتم','السبب','إرسال البلاغ','إغلاق','قناة الصوت','مستوى صوت المحادثة','مستوى الميكروفون','اضغط للتحدث','ميكروفون مفتوح','المجموعة','1 ضد 1','فريق 5 ضد 5','كتم الجميع','سجل الدخول لاستخدام أدوات الأمان.','وضع الميكروفون','تم الحفظ','يراجع المشرفون البلاغات.','اللاعبون المحظورون أو المكتومون','مضايقة','تهديدات','تواصل غير لائق','غش','رسائل مزعجة','أخرى','تفاصيل (اختياري)','تحديث','مستوى صوت اللاعب','بلاغات الإشراف','إغلاق البلاغ','عرض البلاغات'],
 es:['Seguridad y voz','Cuenta del jugador','Denunciar jugador','Bloquear','Desbloquear','Silenciar','Activar sonido','Motivo','Enviar denuncia','Cerrar','Canal de voz','Volumen de voz','Volumen del micrófono','Pulsar para hablar','Micrófono abierto','Grupo','1 contra 1','Equipo 5 contra 5','Silenciar a todos','Inicia sesión para usar las herramientas de seguridad.','Modo de micrófono','Guardado','Los moderadores revisan las denuncias.','Jugadores bloqueados o silenciados','Acoso','Amenazas','Contacto inapropiado','Trampas','Spam','Otro','Detalles (opcional)','Actualizar','Volumen individual','Denuncias de moderación','Resolver denuncia','Ver denuncias'],
 fr:['Sécurité et voix','Compte du joueur','Signaler un joueur','Bloquer','Débloquer','Mettre en sourdine','Rétablir le son','Motif','Envoyer le signalement','Fermer','Canal vocal','Volume vocal','Volume du micro','Appuyer pour parler','Micro ouvert','Groupe','1 contre 1','Équipe 5 contre 5','Tout mettre en sourdine','Connectez-vous pour utiliser les outils de sécurité.','Mode du micro','Enregistré','Les modérateurs examinent les signalements.','Joueurs bloqués ou en sourdine','Harcèlement','Menaces','Contact inapproprié','Triche','Spam','Autre','Détails (facultatif)','Actualiser','Volume individuel','Signalements','Résoudre le signalement','Voir les signalements'],
 tr:['Güvenlik ve ses','Oyuncu hesabı','Oyuncuyu bildir','Engelle','Engeli kaldır','Sessize al','Sesi aç','Neden','Bildirimi gönder','Kapat','Ses kanalı','Ses seviyesi','Mikrofon seviyesi','Bas konuş','Açık mikrofon','Parti','1e1','5e5 takım','Herkesi sustur','Güvenlik araçları için giriş yap.','Mikrofon modu','Kaydedildi','Bildirimleri moderatörler inceler.','Engellenen veya susturulan oyuncular','Taciz','Tehdit','Uygunsuz iletişim','Hile','Spam','Diğer','Ayrıntılar (isteğe bağlı)','Yenile','Oyuncu ses seviyesi','Moderasyon bildirimleri','Bildirimi çöz','Bildirimleri gör']};
 const voiceText={en:['Voice chat','Enable voice','Disable voice','Connecting…','Voice active','Sign in and join a private channel with accepted friends.'],ar:['المحادثة الصوتية','تشغيل الصوت','إيقاف الصوت','جارٍ الاتصال…','الصوت نشط','سجل الدخول وانضم إلى قناة خاصة مع الأصدقاء المقبولين.'],es:['Chat de voz','Activar voz','Desactivar voz','Conectando…','Voz activa','Inicia sesión y únete a un canal privado con amigos aceptados.'],fr:['Chat vocal','Activer la voix','Désactiver la voix','Connexion…','Voix active','Connectez-vous et rejoignez un canal privé avec des amis acceptés.'],tr:['Sesli sohbet','Sesi etkinleştir','Sesi kapat','Bağlanıyor…','Ses etkin','Giriş yap ve kabul edilmiş arkadaşlarınla özel kanala katıl.']};
 const guidance = {
  en:{
   notice:'Only accepted friends in this private channel can hear you. Voice starts when you enable it. The relay does not record audio or share peer IP addresses.',
   rules:'Voice guidelines and privacy', privacy:'Keep names, addresses and contact details private. Other players can hear or record what you say. Mute or block unwanted contact. Report threats, harassment or pressure to share personal information.',
   records:'Reports store both account names and your written reason for administrator review. Reports and action history have no automatic expiry. Blocks and mutes stay until you remove them.',
   unsupported:'This device cannot use a microphone here. You can keep playing and use the safety controls.',
   lock:'Lock voice for this account',unlock:'Unlock voice',pin:'Voice PIN (6–12 digits)',confirmPin:'Confirm PIN',mismatch:'Enter the same PIN twice.',lockHelp:'Optional household control. Keep the PIN to unlock voice on any device.',locked:'Voice is locked on this account.',
   urgent:'Urgent',note:'Review outcome',disable:'Pause voice for all players',enable:'Resume voice for all players',operator:'Voice is disabled by the server operator.',empty:'No reports.'
  },
  ar:{
   notice:'لا يسمعك إلا الأصدقاء المقبولون في هذه القناة الخاصة. يبدأ الصوت عند تشغيله. لا يسجل الخادم الصوت ولا يشارك عناوين IP للاعبين.',
   rules:'إرشادات الصوت والخصوصية',privacy:'حافظ على خصوصية الأسماء والعناوين وبيانات الاتصال. يمكن للاعبين سماع كلامك أو تسجيله. استخدم الكتم أو الحظر وأبلغ عن التهديدات أو المضايقة أو الضغط لمشاركة معلومات شخصية.',
   records:'يُحفظ اسما الحسابين وسبب البلاغ المكتوب لمراجعة المسؤولين. لا تنتهي صلاحية البلاغات وسجل الإجراءات تلقائياً. يظل الحظر والكتم حتى تلغيهما.',
   unsupported:'يتعذر استخدام الميكروفون هنا. يمكنك متابعة اللعب واستخدام أدوات الأمان.',
   lock:'قفل الصوت لهذا الحساب',unlock:'فتح قفل الصوت',pin:'رمز الصوت (٦–١٢ رقماً)',confirmPin:'تأكيد الرمز',mismatch:'أدخل الرمز نفسه مرتين.',lockHelp:'تحكم عائلي اختياري. احتفظ بالرمز لفتح الصوت على أي جهاز.',locked:'الصوت مقفل لهذا الحساب.',
   urgent:'عاجل',note:'نتيجة المراجعة',disable:'إيقاف الصوت لجميع اللاعبين',enable:'استئناف الصوت لجميع اللاعبين',operator:'أوقف مشغّل الخادم الصوت.',empty:'لا توجد بلاغات.'
  },
  es:{
   notice:'Solo tus amistades aceptadas en este canal privado pueden oírte. La voz empieza cuando la activas. El servidor no graba audio ni comparte direcciones IP entre jugadores.',
   rules:'Normas de voz y privacidad',privacy:'Protege los nombres, las direcciones y los datos de contacto. Otros jugadores pueden oírte o grabarte. Silencia o bloquea el contacto no deseado. Denuncia amenazas, acoso o presión para compartir datos personales.',
   records:'Se guardan los nombres de ambas cuentas y el motivo escrito para que los administradores revisen la denuncia. Las denuncias y el historial no caducan automáticamente. Los bloqueos y silencios duran hasta que los quites.',
   unsupported:'Este dispositivo no puede usar el micrófono aquí. Puedes seguir jugando y usar las herramientas de seguridad.',
   lock:'Bloquear la voz en esta cuenta',unlock:'Desbloquear voz',pin:'PIN de voz (6–12 dígitos)',confirmPin:'Confirmar PIN',mismatch:'Introduce el mismo PIN dos veces.',lockHelp:'Control familiar opcional. Guarda el PIN para desbloquear la voz en cualquier dispositivo.',locked:'La voz está bloqueada en esta cuenta.',
   urgent:'Urgente',note:'Resultado de la revisión',disable:'Pausar la voz para todos',enable:'Reanudar la voz para todos',operator:'El operador del servidor ha desactivado la voz.',empty:'No hay denuncias.'
  },
  fr:{
   notice:'Seuls vos amis acceptés sur ce canal privé peuvent vous entendre. La voix démarre lorsque vous l’activez. Le relais ne conserve aucun enregistrement audio et ne partage pas les adresses IP entre joueurs.',
   rules:'Règles du chat vocal et confidentialité',privacy:'Gardez les noms, adresses et coordonnées privés. Les autres joueurs peuvent vous entendre ou vous enregistrer. Coupez le son ou bloquez les contacts indésirables. Signalez les menaces, le harcèlement ou les pressions pour obtenir des renseignements personnels.',
   records:'Les noms des deux comptes et le motif écrit sont conservés pour les administrateurs. Les signalements et l’historique des actions n’expirent pas automatiquement. Les blocages et mises en sourdine durent jusqu’à leur retrait.',
   unsupported:'Le micro est indisponible sur cet appareil. Vous pouvez continuer à jouer et utiliser les outils de sécurité.',
   lock:'Verrouiller la voix pour ce compte',unlock:'Déverrouiller la voix',pin:'Code vocal (6 à 12 chiffres)',confirmPin:'Confirmer le code',mismatch:'Saisissez deux fois le même code.',lockHelp:'Contrôle familial facultatif. Gardez le code pour déverrouiller la voix sur tout appareil.',locked:'La voix est verrouillée pour ce compte.',
   urgent:'Urgent',note:'Conclusion de l’examen',disable:'Suspendre la voix pour tous',enable:'Rétablir la voix pour tous',operator:'La voix a été désactivée par l’exploitant du serveur.',empty:'Aucun signalement.'
  },
  tr:{
   notice:'Seni yalnızca bu özel kanaldaki onaylı arkadaşların duyabilir. Ses sen etkinleştirince başlar. Sunucu sesi kaydetmez ve oyuncuların IP adreslerini paylaşmaz.',
   rules:'Sesli sohbet kuralları ve gizlilik',privacy:'İsim, adres ve iletişim bilgilerini gizli tut. Diğer oyuncular seni duyabilir veya kaydedebilir. İstemediğin kişileri sustur ya da engelle. Tehditleri, tacizi ve kişisel bilgi paylaşma baskısını bildir.',
   records:'Yöneticilerin incelemesi için iki hesap adı ve yazılı bildirim nedeni saklanır. Bildirimler ve işlem geçmişi otomatik olarak silinmez. Engelleme ve susturma sen kaldırana kadar sürer.',
   unsupported:'Bu cihaz burada mikrofon kullanamıyor. Oynamaya ve güvenlik araçlarını kullanmaya devam edebilirsin.',
   lock:'Bu hesapta sesi kilitle',unlock:'Ses kilidini aç',pin:'Ses PIN’i (6–12 rakam)',confirmPin:'PIN’i doğrula',mismatch:'Aynı PIN’i iki kez gir.',lockHelp:'İsteğe bağlı aile kontrolü. Herhangi bir cihazda sesi açmak için PIN’i sakla.',locked:'Bu hesapta ses kilitli.',
   urgent:'Acil',note:'İnceleme sonucu',disable:'Tüm oyuncular için sesi duraklat',enable:'Tüm oyuncular için sesi sürdür',operator:'Sunucu işletmecisi sesi kapattı.',empty:'Bildirim yok.'
  }
 };
 const t=i=>(translations[document.documentElement.lang]||translations.en)[i];
 const vt=i=>(voiceText[document.documentElement.lang]||voiceText.en)[i];
 const guide=()=>guidance[document.documentElement.lang]||guidance.en;
 const el=(tag,text,host)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;if(host)host.append(n);return n;};
 const button=(host,label,action)=>{const n=el('button',label,host);n.type='button';n.onclick=action;return n;};
 const token=()=>window.RXB2Session?.token() ?? sessionStorage.getItem('rx5-token');
 async function api(path,body){
  const key=token();if(!key)throw Error(t(19));
  const r=await fetch((window.RXB2Session?.origin || location.origin)+'/rx-api/'+path,{credentials:'omit',method:body===undefined?'GET':'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body),cache:'no-store'});
  const d=await r.json();if(key!==token())throw Error(t(19));if(!r.ok)throw Error(d.error||t(19));return d;
 }
 const style=el('style',null,document.head);
 style.textContent=`
 #rxB2Safety{position:fixed;inset:0;z-index:2147483200;overflow:auto;overscroll-behavior:contain;background:#07182cdb;padding:12px;color:var(--b-ink,white);font:16px/1.5 system-ui}
 #rxB2Safety[hidden],#rxB2Safety [hidden]{display:none}
 #rxB2Safety section{box-sizing:border-box;max-width:680px;margin:auto;padding:clamp(12px,3vw,24px);border:1px solid var(--b-menu-edge,#a8f1ff);border-radius:18px;background:var(--b-gloss,var(--b-surface,#194d76));box-shadow:inset 0 1px 3px #fff8}
 #rxB2Safety :is(button,select,input:not([type=range]):not([type=checkbox]),textarea,summary){box-sizing:border-box;font:inherit;min-height:44px;padding:8px;margin:3px;border:1px solid var(--b-menu-edge,#a8f1ff);border-radius:12px;background:var(--b-button,#18537a);color:inherit;max-width:100%}
 #rxB2Safety summary{cursor:pointer}#rxB2Safety option{background:var(--b-menu-dark,#133e64);color:white}
 #rxB2Safety label{display:block;margin:8px 0}#rxB2Safety input[type=range]{display:block;width:min(100%,300px);accent-color:var(--b-menu-accent,#b7f67b)}
 #rxB2Safety :focus-visible{outline:3px solid var(--b-menu-accent,#b7f67b);outline-offset:2px}
 #rxB2Safety h3{margin:16px 0 6px}#rxB2Safety p{overflow-wrap:anywhere}#rxB2Safety .b2row{display:flex;flex-wrap:wrap;align-items:center;gap:6px}#rxB2Safety button:disabled{opacity:.6}
 #rxB2Safety [role=status]{position:sticky;top:0;background:var(--b-menu-dark,#133e64);z-index:1}#rxB2Safety [role=status]:empty{display:none}`;
 const overlay=el('div',null,document.body);overlay.id='rxB2Safety';overlay.hidden=true;
 overlay.setAttribute('role','dialog');overlay.setAttribute('aria-modal','true');
 let lastFocus=null,generation=0,updatePanel=null,owner=null,sessionKey=token();
 const defaults=()=>({volume:75,mic:80,mode:'ptt',channel:'party',all:false,individual:{}});
 let prefs=defaults();
 function loadAccount(id){
  if(owner===id)return;
  owner=id;prefs=defaults();if(!id)return;
  try{
   const base='rx-b2-voice-prefs',accountKey=base+'-'+id;
   const legacy=localStorage.getItem(base),saved=JSON.parse(localStorage.getItem(accountKey)??legacy??'{}');
   for(const k of ['volume','mic'])if(Number.isFinite(saved[k]))prefs[k]=Math.max(0,Math.min(100,saved[k]));
   if(saved.mode==='open')prefs.mode='open';
   if(['party','duel','team'].includes(saved.channel))prefs.channel=saved.channel;
   prefs.all=saved.all===true;
   if(saved.individual&&typeof saved.individual==='object')prefs.individual=saved.individual;
   if(legacy!==null){localStorage.setItem(accountKey,JSON.stringify(prefs));localStorage.removeItem(base);}
  }catch{}
 }
 function save(){
  if(owner)try{localStorage.setItem('rx-b2-voice-prefs-'+owner,JSON.stringify(prefs));}catch{}
  window.RXB2Voice?.refresh();
 }
 function close(){
  generation++;updatePanel=null;overlay.hidden=true;overlay.replaceChildren();lastFocus?.focus();
 }
 window.addEventListener('rx5-auth-changed',()=>{
  if(sessionKey===token())return;sessionKey=token();
  loadAccount(null);if(!overlay.hidden)close();window.RXB2Voice?.syncMuted([]);
 });
 window.addEventListener('rx-b2-voice-state',()=>updatePanel?.());
 async function open(name=''){
  if(overlay.hidden)lastFocus=document.activeElement;
  const g=++generation;updatePanel=null;overlay.hidden=false;overlay.replaceChildren();
  overlay.dir=document.documentElement.dir;overlay.setAttribute('aria-label',t(0));
  const panel=el('section',null,overlay),copy=guide(),voice=window.RXB2Voice;
  button(panel,t(9),close).focus();el('h2',t(0),panel);
  const status=el('p','',panel);status.setAttribute('role','status');
  const rules=el('details',null,panel);el('summary',copy.rules,rules);el('p',copy.privacy,rules);el('p',copy.records,rules);
  let safety;
  if(token())try{safety=await api('b2/safety');}catch(e){if(g===generation)status.textContent=e.message;}
  if(g!==generation)return;
  if(!safety){
   el('p',copy.notice,panel);status.textContent ||= t(19);
   button(panel,t(31),()=>open(name));return;
  }
  loadAccount(safety.accountId);voice?.syncMuted(safety.contacts);
  const run=async(fn)=>{try{await fn();}catch(e){if(g===generation)status.textContent=e.message;}};
  el('h3',vt(0),panel);el('p',copy.notice,panel);
  const voiceNote=el('p',null,panel);voiceNote.setAttribute('aria-live','polite');
  const select=(title,values,selected,change)=>{
   const l=el('label',title+' ',panel),n=el('select',null,l);
   for(const [v,i] of values){const o=el('option',t(i),n);o.value=v;}
   n.value=selected;n.onchange=()=>{change(n.value);save();};return n;
  };
  const channel=select(t(10),[['party',15],['duel',16],['team',17]],prefs.channel,v=>{voice?.stop();prefs.channel=v;updatePanel?.();});
  select(t(20),[['ptt',13],['open',14]],prefs.mode,v=>{prefs.mode=v;});
  const enable=button(panel,vt(1),()=>run(async()=>{
   if(voice.state!=='off'){voice.stop();return;}
   await voice.start(prefs.channel,()=>prefs);
  }));
  updatePanel=()=>{
   const active=!!voice&&voice.state!=='off',permitted=safety.voice.channels.includes(prefs.channel);
   enable.textContent=active?vt(2):vt(1);
   enable.disabled=!active&&(!voice?.supported()||!safety.voice.available||!permitted);
   voiceNote.textContent=!voice?.supported()?copy.unsupported:safety.voice.locked?copy.locked:
    active?vt(voice.state==='on'?4:3):!permitted?vt(5):'';
  };
  const slider=(host,label,value,onchange)=>{
   const l=el('label',label+' '+value+'%',host);const n=el('input',null,l);
   n.type='range';n.min=0;n.max=100;n.value=value;
   n.oninput=()=>{l.firstChild.nodeValue=label+' '+n.value+'%';onchange(Number(n.value));save();};
  };
  slider(panel,t(11),prefs.volume,v=>prefs.volume=v);slider(panel,t(12),prefs.mic,v=>prefs.mic=v);
  const all=el('label',null,panel),check=el('input',null,all);check.type='checkbox';check.checked=prefs.all;
  check.onchange=()=>{prefs.all=check.checked;save();};all.append(document.createTextNode(t(18)));

  const lockBox=el('details',null,panel),lockTitle=el('summary',null,lockBox);
  el('p',copy.lockHelp,lockBox);const pin=el('input',null,el('label',copy.pin+' ',lockBox));
  const confirmLabel=el('label',copy.confirmPin+' ',lockBox),confirmPin=el('input',null,confirmLabel);
  for(const field of [pin,confirmPin]){
   field.type='password';field.inputMode='numeric';field.maxLength=12;field.autocomplete='off';
  }
  const lockAction=button(lockBox,'',()=>run(async()=>{
   const action=safety.voice.locked?'unlock':'lock';
   if(!/^[0-9٠-٩۰-۹]{6,12}$/.test(pin.value)){status.textContent=copy.pin;pin.focus();return;}
   if(action==='lock'&&pin.value!==confirmPin.value){status.textContent=copy.mismatch;confirmPin.focus();return;}
   if(action==='lock')voice?.stop();
   const secret=pin.value;pin.value=confirmPin.value='';
   draw(await api('b2/voice-lock',{action,pin:secret}));status.textContent=t(21);
  }));

  const input=el('input',null,el('label',t(1)+' ',panel));input.maxLength=18;input.value=typeof name==='string'?name:'';
  const actions=el('div',null,panel);actions.className='b2row';
  const change=(action,target=input.value.trim())=>run(async()=>{
   if(!target){input.focus();return;}
   draw(await api('b2/safety',{action,name:target}));status.textContent=t(21);
  });
  button(actions,t(3),()=>change('block'));button(actions,t(5),()=>change('mute'));
  button(actions,t(31),()=>run(async()=>draw(await api('b2/safety'))));
  const individual=el('div',null,panel);
  button(actions,t(32),()=>{
   const target=input.value.trim().toLowerCase();if(!target){input.focus();return;}
   const k='player:'+target;individual.replaceChildren();
   slider(individual,t(32)+' · '+target,Number(prefs.individual[k]??100),v=>prefs.individual[k]=v);
  });
  const contacts=el('div',null,panel);
  function draw(d){
   if(g!==generation)return;safety=d;voice?.syncMuted(d.contacts);
   if(!d.voice.channels.includes(prefs.channel)&&d.voice.channels.length&&voice?.state==='off'){
    channel.value=prefs.channel=d.voice.channels[0];
   }
   lockTitle.textContent=lockAction.textContent=d.voice.locked?copy.unlock:copy.lock;
   confirmLabel.hidden=d.voice.locked;
   contacts.replaceChildren();
   if(d.contacts.length)el('h3',t(23),contacts);
   for(const row of d.contacts){
    const line=el('div',null,contacts);line.className='b2row';
    el('span',row.name,line);button(line,t(row.kind==='block'?4:6),()=>change(row.kind==='block'?'unblock':'unmute',row.name));
   }
   updatePanel?.();
  }
  draw(safety);
  el('h3',t(2),panel);el('p',t(22),panel);const reason=el('select',null,el('label',t(7)+' ',panel));
  ['Harassment','Threats','Inappropriate contact','Cheating','Spam','Other'].forEach((v,i)=>{el('option',t(24+i),reason).value=v;});
  const detail=el('textarea',null,el('label',t(30)+' ',panel));detail.maxLength=180;
  const submit=button(panel,t(8),()=>run(async()=>{
   if(!input.value.trim()){input.focus();return;}
   submit.disabled=true;
   try{await api('z2/report',{name:input.value.trim(),reason:reason.value+': '+detail.value.trim()});status.textContent=t(21);detail.value='';}
   finally{submit.disabled=false;}
  }));
  if(typeof safety.voice.serverEnabled==='boolean'){
   el('h3',t(33),panel);
   const pause=button(panel,'',()=>run(async()=>{
    draw(await api('b2/admin/voice',{enabled:!safety.voice.serverEnabled}));updateSwitch();
   }));
   function updateSwitch(){pause.disabled=!safety.voice.operatorEnabled;pause.textContent=pause.disabled?copy.operator:safety.voice.serverEnabled?copy.disable:copy.enable;}
   updateSwitch();
   button(panel,t(35),()=>run(showReports));
   const results=el('div',null,panel);
   async function showReports(){
    const {reports}=await api('z2/admin');if(g!==generation)return;results.replaceChildren();
    if(!reports.length)el('p',copy.empty,results);
    for(const r of reports){
     el('p',(r.urgent&&!r.resolved_at?copy.urgent+' · ':'')+'#'+r.id+' · '+r.reporter+' → '+r.target+' · '+r.reason+(r.resolved_at?' ✓':''),results);
     if(r.resolved_at)continue;
     const note=el('input',null,el('label',copy.note+' ',results));note.maxLength=240;
     button(results,t(34),()=>run(async()=>{
      if(note.value.trim().length<3){note.focus();return;}
      await api('z2/admin/action',{action:'resolve',reportId:r.id,reason:note.value.trim()});await showReports();
     }));
    }
   }
  }
 }
 overlay.addEventListener('keydown',e=>{
  if(e.key==='Escape'){e.stopPropagation();close();return;}
  if(e.key!=='Tab')return;
  const nodes=[...overlay.querySelectorAll('button:enabled,input:enabled,select:enabled,textarea:enabled,summary')].filter(n=>n.getClientRects().length);
  const first=nodes[0],last=nodes[nodes.length-1];
  if(e.shiftKey&&document.activeElement===first){e.preventDefault();last?.focus();}
  if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first?.focus();}
 });
 for(const id of ['z1SettingsMenu','pauseMenu']){
  const root=$(id);if(!root||root.querySelector('[data-b2-safety]'))continue;
  const b=button(root.querySelector('.z1-screen-body')||root,t(0),()=>open());b.dataset.b2Safety='1';b.className='secondary full';
 }
 function playerButton(name,caption=t(0)){
  const b=button(null,caption,()=>open(name));b.className='secondary';
  b.setAttribute('aria-label',t(0)+' · '+name);return b;
 }
 window.RXSafePlay={open,close,playerButton};
 new MutationObserver(()=>{
  for(const b of document.querySelectorAll('[data-b2-safety]'))b.textContent=t(0);
  window.RXB2Voice?.refresh();
  if(!overlay.hidden)void open();
 }).observe(document.documentElement,{attributes:true,attributeFilter:['lang']});
})();
