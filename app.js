/* FC Rebordões · Gestão — código da app (fora do index.html para a política de segurança CSP bloquear código injetado) */
{
/* ================= DADOS ================= */
const POS=['Guarda-redes','Fixo','Ala','Pivô','Universal'];
/* categorias da equipa técnica e staff: não contam nas estatísticas, convocatórias nem no quadro tático */
const STAFF=['Presidente','Treinador','Treinador adjunto','Diretor','Delegado','Massagista'];
const isStaff=p=>STAFF.includes(p.role);
const ETYPES={Treino:'#2fbf71',Jantar:'#f2c14e','Reunião':'#6f97ff',Outro:'#c9b3ff'};const ecol=t=>ETYPES[t]||'#c9b3ff';
const EVT={golo:'Golo',assist:'Assistência',amarelo:'Cartão amarelo',vermelho:'Cartão vermelho',falta:'Falta'};
/* os dados (plantel, jogos, fotos) estão só na base de dados, protegidos pelo login */
const DEFAULT={v:1,players:[],games:[],plays:[],agenda:[],seasons:[]};

let S=clone(DEFAULT), PH={}, LOGO=null, db=null, readOnly=false;
/* Base de dados fora do Claude (Supabase). Preencher com o URL do projeto e a chave pública (anon). */
const SUPA={url:'https://zmdufctockaqrwchsglt.supabase.co',key:'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InptZHVmY3RvY2thcXJ3Y2hzZ2x0Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTU5NjMxOTksImV4cCI6MjExMTUzOTE5OX0.9jqwihbWckcwU3j81mheyXuepxbbwhijWSqrWE0xkUk'};
/* ================= CONTAS (login Supabase) =================
   admin: tudo + gerir contas · tecnica: ver e alterar · jogadora: só ver.
   As regras a sério estão na base de dados (supabase-setup.sql); aqui só se esconde o que não se pode usar. */
const ROLES={admin:'Administrador',tecnica:'Equipa técnica',jogadora:'Jogadora'};
let AUTH=null,ROLE=null,SRV=null;
/* "Manter sessão iniciada": sem isso a sessão e os dados ficam só até fechar o browser */
let REMEMBER=true;try{REMEMBER=localStorage.getItem('fcr-remember')!=='0'}catch(e){}
const ds=()=>{try{return REMEMBER?localStorage:sessionStorage}catch(e){return localStorage}};
try{AUTH=JSON.parse(localStorage.getItem('fcr-auth')||sessionStorage.getItem('fcr-auth')||'null')}catch(e){AUTH=null}
const pwOK=pw=>pw.length>=8&&/[A-Za-z]/.test(pw)&&/[0-9]/.test(pw);
const PWMSG='A password tem de ter pelo menos 8 caracteres, com letras e números.';
const useAuth=()=>!inClaude()&&!!(SUPA.url&&SUPA.key);
const isRO=()=>useAuth()&&ROLE!=='admin'&&ROLE!=='tecnica';
const API=p=>SUPA.url.replace(/\/+$/,'')+p;
const APPURL=location.origin+location.pathname;
/* links dos emails (recuperar password / confirmar conta) chegam com a sessão no endereço */
const HASHAUTH=(()=>{const h=location.hash||'';if(!/access_token=|error_description=/.test(h))return null;const q=new URLSearchParams(h.slice(1));
  try{history.replaceState(null,'',location.pathname+location.search+'#inicio')}catch(e){}
  if(q.get('error_description'))return {error:q.get('error_description')};
  return {type:q.get('type'),s:{access_token:q.get('access_token'),refresh_token:q.get('refresh_token'),expires_at:+q.get('expires_at')||Math.floor(Date.now()/1000)+(+q.get('expires_in')||3600),user:{}}}})();
function authSave(s){AUTH=s;try{localStorage.removeItem('fcr-auth');sessionStorage.removeItem('fcr-auth');if(s)ds().setItem('fcr-auth',JSON.stringify(s))}catch(e){}}
function sessFrom(j,old){return {access_token:j.access_token,refresh_token:j.refresh_token,expires_at:j.expires_at||Math.floor(Date.now()/1000)+(j.expires_in||3600),user:{id:j.user?j.user.id:old&&old.user.id,email:j.user?j.user.email:old&&old.user.email},role:old&&old.role,must:j.user?!!(j.user.user_metadata&&j.user.user_metadata.must_change):!!(old&&old.must)}}
function authMsg(j,st){const m=String((j&&(j.msg||j.error_description||j.message||j.error))||'')+' '+String((j&&(j.error_code||j.code))||'');
  if(/invalid login|invalid_credentials|invalid_grant/i.test(m))return 'Email ou password errados.';
  if(/not confirmed/i.test(m))return 'Ainda não confirmaste o email: abre o link que recebeste.';
  if(/already registered|user_already_exists/i.test(m))return 'Já existe uma conta com este email.';
  if(/password should|weak_password/i.test(m))return 'A password tem de ter pelo menos 6 caracteres.';
  if(/same_password|should be different/i.test(m))return 'A nova password tem de ser diferente da antiga.';
  if(/rate limit|over_email_send_rate_limit/i.test(m)||st===429)return 'Demasiadas tentativas. Espera uns minutos e tenta outra vez.';
  if(/signups? not allowed|signup_disabled/i.test(m))return 'A criação de contas está desligada no Supabase (Authentication → Sign In / Providers).';
  if(/invalid.*email|email_address_invalid/i.test(m))return 'Este email não é válido.';
  return m.trim()||('Erro '+st)}
async function authFetch(path,o={},token){let r;
  try{r=await fetch(API('/auth/v1'+path),Object.assign({},o,{headers:{apikey:SUPA.key,'Content-Type':'application/json',Authorization:'Bearer '+(token||SUPA.key)}}))}
  catch(e){const x=new Error('Sem ligação à internet.');x.offline=true;throw x}
  let j=null;try{j=await r.json()}catch(e){}
  if(!r.ok){const x=new Error(authMsg(j,r.status));x.status=r.status;throw x}return j}
let refreshing=null;
function authRefresh(){if(!refreshing)refreshing=(async()=>{try{const j=await authFetch('/token?grant_type=refresh_token',{method:'POST',body:JSON.stringify({refresh_token:AUTH.refresh_token})});authSave(sessFrom(j,AUTH))}
  catch(e){if(!e.offline)authSave(null);throw e}finally{refreshing=null}})();return refreshing}
async function authToken(){if(!AUTH)return null;
  if(AUTH.expires_at*1000-Date.now()<90000){try{await authRefresh()}catch(e){if(!e.offline)return null}}
  return AUTH&&AUTH.access_token}
async function rest(path,o={}){const tok=await authToken();let r;
  try{r=await fetch(API('/rest/v1'+path),Object.assign({},o,{headers:Object.assign({apikey:SUPA.key,'Content-Type':'application/json',Authorization:'Bearer '+(tok||SUPA.key)},o.headers||{})}))}
  catch(e){const x=new Error('Sem ligação à internet.');x.offline=true;throw x}
  let j=null;if(r.status!==204){try{j=await r.json()}catch(e){}}
  if(!r.ok){const x=new Error((j&&(j.message||j.hint))||('Erro '+r.status));x.status=r.status;throw x}return j}
/* devolve o papel desta conta (e torna admin a primeira conta, se ainda não houver nenhum) */
async function loadRole(){ROLE=await rest('/rpc/entrar',{method:'POST',body:'{}'})||null;if(AUTH){AUTH.role=ROLE;authSave(AUTH)}return ROLE}
function applyRole(){document.body.classList.toggle('ro',isRO());const b=$('#acctBtn');
  if(!useAuth()||!AUTH){b.hidden=true;return}
  b.hidden=false;b.innerHTML=`${esc((AUTH.user&&AUTH.user.email||'Conta').split('@')[0])} <span class="rl">· ${esc(ROLES[ROLE]||'sem acesso')}</span>`}
function roBlock(){toast('A tua conta é só para ver. Para alterar, fala com a equipa técnica.');if(SRV){S=normalize(clone(SRV));renderAll()}}
function genPw(){const a='abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';for(;;){const v=new Uint32Array(12);crypto.getRandomValues(v);const p=[...v].map(x=>a[x%a.length]).join('');if(pwOK(p))return p}}
function clearLocal(){['fcr-state','fcr-photos','fcr-logo','fcr-auth','fcr-board'].forEach(k=>{try{localStorage.removeItem(k);sessionStorage.removeItem(k)}catch(e){}})}
async function logout(){try{await Promise.race([pushOff(true),new Promise(r=>setTimeout(r,2500))])}catch(e){}const t=AUTH&&AUTH.access_token;if(t)authFetch('/logout',{method:'POST'},t).catch(()=>{});clearLocal();AUTH=null;ROLE=null;setTimeout(()=>location.reload(),150)}

/* ecrã de entrada: só termina quando há sessão com acesso */
function showLogin(mode,info){return new Promise(done=>{
  const el=$('#login'),box=el.querySelector('.lgbox');let hasAdmin=true,err='';info=info||'';
  el.classList.add('on');document.body.classList.add('locked');
  rest('/rpc/has_admin',{method:'POST',body:'{}'}).then(v=>{hasAdmin=v!==false;if(!hasAdmin&&mode==='in')draw()}).catch(()=>{});
  const head=(t,s)=>`<div class="lghead"><img src="icons/icon-192.png" alt=""><div><h2>${t}</h2><p class="muted" style="font-size:13.5px">${s}</p></div></div>`;
  const msgs=()=>(err?`<p class="lgerr" role="alert">${esc(err)}</p>`:'')+(info?`<p class="lginfo">${esc(info)}</p>`:'');
  const finish=()=>{el.classList.remove('on');document.body.classList.remove('locked');box.innerHTML='';done()};
  const busy=(b,on)=>{if(b){b.disabled=on;b.style.opacity=on?.6:1}};
  async function afterSession(){try{await loadRole()}catch(e){err=e.message;draw();return}
    if(ROLE&&AUTH&&AUTH.must){mode='newpw';err='';info='Por segurança, escolhe uma password só tua antes de continuar.';draw();return}
    if(ROLE)finish();else{mode='noacc';err='';info='';draw()}}
  function draw(){const keep={};['lgN','lgE'].forEach(id=>{const x=box.querySelector('#'+id);if(x)keep[id]=x.value});
    if(mode==='in')box.innerHTML=head('FC Rebordões','Entra com a tua conta')+`<form id="lgF" class="lgbox" style="padding:0;border:0;background:none">
      <label class="f">Email<input type="email" id="lgE" autocomplete="username" required></label>
      <label class="f">Password<input type="password" id="lgP" autocomplete="current-password" required></label>
      <label style="display:flex;gap:8px;align-items:center;font-size:13.5px;font-weight:600;color:var(--mute)"><input type="checkbox" id="lgR" ${REMEMBER?'checked':''} style="width:18px;height:18px;accent-color:var(--red)"> Manter sessão iniciada neste aparelho</label>
      <p class="note" style="margin-top:-6px">Desliga num computador ou telemóvel que não seja teu.</p>${msgs()}
      <button class="btn red" id="lgGo">Entrar</button></form>
      <button class="lglink" data-m="reset">Esqueci-me da password</button>
      ${hasAdmin?'':'<button class="lglink" data-m="first">Primeira vez? Criar a conta de administrador</button>'}`;
    else if(mode==='first')box.innerHTML=head('Conta de administrador','Esta conta pode alterar tudo e criar as contas da equipa')+`<form id="lgF" class="lgbox" style="padding:0;border:0;background:none">
      <label class="f">Nome<input type="text" id="lgN" autocomplete="name" required></label>
      <label class="f">Email<input type="email" id="lgE" autocomplete="username" required></label>
      <label class="f">Password (8 ou mais caracteres, com letras e números)<input type="password" id="lgP" autocomplete="new-password" minlength="8" required></label>${msgs()}
      <button class="btn red" id="lgGo">Criar conta</button></form><button class="lglink" data-m="in">Já tenho conta</button>`;
    else if(mode==='reset')box.innerHTML=head('Recuperar a password','Enviamos-te um email com um link para escolheres outra')+`<form id="lgF" class="lgbox" style="padding:0;border:0;background:none">
      <label class="f">Email<input type="email" id="lgE" autocomplete="username" required></label>${msgs()}
      <button class="btn red" id="lgGo">Enviar email</button></form><button class="lglink" data-m="in">Voltar</button>`;
    else if(mode==='newpw')box.innerHTML=head('Nova password','Escolhe a password que vais usar a partir de agora')+`<form id="lgF" class="lgbox" style="padding:0;border:0;background:none">
      <label class="f">Nova password (8 ou mais caracteres, com letras e números)<input type="password" id="lgP" autocomplete="new-password" minlength="8" required></label>
      <label class="f">Repetir a nova password<input type="password" id="lgP2" autocomplete="new-password" required></label>${msgs()}
      <button class="btn red" id="lgGo">Guardar e entrar</button></form>`;
    else if(mode==='noacc')box.innerHTML=head('Sem acesso',esc(AUTH&&AUTH.user&&AUTH.user.email||''))+`<p>A tua conta existe, mas ainda não tem acesso à app. Pede ao administrador para te adicionar.</p>${msgs()}
      <button class="btn red" id="lgRetry">Tentar outra vez</button><button class="lglink" id="lgOut">Sair e entrar com outra conta</button>`;
    box.querySelectorAll('[data-m]').forEach(b=>b.onclick=()=>{mode=b.dataset.m;err='';info='';draw()});
    for(const id in keep){const x=box.querySelector('#'+id);if(x&&!x.value)x.value=keep[id]}
    const f=box.querySelector('#lgF');if(f){f.onsubmit=submit;const i=[...f.querySelectorAll('input:not([type=checkbox])')].find(x=>!x.value)||f.querySelector('input');if(i)setTimeout(()=>i.focus(),30)}
    if(box.querySelector('#lgRetry'))box.querySelector('#lgRetry').onclick=()=>{err='';afterSession()};
    if(box.querySelector('#lgOut'))box.querySelector('#lgOut').onclick=logout;
  }
  async function submit(ev){ev.preventDefault();const b=box.querySelector('#lgGo');busy(b,true);err='';info='';
    const E=box.querySelector('#lgE'),P=box.querySelector('#lgP'),N=box.querySelector('#lgN');
    const email=E?E.value.trim().toLowerCase():'',pw=P?P.value:'';
    try{
      if(mode==='in'){const R=box.querySelector('#lgR');REMEMBER=!R||R.checked;try{localStorage.setItem('fcr-remember',REMEMBER?'1':'0')}catch(e){}
        if(!REMEMBER)['fcr-state','fcr-photos','fcr-logo','fcr-board'].forEach(k=>{try{localStorage.removeItem(k)}catch(e){}});
        authSave(sessFrom(await authFetch('/token?grant_type=password',{method:'POST',body:JSON.stringify({email,password:pw})})));return afterSession()}
      if(mode==='first'){if(!pwOK(pw))throw new Error(PWMSG);
        const j=await authFetch('/signup',{method:'POST',body:JSON.stringify({email,password:pw,data:{name:N.value.trim()}})});
        if(j&&j.access_token){authSave(sessFrom(j));return afterSession()}
        mode='in';info='Conta criada. Abre o email de confirmação que te enviámos e depois entra aqui.';draw();return}
      if(mode==='reset'){await authFetch('/recover?redirect_to='+encodeURIComponent(APPURL),{method:'POST',body:JSON.stringify({email})});
        mode='in';info='Se o email tiver conta, vais receber um link para escolher outra password.';draw();return}
      if(mode==='newpw'){if(!pwOK(pw))throw new Error(PWMSG);if(pw!==box.querySelector('#lgP2').value)throw new Error('As duas passwords não são iguais.');
        await authFetch('/user',{method:'PUT',body:JSON.stringify({password:pw,data:{must_change:false}})},await authToken());if(AUTH){AUTH.must=false;authSave(AUTH)}return afterSession()}
    }catch(e){err=e.message;if(mode==='newpw'&&!AUTH){mode='in';err='O link já não é válido. Pede outro em "Esqueci-me da password".'}draw()}
    busy(b,false)}
  if(mode==='noacc'||mode==='newpw'||mode==='in'||mode==='first'||mode==='reset')draw();
})}

async function ensureLogin(){
  if(HASHAUTH&&HASHAUTH.s&&HASHAUTH.s.access_token){authSave(HASHAUTH.s);
    try{const u=await authFetch('/user',{},AUTH.access_token);AUTH.user={id:u.id,email:u.email};authSave(AUTH)}catch(e){}
    if(HASHAUTH.type==='recovery')return showLogin('newpw')}
  if(AUTH){try{await loadRole();if(ROLE&&AUTH.must)return showLogin('newpw','Por segurança, escolhe uma password só tua antes de continuar.');if(ROLE)return;return showLogin('noacc')}
    catch(e){if(e.offline){ROLE=AUTH.role||null;return}authSave(null)}}
  return showLogin('in',HASHAUTH&&HASHAUTH.error?'O link do email já não é válido. Pede outro.':'')}

/* janela "A minha conta" e gestão das contas (só admin) */
function acctModal(){if(!AUTH)return;
  openM(`<h3>A minha conta</h3><p class="muted" style="margin-top:-6px;overflow-wrap:anywhere">${esc(AUTH.user&&AUTH.user.email||'')} · <b style="color:var(--ink)">${esc(ROLES[ROLE]||'sem acesso')}</b></p>
  ${ROLE==='admin'?'<div class="card" style="margin-top:12px"><div class="h3">Contas da equipa</div><p class="muted" style="margin-top:0">Cria contas para as jogadoras e para a equipa técnica e escolhe o que cada uma pode fazer.</p><div class="mact" style="margin-top:0"><button class="btn red" id="aUsers">Gerir contas</button><button class="btn" id="aBk">Cópias de segurança</button></div></div>':''}
  ${ROLE==='jogadora'?'<p class="note">A tua conta é de jogadora: vês tudo, mas só a equipa técnica pode alterar.</p>':''}
  <div class="h3" style="margin-top:16px">Notificações</div><div id="pushBox"><p class="muted">A verificar…</p></div>
  <div class="h3" style="margin-top:16px">Mudar a password</div>
  <div class="fg"><label class="f">Nova password (8+ com letras e números)<input type="password" id="aPw" autocomplete="new-password" minlength="8"></label><label class="f">Repetir a nova password<input type="password" id="aPw2" autocomplete="new-password"></label></div>
  <div class="mact"><button class="btn" id="aPwSave">Guardar password</button><span class="sp"></span><button class="btn ghost" id="aOut">Sair da conta</button><button class="btn ghost" id="aClose">Fechar</button></div>`,true);
  pushBox();if($('#aUsers'))$('#aUsers').onclick=usersModal;if($('#aBk'))$('#aBk').onclick=backupModal;
  $('#aClose').onclick=closeM;$('#aOut').onclick=logout;
  $('#aPwSave').onclick=async()=>{const a=$('#aPw').value,b=$('#aPw2').value;if(!pwOK(a))return toast(PWMSG);if(a!==b)return toast('As duas passwords não são iguais.');
    try{await authFetch('/user',{method:'PUT',body:JSON.stringify({password:a,data:{must_change:false}})},await authToken());$('#aPw').value=$('#aPw2').value='';toast('Password mudada.')}catch(e){toast(e.message)}};
}
async function usersModal(){
  openM('<h3>Contas da equipa</h3><p class="muted">A carregar…</p>',true);
  let mem=[],inv=[];
  let hasJ=true;
  try{[mem,inv]=await Promise.all([rest('/members?select=user_id,email,name,role,jogadora&order=created_at').catch(e=>{hasJ=false;return rest('/members?select=user_id,email,name,role&order=created_at')}),rest('/invites?select=email,name,role&order=created_at')])}
  catch(e){openM(`<h3>Contas da equipa</h3><p class="lgerr">Não foi possível carregar as contas (${esc(e.message)}). Confirma que correste o supabase-setup.sql novo no Supabase.</p><div class="mact"><button class="btn ghost" id="uBack">Voltar</button></div>`,true);$('#uBack').onclick=acctModal;return}
  const me=AUTH.user&&AUTH.user.id;
  /* Administrador: pode tudo, incluindo gerir contas (ex.: presidente) */
  const sel=(r,attr)=>`<select ${attr} aria-label="Papel"><option value="admin" ${r==='admin'?'selected':''}>Administrador (pode tudo)</option><option value="tecnica" ${r==='tecnica'?'selected':''}>Equipa técnica (altera)</option><option value="jogadora" ${r==='jogadora'?'selected':''}>Jogadora (só vê)</option></select>`;
  /* qualquer pessoa do plantel, atletas e equipa técnica, pode ter a conta ligada à sua ficha (para responder se vai e receber avisos) */
  const plist=S.players.slice().sort((a,b)=>isStaff(a)-isStaff(b)||String(a.name).localeCompare(String(b.name)));
  const jsel=m=>hasJ&&(m.role!=='admin'||m.user_id===me)?`<select class="usel" data-uj="${esc(m.user_id)}" aria-label="Jogadora ligada a esta conta"><option value="">— sem ficha no plantel —</option>${plist.map(p=>`<option value="${esc(p.id)}" ${m.jogadora===p.id?'selected':''}>${isStaff(p)?`${esc(p.name)} (${esc(p.role)})`:'É a '+esc(p.name)}</option>`).join('')}</select>`:'';
  const rows=mem.map(m=>`<div class="urow"><div class="who"><b>${esc(m.name||m.email)}</b><small>${esc(m.email)}</small>${jsel(m)}</div>
      ${m.user_id===me||m.role==='admin'?`<span class="rtx muted">${esc(ROLES[m.role])}${m.user_id===me?' (tu)':''}</span><span></span>`:`${sel(m.role,`data-u="${esc(m.user_id)}"`)}<button class="btn sm ghost" data-du="${esc(m.user_id)}">Remover</button>`}</div>`).join('');
  const irows=inv.map(i=>`<div class="urow"><div class="who"><b>${esc(i.name||i.email)}</b><small>${esc(i.email)} · ainda não entrou: liga a ficha do plantel depois da primeira entrada</small></div><span class="rtx muted">${esc(ROLES[i.role])}</span><button class="btn sm ghost" data-di="${esc(i.email)}">Remover</button></div>`).join('');
  openM(`<h3>Contas da equipa</h3>
    <div class="h3">Com acesso</div>${rows||'<p class="muted">Ninguém ainda.</p>'}
    ${irows?`<div class="h3" style="margin-top:14px">Criadas, à espera da primeira entrada</div>${irows}`:''}
    <div class="card" style="margin-top:16px"><div class="h3">Nova conta</div>
      <div class="fg"><label class="f">Nome<input type="text" id="nN" placeholder="Ex.: Ana"></label><label class="f">Email<input type="email" id="nE" autocomplete="off"></label><label class="f">Repetir o email<input type="email" id="nE2" autocomplete="off"></label>
      <label class="f">Papel${sel('jogadora','id="nR"')}</label><label class="f">Password inicial<input type="text" id="nP" value="${genPw()}" autocomplete="off"></label></div>
      <p class="note">A pessoa entra com este email e esta password e tem de escolher uma password nova logo na primeira entrada.</p>
      <div class="mact" style="margin-top:10px"><button class="btn red" id="nGo">Criar conta</button></div><div id="nOut"></div></div>
    <p class="note">Remover tira o acesso à app. Para apagar a conta de vez, apaga-a também no Supabase (Authentication → Users).</p>
    <div class="mact"><button class="btn ghost" id="uBack">Voltar</button><span class="sp"></span><button class="btn ghost" id="uClose">Fechar</button></div>`,true);
  $('#uBack').onclick=acctModal;$('#uClose').onclick=closeM;
  $$('#md select[data-uj]').forEach(s=>s.onchange=async()=>{try{const r=await rest('/members?user_id=eq.'+encodeURIComponent(s.dataset.uj)+'&select=user_id',{method:'PATCH',headers:{Prefer:'return=representation'},body:JSON.stringify({jogadora:s.value||null})});
    /* sem linhas alteradas = a base de dados não deixou (ex.: a própria conta de admin sem o SQL novo) */
    if(Array.isArray(r)&&!r.length){toast('A base de dados não deixou ligar esta conta. Corre o supabase-novidades.sql atualizado no Supabase.');usersModal();return}
    toast(s.value?'Conta ligada a '+(pl(s.value)||{}).name+'.':'Conta desligada.');if(s.dataset.uj===(AUTH.user&&AUTH.user.id))loadMe()}catch(e){toast('Não foi possível ligar: '+e.message);usersModal()}});
  if(hasJ){const sug=mem.filter(m=>m.role!=='admin'&&!m.jogadora).map(m=>({m,p:plist.find(p=>norm(p.name)===norm(m.name)||norm(nm1(p))===norm(m.name))})).filter(x=>x.p&&!mem.some(o=>o.jogadora===x.p.id));
    if(sug.length){const b=document.createElement('button');b.className='btn sm';b.textContent=`Ligar ${sug.length} ${sug.length===1?'conta':'contas'} pelo nome`;b.style.margin='6px 0';
      b.onclick=async()=>{let n=0;for(const x of sug){try{await rest('/members?user_id=eq.'+encodeURIComponent(x.m.user_id),{method:'PATCH',headers:{Prefer:'return=minimal'},body:JSON.stringify({jogadora:x.p.id})});n++}catch(e){}}toast(n+' contas ligadas.');usersModal()};
      const h=$('#md .h3');if(h)h.after(b)}}
  $$('#md select[data-u]').forEach(s=>s.onchange=async()=>{try{await rest('/members?user_id=eq.'+encodeURIComponent(s.dataset.u),{method:'PATCH',headers:{Prefer:'return=minimal'},body:JSON.stringify({role:s.value})});toast('Papel mudado para '+ROLES[s.value]+'.')}catch(e){toast('Não foi possível mudar: '+e.message);usersModal()}});
  $$('#md [data-du]').forEach(b=>b.onclick=()=>confirmBtn(b,async()=>{try{await rest('/members?user_id=eq.'+encodeURIComponent(b.dataset.du),{method:'DELETE'});toast('Acesso removido.');usersModal()}catch(e){toast('Não foi possível remover: '+e.message)}}));
  $$('#md [data-di]').forEach(b=>b.onclick=()=>confirmBtn(b,async()=>{try{await rest('/invites?email=eq.'+encodeURIComponent(b.dataset.di),{method:'DELETE'});toast('Conta removida da lista.');usersModal()}catch(e){toast('Não foi possível remover: '+e.message)}}));
  $('#nGo').onclick=async()=>{const name=$('#nN').value.trim(),email=$('#nE').value.trim().toLowerCase(),role=$('#nR').value,pw=$('#nP').value.trim();
    if(!name){$('#nN').focus();return toast('Escreve o nome.')}
    if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)){$('#nE').focus();return toast('Escreve um email válido.')}
    if(email!==$('#nE2').value.trim().toLowerCase()){$('#nE2').focus();return toast('Os dois emails não são iguais: confirma se está bem escrito.')}
    if(!pwOK(pw)){$('#nP').focus();return toast(PWMSG)}
    if(mem.some(m=>m.email===email))return toast('Esta pessoa já tem acesso: muda o papel na lista.');
    const b=$('#nGo');b.disabled=true;b.textContent='A criar…';
    try{
      await rest('/invites',{method:'POST',headers:{Prefer:'resolution=merge-duplicates,return=minimal'},body:JSON.stringify({email,name,role})});
      let existed=false,confirm=false;
      try{const j=await authFetch('/signup',{method:'POST',body:JSON.stringify({email,password:pw,data:{name,must_change:true}})});confirm=!(j&&j.access_token)}  /* a sessão da nova conta não é guardada: continuas com a tua */
      catch(e){if(/Já existe/.test(e.message))existed=true;else throw e}
      const txt=existed?`${name} já tinha conta com este email. Quando entrar com a password dela, fica com o papel ${ROLES[role]}.`
        :`Olá ${name}! Já tens conta na app do FC Rebordões.\nEndereço: ${APPURL}\nEmail: ${email}\nPassword: ${pw}${confirm?'\nAntes de entrares, abre o email de confirmação que vais receber.':''}\nNa primeira entrada vais escolher uma password só tua. Apaga esta mensagem depois disso.`;
      await usersModal();
      $('#nOut').innerHTML=`<p class="lginfo" style="margin-top:12px">Conta criada (${esc(ROLES[role])}). ${existed?'':'Envia estes dados à '+esc(name)+':'}</p><div class="cred" id="nCred">${esc(txt)}</div>${existed?'':'<div class="mact" style="margin-top:8px"><button class="btn" id="nCopy">Copiar mensagem</button></div>'}`;
      if($('#nCopy'))$('#nCopy').onclick=()=>{(navigator.clipboard?navigator.clipboard.writeText(txt):Promise.reject()).then(()=>toast('Mensagem copiada.')).catch(()=>{const r=document.createRange();r.selectNodeContents($('#nCred'));const s=getSelection();s.removeAllRanges();s.addRange(r);toast('Seleciona e copia o texto.')})};
      $('#nOut').scrollIntoView({block:'nearest'});
    }catch(e){toast('Não foi possível criar a conta: '+e.message);b.disabled=false;b.textContent='Criar conta'}};
}

/* Cópias de segurança (só admin): versões guardadas automaticamente + ficheiro para descarregar/repor */
const fmtDT=t=>{if(!t)return '—';const d=new Date(t);return d.getDate()+' '+MES[d.getMonth()]+' '+d.getFullYear()+', '+String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0')};
const DOCPATH=/^(app\/state|brand\/logo|photos\/[A-Za-z0-9_-]{1,60})$/;
async function putDoc(path,data){await rest('/docs',{method:'POST',headers:{Prefer:'resolution=merge-duplicates,return=minimal'},body:JSON.stringify({path,data})})}
async function backupModal(){
  openM('<h3>Cópias de segurança</h3><p class="muted">A carregar…</p>',true);
  let hist=[];try{hist=await rest('/docs_history?select=id,saved_at,replaced_at,replaced_by_email&path=eq.app%2Fstate&order=id.desc&limit=60')||[]}
  catch(e){openM(`<h3>Cópias de segurança</h3><p class="lgerr">Não foi possível carregar o histórico (${esc(e.message)}).</p><div class="mact"><button class="btn ghost" id="bkBack">Voltar</button></div>`,true);$('#bkBack').onclick=acctModal;return}
  openM(`<h3>Cópias de segurança</h3>
    <p class="muted" style="margin-top:-6px">Antes de cada alteração ao plantel, jogos, agenda ou jogadas, a base de dados guarda a versão anterior (uma por cada 10 minutos de edição; ficam as últimas 60).</p>
    <div class="h3" style="margin-top:12px">Versões anteriores</div>
    ${hist.map(h=>`<div class="urow"><div class="who"><b>Versão de ${esc(fmtDT(h.saved_at||h.replaced_at))}</b><small>Substituída em ${esc(fmtDT(h.replaced_at))}${h.replaced_by_email?' por '+esc(h.replaced_by_email):''}</small></div><span></span><button class="btn sm ghost" data-rv="${+h.id}">Repor</button></div>`).join('')||'<p class="muted">Ainda não há versões anteriores.</p>'}
    <div class="card" style="margin-top:16px"><div class="h3">Ficheiro de cópia</div>
      <p class="muted" style="margin-top:0">Descarrega tudo (dados, fotos e emblema) para um ficheiro e guarda-o num sítio privado. Tem dados pessoais das jogadoras.</p>
      <div class="mact" style="margin-top:6px"><button class="btn red" id="bkDl">Descarregar cópia</button><button class="btn" id="bkUp">Repor a partir de ficheiro</button></div>
      <input type="file" id="bkIn" accept="application/json,.json" hidden></div>
    <div class="mact"><button class="btn ghost" id="bkBack">Voltar</button><span class="sp"></span><button class="btn ghost" id="bkClose">Fechar</button></div>`,true);
  $('#bkBack').onclick=acctModal;$('#bkClose').onclick=closeM;
  $$('#md [data-rv]').forEach(b=>b.onclick=()=>confirmBtn(b,async()=>{try{
      const r=await rest('/docs_history?select=data&id=eq.'+(+b.dataset.rv));if(!r||!r.length)throw new Error('versão não encontrada');
      await putDoc('app/state',r[0].data);S=normalize(r[0].data);SRV=clone(S);dirty=false;try{ds().setItem('fcr-state',JSON.stringify(S))}catch(e){}
      renderAll();if(BD.play)loadPlay(BD.src&&(PRE.find(p=>p.id===BD.src)||S.plays.find(p=>p.id===BD.src))?BD.src:'x31base');
      toast('Versão reposta.');backupModal()}catch(e){toast('Não foi possível repor: '+e.message)}}));
  $('#bkDl').onclick=async()=>{const b=$('#bkDl');b.disabled=true;try{
      const docs=await rest('/docs?select=path,data&order=path');
      const blob=new Blob([JSON.stringify({app:'fc-rebordoes',formato:1,criado:new Date().toISOString(),docs})],{type:'application/json'});
      const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='fc-rebordoes-copia-'+TODAY+'.json';document.body.appendChild(a);a.click();
      setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},2000);toast('Cópia descarregada.')}catch(e){toast('Não foi possível descarregar: '+e.message)}b.disabled=false};
  $('#bkUp').onclick=()=>$('#bkIn').click();
  $('#bkIn').onchange=async e=>{const f=e.target.files[0];e.target.value='';if(!f)return;
    try{const j=JSON.parse(await f.text());
      if(!j||j.app!=='fc-rebordoes'||!Array.isArray(j.docs))throw new Error('este ficheiro não é uma cópia da app');
      const docs=j.docs.filter(d=>d&&DOCPATH.test(String(d.path))&&d.data&&typeof d.data==='object');
      if(!docs.some(d=>d.path==='app/state'))throw new Error('a cópia não tem os dados da app');
      const st=docs.find(d=>d.path==='app/state').data;
      openM(`<h3>Repor cópia?</h3><p>Ficheiro de ${esc(fmtDT(j.criado))}: ${(st.players||[]).length} jogadoras, ${(st.games||[]).length} jogos, ${(st.agenda||[]).length} eventos e ${docs.filter(d=>d.path.startsWith('photos/')).length} fotos.</p>
        <p class="muted">Substitui os dados atuais. A versão atual fica guardada no histórico, por isso podes voltar atrás.</p>
        <div class="mact"><button class="btn red" id="bkGo">Repor esta cópia</button><button class="btn ghost" id="bkNo">Cancelar</button></div>`,true);
      $('#bkNo').onclick=backupModal;
      $('#bkGo').onclick=async()=>{$('#bkGo').disabled=true;try{for(const d of docs)await putDoc(d.path,d.data);toast('Cópia reposta. A recarregar…');setTimeout(()=>location.reload(),900)}catch(err){toast('Não foi possível repor: '+err.message);$('#bkGo').disabled=false}};
    }catch(err){toast('Não foi possível ler o ficheiro: '+err.message)}};
}

function supaDB(){const base=SUPA.url.replace(/\/+$/,'')+'/rest/v1/docs';
  const req=async(u,o={})=>{const tok=useAuth()?await authToken():null;const H={apikey:SUPA.key,Authorization:'Bearer '+(tok||SUPA.key)};let r;try{r=await fetch(u,Object.assign({},o,{headers:Object.assign({},H,o.headers||{})}))}catch(e){throw {code:'unavailable',message:'sem rede'}}
    if(!r.ok){let t='';try{t=await r.text()}catch(e){}throw {code:r.status===401||r.status===403?'invalid_argument':'unavailable',message:r.status+' '+t.slice(0,120)}}
    return r.status===204?null:r.json().catch(()=>null)};
  const doc=path=>({get:async()=>{const j=await req(base+'?path=eq.'+encodeURIComponent(path)+'&select=data');const ok=Array.isArray(j)&&j.length>0;return {exists:ok,data:()=>ok?j[0].data:undefined}},
    set:async data=>{await req(base,{method:'POST',headers:{'Content-Type':'application/json',Prefer:'resolution=merge-duplicates,return=minimal'},body:JSON.stringify({path,data,updated_at:new Date().toISOString()})})},
    delete:async()=>{await req(base+'?path=eq.'+encodeURIComponent(path),{method:'DELETE'})}});
  return {doc,collection:c=>({doc:id=>doc(c+'/'+id),get:async()=>{const j=await req(base+'?path=like.'+encodeURIComponent(c+'/*')+'&select=path,data');const docs=(j||[]).map(x=>({id:String(x.path).split('/').slice(1).join('/'),exists:true,data:()=>x.data}));return {docs,size:docs.length,empty:!docs.length}}})}}
