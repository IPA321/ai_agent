'use strict';
// Render only known tokens. Raw HTML and remote images never enter the page.
const renderMarkdown=(()=>{
 const md=window.markdownit({html:false,linkify:false,breaks:true,maxNesting:32});
 // Allow punctuation inside bold text next to unspaced CJK words.
 const cjk=/[\p{Script=Hangul}\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u;
 md.inline.State=class extends md.inline.State{
  scanDelims(pos,splitWord){
   const run=super.scanDelims(pos,splitWord);
   if(run.length===2&&this.src[pos]==='*'){
    const before=this.src[pos-1],after=this.src[pos+2];
    if(cjk.test(after)&&/\p{P}/u.test(before))run.can_close=true;
    if(cjk.test(before)&&/\p{P}/u.test(after))run.can_open=true;
   }
   return run
  }
 };
 const blocks=new Set(['p','h1','h2','h3','h4','h5','h6','ul','ol','li','strong','em','s','blockquote','table','thead','tbody','tr','td','th','a']);
 function plain(parent,text,web){
  for(const part of text.split(/(\[\d{1,4}\]|<br\s*\/?>)/gi)){
   if(!part)continue;
   if(/^<br\s*\/?>$/i.test(part)){el('br','',parent);continue}
   const m=part.match(/^\[(\d+)\]$/),src=m&&web?.sources?.[Number(m[1])-1];
   if(src&&!parent.closest('a')){
    const a=reference(parent,src,part);a.className='citation';a.setAttribute('aria-label','출처 '+m[1]+' '+src.title)
   }else parent.append(document.createTextNode(part))
  }
 }
 function render(root,tokens,web){
  let box=root;
  for(const t of tokens){
   if(t.type==='inline'){render(box,t.children||[],web);continue}
   if(t.type==='text'){plain(box,t.content,web);continue}
   if(t.type==='softbreak'||t.type==='hardbreak'){el('br','',box);continue}
   if(t.type==='hr'){el('hr','',box);continue}
   if(t.type==='code_inline'){el('code',t.content,box);continue}
   if(t.type==='image'){plain(box,t.content||'이미지',web);continue}
   if(t.type==='fence'||t.type==='code_block'){
    const pre=el('pre','',box),copy=el('button','복사',pre);
    copy.type='button';copy.onclick=async()=>{try{await navigator.clipboard.writeText(t.content);copy.textContent='복사됨'}catch{copy.textContent='복사 실패'}};
    el('code',t.content,pre);continue
   }
   if(!blocks.has(t.tag)||t.hidden)continue;
   if(t.nesting===-1){
    box=box.parentNode;
    if(t.tag==='table'){
     const table=box.firstElementChild;
     if(table.tHead?.rows[0]?.cells.length===3)table.className='three';
     box=box.parentNode
    }
   }else if(t.nesting===1){
    if(t.tag==='table'){
     box=el('div','',box);box.className='tableScroll';box.tabIndex=0;box.setAttribute('role','region');box.setAttribute('aria-label','표 · 가로 스크롤 가능');
    }
    if(t.tag==='a'){
     box=reference(box,{url:t.attrGet('href'),title:t.attrGet('title')||'링크'},'');
    }else box=el(t.tag,'',box);
    if(t.tag==='th')box.scope='col';
    if(t.tag==='th'||t.tag==='td'){
     const align=t.attrGet('style')?.match(/^text-align:(left|center|right)$/)?.[1];
     if(align)box.className='align-'+align;
    }
    if(t.tag==='ol'&&t.attrGet('start'))box.start=Number(t.attrGet('start'))
   }
  }
 }
 return function(parent,text,web){
  const old=parent.querySelector('.markdown'),content=document.createElement('div');content.className='markdown';
  const left=old?[...old.querySelectorAll('.tableScroll')].map(e=>e.scrollLeft):[];
  try{render(content,md.parse(text,{}),web)}
  catch{content.className+=' fallback';content.textContent=text}
  if(old)old.replaceWith(content);else parent.append(content);
  if(left.length)content.querySelectorAll('.tableScroll').forEach((e,i)=>{if(left[i])e.scrollLeft=left[i]})
 }
})();
