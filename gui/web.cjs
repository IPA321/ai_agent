'use strict';
const {kst,safe}=require('./context.cjs');
const entities={amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:' '};
function decode(s){return s.replace(/&(#x[\da-f]+|#\d+|\w+);/gi,(a,k)=>{
 if(k[0]!=='#')return entities[k]||a;
 const n=k[1]==='x'?parseInt(k.slice(2),16):Number(k.slice(1));
 return n>0&&n<=0x10ffff?String.fromCodePoint(n):''
})}
function clean(s){return decode(s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g,'$1').replace(/<[^>]*>/g,' ')).replace(/<[^>]*>/g,' ').replace(/\s+/g,' ').trim()}
function source(title,url,snippet,date){
 try{
 const u=new URL(decode(url),'https://duckduckgo.com');
 const link=u.hostname==='duckduckgo.com'&&u.searchParams.has('uddg')?new URL(u.searchParams.get('uddg')):u;
 if(link.protocol!=='https:'||link.username||link.password||!link.hostname.includes('.')||/^\d|\.local$|(^|\.)duckduckgo\.com$/.test(link.hostname))return;
 if(!title||!url||link.href.length>2200)return;
 return {title:clean(title).slice(0,160),url:link.href,snippet:clean(snippet||'').slice(0,480),date}
 }catch{}
}
function rss(xml,news){
 return [...xml.matchAll(/<item>([\s\S]*?)<\/item>/gi)].map(([,t])=>{
 const field=k=>t.match(new RegExp('<'+k+'>([\\s\\S]*?)</'+k+'>','i'))?.[1]||'';
 const d=Date.parse(field('pubDate'));
 if(news&&(!Number.isFinite(d)||Date.now()-d>3*86400000||d>Date.now()+600000))return;
 return source(field('title'),field('link'),news?'':field('description'),news?kst(d):undefined)
 }).filter(Boolean)
}
function duck(html){
 const out=[];let title,url;
 for(const [,cls,href,text] of html.matchAll(/<a[^>]+class="result__(a|snippet)"[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi)){
 if(cls==='a'){title=text;url=href}
 else if(url){out.push(source(title,url,text));url=null}
 }
 return out.filter(Boolean)
}
async function get(url,signal){
 const r=await fetch(url,{headers:{'User-Agent':'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/133.0.0.0 Safari/537.36','Accept-Language':'ko-KR,ko;q=0.9'},redirect:'error',signal:AbortSignal.any([signal,AbortSignal.timeout(5500)])});
 if(!r.ok)throw Error('검색 연결 실패');
 const chunks=[];let n=0;
 for await(const chunk of r.body){n+=chunk.length;if(n>2500000)throw Error('응답 크기 초과');chunks.push(chunk)}
 return Buffer.concat(chunks).toString('utf8')
}
async function quote(symbol,signal){
 if(!safe(symbol))throw Error('invalid symbol');
 const norm=s=>String(s).normalize('NFKC').replace(/\s+/g,'').toUpperCase();
 const matches=await Promise.all(['index','stock'].map(async type=>{
  const data=JSON.parse(await get('https://ac.stock.naver.com/ac?q='+encodeURIComponent(symbol)+'&target='+type,signal));
  return data.items?.find(x=>x.category===type&&x.url?.startsWith('/domestic/'+type+'/')&&/^[A-Z0-9]{1,18}$/.test(x.code)&&[x.name,x.code].some(v=>norm(v)===norm(symbol)))
 }));
 const hit=matches.find(Boolean);
 if(!hit)throw Error('종목을 일치시킬 수 없습니다.');
 const {name,code:id}=hit,index=hit.category==='index',key=hit.category+'/'+id;
 const j=JSON.parse(await get('https://m.stock.naver.com/api/'+key+'/basic',signal));
 const when=Date.parse(j.localTradedAt);
 if(!Number.isFinite(when)||when>Date.now()+120000||Date.now()-when>10*86400000||j.itemCode!==id||![j.closePrice,j.fluctuationsRatio,j.compareToPreviousClosePrice].every(x=>/^[+-]?[\d,]+(?:\.\d+)?$/.test(String(x))))throw Error('시세 검증 실패');
 const date=kst(when);
 const status=j.marketStatus==='OPEN'?(Date.now()-when>600000?'지연 시세':'장중'):'최근 거래';
 const value=j.closePrice+(index?'포인트':'원');
 return {title:'네이버페이 증권 · '+name,url:'https://m.stock.naver.com/domestic/'+key,date,
 snippet:name+' '+value+' · 전일 대비 '+j.compareToPreviousClosePrice+' ('+j.fluctuationsRatio+'%) · '+date+' KST '+status,quote:true}
}
async function lookup(p,signal){
 const quiet=promise=>promise.catch(()=>null);
 async function search(text,newsMode){
 if(newsMode){
 const data=await quiet(get('https://news.google.com/rss/search?q='+encodeURIComponent(text+' when:1d')+'&hl=ko&gl=KR&ceid=KR:ko',signal));
 const news=data?rss(data,true):[];
 if(news.length)return news.sort((a,b)=>b.date.localeCompare(a.date))
 }
 const q=encodeURIComponent(text);
 const [ddg,bing]=await Promise.all([quiet(get('https://html.duckduckgo.com/html/?q='+q,signal)),quiet(get('https://www.bing.com/search?format=rss&q='+q,signal))]);
 const a=duck(ddg||''),b=rss(bing||'',false);
 return [...a.slice(0,3),...b.slice(0,4),...a.slice(3),...b.slice(4)]
 }
 const [quotes,links]=await Promise.all([Promise.all(p.ids.map(sym=>quiet(quote(sym,signal)))),p.direct?[]:quiet(search(p.query,p.news))]);
 signal.throwIfAborted();
 const sources=quotes.filter(Boolean),seen=new Set(sources.map(x=>x.url));
 const web={query:p.query,at:kst(),sources,contextual:!!p.context};
 function add(entries,limit){
  for(const x of entries||[]){if(!seen.has(x.url)&&sources.length<limit){sources.push(x);seen.add(x.url)}}
 }
 add(links,6);
 const missing=quotes.some(x=>!x);
 web.at=kst();
 if(!sources.length||(p.direct&&missing))return {web,failed:true,answer:'요청한 '+(quotes.length?'시세를':'웹 자료를')+' 확인하지 못했습니다. 확인되지 않은 수치는 제공하지 않습니다. 잠시 후 다시 조회해 주세요.'};
 if(missing)web.missingQuote=true;
 if(p.direct||sources.every(x=>x.quote))return {web,answer:sources.map((x,i)=>x.snippet+' ['+(i+1)+']').join('\n')+(p.direct?'':'\n추가 분석에 필요한 자료는 확인하지 못했습니다.')};
 return {web}
}
module.exports={lookup,kst,rss,duck,quote,clean};
