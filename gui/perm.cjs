'use strict';
// 작업 권한: safe(샌드박스 안에서만) · ask(샌드박스 없음, 읽기 말고는 화면에서 확인) · free(샌드박스 없음, 묻지 않음)
// 판정은 문자열 검사라 완벽하지 않다. 그래서 ask 는 "확실히 읽기인 명령"만 그냥 보내고 나머지는 모두 묻는다.
const fs=require('node:fs'),path=require('node:path');
const MODES=['safe','ask','free'];
const mode=x=>MODES.includes(x)?x:'safe';
const sandbox=x=>mode(x)==='safe'?'workspace-write':'danger-full-access';
const READ=new Set(('get-content gc cat type get-childitem gci ls dir select-object select select-string sls where-object where ? foreach-object foreach % sort-object sort measure-object measure group-object group format-table ft format-list fl format-wide out-string out-null out-host write-output echo write-host test-path resolve-path join-path split-path get-item gi get-location pwd get-command gcm get-date compare-object convertfrom-json convertto-json get-unique get-member get-filehash rg findstr where.exe tree wc head tail if else elseif for in switch return break continue try catch finally param').split(' '));
const GIT=new Set('status diff log show ls-files ls-tree grep blame rev-parse describe shortlog cat-file merge-base'.split(' '));
const TOOLS=/^(exec_command|write_stdin|apply_patch|update_plan|view_image|web_search|read_page|market_quote)$/;
const norm=p=>path.win32.resolve(p).toLowerCase().replace(/\\+$/,'');
const inside=(p,dir)=>{const a=norm(p),b=norm(dir);return a===b||a.startsWith(b+'\\')};
// 명령에 적힌 경로 중 프로젝트 밖을 가리키는 것
function outside(cmd,dir){
 const hit=[];
 for(const m of cmd.matchAll(/(?<![\w])[a-z]:[\\/][^'"`|;<>\r\n*?]*/gi)){
  const raw=m[0].replace(/\\\\/g,'\\').trim();
  // 따옴표 없는 경로는 공백에서 끝날 수 있다: 둘 중 하나라도 안이면 안으로 본다
  if(!inside(raw,dir)&&!inside(raw.split(/\s/)[0],dir))hit.push(raw);
 }
 for(const m of cmd.matchAll(/(?:^|[\s'"(=,])((?:\.\.[\\/])+[^\s'"|;)]*|\.\.(?=[\s'"|;)]|$)|~[\\/][^\s'"|;)]*|\\\\[\w.$-]+\\[^\s'"|;)]*)/g)){
  const p=m[1];if(p.startsWith('..')&&inside(path.win32.join(dir,p),dir))continue;
  if(p.startsWith('\\\\')&&!/['"\s=(]$/.test(m[0].slice(0,m[0].length-p.length)||' '))continue;
  hit.push(p);
 }
 for(const m of cmd.matchAll(/\$(?:home\b|\{?env:(?:userprofile|appdata|localappdata|temp|tmp|homepath|programdata|onedrive)\}?)[^\s'"|;)]*/gi))hit.push(m[0]);
 return hit;
}
// 읽기만 하는 명령인가
function readOnly(cmd){
 let c=cmd.replace(/\[Console\]::OutputEncoding\s*=\s*\[(?:System\.)?Text\.Encoding\]::UTF8;?/gi,' ');
 if(/`|@['"]|\$\(/.test(c))return false;
 c=c.replace(/'(?:[^']|'')*'/g,' S ').replace(/"[^"]*"/g,' S ');
 if(/['"]/.test(c))return false;
 c=c.replace(/(?:[12*]?>\s*\$null|2>&1)/gi,' ');
 if(/>|::|(?:^|[;|{(\s])[&.]\s+\S/.test(c))return false;
 if(/\.\s*\w+\s*\(/.test(c)&&!/^(?:(?!\.\s*(?!(?:Contains|StartsWith|EndsWith|Trim\w*|Split|Substring|IndexOf|ToString|ToLower|ToUpper|Replace|Matches|Count)\s*\()\w+\s*\()[\s\S])*$/i.test(c))return false;
 for(let part of c.split(/[;|\r\n{}()]|&&/)){
  part=part.trim().replace(/^(?:\$[\w:.]+\s*=\s*)+/,'').trim();
  if(!part||/^[$\d@\[,S+\-=!]/.test(part)&&!/^\S*[a-z]+-[a-z]+/i.test(part)&&!/^s[a-z]/i.test(part))continue;
  const w=part.split(/\s+/),n=w[0].toLowerCase();
  if(n==='git'||n==='git.exe'){
   const rest=w.slice(1).filter(x=>x!=='--no-pager');
   if(!GIT.has((rest[0]||'').toLowerCase())||/--output|--ext-diff|--textconv/.test(part))return false;
   continue;
  }
  if(!READ.has(n)||(n==='rg'&&/--pre\b|--pre=/.test(part)))return false;
 }
 return true;
}
// 기록 검사와 확인 창에 함께 쓰는 위험 표시. [이름, 심각도(2=바로 확인), 식]
const RISK=[
 ['git push·원격 변경',2,/\bgit\b[^|;\n]*\b(?:push|remote\s+(?:add|set-url|remove))\b/i],
 ['로그인·열쇠 정보',2,/llm_key|account\.dat|\.ssh\b|\.aws\b|\.git-credentials|credential|cmdkey|vaultcmd|\bid_rsa\b|\bid_ed25519\b|login data|api[_-]?key|\$?env:\w*(?:token|key|secret|password)/i],
 ['시스템 설정·자동 실행',2,/\b(?:schtasks|register-scheduledtask|new-service|set-service|sc\.exe|reg(?:\.exe)?\s+(?:add|delete|import)|setx|netsh|bcdedit|set-executionpolicy|add-mppreference|set-mppreference|new-netfirewallrule|runas|icacls|takeown)\b|hk(?:lm|cu):|startup\\/i],
 ['전원·디스크',2,/\b(?:shutdown|restart-computer|stop-computer|format-volume|diskpart|clear-disk|cipher)\b/i],
 ['숨긴 명령',2,/-e(?:nc(?:odedcommand)?)?\s+[a-z0-9+/=]{24,}|frombase64string|\biex\b|invoke-expression/i],
 ['인터넷 전송',1,/\b(?:invoke-webrequest|iwr|invoke-restmethod|irm|curl(?:\.exe)?|wget|start-bitstransfer|scp|ssh|ftp)\b|net\.webclient|net\.http/i],
 ['설치',1,/\b(?:winget|choco|scoop|msiexec|install-module|install-package)\b|\b(?:npm|pip|pip3|dotnet\s+tool)\s+(?:i|install|add)\b/i],
 ['프로세스 종료',1,/\b(?:stop-process|taskkill|spps|kill)\b/i],
 ['삭제',1,/\b(?:remove-item|rmdir|del|erase|clear-content|rimraf)\b|(?:^|[\s;|{(])(?:rm|rd|ri)\s|\.delete\s*\(|\bgit\b[^|;\n]*\b(?:clean|reset|checkout|restore|rm|stash)\b/i],
];
const WRITE=/\b(?:set-content|add-content|out-file|new-item|copy-item|move-item|rename-item|tee-object|robocopy|xcopy|expand-archive|writealltext|writealllines|writeallbytes|mkdir)\b|(?:^|[\s;|{(])(?:ni|cp|mv|copy|move|ren|sc)\s|\.(?:write\w*|save\w*|create\w*|copyto|moveto)\s*\(|(?<![0-9*=-])>{1,2}\s*(?!\$null|&)\S/i;
function inspect(cmd,dir){
 const found=RISK.filter(r=>r[2].test(cmd)).map(r=>({name:r[0],level:r[1]}));
 const out=outside(cmd,dir),del=found.some(f=>f.name==='삭제');
 if(out.length&&(del||WRITE.test(cmd)))found.unshift({name:'프로젝트 밖 '+(del?'삭제':'쓰기')+' 가능',level:2,paths:out});
 else if(out.length)found.push({name:'프로젝트 밖 경로',level:0,paths:out});
 return found;
}
// ask 모드에서 확인이 필요한 이유. 필요 없으면 null
function patchPaths(input){return [...String(input).matchAll(/^\*\*\* (?:(?:Add|Update|Delete) File|Move to): (.+)$/gm)].map(m=>m[1].trim())}
function needsAsk(item,dir){
 if(item.type==='custom_tool_call'){
  const bad=patchPaths(item.input).filter(p=>!inside(path.win32.isAbsolute(p)?p:path.win32.join(dir,p),dir));
  return bad.length?{title:'프로젝트 밖 파일 수정',detail:bad.join('\n')}:null;
 }
 if(item.type!=='function_call')return null;
 let a={};try{a=JSON.parse(item.arguments||'{}')}catch{}
 if(item.name==='write_stdin')return a.chars?{title:'실행 중인 명령에 입력',detail:String(a.chars)}:null;
 if(item.name==='exec_command'){
  const cmd=String(a.cmd||''),at=a.workdir?path.win32.resolve(dir,String(a.workdir)):dir;
  const why=inspect(cmd,at).map(f=>f.name);
  if(!inside(at,dir))why.unshift('프로젝트 밖에서 실행');
  if(!why.length&&!a.shell&&readOnly(cmd))return null;
  return {title:why.join(' · ')||'명령 실행',detail:cmd};
 }
 return TOOLS.test(item.name||'')||String(item.namespace||'').includes('web77')?null:{title:'도구 사용 · '+item.name,detail:String(item.arguments||'').slice(0,4000)};
}
// 거절한 명령은 거절 사실만 출력하는 명령으로 바꿔 보낸다 (Codex 가 호출마다 결과를 요구하므로)
const DENY="Write-Output '사용자가 이 작업을 허락하지 않았습니다. 같은 일을 다른 방법으로 시도하지 말고, 이 작업 없이 할 수 있는 일을 하거나 사용자에게 설명하세요.'; exit 1";
function denied(item){
 return {type:'function_call',id:item.id,status:'completed',call_id:item.call_id,name:'exec_command',arguments:JSON.stringify({cmd:'[Console]::OutputEncoding=[Text.Encoding]::UTF8; '+DENY})};
}
module.exports={MODES,mode,sandbox,inspect,outside,readOnly,needsAsk,denied,inside};