const inClaude=()=>!!(window.claude&&window.claude.use);
function clone(o){return JSON.parse(JSON.stringify(o))}
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const uid=p=>p+'_'+Math.random().toString(36).slice(2,9);
const ini=n=>String(n||'?').trim().split(/\s+/).map(w=>w[0]).slice(0,2).join('').toUpperCase();
const pl=id=>S.players.find(p=>p.id===id);
let DEFPH={},DEFLOGO='',OPPL={};const ph=id=>id in PH?PH[id]:(DEFPH[id]||'');
function toast(m){const t=$('#toast');t.textContent=m;t.classList.add('on');clearTimeout(toast.h);toast.h=setTimeout(()=>t.classList.remove('on'),Math.max(2200,m.length*55))}

/* ================= GUARDAR ================= */
function setStatus(cls,txt){const s=$('#status');s.className='status '+cls;s.textContent=txt}
let saveT=null,saving=Promise.resolve(),dirty=false,loaded=false;
function save(now){if(isRO()){roBlock();return}dirty=true;clearTimeout(saveT);setStatus('busy','A guardar…');if(now)flush();else saveT=setTimeout(flush,600)}
function flush(){
  clearTimeout(saveT);
  const data=clone(S);
  if(db&&!loaded){setStatus('busy','A guardar…');return}
  try{ds().setItem('fcr-state',JSON.stringify(data))}catch(e){}
  if(!db){setStatus('err','Só neste aparelho');return}
  if(readOnly){setStatus('err','Só leitura');return}
  saving=saving.then(()=>db.doc('app/state').set(data)).then(()=>{dirty=false;setStatus('ok','Guardado na nuvem')}).catch(e=>{toast('Não foi possível guardar ('+((e&&e.code)||(e&&e.message)||'erro')+'). Tenta outra vez.');
    if(e&&e.code==='invalid_argument'&&JSON.stringify(data).length>250000){setStatus('err','Dados demasiado grandes');toast('Há demasiadas jogadas guardadas: apaga algumas.')}
    else if(e&&e.code==='invalid_argument'){readOnly=true;setStatus('err','Só leitura')}
    else setStatus('err','Erro ao guardar ('+((e&&e.code)||'?')+')')});
}
function savePhoto(pid,src){if(isRO())return;
  PH[pid]=src||'';
  try{ds().setItem('fcr-photos',JSON.stringify(PH))}catch(e){}
  if(db&&!readOnly){const r=db.doc('photos/'+pid);r.set({src:src||''}).catch(()=>toast('Não foi possível guardar a foto.'))}
}
function saveLogo(src){if(isRO())return;LOGO=src;try{ds().setItem('fcr-logo',src)}catch(e){}
  if(db&&!readOnly)db.doc('brand/logo').set({src}).catch(()=>toast('Não foi possível guardar o emblema.'))}
/* Jogadas vêm da base de dados: só se aceitam ids simples, números e cores válidas (evita injeção de código no quadro) */
const SAFEID=/^[A-Za-z0-9_-]{1,40}$/,SAFECOL=/^(#[0-9a-fA-F]{3,8}|rgba?\(\s*[\d.]+\s*,\s*[\d.]+\s*,\s*[\d.]+\s*(,\s*[\d.]+\s*)?\))$/;
const cNum=v=>{v=+v;return Number.isFinite(v)?Math.max(-60,Math.min(100,v)):0},cPt=a=>Array.isArray(a)?[cNum(a[0]),cNum(a[1])]:[0,0],cStr=(v,n)=>String(v==null?'':v).slice(0,n);
function cleanPlay(p){if(!p||typeof p!=='object')return null;
  const tokens=(Array.isArray(p.tokens)?p.tokens:[]).filter(t=>t&&SAFEID.test(String(t.id))).slice(0,60).map(t=>({id:String(t.id),t:['h','a','cone'].includes(t.t)?t.t:'a',lb:cStr(t.lb,8),gk:!!t.gk}));
  const ids=new Set(tokens.map(t=>t.id));
  const frames=(Array.isArray(p.frames)?p.frames:[]).slice(0,80).map(f=>{f=f&&typeof f==='object'?f:{};const pos={};
    if(f.pos&&typeof f.pos==='object')for(const k in f.pos)if(ids.has(k))pos[k]=cPt(f.pos[k]);
    const o=typeof f.o==='string'?(ids.has(f.o)?f.o:null):Array.isArray(f.o)?cPt(f.o):null;
    const draw=(Array.isArray(f.draw)?f.draw:[]).slice(0,200).filter(x=>x&&['pen','zone','pass','run','drib'].includes(x.k)&&Array.isArray(x.pts)).map(x=>({k:x.k,col:SAFECOL.test(String(x.col||''))?String(x.col):'#ffffff',pts:x.pts.slice(0,600).map(cPt)})).filter(x=>x.k==='pen'?x.pts.length>0:x.pts.length>=2);
    return {c:cStr(f.c,400),o:o==null?[20,10]:o,pos,draw}});
  if(!tokens.length||!frames.length)return null;
  const roster={};if(p.roster&&typeof p.roster==='object')for(const k in p.roster)if(ids.has(k))roster[k]=cStr(p.roster[k],60);
  return {id:p.id===''||p.id==null?'':SAFEID.test(String(p.id))?String(p.id):uid('j'),name:cStr(p.name,120),cat:'As minhas jogadas',desc:cStr(p.desc,4000),pts:(Array.isArray(p.pts)?p.pts:[]).slice(0,30).map(x=>cStr(x,300)),tokens,frames,roster,origCat:cStr(p.origCat,60)}}
function normalize(d){
  const o=Object.assign(clone(DEFAULT),clone(d||{}));
  ['players','games','plays','agenda'].forEach(k=>{if(!Array.isArray(o[k]))o[k]=[]});
  o.plays=o.plays.map(cleanPlay).filter(Boolean);
  o.seasons=(Array.isArray(o.seasons)?o.seasons:[]).filter(x=>x&&SEAID.test(String(x.id))).map(x=>({id:String(x.id),comp:String(x.comp||'').slice(0,60)}));
  [['2526',''],['2627','ACFAST 26/27']].forEach(([id,comp])=>{if(!o.seasons.some(x=>x.id===id))o.seasons.push({id,comp})});
  o.seasons.sort((a,b)=>b.id.localeCompare(a.id));
  o.players.forEach(p=>{const cs={};if(p.capS&&typeof p.capS==='object')for(const k in p.capS)if(SEAID.test(k)&&['C','SC'].includes(p.capS[k]))cs[k]=p.capS[k];if(p.cap===true&&!Object.keys(cs).length)cs['2627']='C';p.capS=cs;delete p.cap});
  o.players.forEach(p=>{const x=p.ind,D=/^\d{4}-\d{2}-\d{2}$/;if(x&&typeof x==='object'&&['Lesionada','Castigada','Ausente'].includes(x.t))p.ind={t:x.t,de:D.test(x.de)?x.de:'',ate:D.test(x.ate)?x.ate:'',nota:cStr(x.nota,120)};else delete p.ind});
  delete o.amCast;
  o.players.forEach(p=>{p.sea=(Array.isArray(p.sea)?p.sea:[]).map(String).filter(x=>SEAID.test(x));if(!p.sea.length)p.sea=['2627']});
  o.agenda.forEach(e=>{if(e&&e.pres!=null)e.pres=Array.isArray(e.pres)?e.pres.map(String).filter(x=>/^[A-Za-z0-9_-]{1,60}$/.test(x)):undefined});
  o.games.forEach(g=>{if(g.posterP!=null&&!/^[A-Za-z0-9_-]{1,60}$/.test(String(g.posterP)))delete g.posterP;if(g.five!=null){g.five=Array.isArray(g.five)?g.five.map(String).filter(x=>/^[A-Za-z0-9_-]{1,60}$/.test(x)).slice(0,5):undefined;if(!g.five)delete g.five}if(g.convPub!=null&&!/^[0-9T:.\-Z+]{10,40}$/.test(String(g.convPub)))delete g.convPub});
  o.games.forEach(g=>{if(g.comp==='Campeonato')g.comp='ACFAST 26/27';g.events=Array.isArray(g.events)?g.events:[];g.squad=Array.isArray(g.squad)?g.squad:[];if(g.sea!=null&&!/^\d{4}[a-z]$/.test(String(g.sea)))delete g.sea});
  return o;
}
let cloudWarned=false;
function noCloud(){setStatus('err','Só neste aparelho');if(!cloudWarned){cloudWarned=true;setTimeout(()=>toast(inClaude()?'Esta janela não tem acesso à nuvem: as alterações ficam só neste aparelho. Abre a app na página própria para gravar para todos.':'A app ainda não está ligada à base de dados: as alterações ficam só neste aparelho.'),800)}}
async function boot(){
  if(!useAuth()||AUTH)try{const l=ds().getItem('fcr-state');if(l)S=normalize(JSON.parse(l));const p=ds().getItem('fcr-photos');if(p)PH=JSON.parse(p)||{};LOGO=ds().getItem('fcr-logo')||null}catch(e){}
  renderAll();
  fetch('logos.json').then(r=>r.ok?r.json():{}).then(j=>{if(j&&typeof j==='object'){for(const k in j)if(typeof j[k]==='string'&&j[k].startsWith('data:image/'))OPPL[k]=j[k];DEFLOGO=OPPL.rebordoes||'';renderAll()}}).catch(()=>{});
    if(inClaude()){try{db=await window.claude.use('db')}catch(e){db=null}}
  else if(SUPA.url&&SUPA.key){await ensureLogin();applyRole();db=supaDB()}
  if(!db){noCloud();return}
  const timer=setTimeout(()=>{if(!loaded){loaded=true;setStatus('err','Dados lentos: a gravar na mesma');if(dirty)flush()}},8000);
  try{
    const [st,phs,lg]=await Promise.all([db.doc('app/state').get(),db.collection('photos').get(),db.doc('brand/logo').get()]);
    clearTimeout(timer);
    if(dirty){loaded=true;flush()}else if(st.exists&&!loaded)S=normalize(st.data());
    loaded=true;SRV=clone(S);
    phs.docs.forEach(d=>{const v=d.data();if(v&&typeof v.src==='string'&&(v.src===''||v.src.startsWith('data:image/')))PH[d.id]=v.src});
    if(lg.exists){const v=lg.data();if(v&&typeof v.src==='string'&&v.src.startsWith('data:image/'))LOGO=v.src}
    if(!dirty)setStatus('ok','Guardado na nuvem');renderAll();
  }catch(e){clearTimeout(timer);loaded=true;setStatus('err','Sem ligação aos dados');if(dirty)flush()}
}

/* ================= DATAS ================= */
const TODAY=(()=>{const d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')})();
const MES=['jan','fev','mar','abr','mai','jun','jul','ago','set','out','nov','dez'];
const MESL=['janeiro','fevereiro','março','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro'];
const DIA=['dom','seg','ter','qua','qui','sex','sáb'];
const DIAL=['Domingo','Segunda-feira','Terça-feira','Quarta-feira','Quinta-feira','Sexta-feira','Sábado'];
function pd(s){if(!s)return null;const [y,m,d]=s.split('-').map(Number);return new Date(y,m-1,d)}
function fmtLong(g){const d=pd(g.date);if(!d)return 'Data por confirmar';return DIAL[d.getDay()]+', '+d.getDate()+' de '+MESL[d.getMonth()]+(g.time?' · '+g.time:'')}
/* jogo do cartão do Início: o próximo, mas um jogo que já começou fica lá até se lançar o resultado */
const heroGame=()=>S.games.filter(g=>g.status!=='done'&&g.date&&inSel(g)).sort((a,b)=>(a.date+(a.time||'')).localeCompare(b.date+(b.time||'')))[0];
const gStart=g=>{const d=pd(g.date);if(g.time){const [hh,mm]=g.time.split(':');d.setHours(+hh||0,+mm||0)}else d.setHours(12);return d};
const upcoming=()=>S.games.filter(g=>g.status!=='done'&&g.date&&g.date>=TODAY&&inSel(g)).sort((a,b)=>(a.date+a.time).localeCompare(b.date+b.time));
const doneGames=()=>S.games.filter(g=>g.status==='done'&&inSel(g)).sort((a,b)=>(a.date||'0000').localeCompare(b.date||'0000'));
const resL=g=>g.gf>g.ga?'V':g.gf<g.ga?'D':'E';
const RESW={V:'Vitória',E:'Empate',D:'Derrota'};
/* ================= ÉPOCAS (1 de agosto a 31 de julho) ================= */
/* uma época pode ter competições à parte (ex.: 2526t = Taça 25/26): os jogos dessas têm g.sea; os outros vão para a época da data */
const SEAID=/^\d{4}[a-z]?$/;
const seaLabel=id=>id.slice(0,2)+'/'+id.slice(2,4);
const seaBase=id=>String(id).slice(0,4);
const isSub=id=>String(id).length>4;
const seaStart=id=>(2000+ +String(id).slice(0,2))+'-08-01',seaEnd=id=>(2001+ +id.slice(0,2))+'-07-31';
function seasonOf(date){const d=pd(date)||new Date();const y=d.getMonth()>=7?d.getFullYear():d.getFullYear()-1;return String(y%100).padStart(2,'0')+String((y+1)%100).padStart(2,'0')}
const CURSEA=seasonOf(TODAY);
let SEL=(()=>{try{return localStorage.getItem('fcr-season')||''}catch(e){return ''}})();
function selSea(){if(!S.seasons.some(x=>x.id===SEL))SEL=S.seasons.some(x=>x.id===CURSEA)?CURSEA:(S.seasons[0]||{id:CURSEA}).id;return SEL}
const seaObj=id=>S.seasons.find(x=>x.id===id)||{id,comp:''};
const seaComp=id=>seaObj(id).comp||('Época '+seaLabel(id));
const gSeaOf=g=>g.sea||(g.date?seasonOf(g.date):CURSEA);
const inSel=g=>gSeaOf(g)===selSea();
const seaTitle=id=>isSub(id)?seaComp(id):'Época '+seaLabel(id);
const seaIn=id=>isSub(id)?'na '+seaComp(id):'na época '+seaLabel(id);
/* braçadeira por época: 'C' capitã, 'SC' subcapitã */
const capOf=(p,sea)=>(p.capS||{})[plSea(sea||selSea())]||'';
const capBadge=p=>{const c=capOf(p);return c?`<span class="capb${c==='SC'?' sub':''}" title="${c==='C'?'Capitã':'Subcapitã'}">${c}</span>`:''};
/* primeiro e segundo nome: quem ainda não os tem separados usa a primeira palavra do nome e o resto */
const nm1=p=>p.first!=null?p.first:String(p.name||'').trim().split(/\s+/)[0]||'';
const nm2=p=>p.first!=null?(p.last||''):String(p.name||'').trim().split(/\s+/).slice(1).join(' ');
/* o plantel de uma competição à parte (ex.: Taça 25/26, '2526t') é o plantel da época (25/26, '2526') */
const plSea=id=>String(id||'').slice(0,4);
const inPlantel=(p,sea)=>{const l=p.sea||['2627'];return l.includes(sea)||l.includes(plSea(sea))};
const SPall=()=>S.players.filter(p=>inPlantel(p,selSea()));
const SP=()=>SPall().filter(p=>!isStaff(p));
/* seletor de épocas: cada época tem um lápis para mudar só o nome */
const PENCIL='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>';
const seaName=x=>x.comp||'Época '+seaLabel(x.id);
function renderSeason(){const b=$('#seasonSel');if(!b)return;const cur=selSea();
  b.textContent=seaName(seaObj(cur));b.title='Época: '+seaLabel(cur);
  const m=$('#seaMenu');if(m&&!m.hidden)fillSeaMenu()}
function fillSeaMenu(){const cur=selSea(),ro=isRO();
  $('#seaMenu').innerHTML=S.seasons.map(x=>`<div class="seai${x.id===cur?' on':''}">${ro?'':`<button type="button" class="seaed" data-r="${x.id}" aria-label="Mudar o nome de ${esc(seaName(x))}" title="Mudar o nome">${PENCIL}</button>`}<button type="button" class="seapick" role="menuitem" data-s="${x.id}">${esc(seaName(x))}</button></div>`).join('')+(ro?'':'<button type="button" class="seanew" data-new>+ Nova época…</button>')}
function closeSeaMenu(){const m=$('#seaMenu');if(m.hidden)return;m.hidden=true;$('#seasonSel').setAttribute('aria-expanded','false')}
function openSeaMenu(){const m=$('#seaMenu'),r=$('#seasonSel').getBoundingClientRect();fillSeaMenu();
  m.style.left=Math.max(12,Math.min(r.left,innerWidth-12-Math.max(220,m.offsetWidth||220)))+'px';m.style.top=(r.bottom+6)+'px';m.hidden=false;$('#seasonSel').setAttribute('aria-expanded','true');
  const w=m.offsetWidth;if(r.left+w>innerWidth-12)m.style.left=Math.max(12,innerWidth-12-w)+'px'}
function goSeason(id){SEL=id;try{localStorage.setItem('fcr-season',id)}catch(e){}
  calM=calFor(id);renderAll()}
/* mês do calendário a mostrar numa época: o do próximo jogo (época atual) ou o do último jogo (épocas passadas) */
function calFor(id){if(id===CURSEA){const n=upcoming()[0];const d=n?pd(n.date):new Date();return {y:d.getFullYear(),m:d.getMonth()}}
  const gs=S.games.filter(g=>g.date&&gSeaOf(g)===id).sort((a,b)=>b.date.localeCompare(a.date));const d=gs[0]?pd(gs[0].date):pd(seaStart(id));if(!gs[0])d.setMonth(8);return {y:d.getFullYear(),m:d.getMonth()}}
function seasonModal(){$('#md').onclick=null;const have=new Set(S.seasons.map(x=>x.id));const opts=[];
  const top=+(S.seasons[0]||{id:CURSEA}).id.slice(0,2)+1;for(let y=Math.max(top,+CURSEA.slice(0,2)+1);y>=15;y--){const id=String(y).padStart(2,'0')+String(y+1).padStart(2,'0');if(!have.has(id))opts.push(id)}
  openM(`<h3>Nova época</h3><div class="fg"><label class="f">Época<select id="sId">${opts.map(id=>`<option value="${id}">${seaLabel(id)} (ago ${2000+ +id.slice(0,2)} – jul ${2001+ +id.slice(0,2)})</option>`).join('')}</select></label>
  <label class="f">Competição (opcional)<input type="text" id="sComp" placeholder="ex.: ACFAST ${seaLabel(opts[0]||CURSEA)}"></label></div>
  <p class="note">Os jogos, resultados e estatísticas ficam separados por época, conforme a data de cada jogo. O plantel é o mesmo para todas.</p>
  <div class="mact"><button class="btn red" id="sSave">Criar época</button><button class="btn ghost" id="sX">Cancelar</button></div>`);
  $('#sX').onclick=()=>{closeM();renderSeason()};
  $('#sSave').onclick=()=>{const id=$('#sId').value;if(!id)return;S.seasons.push({id,comp:$('#sComp').value.trim().slice(0,60)});S.seasons.sort((a,b)=>b.id.localeCompare(a.id));save(true);closeM();goSeason(id);toast('Época '+seaLabel(id)+' criada')}}

/* ================= ESTATÍSTICAS ================= */
function stats(){
  const P={};S.players.forEach(p=>P[p.id]={j:0,g:0,a:0,am:0,vm:0,f:0});
  const T={j:0,v:0,e:0,d:0,gm:0,gs:0,pts:0,semM:0};
  doneGames().forEach(g=>{
    const gf=+g.gf||0,ga=+g.ga||0;T.j++;T.gm+=gf;T.gs+=ga;
    const r=resL({gf,ga});if(r==='V'){T.v++;T.pts+=3}else if(r==='E'){T.e++;T.pts++}else T.d++;
    g.squad.forEach(id=>{if(P[id])P[id].j++});
    let gl=0;g.events.forEach(e=>{const x=P[e.p];if(e.t==='golo')gl++;if(!x)return;if(e.t==='golo')x.g++;if(e.t==='assist')x.a++;if(e.t==='amarelo')x.am++;if(e.t==='vermelho')x.vm++;if(e.t==='falta')x.f++});
    T.semM+=Math.max(0,gf-gl);
  });
  return {P,T};
}
/* ================= INDISPONÍVEIS: lesões, castigos e ausências ================= */
const INDT=['Lesionada','Castigada','Ausente'];
const INDC={Lesionada:'red',Castigada:'orange',Ausente:''};
const dCurta=k=>{const d=pd(k);return d?d.getDate()+' '+MES[d.getMonth()]:''};
/* estado marcado à mão na ficha: vale desde o dia em que foi marcado até ao dia 'ate' (ou até ser retirado) */
function indOf(p,date){const x=p&&p.ind;if(!x||!INDT.includes(x.t))return null;date=date||TODAY;if(x.ate&&date>x.ate)return null;if(x.de&&date<x.de)return null;return x}
/* porque é que uma jogadora não pode ir a um jogo (ou null): o que está na ficha, à data do jogo */
function indGame(g,p){const x=indOf(p,g.date||TODAY);return x?{t:x.t,nota:x.nota||'',ate:x.ate||''}:null}
/* estado atual de uma jogadora (para o plantel) */
function indNow(p){const x=indOf(p);return x?{t:x.t,nota:x.nota||'',ate:x.ate||''}:null}
const indChip=(x,short)=>`<span class="chip ${INDC[x.t]}" title="${esc(x.nota||x.t)}">${esc(x.t)}${x.ate?' · até '+dCurta(x.ate):''}</span>`;
function avatar(p,cls){const s=ph(p.id);return `<span class="av ${cls||''}">${s?`<img src="${esc(s)}" alt="">`:esc(p.num||ini(p.name))}</span>`}

/* ================= EMBLEMA ================= */
const CREST=`<svg viewBox="0 0 100 114" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><defs><clipPath id="sh"><path d="M50 4 94 16v38c0 28-19 46-44 56C25 100 6 82 6 54V16z"/></clipPath></defs><g clip-path="url(#sh)"><rect width="100" height="114" fill="#0b2366"/><path d="M0 0h100v40L0 74z" fill="#e2243a"/><path d="M0 74 100 40v10L0 84z" fill="#fff"/></g><path d="M50 4 94 16v38c0 28-19 46-44 56C25 100 6 82 6 54V16z" fill="none" stroke="#fff" stroke-width="5"/><text x="50" y="38" text-anchor="middle" font-family="Montserrat,sans-serif" font-weight="900" font-size="23" fill="#fff">FCR</text><circle cx="50" cy="86" r="8" fill="#fff"/><path d="M50 80l4 3-1.5 4.5h-5L46 83z" fill="#0b2366"/></svg>`;
const crestHTML=()=>(LOGO||DEFLOGO)?`<img src="${esc(LOGO||DEFLOGO)}" alt="Emblema FC Rebordões">`:CREST;
/* emblemas importados (ex.: do Copa Fácil) ficam guardados como fotos 'tm_<nome da equipa>' */
const tkey=n=>'tm_'+norm(n).replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,50);
/* emblemas importados: tira o fundo liso (branco ou outra cor) à volta do logo, a partir das margens; feito em memória, uma vez por emblema */
const CLEANL={},CLEANING={};let cleanT=null;
function cleanLogo(src){return new Promise(res=>{const im=new Image();im.onload=()=>{try{
  const W=im.naturalWidth,H=im.naturalHeight,c=document.createElement('canvas');c.width=W;c.height=H;const x=c.getContext('2d');x.drawImage(im,0,0);
  const d=x.getImageData(0,0,W,H),a=d.data,N=W*H,seen=new Uint8Array(N),q=new Int32Array(N);let h=0,t=0;
  const tr=p=>a[p*4+3]<160;
  /* 1) zona transparente ligada às margens e cor mais comum logo a seguir a ela (ou nas margens) */
  const push=p=>{if(!seen[p]){seen[p]=1;q[t++]=p}};
  for(let X=0;X<W;X++){push(X);push((H-1)*W+X)}for(let Y=0;Y<H;Y++){push(Y*W);push(Y*W+W-1)}
  const cnt=new Map(),add=p=>{const i=p*4,k=(a[i]>>4)<<8|(a[i+1]>>4)<<4|(a[i+2]>>4);cnt.set(k,(cnt.get(k)||0)+1)};
  const nb=p=>{const X=p%W,Y=(p-X)/W,r=[];if(X>0)r.push(p-1);if(X<W-1)r.push(p+1);if(Y>0)r.push(p-W);if(Y<H-1)r.push(p+W);return r};
  while(h<t){const p=q[h++];if(!tr(p)){add(p);continue}nb(p).forEach(push)}
  if(!cnt.size){res(src);return}
  let bk=0,bv=0;cnt.forEach((v,k)=>{if(v>bv){bv=v;bk=k}});
  /* cor média dos píxeis desse grupo */
  let R=0,G=0,B=0,n=0;for(let p=0;p<N;p++){if(!seen[p]||tr(p))continue;const i=p*4;if(((a[i]>>4)<<8|(a[i+1]>>4)<<4|(a[i+2]>>4))===bk){R+=a[i];G+=a[i+1];B+=a[i+2];n++}}
  if(!n){res(src);return}R/=n;G/=n;B/=n;
  const dist=p=>{const i=p*4;return Math.abs(a[i]-R)+Math.abs(a[i+1]-G)+Math.abs(a[i+2]-B)};
  /* 2) apaga tudo o que, a partir das margens, é transparente ou da cor do fundo */
  seen.fill(0);h=t=0;for(let X=0;X<W;X++){push(X);push((H-1)*W+X)}for(let Y=0;Y<H;Y++){push(Y*W);push(Y*W+W-1)}
  const gone=new Uint8Array(N);let removed=0;
  while(h<t){const p=q[h++];if(tr(p)||dist(p)<75){gone[p]=1;if(!tr(p))removed++;a[p*4+3]=0;nb(p).forEach(push)}}
  if(removed<N*.02){res(src);return}
  /* 3) suaviza a orla */
  for(let p=0;p<N;p++){if(gone[p])continue;if(nb(p).some(o=>gone[o])){const dd=dist(p);if(dd<150)a[p*4+3]=Math.min(a[p*4+3],Math.round(dd/150*255))}}
  x.putImageData(d,0,0);
  /* logo muito escuro (ex.: desenho a preto): leva um contorno claro para se ver em fundo escuro */
  let L=0,m=0;for(let p=0;p<N;p++){if(a[p*4+3]>200){const i=p*4;L+=.3*a[i]+.59*a[i+1]+.11*a[i+2];m++}}
  if(m&&L/m<70){const c2=document.createElement('canvas');c2.width=W;c2.height=H;const y=c2.getContext('2d');y.shadowColor='rgba(255,255,255,.95)';y.shadowBlur=Math.max(2,W/90);for(let k=0;k<4;k++)y.drawImage(c,0,0);y.shadowBlur=0;y.drawImage(c,0,0);res(c2.toDataURL('image/png'));return}
  res(c.toDataURL('image/png'))}catch(e){res(src)}};im.onerror=()=>res(src);im.src=src})}
function cleanFor(key,src){if(CLEANL[key]&&CLEANL[key].src===src)return CLEANL[key].out;
  if(CLEANING[key]!==src){CLEANING[key]=src;cleanLogo(src).then(out=>{CLEANL[key]={src,out};clearTimeout(cleanT);cleanT=setTimeout(renderAll,60)})}
  return src}
function oppLogo(n){const t=norm(n);const own=n&&PH[tkey(n)];if(own)return cleanFor(tkey(n),own);const k=t.includes('areal')?'areal':t.includes('reguenga')?'reguenga':(/\bast\b|santo tirso/.test(t)?'ast':(t.includes('rebord')?'rebordoes':''));return k&&OPPL[k]||''}
const ml=n=>{const l=oppLogo(n);return l?`<img class="ml" src="${esc(l)}" alt="">`:''};
/* 'FC Rebordões vs Adversário' com emblemas alinhados (não parte a meio de um nome) */
/* a equipa da casa aparece sempre primeiro (e o resultado na mesma ordem) */
const away=g=>g.where==='Fora';
const vsHTML=g=>{const a=`<span class="tm">${mlR()}<span>FC Rebordões</span></span>`,b=`<span class="tm">${ml(g.opp)}<span>${esc(g.opp)}</span></span>`;return `<span class="vsr">${away(g)?b:a}<span class="vsx">vs</span>${away(g)?a:b}</span>`};
const scH=(g,sep)=>away(g)?`${+g.ga}${sep}${+g.gf}`:`${+g.gf}${sep}${+g.ga}`;
const mlR=()=>(LOGO||DEFLOGO)?`<img class="ml" src="${esc(LOGO||DEFLOGO)}" alt="">`:'';
function renderCrest(){$('#crestBtn').innerHTML=crestHTML()}
$('#crestBtn').addEventListener('click',()=>$('#logoIn').click());
$('#logoIn').addEventListener('change',e=>{const f=e.target.files[0];if(!f)return;readImg(f,256,256,'contain').then(src=>{saveLogo(src);renderAll();toast('Emblema atualizado')});e.target.value=''});
function readImg(file,W,H,mode){return new Promise((res,rej)=>{const fr=new FileReader();fr.onload=()=>{const im=new Image();im.onload=()=>{const c=document.createElement('canvas');c.width=W;c.height=H;const x=c.getContext('2d');
  let s=mode==='contain'?Math.min(W/im.width,H/im.height):Math.max(W/im.width,H/im.height);const w=im.width*s,h=im.height*s;
  x.drawImage(im,(W-w)/2,mode==='contain'?(H-h)/2:Math.min(0,(H-h)*0.25),w,h);res(mode==='contain'?c.toDataURL('image/png'):c.toDataURL('image/jpeg',.82))};im.onerror=rej;im.src=fr.result};fr.onerror=rej;fr.readAsDataURL(file)})}

/* ================= INÍCIO ================= */
function oppBadge(n){const lg=oppLogo(n);if(lg)return `<span class="badge lg"><img src="${esc(lg)}" alt=""></span>`;const s=String(n||'?').replace(/\(.*\)/,'').trim();const w=s.split(/\s+/);const t=w[0].length<=4?w[0]:ini(s);return `<span class="badge">${esc(t.slice(0,4))}</span>`}
function renderHome(){
  const nx=heroGame(),{P,T}=stats(),dg=doneGames(),last=dg[dg.length-1];
  let h='<div class="hero">';
  if(nx){h+=`<div class="next"><span class="lab" id="nxLab">${gStart(nx)<=new Date()?'Jogo a decorrer':'Próximo jogo'}${nx.comp?' · '+esc(nx.comp):''}${nx.round?' · '+esc(nx.round):''}</span>
    <div class="vs">${(()=>{const a=`<div class="side"><span class="badge crestb">${crestHTML()}</span>FC Rebordões</div>`,b=`<div class="side">${oppBadge(nx.opp)}${esc(nx.opp)}</div>`;return away(nx)?b+'<span class="x">VS</span>'+a:a+'<span class="x">VS</span>'+b})()}</div>
    <div class="meta"><span>${esc(fmtLong(nx))}</span>${nx.venue?`<span>${esc(nx.venue)}</span>`:''}</div>
    <div class="count" id="countdown"></div></div>`}
  else if(selSea()<CURSEA)h+=`<div class="next"><span class="lab">${esc(seaTitle(selSea()))}</span><h2 style="margin-top:18px">${isSub(selSea())?'Competição terminada':'Época terminada'}</h2><p class="muted">Estás a ver os dados ${isSub(selSea())?'da '+esc(seaComp(selSea())):'da época '+seaLabel(selSea())}. Muda de época no topo.</p></div>`;
  else h+=`<div class="next"><span class="lab">Próximo jogo</span><h2 style="margin-top:18px">Sem jogos marcados</h2><p class="muted">Marca o próximo jogo no separador Jogos.</p><div style="margin-top:auto"><a class="btn red" href="#jogos">Marcar jogo</a></div></div>`;
  h+='<div class="stackc">';
  if(last){const r=resL(last);h+=`<div class="card"><div class="h3">Último resultado <span class="tag ${r}">${RESW[r]}</span></div>
    <div class="res"><span class="score">${scH(last,' - ')}</span><div><b>${vsHTML(last)}</b><div class="muted" style="font-size:13px">${esc(last.date?fmtLong(last):'Data por confirmar')}</div></div></div></div>`}
  h+=`<div class="card"><div class="h3">${esc(seaTitle(selSea()))}${selSea()===CURSEA?' até agora':''}</div><div class="sumrow"><div><b>${T.j}</b><span>Jogos</span></div><div><b>${T.v}-${T.e}-${T.d}</b><span>V-E-D</span></div><div><b>${T.gm}:${T.gs}</b><span>Golos</span></div><div><b>${T.pts}</b><span>Pontos</span></div></div>
    <div class="form"><span class="muted" style="font-size:12.5px;font-weight:700;margin-right:4px">Forma</span>${dg.slice(-5).map(g=>`<span class="tag ${resL(g)}">${resL(g)}</span>`).join('')||'<span class="muted">—</span>'}</div></div>`;
  h+='</div></div>';
  const top=SP().map(p=>({p,s:P[p.id]})).filter(x=>x.s.g>0).sort((a,b)=>b.s.g-a.s.g).slice(0,5);
  const ups=[...upcoming().map(g=>({k:'g',d:g.date+(g.time||''),g})),...S.agenda.filter(e=>e.date>=TODAY&&seasonOf(e.date)===seaBase(selSea())).map(e=>({k:'e',d:e.date+(e.time||''),e}))].sort((a,b)=>a.d.localeCompare(b.d)).slice(0,5);
  h+=`<div class="grid3"><div class="card"><div class="h3">Melhores marcadoras</div>${top.map(x=>`<div class="mini">${avatar(x.p)}<span class="n">${esc(x.p.name)}</span><span class="v">${x.s.g}</span></div>`).join('')||'<p class="muted">Ainda sem golos registados.</p>'}</div>
  <div class="card"><div class="h3">Agenda</div>${ups.map(x=>{if(x.k==='g'){const g=x.g;return `<div class="mini"><span class="av" style="background:var(--panel2)">${pd(g.date).getDate()}</span><span class="n">${ml(g.opp)}${esc(g.opp)}<br><span class="muted" style="font-size:12px;font-weight:600">Jogo · ${DIA[pd(g.date).getDay()]}, ${pd(g.date).getDate()} ${MES[pd(g.date).getMonth()]}${g.time?' · '+esc(g.time):''}</span></span></div>`}const e=x.e;return `<div class="mini"><span class="av" style="background:var(--panel2);box-shadow:inset 0 0 0 3px ${ecol(e.type)}">${pd(e.date).getDate()}</span><span class="n">${esc(e.title||e.type)}<br><span class="muted" style="font-size:12px;font-weight:600">${esc(e.type)} · ${DIA[pd(e.date).getDay()]}, ${pd(e.date).getDate()} ${MES[pd(e.date).getMonth()]}${e.time?' · '+esc(e.time):''}</span></span></div>`}).join('')||'<p class="muted">Nada marcado.</p>'}<a class="btn sm ghost" href="#jogos" style="margin-top:8px">Ver calendário</a></div>
  <div class="card"><div class="h3">Treino de hoje</div><p class="muted" style="margin-top:0">O quadro tático tem ${PRE.length} jogadas prontas a mostrar: sistemas 3-1, 4-0 e 2-2, saída de bola, defesa, 5x4 com guarda-redes avançado, bolas paradas e transições.</p><a class="btn red" href="#tatica">Abrir quadro tático</a></div></div>`;
  $('#v-inicio').innerHTML=h;tick();
}
function tick(){const el=$('#countdown');if(!el)return;const nx=heroGame();if(!nx)return;
  const d=gStart(nx);let ms=d-new Date();
  /* o cronómetro chegou a 0: o jogo fica no cartão até se lançar o resultado */
  if(ms<=0){const lab=$('#nxLab');if(lab&&/^Próximo jogo/.test(lab.textContent))lab.firstChild.textContent=lab.firstChild.textContent.replace('Próximo jogo','Jogo a decorrer');
    el.innerHTML=`<div class="live"><b>${new Date()-d<2*36e5?'A decorrer':'À espera do resultado'}</b>${isEditor()?`<button type="button" class="btn sm red" data-resg="${esc(nx.id)}">Lançar resultado</button>`:''}</div>`;return}const D=Math.floor(ms/864e5);ms-=D*864e5;const H=Math.floor(ms/36e5);ms-=H*36e5;const M=Math.floor(ms/6e4);
  el.innerHTML=`<div><b>${D}</b><span>${D===1?'dia':'dias'}</span></div><div><b>${H}</b><span>horas</span></div><div><b>${M}</b><span>min</span></div>`}
setInterval(tick,30000);

/* ================= PLANTEL ================= */
let posF='Todas';
function renderSquad(){
  const {P}=stats();
  /* quem não pode ir ao próximo jogo (lesões, castigos, ausências) */
  const nx=heroGame(),box=$('#indBox');
  if(box){const lst=SP().map(p=>({p,x:nx?indGame(nx,p):indNow(p)})).filter(o=>o.x);
    box.innerHTML=lst.length?`<div class="card indbox"><div class="h3 indt">${nx?'Indisponíveis para o próximo jogo<small>'+esc(nx.opp)+' · '+dCurta(nx.date)+'</small>':'Indisponíveis'}</div>
    ${lst.map(o=>`<div class="mini">${avatar(o.p)}<span class="n">${esc(o.p.name)}<br><span class="muted" style="font-size:12px;font-weight:600">${esc(o.x.nota||o.x.t)}</span></span>${indChip(o.x,1)}</div>`).join('')}</div>`:''}
  $('#posFilter').innerHTML=['Todas',...POS,'Equipa técnica'].map(p=>`<button class="${p===posF?'on':''}" data-p="${esc(p)}">${esc(p)}</button>`).join('');
  const list=SPall().filter(p=>posF==='Todas'||(posF==='Equipa técnica'?isStaff(p):STAFF.includes(posF)?p.role===posF:!isStaff(p)&&(posF==='Sem posição'?!p.pos:p.pos===posF))).slice().sort((a,b)=>(isStaff(a)-isStaff(b))||(isStaff(a)?STAFF.indexOf(a.role)-STAFF.indexOf(b.role):0)||(+a.num||999)-(+b.num||999)||a.name.localeCompare(b.name));
  $('#squad').innerHTML=list.map(p=>{const s=P[p.id],ix=indNow(p);return `<button class="pc${ix?' off':''}" data-id="${esc(p.id)}">
    <div class="ph">${ph(p.id)?`<img src="${esc(ph(p.id))}" alt="">`:`<span class="ini">${esc(ini(p.name))}</span>`}<span class="shade"></span>${p.num?`<span class="pnum">${esc(p.num)}</span>`:''}${capBadge(p)}<span class="pname">${esc(nm1(p))}${nm2(p)?`<small>${esc(nm2(p))}</small>`:''}</span></div>
    <div class="pinfo"><div class="row">${isStaff(p)?`<span class="chip gold">${esc(p.role)}</span>`:p.pos?`<span class="chip">${esc(p.pos)}</span>`:'<span class="chip">Posição por definir</span>'}${p.status?`<span class="chip ${p.status==='Contratação'?'red':'blue'}">${esc(p.status)}</span>`:''}${ix?indChip(ix):''}</div>
    ${isStaff(p)?'':`<div class="pst"><span><b>${s.g}</b>${s.g===1?'golo':'golos'}</span><span><b>${s.a}</b>assist.</span><span><i class="cardY"></i>${s.am}</span><span><i class="cardR"></i>${s.vm}</span></div>`}</div></button>`}).join('')+(posF==='Todas'?'<button class="addc" id="addC">+ Nova jogadora</button>':'');
}
$('#posFilter').addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;posF=b.dataset.p;renderSquad()});
$('#squad').addEventListener('click',e=>{if(e.target.closest('#addC'))return playerModal();const c=e.target.closest('.pc');if(c)playerModal(c.dataset.id)});
$('#addPlayer').addEventListener('click',()=>playerModal());
const norm=s=>String(s||'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase();
/* botão 'Carregar várias fotos' retirado do plantel */
$('#bulkIn').addEventListener('change',async e=>{const files=[...e.target.files];e.target.value='';if(!files.length)return;
  toast('A preparar '+files.length+' fotos…');
  const items=[];for(const f of files.slice(0,40)){try{const src=await readImg(f,400,500,'cover');const fn=norm(f.name);
    const m=SP().filter(p=>fn.includes(norm(p.name))).sort((a,b)=>b.name.length-a.name.length)[0];items.push({src,name:f.name,pid:m?m.id:''})}catch(x){}}
  const opts=pid=>'<option value="">— não atribuir —</option>'+SP().sort((a,b)=>a.name.localeCompare(b.name)).map(p=>`<option value="${esc(p.id)}" ${p.id===pid?'selected':''}>${esc(p.name)}${ph(p.id)?' (já tem foto)':''}</option>`).join('');
  openM(`<h3>Atribuir fotos</h3><p class="muted" style="margin-top:-6px">Quando o nome do ficheiro tem o nome da jogadora, a foto já vem atribuída. Confirma ou escolhe a jogadora em cada foto.</p>
  <div class="squad" style="grid-template-columns:repeat(auto-fill,minmax(140px,1fr))">${items.map((it,i)=>`<div class="pc" style="cursor:default"><div class="ph"><img src="${it.src}" alt=""></div><div class="pinfo"><span class="muted" style="font-size:11px;overflow-wrap:anywhere">${esc(it.name)}</span><select data-i="${i}">${opts(it.pid)}</select></div></div>`).join('')}</div>
  <div class="mact"><button class="btn red" id="bSave">Atribuir fotos</button><button class="btn ghost" id="bCancel">Cancelar</button></div>`);
  $('#bCancel').onclick=closeM;
  $('#bSave').onclick=()=>{let n=0;$$('#md select[data-i]').forEach(s=>{if(s.value){savePhoto(s.value,items[+s.dataset.i].src);n++}});closeM();renderAll();toast(n+(n===1?' foto atribuída':' fotos atribuídas'))};
});

function openM(html,keep){$('#md').innerHTML=html;$('#ov').classList.add('on');if(!keep&&isRO())roModal();const f=$('#md input,#md select');if(f)setTimeout(()=>f.focus(),30)}
/* conta de jogadora: as janelas abrem só para ver */
function roModal(){const md=$('#md');md.querySelectorAll('input,select,textarea').forEach(x=>x.disabled=true);
  md.querySelectorAll('.mact .btn:not(.ghost),[data-add],[data-del],#mPhBtn,#mPhDel,#gAll,#eDel,#eDelAll,#gDel,#mDel,#gPub,#ePresAll,#ePresVou').forEach(x=>x.style.display='none');
  md.querySelectorAll('input[type=checkbox]').forEach(x=>x.disabled=true);
  md.querySelectorAll('.mact .btn.ghost').forEach(x=>{if(/Cancelar/.test(x.textContent))x.textContent='Fechar'})}
function closeM(){$('#ov').classList.remove('on')}
$('#ov').addEventListener('click',e=>{if(e.target.id==='ov')closeM()});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&$('#ov').classList.contains('on'))closeM()});
function confirmBtn(btn,fn){if(btn.dataset.c){fn();return}btn.dataset.c=1;const t=btn.textContent;btn.textContent='Tens a certeza?';btn.classList.add('red');setTimeout(()=>{if(btn.isConnected){delete btn.dataset.c;btn.textContent=t;btn.classList.remove('red')}},3000)}

