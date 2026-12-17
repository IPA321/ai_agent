'use strict';
const https=require('node:https'),dns=require('node:dns').promises,net=require('node:net');
const {clean}=require('./web.cjs');
const blocked=new net.BlockList();
for(const range of ['0/8','10/8','100.64/10','127/8','169.254/16','172.16/12','192.0.0/24','192.0.2/24','192.88.99/24','192.168/16','198.18/15','198.51.100/24','203.0.113/24','224/3']){
 const [base,bits]=range.split('/');blocked.addSubnet(base.split('.').concat(['0','0','0']).slice(0,4).join('.'),+bits)
}
function allowed(raw){
 try{
 const u=new URL(raw);
 if(u.protocol!=='https:'||u.port||u.username||u.password||!u.hostname.includes('.')||net.isIP(u.hostname)||/\.(?:local|internal|localhost|lan|home|invalid|test)\.?$/i.test(u.hostname)||raw.length>2100||/[?&](?:token|password|key|sig|auth|code|session|access_token|signature)=/i.test(raw))return null;
 u.hash='';return u.href
 }catch{return null}
}
async function readPage(raw,signal){
 const url=allowed(raw);
 if(!url)throw Error('공개 HTTPS 주소만 읽을 수 있습니다.');
 const timer=AbortSignal.any([signal,AbortSignal.timeout(9500)]);
 const timeout=new Promise((_,reject)=>timer.addEventListener('abort',()=>reject(timer.reason),{once:true}));
 async function get(href,n){
  const u=new URL(href);
  const ips=await dns.resolve4(u.hostname);
  if(!ips.length||ips.some(x=>blocked.check(x)))throw Error('공개 주소를 확인할 수 없습니다.');
  timer.throwIfAborted();
  const r=await new Promise((resolve,reject)=>{
   https.get(u,{agent:false,family:4,lookup:(h,o,cb)=>cb(null,ips[0],4),signal:timer,headers:{'User-Agent':'Mozilla/5.0 (compatible; Codex77Reader/1.0)','Accept':'text/html,text/plain,application/xhtml+xml','Accept-Encoding':'identity'}},resolve).on('error',reject)
  });
  r.on('error',()=>{});
  if(r.statusCode>=300&&r.statusCode<400&&r.headers.location&&n<3){
   r.destroy();const next=allowed(new URL(r.headers.location,u).href);if(next)return get(next,n+1)
  }
  if(r.statusCode!==200||!/^text\/(html|plain|markdown)|^application\/xhtml\+xml/i.test(r.headers['content-type']||'')){r.destroy();throw Error('읽을 수 있는 공개 문서가 아닙니다.')}
  const chunks=[];let bytes=0;
  for await(const c of r){bytes+=c.length;if(bytes>2300000)break;chunks.push(c)}
  let html=Buffer.concat(chunks).toString('utf8');
  const title=clean(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]||u.hostname).slice(0,180);
  html=html.replace(/<(script|style|noscript|nav|svg|footer|form|header)\b[^>]*>[\s\S]*?<\/\1>/gi,' ');
  const content=clean(html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i)?.[1]||html);
  if(!content)throw Error('본문을 찾을 수 없습니다.');
  return {url:href,title,content}
 }
 return Promise.race([timeout,get(url,0)])
}
module.exports={allowed,readPage,blocked};

