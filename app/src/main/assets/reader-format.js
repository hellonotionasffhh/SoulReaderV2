(function(){
window.soulFormatChapterLabels=function(root){
 const block='p,div,h1,h2,h3,h4,h5,h6', nested=block+',section,article,img,svg,table,ol,ul,blockquote,a';
 root.querySelectorAll(block).forEach(el=>{
   if(el.querySelector(nested))return;
   const original=(el.textContent||'').trim();
   if(!original||original.length>44)return;
   const clean=original.replace(/[\s\u00ad\u200b\u2060\ufeff]+/g,'');
   const match=/^(principle|chapter|section|lesson|part)(\d{1,3})?$/i.exec(clean);
   const next=el.nextElementSibling, number=next&&/^\d{1,3}$/.test((next.textContent||'').trim());
   if(!match||(!match[2]&&!number))return;
   el.textContent=match[1].toUpperCase()+' '+(match[2]||next.textContent.trim());
   el.classList.add('soul-compact-label');
   if(!match[2]&&number)next.classList.add('soul-joined-number');
   const title=match[2]?next:next.nextElementSibling;
   if(title&&title.matches(block)&&!title.querySelector(block+',img,svg,table,ol,ul,section,article')&&title.textContent.trim().length>0&&title.textContent.trim().length<=110){
     title.classList.add('soul-chapter-heading');

   }
 });
 // A short credential following an uppercase person credit is supporting
 // text, not another chapter heading. Keep the source wording intact.
 root.querySelectorAll(block).forEach(credit=>{
   const note=credit.nextElementSibling;
   if(!note||credit.matches('.soul-compact-label,.soul-joined-number,.soul-chapter-heading')||
       !note.matches(block)||credit.querySelector(nested)||note.querySelector(nested))return;
   const name=credit.textContent.trim(),label=note.textContent.trim();
   if(!/^[\p{Lu}][\p{Lu}.’' -]{3,47}$/u.test(name)||name.split(/\s+/).length<2||
      label.length<8||label.length>100||
      !/\b(?:philosopher|speaker|author|teacher|professor|novelist|entrepreneur|writer|poet|psychologist|historian|coach)\b/i.test(label))return;
   credit.classList.add('soul-credit');note.classList.add('soul-credential');
 });
};
// Some publishers attach the rule to the opening quotation rather than
// encoding a separate horizontal-rule element. Remove its paint, not its text.
window.soulCleanChapterRule=function(root){
 if(root.dataset.soulRules==='1')return;
 root.dataset.soulRules='1';
 const heading='h1,h2,h3,h4,h5,h6,.soul-title,.soul-subhead,.soul-chapter-heading';
 const decorativeChars=/^[\s\u00ad\u200b\u2060\ufeff]*[-_—–−―─━]{3,}[\s\u00ad\u200b\u2060\ufeff]*$/;
 function thin(e){
   const box=e.getBoundingClientRect(),view=(e.getAttribute('viewBox')||'').split(/[ ,]+/).map(Number),svg=e.tagName.toLowerCase()==='svg';
   const w=parseFloat(e.getAttribute('width'))||e.naturalWidth||(svg&&view[2])||box.width;
   const h=parseFloat(e.getAttribute('height'))||e.naturalHeight||(svg&&view[3])||box.height;
   return w>=28&&h>0&&h<=24&&w/h>=7;
 }
 function hide(e){e.classList.add('soul-chapter-rule');}
 function inspect(e){
   const label=e.textContent.trim(),semantic=/rule|divider|separator|ornament|decorative.?line|v?space/i.test((e.getAttribute('class')||'')+' '+(e.getAttribute('id')||''));
   if(e.matches('hr,[role=separator]')||decorativeChars.test(label)){hide(e);return false;}
   const fill=getComputedStyle(e),image=e.matches('img,svg'),bars=e.querySelectorAll('img,svg,hr,[role=separator]');
   const short=e.getBoundingClientRect().height<=28;
   if(image){
    if((!e.getAttribute('alt')||/^divider|^ornament|^line$/i.test(e.getAttribute('alt')))&&(thin(e)||semantic)){hide(e);return false;}
    return true;
   }
   if(!label&&bars.length===0&&(semantic||parseFloat(fill.borderTopWidth)>0||parseFloat(fill.borderBottomWidth)>0||short&&fill.backgroundImage!=='none')){hide(e);return false;}
   if((e.matches('blockquote,p,div,section,header')&&parseFloat(fill.borderTopWidth)>0)||e.matches('blockquote')||semantic)e.classList.add('soul-suppress-rule');
   if(e.childNodes[0]?.nodeType===Node.TEXT_NODE){
    const first=e.childNodes[0];
    first.textContent=first.textContent.replace(/^([ \t]*)(?:[-_—–−―─━]{4,})(?=\s*$)/,'$1');
   }
   for(const child of Array.from(e.children).slice(0,3)){
    if(child.matches('br'))continue;
    if(child.matches('hr,[role=separator],img,svg')||!child.textContent.trim()){
      if(inspect(child))break;
    }else{
      if(/^\s*[-_—–−―─━]{3,}\s*$/.test(child.textContent)){hide(child);continue;}
      if(child.matches('p,blockquote,div,section')&&child!==e){const edge=getComputedStyle(child);if(parseFloat(edge.borderTopWidth)>0||child.matches('blockquote'))child.classList.add('soul-suppress-rule');}
      break;
    }
   }
   if(!label&&bars.length&&Array.from(bars).every(child=>child.closest('.soul-chapter-rule'))){hide(e);return false;}
   return !!label||!!bars.length;
 }
 root.querySelectorAll(heading).forEach(title=>{
  let rule=title.nextElementSibling,level=title;
  for(let i=0;!rule&&i<2;i++){level=level.parentElement;if(!level||level===root)break;rule=level.nextElementSibling;}
  for(let n=0;rule&&n<3&&!rule.matches(heading);n++,rule=rule.nextElementSibling){if(inspect(rule))break;}
 });
};
})();

// Keep page motion on a compositor transform, committing layout once at rest.
(function(){
  function position(p){
    const x=Number(p._soulVisualLeft);
    const left=parseFloat(p.style.left);
    return p._soulVisualLeft!=null&&Number.isFinite(x)?x:(Number.isFinite(left)?left:0);
  }
  function stop(p){
    if(p._soulFrame)cancelAnimationFrame(p._soulFrame);
    p._soulFrame=0;
  }
  function paint(p,x){
    const grid=Math.max(1,window.devicePixelRatio||1);
    x=Math.round(x*grid)/grid;
    p._soulVisualLeft=x;
    p.style.setProperty('will-change','translate','important');
    p.style.setProperty('translate',(x-(parseFloat(p.style.left)||0))+'px 0','important');
  }
  function settle(p,x){
    const grid=Math.max(1,window.devicePixelRatio||1);
    x=Math.round(x*grid)/grid;
    stop(p);
    p._soulDrag=null;
    p._soulVisualLeft=null;
    p.style.setProperty('left',x+'px','important');
    p.style.removeProperty('translate');
    p.style.removeProperty('will-change');if(window.soulRepaintAnnotations)window.soulRepaintAnnotations();
  }
  window.soulResetPageMotion=function(p){settle(p,position(p));};
  window.soulDragPage=function(fraction){
    const p=document.getElementById('soul-pages');
    if(!p)return;
    const w=Number(p.dataset.pageWidth)||innerWidth;
    if(!p._soulDrag){if(window.soulHideAnnotationsDuringTurn)window.soulHideAnnotationsDuringTurn();
      const start=position(p);stop(p);
      p._soulDrag={start,x:start,t:performance.now(),velocity:0};
    }
    const g=p._soulDrag,next=g.start+fraction*w,now=performance.now(),dt=Math.max(6,now-g.t);
    g.velocity=dt>80?0:(next-g.x)/dt*.72+g.velocity*.28;g.t=now;g.x=next;
    if(!p._soulFrame)p._soulFrame=requestAnimationFrame(()=>{p._soulFrame=0;if(p._soulDrag)paint(p,p._soulDrag.x);});
  };
  window.soulTurnPage=function(column,motion){
    const p=document.getElementById('soul-pages');
    if(!p)return;
    const w=Number(p.dataset.pageWidth)||innerWidth,margin=Number(p.dataset.pageMargin)||0;
    const drag=p._soulDrag,from=drag?.x??position(p),to=margin-column*w;
    stop(p);p._soulDrag=null;p.dataset.column=column;
    if(!motion||Math.abs(to-from)<1){settle(p,to);return;}if(window.soulHideAnnotationsDuringTurn)window.soulHideAnnotationsDuringTurn();
    paint(p,from);
    const distance=to-from,duration=Math.max(145,Math.min(290,155+128*Math.abs(distance)/w));
    const v=drag&&performance.now()-drag.t<90?drag.velocity:0;
    const slope=v*distance>0?Math.min(2.5,v*duration/distance):1.3;
    const start=performance.now();
    function frame(now){
      const t=Math.min(1,Math.max(0,(now-start)/duration));
      if(t===1){settle(p,to);return;}
      const eased=t*t*(3-2*t)+slope*t*(1-t)*(1-t);
      paint(p,from+distance*eased);
      p._soulFrame=requestAnimationFrame(frame);
    }
    p._soulFrame=requestAnimationFrame(frame);
  };
})();
(function(){
 if(window.soulGetSelection)return;
 const root=()=>document.getElementById('soul-pages');
 let indexedRoot=null,index=null,rows=[],pending=0,overlay=null;
 function getIndex(){
  const p=root();if(!p)return null;
  if(indexedRoot===p&&index)return index;
  const walker=document.createTreeWalker(p,NodeFilter.SHOW_TEXT,{acceptNode(n){return n.length&&!n.parentElement.closest('script,style,noscript,template')?NodeFilter.FILTER_ACCEPT:NodeFilter.FILTER_REJECT;}});
  let n,at=0;const list=[],offsets=new Map(),parts=[];
  while((n=walker.nextNode())){const e={node:n,start:at,end:at+n.length};list.push(e);offsets.set(n,e);parts.push(n.data);at=e.end;}
  indexedRoot=p;return index={p,list,offsets,text:parts.join('')};
 }
 function offset(idx,n,o){
  if(n!==idx.p&&!idx.p.contains(n))return -1;
  const entry=idx.offsets.get(n);if(entry)return entry.start+Math.min(o,n.length);
  if(n.nodeType===Node.TEXT_NODE)return -1;
  const prefix=document.createRange();prefix.setStart(idx.p,0);prefix.setEnd(n,o);
  let l=0,h=idx.list.length;
  while(l<h){const m=(l+h)>>>1,e=idx.list[m];if(prefix.comparePoint(e.node,e.node.length)<=0)l=m+1;else h=m;}
  return l?idx.list[l-1].end:0;
 }
 function position(idx,at){
  let l=0,h=idx.list.length;
  while(l<h){const m=(l+h)>>>1;if(idx.list[m].end<=at)l=m+1;else h=m;}
  const e=idx.list[Math.min(l,idx.list.length-1)];return e?[e.node,at-e.start]:null;
 }
 function signature(s){let h=2166136261;for(let i=0;i<s.length;i++)h=Math.imul(h^s.charCodeAt(i),16777619);return (h>>>0).toString(16);}
 function rangeFor(a,idx){
  if(!idx||!a||a.v!==1||!Number.isInteger(a.start)||!Number.isInteger(a.end)||a.start<0||a.end<=a.start||a.end>idx.text.length||a.end-a.start>16000)return null;
  if(signature(idx.text.slice(a.start,a.end))!==a.sig)return null;
  const s=position(idx,a.start),e=position(idx,a.end);if(!s||!e)return null;
  const r=document.createRange();r.setStart(...s);r.setEnd(...e);return r;
 }
 window.soulGetSelection=function(){
  const sel=window.getSelection();if(!sel||sel.isCollapsed||sel.rangeCount!==1)return null;
  const idx=getIndex();if(!idx)return null;
  const r=sel.getRangeAt(0),start=offset(idx,r.startContainer,r.startOffset),end=offset(idx,r.endContainer,r.endOffset);
  if(start<0||end<=start||end-start>16000)return null;
  const quote=sel.toString().trim();if(!quote)return null;
  return {v:1,start,end,sig:signature(idx.text.slice(start,end)),quote:quote.slice(0,360)};
 };
 window.soulAnnotationColumn=function(a){
  const idx=getIndex(),r=rangeFor(a,idx);if(!r)return -1;
  const p=idx.p,w=Number(p.dataset.pageWidth)||innerWidth,c=Number(p.dataset.column)||0,m=Number(p.dataset.pageMargin)||0;
  const rect=Array.from(r.getClientRects()).find(x=>x.width>0&&x.height>0);
  return rect?Math.max(0,Math.floor((rect.left+c*w-m+1)/w)):-1;
 };
 function colors(k){return k==='note'?'rgba(110,158,232,.32)':k==='bookmark'?'rgba(74,183,139,.32)':'rgba(240,185,63,.43)';}
 function nativeHighlight(){return !!(window.CSS&&CSS.highlights&&window.Highlight);}
 function showStyle(){
  if(document.getElementById('soul-annotation-style'))return;
  const st=document.createElement('style');st.id='soul-annotation-style';
  st.textContent='::highlight(soul-highlight){background-color:'+colors('highlight')+'}::highlight(soul-note){background-color:'+colors('note')+'}::highlight(soul-bookmark){background-color:'+colors('bookmark')+'}';
  document.head.appendChild(st);
 }
 function paintFallback(){
  pending=0;if(nativeHighlight())return;
  if(!rows.length){if(overlay)overlay.remove();overlay=null;return;}
  const idx=getIndex();if(!idx)return;
  if(!overlay){overlay=document.createElement('div');overlay.setAttribute('aria-hidden','true');overlay.style.cssText='position:fixed;inset:0;z-index:1;pointer-events:none;overflow:hidden';document.body.appendChild(overlay);}
  overlay.style.visibility='visible';const frag=document.createDocumentFragment();
  for(const a of rows){const r=rangeFor(a,idx);if(!r)continue;
   for(const b of r.getClientRects()){if(b.right<=0||b.left>=innerWidth||b.bottom<=0||b.top>=innerHeight||b.width<=0||b.height<=0)continue;
    const mark=document.createElement('i');mark.style.cssText='position:absolute;left:'+b.left+'px;top:'+b.top+'px;width:'+b.width+'px;height:'+b.height+'px;background:'+colors(a.kind)+';';frag.appendChild(mark);}
  } overlay.replaceChildren(frag);
 }
 window.soulRepaintAnnotations=function(){if(!nativeHighlight()&&rows.length&&!pending)pending=requestAnimationFrame(paintFallback);};
 window.soulHideAnnotationsDuringTurn=function(){if(overlay)overlay.style.visibility='hidden';if(pending){cancelAnimationFrame(pending);pending=0;}};
 window.soulSetAnnotations=function(annotations){
  rows=Array.isArray(annotations)?annotations.slice(0,500):[];const idx=getIndex();
  if(nativeHighlight()){
   if(!rows.length){for(const kind of ['highlight','note','bookmark'])CSS.highlights.delete('soul-'+kind);return;}
   showStyle();const groups={highlight:[],note:[],bookmark:[]};
   for(const a of rows){if(!a||!Object.prototype.hasOwnProperty.call(groups,a.kind))continue;const r=rangeFor(a,idx);if(r)groups[a.kind].push(r);}
   for(const kind of ['highlight','note','bookmark'])CSS.highlights.set('soul-'+kind,new Highlight(...groups[kind]));
  }else paintFallback();
 };
})();