let pendingPhoto=null;
function playerModal(id){$('#md').onclick=null;
  const p=id?pl(id):{id:uid('p'),name:'',num:'',pos:'',status:'',from:'',capS:{},notes:''};pendingPhoto=undefined;
  openM(`<h3>${id?'Editar jogadora':'Nova jogadora'}</h3>
  <div class="phedit" style="margin-bottom:14px"><div class="ph" id="mPh">${ph(p.id)?`<img src="${esc(ph(p.id))}" alt="">`:`<span class="ini" style="font-size:44px">${esc(ini(p.name))}</span>`}</div>
   <div style="display:grid;gap:8px"><button class="btn" id="mPhBtn">Escolher foto</button>${ph(p.id)?'<button class="btn ghost sm" id="mPhDel">Remover foto</button>':''}<span class="note" style="margin:0">A foto é cortada ao formato da ficha (4:5).</span></div></div>
  <div class="fg"><label class="f">Primeiro nome<input type="text" id="mName" value="${esc(nm1(p))}"></label><label class="f">Segundo nome<input type="text" id="mLast" value="${esc(nm2(p))}" placeholder="opcional"></label>
  <label class="f">Número<input type="number" id="mNum" min="0" max="99" value="${esc(p.num)}"></label>
  <label class="f">Categoria<select id="mRole"><option value="">Atleta</option>${STAFF.map(o=>`<option ${o===p.role?'selected':''}>${o}</option>`).join('')}</select></label>
  <label class="f">Posição<select id="mPos"><option value="">Por definir</option>${POS.map(o=>`<option ${o===p.pos?'selected':''}>${o}</option>`).join('')}</select></label>
  <label class="f">Situação<select id="mSt"><option value="">—</option>${['Renovação','Contratação','Formação'].map(o=>`<option ${o===p.status?'selected':''}>${o}</option>`).join('')}</select></label>
  <label class="f">Clube anterior<input type="text" id="mFrom" value="${esc(p.from)}"></label>
  <div class="f w indf"><span>Indisponibilidade</span><div class="fg" style="margin-top:6px">
   <label class="f">Estado<select id="mInd"><option value="">Disponível</option>${INDT.map(o=>`<option ${indOf(p)&&p.ind.t===o?'selected':''}>${o}</option>`).join('')}</select></label>
   <label class="f">Até (opcional)<input type="date" id="mIndAte" value="${esc(indOf(p)&&p.ind.ate||'')}"></label>
   <label class="f w">Motivo (opcional)<input type="text" id="mIndN" maxlength="120" value="${esc(indOf(p)&&p.ind.nota||'')}" placeholder="ex.: entorse no tornozelo, viagem, castigo da federação"></label></div></div>
  <div style="display:flex;gap:18px;margin-top:22px"><label class="f" style="flex-direction:row;display:flex;align-items:center;gap:10px"><input type="checkbox" id="mCap" ${capOf(p)==='C'?'checked':''} style="width:20px;height:20px;accent-color:var(--gold)"> Capitã</label>
  <label class="f" style="flex-direction:row;display:flex;align-items:center;gap:10px"><input type="checkbox" id="mSub" ${capOf(p)==='SC'?'checked':''} style="width:20px;height:20px;accent-color:var(--gold)"> Subcapitã</label></div>
  <div class="f w">Épocas em que jogou<div class="chk" id="mSea" style="display:flex;flex-wrap:wrap;gap:8px;margin-top:6px">${S.seasons.filter(x=>!isSub(x.id)).map(x=>`<label><input type="checkbox" value="${x.id}" ${(id?(p.sea||[]):[plSea(selSea())]).includes(x.id)?'checked':''}> ${isSub(x.id)?esc(seaComp(x.id)):seaLabel(x.id)}</label>`).join('')}</div></div>
  <label class="f w">Notas do treinador<textarea id="mNotes">${esc(p.notes)}</textarea></label></div>
  <div class="mact"><button class="btn red" id="mSave">Guardar</button><button class="btn ghost" id="mCancel">Cancelar</button><span class="sp"></span>${id?'<button class="btn ghost" id="mDel">Apagar jogadora</button>':''}</div>`);
  $('#mCap').onchange=()=>{if($('#mCap').checked)$('#mSub').checked=false};$('#mSub').onchange=()=>{if($('#mSub').checked)$('#mCap').checked=false};
  $('#mPhBtn').onclick=()=>$('#photoIn').click();
  if($('#mPhDel'))$('#mPhDel').onclick=()=>{pendingPhoto=null;$('#mPh').innerHTML=`<span class="ini" style="font-size:44px">${esc(ini(p.name))}</span>`};
  $('#photoIn').onchange=e=>{const f=e.target.files[0];if(!f)return;readImg(f,400,500,'cover').then(src=>{pendingPhoto=src;$('#mPh').innerHTML=`<img src="${src}" alt="">`});e.target.value=''};
  $('#mCancel').onclick=closeM;
  $('#mSave').onclick=()=>{try{savePlayer()}catch(err){toast('Erro ao gravar: '+err.message)}};
  const savePlayer=()=>{const first=$('#mName').value.trim(),last=$('#mLast').value.trim();const name=[first,last].filter(Boolean).join(' ');if(!first){$('#mName').focus();toast('Escreve o primeiro nome da jogadora.');return}
    const sea=$$('#mSea input:checked').map(x=>x.value);if(!sea.length){toast('Escolhe pelo menos uma época.');return}
    if($('#mInd').value&&$('#mIndAte').value&&$('#mIndAte').value<TODAY){toast('A data «Até» já passou: escolhe outra ou deixa em branco.');return}
    Object.assign(p,{sea,name,first,last,role:$('#mRole').value,num:$('#mNum').value.trim(),pos:$('#mPos').value,status:$('#mSt').value,from:$('#mFrom').value.trim(),notes:$('#mNotes').value});
    {const t=$('#mInd').value,ate=$('#mIndAte').value;if(t){const old=indOf(p);p.ind={t,de:old&&old.t===t&&old.de?old.de:TODAY,ate:ate||'',nota:$('#mIndN').value.trim().slice(0,120)}}else delete p.ind}
    /* capitã / subcapitã valem para a época escolhida no topo; só uma de cada por época */
    const k=plSea(selSea()),c=$('#mCap').checked?'C':$('#mSub').checked?'SC':'';p.capS=Object.assign({},p.capS);if(c)p.capS[k]=c;else delete p.capS[k];
    if(c)S.players.forEach(o=>{if(o.id!==p.id&&o.capS&&o.capS[k]===c)delete o.capS[k]});
    if(!id)S.players.push(p);
    if(pendingPhoto!==undefined)savePhoto(p.id,pendingPhoto);
    save(true);closeM();renderAll();toast(db?'Ficha guardada':'Ficha guardada só neste aparelho')};
  if($('#mDel'))$('#mDel').onclick=e=>confirmBtn(e.target,()=>{S.players=S.players.filter(x=>x.id!==p.id);S.games.forEach(g=>{g.squad=g.squad.filter(x=>x!==p.id);g.events=g.events.filter(x=>x.p!==p.id)});savePhoto(p.id,null);save();closeM();renderAll();toast('Jogadora apagada')});
}

/* ================= JOGOS ================= */
$('#seasonSel').onclick=e=>{e.stopPropagation();$('#seaMenu').hidden?openSeaMenu():closeSeaMenu()};
$('#seaMenu').onclick=e=>{e.stopPropagation();const r=e.target.closest('[data-r]'),p=e.target.closest('[data-s]');
  if(r){closeSeaMenu();renameSeason(r.dataset.r);return}if(p){closeSeaMenu();if(p.dataset.s!==selSea())goSeason(p.dataset.s);return}
  if(e.target.closest('[data-new]')){closeSeaMenu();seasonModal()}};
document.addEventListener('click',closeSeaMenu);document.addEventListener('keydown',e=>{if(e.key==='Escape')closeSeaMenu()});
window.addEventListener('resize',closeSeaMenu);window.addEventListener('scroll',closeSeaMenu,{passive:true});
/* mudar o nome de uma época: os jogos dessa época que tinham o nome antigo como competição passam a ter o novo */
function renameSeason(id){if(isRO()){roBlock();return}$('#md').onclick=null;id=id||selSea();const so=seaObj(id),old=so.comp;
  openM(`<h3>Nome da época</h3><div class="fg"><label class="f w">Nome<input type="text" id="rnN" maxlength="60" value="${esc(old)}" placeholder="Época ${seaLabel(id)}"></label></div>
  <p class="note">Aparece no seletor do topo, nos jogos desta época e nas partilhas.</p>
  <div class="mact"><button class="btn red" id="rnS">Guardar</button><button class="btn ghost" id="rnX">Cancelar</button></div>`);
  $('#rnX').onclick=()=>{closeM();renderSeason()};
  $('#rnS').onclick=()=>{const n=$('#rnN').value.trim().slice(0,60);const o=S.seasons.find(x=>x.id===id);if(!o){closeM();return}o.comp=n;
    if(n)S.games.forEach(g=>{if(gSeaOf(g)===id&&(!g.comp||g.comp===old))g.comp=n});save(true);closeM();renderAll();toast('Nome da época guardado')}}
let calM=(()=>{const n=upcoming()[0];const d=n?pd(n.date):new Date();return {y:d.getFullYear(),m:d.getMonth()}})();
function renderGames(){
  /* se o mês do calendário não pertence à época escolhida (ex.: ao abrir a app noutra época), salta para essa época */
  if(seasonOf(calKey(calM.y,calM.m))!==seaBase(selSea()))calM=calFor(selSea());
  const {y,m}=calM;
  /* escolher mês e ano diretamente (as setas continuam a funcionar) */
  const yrs=[...new Set(S.seasons.flatMap(x=>[2000+ +x.id.slice(0,2),2001+ +x.id.slice(0,2)]))].sort();
  $('#calTitle').innerHTML=`<select id="calMes" class="calsel" aria-label="Mês">${MESL.map((n,i)=>`<option value="${i}" ${i===m?'selected':''}>${n}</option>`).join('')}</select><select id="calAno" class="calsel" aria-label="Ano">${yrs.map(a=>`<option ${a===y?'selected':''}>${a}</option>`).join('')}</select>`;
  const first=new Date(y,m,1),start=(first.getDay()+6)%7,days=new Date(y,m+1,0).getDate();
  let h=['seg','ter','qua','qui','sex','sáb','dom'].map(d=>`<span class="dn">${d}</span>`).join('');
  for(let i=0;i<42;i++){const d=new Date(y,m,1-start+i);if(i>=35&&d.getMonth()!==m&&i%7===0)break;
    const k=d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
    const inS=seasonOf(k)===seaBase(selSea());const gs=inS?S.games.filter(g=>g.date===k&&inSel(g)):[];
    const lg=gs.map(g=>{const l=oppLogo(g.opp);return l?`<img src="${esc(l)}" alt="">`:'<span class="gdot"></span>'}).slice(0,2).join('');
    const sc=gs.length===1&&gs[0].status==='done'?`<span class="gsc">${scH(gs[0],'-')}</span>`:'';
    const es=inS?S.agenda.filter(e=>e.date===k):[];const ed=es.length?`<span class="edots">${es.slice(0,4).map(e=>`<i style="background:${ecol(e.type)}"></i>`).join('')}</span>`:'';
    h+=`<button class="${d.getMonth()!==m?'out ':''}${k===TODAY?'today':''}" data-d="${k}" aria-label="${d.getDate()} ${MESL[d.getMonth()]}${gs.length?', '+gs.map(g=>esc(g.opp)).join(', '):''}${es.length?', '+es.map(e=>esc(e.title||e.type)).join(', '):''}"><span class="dnum">${d.getDate()}</span>${gs.length?`<span class="lgs">${lg}</span>${sc}`:''}${ed}</button>`}
  $('#calGrid').innerHTML=h;
  const ups=S.games.filter(g=>g.status!=='done'&&inSel(g)).sort((a,b)=>(a.date||'9999').localeCompare(b.date||'9999'));
  const res=S.games.filter(g=>g.status==='done'&&inSel(g)).sort((a,b)=>(b.date||'0000').localeCompare(a.date||'0000'));
  const item=g=>{const d=pd(g.date);const r=g.status==='done'?resL(g):null;
    return `<button class="gi" data-id="${esc(g.id)}"><span class="dt">${d?`<b>${d.getDate()}</b><span>${MES[d.getMonth()]}</span>`:'<b>?</b><span>data</span>'}</span>
    <span><span class="t">${vsHTML(g)}</span><br><span class="s">${g.round?`<b style="color:#fff">${esc(g.round)}</b> · `:''}${d?DIA[d.getDay()]+(g.time?' · '+esc(g.time):''):'Data por confirmar'}${g.venue?' · '+esc(g.venue):''}${g.comp?' · '+esc(g.comp):''}</span></span>
    <span class="sc">${r?`${scH(g,'-')}<span class="tag ${r}">${r}</span>`:'<span class="chip red">Agendado</span>'}</span></button>`};
  const evs=S.agenda.filter(e=>e.date>=TODAY&&seasonOf(e.date)===seaBase(selSea())).sort((a,b)=>(a.date+(a.time||'')).localeCompare(b.date+(b.time||'')));
  const eitem=e=>{const d=pd(e.date);return `<button class="gi ev" data-eid="${esc(e.id)}"><span class="dt" style="box-shadow:inset 3px 0 0 ${ecol(e.type)}"><b>${d.getDate()}</b><span>${MES[d.getMonth()]}</span></span><span><span class="t">${esc(e.title||e.type)}</span><br><span class="s">${DIA[d.getDay()]}${e.time?' · '+esc(e.time)+(e.end?'–'+esc(e.end):''):''}${e.place?' · '+esc(e.place):''}</span></span><span class="chip" style="background:${ecol(e.type)}33;color:#fff">${esc(e.type)}</span></button>`};
  /* votação discreta: "Vais?" Vou / Não vou (quem tem a conta ligada) e contagem (equipa técnica) */
  const vstrip=id=>{if(!useAuth()||!DISPOK)return '';const x=findEv(id);if(!x)return '';const mine=ME&&evPlayers(x).concat(evStaff(x)).some(p=>p.id===ME);let v='';
    if(mine)v+=`<span class="vme">${dispBtns(id,ME)}</span>`;
    if(isEditor()){const c=dispCount(x);v+=`<button type="button" class="dhs" data-dspev="${esc(id)}" title="Ver quem vai · ${c.sem} por responder"><b class="vou">✓ ${c.vou}</b><b class="nao">✕ ${c.nao}</b><span>${c.sem}<i> por responder</i></span></button>`}
    return v?`<div class="vst" id="vst-${esc(id)}">${v}</div>`:''};
  $('#gameList').innerHTML=`<h3>Próximos jogos</h3>${ups.map(g=>item(g)+vstrip(g.id)).join('')||'<p class="muted">Sem jogos marcados.</p>'}<h3 style="margin-top:18px">Próximos eventos</h3>${evs.slice(0,3).map(e=>eitem(e)+vstrip(e.id)).join('')||'<p class="muted">Sem treinos ou eventos marcados.</p>'}${evs.length>3?`<p class="note">E mais ${evs.length-3} ${evs.length-3===1?'evento':'eventos'} no calendário.</p>`:''}<h3 style="margin-top:18px">Resultados</h3>${res.map(item).join('')||'<p class="muted">Ainda sem resultados.</p>'}`;
}
$('#calTitle').addEventListener('change',()=>{const y=+$('#calAno').value,m=+$('#calMes').value,sea=seasonOf(calKey(y,m));
  if(!S.seasons.some(x=>x.id===sea)){toast('Não há época '+seaLabel(sea)+' na app.');renderGames();return}
  if(sea!==seaBase(selSea()))goSeason(sea);calM={y,m};renderAll()});
const calKey=(y,m)=>y+'-'+String(m+1).padStart(2,'0')+'-15';
$('#calPrev').onclick=()=>{let y=calM.y,m=calM.m-1;if(m<0){m=11;y--}if(seasonOf(calKey(y,m))!==seaBase(selSea()))return toast('Início da época '+seaLabel(selSea()));calM={y,m};renderGames()};
$('#calNext').onclick=()=>{let y=calM.y,m=calM.m+1;if(m>11){m=0;y++}if(seasonOf(calKey(y,m))!==seaBase(selSea()))return toast('Fim da época '+seaLabel(selSea()));calM={y,m};renderGames()};
$('#calGrid').addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;const k=b.dataset.d;if(isRO())return;dayModal(k)});
$('#gameList').addEventListener('click',e=>{const b=e.target.closest('.gi');if(!b)return;if(b.dataset.eid)eventModal(b.dataset.eid);else gameModal(b.dataset.id)});
$('#addEvt').onclick=()=>{if(isRO())return roBlock();eventModal(null,TODAY)};
function dayModal(k){if(isRO())return;const d=pd(k);const gs=S.games.filter(g=>g.date===k),es=S.agenda.filter(e=>e.date===k).sort((a,b)=>(a.time||'').localeCompare(b.time||''));
  openM(`<h3>${DIAL[d.getDay()]}, ${d.getDate()} de ${MESL[d.getMonth()]}</h3>
  ${gs.map(g=>`<button class="gi" data-g="${esc(g.id)}"><span class="dt"><b>${esc(g.time||'—')}</b><span>jogo</span></span><span><span class="t">${vsHTML(g)}</span><br><span class="s">${g.round?`<b style="color:#fff">${esc(g.round)}</b>${g.venue?' · ':''}`:''}${esc(g.venue||'')}</span></span><span class="sc">${g.status==='done'?scH(g,'-'):''}</span></button>`).join('')}
  ${es.map(e=>`<button class="gi" data-e="${esc(e.id)}"><span class="dt" style="box-shadow:inset 3px 0 0 ${ecol(e.type)}"><b style="font-size:20px">${esc(e.time||'—')}</b><span>${esc(e.type)}</span></span><span><span class="t">${esc(e.title||e.type)}</span><br><span class="s">${esc(e.place||'')}</span></span><span></span></button>`).join('')}
  ${!gs.length&&!es.length?`<p class="muted" style="margin-top:-4px">${isRO()?'Nada marcado neste dia.':'Nada marcado neste dia. O que queres marcar?'}</p>`:''}
  <div class="mact"><button class="btn red" id="dGame">+ Jogo</button><button class="btn" data-t="Treino">+ Treino</button><button class="btn" data-t="Jantar">+ Jantar</button><button class="btn" data-t="Reunião">+ Reunião</button><button class="btn" data-t="Outro">+ Outro evento</button><span class="sp"></span><button class="btn ghost" id="dClose">Fechar</button></div>`);
  $('#md').onclick=e=>{const g=e.target.closest('[data-g]'),ev=e.target.closest('[data-e]'),t=e.target.closest('[data-t]');
    if(g)gameModal(g.dataset.g);else if(ev)eventModal(ev.dataset.e);else if(t)eventModal(null,k,t.dataset.t);else if(e.target.closest('#dGame'))gameModal(null,k);else if(e.target.closest('#dClose'))closeM()}}
