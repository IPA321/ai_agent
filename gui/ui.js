const $=s=>document.querySelector(s),token=location.hash.slice(1)||sessionStorage.getItem('key');
if(token)sessionStorage.setItem('key',token);history.replaceState(null,'','/');
let seenActive=null,id=sessionStorage.getItem('id'),offset=0,busy=false,pending=false,online=false,sig='',seq=0;
const input=$('textarea'),send=$('#send'),section=$('section');
const model=$('#model'),dialog=$('dialog');
const level=$('#level'),webMode=$('#webMode');
webMode.value=localStorage.getItem('webMode')||'auto';
if(!webMode.value)webMode.value='auto';
webMode.onchange=()=>{localStorage.setItem('webMode',webMode.value);refresh()};
level.value=localStorage.getItem('thinkingLevel')||'medium';
if(!level.value)level.value='medium';
level.onchange=()=>localStorage.setItem('thinkingLevel',level.value);
const perm=$('#perm'),permOf=()=>JSON.parse(localStorage.getItem('perm')||'{}');
let dirNow='',permKey='';
// 고른 권한은 프로젝트 폴더마다 기억한다. 자유는 고를 때 한 번 확인한다.
perm.onchange=()=>{
 if(perm.value==='free'&&!confirm('자유 권한은 묻지 않고 모든 명령을 실행합니다.\n프로젝트 밖의 파일을 지우거나, 이 PC에 저장된 로그인 정보를 쓰거나, 인터넷으로 보낼 수도 있습니다.\n\n이 프로젝트에서 자유 권한을 쓸까요?'))perm.value=permOf()[dirNow]||'safe';
 localStorage.setItem('perm',JSON.stringify({...permOf(),[dirNow]:perm.value}))
};
let askId=null;
function showAsk(a){
 const box=$('#ask');if((a?.id||null)===askId)return;askId=a?.id||null;box.hidden=!a;if(!a)return;
 $('#ask b').textContent='허락이 필요합니다 · '+a.title;$('#ask pre').textContent=a.detail.replace('[Console]::OutputEncoding=[Text.Encoding]::UTF8; ','')
}
for(const b of document.querySelectorAll('#ask button'))b.onclick=()=>api('approve',{ask:askId,ok:!!b.dataset.ok,every:!!b.dataset.every}).then(()=>refresh()).catch(e=>notice(e.message));
let labels={},changing=false;
// ── 대화 목록: 최근순 · 폴더별 · 그룹별 (그룹은 오른쪽 클릭 또는 끌어다 놓기로 정한다) ──
let navList=[],navMode=localStorage.getItem('navMode')||'recent';
const folded=new Set(JSON.parse(localStorage.getItem('navFolded')||'[]'));
const baseName=d=>d?d.split('\\').pop():'';
function navItem(x,parent,showDir){
 const b=el('button',(x.id===busy?'● ':'')+x.title,parent);b.title=(x.dir||x.title)+(x.group?' · 그룹 '+x.group:'');b.draggable=true;
 if(showDir&&x.dir)el('span',baseName(x.dir)+(x.group&&navMode!=='group'?' · '+x.group:''),b);
 else if(x.group&&navMode!=='group')el('span',x.group,b);
 if(x.id===id)b.className='current';b.onclick=()=>{if(!pending&&!changing&&!preparing)select(x.id)};
 b.oncontextmenu=e=>{e.preventDefault();askGroup(x)};
 b.ondragstart=e=>e.dataTransfer.setData('text/plain',x.id);
}
async function setGroup(sid,group){try{await api('group',{id:sid,group});sig='';refresh()}catch(e){notice(e.message)}}
function askGroup(x){
 const have=[...new Set(navList.map(y=>y.group).filter(Boolean))];
 const g=prompt('그룹 이름 (비우면 그룹에서 뺍니다)'+(have.length?'\n있는 그룹: '+have.join(', '):''),x.group||'');
 if(g!==null)setGroup(x.id,g);
}
function drawNav(q){
 const nav=$('nav');nav.replaceChildren();
 for(const b of document.querySelectorAll('#navmode button'))b.classList.toggle('on',b.dataset.mode===navMode);
 const list=navList.filter(x=>!q||(x.title+' '+(x.dir||'')+' '+(x.group||'')).toLowerCase().includes(q));
 if(navMode==='recent'){for(const x of list)navItem(x,nav,true);return}
 const keyOf=x=>navMode==='folder'?(x.dir||''):(x.group||'');
 const groups=new Map();for(const x of list){const k=keyOf(x);if(!groups.has(k))groups.set(k,[]);groups.get(k).push(x)}
 const keys=[...groups.keys()].sort((a,b)=>(a===''?1:0)-(b===''?1:0)||groups.get(b)[0].updated-groups.get(a)[0].updated);
 for(const k of keys){
  const items=groups.get(k),fk=navMode+':'+k,closed=folded.has(fk)&&!q;
  const label=navMode==='folder'?(k?'▱ '+baseName(k):'일반 채팅'):(k?'▣ '+k:'그룹 없음');
  const h=el('div','',nav);h.className='grp'+(closed?' closed':'');h.title=k||label;
  const t=el('button',(closed?'▸ ':'▾ ')+label,h);el('em',String(items.length),t);
  t.onclick=()=>{closed?folded.delete(fk):folded.add(fk);localStorage.setItem('navFolded',JSON.stringify([...folded]));drawNav(q)};
  if(navMode==='folder'&&k){const p=el('button','＋',h);p.className='plus';p.title=baseName(k)+' 폴더에서 새 대화';
   p.onclick=async e=>{e.stopPropagation();try{const r=await api('new',{id:items[0].id,project:true,model:model.value});select(r.id)}catch(err){notice(err.message)}}}
  if(navMode==='group'){h.ondragover=e=>{e.preventDefault();h.classList.add('drop')};h.ondragleave=()=>h.classList.remove('drop');
   h.ondrop=e=>{e.preventDefault();h.classList.remove('drop');const sid=e.dataTransfer.getData('text/plain');if(sid)setGroup(sid,k)}}
  if(!closed){const box=el('div','',nav);box.className='grp-items';for(const x of items)navItem(x,box,navMode!=='folder')}
 }
 if(navMode==='group'){const n=el('button','＋ 새 그룹 (대화를 오른쪽 클릭)',nav);n.className='newgrp';
  n.onclick=()=>{const cur=navList.find(x=>x.id===id);if(cur)askGroup(cur);else notice('먼저 대화를 고르세요.')}}
}
model.onchange=async()=>{
 changing=true;model.disabled=true;notice('');
 try{if(id)await api('model',{model:model.value});localStorage.setItem('preferredModel',model.value)}
 catch(e){notice(e.message)}finally{changing=false;refresh()}
};
async function mcp(){
 const list=$('#servers');list.textContent='확인 중…';
 try{const r=await api('mcp');list.textContent=r.servers.length?'':'등록된 서버가 없습니다.';
 for(const s of r.servers)el('div',s.name+' · '+s.kind+' · '+(s.enabled?'활성':'비활성'),list)
 }catch(e){list.textContent=e.message}
}
$('#mcp').onclick=()=>{dialog.showModal();mcp()};
$('#reload').onclick=mcp;$('#close').onclick=()=>dialog.close();
$('#config').onclick=()=>api('config').catch(e=>$('#servers').textContent=e.message);
$('#rules').onclick=()=>api('rules').catch(e=>$('#servers').textContent=e.message);
if(innerWidth<740)document.body.classList.add('fold');
$('#menu').onclick=()=>document.body.classList.toggle('fold');
function notice(s){$('#notice').textContent=s;$('#notice').hidden=!s}
async function api(path,extra={}){
 const r=await fetch('/'+path,{method:'POST',headers:{'content-type':'application/json','x-session':token},body:JSON.stringify({id,...extra})});
 const data=await r.json();if(!r.ok)throw Error(data.error||'창을 닫고 Codex 77을 다시 열어 주세요.');return data
}
function el(tag,txt,parent){const n=document.createElement(tag);n.textContent=txt;parent.append(n);return n}
function reference(parent,x,label){
 try{
 const u=new URL(x.url);
 if(u.protocol!=='https:'||u.username||u.password)throw Error();
 const a=el('a',label,parent);a.href=u.href;a.target='_blank';a.rel='noopener noreferrer';a.title=x.title+' · '+u.hostname;return a
 }catch{return el('span',label,parent)}
}
function sources(b,i){
 const w=i.web;
 if(!w&&!i.lookupStatus)return;
 const foot=el('footer','',b);foot.className='evidence';
 if(!w){foot.textContent=i.lookupStatus;return}
 const group=w.sources.length?el('details','',foot):foot;
 if(group!==foot)group.className='sourceGroup';
 el(group===foot?'span':'summary',(w.sources.length?'출처 '+w.sources.length+'개':'조회 실패')+' · '+w.at+' KST · '+(w.contextual?'이전 대화에서 이어서 검색 · ':'')+w.query+(w.additional?' · 추가 검색 '+w.additional:''),group);
 for(const [k,x] of w.sources.entries()){
 const row=el('details','',group);
 const head=el('summary','',row);
 reference(head,x,'['+(k+1)+'] '+x.title);
 el('p',x.quote?x.snippet:[x.date&&x.date+' KST',(x.read?'본문 확인 · ':'')+(x.snippet||'기사 제목 기준')].filter(Boolean).join(' · '),row)
 }
}
const fmt=n=>n.toLocaleString('ko-KR');
function tokenText(t){
 return t.step+'단계 · 추론 '+(t.estimated?'약 ':'')+fmt(t.reasoning)+' / '+fmt(t.budget)+' 토큰'
}
function updateMeter(t){
 const box=$('#tokenMeter');
 box.hidden=!t?.reasoning||!t.budget;
 if(box.hidden)return;
 $('#tokenLabel').textContent=tokenText(t);
 const percent=t.reasoning/t.budget*100;
 $('#tokenPercent').textContent=(percent<1?'<1':Math.floor(percent))+'%';
 $('#tokenBar').max=t.budget;
 $('#tokenBar').value=Math.min(t.budget,t.reasoning)
}
function render(i){
 let box=$('article');
 if(i.kind==='command'){
 const d=el('details','',box);
 const warning=i.code===0&&/^(?:Invalid patch:|The command line is too long\.|\s*\+ FullyQualifiedErrorId\s*:|exit\w*=[1-9]\d*\s*$)/im.test(i.output||'');
 if(i.code!==0||warning)d.className='failed';
 const status=warning?'⚠  출력에 오류 표시 · 확인 필요   ':i.code===0?'✓  실행 완료   ':'!  실행 실패   ';
 el('summary',status+i.text.replace(/\s+/g,' ').slice(0,110),d);
 el('pre',i.text+'\n\n'+i.output+'\n종료 코드 '+i.code,d);return
 }
 const b=el('div','',box);b.className=i.kind;
 if(i.kind==='assistant')b.dataset.author=labels[i.model]||i.model||'AI';
 if(i.kind!=='assistant'){if(i.media){const g=el('div','',b);g.className='gallery';for(const f of i.media)preview(g,f)}b.append(document.createTextNode(i.text));return}
 renderMarkdown(b,i.text,i.web);
 sources(b,i)
 if(i.tokens){
 const t=i.tokens;
 const meta=el('footer',tokenText(t)+(t.input!=null?' · 입력 '+fmt(t.input):'')+(t.output!=null?' · 전체 출력 '+fmt(t.output):''),b);
 meta.className='evidence tokenStats';
 meta.title='해당 모델 호출 기준입니다. 전체 출력은 추론을 포함합니다. 약 표시는 추정치입니다.'
 }
}

