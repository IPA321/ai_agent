'use strict';
// 로컬 모델용 도구 호환: apply_patch 문법 도구 ⇄ 함수 도구, 병렬 호출 끔 (다른 도구는 모두 그대로),
// PowerShell 명령에 UTF-8 출력 설정을 붙임, 작업 순서 지시를 덧붙임.
const PATCH_DESC='Edit files. Pass the whole patch text in `input`:\n*** Begin Patch\n*** Update File: path/to/file\n@@ (a line near the change, optional)\n unchanged line (starts with one space)\n-removed line\n+added line\n*** End Patch\nAlso "*** Add File: path" (every line starts with +) and "*** Delete File: path". Paths are relative to the working folder. The @@ line takes no line numbers (not "@@ -1,4 +1,3 @@"). Use this tool for every file edit instead of shell commands.';
const GUIDE=[
 '## Local workflow',
 '- Find the place the request is about (search the names in the request), read it, then edit it with apply_patch. Do not keep searching once the answer is in front of you.',
 '- After editing: run the project\'s check (validate) and the related tests. If something fails, fix only that.',
 '- When the request is done and checks pass, stop and report in the user\'s language: what changed, what was checked.',
 '- If a choice is truly the user\'s (taste, design direction, unclear request), stop and ask it as a short question at the end of your reply; the user answers in the next message.',
 '- Do not run long extra jobs (simulations, doc regeneration, exports) unless the user asked for them or the project rules require them for this exact change.',
 '- Shell is Windows PowerShell; output is already UTF-8. Read files with Get-Content -Encoding UTF8.'
].join('\n');
const UTF8='[Console]::OutputEncoding=[Text.Encoding]::UTF8; ';
function fixRequest(b){
 const ctx={custom:new Set(),skip:new Set()};
 if(Array.isArray(b.tools)){
  b.tools=b.tools.map(t=>{
   if(t.type!=='custom')return t;
   ctx.custom.add(t.name);
   return {type:'function',name:t.name,description:PATCH_DESC,strict:false,parameters:{type:'object',properties:{input:{type:'string',description:'the full patch text'}},required:['input']}}
  });
 }
 b.parallel_tool_calls=false;
 b.instructions=(b.instructions?b.instructions+'\n\n':'')+GUIDE;
 if(Array.isArray(b.input))b.input=b.input.map(x=>{
  if(x.type==='custom_tool_call')return {type:'function_call',call_id:x.call_id,name:x.name,arguments:JSON.stringify({input:x.input}),status:'completed'};
  if(x.type==='custom_tool_call_output')return {type:'function_call_output',call_id:x.call_id,output:typeof x.output==='string'?x.output:JSON.stringify(x.output)};
  return x
 });
 return ctx
}
function fixItem(item,ctx){
 if(!item||item.type!=='function_call')return item;
 if(ctx.custom.has(item.name)){
  let input='';try{const a=JSON.parse(item.arguments||'{}');input=a.input??a.patch??Object.values(a)[0]??''}catch{input=item.arguments||''}
  input=String(input).replace(/^@@ -\d+(,\d+)? \+\d+(,\d+)? @@ ?/gm,'@@ ').replace(/^@@ $/gm,'@@');
  return {type:'custom_tool_call',id:item.id,status:item.status||'completed',call_id:item.call_id,name:item.name,input}
 }
 if(item.name==='exec_command'){
  try{const a=JSON.parse(item.arguments||'{}');if(typeof a.cmd==='string'&&!/OutputEncoding/.test(a.cmd)){a.cmd=UTF8+a.cmd;return {...item,arguments:JSON.stringify(a)}}}catch{}
 }
 return item
}

// 글로 새어 나온 도구 호출(<tool_call>…, <call:이름>…)을 진짜 호출로 되살린다
function textCall(text){
 if(typeof text!=='string')return null;
 let m=text.match(/<tool_call>\s*<function=([\w.:-]+)>([\s\S]*?)<\/function>/);
 if(m){const args={};for(const p of m[2].matchAll(/<parameter=([\w.-]+)>\r?\n?([\s\S]*?)\r?\n?<\/parameter>/g))args[p[1]]=p[2];return {name:m[1],args}}
 m=text.match(/<tool_call>\s*(\{[\s\S]*?\})\s*<\/tool_call>/);
 if(m){try{const o=JSON.parse(m[1]);if(o.name)return {name:o.name,args:typeof o.arguments==='string'?JSON.parse(o.arguments):(o.arguments||{})}}catch{}}
 m=text.match(/<call:([\w.:-]+)>\r?\n?([\s\S]*?)\r?\n?<\/call:\1>/);
 if(m){const body=m[2].trim();try{return {name:m[1],args:JSON.parse(body)}}catch{return {name:m[1],raw:body}}}
 return null
}
let seq=0;
function rescue(item,ctx){
 if(!item||item.type!=='message')return item;
 const text=(item.content||[]).map(c=>c.text||'').join('');
 const c=textCall(text);if(!c)return item;
 const id='fc_rescued_'+Date.now()+'_'+(++seq),call_id='call_rescued_'+Date.now()+'_'+seq;
 if(ctx.custom.has(c.name)){const input=c.raw??c.args.input??c.args.patch??Object.values(c.args)[0]??'';return fixItem({type:'function_call',id,call_id,name:c.name,arguments:JSON.stringify({input}),status:'completed'},ctx)}
 const args=c.raw!==undefined?{cmd:c.raw}:c.args;
 ctx.rescued=(ctx.rescued||0)+1;
 return fixItem({type:'function_call',id,call_id,name:c.name,arguments:JSON.stringify(args),status:'completed'},ctx)
}
// SSE 한 덩어리("event:..\ndata:..")를 고쳐 돌려준다. null이면 버린다.
function rewrite(blk,ctx){
 const lines=blk.split('\n');const di=lines.findIndex(l=>l.startsWith('data:'));if(di<0)return blk;
 let e;try{e=JSON.parse(lines[di].slice(5))}catch{return blk}
 const it=e.item;
 if(e.type==='response.output_item.added'&&it?.type==='function_call'&&(ctx.custom.has(it.name)||it.name==='exec_command')){
  ctx.skip.add(it.id);
  if(ctx.custom.has(it.name))e.item={type:'custom_tool_call',id:it.id,status:'in_progress',call_id:it.call_id,name:it.name,input:''};
 }
 else if((e.type==='response.function_call_arguments.delta'||e.type==='response.function_call_arguments.done')&&ctx.skip.has(e.item_id))return null;
 else if(e.type==='response.output_item.done')e.item=rescue(fixItem(it,ctx),ctx);
 else if(e.response?.output)e.response.output=e.response.output.map(i=>rescue(fixItem(i,ctx),ctx));
 else return blk;
 lines[di]='data: '+JSON.stringify(e);
 const ei=lines.findIndex(l=>l.startsWith('event:'));if(ei>=0)lines[ei]='event: '+e.type;
 return lines.join('\n')
}
// 스트림 변환기: write(문자열 조각) → 고친 덩어리들을 out으로
function stream(ctx,out){
 let buf='';
 return {
  write(d){buf+=d;let k;while((k=buf.indexOf('\n\n'))>=0){const b=buf.slice(0,k);buf=buf.slice(k+2);const r=rewrite(b,ctx);if(r!==null)out(r+'\n\n')}},
  end(){if(buf){const r=rewrite(buf,ctx);if(r!==null)out(r)}buf=''}
 }
}
module.exports={fixRequest,stream,textCall};