function eventModal(id,date,type){if(isRO())return;$('#md').onclick=null;
  const e0=id?S.agenda.find(x=>x.id===id):{id:uid('e'),date:date||TODAY,time:type==='Jantar'?'20:30':type==='Treino'?'21:00':'',end:type==='Treino'?'22:30':'',title:type==='Treino'?'Treino':type==='Jantar'?'Jantar de equipa':'',type:type||'Treino',place:type==='Treino'?'Polidesportivo de Lamelas':'',notes:''};
  const e=clone(e0);
  openM(`<h3>${id?'Editar evento':'Novo evento'}</h3>
  <div class="fg"><label class="f">Tipo<select id="eType">${Object.keys(ETYPES).map(t=>`<option ${t===e.type?'selected':''}>${t}</option>`).join('')}</select></label>
  <label class="f">Título<input type="text" id="eTitle" value="${esc(e.title)}" placeholder="ex.: Treino técnico, Jantar de Natal"></label>
  <label class="f">Data<input type="date" id="eDate" value="${esc(e.date)}"></label>
  <div class="fg" style="gap:8px"><label class="f">Início<input type="time" id="eTime" value="${esc(e.time)}"></label><label class="f">Fim<input type="time" id="eEnd" value="${esc(e.end)}"></label></div>
  <label class="f w">Local<input type="text" id="ePlace" value="${esc(e.place)}"></label>
  <label class="f w">Notas<textarea id="eNotes" placeholder="ex.: levar equipamento alternativo, confirmar presença">${esc(e.notes)}</textarea></label>
  ${id?'':`<label class="f w">Repetir todas as semanas até (opcional)<input type="date" id="eRep"></label>`}</div>
  ${evExtra(e,id)}
  <div class="mact"><button class="btn red" id="eSave">Guardar</button><button class="btn ghost" id="eCancel">Cancelar</button><span class="sp"></span>${id?'<button class="btn ghost" id="eDelAll">Apagar a série</button><button class="btn ghost" id="eDel">Apagar evento</button>':''}</div>`);
  if(!(id&&e.series))$('#eDelAll')&&($('#eDelAll').style.display='none');
  evExtraWire(id);
  $('#eType').onchange=()=>{const t=$('#eType').value;if(!$('#eTitle').value||Object.keys(ETYPES).includes($('#eTitle').value)||$('#eTitle').value==='Jantar de equipa')$('#eTitle').value=t==='Jantar'?'Jantar de equipa':t==='Outro'?'':t};
  $('#eCancel').onclick=closeM;
  $('#eSave').onclick=()=>{try{const date=$('#eDate').value;if(!date){$('#eDate').focus();toast('Escolhe a data.');return}
    Object.assign(e,{type:$('#eType').value,title:$('#eTitle').value.trim(),date,time:$('#eTime').value,end:$('#eEnd').value,place:$('#ePlace').value.trim(),notes:$('#eNotes').value});
    const nt=evExtraSave(e,e0,id);
    const rep=$('#eRep')&&$('#eRep').value;let n=1;
    if(id){const i=S.agenda.findIndex(x=>x.id===id);S.agenda[i]=e}
    else if(rep&&rep>date){e.series=uid('s');S.agenda.push(e);let d=pd(date);for(let k=0;k<60;k++){d=new Date(d.getFullYear(),d.getMonth(),d.getDate()+7);const ks=d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');if(ks>rep)break;S.agenda.push(Object.assign(clone(e),{id:uid('e'),date:ks}));n++}}
    else S.agenda.push(e);
    save(true);closeM();renderAll();toast(n>1?n+' eventos marcados (todas as semanas)':'Evento guardado');if(nt)notify(nt)}catch(err){toast('Erro ao gravar: '+err.message)}};
  if($('#eDel'))$('#eDel').onclick=ev=>confirmBtn(ev.target,()=>{const nt=isEditor()&&useAuth()&&e0.date>=TODAY;S.agenda=S.agenda.filter(x=>x.id!==e.id);save(true);closeM();renderAll();toast('Evento apagado');
    if(nt){const d=pd(e0.date);notify({titulo:(e0.type==='Treino'?'Treino':(e0.title||e0.type))+' cancelado',corpo:`${DIA[d.getDay()]}, ${d.getDate()} ${MES[d.getMonth()]}${e0.time?' · '+e0.time:''}`,vista:'#jogos',tag:'ev-'+e0.id})}});
  if($('#eDelAll'))$('#eDelAll').onclick=ev=>confirmBtn(ev.target,()=>{S.agenda=S.agenda.filter(x=>x.series!==e.series||x.date<e.date);save(true);closeM();renderAll();toast('Série apagada a partir deste dia')});
}
$('#addGame').onclick=()=>{if(isRO())return roBlock();gameModal()};
function gameModal(id,date){if(isRO())return;$('#md').onclick=null;
  const g0=id?S.games.find(x=>x.id===id):{id:uid('g'),date:date||'',time:'22:00',opp:'',venue:'Polidesportivo de Lamelas',comp:seaObj(selSea()).comp||'ACFAST 26/27',where:'',status:'sched',gf:null,ga:null,events:[],squad:[]};
  if(!id&&isSub(selSea()))g0.sea=selSea();
  const g=clone(g0);let pubNow=false;const opps=[...new Set(['AR Areal','AST','ADC Reguenga',...S.games.map(x=>x.opp)])];
  const gSea=g0.sea||(g0.date?seasonOf(g0.date):selSea());/* só as jogadoras da época deste jogo (e quem já estiver registada nele) */
  const sortedP=S.players.filter(p=>!isStaff(p)&&inPlantel(p,gSea)||g0.squad.includes(p.id)||g0.events.some(e=>e.p===p.id)).sort((a,b)=>a.name.localeCompare(b.name));
  const evRows=()=>g.events.map((e,i)=>`<div class="ev" data-i="${i}"><select data-k="t">${Object.entries(EVT).map(([k,v])=>`<option value="${k}" ${k===e.t?'selected':''}>${v}</option>`).join('')}</select>
    <select data-k="p"><option value="">— jogadora —</option>${sortedP.map(p=>`<option value="${esc(p.id)}" ${p.id===e.p?'selected':''}>${esc(p.name)}${p.num?' #'+esc(p.num):''}</option>`).join('')}</select>
    <input type="number" data-k="m" placeholder="min" min="0" max="60" value="${esc(e.m)}"><button class="ib" data-del aria-label="Remover">×</button></div>`).join('')||'<p class="muted" style="margin:4px 0">Sem eventos registados.</p>';
  openM(`<h3>${id?'Editar jogo':'Novo jogo'}</h3>${gameExtra(g,id)}
  <datalist id="oppL">${opps.map(o=>`<option value="${esc(o)}">`).join('')}</datalist>
  <div class="fg"><label class="f">Adversário<input type="text" id="gOpp" list="oppL" value="${esc(g.opp)}"></label>
  <label class="f">Competição<input type="text" id="gComp" list="compL" value="${esc(g.comp)}"><datalist id="compL">${[...new Set(S.seasons.map(x=>x.comp).filter(Boolean).concat('ACFAST 26/27'))].map(c=>`<option value="${esc(c)}">`).join('')}<option value="Torneio de Natal ACFAST"><option value="Taça"><option value="Particular"></datalist></label>
  <label class="f w">Tipo de jogo (opcional)<input type="text" id="gRnd" list="rndL" maxlength="60" value="${esc(g.round||'')}" placeholder="ex.: Semi-final 1.ª mão"><datalist id="rndL">${['Pré-eliminatória','Oitavos de final','Quartos de final','Semi-final'].flatMap(r=>[r+' 1.ª mão',r+' 2.ª mão']).concat('Final','Jogo único').map(r=>`<option value="${r}">`).join('')}</datalist></label>
  <label class="f">Data<input type="date" id="gDate" value="${esc(g.date)}"></label><label class="f">Hora<input type="time" id="gTime" value="${esc(g.time)}"></label>
  <label class="f w">Local<input type="text" id="gVen" value="${esc(g.venue)}"></label>
  <label class="f">Estado<select id="gSt"><option value="sched" ${g.status!=='done'?'selected':''}>Agendado</option><option value="done" ${g.status==='done'?'selected':''}>Realizado</option></select></label>
  <label class="f">Casa / fora<select id="gWh"><option value="">—</option>${['Casa','Fora','Neutro'].map(o=>`<option ${o===g.where?'selected':''}>${o}</option>`).join('')}</select></label>
  <label class="f">Golos FC Rebordões<input type="number" id="gGf" min="0" value="${g.gf==null?'':esc(g.gf)}"></label><label class="f">Golos adversário<input type="number" id="gGa" min="0" value="${g.ga==null?'':esc(g.ga)}"></label></div>
  <div class="h3" style="margin-top:16px">Golos, assistências, cartões e faltas</div><div id="gEv">${evRows()}</div>
  <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:6px"><button class="btn sm" data-add="golo">+ Golo</button><button class="btn sm" data-add="assist">+ Assistência</button><button class="btn sm" data-add="amarelo"><i class="cardY"></i>Amarelo</button><button class="btn sm" data-add="vermelho"><i class="cardR"></i>Vermelho</button><button class="btn sm" data-add="falta">+ Falta</button></div>
  <div class="h3" style="margin-top:16px">Convocadas <button class="btn sm ghost" id="gAll">Todas</button></div>
  <div class="chk" id="gSq">${sortedP.map(p=>{const ix=indGame(g0,p);
    return `<label class="${ix?'indl':''}" title="${ix?esc(ix.t+(ix.nota?': '+ix.nota:'')):''}"><input type="checkbox" value="${esc(p.id)}" ${g.squad.includes(p.id)?'checked':''}><span class="lbn">${esc(p.name)}${ix?`<small>${esc(ix.t)}${ix.ate?' até '+dCurta(ix.ate):''}</small>`:''}</span>${id&&g.status!=='done'?dispTag(g.id,p.id):''}</label>`}).join('')}</div>${convExtra(g,id)}
  <div class="mact"><button class="btn red" id="gSave">Guardar</button><button class="btn ghost" id="gCancel">Cancelar</button><span class="sp"></span>${id?'<button class="btn ghost" id="gDel">Apagar jogo</button>':''}</div>`);
  const ev=$('#gEv');
  ev.addEventListener('change',e=>{const r=e.target.closest('.ev');if(!r)return;g.events[+r.dataset.i][e.target.dataset.k]=e.target.value});
  ev.addEventListener('click',e=>{if(!e.target.closest('[data-del]'))return;g.events.splice(+e.target.closest('.ev').dataset.i,1);ev.innerHTML=evRows()});
  $('#md').querySelectorAll('[data-add]').forEach(b=>b.onclick=()=>{g.events.push({t:b.dataset.add,p:'',m:''});ev.innerHTML=evRows();if($('#gSt').value!=='done'&&b.dataset.add==='golo')$('#gSt').value='done'});
  $('#gAll').onclick=()=>{const cb=$$('#gSq input');const all=cb.every(c=>c.checked);cb.forEach(c=>c.checked=!all)};
  ['#gGf','#gGa'].forEach(k=>$(k).addEventListener('input',()=>{if($('#gGf').value!==''&&$('#gGa').value!=='')$('#gSt').value='done'}));
  $('#gCancel').onclick=closeM;
  if($('#gPk'))$('#gPk').onclick=()=>posterModal(g.id);
  if($('#gPub'))$('#gPub').onclick=()=>{if(!$$('#gSq input:checked').length){toast('Marca primeiro as convocadas.');return}pubNow=true;g.convPub=new Date().toISOString();$('#gSave').click()};
  $('#gSave').onclick=()=>{const opp=$('#gOpp').value.trim();if(!opp){$('#gOpp').focus();return}
    const gf=$('#gGf').value,ga=$('#gGa').value;
    /* com o resultado preenchido o jogo fica realizado (antes ficava "Agendado" e parecia não gravar) */
    if(gf!==''&&ga!=='')$('#gSt').value='done';const st=$('#gSt').value;
    if(st==='done'&&(gf===''||ga==='')){toast('Indica o resultado para marcar como realizado.');return}
    Object.assign(g,{opp,round:$('#gRnd').value.trim().slice(0,60),comp:$('#gComp').value.trim(),date:$('#gDate').value,time:$('#gTime').value,venue:$('#gVen').value.trim(),status:st,where:$('#gWh').value,gf:gf===''?null:+gf,ga:ga===''?null:+ga,events:g.events.filter(e=>e.p),squad:$$('#gSq input:checked').map(c=>c.value)});
    const gl=g.events.filter(e=>e.t==='golo').length;
    const i=S.games.findIndex(x=>x.id===g.id);const novo=i<0;if(i>=0)S.games[i]=g;else S.games.push(g);
    const bad=g.status!=='done'?g.squad.map(pl).filter(p=>p&&indGame(g,p)):[];
    save(true);closeM();renderAll();if(pubNow){pubNow=false;convNotify(g)}else gameNotify(g,novo?null:g0);toast(gl>(g.gf||0)?'Atenção: há mais golos registados do que no resultado.':bad.length?'Atenção: '+bad.map(p=>nm1(p)+' ('+indGame(g,p).t.toLowerCase()+')').join(', ')+(bad.length===1?' está convocada.':' estão convocadas.'):'Jogo guardado')};
  if($('#gDel'))$('#gDel').onclick=e=>confirmBtn(e.target,()=>{S.games=S.games.filter(x=>x.id!==g.id);save();closeM();renderAll();toast('Jogo apagado');
    if(useAuth()&&isEditor()&&g0.date&&g0.date>=TODAY&&g0.status!=='done'){const d=pd(g0.date);notify({titulo:'Jogo cancelado: '+(away(g0)?g0.opp+' vs FC Rebordões':'FC Rebordões vs '+g0.opp),corpo:`${DIA[d.getDay()]}, ${d.getDate()} ${MES[d.getMonth()]}${g0.time?' · '+g0.time:''}`,vista:'#jogos',tag:'jogo-'+g0.id})}});
}

/* ================= ESTATÍSTICAS (vista) ================= */
let sortK='g',sortD=-1;
function renderStats(){
  const {P,T}=stats();
  $('#teamKp').innerHTML=[[T.j,'Jogos'],[T.v,'Vitórias'],[T.e,'Empates'],[T.d,'Derrotas'],[T.gm,'Golos marcados'],[T.gs,'Golos sofridos'],[(T.gm-T.gs>0?'+':'')+(T.gm-T.gs),'Diferença'],[T.pts,'Pontos']].map(([v,l])=>`<div><b>${v}</b><span>${l}</span></div>`).join('');
  const rows=SP().map(p=>({p,...P[p.id]}));
  const bars=(k,el)=>{const r=rows.filter(x=>x[k]>0).sort((a,b)=>b[k]-a[k]).slice(0,6);const mx=Math.max(1,...r.map(x=>x[k]));
    $(el).innerHTML=r.map(x=>`<div class="br">${avatar(x.p)}<div class="bt"><i style="width:${x[k]/mx*100}%"></i><span>${esc(x.p.name)}</span></div><span class="bv">${x[k]}</span></div>`).join('')||'<p class="muted">Sem registos.</p>'};
  bars('g','#barG');bars('a','#barA');
  const dc=rows.filter(x=>x.am+x.vm>0).sort((a,b)=>(b.vm*2+b.am)-(a.vm*2+a.am));

  $('#barC').innerHTML=(dc.map(x=>`<div class="mini">${avatar(x.p)}<span class="n">${esc(x.p.name)}</span><span><i class="cardY"></i>${x.am} &nbsp;<i class="cardR"></i>${x.vm}</span></div>`).join('')||'<p class="muted">Nenhum cartão registado. Boa!</p>');
  const cols=[['name','Jogadora'],['num','Nº'],['pos','Posição'],['j','J'],['g','Golos'],['a','Assist.'],['gj','G/J'],['am','Amarelos'],['vm','Vermelhos'],['f','Faltas'],['as','Treinos']];
  const AT=attend();rows.forEach(r=>{const a=AT.A[r.p.id]||{p:0,n:0};r.at=a;r.as=a.n?a.p/a.n:-1;r.name=r.p.name;r.num=+r.p.num||0;r.pos=r.p.pos||'';r.gj=r.j?r.g/r.j:0});
  rows.sort((a,b)=>{const x=a[sortK],y=b[sortK];return (typeof x==='string'?x.localeCompare(y):x-y)*sortD||b.g-a.g});
  $('#statTable').innerHTML=`<thead><tr>${cols.map(([k,l],i)=>`<th data-k="${k}" class="${i>2?'r':''}">${l}${sortK===k?(sortD<0?' ↓':' ↑'):''}</th>`).join('')}</tr></thead><tbody>${rows.map(r=>`<tr><td class="pl">${avatar(r.p)}${esc(r.p.name)}${capOf(r.p)?` <span class="chip gold">${capOf(r.p)}</span>`:''}</td><td data-l="Nº">${esc(r.p.num||'—')}</td><td data-l="Posição">${esc(r.p.pos||'—')}</td><td class="r" data-l="Jogos">${r.j}</td><td class="r" data-l="Golos">${r.g}</td><td class="r" data-l="Assist.">${r.a}</td><td class="r" data-l="G/J">${r.j?r.gj.toFixed(2).replace('.',','):'—'}</td><td class="r" data-l="Amarelos">${r.am}</td><td class="r" data-l="Vermelhos">${r.vm}</td><td class="r" data-l="Faltas">${r.f}</td><td class="r" data-l="Treinos" title="${r.at.n?r.at.p+' de '+r.at.n+' treinos':'Sem presenças marcadas'}">${r.at.n?Math.round(r.as*100)+'%':'—'}</td></tr>`).join('')}</tbody>`;
  const notes=[];if(T.semM)notes.push(`${T.semM} ${T.semM===1?'golo da equipa ainda não tem':'golos da equipa ainda não têm'} marcadora registada (por exemplo, o 3-3 com o AR Areal).`);
  if(!S.games.some(g=>g.squad.length))notes.push('A coluna J (jogos) conta as convocatórias: marca as convocadas em cada jogo para a preencher.');
  if(AT.n)notes.push(`A coluna Treinos é a assiduidade: ${AT.n} ${AT.n===1?'treino':'treinos'} com presenças marcadas nesta época.`);else notes.push('A coluna Treinos (assiduidade) preenche-se ao marcar as presenças em cada treino, no calendário.');
  $('#statNote').textContent=notes.join(' ');
}
$('#statTable').addEventListener('click',e=>{const th=e.target.closest('th');if(!th)return;const k=th.dataset.k;if(sortK===k)sortD*=-1;else{sortK=k;sortD=['name','pos'].includes(k)?1:-1}renderStats()});

/* ================= POSTS PARA O INSTAGRAM ================= */
const loadImg=src=>new Promise(r=>{if(!src)return r(null);const i=new Image();i.onload=()=>r(i);i.onerror=()=>r(null);i.src=src});
async function postFonts(){try{await Promise.all(['900 40px Montserrat','700 40px Montserrat','600 40px Montserrat','800 40px "Barlow Condensed"','700 40px "Barlow Condensed"','600 40px "Barlow Condensed"'].map(f=>document.fonts.load(f)))}catch(e){}}
const BC=(w,s)=>`${w} ${s}px "Barlow Condensed", Montserrat, sans-serif`, MO=(w,s)=>`${w} ${s}px Montserrat, sans-serif`;
function fitTxt(x,t,maxW,size,w,fam){let s=size;x.font=fam(w,s);while(s>12&&x.measureText(t).width>maxW){s-=1;x.font=fam(w,s)}return s}
function cover(x,img,dx,dy,dw,dh){const r=Math.max(dw/img.width,dh/img.height),sw=dw/r,sh=dh/r;x.drawImage(img,(img.width-sw)/2,(img.height-sh)/2,sw,sh,dx,dy,dw,dh)}
function rrect(x,a,b,w,h,r){x.beginPath();x.roundRect?x.roundRect(a,b,w,h,r):x.rect(a,b,w,h)}
function postBg(x,W,H){const g=x.createLinearGradient(0,0,W*.4,H);g.addColorStop(0,'#0d2a78');g.addColorStop(.55,'#0a1d55');g.addColorStop(1,'#050d2a');x.fillStyle=g;x.fillRect(0,0,W,H);
  x.save();x.globalAlpha=.06;x.strokeStyle='#fff';x.lineWidth=26;for(let k=-H;k<W+H;k+=110){x.beginPath();x.moveTo(k,0);x.lineTo(k-H*.55,H);x.stroke()}x.restore();
  x.save();x.fillStyle='#e2243a';x.beginPath();x.moveTo(0,H-120);x.lineTo(W*.62,H);x.lineTo(0,H);x.fill();x.fillStyle='rgba(226,36,58,.35)';x.beginPath();x.moveTo(0,H-190);x.lineTo(W*.78,H);x.lineTo(W*.66,H);x.lineTo(0,H-145);x.fill();x.restore()}
async function postHead(x,W,title){const lg=await loadImg(LOGO||DEFLOGO);const h=118;let tx=60;
  if(lg){const w=h*lg.width/lg.height;x.drawImage(lg,60,56,w,h);tx=60+w+26}
  x.fillStyle='#fff';x.font=BC(800,62);x.textBaseline='alphabetic';x.fillText('FC REBORDÕES',tx,118);
  x.fillStyle='#a9b8e6';x.font=MO(700,22);x.fillText(('FUTSAL FEMININO · '+seaComp(selSea())).toUpperCase(),tx,160);
  if(title){x.textAlign='right';x.fillStyle='#e2243a';x.font=BC(800,30);x.fillText(title,W-60,118);x.textAlign='left'}}
function postFoot(x,W,H){const d=new Date();x.textAlign='right';x.fillStyle='rgba(255,255,255,.7)';x.font=MO(600,20);x.fillText('Estatísticas até '+d.getDate()+' '+MES[d.getMonth()]+' '+d.getFullYear(),W-56,H-50);x.textAlign='left'}
function statBox(x,a,b,w,h,v,l,hl){rrect(x,a,b,w,h,22);x.fillStyle=hl?'#e2243a':'rgba(255,255,255,.08)';x.fill();if(!hl){x.strokeStyle='rgba(255,255,255,.12)';x.lineWidth=2;x.stroke()}
  x.fillStyle='#fff';x.textAlign='center';x.font=BC(800,Math.round(h*.52));x.fillText(String(v),a+w/2,b+h*.6);fitTxt(x,l.toUpperCase(),w-28,Math.min(28,Math.round(h*.13)),700,MO);x.fillStyle=hl?'#fff':'#b9c6ee';x.fillText(l.toUpperCase(),a+w/2,b+h*.85);x.textAlign='left'}
async function avatarC(x,p,cx,cy,r){const img=await loadImg(ph(p.id));x.save();x.beginPath();x.arc(cx,cy,r,0,7);x.closePath();x.fillStyle='#152b66';x.fill();x.clip();
  if(img)cover(x,img,cx-r,cy-r,2*r,2*r*1.25);else{x.fillStyle='#fff';x.textAlign='center';x.font=BC(800,r);x.fillText(p.num||ini(p.name),cx,cy+r*.35);x.textAlign='left'}
  x.restore();x.beginPath();x.arc(cx,cy,r,0,7);x.strokeStyle='#fff';x.lineWidth=4;x.stroke()}
async function drawPlayerPost(x,W,H,p){const {P}=stats();const s=P[p.id]||{j:0,g:0,a:0,am:0,vm:0};postBg(x,W,H);await postHead(x,W,'ÉPOCA '+seaLabel(selSea()));
  const story=H>1500,top=story?240:200,ph_h=story?800:560,ph_w=Math.round(ph_h*.8),px=W-ph_w-(story?60:40);
  const img=await loadImg(ph(p.id));
  if(img){x.save();rrect(x,px,top,ph_w,ph_h,30);x.clip();cover(x,img,px,top,ph_w,ph_h);const g=x.createLinearGradient(0,top+ph_h*.55,0,top+ph_h);g.addColorStop(0,'rgba(6,16,48,0)');g.addColorStop(1,'rgba(6,16,48,.95)');x.fillStyle=g;x.fillRect(px,top,ph_w,ph_h);x.restore()}
  else{await avatarC(x,p,px+ph_w/2,top+ph_h/2-40,ph_w*.36)}
  const ny=story?top+ph_h+150:top+ph_h-40;const nm=String(p.name||'').toUpperCase();
  /* na publicação o nome fica sempre à esquerda da foto, nunca por cima: se não couber numa linha, vai para duas */
  const nmW=story?W-120:px-60-28;let lines=[nm],ns=fitTxt(x,nm,nmW,story?170:150,800,BC);
  if(!story&&ns<110&&nm.includes(' ')){const w=nm.split(/\s+/);lines=[w[0],w.slice(1).join(' ')];ns=Math.min(...lines.map(l=>fitTxt(x,l,nmW,130,800,BC)))}
  /* número grande sempre por cima do nome: se o nome ocupa duas linhas, o número encolhe para caber */
  if(p.num){const nb0=story?top+470:top+400,nb=lines.length>1?Math.min(nb0,ny-ns*.9-ns*.82-14):nb0,nsz=story?470:Math.min(400,Math.max(160,(nb-top+10)/.74));
    x.save();x.font=BC(800,nsz);x.lineWidth=5;x.strokeStyle='rgba(255,255,255,.18)';x.strokeText(String(p.num),44,story?nb0:nb);x.restore()}
  x.save();x.shadowColor='rgba(0,0,0,.5)';x.shadowBlur=24;x.fillStyle='#fff';x.font=BC(800,ns);lines.forEach((l,i)=>x.fillText(l,60,ny-(lines.length-1-i)*ns*.9));x.restore();
  const tags=[p.pos,p.num?'Nº '+p.num:'',capOf(p)==='C'?'Capitã':capOf(p)==='SC'?'Subcapitã':''].filter(Boolean);let tx=60;x.font=MO(800,24);
  tags.forEach((t,i)=>{const tw=x.measureText(t.toUpperCase()).width+40;rrect(x,tx,ny+24,tw,50,25);x.fillStyle=i===0?'#e2243a':'rgba(255,255,255,.14)';x.fill();x.fillStyle='#fff';x.fillText(t.toUpperCase(),tx+20,ny+58);tx+=tw+12});
  const gy=ny+(story?126:108),gw=(W-120-2*24)/3,gh=story?200:140;
  const cells=[[s.j,'Jogos'],[s.g,'Golos',1],[s.a,'Assistências'],[s.j?(s.g/s.j).toFixed(2).replace('.',','):'0','Golos/jogo'],[s.am,'Amarelos'],[s.vm,'Vermelhos']];
  cells.forEach((c,i)=>statBox(x,60+(i%3)*(gw+24),gy+Math.floor(i/3)*(gh+24),gw,gh,c[0],c[1],c[2]));
  postFoot(x,W,H);
  return `📊 ${p.name} ${seaIn(selSea())} do FC Rebordões: ${s.j} ${s.j===1?'jogo':'jogos'}, ${s.g} ${s.g===1?'golo':'golos'} e ${s.a} ${s.a===1?'assistência':'assistências'}. 💪🔴🔵\n\n#FCRebordões #FutsalFeminino #ACFAST`}
async function drawScorersPost(x,W,H){const {P}=stats();postBg(x,W,H);await postHead(x,W,'ÉPOCA '+seaLabel(selSea()));const story=H>1500;
  const rows=SP().map(p=>({p,...(P[p.id]||{g:0,a:0})})).filter(r=>r.g>0).sort((a,b)=>b.g-a.g||b.a-a.a).slice(0,story?7:5);
  let y=story?380:320;x.fillStyle='#fff';x.font=BC(800,story?150:128);x.fillText('MELHORES',60,y);x.fillStyle='#e2243a';x.fillText('MARCADORAS',60,y+(story?135:115));
  y+=story?230:185;const rh=story?172:140,mx=Math.max(1,...rows.map(r=>r.g));
  if(!rows.length){x.fillStyle='#b9c6ee';x.font=MO(700,36);x.fillText('Ainda sem golos registados.',60,y+80)}
  for(let i=0;i<rows.length;i++){const r=rows[i],yy=y+i*rh;rrect(x,60,yy,W-120,rh-22,26);x.fillStyle=i===0?'rgba(226,36,58,.9)':'rgba(255,255,255,.08)';x.fill();
    x.fillStyle='#fff';x.font=BC(800,62);x.textAlign='center';x.fillText(String(i+1),118,yy+(rh-22)/2+22);x.textAlign='left';
    await avatarC(x,r.p,222,yy+(rh-22)/2,(rh-22)/2-12);
    const nm=String(r.p.name).toUpperCase();fitTxt(x,nm,W-560,52,800,BC);x.fillStyle='#fff';x.fillText(nm,300,yy+(rh-22)/2-2);
    const bw=(W-560)*r.g/mx;rrect(x,300,yy+(rh-22)/2+18,Math.max(14,bw),14,7);x.fillStyle=i===0?'#fff':'#e2243a';x.fill();
    x.font=BC(800,84);x.textAlign='right';x.fillStyle='#fff';x.fillText(String(r.g),W-96,yy+(rh-22)/2+30);x.font=MO(700,17);x.fillText(r.g===1?'GOLO':'GOLOS',W-96,yy+(rh-22)/2+52);x.textAlign='left'}
  postFoot(x,W,H);
  return `⚽ As melhores marcadoras do FC Rebordões ${seaIn(selSea())}:\n${rows.map((r,i)=>`${i+1}. ${r.p.name} – ${r.g}`).join('\n')}\n\n#FCRebordões #FutsalFeminino #ACFAST`}
async function drawSeasonPost(x,W,H){const {P,T}=stats();postBg(x,W,H);await postHead(x,W,'ÉPOCA '+seaLabel(selSea()));const story=H>1500;
  let y=story?380:320;x.fillStyle='#fff';x.font=BC(800,story?150:128);x.fillText('A NOSSA',60,y);x.fillStyle='#e2243a';x.fillText('ÉPOCA',60,y+(story?135:115));
  y+=story?230:165;const gw=(W-120-3*20)/4,gh=story?260:160;
  [[T.j,'Jogos'],[T.v,'Vitórias',1],[T.e,'Empates'],[T.d,'Derrotas']].forEach((c,i)=>statBox(x,60+i*(gw+20),y,gw,gh,c[0],c[1],c[2]));
  y+=gh+(story?26:20);const g3=(W-120-2*20)/3;[[T.gm,'Golos marcados'],[T.gs,'Golos sofridos'],[T.pts,'Pontos',1]].forEach((c,i)=>statBox(x,60+i*(g3+20),y,g3,gh,c[0],c[1],c[2]));
  y+=gh+(story?110:46);const last=doneGames().slice(-5);
  if(last.length){x.fillStyle='#b9c6ee';x.font=MO(800,22);x.fillText('ÚLTIMOS JOGOS',60,y);let lx=60;
    last.forEach(g=>{const r=resL({gf:+g.gf||0,ga:+g.ga||0});rrect(x,lx,y+18,74,74,16);x.fillStyle=r==='V'?'#2fbf71':r==='E'?'#f2c14e':'#e2243a';x.fill();x.fillStyle=r==='E'?'#0a1a45':'#fff';x.font=BC(800,50);x.textAlign='center';x.fillText(r,lx+37,y+73);x.textAlign='left';lx+=88})}
  const best=SP().map(p=>({p,...(P[p.id]||{g:0})})).sort((a,b)=>b.g-a.g)[0];
  if(best&&best.g>0){const bx=last.length?560:60,by=y;x.fillStyle='#b9c6ee';x.font=MO(800,22);x.fillText('MELHOR MARCADORA',bx,by);await avatarC(x,best.p,bx+44,by+58,40);
    const nm=String(best.p.name).toUpperCase();fitTxt(x,nm,W-bx-220,48,800,BC);x.fillStyle='#fff';x.fillText(nm,bx+102,by+60);x.font=MO(700,22);x.fillStyle='#b9c6ee';x.fillText(best.g+(best.g===1?' golo':' golos'),bx+102,by+92)}
  postFoot(x,W,H);
  return `🔴🔵 ${isSub(selSea())?'A '+seaComp(selSea()):'A época '+seaLabel(selSea())} do FC Rebordões${selSea()===CURSEA?' até agora':''}: ${T.j} jogos, ${T.v} vitórias, ${T.e} empates e ${T.d} derrotas, com ${T.gm} golos marcados. Vamos com tudo! 💪\n\n#FCRebordões #FutsalFeminino #ACFAST`}
function postModal(){$('#md').onclick=null;const ps=SP().sort((a,b)=>String(a.name).localeCompare(String(b.name)));
  let kind=ps.length?'jog':'epoca',fmt='post',pid=ps[0]&&ps[0].id,cap='',busy=0;
  openM(`<h3>Partilhar no Instagram</h3>
  <div class="fg"><label class="f">Tipo de post<select id="poKind"><option value="jog">Estatísticas de uma jogadora</option><option value="marc">Melhores marcadoras</option><option value="epoca">Resumo da época</option></select></label>
  <label class="f">Formato<select id="poFmt"><option value="post">Publicação (4:5)</option><option value="story">Story (9:16)</option></select></label>
  <label class="f" id="poPW">Jogadora<select id="poP">${ps.map(p=>`<option value="${esc(p.id)}">${esc(p.name)}${p.num?' · '+esc(p.num):''}</option>`).join('')}</select></label></div>
  <div style="margin-top:14px;display:flex;justify-content:center;background:rgba(0,0,0,.25);border-radius:14px;padding:12px"><canvas id="poC" style="width:auto;max-width:100%;max-height:56vh;border-radius:8px;box-shadow:0 8px 30px rgba(0,0,0,.4)"></canvas></div>
  <div class="mact"><button class="btn red" id="poShare">Partilhar</button><button class="btn" id="poDl">Descarregar imagem</button><button class="btn ghost" id="poCap">Copiar legenda</button><span class="sp"></span><button class="btn ghost" id="poX">Fechar</button></div>`,true);
  $('#poKind').value=kind;
  const c=$('#poC');
  async function draw(){const my=++busy;const W=1080,H=fmt==='story'?1920:1350;const off=document.createElement('canvas');off.width=W;off.height=H;const x=off.getContext('2d');
    await postFonts();const p=pl(pid);
    cap=kind==='jog'&&p?await drawPlayerPost(x,W,H,p):kind==='marc'?await drawScorersPost(x,W,H):await drawSeasonPost(x,W,H);
    if(my!==busy)return;c.width=W;c.height=H;c.getContext('2d').drawImage(off,0,0)}
  const sync=()=>{$('#poPW').style.display=kind==='jog'?'':'none';draw()};
  $('#poKind').onchange=e=>{kind=e.target.value;sync()};$('#poFmt').onchange=e=>{fmt=e.target.value;draw()};$('#poP').onchange=e=>{pid=e.target.value;draw()};
  const fname=()=>{const p=pl(pid);return 'rebordoes-'+(kind==='jog'&&p?norm(p.name).replace(/[^a-z0-9]+/g,'-'):kind==='marc'?'marcadoras':'epoca')+(fmt==='story'?'-story':'')+'.png'};
  const blob=()=>new Promise(r=>c.toBlob(r,'image/png'));
  const dl=async()=>{const b=await blob();const u=URL.createObjectURL(b);const a=document.createElement('a');a.href=u;a.download=fname();document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),4000);toast('Imagem descarregada')};
  $('#poDl').onclick=dl;
  $('#poShare').onclick=async()=>{const b=await blob();const f=new File([b],fname(),{type:'image/png'});
    if(navigator.canShare&&navigator.canShare({files:[f]})){try{await navigator.share({files:[f]})}catch(e){if(e&&e.name!=='AbortError')dl()}}else dl()};
  $('#poCap').onclick=async()=>{try{await navigator.clipboard.writeText(cap);toast('Legenda copiada')}catch(e){toast('Não foi possível copiar')}};
  $('#poX').onclick=closeM;sync()}
$('#postBtn').onclick=postModal;

/* ================= QUADRO TÁTICO ================= */
const CATS=['Ataque 3-1','Ataque 4-0','Ataque 2-2','Saída de bola','Defesa','Guarda-redes avançado (5x4)','Bolas paradas','Transições','As minhas jogadas'];
const STD=[{id:'G',t:'h',gk:1},{id:'A',t:'h'},{id:'B',t:'h'},{id:'C',t:'h'},{id:'D',t:'h'},{id:'g',t:'a',gk:1},{id:'a',t:'a'},{id:'b',t:'a'},{id:'c',t:'a'},{id:'d',t:'a'}];
const L31={G:'GR',A:'F',B:'AE',C:'AD',D:'P'},L40={G:'GR',A:'F1',C:'F2',B:'AE',D:'AD'};
const B31={G:[3,10],A:[17,10],B:[24,3.5],C:[24,16.5],D:[33,10],g:[38.8,10],a:[34.3,10],b:[27,5.5],c:[27,14.5],d:[21.8,10]};
const PRE=[];
function P(id,name,cat,desc,pts,lb,frames){PRE.push({id,name,cat,desc,pts,lb,frames,preset:true})}
P('x31base','3-1 · Estrutura base e circulação','Ataque 3-1','O sistema mais usado no futsal: uma fixo atrás, duas alas abertas e uma pivô de referência junto à área. A bola circula para obrigar a defesa a bascular e atacar o lado fraco.',
 ['Uma jogadora em cada corredor: nunca duas na mesma linha de passe','Alas bem abertas junto à linha lateral para dar largura','A pivô dá profundidade até à marca dos 10 m (2.º penálti)','Se a estrutura se desfizer, recuperar logo o equilíbrio antes de arriscar'],L31,[
 {c:'Estrutura 3-1: fixo, duas alas abertas e pivô junto à área.',o:'A',p:B31},
 {c:'Fixo abre na ala esquerda. A defesa bascula para o lado da bola.',o:'B',p:{d:[23,7],b:[26,4.6],c:[27,12],a:[34,9.2]}},
 {c:'Bola de volta à fixo para mudar o centro do jogo.',o:'A',p:{A:[18,9.4],d:[21.6,9.6],b:[27,5.5],c:[27,14],a:[34.3,10]}},
 {c:'Variação para a ala direita: atacar o lado fraco.',o:'C',p:{A:[17.5,10],d:[23,13],c:[26,15.4],b:[27,8],a:[34,10.8]}},
 {c:'A ala direita entra na pivô, que recebe de costas para a baliza e protege.',o:'D',p:{D:[32.4,11],a:[33.6,11.4]}}]);
P('x31par','3-1 · Paralela com tabela da pivô','Ataque 3-1','A pivô sai para o corredor lateral e recebe o passe paralelo à linha. A ala que passou ataca logo o espaço interior e recebe de volta em tabela.',
 ['Passe rasteiro e tenso, para o pé mais afastado da defensora','A ala só arranca quando a pivô recebe: o tempo do movimento é tudo','A fixo fica em equilíbrio atrás da bola','A ala contrária fecha ao 2.º poste'],L31,[
 {c:'Bola na ala esquerda, marcada de perto.',o:'B',p:Object.assign({},B31,{b:[26.4,4.6]})},
 {c:'A pivô sai para o corredor da ala e arrasta a defensora central.',o:'B',p:{D:[31,2.4],a:[31.8,3.6]}},
 {c:'Paralela: passe junto à linha para a pivô. A ala ataca logo o espaço interior.',o:'D',p:{B:[28,6],b:[27.4,5]}},
 {c:'A pivô devolve de primeira (tabela) para a ala que entra em diagonal.',o:'B',p:{B:[32,8],b:[29.6,6.6],C:[33,14],c:[31,13.6],D:[33,3]}},
 {c:'Remate cruzado ou passe ao 2.º poste.',o:[40,9.4],p:{B:[33.4,8.5],C:[36,12.5]}}]);
P('x31diag','3-1 · Diagonal com troca de pivô','Ataque 3-1','Quando uma jogadora faz a diagonal pelas costas da defesa, a pivô baixa no lado contrário e a ala do outro lado recua para fixo. A estrutura 3-1 mantém-se com outras jogadoras nas posições.',
 ['A diagonal sai pelo lado cego da defensora','A pivô baixa no lado contrário para esvaziar o corredor central','Ninguém fica sem cobertura atrás: alguém assume a fixo','Se não houver passe, a nova estrutura recomeça a circulação'],L31,[
 {c:'Estrutura 3-1 com bola na fixo.',o:'A',p:B31},
 {c:'Passe para a ala esquerda.',o:'B',p:{A:[19,9],d:[23,7],b:[26.5,4.6]}},
 {c:'A fixo faz a diagonal; a pivô baixa no lado contrário e a ala direita recua para fixo.',o:'B',p:{A:[30.5,12.4],D:[27,16],C:[18.5,12],d:[26,11],c:[24.5,14.6],a:[33,11.6]}},
 {c:'Passe para a diagonal: quem a fez fica como nova pivô.',o:'A',p:{A:[32.5,11.4]}},
 {c:'Remate.',o:[40,10.9],p:{}}]);
P('x31piv','3-1 · Jogo de pivô e 3.ª jogadora','Ataque 3-1','A ala entra na pivô e desmarca-se logo por fora. A pivô segura de costas e solta para quem chega em velocidade, enquanto a outra ala ataca o 2.º poste.',
 ['A pivô pede a bola com o corpo entre a bola e a defensora','Quem passa, desmarca-se: passar e ficar parada mata a jogada','Corte por fora ou por dentro conforme a posição da defensora','A fixo sobe uns metros para dar segurança à perda de bola'],L31,[
 {c:'Bola na ala direita.',o:'C',p:B31},
 {c:'A ala entra na pivô, que vem curta e segura de costas.',o:'D',p:{D:[31,12],a:[32.4,11.8],c:[26.6,14]}},
 {c:'Quem passa desmarca-se logo: corte por fora (3.ª jogadora). A outra ala ataca o 2.º poste.',o:'D',p:{C:[33,16.2],B:[32,6],A:[22,10],c:[29.6,15.6],b:[29,6.6]}},
 {c:'A pivô solta para a ala em velocidade.',o:'C',p:{C:[34.8,14.5],c:[32.6,15]}},
 {c:'Remate ou passe atrasado ao 2.º poste.',o:[40,11],p:{B:[36.5,7.5]}}]);
P('x31swap','3-1 · Troca fixo-pivô no corredor central','Ataque 3-1','A fixo sobe pelo centro enquanto a pivô baixa. Cruzam-se e obrigam a defesa a trocar marcações; quem baixa pelo lado cego ganha um momento de liberdade.',
 ['Cruzar perto, quase ombro com ombro, para criar dúvida na troca','A pivô baixa pelo lado cego da sua defensora','Quem recebe atrás já está virada para o jogo','Passe vertical imediato para a nova pivô'],L31,[
 {c:'Estrutura 3-1 com bola na fixo.',o:'A',p:B31},
 {c:'Passe para a ala esquerda.',o:'B',p:{A:[19,8.6]}},
 {c:'A fixo sobe pelo centro e a pivô baixa: cruzam-se.',o:'B',p:{A:[27,10.6],D:[27.5,9.4],d:[23,9],a:[33.6,10]}},
 {c:'A pivô recebe atrás, livre, já como fixo.',o:'D',p:{A:[33,10.5],D:[20.5,9],d:[22.2,8.8],a:[33.8,10.8]}},
 {c:'Passe vertical para a nova pivô.',o:'A',p:{}},
 {c:'Rodar e rematar.',o:[40,9.6],p:{A:[33.5,10.2]}}]);
const B40={G:[3,10],A:[18.5,7.5],C:[18.5,12.5],B:[25,2.8],D:[25,17.2],g:[38.8,10],d:[23.5,10],b:[27,5.5],c:[27,14.5],a:[31.5,10]};
P('x40rot','4-0 · Rotação a quatro','Ataque 4-0','Sem pivô fixa: as quatro jogadoras começam atrás da bola, uma em cada corredor, e rodam para criar espaços nas costas da defesa. Exige muita leitura e qualidade técnica.',
 ['Dividir o campo em 4 corredores de 5 m e ocupar um cada','Se duas ficarem no mesmo corredor, uma sai logo para repor o equilíbrio','Abrir em "taça" para a rotação a quatro','Se não houver rutura, voltar às posições e recomeçar'],L40,[
 {c:'4-0: as quatro atrás da bola, uma em cada corredor.',o:'A',p:B40},
 {c:'Passe fixo-fixo. A ala contrária entra entre linhas e a fixo que passou abre: triângulo.',o:'C',p:{A:[22,3.2],B:[26.8,8],d:[23,12],b:[26,5.6],a:[31,9.6]}},
 {c:'Bola entre linhas: rodar e procurar o 3x2; se não der, devolver.',o:'B',p:{B:[27,8.5],b:[27.5,6.6],d:[24.6,9.6]}},
 {c:'Devolução para a ala do lado da bola, que já subiu (rotação no sentido contrário ao dos ponteiros).',o:'A',p:{A:[25.5,3]}},
 {c:'Backdoor da ala direita pelas costas da defensora; a outra fixo fica no centro em equilíbrio.',o:'A',p:{D:[32.5,14.5],C:[20,10.5],c:[29,15.4]}},
 {c:'Passe cruzado para o backdoor.',o:'D',p:{D:[33.5,13.5]}},
 {c:'Remate.',o:[40,10.4],p:{}}]);
P('x40bd','4-0 · Backdoor (ala-corta)','Ataque 4-0','A ala aproxima-se para pedir a bola ao pé; quando a defensora encosta, muda de direção e ataca as costas. A fixo mete a bola no espaço.',
 ['Ler a pressão: se a defensora encosta, atacar as costas','Aproximação curta e explosão para trás','Passe para o espaço, não para o pé','A outra fixo fica no centro para cobrir a perda'],L40,[
 {c:'Bola na fixo; a ala esquerda marcada de perto.',o:'A',p:{G:[3,10],A:[19,8],C:[19,13],B:[27,2.8],D:[26,17],g:[38.8,10],b:[27.8,4],d:[23.5,9.6],c:[27,14.5],a:[32,10]}},
 {c:'A ala aproxima-se para pedir ao pé; a defensora acompanha e encosta.',o:'A',p:{B:[23.8,3.2],b:[24.8,4.2]}},
 {c:'Mudança de direção e ataque às costas: passe para o espaço.',o:'B',p:{B:[31.5,5],b:[27.6,5]}},
 {c:'Remate ou passe ao 2.º poste.',o:[40,9.3],p:{B:[33,6.4],D:[33.5,13],C:[22,11]}}]);
P('x22','2-2 · Quadrado com dobra','Ataque 2-2','Duas jogadoras atrás e duas à frente. Sistema simples, bom para pressionar alto e criar 2x1 na ala com a dobra da defesa.',
 ['A dobra passa por fora e a avançada puxa para dentro','A defesa do lado contrário fecha ao centro','Usar quando se precisa de mais gente na frente','Cuidado com o espaço nas costas ao perder a bola'],{G:'GR',A:'DE',C:'DD',B:'AE',D:'AD'},[
 {c:'2-2 (quadrado): duas atrás, duas à frente.',o:'A',p:{G:[3,10],A:[19,6],C:[19,14],B:[28,5.5],D:[28,14.5],g:[38.8,10],d:[23,7.5],b:[23,12.5],a:[31,7.5],c:[31,12.5]}},
 {c:'Passe vertical na ala.',o:'B',p:{B:[27.5,6.5],a:[29.6,7]}},
 {c:'Dobra: a defesa esquerda passa por fora da avançada, que puxa para dentro.',o:'B',p:{A:[31,2.8],B:[29.5,8.5],d:[26,4.6],a:[30.5,8.2]}},
 {c:'Bola na dobra; a defesa direita fecha ao centro.',o:'A',p:{A:[33,3.2],C:[22,10],D:[33.5,13]}},
 {c:'Cruzamento rasteiro ao 2.º poste.',o:'D',p:{D:[34.5,12]}},
 {c:'Remate.',o:[40,10.8],p:{}}]);