let live=null,project=false;
const nearBottom=()=>section.scrollHeight-section.scrollTop-section.clientHeight<120;
function finish(){
 updateMeter(null);
 if(!live)return;
 live.ctrl.abort();clearTimeout(live.paint);live.answer.remove();
 if(live.details.hidden)live.details.remove();
 else {live.details.open=false;live.summary.textContent='생각 보기'}
 live=null
}
async function watch(started){
 const details=el('details','',$('article'));details.className='thought';details.hidden=true;details.open=true;
 const v=live={started,ctrl:new AbortController(),details,summary:el('summary','생각 중',details),body:el('div','',details),answer:el('div','',$('article'))};
 v.answer.className='assistant';v.answer.dataset.author=labels[model.value];v.answer.hidden=true;
 try{
 const res=await fetch('/stream',{method:'POST',headers:{'content-type':'application/json','x-session':token},body:JSON.stringify({id}),signal:v.ctrl.signal});
 if(!res.ok)return;
 const reader=res.body.pipeThrough(new TextDecoderStream()).getReader();let buffer='';
 while(live===v){
 const {done,value}=await reader.read();if(done||live!==v)break;
 const rows=(buffer+value).split('\n');buffer=rows.pop();
 for(const row of rows){
 const e=JSON.parse(row);if(e.started!==started)return;
 const follow=nearBottom(),scroll=v.body.scrollHeight-v.body.scrollTop-v.body.clientHeight<48;
 v.stage=e.stage+(e.step?' · '+e.step+'단계':'');
 updateMeter(e.tokens);
 if(!e.append)v.body.replaceChildren();
 if(e.thinking){details.hidden=false;v.body.append(document.createTextNode(e.thinking));if(scroll)v.body.scrollTop=v.body.scrollHeight}
 v.summary.textContent=e.stage==='생각 중'?'생각 중…':'생각 보기';
 if(!e.more||e.answer){
  v.raw=(e.more?v.raw||'':'')+(e.answer||'');
  v.answer.hidden=!v.raw;
  if(!v.paint)v.paint=setTimeout(()=>{
   v.paint=null;if(live!==v)return;
   const pinned=nearBottom();renderMarkdown(v.answer,v.raw);
   if(pinned)section.scrollTop=section.scrollHeight
  },120)
 }
 if(follow)section.scrollTop=section.scrollHeight;
 if(e.n>offset)refresh()
 }
 }
 }catch(e){if(!v.ctrl.signal.aborted)notice('실시간 연결을 다시 시도합니다.')}
 finally{if(live===v){finish();setTimeout(refresh,150)}}
}

