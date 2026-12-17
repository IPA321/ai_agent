'use strict';
// LLM 서버 연결. 주소와 API 키는 설정 화면에서 받고, "저장"을 고르면
// Windows DPAPI(현재 사용자 전용 암호화)로 암호화해 account.dat 에 보관한다.
const http=require('node:http'),https=require('node:https'),fs=require('node:fs'),path=require('node:path');
const {execFile}=require('node:child_process');
const home=path.join(process.env.LOCALAPPDATA,'Codex77-Desktop');
const store=path.join(home,'account.dat');
const ps=path.join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe');
let base=null,key='';

function dpapi(mode,input){
 const body=mode==='protect'
  ?"[Convert]::ToBase64String([Security.Cryptography.ProtectedData]::Protect([Text.Encoding]::UTF8.GetBytes($i),$null,$s))"
  :"[Text.Encoding]::UTF8.GetString([Security.Cryptography.ProtectedData]::Unprotect([Convert]::FromBase64String($i),$null,$s))";
 const code="Add-Type -AssemblyName System.Security;$i=[Console]::In.ReadToEnd().Trim();$s=[Security.Cryptography.DataProtectionScope]::CurrentUser;"+body;
 return new Promise((ok,fail)=>{
  const p=execFile(ps,['-NoProfile','-NonInteractive','-Command',code],{windowsHide:true,encoding:'utf8',timeout:20000},(e,out)=>e?fail(Error('키 저장소를 처리하지 못했습니다.')):ok(out.trim()));
  p.stdin.end(input);
 });
}
// "example.com", "https://example.com/", "https://example.com/v1" 모두 받아서 끝의 /v1 과 / 를 뗀다.
function normalize(value){
 let s=String(value||'').trim();
 if(!s)throw Error('서버 주소를 입력하세요.');
 if(!/^https?:\/\//i.test(s))s='https://'+s;
 let u;try{u=new URL(s)}catch{throw Error('서버 주소 형식을 확인하세요.')}
 if(!['http:','https:'].includes(u.protocol)||u.username||u.password||u.search||u.hash)throw Error('서버 주소 형식을 확인하세요.');
 return new URL(u.origin+u.pathname.replace(/\/+$/,'').replace(/\/v1$/,''));
}
const prefix=u=>u.pathname.replace(/\/$/,'');
async function probe(u,k){
 const r=await fetch(u.origin+prefix(u)+'/v1/models',{headers:k?{authorization:'Bearer '+k}:{},redirect:'error',signal:AbortSignal.timeout(15000)});
 if(!r.ok||!(await r.json()).data?.length)throw Error('연결 실패 · 서버 주소와 API 키를 확인하세요.');
}
async function login(url,value,remember){
 const u=normalize(url);let candidate=String(value||'').trim().replace(/^Bearer +/i,'');
 // 같은 서버에서 키 칸을 비워 두면 지금 쓰는 키를 그대로 쓴다 (저장 여부만 바꿀 때).
 if(!candidate&&base&&base.href===u.href)candidate=key;
 if(candidate&&!/^[!-~]{1,512}$/.test(candidate))throw Error('API 키를 확인하세요.');
 await probe(u,candidate);
 base=u;key=candidate;
 if(remember)fs.writeFileSync(store,await dpapi('protect',JSON.stringify({url:u.href,key})));
 else fs.rmSync(store,{force:true});
}
// 시작할 때 저장된 연결을 불러온다. 서버가 꺼져 있어도 값은 쓰고, 온라인 여부는 주기 점검이 판단한다.
async function restore(){
 try{const x=JSON.parse(await dpapi('unprotect',fs.readFileSync(store,'utf8')));base=normalize(x.url);key=String(x.key||'')}catch{}
}
function logout(){base=null;key='';fs.rmSync(store,{force:true})}
const auth=()=>key?{authorization:'Bearer '+key}:{};
function request(p,opts={}){
 if(!base||!['/v1/models','/v1/chat/completions'].includes(p))throw Error('서버에 연결하세요.');
 return fetch(base.origin+prefix(base)+p,{...opts,redirect:'error',headers:{...opts.headers,...auth()}});
}
function relay(p,method,headers,callback){
 if(!base||!['/v1/responses','/v1/models'].includes(p.split('?')[0]))throw Error('연결을 확인하세요.');
 const lib=base.protocol==='http:'?http:https;
 return lib.request({hostname:base.hostname,port:base.port||(base.protocol==='http:'?80:443),path:prefix(base)+p,method,headers:{...headers,...auth()}},callback);
}
module.exports={login,restore,logout,request,relay,ready:()=>!!base,info:()=>({url:base?(base.origin+prefix(base)):'',saved:fs.existsSync(store)})};
