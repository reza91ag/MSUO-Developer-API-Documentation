const root=document.querySelector('.workspace'), view=document.getElementById('viewport'), paper=document.querySelector('.paper'), toggle=document.getElementById('toggleNav'), zoom=document.getElementById('zoom');let fit=true;function resize(){const style=getComputedStyle(view),available=view.clientWidth-parseFloat(style.paddingLeft)-parseFloat(style.paddingRight);const scale=fit?Math.min(1.50,Math.max(.35,available/612)):1.50;paper.style.setProperty('--page-zoom',scale);zoom.textContent=fit?'Fit width':'Actual size';}const navPreferenceKey='msuo-reference-sidebar';function readNavPreference(){try{const saved=localStorage.getItem(navPreferenceKey);if(saved==='open'||saved==='closed')return saved==='open';}catch{}return !matchMedia('(max-width:850px)').matches}function nav(open,remember=false){root.classList.toggle('nav-closed',!open);toggle.setAttribute('aria-expanded',String(open));if(remember){try{localStorage.setItem(navPreferenceKey,open?'open':'closed')}catch{}}requestAnimationFrame(resize)}nav(readNavPreference());window.addEventListener('pageshow',()=>nav(readNavPreference()));toggle.addEventListener('click',()=>nav(root.classList.contains('nav-closed'),true));document.getElementById('closeNav').addEventListener('click',()=>nav(false,true));zoom.addEventListener('click',()=>{fit=!fit;resize()});new ResizeObserver(resize).observe(view);const siteHeader=document.querySelector('.top');function syncHeaderHeight(){if(siteHeader)document.documentElement.style.setProperty('--reference-header-height',Math.ceil(siteHeader.getBoundingClientRect().height)+'px')}if(siteHeader){syncHeaderHeight();new ResizeObserver(syncHeaderHeight).observe(siteHeader);window.addEventListener('pageshow',syncHeaderHeight)}resize();