const draftMedia=new Map();
let media=[],preparing=false;
function preview(parent,f,remove){
 const fig=el('figure','',parent),img=el('img','',fig);img.alt=fig.title=f.label;
 if(f.url)img.src=f.url;
 else api('picture',{file:f.file}).then(r=>img.src=r.url).catch(()=>img.alt='불러오기 실패');
 img.tabIndex=0;img.onclick=()=>{if(!img.src)return;$('#zoom img').src=img.src;$('#zoom p').textContent=f.label;$('#zoom').showModal()};
 img.onkeydown=e=>{if(e.key==='Enter')img.click()};
 if(remove){const b=el('button','×',fig);b.title='첨부 삭제';b.onclick=remove}
 el('figcaption',f.label,fig)
}
$('#dismiss').onclick=()=>$('#zoom').close();
function thumbnails(){
 const box=$('#previews');box.replaceChildren();box.hidden=!media.length;
 for(const f of media)preview(box,f,()=>{if(!preparing&&!pending){media.splice(media.indexOf(f),1);thumbnails()}});
 controls()
}
function mediaControls(){
 const hint=$('#mediaHint');hint.hidden=!media.length&&!preparing;
 hint.textContent=preparing?'첨부 준비 중…':media.length+'/8장 · '+(media.some(x=>x.video)?'영상은 선택된 장면만 전송 · 소리 제외 · ':'')+(labels[model.value]||model.value)+' · 전송한 이미지는 이 PC에 저장됩니다.';
 $('#attach').disabled=preparing||pending||media.length>=8;
 if(preparing){$('#new').disabled=$('#same').disabled=$('#folder').disabled=$('#pick').disabled=true;if(!id||busy!==id)send.disabled=true}
}
function jpeg(source,w,h,max){
 if(!w||!h)throw Error('이미지 크기를 확인할 수 없습니다.');
 const c=document.createElement('canvas'),scale=Math.min(1,max/Math.max(w,h));
 c.width=Math.max(1,Math.round(w*scale));c.height=Math.max(1,Math.round(h*scale));
 const ctx=c.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(source,0,0,c.width,c.height);
 const url=c.toDataURL('image/jpeg',0.9);return url.length>2900000?c.toDataURL('image/jpeg',0.72):url
}
function waitForFrame(v,type){
 return new Promise((resolve,reject)=>{
 const timer=setTimeout(fail,18000);
 function cleanup(){clearTimeout(timer);v.removeEventListener(type,ok);v.removeEventListener('error',fail)}
 function ok(){cleanup();resolve()}
 function fail(){cleanup();reject(Error('영상을 읽지 못했습니다. MP4(H.264) 또는 WebM으로 시도하세요.'))}
 v.addEventListener(type,ok);v.addEventListener('error',fail)
 })
}
async function frames(file,count){
 const v=document.createElement('video'),url=URL.createObjectURL(file),out=[];
 v.muted=true;v.preload='auto';v.playsInline=true;
 try{
 const ready=waitForFrame(v,'loadeddata');v.src=url;await ready;
 if(!Number.isFinite(v.duration)||v.duration<=0)throw Error('영상 길이를 확인할 수 없습니다.');
 const n=Math.min(count,Math.max(2,Math.ceil(v.duration*2)));
 for(let i=0;i<n;i++){
 const time=n===1?v.duration/2:(v.duration-Math.min(.08,v.duration*.1))*i/(n-1);
 if(i||time){const seek=waitForFrame(v,'seeked');v.currentTime=time;await seek}
 out.push({video:true,label:time.toFixed(2)+'초 · '+file.name,url:jpeg(v,v.videoWidth,v.videoHeight,1024)})
 }
 return out
 }finally{v.removeAttribute('src');v.load();URL.revokeObjectURL(url)}
}
async function attach(files){
 if(preparing||pending||!files.length)return;
 preparing=true;notice('');controls();
 try{
 if(files.length+media.length>8)throw Error('한 번에 최대 8장까지 전송할 수 있어요.');
 for(const [index,file] of files.entries()){
 if(file.type.startsWith('video/')||/\.(mp4|mov|webm|m4v|mkv)$/i.test(file.name)){
 media.push(...await frames(file,8-media.length-(files.length-index-1)))
 }else if(file.type.startsWith('image/')&&file.type!=='image/svg+xml'){
 const img=await createImageBitmap(file);
 try{media.push({label:file.name||'이미지',url:jpeg(img,img.width,img.height,1800)})}finally{img.close()}
 }else throw Error('이미지 또는 영상 파일을 선택해 주세요.')
 }
 }catch(e){notice(e.message)}finally{preparing=false;thumbnails();input.focus()}
}
$('#attach').onclick=()=>$('#files').click();
$('#files').onchange=e=>{attach([...e.target.files]);e.target.value=''};
document.addEventListener('paste',e=>{if(!dialog.open&&!$('#zoom').open&&e.clipboardData.files.length){e.preventDefault();attach([...e.clipboardData.files])}});
document.addEventListener('dragover',e=>{if(e.dataTransfer.types.includes('Files')){e.preventDefault();document.body.classList.add('drag')}});
document.addEventListener('dragleave',e=>{if(!e.relatedTarget)document.body.classList.remove('drag')});
document.addEventListener('drop',e=>{e.preventDefault();document.body.classList.remove('drag');attach([...e.dataTransfer.files])});

