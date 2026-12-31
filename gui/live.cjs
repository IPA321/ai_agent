// Per-turn, loopback-only relay. Pass SSE bytes through unchanged to the CLI.
const http=require('node:http');
const {StringDecoder}=require('node:string_decoder');
const {randomUUID}=require('node:crypto');
const omitted='[이미지 생략 · 현재 모델은 텍스트 전용입니다.]';
function textOnly(body){
 const image=p=>['input_image','image_url','image','output_image'].includes(p?.type);
 const clean=p=>image(p)?{type:'input_text',text:omitted}:p;
 if(Array.isArray(body.tools))body.tools=body.tools.filter(t=>t.name!=='view_image'&&t.function?.name!=='view_image');
 if(Array.isArray(body.input))body.input=body.input.map(item=>{
  if(Array.isArray(item.content))item.content=item.content.map(clean);
  if(Array.isArray(item.output)&&item.output.some(image)){
   const parts=item.output.map(clean);
   item.output=parts.every(p=>typeof p.text==='string')?parts.map(p=>p.text).join('\n'):parts;
  }
  return clean(item)
 });
 return body
}
const {budgetFor,applyBudget}=require('./budget.cjs');
const compat=require('./compat.cjs');
const meter=require('./usage.cjs');
// guard(item) 이 있으면(물어보기 모드) 도구 호출을 CLI 에 넘기기 전에 허락을 기다린다. 거절된 호출은 바뀐 항목을 돌려준다.
function gated(guard,out){
 const swapped=new Map();let q=Promise.resolve();
 async function one(t){
  const lines=t.split('\n'),di=lines.findIndex(l=>l.startsWith('data:'));let e;
  try{e=JSON.parse(lines[di].slice(5))}catch{return out(t)}
  if(e.type==='response.output_item.done'&&/_call$/.test(e.item?.type||'')){
   const r=await guard(e.item);if(r===e.item)return out(t);
   swapped.set(e.item.call_id,r);e.item=r;
  }else if(swapped.size&&e.response?.output)e.response.output=e.response.output.map(i=>swapped.get(i.call_id)||i);
  else return out(t);
  lines[di]='data: '+JSON.stringify(e);out(lines.join('\n'))
 }
 return {write(t){q=q.then(()=>one(t))},end(f){q.then(f,f)}}
}
function live(vision=false,level='medium',guard=null){
 const id=randomUUID();
 const view={id,step:0,budget:budgetFor(level),thinking:'',answer:'',stage:'대기 중'};
 let generation=0;
 async function relay(req,res){
  const target=req.url.slice(('/turn/'+id).length);
  if(!['/v1/responses','/v1/models'].includes(target.split('?')[0])||!['POST','GET'].includes(req.method)){
   res.writeHead(404).end();return
  }
  const watching=target.startsWith('/v1/responses');
  const g=watching?++generation:0;
  if(watching){view.answer='';view.stage='입력 처리 중';view.step++;meter.reset(view)}
  const headers={'accept-encoding':'identity','content-type':'application/json',accept:req.headers.accept||'*/*'};
  if(req.headers['content-length'])headers['content-length']=req.headers['content-length'];
  let payload,cctx=null;
  if(watching&&req.method==='POST'){
   try{
    const chunks=[];let size=0;
    for await(const chunk of req){
     size+=chunk.length;
     if(size>128*1024*1024){res.writeHead(413).end();return}
     chunks.push(chunk)
    }
    const body=JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if(view.instructions)body.instructions=(body.instructions||'')+'\n'+view.instructions;
    const fixed=vision?body:textOnly(body);cctx=compat.fixRequest(fixed);
    payload=Buffer.from(JSON.stringify(applyBudget(fixed,view.budget)));
    headers['content-length']=payload.length;
   }catch{res.writeHead(400).end();return}
   if(res.destroyed)return
  }
  const up=require('./remote.cjs').relay(target,req.method,headers,r=>{
   const h={'content-type':r.headers['content-type']||'application/json','cache-control':'no-store'};
   res.writeHead(r.statusCode,h);
   if(watching&&h['content-type'].includes('event-stream')){
    const decoder=new StringDecoder('utf8');
    let buf='',started=false,streamType=null;
    r.on('data',chunk=>{
     if(g!==generation)return;
     const rows=(buf+decoder.write(chunk)).split('\n');buf=rows.pop();
     for(const row of rows){
      if(!row.startsWith('data:'))continue;
      let e;try{e=JSON.parse(row.slice(5))}catch{continue}
      const t=e.type;
      meter.usage(view,e.response?.usage??e.usage);
      if(t==='response.function_call_arguments.delta')view.stage='도구 호출 준비 중';
      if(typeof e.delta!=='string'||!e.delta)continue;
      if(t==='response.reasoning_text.delta'||t==='response.reasoning_summary_text.delta'){
       if(streamType&&streamType!==t)continue;streamType=t;
       meter.delta(view,e.delta);
       if(!started){if(view.thinking)view.thinking+='\n\n';started=true}
       view.thinking=(view.thinking+e.delta).slice(-60000);
       view.stage='생각 중';
      }
      if(t==='response.output_text.delta'){
       view.answer+=e.delta;view.stage='답변 작성 중';
      }
     }
    });
   }
   r.on('error',()=>res.destroy());
   if(cctx&&h['content-type'].includes('event-stream')){const d2=new StringDecoder('utf8'),g2=guard?gated(guard,t=>res.write(t)):{write:t=>res.write(t),end:f=>f()},cs=compat.stream(cctx,t=>g2.write(t));r.on('data',c=>cs.write(d2.write(c)));r.on('end',()=>{cs.write(d2.end());cs.end();g2.end(()=>res.end())})}
   else r.pipe(res);
  });
  up.on('error',()=>{if(!res.headersSent)res.writeHead(502);res.end()});
  res.on('close',()=>up.destroy());if(payload)up.end(payload);else req.pipe(up)
 }
 return {view,relay,clearAnswer(){view.answer='';view.stage='작업 중';generation++}}
}
module.exports=live;
