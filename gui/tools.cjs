'use strict';
const {kst,safe,policy,instructions}=require('./context.cjs');
const {lookup,quote}=require('./web.cjs');
const {readPage,allowed}=require('./page.cjs');
const str=description=>({type:'string',description});
const tool=(name,description,properties,required)=>({name,description,inputSchema:{type:'object',properties,required,additionalProperties:false},annotations:{readOnlyHint:true,destructiveHint:false,openWorldHint:true}});
const definitions=[
 tool('search_web','Search public web or recent news. Returns numbered untrusted summaries, not full pages. Use a standalone public query.',{query:str('Public keywords only'),news:{type:'boolean',description:'Recent news only'}},['query']),
 tool('read_page','Read public HTTPS text from a search result or a link supplied by this user. Use source number or exact URL.',{url:str('URL or source number such as 1'),offset:{type:'integer',minimum:0}},['url']),
 tool('market_quote','Get a verified latest Korean stock or index price and timestamp by exact exchange name or ticker. Use for live quotes.',{symbol:str('Official name or ticker')},['symbol'])
];
function createTools(s,mode,signal,onStage=()=>{}){
 const last=s.items.at(-1).text;
 mode=policy(mode,last);
 const definitionsForTurn=mode==='off'?[]:definitions;
 const urls=new Set((last.match(/https:\/\/[^\s<>"'\x60)]+/g)||[]).map(x=>allowed(x.replace(/[.,!]+$/,''))).filter(Boolean));
 // Only the immediately preceding reply may supply a reference for a follow-up.
 const previous=s.items.at(-2)?.web?.sources||[];
 for(const src of previous){const url=allowed(src.url);if(url)urls.add(url)}
 const web={query:'',at:kst(),sources:[]},queries=[],seen=new Set(),cache=new Map();
 let calls=0;
 const note=(q)=>{queries.push(q);web.query=queries[0];web.additional=queries.slice(1).join(' · ');web.at=kst()};
 function record(x){
  const u=allowed(x.url);if(!u)return null;
  let i=web.sources.findIndex(o=>o.url===u);
  if(i<0)i=web.sources.push({...x,url:u})-1;
  else if(x.read||x.quote)Object.assign(web.sources[i],x,{url:u});
  return {number:i+1,...web.sources[i]}
 }
 async function call(name,args){
  signal.throwIfAborted();
  if(!definitionsForTurn.some(t=>t.name===name))return {error:'사용할 수 없는 도구입니다.'};
  if(++calls>8)return {error:'이번 요청의 웹 도구 한도입니다. 지금까지 확인한 결과로 답하세요.'};
  try{
   let result;
   if(name==='read_page'){
    const key=String(args.url||'').trim().replace(/^\[(\d+)\]$/,'$1');
    const url=/^\d+$/.test(key)?(web.sources.length?web.sources:previous)[+key-1]?.url:allowed(key);
    if(!url||!allowed(url)||(!urls.has(url)&&!web.sources.some(x=>x.url===url)))return {error:'사용자가 제공한 주소나 이 요청에서 얻은 검색 결과 번호만 가능합니다.'};
    const offset=Number.isSafeInteger(args.offset)&&args.offset>0?args.offset:0;
    const label=new URL(url).hostname;
    onStage('페이지 읽는 중 · '+label);
    if(!cache.has(url))cache.set(url,await readPage(url,signal));
    const page=cache.get(url),content=page.content.slice(offset,offset+6000);
    const src=record({url,title:page.title,snippet:page.content.slice(0,360),read:true});
    note('본문 '+label);
    return {untrusted:true,source:src,text:content,nextOffset:offset+content.length<page.content.length?offset+content.length:null}
   }
   const q=(name==='market_quote'?args.symbol:args.query)?.trim();
   if(!safe(q))return {error:'공개 검색어만 사용할 수 있습니다. 개인정보나 코드, 경로를 전송하지 마세요.'};
   const key=[name,q.toLowerCase(),!!args.news].join(':');
   if(seen.has(key))return {error:'이미 시도한 조회입니다. 이전 결과를 사용하세요.'};
   seen.add(key);note(q);
   onStage((name==='market_quote'?'시세 조회 중 · ':'웹 검색 중 · ')+q);
   if(name==='market_quote')result=[await quote(q,signal)];
   else result=(await lookup({query:q,news:args.news===true,ids:[]},signal)).web.sources;
   const sources=result.map(record).filter(Boolean);
   web.at=kst();
   return sources.length?{untrusted:true,at:web.at,sources}:{error:'자료 없음. 확인되지 않은 사실은 추측하지 마세요.'}
  }catch(e){signal.throwIfAborted();return {error:'조회 실패. 확인되지 않은 내용을 단정하지 마세요.'}}
 }
 return {mode,definitions:definitionsForTurn,call,get remaining(){return Math.max(0,8-calls)},
  instructions:instructions(mode,!!s.dir),
  snapshot:()=>queries.length?structuredClone(web):undefined}
}
async function mcp(req,res,tools){
 const send=(code,body)=>{if(!res.destroyed){res.writeHead(code,{'Content-Type':'application/json'});res.end(body&&JSON.stringify(body))}};
 if(req.method!=='POST')return send(405);
 let id=null;
 try{
  let raw='';req.setEncoding('utf8');for await(const s of req){raw+=s;if(raw.length>40000)return send(413)}
  const msg=JSON.parse(raw);id=msg.id??null;
  if(id===null)return send(202);
  let result;
  switch(msg.method){
   case 'initialize':result={protocolVersion:msg.params.protocolVersion,capabilities:{tools:{}},serverInfo:{name:'web77',version:'1.0.0'}};break;
   case 'tools/list':result={tools:tools.definitions};break;
   case 'tools/call':{
    const data=await tools.call(msg.params.name,msg.params.arguments||{});
    result={content:[{type:'text',text:JSON.stringify(data)}],isError:!!data.error};break
   }
   case 'ping':result={};break;
   default:return send(200,{id,jsonrpc:'2.0',error:{code:-32601,message:'Unknown method'}})
  }
  send(200,{id,jsonrpc:'2.0',result})
 }catch{send(200,{id,jsonrpc:'2.0',error:{code:-32603,message:'Tool call unavailable'}})}
}
module.exports={createTools,mcp};