P('xdlos','Defesa · Losango rotativo em meio-campo','Defesa','Defesa a partir do meio-campo em losango: uma pressiona a bola, duas fecham os lados e a última cobre a pivô. O losango roda com a bola.',
 ['Distância de ajuda curta entre linhas: nunca deixar a pivô receber isolada','A fixo defende a pivô pela frente ou de lado, não só por trás','Comunicar sempre: "tenho!", "troca!"','Encaminhar a pressão para a linha lateral'],{G:'GR',A:'F',B:'AE',C:'AD',D:'P'},[
 {c:'Losango a partir do meio-campo: 1 pressiona, 2 fecham, 1 cobre a pivô.',o:'d',p:{G:[1.2,10],A:[7.3,10.4],B:[12.5,5],C:[12.5,15],D:[17,10],g:[38.8,10],a:[5.8,10],b:[15.5,3],c:[15.5,17],d:[21.5,10]}},
 {c:'Bola na ala: a mais próxima pressiona, a do topo fecha o passe atrasado, a do lado contrário fecha por dentro.',o:'b',p:{b:[16,3.2],B:[14.6,4.3],D:[17.8,6.5],C:[10.5,11.5],A:[6.8,8.8],a:[5.6,9.2]}},
 {c:'Bola atrás: o losango volta a centrar.',o:'d',p:{B:[12.5,5],D:[17,10],C:[12.5,15],A:[7.3,10.4],a:[5.8,10]}},
 {c:'Bola na outra ala: o mesmo movimento ao contrário.',o:'c',p:{c:[16,16.8],C:[14.6,15.7],D:[17.8,13.5],B:[10.5,8.5],A:[6.8,11.2],a:[5.6,10.8]}}]);
P('xdpress','Defesa · Pressão alta na saída de bola','Defesa','Pressão homem a homem no meio-campo adversário. O gatilho é o passe para a ala: pressionar contra a linha, fechar o passe para trás e antecipar o passe longo.',
 ['Gatilhos de pressão: passe lateral, receção de costas, passe atrasado','Pressão a quatro; a guarda-redes adianta-se para cobrir as costas','Quem recupera ataca logo, antes de a defesa se organizar','Não saltar à pressão sozinha: ou vão todas ou nenhuma'],{G:'GR',A:'F',B:'AE',C:'AD',D:'P'},[
 {c:'Guarda-redes adversária com bola; pressão homem a homem.',o:'g',p:{G:[4,10],A:[22,10.4],B:[28,4.6],C:[28,15.4],D:[31.5,10],g:[38.8,10],a:[21,10],b:[31,2.6],c:[31,17.4],d:[34.5,10]}},
 {c:'Gatilho: passe para a ala. Pressionar contra a linha e fechar o passe para trás.',o:'b',p:{B:[30,3.6],D:[33,7],C:[27,11.5],A:[22.5,9]}},
 {c:'Passe longo forçado: a fixo antecipa e recupera.',o:'A',p:{A:[22.5,8.5],a:[21.5,9.6]}},
 {c:'Transição imediata para quem está perto da baliza.',o:'C',p:{C:[31,12.5],A:[24,8.5],D:[33,9]}},
 {c:'Remate.',o:[40,10.8],p:{C:[33.5,12]}}]);
P('x54att','5x4 · Ataque com guarda-redes avançado','Guarda-redes avançado (5x4)','A guarda-redes (ou uma jogadora de campo com camisola de guarda-redes) sobe para criar superioridade 5x4. Estrutura 3-2: três atrás a circular, duas junto aos postes.',
 ['Circular rápido para obrigar a defesa a bascular','Atacar o 2.º poste com passe tenso','Nunca arriscar o passe pelo meio: a baliza está vazia','No Mundial de 2021 só 7% das ações de 5x4 deram golo: usar com um plano claro'],{G:'GR',A:'P1',B:'AE',C:'AD',D:'P2'},[
 {c:'5x4: estrutura 3-2 com a guarda-redes no centro.',o:'G',p:{G:[21,10],B:[24,3.2],C:[24,16.8],A:[33.5,6.5],D:[33.5,13.5],g:[38.8,10],d:[27,7.5],b:[27,12.5],a:[34.5,8.5],c:[34.5,11.5]}},
 {c:'Bola na ala esquerda: a defesa bascula.',o:'B',p:{d:[26,5],b:[27,10],a:[34,7.6]}},
 {c:'De volta ao centro.',o:'G',p:{d:[26.5,8],b:[26.5,12],a:[34.5,8.5]}},
 {c:'Variação para a ala direita.',o:'C',p:{b:[26,15],d:[27,10],c:[34,12.5]}},
 {c:'Passe tenso cruzado para o 2.º poste.',o:'A',p:{A:[35.5,7.2],a:[35,9]}},
 {c:'Finalização ao 2.º poste.',o:[40,9.2],p:{}}]);
P('x54def','5x4 · Defender a guarda-redes avançada','Guarda-redes avançado (5x4)','Contra o 5x4, defender compactas a 10–12 m da baliza. Quadrado contra a estrutura 3-2; a jogadora do lado da bola sai à pressão e as outras deslizam.',
 ['Defender compactas, a 10–12 m da baliza','Quadrado contra 3-2; losango contra o "dado" (2-1-2)','Bloquear o remate com o corpo de lado, sem virar as costas','Ao recuperar, rematar à baliza vazia só com caminho livre'],{G:'GR',A:'F1',C:'F2',B:'A1',D:'A2'},[
 {c:'Quadrado defensivo contra 5x4.',o:'g',p:{G:[1,10],A:[6.5,7.5],C:[6.5,12.5],B:[11.5,7.5],D:[11.5,12.5],g:[19,10],b:[15,3.5],c:[15,16.5],a:[4.5,4],d:[4.5,16]}},
 {c:'Bola na ala: a da frente sai à pressão, as outras deslizam.',o:'b',p:{B:[13.2,5.2],D:[11,9.8],A:[5.8,6],C:[6.8,11]}},
 {c:'Bola ao centro: o quadrado volta à forma.',o:'g',p:{B:[11.5,7.5],D:[11.5,12.5],A:[6.5,7.5],C:[6.5,12.5]}},
 {c:'Bola na outra ala.',o:'c',p:{D:[13.2,14.8],B:[11,10.2],C:[5.8,14],A:[6.8,9]}}]);
P('xcanto','Canto · Bloqueio e remate à entrada da área','Bolas paradas','Pontapé de canto ensaiado: a pivô bloqueia a defensora da entrada da área, outra arrasta para o poste e a fixo chega em corrida para rematar de primeira.',
 ['Sinal combinado antes de bater (por exemplo, braço no ar)','Bloqueio legal: parada, sem empurrar','Passe rasteiro e tenso para a entrada da área','O canto tem de ser batido em 4 segundos'],L31,[
 {c:'Canto do lado esquerdo.',o:[39.9,0.2],p:{G:[6,10],A:[29,10],C:[33.5,12.5],D:[36.5,6.5],B:[39.6,0.5],g:[38.9,9.6],a:[37,8],b:[34.5,9.5],c:[33,12],d:[31,7.5]}},
 {c:'Sinal: a pivô bloqueia a defensora da entrada da área; a outra arrasta para o poste.',o:[39.9,0.2],p:{D:[31.6,8.4],C:[37,10.5],A:[28,8.4],c:[35.5,11.5]}},
 {c:'Passe rasteiro e tenso para a fixo, que chega em corrida.',o:'A',p:{A:[28.6,8.4]}},
 {c:'Remate de primeira.',o:[40,10.6],p:{}}]);
P('xlat','Pontapé de linha lateral ensaiado','Bolas paradas','A pivô vem curta e arrasta a sua defensora; a ala do outro lado entra em diagonal para o espaço deixado e recebe por cima ou rasteiro.',
 ['O movimento curto da pivô tem de parecer verdadeiro','A diagonal arranca no momento em que a pivô trava','4 segundos para repor a bola','A fixo fica atrás para a segurança'],L31,[
 {c:'Pontapé de linha lateral no meio-campo ofensivo.',o:[30,19.9],p:{G:[4,10],A:[23,12.5],B:[28,7],D:[34,16.5],C:[30,19.6],g:[38.8,10],a:[34.5,15.2],b:[28,9],c:[29.5,17.8],d:[24.5,11.5]}},
 {c:'A pivô vem curta e arrasta a defensora; a ala esquerda entra em diagonal.',o:[30,19.9],p:{D:[31.5,17.8],a:[32.5,16.8],B:[34,11],b:[31,9.6]}},
 {c:'Bola para a diagonal.',o:'B',p:{B:[35,11.5]}},
 {c:'Remate.',o:[40,9.4],p:{}}]);
P('xca','Contra-ataque 3x2 após defesa da guarda-redes','Transições','A guarda-redes defende e lança logo para a ala mais adiantada. As outras saem em corredores separados para criar um 3x2.',
 ['A guarda-redes lança rápido, com a mão, para a ala mais adiantada','Ocupar três corredores: esquerda, centro e direita','Conduzir para fixar uma defensora antes de passar','Finalizar antes de a defesa recuperar'],L31,[
 {c:'A guarda-redes defende e fica com a bola.',o:'G',p:{G:[1.2,10],A:[5,7.5],B:[6,4],C:[7,15.5],D:[9,10],g:[38.8,10],a:[6,12],b:[4,6.5],c:[22,12.5],d:[20,7.5]}},
 {c:'Lançamento rápido para a ala; as outras saem em corredores separados.',o:'C',p:{C:[16,16.5],B:[17,3.8],D:[17,10],A:[10,8]}},
 {c:'3x2: conduzir para fixar uma defensora.',o:'C',p:{C:[24,15.5],B:[25,4],D:[24,10],c:[27,12.5],d:[27,8],a:[12,12],b:[11,6.5]}},
 {c:'Passe para a pivô ao centro.',o:'D',p:{D:[29,10],C:[27,15],c:[29,12],d:[29.5,8]}},
 {c:'Passe para o lado livre.',o:'B',p:{B:[33.5,5]}},
 {c:'Remate.',o:[40,8.9],p:{}}]);

P('x31oito','3-1 · O "8" (rotação em oito)','Ataque 3-1','Rotação clássica das três jogadoras de trás: a fixo passa para a ala e segue o passe por fora, a ala conduz para dentro e ocupa o lugar da fixo. O objetivo não é rodar por rodar: é criar duos nas alas e abrir o corredor da pivô.',
 ['A rotação é um meio, não um fim: o que interessa é criar duos nas alas','Se a portadora estiver pressionada, não romper às cegas: dar apoio paralelo','Quem rompe tem de voltar para manter o 3-1','Contra uma zona com várias linhas a paralela deixa de resultar: procurar a receção entre linhas','É um modelo de iniciação, fácil de ler pelas equipas mais fortes'],L31,[
 {c:'3-1: a fixo começa com a bola; pivô funda junto aos 10 m.',o:'A',p:B31},
 {c:'A fixo abre na ala esquerda e segue o passe por fora.',o:'B',p:{A:[20,8],d:[23,7],b:[26,4.6]}},
 {c:'A ala conduz para dentro e ocupa o lugar da fixo; quem passou sobe pela ala.',o:'B',p:{A:[26,3],B:[19,9],b:[25.6,4],d:[21.6,8.6]}},
 {c:'Sem rutura, passe para a outra ala: o 8 continua do outro lado.',o:'C',p:{B:[17.5,10],A:[24,3.5],d:[22,11.5],c:[26.5,14]}},
 {c:'A ala direita conduz para o centro e quem passou abre na ala: as três de trás desenham um 8.',o:'C',p:{C:[19,11.5],B:[24.5,16.5],d:[21.6,11],c:[26,15.2]}},
 {c:'Com a defesa a rodar, passe para a pivô, cujo corredor costuma abrir.',o:'D',p:{D:[32.5,10.6],a:[33.7,11]}}]);
P('x31red','3-1 · Redondo com falso pivô','Ataque 3-1','A pivô cai para a ala (falso pivô) e arrasta a defensora, deixando o centro vazio. A ala do lado contrário ataca esse espaço em backdoor ou em diagonal. Ideia popularizada por Miguel Rodrigo na seleção do Japão.',
 ['Falso pivô: a pivô coloca-se na ala para abrir espaço do lado contrário','Explorar o backdoor da ala do lado contrário ou a diagonal','Se a primeira defensora não pressionar, passe em ângulo reto para a pivô na ala','Depois do passe na pivô, entra quem estiver entre linhas mais perto dela'],L31,[
 {c:'Estrutura 3-1 com bola na fixo.',o:'A',p:B31},
 {c:'A pivô cai para a ala direita (falso pivô) e arrasta a defensora: o centro fica vazio.',o:'A',p:{D:[30,17],a:[30.4,15.6],C:[23,13.5],c:[26.5,13]}},
 {c:'Passe para a ala direita; a fixo dá apoio por trás.',o:'C',p:{A:[19.5,8.5],d:[23.5,11]}},
 {c:'Espaço criado: a ala esquerda ataca pelas costas da defensora (backdoor).',o:'C',p:{B:[33,7.5],b:[30,6.6]}},
 {c:'Passe cruzado para o backdoor.',o:'B',p:{B:[34,8]}},
 {c:'Remate.',o:[40,9.6],p:{}}]);
P('x31L','3-1 · O "L": passe na pivô e bola de queda','Ataque 3-1','Chama-se L pela forma das jogadoras no momento do passe para a pivô. Quem passa lê a defensora e ataca o 2.º poste ou volta para a bola de queda; a 3.ª jogadora chega de frente para rematar.',
 ['Finalizar antes de a defesa se organizar','Escolher a 3.ª jogadora pela distância à pivô, orientação do corpo e pé preferido','Apoiar a pivô logo a seguir ao passe','Funciona em 3-1, 2-1-1 e 2-2'],L31,[
 {c:'Bola na ala esquerda; a pivô desvia-se para o lado da bola.',o:'B',p:Object.assign({},B31,{D:[32,6.5],a:[33.3,7]})},
 {c:'Passe rasteiro e direto para a pivô: forma-se o L.',o:'D',p:{}},
 {c:'Quem passou ataca o 2.º poste (segundo); a 3.ª jogadora aproxima-se; a fixo fica em equilíbrio.',o:'D',p:{B:[35.5,12.5],b:[33.5,11.5],C:[29,9],c:[27.5,11.5],A:[21,10]}},
 {c:'Bola de queda (passe atrasado) para a 3.ª jogadora, que chega de frente.',o:'C',p:{C:[29.5,8.6]}},
 {c:'Remate de primeira ou passe para a segundo.',o:[40,9.5],p:{}}]);
P('x31pick','Bloqueio e continuação (fixo-ala)','Ataque 3-1','Quando a fixo e a ala ficam no mesmo corredor lateral: a ala bloqueia a defensora da portadora, a fixo conduz para passar a primeira linha e quem bloqueou continua logo, criando um 2x1.',
 ['Bloqueio parado e legal, sem empurrar','Condução rápida para passar a primeira linha antes de a defensora recuperar','Quem bloqueia continua de imediato: 2x1 local','Não bloquear se começar muito perto da marcadora: fica presa em homem a homem','Sem corredor vertical livre, usar a volante (jogada seguinte)'],L31,[
 {c:'Fixo e ala no mesmo corredor; a fixo tem a bola e está marcada.',o:'A',p:{G:[3,10],A:[19.5,5],B:[25,3],C:[24,16.5],D:[33,10],g:[38.8,10],d:[22,5.6],b:[26.5,4.6],c:[27,14.5],a:[34.3,10]}},
 {c:'A ala baixa e bloqueia a defensora da portadora.',o:'A',p:{B:[21.4,4.6]}},
 {c:'A fixo conduz rápido e passa a primeira linha; a defensora fica presa no bloqueio.',o:'A',p:{A:[26,5.4],d:[22.2,5.4],b:[27.6,5.6]}},
 {c:'Quem bloqueou continua logo: 2x1 contra a segunda defensora.',o:'A',p:{B:[30,8],a:[33.5,9.5]}},
 {c:'Passe para quem continuou.',o:'B',p:{B:[31,8.2]}},
 {c:'Remate.',o:[40,10.4],p:{}}]);
P('x31vol','Volante e pisada contra zona','Ataque 3-1','Contra uma defesa à zona em duas linhas, a ala baixa para a linha da fixo (volante) e cria um 3x2 na primeira linha. Quando uma defensora salta à pressão, a pisada mete a bola nas costas dela.',
 ['A volante baixa da segunda para a primeira linha (corte de linha)','3x2 na primeira linha obriga uma defensora a saltar','Pisada: passe nas costas de quem saltou','Contra homem a homem, a volante arrasta a marcadora e abre espaço para paralela, diagonal ou backdoor'],L31,[
 {c:'Defesa adversária à zona em duas linhas (2-2).',o:'A',p:{G:[3,10],A:[18,10],B:[25,3.5],C:[21,16],D:[33,10],g:[38.8,10],d:[22,7.5],b:[22,12.5],a:[29.5,7.5],c:[29.5,12.5]}},
 {c:'A ala esquerda baixa para a linha da fixo (volante): 3x2 na primeira linha.',o:'A',p:{B:[19.5,4.5]}},
 {c:'Passe para a volante: a defensora salta à pressão.',o:'B',p:{d:[21,5.6],a:[28.5,6.8]}},
 {c:'Pisada: passe nas costas de quem saltou, para a pivô que aparece entre linhas.',o:'D',p:{D:[26.5,6.8],a:[29,7.6]}},
 {c:'A pivô roda e solta para a ala direita em velocidade.',o:'C',p:{C:[33,14],c:[31,13.4]}},
 {c:'Remate.',o:[40,11],p:{}}]);
P('xsaipiv','Saída de pressão pela pivô','Saída de bola','Contra pressão alta, a guarda-redes pode sair curto para as três de trás ou jogar diretamente na pivô. A pivô segura e devolve a quem sobe de frente.',
 ['Movimentos de aproximação para abrir a linha de passe para a pivô','A guarda-redes escolhe: curto ou direto na pivô','A pivô faz de apoio e combina com as colegas antes de avançar','Quem recebe de frente acelera logo, antes de a pressão recuperar'],L31,[
 {c:'Guarda-redes com bola; adversárias a pressionar alto, homem a homem.',o:'G',p:{G:[1.5,10],A:[6,10],B:[8,3.5],C:[8,16.5],D:[20,10],g:[38.8,10],d:[8,10.4],b:[9.6,4.6],c:[9.6,15.4],a:[21.5,10]}},
 {c:'Aproximações: a ala esquerda vem curta e a pivô vem à bola, arrastando as marcadoras.',o:'G',p:{B:[5,2.6],b:[6.6,3.6],D:[17,8.5],a:[18.6,9]}},
 {c:'A guarda-redes joga direto na pivô.',o:'D',p:{}},
 {c:'A pivô devolve a quem sobe de frente.',o:'C',p:{C:[16.5,13.5],c:[12,14.4]}},
 {c:'Conduzir; a pivô roda e ataca o espaço.',o:'C',p:{C:[26,13],D:[26,8],a:[24,9]}},
 {c:'Passe para a pivô.',o:'D',p:{D:[31,8.8]}},
 {c:'Remate.',o:[40,9.6],p:{}}]);
P('xsai13','Saída 1-3 contra pressão alta','Saída de bola','Só uma jogadora fica atrás com a guarda-redes e as outras três sobem para lá da pressão. É uma saída de alto risco, que o grupo técnico da FIFA viu no Mundial de 2021 como alternativa ao 5x4.',
 ['Alto risco: perder a bola atrás deixa a equipa em inferioridade','A guarda-redes tem de jogar bem com os pés','Quem recebe de costas joga a um ou dois toques','Usar contra equipas que pressionam alto homem a homem'],L31,[
 {c:'1-3: só a fixo atrás com a guarda-redes; três jogadoras para lá da pressão.',o:'G',p:{G:[1.5,10],A:[7,10],B:[16,3],C:[16,17],D:[24,10],g:[38.8,10],d:[9,10],b:[14,5],c:[14,15],a:[22.5,10]}},
 {c:'A fixo abre para o lado; a guarda-redes e a fixo formam a primeira linha.',o:'G',p:{A:[6,4.5],d:[7.6,5.6]}},
 {c:'Passe curto para a fixo.',o:'A',p:{}},
 {c:'Passe vertical para a ala, que vem de frente.',o:'B',p:{B:[15,4],b:[13.6,5]}},
 {c:'A pivô vem curta e recebe entre linhas.',o:'D',p:{D:[21,7],a:[22.6,8.4]}},
 {c:'A pivô solta para a ala direita, que ataca o espaço.',o:'C',p:{C:[28,14],c:[24,14]}},
 {c:'Remate.',o:[40,11],p:{}}]);
P('x54box','5x4 · Caixa (2-1-2)','Guarda-redes avançado (5x4)','Estrutura simples de 5x4 com poder ofensivo: duas atrás, uma no meio do quadrado (entre linhas) e duas à frente. Há duas versões: as de trás juntas (cada uma no seu corredor) ou afastadas (um retângulo que estica a defesa).',
 ['Duas atrás, uma no meio entre linhas, duas à frente','De trás juntas: cada jogadora no seu corredor e linhas de passe sempre abertas','De trás afastadas: retângulo largo que dificulta a defesa a mexer-se em bloco','Procurar a bola na jogadora do meio para rodar e finalizar'],{G:'GR',A:'F',B:'M',C:'P1',D:'P2'},[
 {c:'Caixa 2-1-2: guarda-redes e fixo atrás, uma no meio, duas à frente.',o:'G',p:{G:[22,7],A:[22,13],B:[28,10],C:[34,5.5],D:[34,14.5],g:[38.8,10],d:[26,8],b:[26,12],a:[33,8.5],c:[33,11.5]}},
 {c:'Circulação atrás: a defesa bascula.',o:'A',p:{b:[25.5,13.5],d:[26.5,10]}},
 {c:'Bola na jogadora do meio, entre linhas.',o:'B',p:{a:[31,9.5]}},
 {c:'A do meio roda e serve a avançada do lado contrário.',o:'C',p:{C:[35.5,6]}},
 {c:'Remate.',o:[40,9],p:{}}]);
P('xdh2h','Defesa · Homem a homem com trocas','Defesa','No Mundial de 2021 a maioria das equipas defendeu homem a homem com ajuda e cobertura, passando a marcação quando as adversárias se cruzam ou bloqueiam. Aqui, a pivô adversária sobe para bloquear e a nossa equipa troca.',
 ['Homem a homem, mas com ajuda e cobertura da colega','Trocar a marcação nos cruzamentos e bloqueios, e avisar: "troca!"','Na bola para a pivô, trocar ou antecipar (com o risco que isso tem)','A ala do lado contrário dá apoio e cobertura'],{G:'GR',A:'F',B:'AE',C:'AD',D:'P'},[
 {c:'Marcação individual: cada uma com a sua adversária.',o:'d',p:{G:[1.2,10],A:[7.2,10.4],B:[13.5,4.5],C:[13.5,15.5],D:[18.5,10],g:[38.8,10],a:[6,10],b:[15,3.5],c:[15,16.5],d:[21,10]}},
 {c:'Bola na ala; a pivô adversária sobe para bloquear a nossa ala.',o:'b',p:{a:[12.4,6],A:[10.8,7.4]}},
 {c:'Troca: quem está mais perto da bola assume a portadora; a outra fica com quem bloqueou.',o:'b',p:{b:[12.4,8.8],A:[10.8,8.8],B:[11.2,5.4],a:[12.8,6.2],C:[11,12.5]}},
 {c:'Bola atrás: cada uma volta a encaixar na sua nova adversária.',o:'d',p:{b:[11,8],a:[14.6,4],B:[13,4.8],A:[9.4,8.4],C:[13.5,15.5]}}]);
P('xdbloco','Defesa · Bloco médio','Defesa','O sistema defensivo mais usado no futsal: a equipa espera no seu meio-campo, pressiona a portadora nas zonas laterais e deixa pouco espaço nas costas da última linha.',
 ['Pressionar a portadora nas zonas laterais','Antecipar a direção do jogo para estar na posição certa','A ala do lado contrário é vital para o apoio e a cobertura','Pouco espaço nas costas: a última linha não se deixa ultrapassar'],{G:'GR',A:'F',B:'AE',C:'AD',D:'P'},[
 {c:'Bloco médio: primeira linha no meio-campo.',o:'d',p:{G:[1.2,10],A:[10.6,10.2],B:[17,5.5],C:[17,14.5],D:[20.5,10],g:[38.8,10],a:[9,10],b:[22,3.5],c:[22,16.5],d:[27,10]}},
 {c:'Bola na ala: pressionar a portadora contra a linha e fechar o corredor interior.',o:'b',p:{b:[21.5,3.6],B:[20,4.4],D:[19,7.5],C:[14.5,11],A:[10.4,9.2],a:[8.8,9.4]}},
 {c:'Bola atrás: o bloco volta a centrar.',o:'d',p:{B:[17,5.5],D:[20.5,10],C:[17,14.5],A:[10.6,10.2],a:[9,10]}},
 {c:'Bola na outra ala: o mesmo movimento do outro lado.',o:'c',p:{c:[21.5,16.4],C:[20,15.6],D:[19,12.5],B:[14.5,9],A:[10.4,10.8],a:[8.8,10.6]}}]);
P('xcpress','Contra-pressão depois da perda','Transições','Quando a bola se perde no meio-campo ofensivo, há duas opções: recuperar logo ou recuar para a forma defensiva. Aqui a equipa contra-pressiona: a mais perto ataca a portadora e as outras protegem o centro.',
 ['A mais perto da bola pressiona logo e com agressividade','Proteger o centro e empurrar a adversária para fora','Comunicar e pressionar em bloco, com a equipa compacta atrás','Quem recupera ataca logo, com a defesa adversária desorganizada'],L31,[
 {c:'Perda de bola na ala ofensiva.',o:'b',p:{G:[4,10],A:[21,10],B:[29,5],C:[28,15],D:[34.5,10],g:[38.8,10],b:[30.8,6.4],d:[33,8.4],c:[31,13],a:[24,12]}},
 {c:'A mais perto pressiona logo; as outras fecham o centro e empurram a jogada para fora.',o:'b',p:{B:[29.2,7.6],D:[32.6,6.4],C:[27,11],A:[23,11.5],d:[34.4,9]}},
 {c:'Recuperação em segundos.',o:'D',p:{D:[31.6,7.2],b:[30.4,5.6]}},
 {c:'Atacar logo, com a defesa desorganizada.',o:'C',p:{C:[33,13],c:[31.5,12]}},
 {c:'Remate.',o:[40,10.8],p:{}}]);
P('xdca21','Defender contra-ataque em 2x1','Transições','Contra-ataque adversário em superioridade: a fixo fica sozinha com a guarda-redes contra duas. O objetivo é atrasar, fechar o passe e deixar o remate em ângulo difícil enquanto as colegas recuperam.',
 ['Recuar a fechar o centro sem se atirar à bola','Ganhar tempo para as colegas voltarem','Fechar a linha de passe e orientar para o remate em ângulo difícil','Quem recupera pressiona a portadora por trás'],L31,[
 {c:'2x1: a fixo sozinha com a guarda-redes contra duas adversárias.',o:'b',p:{G:[1.2,10],A:[13,10],B:[30,5],C:[30,15],D:[32,10],g:[38.8,10],b:[24,5],c:[23,14],d:[30,8],a:[31,12]}},
 {c:'Recuar entre as duas, ligeiramente para o lado da bola; as colegas voltam a sprintar.',o:'b',p:{b:[16,6],c:[15.5,14],A:[9,8.6],B:[24,6],D:[26,10],C:[25,14],d:[27,8],a:[28,12]}},
 {c:'Fechar o passe e empurrar a portadora para o ângulo.',o:'b',p:{b:[10,4.5],A:[7.5,6.6],c:[9,13.5],B:[15,7],D:[16,11],C:[17,14]}},
 {c:'Remate em ângulo difícil; a guarda-redes defende.',o:[1.6,8.6],p:{G:[1.4,8.6]}}]);
P('xlivre','Livre direto com finta','Bolas paradas','Livre perto da área: a primeira jogadora passa por cima da bola, a que está na ponta da barreira sai e arrasta a marcadora, e a segunda remata para o espaço que ficou aberto.',
 ['Sinal combinado antes de bater','A finta tem de parecer verdadeira','A saída da ponta da barreira abre o espaço do remate','Organizar tudo depressa: há 4 segundos para bater'],L31,[
 {c:'Livre frontal; barreira de duas.',o:[29,10],p:{G:[5,10],B:[28.4,9.2],A:[26,11.2],C:[34,12.4],D:[35,6],g:[38.8,10],b:[34,9.4],c:[34,10.6],a:[35.4,7],d:[33.6,13.6]}},
 {c:'Finta: a primeira passa por cima da bola; a jogadora junto à barreira sai e arrasta a marcadora.',o:[29,10],p:{B:[31,7.6],C:[33,15.4],d:[32.6,16]}},
 {c:'A segunda remata para o espaço aberto junto à barreira.',o:[40,11.4],p:{A:[28.4,10.6]}}]);
P('xcanto3','Canto com três opções','Bolas paradas','Um bom lance de bola parada dá três opções à batedora, que escolhe conforme a reação da defesa: curta, entrada da área ou 2.º poste.',
 ['A batedora tem sempre três opções e escolhe pela reação da defesa','Sinal combinado antes de bater','Quem vem curta tem de arrastar a marcadora','Bater em 4 segundos'],L31,[
 {c:'Canto do lado direito: três opções preparadas.',o:[39.9,19.85],p:{G:[6,10],C:[39.6,19.6],D:[34,15],A:[29.5,9.5],B:[36,6],g:[38.9,10.4],a:[37,13],b:[35,11],c:[33.4,14],d:[32,7.4]}},
 {c:'A pivô vem curta e arrasta a marcadora; a ala vai ao 2.º poste; a fixo chega à entrada da área.',o:[39.9,19.85],p:{D:[36.5,18],c:[35.6,16.6],B:[37.5,7],A:[28.6,12],d:[30.6,9]}},
 {c:'Opção escolhida: passe tenso para a entrada da área.',o:'A',p:{A:[29,12.4]}},
 {c:'Desvio de primeira para o 2.º poste.',o:'B',p:{B:[37.5,7.6]}},
 {c:'Finalização.',o:[40,9],p:{}}]);
P('xca21','Contra-ataque 2x1','Transições','Depois de recuperar a bola, duas jogadoras contra uma defensora. A portadora conduz direta à defensora para a fixar e passa no momento em que ela se compromete.',
 ['Conduzir em velocidade direto à defensora','A colega mantém a largura, sem ficar na mesma linha da portadora','Passar no instante em que a defensora se compromete','Finalizar rápido, antes de as outras recuperarem'],L31,[
 {c:'Bola recuperada no nosso meio-campo: 2x1 à vista.',o:'B',p:{G:[1.5,10],A:[8,10],B:[14,6],C:[9,15],D:[15,13],g:[38.8,10],d:[26,10],a:[10,12],b:[12,7],c:[8,14]}},
 {c:'Conduzir direto à defensora para a fixar; a colega sprinta aberta.',o:'B',p:{B:[22,6.4],D:[23,14],d:[29.5,9.6],a:[13,12],b:[16,7.5]}},
 {c:'A defensora sai à portadora: é o momento de passar.',o:'B',p:{B:[27,7.6],D:[29,13.6],d:[29.4,8.8]}},
 {c:'Passe para a colega livre.',o:'D',p:{D:[31,13]}},
 {c:'Remate.',o:[40,10.8],p:{D:[32.5,12.5]}}]);

function expand(pr){
  const tokens=clone(STD).map(t=>Object.assign(t,{lb:t.t==='h'?(pr.lb[t.id]||''):''}));
  let cur={};const frames=pr.frames.map(f=>{cur=Object.assign({},cur,f.p);return {c:f.c||'',o:clone(f.o),pos:clone(cur),draw:[]}});
  return {id:pr.id,name:pr.name,cat:pr.cat,desc:pr.desc,pts:pr.pts.slice(),tokens,frames,roster:{},preset:true};
}
function blankPlay(){const p=expand({id:'',name:'Jogada nova',cat:'As minhas jogadas',desc:'',pts:[],lb:L31,frames:[{c:'',o:'A',p:B31}]});p.preset=false;p.id='';return p}

const BD={play:null,fi:0,tool:'move',col:'#ffffff',playing:false,t:0,undo:[],rot:false,forceRot:null,src:null,drag:null};
const CW=40,CH=20,R=.85;
const lerp=(a,b,f)=>a+(b-a)*f, ease=f=>f<.5?2*f*f:1-Math.pow(-2*f+2,2)/2;
function ballAt(fr,pos){const o=fr.o;if(typeof o==='string'&&pos[o])return [pos[o][0]+.62,pos[o][1]+.55];if(Array.isArray(o))return o;return [20,10]}
function stateAt(t){const fs=BD.play.frames;const i=Math.min(Math.floor(t),fs.length-1),j=Math.min(i+1,fs.length-1),f=ease(t-i);
  const A=fs[i],Bf=fs[j],pos={};for(const k in A.pos){const a=A.pos[k],b=Bf.pos[k]||a;pos[k]=[lerp(a[0],b[0],f),lerp(a[1],b[1],f)]}
  let ball;if(typeof A.o==='string'&&A.o===Bf.o&&pos[A.o])ball=[pos[A.o][0]+.62,pos[A.o][1]+.55];else{const a=ballAt(A,A.pos),b=ballAt(Bf,Bf.pos);ball=[lerp(a[0],b[0],f),lerp(a[1],b[1],f)]}
  return {pos,ball}}

const svg=$('#court');
function courtSVG(){
  const ln='stroke="rgba(255,255,255,.85)" stroke-width=".1" fill="none"';
  let s=`<rect x="-1.6" y="-1.6" width="43.2" height="23.2" fill="#0b2a75"/>
  <defs><pattern id="wood" width="2" height="2" patternUnits="userSpaceOnUse"><rect width="2" height="2" fill="#1c4cb4"/><rect width="2" height="1" fill="#1d4fba"/></pattern>
  <pattern id="net" width=".35" height=".35" patternUnits="userSpaceOnUse"><path d="M0 0L.35 .35M.35 0L0 .35" stroke="rgba(255,255,255,.45)" stroke-width=".04"/></pattern></defs>
  <rect x="0" y="0" width="40" height="20" fill="url(#wood)"/>
  <path d="M0 2.5A6 6 0 0 1 6 8.5L6 11.5A6 6 0 0 1 0 17.5Z" fill="#173f99"/><path d="M40 2.5A6 6 0 0 0 34 8.5L34 11.5A6 6 0 0 0 40 17.5Z" fill="#173f99"/>
  <text x="20" y="10.15" text-anchor="middle" dominant-baseline="middle" font-size="1.05" fill="rgba(255,255,255,.08)" font-family="Montserrat" font-weight="900" ${BD.rot?'transform="rotate(-90 20 10)"':''}>FC REBORDÕES</text>
  <rect x="0" y="0" width="40" height="20" ${ln}/><line x1="20" y1="0" x2="20" y2="20" ${ln}/><circle cx="20" cy="10" r="3" ${ln}/><circle cx="20" cy="10" r=".12" fill="#fff"/>
  <path d="M0 2.5A6 6 0 0 1 6 8.5L6 11.5A6 6 0 0 1 0 17.5" ${ln}/><path d="M40 2.5A6 6 0 0 0 34 8.5L34 11.5A6 6 0 0 0 40 17.5" ${ln}/>
  <circle cx="6" cy="10" r=".12" fill="#fff"/><circle cx="34" cy="10" r=".12" fill="#fff"/><circle cx="10" cy="10" r=".12" fill="#fff"/><circle cx="30" cy="10" r=".12" fill="#fff"/>
  <path d="M0 .25A.25 .25 0 0 0 .25 0M39.75 0A.25 .25 0 0 0 40 .25M0 19.75A.25 .25 0 0 1 .25 20M39.75 20A.25 .25 0 0 1 40 19.75" ${ln}/>
  <line x1="15" y1="20" x2="15" y2="20.6" ${ln}/><line x1="25" y1="20" x2="25" y2="20.6" ${ln}/>
  <rect x="-1" y="8.5" width="1" height="3" fill="url(#net)" stroke="#fff" stroke-width=".12"/><rect x="40" y="8.5" width="1" height="3" fill="url(#net)" stroke="#fff" stroke-width=".12"/>`;
  return s;
}
function isRot(){if(BD.forceRot!==null)return BD.forceRot;return $('#bwrap').clientWidth<520}
function layout(){BD.rot=isRot();svg.setAttribute('viewBox',BD.rot?'-1.6 -1.6 23.2 43.2':'-1.6 -1.6 43.2 23.2');
  svg.innerHTML=`<g id="world" ${BD.rot?'transform="translate(20 0) rotate(90)"':''}>${courtSVG()}<g id="lyD"></g><g id="lyT"></g><g id="lyP"></g></g>`;drawDyn()}
