const {spawn}=require('node:child_process');
const path=require('node:path'), readline=require('node:readline');
const home=path.join(process.env.LOCALAPPDATA,'Codex77-Desktop');
const base=path.join(home,'package','vendor','x86_64-pc-windows-msvc');
// 모델 목록은 서버의 /v1/models 에서 채운다 (register).
const models={};
const fs=require('node:fs'),catalogPath=path.join(home,'models_local.json');
// 서버에 새로 생긴 모델을 목록과 카탈로그에 추가한다 (카탈로그가 없으면 Codex가 apply_patch를 안 보낸다)
function register(id,engine){
 if(typeof id!=='string'||!/^[\w.\-]{1,120}$/.test(id))return false;
 if(!Object.hasOwn(models,id))models[id]=id+(engine?' · '+engine:'');
 try{
  const cat=JSON.parse(fs.readFileSync(catalogPath,'utf8'));
  if(!cat.models.some(m=>m.slug===id)){
   const t=structuredClone(cat.models[0]);t.slug=id;t.display_name=id;t.description=id;
   cat.models.push(t);fs.writeFileSync(catalogPath+'.tmp',JSON.stringify(cat,null,1));fs.renameSync(catalogPath+'.tmp',catalogPath);
  }
 }catch{}
 return true;
}
function run(dir,thread,input,emit,done,model,relay,images=[],webUrl) {
 if(!Object.hasOwn(models,model))throw Error('지원하지 않는 모델입니다.');
 const env={...process.env};
 for(const k of Object.keys(env)) if(/^(CODEX_|OPENAI_|ANTHROPIC_|AZURE_OPENAI_|GITHUB_TOKEN|GH_TOKEN)/i.test(k)) delete env[k];
 env.CODEX_HOME=home;
 env.Path=path.join(base,'codex-path')+';'+(env.Path||env.PATH).split(';').filter(x=>!x.toLowerCase().includes('codexprimaryruntime')).join(';');
 const args=['exec','--json','--skip-git-repo-check','--sandbox','workspace-write'];
 if(relay)args.push('-c','model_providers.llm77.base_url='+JSON.stringify(relay));
 if(webUrl)args.push('-c','mcp_servers.web77.url='+JSON.stringify(webUrl));
 if(thread)args.push('resume','--model',model,thread);
 else args.push('--model',model);
 for(const image of images)args.push('--image',image);
 args.push('-');
 const proc=spawn(path.join(base,'bin','codex.exe'),args,{cwd:dir,env,windowsHide:true});
 let err='';
 proc.stderr.on('data',b=>err=(err+b).slice(-2500));
 proc.on('error',e=>err=e.message);
 readline.createInterface({input:proc.stdout}).on('line',s=>{let e;try{e=JSON.parse(s)}catch{return}emit(e)});
 proc.on('close',code=>done(code,err)); proc.stdin.on('error',()=>{});proc.stdin.end(input+'\n');
 return proc;
}
module.exports={run,home,models,register};