/* Search the current public HTML itself; this stays synchronized with admin edits. */
(() => {
  const toolbar=document.querySelector('.toolbar'), sidebar=document.querySelector('.sidehead');
  if(!toolbar || !sidebar) return;
  const make=(tag,cls,text)=>{const el=document.createElement(tag);if(cls)el.className=cls;if(text!==undefined)el.textContent=text;return el};
  const trigger=make('button','reference-search-trigger');trigger.type='button';
  trigger.setAttribute('aria-label','Search the full API reference');
  trigger.setAttribute('aria-haspopup','dialog');
  trigger.append(make('span','reference-search-icon','⌕'),make('span','','Search'),make('kbd','','/'));
  const sideTrigger=trigger.cloneNode(true);sideTrigger.classList.add('reference-search-sidebar');
  toolbar.insertBefore(trigger,toolbar.querySelector('.paging'));sidebar.after(sideTrigger);

  const dialog=make('dialog','reference-search-dialog');
  dialog.setAttribute('aria-labelledby','reference-search-title');
  const top=make('div','reference-search-top'),heading=make('h2','','Search API reference');heading.id='reference-search-title';
  const close=make('button','reference-search-close','×');close.type='button';close.setAttribute('aria-label','Close search');
  top.append(heading,close);
  const input=make('input','reference-search-input');input.type='search';input.placeholder='Search methods, types, descriptions…';input.setAttribute('aria-label','Search documentation text');input.autocomplete='off';input.spellcheck=false;
  const feedback=make('p','reference-search-feedback','Search all 50 documentation pages.');feedback.setAttribute('role','status');feedback.setAttribute('aria-live','polite');
  const results=make('div','reference-search-results');results.setAttribute('aria-label','Search results');
  dialog.append(top,input,feedback,results);document.body.append(dialog);

  let pages=[],loading=null,failures=0,total=0,lastFocus=null;
  const normalize=s=>s.replace(/\s+/g,' ').trim();
  const fold=s=>s.toLocaleLowerCase('en-US');
  const tokenize=s=>[...new Set(fold(normalize(s)).split(/\s+/).filter(Boolean))];
  function extract(doc,entry){
    const lines=[...doc.querySelectorAll('.paper .pdf-line')].map((el,i)=>({text:normalize(el.textContent),i,id:el.id||null,top:parseFloat(el.style.top)||0}));
    // Do not rank the repeated running header/footer as content. The actual cover remains searchable.
    const kept=lines.filter(x=>x.text && (entry.page===1||(x.top>=49&&x.top<743)));
    return {...entry,lines:kept,text:fold(kept.map(x=>x.text).join(' ')),titleLower:fold(entry.title)};
  }

  function rank(page,query){
    const q=fold(normalize(query)),terms=tokenize(query);
    if(!q||!terms.every(t=>page.text.includes(t)||page.titleLower.includes(t)))return null;
    let best=null,score=0;
    for(let i=0;i<page.lines.length;i++){
      const line=page.lines[i],lineText=fold(line.text),following=page.lines[i+1];
      const joined=fold(line.text+' '+(following?.text||''));
      const count=terms.filter(t=>lineText.includes(t)).length;
      const phrase=lineText.includes(q),cross=!phrase&&lineText.includes(terms[0])&&joined.includes(q);
      if(!count&&!cross)continue;
      let s=count*18+(phrase?80:cross?55:0)+(line.id?6:0);
      if(lineText===q)s+=20;
      if(s>score){score=s;best={line,following:cross?following:null}}
    }
    const titleMatch=page.titleLower.includes(q);
    score+=(titleMatch?50:0)+(page.text.includes(q)?25:0);
    if(!best&&!titleMatch)return null;
    const line=best?.line||page.lines[0];
    const body=line?(line.text+(best?.following?' '+best.following.text:'')):'';
    const target=line?.id|| (line?'reference-search-line-'+line.i:'');
    return {page,score,body,target};
  }
  function markText(parent,value,terms){
    // DOM text nodes only: queries and document content never become executable HTML.
    const lower=fold(value);let start=0;
    while(start<value.length){
      let next=-1,len=0;
      for(const token of terms){const n=lower.indexOf(token,start);if(n!==-1&&(next<0||n<next||(n===next&&token.length>len))){next=n;len=token.length}}
      if(next<0){parent.append(document.createTextNode(value.slice(start)));break}
      if(next>start)parent.append(document.createTextNode(value.slice(start,next)));
      parent.append(make('mark','',value.slice(next,next+len)));start=next+len;
    }
  }

  function render(){
    const query=normalize(input.value);
    results.replaceChildren();
    if(!query){feedback.textContent=loading?'Preparing full-text search…':pages.length?'Search across all loaded documentation pages.':'Search the entire API reference.';return}
    if(loading){feedback.textContent='Loading documentation for the first search…';return}
    if(!pages.length){feedback.textContent='Search could not load the documentation. Close and reopen search to retry.';return}
    const matches=pages.map(p=>rank(p,query)).filter(Boolean).sort((a,b)=>b.score-a.score||a.page.page-b.page.page);
    feedback.textContent=matches.length+' matching '+(matches.length===1?'page':'pages')+(failures?' · '+failures+' pages could not be loaded.':'');
    if(!matches.length){results.append(make('p','reference-search-empty','No results. Try a method name or a shorter phrase.'));return}
    const tokens=tokenize(query);
    for(const result of matches){
      const link=make('a','reference-search-result');
      const url=new URL(result.page.url,location.origin);
      if(result.target)url.hash=result.target;link.href=url.pathname+url.hash;
      const title=make('strong','');markText(title,result.page.title,tokens);
      const pageNo=make('span','reference-search-page','Page '+result.page.page);
      const line=make('p','');markText(line,result.body,tokens);
      link.append(title,pageNo,line);
      link.addEventListener('click',()=>{dialog.close();if(url.pathname===location.pathname&&url.hash===location.hash)requestAnimationFrame(jumpToMatch)});
      results.append(link);
    }
  }

  async function prepare(){
    if(pages.length&&failures===0)return;
    if(loading)return loading;
    loading=(async()=>{
      try{
        const response=await fetch('/page-manifest.json',{credentials:'same-origin',cache:'no-cache'});
        if(!response.ok)throw Error('Manifest unavailable');
        const manifest=await response.json();
        if(!Array.isArray(manifest))throw Error('Invalid manifest');
        total=manifest.length;pages=[];failures=0;let cursor=0,finished=0;
        const parser=new DOMParser();
        async function worker(){
          while(cursor<manifest.length){
            const entry=manifest[cursor++];
            try{
              const url=new URL(entry.url,location.origin);
              if(url.origin!==location.origin)throw Error('Invalid search URL');
              let doc;
              if(url.pathname===location.pathname)doc=document;
              else{
                const r=await fetch(url.pathname,{credentials:'same-origin',cache:'no-cache'});
                if(!r.ok)throw Error('Page unavailable');
                doc=parser.parseFromString(await r.text(),'text/html');
              }
              const page=extract(doc,entry);if(!page.lines.length)throw Error('No document text');pages.push(page);
            }catch{failures++}
            finished++;feedback.textContent='Preparing full-text search · '+finished+' / '+total;
          }
        }
        await Promise.all(Array.from({length:Math.min(8,total)},()=>worker()));
      }catch{pages=[];failures=1}
      finally{loading=null;render()}
    })();
    return loading;
  }
  function open(){
    if(dialog.open)return;
    lastFocus=document.activeElement;dialog.showModal();input.focus();input.select();
    prepare();render();
  }
  trigger.addEventListener('click',open);sideTrigger.addEventListener('click',open);
  close.addEventListener('click',()=>dialog.close());
  dialog.addEventListener('close',()=>lastFocus?.focus());
  dialog.addEventListener('click',e=>{if(e.target===dialog)dialog.close()});
  input.addEventListener('input',render);
  input.addEventListener('keydown',e=>{if(e.key==='ArrowDown'){e.preventDefault();results.querySelector('a')?.focus()}else if(e.key==='Enter'){e.preventDefault();results.querySelector('a')?.click()}});
  results.addEventListener('keydown',e=>{if(e.key!=='ArrowDown'&&e.key!=='ArrowUp')return;const links=[...results.querySelectorAll('a')];let i=links.indexOf(document.activeElement);e.preventDefault();if(e.key==='ArrowUp'&&i===0)input.focus();else links[Math.max(0,Math.min(links.length-1,i+(e.key==='ArrowDown'?1:-1)))]?.focus()});
  document.addEventListener('keydown',e=>{const target=e.target;if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){e.preventDefault();open()}else if(e.key==='/'&&!dialog.open&&!target?.matches('input, textarea, select, [contenteditable]')){e.preventDefault();open()}});
  function jumpToMatch(){
    const fragment=location.hash.slice(1),m=/^reference-search-line-(\d+)$/.exec(fragment);
    document.querySelectorAll('.reference-search-hit').forEach(el=>el.classList.remove('reference-search-hit'));
    if(!m)return;
    const line=document.querySelectorAll('.paper .pdf-line')[Number(m[1])];if(!line)return;
    if(!line.id)line.id=fragment;
    line.classList.add('reference-search-hit');
    line.scrollIntoView({block:'center',behavior:'instant'});
  }
  window.addEventListener('hashchange',jumpToMatch);
  requestAnimationFrame(jumpToMatch);
})();