function select(x,carry=false){
 if(!carry){draftMedia.set(id,media);media=draftMedia.get(x)||[];draftMedia.delete(x)}
 else draftMedia.delete(id);
 const draft=input.value;
 if(!carry)sessionStorage.setItem('draft'+id,draft);
 else sessionStorage.removeItem('draft'+id);
 finish();id=x;if(id)sessionStorage.setItem('id',id);else sessionStorage.removeItem('id');
 input.value=carry?draft:sessionStorage.getItem('draft'+id)||'';offset=0;sig='';$('article').replaceChildren();notice('');
 online=false;thumbnails();input.oninput();
 if(innerWidth<740)document.body.classList.add('fold');refresh();input.focus()
}
function controls(){
 const stop=busy===id&&!!id;send.textContent=stop?'■':'↑';send.title=stop?'작업 중지':'보내기';
 webMode.disabled=perm.disabled=level.disabled=model.disabled=changing||pending||!!busy;
 send.disabled=changing||pending||(!stop&&(!online||!!busy||(!input.value.trim()&&!media.length)));
 $('#new').disabled=$('#same').disabled=pending||changing;
 $('#pick').disabled=$('#folder').disabled=pending||changing||stop;mediaControls()
}
async function refresh(){
 const curr=++seq;
 try{
 const d=await api('state',{offset});if(curr!==seq)return;
 server=d.server;if(!d.signedIn){$('#status').textContent='서버 연결 대기';if(!$('#signin').open)openServer(false);return}online=d.online;if(d.active&&d.active!==seenActive&&d.active!==id&&!input.value.trim()){seenActive=d.active;return select(d.active)}seenActive=d.active;busy=d.active;
 $('i').className=online?'ok':'';$('#status').textContent=online?'연결됨 · '+server.url.replace(/^https?:\/\//,''):'서버 응답 없음 · 자동 재시도 중';
 const s=d.list.find(x=>x.id===id);if(!s&&id)return select(null);
 if(JSON.stringify(Object.keys(labels))!==JSON.stringify(Object.keys(d.models))){labels=d.models;model.replaceChildren();for(const [value,text] of Object.entries(labels)){const option=el('option',text,model);option.value=value}}
 if(!changing&&!pending){const v=s?.model||localStorage.getItem('preferredModel');model.value=labels[v]?v:(labels[d.loaded]?d.loaded:Object.keys(labels)[0]||'')}
 const q=$('#search').value.trim().toLowerCase();
 const key=JSON.stringify([d.list,id,busy,q]);if(key!==sig){
 sig=key;navList=d.list;drawNav(q)}
 const near=!offset||nearBottom();project=!!s?.dir;
 perm.hidden=!project;dirNow=s?.dir||'';const pk=id+dirNow;if(project&&pk!==permKey){permKey=pk;perm.value=permOf()[dirNow]||s.perm||'safe'}
 showAsk(d.ask&&d.ask.chat===id?d.ask:null);
 $('#project').textContent=s?.title||'새 대화';
 $('#folder').textContent=project?'▱  '+s.dir.split('\\').pop():'＋ 폴더 연결';
 $('#folder').title=project?s.dir+' · 다른 프로젝트 열기':'현재 대화에 프로젝트 연결';
 $('#pick').textContent=(!project&&id)?'▱　이 대화에 폴더 연결':'▱　프로젝트 열기';
 $('#same').hidden=!project;
 document.body.classList.toggle('empty',!d.n);$('#empty').hidden=!!d.n;$('#examples').hidden=!project;
 $('h1').textContent=project?'어떤 작업을 할까요?':'무엇을 도와드릴까요?';
 $('#tip').textContent=project?s.dir:'폴더 없이 바로 대화할 수 있어요.';
 input.placeholder=project?'코드 수정이나 테스트를 요청하세요':'무엇이든 물어보세요';
 $('small').textContent=(project?'프로젝트 · 파일 수정 및 명령 실행 가능':'일반 채팅 · 폴더 없이 사용')+(webMode.value==='off'?' · 웹 검색 안 함':' · 필요시 웹 도구를 사용하며 검색어는 외부로 전송됩니다.');
 if(live&&(busy!==id||live.started!==d.started))finish();
 for(const i of d.items||[])render(i);offset=d.n||0;
 if(busy&&busy===id&&!live)watch(d.started);
 if(live)$('article').append(live.answer);
 $('#working').hidden=!busy;
 if(busy)$('#working').textContent=busy!==id?'다른 대화에서 작업 중입니다.':(d.cmd?'실행 중 · '+d.cmd:live?.stage||'모델 응답 대기 중')+' · '+Math.max(0,Math.floor((Date.now()-d.started)/1000))+'초';
 if(near)section.scrollTop=section.scrollHeight;
 controls()
 }catch(e){if(curr!==seq)return;online=false;controls();$('#status').textContent='연결 끊김';$('i').className='';notice('Codex 77을 바탕화면에서 다시 실행해 주세요.')}
}
async function launch(path){
 if(pending)return;
 const files=path==='send'?media:[],target=model.value;
 pending=true;notice('');controls();
 const prompt=input.value;
 try{let r=await api(path,{prompt:path==='send'?(prompt.trim()?prompt:'첨부 내용을 한국어로 설명해 주세요.'):'',media:files,model:target,level:level.value,webMode:webMode.value,perm:project?perm.value:undefined,project:path==='new'});
 if(files.length){media=[];draftMedia.delete(id);thumbnails()}
 if(path==='send'){if(input.value===prompt)input.value='';input.style.height='';sessionStorage.removeItem('draft'+id);section.scrollTop=section.scrollHeight}
 if(r.id&&r.id!==id)select(r.id,path==='send'||(path==='pick'&&!project))
 }catch(e){notice(e.message)}finally{pending=false;refresh();input.focus()}
}
$('#pick').onclick=$('#folder').onclick=$('#choose').onclick=()=>launch('pick');$('#new').onclick=()=>select(null);
$('#same').onclick=()=>launch('new');$('#search').oninput=refresh;
for(const b of document.querySelectorAll('#navmode button'))b.onclick=()=>{navMode=b.dataset.mode;localStorage.setItem('navMode',navMode);drawNav($('#search').value.trim().toLowerCase())};
document.onkeydown=e=>{if(e.ctrlKey&&e.altKey&&e.code==='KeyN'&&!dialog.open){e.preventDefault();$('#new').click()}};
send.onclick=()=>launch(id&&busy===id?'stop':'send');
input.oninput=()=>{input.style.height='auto';input.style.height=Math.max(55,input.scrollHeight)+'px';controls()};
input.onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing&&e.keyCode!==229){e.preventDefault();if(!busy&&!send.disabled)send.click()}};
document.querySelectorAll('#examples button').forEach(b=>b.onclick=()=>{input.value=b.textContent;input.oninput();input.focus()});
let server={url:'',saved:false},canClose=false;
function openServer(closable){
 canClose=closable;$('#server77').value=server.url||localStorage.getItem('serverUrl')||'';$('#access77').value='';
 $('#remember77').checked=closable?server.saved:true;$('#loginError').textContent='';
 $('#cancel77').hidden=!closable;$('#forget77').hidden=!server.saved;
 if(!$('#signin').open)$('#signin').showModal();
}
$('#server').onclick=()=>openServer(true);
$('#cancel77').onclick=()=>$('#signin').close();
$('#forget77').onclick=async()=>{try{await api('logout',{});server={url:'',saved:false};$('#signin').close();refresh()}catch(err){$('#loginError').textContent=err.message}};
$('#signin').oncancel=e=>{if(!canClose)e.preventDefault()};
$('#auth77').onsubmit=async e=>{
 e.preventDefault();const field=$('#access77'),url=$('#server77').value.trim(),button=e.submitter;
 button.disabled=true;$('#loginError').textContent='확인 중…';
 try{await api('login',{url,key:field.value.trim(),remember:$('#remember77').checked});localStorage.setItem('serverUrl',url);field.value='';$('#signin').close();refresh()}
 catch(err){$('#loginError').textContent=err.message==='fetch failed'?'서버에 연결할 수 없습니다. 주소와 네트워크를 확인하세요.':err.message}
 finally{button.disabled=false}
};
refresh();setInterval(refresh,1000);input.focus();