function arrowPath(x1,y1,x2,y2,kind,col,w){
  const a=Math.atan2(y2-y1,x2-x1),L=Math.hypot(x2-x1,y2-y1),hl=.7;let d;
  if(kind==='drib'&&L>1.2){const n=Math.max(2,Math.round((L-hl)/.9));d=`M${x1} ${y1}`;for(let i=1;i<=n;i++){const f=i/n*(L-hl),fm=(i-.5)/n*(L-hl),sgn=i%2?1:-1;
    const cx=x1+Math.cos(a)*fm-Math.sin(a)*.32*sgn,cy=y1+Math.sin(a)*fm+Math.cos(a)*.32*sgn;d+=` Q${cx.toFixed(2)} ${cy.toFixed(2)} ${(x1+Math.cos(a)*f).toFixed(2)} ${(y1+Math.sin(a)*f).toFixed(2)}`}d+=` L${x2-Math.cos(a)*hl*.6} ${y2-Math.sin(a)*hl*.6}`}
  else d=`M${x1} ${y1}L${x2-Math.cos(a)*hl*.6} ${y2-Math.sin(a)*hl*.6}`;
  const h=`M${x2} ${y2}L${x2-Math.cos(a-.42)*hl} ${y2-Math.sin(a-.42)*hl}L${x2-Math.cos(a+.42)*hl} ${y2-Math.sin(a+.42)*hl}Z`;
  return `<path d="${d}" stroke="${col}" stroke-width="${w}" fill="none" stroke-linecap="round" ${kind==='pass'?'stroke-dasharray=".45 .35"':''}/><path d="${h}" fill="${col}"/>`}
const ROLEPOS=lb=>{lb=String(lb||'').toUpperCase();if(lb==='GR')return 'Guarda-redes';if(/^(F|F1|F2|DE|DD)$/.test(lb))return 'Fixo';if(/^(AE|AD|A1|A2|M)$/.test(lb))return 'Ala';if(/^(P|P1|P2)$/.test(lb))return 'Pivô';return ''};
function autoRoster(pb){const out={},used=new Set();const home=pb.tokens.filter(t=>t.t==='h');
  home.forEach(t=>{const v=pb.roster[t.id];if(v)used.add(v)});
  const order=[...home].sort((a,b)=>(a.gk?0:1)-(b.gk?0:1));
  const pick=(want,gk)=>{const c=SP().filter(p=>!used.has(p.id)&&(gk?p.pos==='Guarda-redes':p.pos!=='Guarda-redes'));
    return c.find(p=>p.pos===want&&ph(p.id))||c.find(p=>p.pos===want)||c.find(p=>p.pos==='Universal'&&ph(p.id))||c.find(p=>ph(p.id))||c[0]};
  order.forEach(t=>{if(t.id in pb.roster)return;const p=pick(ROLEPOS(t.lb),!!t.gk);if(p){out[t.id]=p.id;used.add(p.id)}});return out}
let AUTO={};
function tokLabel(t){const pid=(t.id in BD.play.roster)?BD.play.roster[t.id]:AUTO[t.id];const p=pid&&pl(pid);if(p)return {n:p.num||ini(p.name),name:p.name,ph:ph(p.id),role:t.lb||''};return {n:t.lb||'',name:'',ph:'',role:''}}
function drawDyn(){
  const pb=BD.play;if(!pb||!$('#world'))return;const fr=pb.frames[BD.fi];
  AUTO=autoRoster(pb);
  const st=BD.playing?stateAt(BD.t):{pos:fr.pos,ball:ballAt(fr,fr.pos)};
  let d='';
  if(!BD.playing){
    fr.draw.forEach((x,i)=>{const c=esc(x.col||'#fff');
      if(x.k==='pen')d+=`<polyline data-dr="${i}" points="${x.pts.map(p=>p.join(',')).join(' ')}" stroke="${c}" stroke-width=".18" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`;
      else if(x.k==='zone'){const [a,b]=x.pts;d+=`<circle data-dr="${i}" cx="${a[0]}" cy="${a[1]}" r="${Math.hypot(b[0]-a[0],b[1]-a[1]).toFixed(2)}" fill="${c}" fill-opacity=".14" stroke="${c}" stroke-width=".12" stroke-dasharray=".4 .25"/>`}
      else{const [a,b]=x.pts;d+=`<g data-dr="${i}">${arrowPath(a[0],a[1],b[0],b[1],x.k,c,.17)}</g>`}});
    if($('#autoArr').checked&&BD.fi<pb.frames.length-1){const nx=pb.frames[BD.fi+1];
      pb.tokens.forEach(t=>{const a=fr.pos[t.id],b=nx.pos[t.id];if(!a||!b)return;const L=Math.hypot(b[0]-a[0],b[1]-a[1]);if(L<.6)return;
        const ux=(b[0]-a[0])/L,uy=(b[1]-a[1])/L;const carry=typeof fr.o==='string'&&fr.o===t.id&&nx.o===t.id;
        d+=`<g opacity=".9" pointer-events="none">${arrowPath(a[0]+ux*R,a[1]+uy*R,b[0],b[1],carry?'drib':'run',t.t==='h'?'#ffd338':'rgba(255,255,255,.55)',.13)}</g>`});
      const ba=ballAt(fr,fr.pos),bb=ballAt(nx,nx.pos);if(!(typeof fr.o==='string'&&fr.o===nx.o)&&Math.hypot(bb[0]-ba[0],bb[1]-ba[1])>.6)d+=`<g pointer-events="none">${arrowPath(ba[0],ba[1],bb[0],bb[1],'pass','#fff',.13)}</g>`}
  }
  $('#lyD').innerHTML=d;
  let t='';
  pb.tokens.forEach(k=>{const p=st.pos[k.id];if(!p)return;const tr=`translate(${p[0].toFixed(2)} ${p[1].toFixed(2)})`;
    if(k.t==='cone'){t+=`<g class="tok" data-t="${esc(k.id)}" transform="${tr}"><path d="M0 -.6L.55 .45H-.55Z" fill="#ff8a1f" stroke="#fff" stroke-width=".06"/></g>`;return}
    const lab=tokLabel(k),home=k.t==='h';const fill=home?(k.gk?'#ffd338':'#e2243a'):(k.gk?'#9aa6c4':'#ffffff'),tc=home&&!k.gk?'#fff':'#0a1a45';
    const ur=BD.rot?' rotate(-90)':'';
    t+=`<g class="tok" data-t="${esc(k.id)}" transform="${tr}"><circle r="${R+.08}" fill="rgba(0,0,0,.35)" cy=".12"/><circle r="${R}" fill="${fill}" stroke="${home?'#fff':'#0a1a45'}" stroke-width=".12"/>
      <g transform="${ur.trim()}">${home&&lab.ph?`<image href="${esc(lab.ph)}" x="${-R*1.6}" y="${-R*0.82}" width="${R*3.2}" height="${R*4}" preserveAspectRatio="xMidYMin slice" clip-path="url(#tclip)"/><circle r="${R}" fill="none" stroke="${k.gk?'#ffd338':'#e2243a'}" stroke-width=".16"/>${lab.role?`<g transform="translate(${R*.72} ${-R*.72})"><circle r=".38" fill="${k.gk?'#ffd338':'#e2243a'}" stroke="#fff" stroke-width=".06"/><text text-anchor="middle" dominant-baseline="central" font-size="${String(lab.role).length>1?.34:.42}" fill="${k.gk?'#0a1a45':'#fff'}">${esc(lab.role)}</text></g>`:''}`:`<text text-anchor="middle" dominant-baseline="central" font-size="${String(lab.n).length>2?.68:.86}" fill="${tc}">${esc(lab.n)}</text>`}
      ${lab.name?`<text y="${R+.62}" text-anchor="middle" font-size=".62" fill="#fff" stroke="#061030" stroke-width=".18" paint-order="stroke">${esc(lab.name)}</text>`:''}</g></g>`});
  $('#lyT').innerHTML=`<defs><clipPath id="tclip"><circle r="${R-.04}"/></clipPath></defs>`+t;
  const b=st.ball;$('#lyP').innerHTML=`<g class="tok" data-t="__ball" transform="translate(${b[0].toFixed(2)} ${b[1].toFixed(2)})"><circle r=".42" fill="#fff" stroke="#0a1a45" stroke-width=".08"/><path d="M0 -.18L.17 -.05L.1 .15H-.1L-.17 -.05Z" fill="#0a1a45"/></g>`;
  const cap=BD.playing?pb.frames[Math.min(pb.frames.length-1,Math.round(BD.t))].c:fr.c;
  $('#capShow').innerHTML=cap?`<b>Passo ${(BD.playing?Math.min(pb.frames.length-1,Math.round(BD.t)):BD.fi)+1}/${pb.frames.length}</b>${esc(cap)}`:'';
}
function renderFrames(){const pb=BD.play;
  $('#frames').innerHTML=`<button class="btn sm red" id="playB" data-tip="${BD.playing?'Pausa|Para a animação no passo atual.':'Animar|Mostra a jogada em movimento, passo a passo (também com a barra de espaço).'}">${BD.playing?'❚❚ Pausa':'▶ Animar'}</button>
  <select id="speed" style="width:auto;min-height:40px" data-tip="Velocidade|Escolhe se a animação corre lenta, normal ou rápida."><option value=".6">Lento</option><option value="1" selected>Normal</option><option value="1.6">Rápido</option></select>
  <span class="sep" style="width:1px;height:28px;background:var(--line)"></span>
  ${pb.frames.map((f,i)=>`<button class="fr ${i===BD.fi?'on':''}" data-f="${i}" aria-label="Passo ${i+1}" data-tip="Passo ${i+1}|Mostra as posições deste passo. Arrasta as fichas para mudar as posições neste passo.">${i+1}</button>`).join('')}
  <button class="btn sm" id="addF" data-tip="Novo passo|Copia o passo atual para o seguinte. Depois arrasta as fichas para onde devem ir: a animação faz o movimento entre os dois passos.">+ Passo</button><button class="btn sm ghost" id="delF" data-tip="Apagar passo|Apaga o passo que está selecionado.">− Passo</button>`;
  $('#speed').value=String(BD.speed||1);$('#capIn').value=pb.frames[BD.fi].c||''}
function renderInfo(){const pb=BD.play;
  $('#pName').value=pb.name;$('#pCat').innerHTML=CATS.map(c=>`<option ${c===pb.cat?'selected':''}>${esc(c)}</option>`).join('');
  $('#pDesc').value=pb.desc;$('#pPts').value=pb.pts.join('\n');
  $('#ptsView').innerHTML=pb.pts.map(x=>`<li>${esc(x)}</li>`).join('')||'<li class="muted">Escreve os pontos-chave à esquerda.</li>';
  $('#playNote').textContent=pb.preset?'Jogada de base: ao guardar, fica uma cópia tua em "As minhas jogadas", que podes alterar à vontade.':'Jogada tua: "Guardar" grava as alterações.';
  $('#delPlay').style.display=pb.preset||!pb.id?'none':'';
  const opts='<option value="">— sem jogadora —</option>'+SP().sort((a,b)=>a.name.localeCompare(b.name)).map(p=>`<option value="${esc(p.id)}">${esc(p.name)}${p.num?' #'+esc(p.num):''}</option>`).join('');
  $('#roster').innerHTML=pb.tokens.filter(t=>t.t==='h').map(t=>`<label class="f">${esc(t.lb||'Jogadora')}<select data-tk="${esc(t.id)}">${opts}</select></label>`).join('');
  const au=autoRoster(pb);$$('#roster select').forEach(s=>s.value=(s.dataset.tk in pb.roster)?pb.roster[s.dataset.tk]:(au[s.dataset.tk]||''));
}
function renderLib(){const q=($('#libQ')&&$('#libQ').value||'').toLowerCase();
  const all=[...PRE.map(p=>({id:p.id,name:p.name,cat:p.cat})),...S.plays.map(p=>({id:p.id,name:p.name,cat:'As minhas jogadas'}))];
  let h=`<input type="search" id="libQ" placeholder="Procurar jogada" value="${esc(q)}">`;
  CATS.forEach(c=>{const items=all.filter(p=>p.cat===c&&p.name.toLowerCase().includes(q));if(!items.length)return;
    h+=`<h4>${esc(c)}</h4>`+items.map(p=>`<button class="pl ${BD.src===p.id?'on':''}" data-id="${esc(p.id)}">${esc(p.name)}</button>`).join('')});
  if(!S.plays.length&&!q)h+=`<h4>As minhas jogadas</h4><p class="note" style="margin:0 10px">Guarda uma jogada para ela aparecer aqui.</p>`;
  const lib=$('#lib');const had=document.activeElement&&document.activeElement.id==='libQ';lib.innerHTML=h;
  if(had){const i=$('#libQ');i.focus();i.setSelectionRange(i.value.length,i.value.length)}}
$('#lib').addEventListener('input',e=>{if(e.target.id==='libQ')renderLib()});
$('#lib').addEventListener('click',e=>{const b=e.target.closest('.pl');if(b)loadPlay(b.dataset.id)});
function loadPlay(id){stop();const pr=PRE.find(p=>p.id===id);const up=S.plays.find(p=>p.id===id);
  BD.play=pr?expand(pr):up?Object.assign(clone(up),{preset:false}):blankPlay();BD.src=pr||up?id:null;BD.fi=0;BD.undo=[];
  BD.play.roster=BD.play.roster||{};BD.play.frames.forEach(f=>f.draw=f.draw||[]);
  renderLib();renderFrames();renderInfo();layout();persistBoard()}
function persistBoard(){try{ds().setItem('fcr-board',JSON.stringify({src:BD.src,play:BD.play,fi:BD.fi}))}catch(e){}}
function snap(){BD.undo.push(JSON.stringify(BD.play));if(BD.undo.length>60)BD.undo.shift()}
function changed(){persistBoard();drawDyn()}
$('#undo').onclick=()=>{const u=BD.undo.pop();if(!u)return toast('Nada para anular');BD.play=JSON.parse(u);BD.fi=Math.min(BD.fi,BD.play.frames.length-1);renderFrames();renderInfo();changed()};

/* pointer */
function wpt(e){const w=$('#world');const p=svg.createSVGPoint();p.x=e.clientX;p.y=e.clientY;const q=p.matrixTransform(w.getScreenCTM().inverse());return [Math.round(q.x*100)/100,Math.round(q.y*100)/100]}
const clampP=p=>[Math.max(-1.2,Math.min(41.2,p[0])),Math.max(-1.2,Math.min(21.2,p[1]))];
svg.addEventListener('pointerdown',e=>{if(!BD.play)return;if(BD.playing)stop();const p=wpt(e);const fr=BD.play.frames[BD.fi];
  if(BD.tool==='erase'){const dr=e.target.closest('[data-dr]');if(dr){snap();fr.draw.splice(+dr.dataset.dr,1);changed();return}
    const tk=e.target.closest('.tok');if(tk&&tk.dataset.t!=='__ball'){const id=tk.dataset.t;if(STD.some(s=>s.id===id))return toast('As fichas base não se apagam: arrasta-as para fora se não precisares delas.');
      snap();BD.play.tokens=BD.play.tokens.filter(t=>t.id!==id);BD.play.frames.forEach(f=>{delete f.pos[id];if(f.o===id)f.o=ballAt(f,f.pos)});changed()}return}
  if(BD.tool==='move'){const tk=e.target.closest('.tok');if(!tk)return;snap();BD.drag={id:tk.dataset.t,moved:false,cx:e.clientX,cy:e.clientY};svg.setPointerCapture(e.pointerId);e.preventDefault();return}
  snap();BD.drag={draw:{k:BD.tool,col:BD.col,pts:BD.tool==='pen'?[p]:[p,p]}};fr.draw.push(BD.drag.draw);svg.setPointerCapture(e.pointerId);e.preventDefault()});
svg.addEventListener('pointermove',e=>{const dg=BD.drag;if(!dg)return;const p=clampP(wpt(e));const fr=BD.play.frames[BD.fi];
  if(dg.draw){if(dg.draw.k==='pen'){const l=dg.draw.pts[dg.draw.pts.length-1];if(Math.hypot(l[0]-p[0],l[1]-p[1])>.25)dg.draw.pts.push(p)}else dg.draw.pts[1]=p;drawDyn();return}
  if(!dg.moved&&Math.hypot(e.clientX-dg.cx,e.clientY-dg.cy)<6)return;dg.moved=true;if(dg.id==='__ball'){fr.o=p}else{fr.pos[dg.id]=p}drawDyn()});
function endDrag(){const dg=BD.drag;if(!dg)return;BD.drag=null;const fr=BD.play.frames[BD.fi];
  if(dg.draw){const pts=dg.draw.pts;const a=pts[0],b=pts[pts.length-1];if(dg.draw.k!=='pen'&&Math.hypot(b[0]-a[0],b[1]-a[1])<.6||dg.draw.k==='pen'&&pts.length<2){fr.draw.pop();BD.undo.pop()}}
  else if(!dg.moved){BD.undo.pop();const tk=BD.play.tokens.find(t=>t.id===dg.id);if(tk&&tk.t==='h')openPicker(tk,dg.cx,dg.cy)}
  else if(dg.id==='__ball'){let best=null,bd=1.4;BD.play.tokens.forEach(t=>{if(t.t==='cone')return;const q=fr.pos[t.id];if(!q)return;const dd=Math.hypot(q[0]-fr.o[0],q[1]-fr.o[1]);if(dd<bd){bd=dd;best=t.id}});if(best)fr.o=best}
  changed()}
svg.addEventListener('pointerup',endDrag);svg.addEventListener('pointercancel',endDrag);
$('#toolbar').addEventListener('click',e=>{const t=e.target.closest('[data-tool]');if(t){BD.tool=t.dataset.tool;$$('[data-tool]').forEach(b=>b.classList.toggle('on',b===t));return}
  const c=e.target.closest('[data-col]');if(c){BD.col=c.dataset.col;$$('[data-col]').forEach(b=>b.classList.toggle('on',b===c));if(['move','erase'].includes(BD.tool)){BD.tool='run';$$('[data-tool]').forEach(b=>b.classList.toggle('on',b.dataset.tool==='run'))}}});
function addTok(t,lb){snap();const id=uid('t');BD.play.tokens.push({id,t,lb:lb||''});const n=BD.play.tokens.filter(x=>x.t===t).length;const pos=[20+(n%5)*1.6-3,t==='a'?2:18];BD.play.frames.forEach(f=>f.pos[id]=pos.slice());if(t==='h')renderInfo();changed()}
$('#addHome').onclick=()=>addTok('h',String(BD.play.tokens.filter(x=>x.t==='h').length+1));
$('#addAway').onclick=()=>addTok('a','');
$('#addCone').onclick=()=>addTok('cone','');
$('#clearDraw').onclick=()=>{const fr=BD.play.frames[BD.fi];if(!fr.draw.length)return;snap();fr.draw=[];changed()};
$('#flip').onclick=()=>{BD.forceRot=!BD.rot;layout()};
$('#fs').onclick=()=>{const b=$('#board');const on=!b.classList.contains('focus');b.classList.toggle('focus',on);try{if(on&&b.requestFullscreen)b.requestFullscreen().catch(()=>{});else if(!on&&document.fullscreenElement)document.exitFullscreen().catch(()=>{})}catch(e){}setTimeout(layout,120)};
document.addEventListener('fullscreenchange',()=>{if(!document.fullscreenElement){$('#board').classList.remove('focus');setTimeout(layout,120)}});
$('#frames').addEventListener('click',e=>{const pb=BD.play;
  if(e.target.closest('#playB'))return BD.playing?stop():play();
  const f=e.target.closest('[data-f]');if(f){stop();BD.fi=+f.dataset.f;renderFrames();changed();return}
  if(e.target.closest('#addF')){stop();snap();const c=clone(pb.frames[BD.fi]);c.draw=[];c.c='';pb.frames.splice(BD.fi+1,0,c);BD.fi++;renderFrames();changed();toast('Passo adicionado: arrasta as fichas para a nova posição');return}
  if(e.target.closest('#delF')){if(pb.frames.length<2)return toast('A jogada precisa de pelo menos um passo');stop();snap();pb.frames.splice(BD.fi,1);BD.fi=Math.max(0,BD.fi-1);renderFrames();changed()}});
$('#frames').addEventListener('change',e=>{if(e.target.id==='speed')BD.speed=+e.target.value});
$('#capIn').addEventListener('input',e=>{BD.play.frames[BD.fi].c=e.target.value;changed()});
$('#autoArr').addEventListener('change',drawDyn);
$('#roster').addEventListener('change',e=>{const s=e.target.closest('select');if(!s)return;BD.play.roster[s.dataset.tk]=s.value;changed();renderInfo()});
['pName','pDesc','pPts'].forEach(id=>$('#'+id).addEventListener('input',()=>{BD.play.name=$('#pName').value;BD.play.desc=$('#pDesc').value;BD.play.pts=$('#pPts').value.split('\n').map(s=>s.trim()).filter(Boolean);$('#ptsView').innerHTML=BD.play.pts.map(x=>`<li>${esc(x)}</li>`).join('');persistBoard()}));
$('#pCat').addEventListener('change',e=>{BD.play.cat=e.target.value;persistBoard()});
let raf=null,last=0;
function play(){const pb=BD.play;if(pb.frames.length<2)return toast('Adiciona passos para animar');BD.playing=true;BD.t=BD.fi>=pb.frames.length-1?0:BD.fi;last=performance.now();renderFrames();
  const hold=.35;let acc=0;
  /* funciona a qualquer taxa de atualização do ecrã (60, 120, 144 Hz…): só "aterra" num passo quando o atravessa */
  const step=now=>{const dt=Math.max(0,Math.min(.05,(now-last)/1000))*(BD.speed||1);last=now;
    const frac=BD.t-Math.floor(BD.t);if(frac===0&&acc<hold){acc+=dt}else{acc=0;const prev=BD.t;let nt=Math.min(pb.frames.length-1,prev+dt/1.25);if(Math.floor(nt)>Math.floor(prev))nt=Math.floor(nt);BD.t=nt}
    if(BD.t>=pb.frames.length-1&&acc>=hold){BD.fi=pb.frames.length-1;stop();return}
    drawDyn();raf=requestAnimationFrame(step)};
  raf=requestAnimationFrame(step)}
function stop(){if(raf)cancelAnimationFrame(raf);raf=null;if(BD.playing){BD.playing=false;BD.fi=Math.min(BD.play.frames.length-1,Math.round(BD.t));renderFrames()}drawDyn()}
document.addEventListener('keydown',e=>{if(location.hash!=='#tatica'||/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)||$('#ov').classList.contains('on'))return;
  if((e.ctrlKey||e.metaKey)&&e.key==='z'){e.preventDefault();$('#undo').click()}
  else if(e.key===' '){e.preventDefault();BD.playing?stop():play()}
  else if(e.key==='ArrowRight'&&!BD.playing){BD.fi=Math.min(BD.play.frames.length-1,BD.fi+1);renderFrames();changed()}
  else if(e.key==='ArrowLeft'&&!BD.playing){BD.fi=Math.max(0,BD.fi-1);renderFrames();changed()}});
$('#savePlay').onclick=()=>{stop();const pb=BD.play;const name=$('#pName').value.trim()||'Jogada sem nome';
  const data={id:pb.preset||!pb.id?uid('j'):pb.id,name:pb.preset&&name===PRE.find(p=>p.id===BD.src)?.name?name+' (minha versão)':name,cat:'As minhas jogadas',desc:pb.desc,pts:pb.pts,tokens:pb.tokens,frames:pb.frames,roster:pb.roster,origCat:pb.cat};
  const i=S.plays.findIndex(p=>p.id===data.id);if(i>=0)S.plays[i]=data;else S.plays.push(data);
  BD.play=Object.assign(clone(data),{preset:false});BD.src=data.id;save();renderLib();renderInfo();persistBoard();toast('Jogada guardada em "As minhas jogadas"')};
$('#dupPlay').onclick=()=>{const pb=BD.play;const data=Object.assign(clone(pb),{id:uid('j'),name:pb.name+' (cópia)',cat:'As minhas jogadas',preset:false});delete data.preset;S.plays.push(data);loadPlay(data.id);save();toast('Cópia criada')};
$('#newPlay').onclick=()=>{loadPlay(null);$('#howto').open=true;toast('Quadro novo: posiciona as fichas e usa + Passo para criar o movimento.')};
$('#delPlay').onclick=e=>confirmBtn(e.target,()=>{S.plays=S.plays.filter(p=>p.id!==BD.play.id);save();loadPlay('x31base');toast('Jogada apagada')});
new ResizeObserver(()=>{if(!BD.play||BD.forceRot!==null)return;if(isRot()!==BD.rot)layout()}).observe($('#bwrap'));


/* tooltips */
{const tip=$('#tip');let cur=null;
 const show=el=>{const [n,d]=(el.dataset.tip||'').split('|');tip.innerHTML='<b>'+esc(n)+'</b>'+esc(d||'');tip.classList.add('on');const r=el.getBoundingClientRect(),tw=tip.offsetWidth,th=tip.offsetHeight;
   let x=Math.min(window.innerWidth-tw-8,Math.max(8,r.left+r.width/2-tw/2)),y=r.top-th-8;if(y<8)y=r.bottom+8;tip.style.left=x+'px';tip.style.top=y+'px';cur=el};
 const hide=()=>{tip.classList.remove('on');cur=null};
 document.addEventListener('mouseover',e=>{const el=e.target.closest('[data-tip]');if(el&&el!==cur)show(el);else if(!el&&cur)hide()});
 document.addEventListener('focusin',e=>{const el=e.target.closest('[data-tip]');if(el)show(el)});
 document.addEventListener('focusout',hide);document.addEventListener('pointerdown',e=>{if(e.pointerType!=='mouse')hide()});window.addEventListener('scroll',hide,true);}

function openPicker(tk,x,y){const pk=$('#picker');const cur=(tk.id in BD.play.roster)?BD.play.roster[tk.id]:(AUTO[tk.id]||'');
  const used=new Set(BD.play.tokens.filter(t=>t.t==='h'&&t.id!==tk.id).map(t=>(t.id in BD.play.roster)?BD.play.roster[t.id]:AUTO[t.id]).filter(Boolean));
  const list=SP().sort((a,b)=>(a.pos===ROLEPOS(tk.lb)?0:1)-(b.pos===ROLEPOS(tk.lb)?0:1)||a.name.localeCompare(b.name));
  pk.innerHTML=`<div class="pkh">Quem é esta ficha${tk.lb?' ('+esc(tk.lb)+')':''}?<button class="ib" id="pkX" aria-label="Fechar">×</button></div><div class="pkl">${list.map(p=>`<button data-p="${esc(p.id)}" class="${p.id===cur?'on':''}">${avatar(p)}<span><b>${esc(p.name)}${p.num?' #'+esc(p.num):''}</b><small>${esc(p.pos||'Sem posição')}${used.has(p.id)?' · já está no campo':''}</small></span></button>`).join('')}<button data-p="" class="${!cur?'on':''}"><span class="av" style="background:var(--panel2)">—</span><span><b>Sem jogadora</b><small>Mostra só a posição</small></span></button></div>`;
  pk.classList.add('on');const w=pk.offsetWidth,h=pk.offsetHeight;pk.style.left=Math.max(8,Math.min(window.innerWidth-w-8,x-w/2))+'px';pk.style.top=Math.max(8,Math.min(window.innerHeight-h-8,y+16))+'px';
  pk.onclick=e=>{if(e.target.closest('#pkX'))return closePicker();const b=e.target.closest('[data-p]');if(!b)return;snap();
    const v=b.dataset.p;if(v){BD.play.tokens.forEach(t=>{if(t.t==='h'&&t.id!==tk.id&&BD.play.roster[t.id]===v)BD.play.roster[t.id]=''})}
    BD.play.roster[tk.id]=v;closePicker();changed();renderInfo();toast(v?pl(v).name+' nesta ficha':'Ficha sem jogadora')}}
function closePicker(){$('#picker').classList.remove('on')}
document.addEventListener('pointerdown',e=>{const pk=$('#picker');if(pk.classList.contains('on')&&!e.target.closest('#picker')&&!e.target.closest('.tok'))closePicker()});
document.addEventListener('keydown',e=>{if(e.key==='Escape')closePicker()});

/* instalar como app */
let DESK=null;
async function appIcon(){const c=document.createElement('canvas');c.width=c.height=256;const x=c.getContext('2d');
  const g=x.createLinearGradient(0,0,256,256);g.addColorStop(0,'#0d2a78');g.addColorStop(1,'#061030');x.fillStyle=g;x.fillRect(0,0,256,256);
  x.fillStyle='#e2243a';x.fillRect(0,226,256,30);
  const src=LOGO||DEFLOGO;if(src){await new Promise(r=>{const im=new Image();im.onload=()=>{const s=Math.min(190/im.width,190/im.height);x.drawImage(im,(256-im.width*s)/2,(226-im.height*s)/2+4,im.width*s,im.height*s);r()};im.onerror=r;im.src=src})}
  return c.toDataURL('image/png')}
async function initDesktop(){try{DESK=window.claude&&window.claude.use?await window.claude.use('desktop'):null}catch(e){DESK=null}
  const btn=$('#installBtn');
  if(DESK&&DESK.app&&DESK.app.dock){btn.style.display='none';const t=setInterval(async()=>{if(DEFLOGO||LOGO){clearInterval(t);try{DESK.app.dock.setIcon(await appIcon())}catch(e){}}},500);return}
  let st='unavailable';try{st=DESK&&DESK.install?await DESK.install.state():'unavailable'}catch(e){}
  if(st==='installed'){btn.textContent='App instalada';btn.dataset.tip='App instalada|Este computador já tem a app. Abre-a pelo ícone FC Rebordões.'}
  btn.dataset.state=st}
$('#installBtn').addEventListener('click',async()=>{const st=$('#installBtn').dataset.state;
  if(st==='available'&&DESK&&DESK.install){try{const r=await DESK.install.request();if(r==='installed')toast('A instalar a app FC Rebordões…');else if(r==='cancelled')toast('Instalação cancelada.');else toast('Não foi possível instalar aqui.')}catch(e){toast('Não foi possível instalar: '+e.message)}return}
  openM(`<h3>Instalar a app</h3>
  <div class="h3" style="margin-top:4px">No computador</div><p class="muted" style="margin-top:0">Abre esta página na app Claude para computador e carrega outra vez em <b>Instalar app</b> (ou, no menu do artefacto, em <b>Install as app</b>). Fica com janela e ícone próprios.</p>
  <div class="h3">No iPhone</div><p class="muted" style="margin-top:0">Abre o link da app no Safari, carrega em <b>Partilhar</b> e depois em <b>Adicionar ao ecrã principal</b>.</p>
  <div class="h3">No Android</div><p class="muted" style="margin-top:0">Abre o link no Chrome, carrega no menu <b>⋮</b> e depois em <b>Adicionar ao ecrã principal</b>.</p>
  <p class="note">Em todos os casos os dados são os mesmos: o que gravas num aparelho aparece nos outros.</p>
  <div class="mact"><button class="btn red" id="iOk">Percebi</button></div>`);$('#iOk').onclick=closeM});
/* ================= IMPORTAR DO COPA FÁCIL =================
   A página do Copa Fácil, aberta noutro separador, abre a app com ?importar=copafacil e envia os dados por postMessage.
   Só se aceitam mensagens dessa origem, só para quem pode editar, e tudo é limpo antes de entrar. Nada é gravado sem carregar em "Importar". */
const IMP_ORIGIN='https://copafacil.com';
const IMPQ=(()=>{try{return new URLSearchParams(location.search).get('importar')==='copafacil'}catch(e){return false}})();
const okImg=v=>typeof v==='string'&&v.length<400000&&/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(v);
function cleanImport(d){if(!d||typeof d!=='object'||d.kind!=='fcr-import')return null;
  const sea=SEAID.test(String(d.season))?String(d.season):null;if(!sea)return null;
  const n0=v=>Math.max(0,Math.min(999,Math.round(+v)||0));
  const players=(Array.isArray(d.players)?d.players:[]).slice(0,60).map(p=>({name:cStr(p&&p.name,60).trim(),gk:!!(p&&p.gk),photo:p&&okImg(p.photo)?p.photo:'',st:{j:n0(p&&p.j),g:n0(p&&p.g),a:n0(p&&p.a),am:n0(p&&p.am),vm:n0(p&&p.vm),f:n0(p&&p.f)}})).filter(p=>p.name);
  const names=new Set(players.map(p=>p.name));
  const DT=/^\d{4}-\d{2}-\d{2}$/,TM=/^\d{2}:\d{2}$/;
  const games=(Array.isArray(d.games)?d.games:[]).slice(0,80).map(g=>g&&typeof g==='object'?{date:DT.test(g.date)?g.date:'',time:TM.test(g.time)?g.time:'',opp:cStr(g.opp,60).trim(),venue:cStr(g.venue,80).trim(),where:['Casa','Fora','Neutro'].includes(g.where)?g.where:'',gf:n0(g.gf),ga:n0(g.ga),note:cStr(g.note,120),round:cStr(g.round,60).trim(),
    squad:[...new Set((Array.isArray(g.squad)?g.squad:[]).map(x=>cStr(x,60)).filter(x=>names.has(x)))],
    events:(Array.isArray(g.events)?g.events:[]).slice(0,80).filter(e=>e&&EVT[e.t]&&names.has(e.p)).map(e=>({t:e.t,p:cStr(e.p,60),m:''}))}:null).filter(g=>g&&g.date&&g.opp);
  const logos={};if(d.logos&&typeof d.logos==='object')Object.keys(d.logos).slice(0,40).forEach(k=>{if(okImg(d.logos[k]))logos[cStr(k,60)]=d.logos[k]});
  return {season:sea,comp:cStr(d.comp,60).trim(),source:cStr(d.source,120),players,games,logos}}
/* palpite: mesmo nome, ou todas as palavras do nome da app estão no nome do Copa Fácil ("Salgado" -> "Sara Salgado"); se dois nomes apontam para a mesma jogadora, não se adivinha */
function impGuess(players){const c=players.map(a=>{const n=norm(a.name),w=n.split(/\s+/);
    const ex=S.players.filter(p=>norm(p.name)===n);if(ex.length===1)return ex[0].id;
    const m=S.players.filter(p=>{const q=norm(p.name).split(/\s+/).filter(Boolean);return q.length&&q.every(x=>w.includes(x))});return m.length===1?m[0].id:''});
  return c.map((id,i)=>id&&c.filter(x=>x===id).length>1&&norm(S.players.find(p=>p.id===id).name)!==norm(players[i].name)?'':id)}
function impModal(d){$('#md').onclick=null;const guess=impGuess(d.players);
  const opts=sel=>'<option value="">+ Nova jogadora</option>'+S.players.slice().sort((a,b)=>a.name.localeCompare(b.name)).map(p=>`<option value="${esc(p.id)}" ${p.id===sel?'selected':''}>${esc(p.name)}</option>`).join('');
  const gl=d.games.reduce((s,g)=>s+g.gf,0),ev=d.games.reduce((s,g)=>s+g.events.filter(e=>e.t==='golo').length,0);
  openM(`<h3>Importar do Copa Fácil</h3>
  <p class="muted" style="margin-top:0">Época ${seaLabel(d.season)}${d.comp?' · '+esc(d.comp):''} · ${d.players.length} atletas · ${d.games.length} jogos${Object.keys(d.logos).length?' · '+Object.keys(d.logos).length+' emblemas':''}</p>
  <div class="h3">Quem é quem na app?</div>
  <div id="impP" style="display:grid;gap:8px">${d.players.map((a,i)=>`<div class="mini" style="gap:10px"><span class="av">${a.photo?`<img src="${a.photo}" alt="">`:esc(ini(a.name))}</span><span class="n">${esc(a.name)}<br><span class="muted" style="font-size:12px;font-weight:600">${a.st.j} jogos · ${a.st.g} golos${a.gk?' · Guarda-redes':''}</span></span><select data-i="${i}" style="max-width:46%">${opts(guess[i])}</select></div>`).join('')}</div>
  <label style="display:flex;gap:8px;align-items:center;margin-top:12px"><input type="checkbox" id="impPh"> Usar as fotos do Copa Fácil também nas jogadoras que já têm foto</label>
  <p class="note">Os jogos ficam na época ${seaLabel(d.season)} com o resultado, quem esteve presente e quem marcou. Um jogo que já exista no mesmo dia contra a mesma equipa é atualizado, não duplicado.${gl>ev?` ${gl-ev} ${gl-ev===1?'golo não tem':'golos não têm'} marcadora no Copa Fácil e ${gl-ev===1?'fica':'ficam'} sem marcadora.`:''}</p>
  <div class="mact"><button class="btn red" id="impGo">Importar</button><button class="btn ghost" id="impX">Cancelar</button></div>`);
  $('#impX').onclick=()=>{closeM();impDone()};
  $('#impGo').onclick=()=>{if(isRO()){roBlock();return}
    const map={};$$('#impP select').forEach(s=>{map[d.players[+s.dataset.i].name]=s.value});
    const used=Object.values(map).filter(Boolean);if(new Set(used).size!==used.length){toast('Há duas atletas associadas à mesma jogadora da app. Corrige antes de importar.');return}
    try{impApply(d,map,$('#impPh').checked)}catch(err){toast('Erro ao importar: '+err.message)}}}
function impApply(d,map,replacePh){const sea=d.season;
  if(!S.seasons.some(x=>x.id===sea))S.seasons.push({id:sea,comp:d.comp});
  const so=S.seasons.find(x=>x.id===sea);if(!so.comp&&d.comp)so.comp=d.comp;S.seasons.sort((a,b)=>b.id.localeCompare(a.id));
  const pid={};let novas=0,fotos=0;
  d.players.forEach(a=>{let p=map[a.name]&&pl(map[a.name]);
    if(!p){p={id:uid('p'),name:a.name,num:'',pos:a.gk?'Guarda-redes':'',status:'',from:'',capS:{},notes:'',sea:[sea]};S.players.push(p);novas++}
    if(!Array.isArray(p.sea))p.sea=[];if(!p.sea.includes(sea))p.sea.push(sea);
    if(a.gk&&!p.pos)p.pos='Guarda-redes';
    pid[a.name]=p.id;
    if(a.photo&&(replacePh||!ph(p.id))){savePhoto(p.id,a.photo);fotos++}});
  Object.keys(d.logos).forEach(n=>{const k=tkey(n);if(PH[k]!==d.logos[n])savePhoto(k,d.logos[n])});
  let novos=0,atual=0;
  d.games.forEach(g=>{const ex=S.games.find(x=>x.date===g.date&&gSeaOf(x)===sea&&(x.src==='copafacil'||norm(x.opp)===norm(g.opp)));
    const o={id:ex?ex.id:uid('g'),date:g.date,time:g.time,opp:g.opp,venue:g.venue,comp:(ex&&ex.comp)||so.comp||d.comp,where:g.where,status:'done',gf:g.gf,ga:g.ga,
      events:g.events.map(e=>({t:e.t,p:pid[e.p],m:''})).filter(e=>e.p),squad:g.squad.map(n=>pid[n]).filter(Boolean),src:'copafacil'};
    if(isSub(sea))o.sea=sea;
    if(g.note)o.note=g.note;
    if(g.round){o.round=g.round;if(ex&&ex.note&&!g.note)delete ex.note}
    if(ex){Object.assign(ex,o);atual++}else{S.games.push(o);novos++}});
  save(true);closeM();goSeason(sea);renderAll();impDone();
  toast(`Época ${seaLabel(sea)}: ${novos} jogos novos, ${atual} atualizados, ${novas} jogadoras novas, ${fotos} fotos`)}
function impDone(){try{history.replaceState(null,'',location.pathname+location.hash)}catch(e){}}
if(IMPQ){let got=false;
  window.addEventListener('message',e=>{if(e.origin!==IMP_ORIGIN||got)return;const d=cleanImport(e.data);if(!d)return;
    const go=()=>{if(!loaded||!ROLE&&useAuth())return setTimeout(go,500);if(isRO()){toast('Só a equipa técnica pode importar dados.');return}got=true;impModal(d)};go()});
  const ping=setInterval(()=>{if(got){clearInterval(ping);return}if(loaded&&window.opener)try{window.opener.postMessage({kind:'fcr-ready'},IMP_ORIGIN)}catch(e){}},1000);
  setTimeout(()=>clearInterval(ping),300000)}

/* ================= ROUTER ================= */
const VIEWS=['inicio','plantel','jogos','estatisticas','tatica'];
/* ================= DISPONIBILIDADE · PRESENÇAS · NOTIFICAÇÕES ================= */
/* As respostas ficam numa tabela própria (disponibilidade) para cada jogadora poder responder por si,
   sem poder mexer no resto. As regras estão no supabase-novidades.sql. */
const VAPID_PUB='BBcYXRk1mH4zVaKCLV2wCknsCKbqexJIqSJ8cWo-GrdruzNXV-HlClA9TE6rJ_5fj3JSKIm9PrsdY6EkHJKSLuU';
const DSPL={vou:'Vou',nao:'Não vou',talvez:'Talvez'},DSPI={vou:'✓',nao:'✗',talvez:'?'};
let DISP={},DISPOK=false,ME=null,dispBusy=false;
const isEditor=()=>!useAuth()||ROLE==='admin'||ROLE==='tecnica';
const SAFEEV=/^[A-Za-z0-9_-]{1,60}$/;
/* ao tocar numa notificação (…/?votar=<id>#jogos) abre a votação desse jogo ou treino */
(()=>{let v=null;try{v=new URLSearchParams(location.search).get('votar')}catch(e){}if(!v||!SAFEEV.test(v))return;
  try{history.replaceState(null,'',location.pathname+'#jogos')}catch(e){}let n=0;
  const go=()=>{if(++n>60)return;if(!loaded||!DISPOK||!findEv(v))return setTimeout(go,500);if(location.hash!=='#jogos')location.hash='#jogos';setTimeout(()=>dispModal(v),150)};go()})();
const addDays=(k,n)=>{const d=pd(k);d.setDate(d.getDate()+n);return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')};
/* próximos jogos e treinos (todas as competições), nas próximas 3 semanas */
function dispEvents(days){const lim=addDays(TODAY,days||21);
  return [...S.games.filter(g=>g.status!=='done'&&g.date&&g.date>=TODAY&&g.date<=lim).map(g=>({id:g.id,k:'g',date:g.date,time:g.time||'',g})),
    ...S.agenda.filter(e=>e.date>=TODAY&&e.date<=lim).map(e=>({id:e.id,k:'e',date:e.date,time:e.time||'',e}))]
    .filter(x=>SAFEEV.test(x.id)).sort((a,b)=>(a.date+a.time).localeCompare(b.date+b.time))}
const evSea=x=>x.k==='g'?gSeaOf(x.g):seasonOf(x.date);
const evPlayers=x=>S.players.filter(p=>!isStaff(p)&&inPlantel(p,evSea(x)));
const evStaff=x=>S.players.filter(p=>isStaff(p)&&inPlantel(p,evSea(x)));
const evLabel=x=>x.k==='g'?(away(x.g)?esc(x.g.opp)+' vs FC Rebordões':'FC Rebordões vs '+esc(x.g.opp)):esc(x.e.title||x.e.type||'Evento');
const evWhen=x=>{const d=pd(x.date);return `${x.k==='g'?'Jogo':esc(x.e.type||'Evento')} · ${DIA[d.getDay()]}, ${d.getDate()} ${MES[d.getMonth()]}${x.time?' · '+esc(x.time):''}`};
async function loadMe(){if(!useAuth()||!AUTH||!AUTH.user||!ROLE)return;
  try{const r=await rest('/members?select=jogadora&user_id=eq.'+encodeURIComponent(AUTH.user.id));ME=(r&&r[0]&&r[0].jogadora)||null;DISPOK=true}catch(e){DISPOK=false}}
async function loadDisp(){if(!useAuth()||!AUTH||!ROLE||dispBusy)return;dispBusy=true;
  try{if(!DISPOK)await loadMe();if(!DISPOK)return;
    const ids=[...new Set(dispEvents(45).map(x=>x.id).concat(S.games.filter(g=>g.date&&g.date>=addDays(TODAY,-30)).map(g=>g.id),S.agenda.filter(e=>e.date>=addDays(TODAY,-30)).map(e=>e.id)))].filter(i=>SAFEEV.test(i)).slice(0,150);
    const D={};if(ids.length){const r=await rest('/disponibilidade?select=evento,jogadora,resposta&evento=in.('+ids.join(',')+')');(r||[]).forEach(o=>{(D[o.evento]=D[o.evento]||{})[o.jogadora]=o.resposta})}
    DISP=D;if(location.hash===''||location.hash==='#inicio')renderHome();if(location.hash==='#jogos')renderGames()}
  catch(e){if(e.status===404||/disponibilidade|does not exist|schema cache/i.test(e.message||''))DISPOK=false}
  finally{dispBusy=false}}
async function setDisp(ev,pid,resp){if(!DISPOK)return;if(!isEditor()&&pid!==ME)return;
  const old=(DISP[ev]||{})[pid];
  /* voltar a tocar na opção já escolhida tira a resposta */
  if(old===resp){delete DISP[ev][pid];refreshDisp();
    try{await rest('/disponibilidade?evento=eq.'+encodeURIComponent(ev)+'&jogadora=eq.'+encodeURIComponent(pid),{method:'DELETE',headers:{Prefer:'return=minimal'}});toast('Resposta retirada.')}
    catch(e){DISP[ev][pid]=old;refreshDisp();toast(e.offline?'Sem ligação: a resposta não foi retirada.':'Não foi possível retirar a resposta.')}
    return}
  (DISP[ev]=DISP[ev]||{})[pid]=resp;refreshDisp();
  try{await rest('/disponibilidade',{method:'POST',headers:{Prefer:'resolution=merge-duplicates,return=minimal'},body:JSON.stringify({evento:ev,jogadora:pid,resposta:resp})});toast('Resposta guardada: '+DSPL[resp])}
  catch(e){if(old)DISP[ev][pid]=old;else delete DISP[ev][pid];refreshDisp();toast(e.offline?'Sem ligação: a resposta não foi guardada.':'Não foi possível guardar a resposta.')}}
function refreshDisp(){if(loaded){renderHome();if(location.hash==='#jogos')renderGames()}
  $$('#md [data-dspw]').forEach(w=>{w.outerHTML=dispBtns(w.dataset.dspw,w.dataset.p)});$$('#md [data-dsps]').forEach(w=>{const x=findEv(w.dataset.dsps);if(x)w.innerHTML=dispSummary(x)});
  $$('#md [data-dspt]').forEach(t=>{const [ev,p]=t.dataset.dspt.split('|');t.outerHTML=dispTag(ev,p)})}
function findEv(id){const g=S.games.find(x=>x.id===id);if(g)return {id,k:'g',date:g.date,time:g.time||'',g};const e=S.agenda.find(x=>x.id===id);return e?{id,k:'e',date:e.date,time:e.time||'',e}:null}
/* só Vou / Não vou: respostas antigas 'talvez' contam como sem resposta */
const dkey=v=>v==='vou'||v==='nao'?v:'sem';
function dispCount(x){const r=DISP[x.id]||{},c={vou:0,nao:0,sem:0};evPlayers(x).concat(evStaff(x)).forEach(p=>{c[dkey(r[p.id])]++});return c}
const dispSummary=x=>{const c=dispCount(x);return `<span class="dsc vou">${DSPI.vou} ${c.vou} ${c.vou===1?'vai':'vão'}</span><span class="dsc nao">${DSPI.nao} ${c.nao} não</span><span class="dsc sem">${c.sem} sem resposta</span>`};
const dispBtns=(ev,pid)=>{const cur=(DISP[ev]||{})[pid];return `<span class="dspb" data-dspw="${esc(ev)}" data-p="${esc(pid)}">${['vou','nao'].map(r=>`<button type="button" class="${r}${cur===r?' on':''}" data-dsp="${esc(ev)}|${esc(pid)}|${r}" aria-pressed="${cur===r}">${DSPL[r]}</button>`).join('')}</span>`};
const dispTag=(ev,pid)=>{if(!DISPOK)return '';const r=(DISP[ev]||{})[pid];return `<span class="dspt ${r||'sem'}" data-dspt="${esc(ev)}|${esc(pid)}" title="${r?DSPL[r]:'Sem resposta'}">${r?DSPI[r]:'·'}</span>`};
/* cartão no Início: a jogadora responde; a equipa técnica vê a contagem */
/* disponibilidade discreta no cartão do próximo jogo: "Vais?" + contagem (equipa técnica) + botão para a lista completa */
function dispHud(nx){if(!useAuth()||!DISPOK)return '';const evs=dispEvents(21);const mine=ME&&pl(ME);
  const pend=mine?evs.filter(x=>!(DISP[x.id]||{})[ME]).length:0;let h='';
  if(nx&&mine)h+=`${dispBtns(nx.id,ME)}`;
  const fx=nx&&findEv(nx.id);if(fx&&isEditor()){const c=dispCount(fx);h+=`<button type="button" class="dhs" data-dspev="${esc(nx.id)}" title="Ver quem vai"><b class="vou">✓ ${c.vou}</b><b class="nao">✕ ${c.nao}</b><span>${c.sem} sem resposta</span></button>`}
  if(evs.length||mine)h+=`<button type="button" class="dhm" id="dispAll">${pend?`Disponibilidade · <b>${pend}</b> por responder`:'Disponibilidade'}</button>`;
  return h?`<div class="dhud">${h}</div>`:''}
function dispAllModal(){$('#md').onclick=null;openM(`<h3>Disponibilidade</h3><p class="muted" style="margin-top:-6px">Jogos e treinos das próximas 3 semanas.</p>${dispCard()||'<p class="muted">Não há nada marcado.</p>'}<div class="mact"><span class="sp"></span><button class="btn ghost" id="daX">Fechar</button></div>`,true);$('#daX').onclick=closeM}
function dispCard(){if(!useAuth()||!DISPOK)return '';const evs=dispEvents(21).slice(0,6);
  const push=pushOK()&&typeof Notification!=='undefined'&&Notification.permission==='default'?`<button class="btn sm ghost" id="pushHome" style="margin-top:10px">🔔 Ativar notificações</button>`:
    (isIOS()&&!standalone()?'<p class="note" style="margin:10px 0 0">Para receberes notificações no iPhone, instala a app no ecrã principal.</p>':'');
  /* quem tem a conta ligada à sua ficha (atleta ou equipa técnica) responde por si; a equipa técnica vê também a contagem */
  let mine='';if(ME&&pl(ME)){const p=pl(ME);
    mine=`<div class="card dspcard"><div class="h3">A tua disponibilidade <span class="muted" style="font-weight:600;font-size:13px">· ${esc(p.name)}</span></div>
    ${evs.map(x=>`<div class="dsprow"><div class="dspi"><b>${evLabel(x)}</b><small>${evWhen(x)}</small></div>${dispBtns(x.id,ME)}</div>`).join('')||'<p class="muted" style="margin:0">Não há jogos nem treinos marcados nas próximas 3 semanas.</p>'}${isEditor()?'':push}</div>`;
    if(!isEditor())return mine}
  if(ROLE==='jogadora')return `<div class="card dspcard"><div class="h3">A tua disponibilidade</div><p class="muted" style="margin:0">A tua conta ainda não está ligada a uma jogadora do plantel. Pede ao administrador para a ligar em «A minha conta → Gerir contas».</p>${push}</div>`;
  if(!isEditor()||!evs.length)return mine+(push?`<div class="card dspcard">${push}</div>`:'');
  return mine+`<div class="card dspcard"><div class="h3">Disponibilidade das jogadoras</div>
    ${evs.map(x=>`<button type="button" class="dsprow dspev" data-dspev="${esc(x.id)}"><div class="dspi"><b>${evLabel(x)}</b><small>${evWhen(x)}</small></div><span class="dsum" data-dsps="${esc(x.id)}">${dispSummary(x)}</span></button>`).join('')}${push}</div>`}
/* lista completa de um jogo ou treino (equipa técnica pode responder por uma jogadora) */
function dispModal(id){const x=findEv(id);if(!x)return;$('#md').onclick=null;const ps=evPlayers(x).sort((a,b)=>String(a.name).localeCompare(String(b.name)));const r=DISP[id]||{};
  const grp=k=>ps.filter(p=>dkey(r[p.id])===k);
  openM(`<h3>${evLabel(x)}</h3><p class="muted" style="margin-top:-6px">${evWhen(x)}</p>${ME&&evPlayers(x).concat(evStaff(x)).some(p=>p.id===ME)?`<div class="vst" style="justify-content:flex-start;margin:4px 0 12px">${dispBtns(id,ME)}</div>`:''}<div class="dsum" data-dsps="${esc(id)}" style="margin-bottom:10px">${dispSummary(x)}</div>
    ${['vou','nao','sem'].map(k=>{const l=grp(k);return l.length?`<div class="h3" style="margin-top:12px">${k==='sem'?'Sem resposta':DSPL[k]} (${l.length})</div>${l.map(p=>`<div class="dsprow">${avatar(p)}<div class="dspi"><b>${esc(p.name)}</b></div>${isEditor()?dispBtns(id,p.id):''}</div>`).join('')}`:''}).join('')}
    ${(()=>{const st=evStaff(x).sort((a,b)=>STAFF.indexOf(a.role)-STAFF.indexOf(b.role));return st.length?`<div class="h3" style="margin-top:16px">Equipa técnica</div>${st.map(p=>`<div class="dsprow">${avatar(p)}<div class="dspi"><b>${esc(p.name)}</b><small>${esc(p.role)} · ${dkey(r[p.id])!=='sem'?DSPL[r[p.id]]:'sem resposta'}</small></div>${isEditor()?dispBtns(id,p.id):''}</div>`).join('')}`:''})()}
    <div class="mact">${isRO()?'':x.k==='g'?`<button class="btn" id="dmGame">Abrir jogo</button>`:`<button class="btn" id="dmGame">Abrir ${x.e.type==='Treino'?'treino':'evento'}</button>`}<span class="sp"></span><button class="btn ghost" id="dmX">Fechar</button></div>`,true);
  $('#dmX').onclick=closeM;if($('#dmGame'))$('#dmGame').onclick=()=>x.k==='g'?gameModal(id):eventModal(id)}
document.addEventListener('click',e=>{const rg=e.target.closest('[data-resg]');if(rg){e.preventDefault();gameModal(rg.dataset.resg);if($('#gSt'))$('#gSt').value='done';if($('#gGf'))setTimeout(()=>{$('#gGf').scrollIntoView({block:'center'});$('#gGf').focus()},50);return}
  const b=e.target.closest('[data-dsp]');if(b){e.preventDefault();e.stopPropagation();const [ev,p,r]=b.dataset.dsp.split('|');setDisp(ev,p,r);return}
  if(e.target.closest('#dispAll')){e.preventDefault();dispAllModal();return}
  const v=e.target.closest('[data-dspev]');if(v){dispModal(v.dataset.dspev);return}
  if(e.target.closest('#pushHome'))pushOn().then(()=>{renderHome();if($('#md .dspcard'))dispAllModal()})},true);
/* atualiza as respostas: ao entrar, ao voltar à app e de minuto a minuto */
(function dispLoop(){const go=()=>{if(loaded&&ROLE)loadDisp()};setTimeout(function w(){if(loaded&&ROLE){go();setInterval(()=>{if(document.visibilityState==='visible')go()},60000)}else setTimeout(w,700)},700);
  document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')go()})})();

/* presenças nos treinos: % de treinos (com presenças marcadas) a que cada jogadora foi */
function attend(){const sea=seaBase(selSea());const tr=S.agenda.filter(e=>e.type==='Treino'&&Array.isArray(e.pres)&&e.date<=TODAY&&seasonOf(e.date)===sea);
  const A={};SP().forEach(p=>{A[p.id]={p:0,n:0}});tr.forEach(e=>SP().forEach(p=>{A[p.id].n++;if(e.pres.includes(p.id))A[p.id].p++}));return {A,n:tr.length}}
/* parte extra da janela de um evento: disponibilidade, presenças e aviso */
function evExtra(e,id){if(e.type!=='Treino'&&!id)return isEditor()&&useAuth()?'<p class="note" style="margin-top:10px">🔔 Toda a equipa recebe uma notificação deste evento.</p>':'';
  let h='';const x=id?findEv(id):null;
  if(isEditor()&&e.type==='Treino'&&e.date<=TODAY){const ps=S.players.filter(p=>!isStaff(p)&&inPlantel(p,seasonOf(e.date))).sort((a,b)=>String(a.name).localeCompare(String(b.name)));const pr=Array.isArray(e.pres)?e.pres:[];
    h+=`<div class="h3" style="margin-top:14px">Presenças <button type="button" class="btn sm ghost" id="ePresAll">Todas</button>${DISPOK&&id?' <button type="button" class="btn sm ghost" id="ePresVou">Quem disse «Vou»</button>':''}</div>
    <div class="chk" id="ePres">${ps.map(p=>`<label><input type="checkbox" value="${esc(p.id)}" ${pr.includes(p.id)?'checked':''}>${esc(p.name)}</label>`).join('')}</div>
    <p class="note" style="margin-top:6px">${Array.isArray(e.pres)?`Marcadas ${pr.length} presenças.`:'Ainda sem presenças marcadas neste treino.'} Contam para a assiduidade nas Estatísticas.</p>`}
  return h}
function evExtraWire(id){if($('#ePresAll'))$('#ePresAll').onclick=()=>{const cb=$$('#ePres input');const all=cb.every(c=>c.checked);cb.forEach(c=>c.checked=!all)};
  if($('#ePresVou'))$('#ePresVou').onclick=()=>{const r=DISP[id]||{};$$('#ePres input').forEach(c=>c.checked=r[c.value]==='vou')}}
/* depois de gravar: presenças e notificação */
function evExtraSave(e,e0,id){if($('#ePres')){const pr=$$('#ePres input:checked').map(c=>c.value);if(pr.length||Array.isArray(e0.pres))e.pres=pr;else delete e.pres}
  /* notificação para toda a gente: evento novo, mudança de dia/hora/local, sempre que ainda não passou */
  if(!isEditor()||!useAuth()||!e.date||e.date<TODAY)return null;
  const d=pd(e.date),when=`${DIA[d.getDay()]}, ${d.getDate()} ${MES[d.getMonth()]}${e.time?' · '+e.time+(e.end?'–'+e.end:''):''}${e.place?' · '+e.place:''}`;
  const nome=e.type==='Treino'?'Treino':(e.title||e.type);
  const vt={votar:e.id};
  if(!id)return Object.assign({titulo:(e.type==='Treino'?'Novo treino marcado: vais?':'Novo evento: '+nome+' · vais?'),corpo:when,vista:'#jogos',tag:'ev-'+e.id},vt);
  const mud=e.date!==e0.date||e.time!==e0.time||e.end!==e0.end||e.place!==e0.place||e.type!==e0.type||e.title!==e0.title;
  return mud?Object.assign({titulo:nome+' alterado',corpo:'Agora: '+when,vista:'#jogos',tag:'ev-'+e.id},vt):null}
/* parte extra da janela de um jogo: disponibilidade, convocatória e cartaz */
function gameExtra(g,id){if(!id)return '';let h='<div class="gx">';
  if(hasPoster(g))h+=`<button type="button" class="btn sm" id="gPk">${g.status==='done'?'Resultado e cartaz para o Instagram':'Cartaz para o Instagram'}</button>`;
  return h+'</div>'}
function convExtra(g,id){if(!id||!isEditor()||!useAuth()||g.status==='done')return '';
  return `<div style="margin-top:8px"><button type="button" class="btn sm red" id="gPub">${g.convPub?'Publicar outra vez e avisar':'Publicar convocatória e avisar as jogadoras'}</button>${g.convPub?` <span class="muted" style="font-size:12.5px">Publicada a ${esc(fmtDT(g.convPub))}</span>`:''}</div>`}
function convNotify(g){const d=pd(g.date);const names=g.squad.map(pl).filter(Boolean).map(p=>nm1(p)).sort((a,b)=>a.localeCompare(b));
  notify({titulo:'Convocatória: '+(away(g)?g.opp+' vs FC Rebordões':'FC Rebordões vs '+g.opp),corpo:(d?`${DIA[d.getDay()]}, ${d.getDate()} ${MES[d.getMonth()]}${g.time?' · '+g.time:''}${g.venue?' · '+g.venue:''}. `:'')+(names.length?'Convocadas: '+names.join(', '):''),vista:'#jogos',tag:'conv-'+g.id})}

/* ---- notificações (Web Push) ---- */
const pushOK=()=>!inClaude()&&location.protocol==='https:'&&'serviceWorker' in navigator&&'PushManager' in window&&'Notification' in window;
const standalone=()=>{try{return matchMedia('(display-mode: standalone)').matches||navigator.standalone===true}catch(e){return false}};
const isIOS=()=>/iphone|ipad|ipod/i.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
const b64u=s=>{const p='='.repeat((4-s.length%4)%4),b=atob((s+p).replace(/-/g,'+').replace(/_/g,'/'));return Uint8Array.from(b,c=>c.charCodeAt(0))};
async function pushSub(){if(!pushOK())return null;const reg=await navigator.serviceWorker.ready;return reg.pushManager.getSubscription()}
async function pushOn(){if(!pushOK()){toast(isIOS()&&!standalone()?'No iPhone, instala primeiro a app no ecrã principal e abre-a por lá.':'Este browser não deixa receber notificações.');return false}
  try{const p=await Notification.requestPermission();if(p!=='granted'){toast('As notificações ficaram bloqueadas. Podes ligá-las nas definições do telemóvel.');return false}
    const reg=await navigator.serviceWorker.ready;let s=await reg.pushManager.getSubscription();if(!s)s=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:b64u(VAPID_PUB)});
    const j=s.toJSON();await rest('/push_subs',{method:'POST',headers:{Prefer:'resolution=merge-duplicates,return=minimal'},body:JSON.stringify({endpoint:j.endpoint,sub:j})});
    toast('Notificações ligadas neste telemóvel.');return true}
  catch(e){toast('Não foi possível ligar as notificações'+(e&&e.status===404?' (falta correr o supabase-novidades.sql).':'.'));return false}}
async function pushOff(quiet){try{const s=await pushSub();if(s){try{await rest('/push_subs?endpoint=eq.'+encodeURIComponent(s.endpoint),{method:'DELETE'})}catch(e){}await s.unsubscribe()}if(!quiet)toast('Notificações desligadas neste telemóvel.')}catch(e){}}
/* jogo novo ou mudado de dia/hora/local/adversário: notificação para toda a gente (abre a votação) */
function gameNotify(g,old){if(!useAuth()||!isEditor()||g.status==='done'||!g.date||g.date<TODAY)return;
  if(old&&old.date===g.date&&old.time===g.time&&old.venue===g.venue&&old.opp===g.opp&&old.where===g.where)return;
  const d=pd(g.date),vs=away(g)?g.opp+' vs FC Rebordões':'FC Rebordões vs '+g.opp;
  notify({titulo:(old?'Jogo alterado: ':'Novo jogo: ')+vs,corpo:`${old?'Agora: ':''}${DIA[d.getDay()]}, ${d.getDate()} ${MES[d.getMonth()]}${g.time?' · '+g.time:''}${g.venue?' · '+g.venue:''} — vais?`,vista:'#jogos',votar:g.id,tag:'jogo-'+g.id})}
async function notify(p){if(!useAuth()||!AUTH)return;
  try{const tok=await authToken();const r=await fetch(API('/functions/v1/notificar'),{method:'POST',headers:{apikey:SUPA.key,Authorization:'Bearer '+tok,'Content-Type':'application/json'},body:JSON.stringify(p)});
    let j=null;try{j=await r.json()}catch(e){}
    if(r.ok&&j)setTimeout(()=>toast(j.total?`Aviso enviado para ${j.enviados} ${j.enviados===1?'telemóvel':'telemóveis'}.`:'Aviso pronto, mas ainda ninguém ativou as notificações.'),1600);
    else setTimeout(()=>toast('Não foi possível enviar o aviso'+(r.status===404?': falta instalar a função «notificar» no Supabase.':'.')),1600)}
  catch(e){setTimeout(()=>toast('Não foi possível enviar o aviso (sem ligação).'),1600)}}
/* quem não tem as notificações ligadas: janela a pedir para ativar, sempre que abre a app (uma vez por abertura) */
let pushAsked=false;
async function pushPrompt(){if(pushAsked||inClaude()||!useAuth()||!AUTH||!ROLE)return;
  try{if(sessionStorage.getItem('fcr-pushask'))return}catch(e){}
  if($('#ov').classList.contains('on')){setTimeout(pushPrompt,4000);return}
  let kind=null;
  if(pushOK()){const p=Notification.permission;if(p==='denied')kind='bloq';else{let sub=null;try{sub=await pushSub()}catch(e){}if(!(p==='granted'&&sub))kind='ativar'}}
  else if(isIOS()&&!standalone())kind='ios';
  if(!kind)return;pushAsked=true;try{sessionStorage.setItem('fcr-pushask','1')}catch(e){}
  if($('#ov').classList.contains('on'))return;
  const txt={ativar:'Ativa as notificações para receberes a convocatória, as mudanças de treino e os lembretes para responderes se vais.',
    bloq:'As notificações estão bloqueadas para esta app. Para as ligares, vai às definições do telemóvel (ou do browser), procura esta app/site e permite as notificações.',
    ios:'No iPhone, as notificações só funcionam com a app instalada: toca em Partilhar <b>⎋</b> → <b>Adicionar ao ecrã principal</b> e depois abre a app pelo ícone.'}[kind];
  openM(`<div style="text-align:center;padding:6px 4px 0"><div style="font-size:42px;line-height:1">🔔</div><h3 style="margin:10px 0 8px">Ativar notificações</h3><p class="muted" style="margin:0 auto;max-width:420px;line-height:1.45">${txt}</p></div>
    <div class="mact" style="justify-content:center">${kind==='ativar'?'<button class="btn red" id="ppOn">Ativar notificações</button>':''}<button class="btn ghost" id="ppNo">${kind==='ativar'?'Agora não':'Fechar'}</button></div>`,true);
  $('#ppNo').onclick=closeM;
  if($('#ppOn'))$('#ppOn').onclick=async()=>{$('#ppOn').disabled=true;await pushOn();closeM();try{renderHome()}catch(e){}}}
(function(){setTimeout(function w(){if(loaded&&ROLE&&AUTH)setTimeout(pushPrompt,1500);else setTimeout(w,800)},1000)})();
async function pushBox(){const el=$('#pushBox');if(!el)return;
  if(!pushOK()){el.innerHTML=`<p class="muted" style="margin:0">${isIOS()&&!standalone()?'No iPhone as notificações só funcionam com a app instalada no ecrã principal (Partilhar → Adicionar ao ecrã principal). Depois abre a app pelo ícone e volta aqui.':'Este browser não deixa receber notificações.'}</p>`;return}
  const s=await pushSub().catch(()=>null);const on=!!s&&Notification.permission==='granted';
  el.innerHTML=`<p class="muted" style="margin:0 0 8px">${on?'Estão ligadas neste telemóvel: recebes a convocatória, as mudanças de treino, o lembrete no dia do jogo, o aviso no dia do treino e, na véspera de cada treino, o pedido para responderes se vais.':Notification.permission==='denied'?'Estão bloqueadas nas definições do telemóvel para esta app.':'Recebe a convocatória, as mudanças de treino e um lembrete no dia do jogo.'}</p>
    <div class="mact" style="margin-top:0"><button class="btn ${on?'ghost':'red'}" id="pushTg">${on?'Desligar notificações':'Ativar notificações'}</button>${on?'<button class="btn" id="pushTest">Enviar notificação de teste</button>':''}</div>`;
  $('#pushTg').onclick=async()=>{if(on)await pushOff();else await pushOn();pushBox()};
  /* teste: só chega aos telemóveis desta conta */
  if($('#pushTest'))$('#pushTest').onclick=async()=>{try{const tok=await authToken();const r=await fetch(API('/functions/v1/notificar'),{method:'POST',headers:{apikey:SUPA.key,Authorization:'Bearer '+tok,'Content-Type':'application/json'},body:JSON.stringify({teste:true})});
      const j=await r.json().catch(()=>null);toast(r.ok&&j?(j.enviados?`Notificação de teste enviada para ${j.enviados} ${j.enviados===1?'aparelho teu':'aparelhos teus'}.`:'Não há aparelhos teus com notificações ligadas.'):r.status===403?'Só a equipa técnica pode enviar o teste.':'Não foi possível enviar o teste.')}
    catch(e){toast('Não foi possível enviar o teste (sem ligação).')}}}

/* ================= CARTAZ DE DIA DE JOGO E RESULTADO FINAL ================= */
/* o cartaz pré-definido do clube (azul-marinho, riscas, losango, atleta recortada, patrocinadores),
   com uma atleta diferente em cada jogo da época */
/* o cartaz pré-definido (design e patrocinadores) é só para os jogos da época 26/27 */
const POSTER_SEAS=['2627'];const hasPoster=g=>POSTER_SEAS.includes(seaBase(gSeaOf(g)))&&isEditor();/* contas de jogadora não fazem cartazes */
const SPON=['spon1','spon2','spon3'];
/* logos dos patrocinadores que vêm com a app (podem ser trocados ou tirados na janela do cartaz) */
const DEFSPON={spon1:'patrocinadores/imocarisma.jpg',spon2:'patrocinadores/braseiro-das-aves.jpg',spon3:'patrocinadores/barbearia-bela.jpg'};
const sponSrc=k=>k in PH?PH[k]:DEFSPON[k];
const cutKey=pid=>'cut_'+pid;
function posterAll(g){const sea=gSeaOf(g);return S.players.filter(p=>!isStaff(p)&&inPlantel(p,sea)).sort((a,b)=>(+a.num||99)-(+b.num||99)||String(a.name).localeCompare(String(b.name)))}
function posterPick(g){if(g.posterP&&pl(g.posterP))return g.posterP;const all=posterAll(g);if(!all.length)return null;
  const wc=all.filter(p=>PH[cutKey(p.id)]),wp=all.filter(p=>ph(p.id)),L=wc.length?wc:wp.length?wp:all;
  const sea=gSeaOf(g);const gs=S.games.filter(x=>gSeaOf(x)===sea&&POSTER_SEAS.includes(seaBase(gSeaOf(x)))).sort((a,b)=>((a.date||'9999')+(a.time||'')).localeCompare((b.date||'9999')+(b.time||'')));
  let i=gs.findIndex(x=>x.id===g.id);if(i<0)i=gs.length;return L[i%L.length].id}
const shortOpp=n=>{const w=String(n||'').trim().split(/\s+/);const pre=/^(a\.?r\.?|a\.?d\.?c?\.?|c\.?d\.?|f\.?c\.?|g\.?d\.?|u\.?d\.?|s\.?c\.?|c\.?f\.?|a\.?c\.?r?\.?|ass\.?|clube|grupo|desportivo)$/i;const r=w.filter(x=>!pre.test(x));return (r.length?r:w).join(' ').toUpperCase()};
function TX(x,t,cx,cy,font,fill,st,sc){x.font=font;x.textAlign='center';x.textBaseline='middle';if(st){x.lineJoin='round';x.lineWidth=st*2;x.strokeStyle=sc||'#0a1946';x.strokeText(t,cx,cy)}x.fillStyle=fill;x.fillText(t,cx,cy)}
const MOF=(w,s)=>`${w} ${s}px Montserrat, sans-serif`;
function fitM(x,t,maxW,size,w){let s=size;x.font=MOF(w,s);while(s>14&&x.measureText(t).width>maxW){s-=2;x.font=MOF(w,s)}return s}
function posterBg(x,W,H){const g=x.createLinearGradient(0,0,0,H);g.addColorStop(0,'#061030');g.addColorStop(1,'#0f2c71');x.fillStyle=g;x.fillRect(0,0,W,H);
  const sx=W/1080,sy=H/1350;const poly=(pts,c)=>{x.beginPath();pts.forEach(([a,b],i)=>i?x.lineTo(a*sx,b*sy):x.moveTo(a*sx,b*sy));x.closePath();x.fillStyle=c;x.fill()};
  poly([[-100,1350],[500,-100],[640,-100],[40,1350]],'rgba(30,80,200,.47)');poly([[100,1350],[620,-100],[660,-100],[145,1350]],'rgba(255,255,255,.35)');poly([[165,1350],[690,-100],[715,-100],[190,1350]],'rgba(210,30,50,.67)');
  poly([[1180,1350],[560,-100],[430,-100],[1050,1350]],'rgba(30,80,200,.43)');poly([[1000,1350],[500,-100],[465,-100],[965,1350]],'rgba(255,255,255,.31)');poly([[940,1350],[470,-100],[445,-100],[915,1350]],'rgba(210,30,50,.59)');
  const cy=760*sy;const r=x.createRadialGradient(W/2,cy,0,W/2,cy,560);r.addColorStop(0,'rgba(70,130,255,.45)');r.addColorStop(1,'rgba(70,130,255,0)');x.fillStyle=r;x.fillRect(0,0,W,H);
  x.lineWidth=4;[[560,40],[430,55]].forEach(([s,a])=>{x.strokeStyle=`rgba(255,255,255,${a/255})`;x.beginPath();x.moveTo(W/2,cy-s);x.lineTo(W/2+s*.8,cy);x.lineTo(W/2,cy+s);x.lineTo(W/2-s*.8,cy);x.closePath();x.stroke()});
  const v=x.createRadialGradient(W/2,H/2,Math.min(W,H)*.3,W/2,H/2,Math.max(W,H)*.75);v.addColorStop(0,'rgba(0,0,10,0)');v.addColorStop(1,'rgba(0,0,10,.72)');x.fillStyle=v;x.fillRect(0,0,W,H)}
function bottomFade(x,W,H,h,a){const g=x.createLinearGradient(0,H-h,0,H);[0,.25,.5,.75,1].forEach(t=>g.addColorStop(t,`rgba(4,10,30,${(a*Math.pow(t,1.3)).toFixed(3)})`));x.fillStyle=g;x.fillRect(0,H-h,W,h)}
/* atleta: recorte (PNG sem fundo) com brilho; sem recorte usa a foto da ficha a desvanecer nas pontas */
async function drawAthlete(x,pid,cx,bottom,h){if(!pid)return;const cut=PH[cutKey(pid)]?await loadImg(PH[cutKey(pid)]):null;
  if(cut){const w=cut.width*h/cut.height;x.save();x.shadowColor='rgba(120,180,255,.85)';x.shadowBlur=30;x.drawImage(cut,cx-w/2,bottom-h,w,h);x.restore();x.drawImage(cut,cx-w/2,bottom-h,w,h);return}
  const im=ph(pid)?await loadImg(ph(pid)):null;if(!im)return;const w=h*.8;const c=document.createElement('canvas');c.width=Math.round(w);c.height=Math.round(h);const cc=c.getContext('2d');cover(cc,im,0,0,c.width,c.height);
  cc.globalCompositeOperation='destination-in';const gx=cc.createLinearGradient(0,0,c.width,0);gx.addColorStop(0,'rgba(0,0,0,0)');gx.addColorStop(.18,'#000');gx.addColorStop(.82,'#000');gx.addColorStop(1,'rgba(0,0,0,0)');cc.fillStyle=gx;cc.fillRect(0,0,c.width,c.height);
  const gy=cc.createLinearGradient(0,0,0,c.height);gy.addColorStop(0,'rgba(0,0,0,0)');gy.addColorStop(.12,'#000');gy.addColorStop(.8,'#000');gy.addColorStop(1,'rgba(0,0,0,0)');cc.fillStyle=gy;cc.fillRect(0,0,c.width,c.height);
  x.drawImage(c,cx-w/2,bottom-h)}
/* emblema com contorno branco (para se ler no fundo escuro) */
function outlined(img,h,px){const w=Math.round(img.width*h/img.height),c=document.createElement('canvas');c.width=w+2*px;c.height=h+2*px;const x=c.getContext('2d');
  const s=document.createElement('canvas');s.width=w;s.height=h;const sx=s.getContext('2d');sx.drawImage(img,0,0,w,h);sx.globalCompositeOperation='source-in';sx.fillStyle='#fff';sx.fillRect(0,0,w,h);
  for(let a=0;a<16;a++){const t=a/16*Math.PI*2;x.drawImage(s,px+Math.cos(t)*px,px+Math.sin(t)*px)}x.drawImage(img,px,px,w,h);return c}
async function crestPair(g,y,h,nameY,nameSize){const reb=await loadImg(LOGO||DEFLOGO),opp=oppLogo(g.opp)?await loadImg(oppLogo(g.opp)):null;
  const R={img:reb?outlined(reb,h,0):null,name:'REBORDÕES'},O={img:opp?outlined(opp,h,4):null,name:shortOpp(g.opp)};return away(g)?[O,R]:[R,O]}
function isDarkImg(im){try{const c=document.createElement('canvas');c.width=c.height=24;const x=c.getContext('2d');x.drawImage(im,0,0,24,24);const d=x.getImageData(0,0,24,24).data;let s=0,n=0;
  for(let i=0;i<24;i++)for(const [px,py] of [[i,0],[i,23],[0,i],[23,i]]){const k=(py*24+px)*4;if(d[k+3]<40)continue;s+=.3*d[k]+.59*d[k+1]+.11*d[k+2];n++}return n>10&&s/n<110}catch(e){return false}}
async function sponsorRow(x,W,y,h,label,labelY){const ims=(await Promise.all(SPON.map(k=>sponSrc(k)?loadImg(sponSrc(k)):null))).filter(Boolean);if(!ims.length)return;
  if(label)TX(x,label,W/2,labelY,MOF(700,Math.round(h*.2)),'rgb(190,205,235)');
  const items=ims.map(im=>{const dark=isDarkImg(im);const ih=dark?h:h-Math.round(h*.14);const iw=im.width*ih/im.height;return {im,dark,ih,iw,w:dark?iw:iw+Math.round(h*.24)}});
  const gap=Math.round(h*.22);let tot=items.reduce((a,b)=>a+b.w,0)+gap*(items.length-1);const k=Math.min(1,(W-80)/tot);tot*=k;let cx=(W-tot)/2;
  items.forEach(it=>{const w=it.w*k,hh=h*k,r=12*k,yy=y+(h-hh)/2;x.save();rrect(x,cx,yy,w,hh,r);
    if(it.dark){x.clip();x.drawImage(it.im,cx,yy,w,hh);x.restore();rrect(x,cx,yy,w,hh,r);x.lineWidth=3;x.strokeStyle='rgba(255,255,255,.8)';x.stroke()}
    else{x.fillStyle='#fff';x.fill();x.restore();const iw=it.iw*k,ih=it.ih*k;x.drawImage(it.im,cx+(w-iw)/2,yy+(hh-ih)/2,iw,ih)}cx+=w+gap*k})}
async function drawGamePoster(x,g,pid){const W=1080,H=1350;posterBg(x,W,H);await drawAthlete(x,pid,W/2,H-205,800);bottomFade(x,W,H,560,.92);
  TX(x,'DIA DE JOGO',W/2,92,MOF(900,96),'#fff');x.fillStyle='rgb(205,30,45)';x.fillRect(W/2-90,150,180,6);
  const [A,B]=await crestPair(g,0,200);
  if(A.img)x.drawImage(A.img,110+100-A.img.width/2,315-A.img.height/2);if(B.img)x.drawImage(B.img,W-110-100-B.img.width/2,315-B.img.height/2);
  TX(x,'VS',W/2,320,MOF(900,84),'#fff',3);TX(x,A.name,210,440,MOF(800,fitM(x,A.name,330,28,800)),'#fff');TX(x,B.name,W-210,440,MOF(800,fitM(x,B.name,330,28,800)),'#fff');
  if(g.round||g.comp){const t=[g.comp,g.round].filter(Boolean).join(' · ').toUpperCase();TX(x,t,W/2,200,MOF(700,fitM(x,t,560,22,700)),'rgb(200,212,240)')}
  const d=pd(g.date);const dt=d?(DIAL[d.getDay()]+' · '+d.getDate()+' '+MES[d.getMonth()]).toUpperCase():'DATA POR CONFIRMAR';
  TX(x,dt,W/2,1000,MOF(900,fitM(x,dt,980,54,900)),'#fff');
  if(g.time){x.fillStyle='rgb(205,30,45)';rrect(x,W/2-150,1042,300,70,14);x.fill();TX(x,g.time,W/2,1079,MOF(900,56),'#fff')}
  if(g.venue){const v=g.venue.toUpperCase();TX(x,v,W/2,1152,MOF(800,fitM(x,v,980,34,800)),'#fff')}
  await sponsorRow(x,W,1218,112,'PATROCINADO POR',1194)}
async function drawResultPost(x,g,pid,bgImg){const W=1080,H=1350;
  if(bgImg){x.fillStyle='#061030';x.fillRect(0,0,W,H);const r=Math.max(W/bgImg.width,(H-120)/bgImg.height);const w=bgImg.width*r,h=bgImg.height*r;x.drawImage(bgImg,(W-w)/2,Math.min(0,(H-120-h)/2),w,h);
    const t=x.createLinearGradient(0,0,0,260);t.addColorStop(0,'rgba(4,10,30,.75)');t.addColorStop(1,'rgba(4,10,30,0)');x.fillStyle=t;x.fillRect(0,0,W,260);bottomFade(x,W,H,620,.97)}
  else{posterBg(x,W,H);await drawAthlete(x,pid,W/2,H-330,760);bottomFade(x,W,H,600,.95)}
  const r=resL(g),tt=r==='V'?'VITÓRIA':r==='E'?'EMPATE':'DERROTA';
  TX(x,tt,W/2,104,MOF(900,110),'#fff',bgImg?0:0);x.fillStyle='rgb(205,30,45)';x.fillRect(W/2-90,170,180,6);
  /* bloco do resultado mais acima para os patrocinadores terem o mesmo tamanho do cartaz de dia de jogo */
  const by=890;TX(x,'RESULTADO FINAL',W/2,by-34,MOF(700,24),'rgb(200,212,240)');
  const [A,B]=await crestPair(g,0,150);if(A.img)x.drawImage(A.img,190-A.img.width/2,by+72-A.img.height/2);if(B.img)x.drawImage(B.img,W-190-B.img.width/2,by+72-B.img.height/2);
  TX(x,scH(g,'  -  '),W/2,by+78,MOF(900,140),'#fff');TX(x,A.name,190,by+178,MOF(800,fitM(x,A.name,300,24,800)),'#fff');TX(x,B.name,W-190,by+178,MOF(800,fitM(x,B.name,300,24,800)),'#fff');
  const d=pd(g.date);const info=[g.comp,g.round,d?d.getDate()+' '+MES[d.getMonth()]+' '+d.getFullYear():''].filter(Boolean).join(' · ').toUpperCase();if(info)TX(x,info,W/2,by+222,MOF(700,fitM(x,info,900,20,700)),'rgb(200,212,240)');
  await sponsorRow(x,W,1218,112,'PATROCINADO POR',1194)}
/* ---- 5 inicial: as 5 escolhidas entre as convocadas, dispostas como em campo ---- */
const POSO={'Guarda-redes':0,'Fixo':1,'Ala':2,'Universal':3,'Pivô':4};
function fivePool(g){const sea=gSeaOf(g);const sq=(g.squad||[]).map(pl).filter(p=>p&&!isStaff(p));return (sq.length?sq:posterAll(g)).sort((a,b)=>(POSO[a.pos]??3)-(POSO[b.pos]??3)||(+a.num||99)-(+b.num||99))}
function fiveDefault(g){const pool=fivePool(g),ids=pool.map(p=>p.id);const f=(g.five||[]).filter(id=>ids.includes(id));if(f.length)return f.slice(0,5);
  const gr=pool.filter(p=>p.pos==='Guarda-redes');const out=pool.filter(p=>p.pos!=='Guarda-redes');return (gr.length?[gr[0]]:[]).concat(out).slice(0,5).map(p=>p.id)}
/* distribui pelas posições: GR atrás, fixo, duas alas, pivô à frente */
function fiveSlots(ids){const ps=ids.map(pl).filter(Boolean);const slot={gr:null,fixo:null,ae:null,ad:null,piv:null};const rest=[];
  const take=(k,f)=>{if(slot[k])return;const i=ps.findIndex(f);if(i>=0)slot[k]=ps.splice(i,1)[0]};
  take('gr',p=>p.pos==='Guarda-redes');take('piv',p=>p.pos==='Pivô');take('fixo',p=>p.pos==='Fixo');take('ae',p=>p.pos==='Ala');take('ad',p=>p.pos==='Ala');
  ['gr','fixo','ae','ad','piv'].forEach(k=>{if(!slot[k]&&ps.length)slot[k]=ps.shift()});return slot}
async function drawFiveCard(x,p,cx,top,w,h){if(!p)return;const r=22,ph0=h-74;
  x.save();x.shadowColor='rgba(0,0,0,.45)';x.shadowBlur=26;x.shadowOffsetY=10;rrect(x,cx-w/2,top,w,h,r);const bg=x.createLinearGradient(0,top,0,top+h);bg.addColorStop(0,'#1d3f9e');bg.addColorStop(1,'#0b1d55');x.fillStyle=bg;x.fill();x.restore();
  x.save();rrect(x,cx-w/2,top,w,h,r);x.clip();
  const rg=x.createRadialGradient(cx,top+ph0*.55,10,cx,top+ph0*.55,w*.7);rg.addColorStop(0,'rgba(90,150,255,.55)');rg.addColorStop(1,'rgba(90,150,255,0)');x.fillStyle=rg;x.fillRect(cx-w/2,top,w,ph0);
  if(p.num){x.font=`800 ${Math.round(h*.5)}px "Barlow Condensed", Montserrat, sans-serif`;x.textAlign='center';x.textBaseline='middle';x.fillStyle='rgba(255,255,255,.10)';x.fillText(String(p.num),cx,top+ph0*.45)}
  const cut=PH[cutKey(p.id)]?await loadImg(PH[cutKey(p.id)]):null;
  /* recorte: cabe todo dentro do quadrado (com margem); foto da ficha: em círculo */
  if(cut){const k=Math.min((w-28)/cut.width,(ph0-18)/cut.height),ww=cut.width*k,hh=cut.height*k;x.save();x.shadowColor='rgba(120,180,255,.6)';x.shadowBlur=14;x.drawImage(cut,cx-ww/2,top+ph0-hh,ww,hh);x.restore()}
  else{const im=ph(p.id)?await loadImg(ph(p.id)):null;if(im){const d=Math.min(w-56,ph0-36),cy=top+(ph0)/2+4;x.save();x.beginPath();x.arc(cx,cy,d/2,0,7);x.clip();cover(x,im,cx-d/2,cy-d/2,d,d);x.restore();x.beginPath();x.arc(cx,cy,d/2,0,7);x.lineWidth=5;x.strokeStyle='rgba(255,255,255,.85)';x.stroke()}
    else{x.fillStyle='rgba(255,255,255,.12)';x.beginPath();x.arc(cx,top+ph0*.42,w*.2,0,7);x.fill();x.beginPath();x.ellipse(cx,top+ph0*.98,w*.36,ph0*.3,0,Math.PI,0);x.fill()}}
  const fd=x.createLinearGradient(0,top+ph0-60,0,top+ph0);fd.addColorStop(0,'rgba(11,29,85,0)');fd.addColorStop(1,'rgba(11,29,85,.9)');x.fillStyle=fd;x.fillRect(cx-w/2,top+ph0-60,w,60);
  x.fillStyle='rgb(205,30,45)';x.fillRect(cx-w/2,top+ph0,w,h-ph0);x.restore();
  x.save();rrect(x,cx-w/2,top,w,h,r);x.lineWidth=3;x.strokeStyle='rgba(255,255,255,.55)';x.stroke();x.restore();
  const nm=nm1(p).toUpperCase(),lab=(p.num?p.num+' · ':'')+nm;TX(x,lab,cx,top+ph0+(h-ph0)/2+1,MOF(900,fitM(x,lab,w-20,30,900)),'#fff')}
function futsalHalf(x,W,m,T){const L=W/2-10*m,R=W/2+10*m,B=T+20*m;
  x.save();const f=x.createLinearGradient(0,T,0,B);f.addColorStop(0,'#1a4fb8');f.addColorStop(1,'#123d96');x.fillStyle='rgba(10,30,90,.9)';rrect(x,L-16,T-16,R-L+32,B-T+32,18);x.fill();
  x.fillStyle=f;x.fillRect(L,T,R-L,B-T);
  for(let i=0;i<16;i++){x.fillStyle=i%2?'rgba(255,255,255,.03)':'rgba(0,0,0,.04)';x.fillRect(L,T+i*(B-T)/16,R-L,(B-T)/16)}
  const p1=W/2-1.5*m,p2=W/2+1.5*m;
  x.fillStyle='rgba(255,255,255,.07)';x.beginPath();x.moveTo(p1-6*m,B);x.arc(p1,B,6*m,Math.PI,Math.PI*1.5);x.lineTo(p2,B-6*m);x.arc(p2,B,6*m,Math.PI*1.5,0);x.closePath();x.fill();
  x.strokeStyle='rgba(255,255,255,.85)';x.lineWidth=5;x.strokeRect(L,T,R-L,B-T);
  x.beginPath();x.arc(W/2,T,3*m,0,Math.PI);x.stroke();x.fillStyle='rgba(255,255,255,.85)';x.beginPath();x.arc(W/2,T,6,0,7);x.fill();
  x.beginPath();x.arc(p1,B,6*m,Math.PI,Math.PI*1.5);x.lineTo(p2,B-6*m);x.arc(p2,B,6*m,Math.PI*1.5,0);x.stroke();
  [6,10].forEach(d=>{x.beginPath();x.arc(W/2,B-d*m,6,0,7);x.fill()});
  x.lineWidth=6;x.strokeStyle='#fff';x.beginPath();x.moveTo(p1,B);x.lineTo(p1,B+24);x.lineTo(p2,B+24);x.lineTo(p2,B);x.stroke();
  x.lineWidth=1.5;x.strokeStyle='rgba(255,255,255,.35)';for(let i=1;i<6;i++){x.beginPath();x.moveTo(p1+i*(p2-p1)/6,B);x.lineTo(p1+i*(p2-p1)/6,B+24);x.stroke()}
  const v=x.createLinearGradient(0,T-16,0,T+140);v.addColorStop(0,'rgba(4,10,30,.6)');v.addColorStop(1,'rgba(4,10,30,0)');x.fillStyle=v;x.fillRect(L-16,T-16,R-L+32,156);x.restore()}
/* formato story do Instagram (1080x1920): o topo e o fundo ficam livres para a interface do Instagram */
async function drawFivePoster(x,g,ids){const W=1080,H=1920;posterBg(x,W,H);
  futsalHalf(x,W,46,500);
  TX(x,'5 INICIAL',W/2,215,MOF(900,110),'#fff');x.fillStyle='rgb(205,30,45)';x.fillRect(W/2-100,280,200,7);
  const [A,B]=await crestPair(g,0,160);const lc=W/2-185,rc=W/2+185,ly=392;
  if(A.img)x.drawImage(A.img,lc-A.img.width/2,ly-A.img.height/2);if(B.img)x.drawImage(B.img,rc-B.img.width/2,ly-B.img.height/2);
  if(!A.img)TX(x,A.name,lc,ly,MOF(800,fitM(x,A.name,220,30,800)),'#fff');if(!B.img)TX(x,B.name,rc,ly,MOF(800,fitM(x,B.name,220,30,800)),'#fff');
  TX(x,'VS',W/2,ly+2,MOF(900,64),'#fff',2);
  const S5=fiveSlots(ids),cw=236,chh=272;
  await drawFiveCard(x,S5.piv,W/2,520,cw,chh);
  await drawFiveCard(x,S5.ae,W/2-312,710,cw,chh);await drawFiveCard(x,S5.ad,W/2+312,710,cw,chh);
  await drawFiveCard(x,S5.fixo,W/2,858,cw,chh);
  await drawFiveCard(x,S5.gr,W/2,1172,cw,chh-30);
  const d=pd(g.date);const dt=[d?(DIA[d.getDay()]+' · '+d.getDate()+' '+MES[d.getMonth()]).toUpperCase():'',g.time||''].filter(Boolean).join('  ·  ');
  if(dt)TX(x,dt,W/2,1505,MOF(900,fitM(x,dt,900,48,900)),'#fff',3);
  if(g.venue){const v=g.venue.toUpperCase();TX(x,v,W/2,1558,MOF(800,fitM(x,v,900,28,800)),'rgb(200,212,240)')}
  await sponsorRow(x,W,1636,170,'PATROCINADO POR',1608)}
function posterCaption(g,k){const home=away(g)?g.opp+' vs FC Rebordões':'FC Rebordões vs '+g.opp,d=pd(g.date);
  if(k==='cinco'){const S5=fiveSlots(fiveDefault(g));const L=[['🧤',S5.gr],['🛡️',S5.fixo],['⚡',S5.ae],['⚡',S5.ad],['🎯',S5.piv]].filter(a=>a[1]).map(([e,p])=>`${e} ${p.num?p.num+' · ':''}${p.name}`).join('\n');
    return `🔴🔵 O NOSSO 5 INICIAL!\n\n${home}${g.comp?'\n🏆 '+g.comp+(g.round?' · '+g.round:''):''}\n\n${L}\n\nVamos com tudo! 💪\n\n#FCRebordões #FutsalFeminino #ACFAST`}
  if(k==='res'){const r=resL(g);const sc=away(g)?`${g.opp} ${g.ga}-${g.gf} FC Rebordões`:`FC Rebordões ${g.gf}-${g.ga} ${g.opp}`;
    return `${r==='V'?'✅ VITÓRIA!':r==='E'?'🤝 Empate.':'Derrota.'}\n\n${sc}${g.comp?'\n'+g.comp+(g.round?' · '+g.round:''):''}\n\n${r==='V'?'Grande jogo, equipa! Obrigado a todos pelo apoio 💪🔴🔵':'Cabeça erguida, vamos com tudo para o próximo! 💪🔴🔵'}\n\n#FCRebordões #FutsalFeminino #ACFAST`}
  return `🔴🔵 DIA DE JOGO!\n\n${home}${g.comp?'\n🏆 '+g.comp+(g.round?' · '+g.round:''):''}\n📅 ${d?DIAL[d.getDay()]+', '+d.getDate()+' de '+MESL[d.getMonth()]:'Data por confirmar'}${g.time?'\n⏰ '+g.time:''}${g.venue?'\n📍 '+g.venue:''}\n\nVem apoiar a nossa equipa! 💪\n\n#FCRebordões #FutsalFeminino #ACFAST`}
/* lê uma imagem e reduz (mantém a transparência) */
function readKeep(file,maxH,maxW){return new Promise((res,rej)=>{if(!/^image\//.test(file.type))return rej(new Error('não é imagem'));const fr=new FileReader();fr.onload=()=>{const im=new Image();im.onload=()=>{
  const k=Math.min(1,maxH/im.height,(maxW||9999)/im.width);const c=document.createElement('canvas');c.width=Math.round(im.width*k);c.height=Math.round(im.height*k);c.getContext('2d').drawImage(im,0,0,c.width,c.height);
  let out=c.toDataURL('image/webp',.9);if(!out.startsWith('data:image/webp'))out=c.toDataURL('image/png');res(out)};im.onerror=rej;im.src=fr.result};fr.onerror=rej;fr.readAsDataURL(file)})}
function posterModal(gid){const g=S.games.find(x=>x.id===gid);if(!g||!hasPoster(g))return;$('#md').onclick=null;
  let k=g.status==='done'?'res':'jogo',five=fiveDefault(g),pid=posterPick(g),bgImg=null,cap='',busy=0;const all=posterAll(g);const ed=isEditor();
  openM(`<h3>Cartaz para o Instagram</h3>
  <div class="fg"><label class="f">Tipo<select id="pkK"><option value="jogo" ${k==='jogo'?'selected':''}>Cartaz de dia de jogo</option><option value="cinco">5 inicial</option>${g.status==='done'?`<option value="res" selected>Resultado final</option>`:''}</select></label>
  <label class="f" id="pkPW">Atleta do cartaz<select id="pkP">${all.map(p=>`<option value="${esc(p.id)}" ${p.id===pid?'selected':''}>${esc(p.name)}${PH[cutKey(p.id)]?'':ph(p.id)?' (foto da ficha)':' (sem foto)'}</option>`).join('')}</select></label>
  <label class="f w" id="pkBgW" ${k==='res'?'':'hidden'}>Foto de fundo do resultado (opcional, ex.: festejo ou foto de equipa)<input type="file" id="pkBg" accept="image/*"></label>
  <div class="f w" id="pk5W" hidden><span>Escolhe as 5 (${(g.squad||[]).length?'entre as convocadas':'ainda não há convocadas: mostra o plantel'}) · <b id="pk5N"></b></span><div class="chk" id="pk5" style="margin-top:6px">${fivePool(g).map(p=>`<label><input type="checkbox" value="${esc(p.id)}">${esc(p.num?p.num+' · ':'')}${esc(nm1(p))}${p.pos?` <small class="muted">${esc(p.pos==='Guarda-redes'?'GR':p.pos)}</small>`:''}</label>`).join('')}</div></div></div>
  <p class="note" id="pkNote" style="margin-top:4px">${g.posterP?'Atleta escolhida para este jogo.':'A app escolhe uma atleta diferente em cada jogo da época.'}${ed?' Se mudares a atleta, fica guardada neste jogo.':''}</p>
  <div style="margin-top:10px;display:flex;justify-content:center;background:rgba(0,0,0,.25);border-radius:14px;padding:12px"><canvas id="pkC" width="1080" height="1350" style="width:auto;max-width:100%;max-height:56vh;border-radius:8px;box-shadow:0 8px 30px rgba(0,0,0,.4)"></canvas></div>
  <div class="mact"><button class="btn red" id="pkShare">Partilhar</button><button class="btn" id="pkDl">Descarregar imagem</button><button class="btn ghost" id="pkCap">Copiar legenda</button><span class="sp"></span><button class="btn ghost" id="pkBack">Voltar ao jogo</button></div>
  ${ed?`<details class="card" style="margin-top:14px"><summary class="h3" style="cursor:pointer;margin:0">Patrocinadores e fotos recortadas</summary>
    <p class="muted" style="margin-top:8px">Os logos aparecem em baixo em todos os cartazes. Usa imagens com boa resolução (PNG sem fundo fica melhor).</p>
    <div class="spons">${SPON.map((s,i)=>`<div class="spon"><div class="sponi">${sponSrc(s)?`<img src="${esc(sponSrc(s))}" alt="">`:`<span class="muted">Patrocinador ${i+1}</span>`}</div><label class="btn sm">${sponSrc(s)?'Trocar':'Escolher'}<input type="file" accept="image/*" data-spon="${s}" hidden></label>${sponSrc(s)?`<button class="btn sm ghost" data-sponx="${s}">Tirar</button>`:''}</div>`).join('')}</div>
    <div class="h3" style="margin-top:14px">Foto recortada da atleta</div>
    <p class="muted" style="margin-top:0">No cartaz fica melhor uma foto sem fundo (PNG). Sem ela, a app usa a foto da ficha.</p>
    <div class="mact" style="margin-top:6px"><label class="btn sm">Escolher recorte desta atleta<input type="file" accept="image/png,image/webp" id="pkCut" hidden></label><button class="btn sm ghost" id="pkCutX" ${PH[cutKey(pid)]?'':'hidden'}>Tirar recorte</button><label class="btn sm ghost">Importar ficheiro de recortes e logos<input type="file" accept=".json,application/json" id="pkImp" hidden></label></div></details>`:''}`,true);
  const c=$('#pkC');
  async function draw(){const my=++busy;const SH=k==='cinco'?1920:1350;const off=document.createElement('canvas');off.width=1080;off.height=SH;const x=off.getContext('2d');await postFonts();try{await document.fonts.load('900 60px Montserrat')}catch(e){}
    if(k==='res')await drawResultPost(x,g,pid,bgImg);else if(k==='cinco')await drawFivePoster(x,g,five);else await drawGamePoster(x,g,pid);cap=posterCaption(g,k);if(my!==busy)return;if(c.height!==SH)c.height=SH;c.getContext('2d').drawImage(off,0,0)}
  const sync5=()=>{const on=k==='cinco';$('#pk5W').hidden=!on;$('#pkPW').hidden=on;$('#pkNote').hidden=on;$$('#pk5 input').forEach(c=>{c.checked=five.includes(c.value);c.disabled=!c.checked&&five.length>=5});$('#pk5N').textContent=five.length+' de 5'};
  $('#pkK').onchange=e=>{k=e.target.value;$('#pkBgW').hidden=k!=='res';sync5();draw()};
  $('#pk5').onchange=e=>{const c=e.target;if(!c.value)return;if(c.checked){if(five.length<5)five.push(c.value)}else five=five.filter(v=>v!==c.value);
    if(ed&&!isRO()){g.five=five.slice();const i=S.games.findIndex(x=>x.id===g.id);if(i>=0)S.games[i].five=five.slice();save()}sync5();draw()};
  sync5();
  $('#pkP').onchange=e=>{pid=e.target.value;if(ed&&!isRO()){g.posterP=pid;const i=S.games.findIndex(x=>x.id===g.id);if(i>=0)S.games[i].posterP=pid;save()}if($('#pkCutX'))$('#pkCutX').hidden=!PH[cutKey(pid)];draw()};
  $('#pkBg').onchange=e=>{const f=e.target.files[0];if(!f)return;readKeep(f,1600,1600).then(src=>loadImg(src)).then(im=>{bgImg=im;draw()}).catch(()=>toast('Não foi possível abrir a foto.'))};
  const fname=()=>'rebordoes-'+(k==='res'?'resultado':k==='cinco'?'5-inicial':'cartaz')+'-'+norm(g.opp).replace(/[^a-z0-9]+/g,'-')+(g.date?'-'+g.date:'')+'.png';
  const blob=()=>new Promise(r=>c.toBlob(r,'image/png'));
  const dl=async()=>{const b=await blob();const u=URL.createObjectURL(b);const a=document.createElement('a');a.href=u;a.download=fname();document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),4000);toast('Imagem descarregada')};
  $('#pkDl').onclick=dl;
  $('#pkShare').onclick=async()=>{const b=await blob();const f=new File([b],fname(),{type:'image/png'});if(navigator.canShare&&navigator.canShare({files:[f]})){try{await navigator.share({files:[f]})}catch(e){if(e&&e.name!=='AbortError')dl()}}else dl()};
  $('#pkCap').onclick=async()=>{try{await navigator.clipboard.writeText(cap);toast('Legenda copiada')}catch(e){toast('Não foi possível copiar')}};
  $('#pkBack').onclick=()=>gameModal(g.id);
  $$('#md [data-spon]').forEach(inp=>inp.onchange=e=>{const f=e.target.files[0];if(!f)return;readKeep(f,360,1200).then(src=>{savePhoto(inp.dataset.spon,src);toast('Logo guardado');posterModal(gid)}).catch(()=>toast('Não foi possível abrir o logo.'))});
  $$('#md [data-sponx]').forEach(b=>b.onclick=()=>{savePhoto(b.dataset.sponx,'');posterModal(gid)});
  if($('#pkCut'))$('#pkCut').onchange=e=>{const f=e.target.files[0];if(!f||!pid)return;readKeep(f,1000,1000).then(src=>{savePhoto(cutKey(pid),src);toast('Recorte guardado');$('#pkCutX').hidden=false;draw()}).catch(()=>toast('Não foi possível abrir a imagem.'))};
  if($('#pkCutX'))$('#pkCutX').onclick=()=>{savePhoto(cutKey(pid),'');$('#pkCutX').hidden=true;draw()};
  if($('#pkImp'))$('#pkImp').onchange=e=>{const f=e.target.files[0];if(!f)return;const fr=new FileReader();fr.onload=()=>{let d=null;try{d=JSON.parse(fr.result)}catch(x){}
    if(!d||d.kind!=='fcr-recortes'||!Array.isArray(d.fotos))return toast('Este ficheiro não é um ficheiro de recortes.');let n=0;
    d.fotos.forEach(o=>{if(!o||typeof o.src!=='string'||!/^data:image\/(png|webp);base64,[A-Za-z0-9+/=]+$/.test(o.src)||o.src.length>1400000)return;const t=norm(o.nome);
      const p=(typeof o.id==='string'&&o.id&&pl(o.id))||S.players.find(p=>!isStaff(p)&&inPlantel(p,CURSEA)&&(norm(nm1(p))===t||norm(p.name)===t))||S.players.find(p=>!isStaff(p)&&(norm(nm1(p))===t||norm(p.name)===t))||S.players.find(p=>!isStaff(p)&&norm(p.name).split(/\s+/).includes(t));if(p){savePhoto(cutKey(p.id),o.src);n++}});
    let m=0;(Array.isArray(d.patrocinadores)?d.patrocinadores:[]).forEach(o=>{if(o&&SPON.includes(o.k)&&typeof o.src==='string'&&/^data:image\/(png|webp|jpeg);base64,[A-Za-z0-9+/=]+$/.test(o.src)&&o.src.length<800000){savePhoto(o.k,o.src);m++}});
    toast(n+(n===1?' recorte':' recortes')+(m?` e ${m} ${m===1?'logo':'logos'} de patrocinadores`:'')+' importados');posterModal(gid)};fr.readAsText(f)};
  draw()}

function route(){const v=VIEWS.includes(location.hash.slice(1))?location.hash.slice(1):'inicio';
  $$('.view').forEach(s=>s.classList.toggle('on',s.id==='v-'+v));$$('.tabsin a').forEach(a=>a.classList.toggle('on',a.dataset.v===v));
  if(v==='tatica'){if(!BD.play)initBoard();else layout()}}
window.addEventListener('pagehide',()=>{if(dirty)flush()});
document.addEventListener('visibilitychange',async()=>{if(document.visibilityState==='hidden'&&dirty)flush();
  else if(document.visibilityState==='visible'&&db&&loaded&&!dirty&&!$('#ov').classList.contains('on')){try{const st=await db.doc('app/state').get();if(st.exists&&!dirty){const n=normalize(st.data());SRV=clone(n);if(JSON.stringify(n)!==JSON.stringify(S)){S=n;renderAll()}}}catch(e){}}});
window.addEventListener('hashchange',()=>{route();window.scrollTo(0,0)});
function initBoard(){let saved=null;try{saved=JSON.parse(ds().getItem('fcr-board')||'null')}catch(e){}
  const sp=saved&&saved.play?Object.assign(cleanPlay(saved.play)||{},{preset:!!saved.play.preset,cat:cStr(saved.play.cat,60)}):null;if(sp&&Array.isArray(sp.frames)&&sp.frames.length){BD.play=sp;BD.src=SAFEID.test(String(saved.src))?String(saved.src):null;BD.fi=Math.min(+saved.fi||0,sp.frames.length-1);BD.play.roster=BD.play.roster||{};renderLib();renderFrames();renderInfo();layout()}
  else loadPlay('x31base')}
function renderAll(){renderCrest();renderSeason();renderHome();renderSquad();renderGames();renderStats();if(BD.play){renderLib();renderInfo();drawDyn()}}
$('#acctBtn').addEventListener('click',()=>acctModal());
route();boot();initDesktop();
if(!inClaude()&&'serviceWorker' in navigator&&location.protocol==='https:'){
  /* atualizações: procura versão nova ao abrir e ao voltar à app; quando chega, recarrega (se não houver nada por gravar) */
  const hadSW=!!navigator.serviceWorker.controller;let reloaded=false;
  navigator.serviceWorker.register('sw.js',{updateViaCache:'none'}).then(reg=>{reg.update().catch(()=>{});
    document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')reg.update().catch(()=>{})})}).catch(()=>{});
  navigator.serviceWorker.addEventListener('controllerchange',()=>{if(!hadSW||reloaded)return;const go=()=>{if(dirty){setTimeout(go,1500);return}reloaded=true;location.reload()};go()});
}
}
