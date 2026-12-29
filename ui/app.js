(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const source = $('source'), rich = $('rich'), dialog = $('dialog');
  // Scroll positions are matched through Markdown source lines and rendered blocks.
  let scrollMap=null, scrollFrame=0, scrollDriver=null;
  const appliedScroll={source:null,rich:null};
  function invalidateScrollMap() {scrollMap=null;}
  function measureScrollMap() {
    if(scrollMap)return scrollMap;
    const style=getComputedStyle(source), mirror=document.createElement('div');
    Object.assign(mirror.style,{
      position:'fixed',left:'-100000px',top:'0',visibility:'hidden',pointerEvents:'none',
      boxSizing:'border-box',width:source.clientWidth+'px',padding:style.padding,
      font:style.font,lineHeight:style.lineHeight,letterSpacing:style.letterSpacing,
      tabSize:style.tabSize,whiteSpace:'pre-wrap',overflowWrap:style.overflowWrap
    });
    const lines=source.value.split('\n');
    for(const line of lines) {
      const el=document.createElement('div');
      el.textContent=line || '\u200b';mirror.append(el);
    }
    document.body.append(mirror);
    const lineY=Array.from(mirror.children,el=>el.offsetTop);
    lineY.push(mirror.getBoundingClientRect().height-parseFloat(style.paddingBottom));
    mirror.remove();
    const tokens=md.parse(source.value,{}).filter(t=>t.level===0 && t.map && t.nesting!==-1);
    const nodes=richNodes(), points=[[0,0]];
    const add=(x,y)=>{
      const last=points[points.length-1];
      if(Number.isFinite(x) && Number.isFinite(y) && x>last[0] && y>=last[1])points.push([x,y]);
    };
    if(tokens.length===nodes.length) {
      const top=rich.getBoundingClientRect().top;
      tokens.forEach((token,i)=>{
        const node=nodes[i];
        if(node.nodeType!==Node.ELEMENT_NODE)return;
        const rect=node.getBoundingClientRect();
        const y=rect.top-top+rich.scrollTop;
        add(lineY[token.map[0]],y);
        add(lineY[token.map[1]],y+rect.height);
      });
    }
    add(source.scrollHeight,rich.scrollHeight);
    scrollMap=points;
    return points;
  }
  function syncScroll(driver) {
    if(prefs.mode!=='splitMode' || source.hidden || rich.hidden)return;
    const from=driver==='source'?source:rich, to=driver==='source'?rich:source;
    const target=driver==='source'?'rich':'source';
    const maxFrom=from.scrollHeight-from.clientHeight, maxTo=to.scrollHeight-to.clientHeight;
    if(maxFrom<=0 || maxTo<=0)return;
    let position;
    if(from.scrollTop<=1)position=0;
    else if(from.scrollTop>=maxFrom-1)position=maxTo;
    else {
      const points=measureScrollMap(), axis=driver==='source'?0:1, other=1-axis;
      const value=from.scrollTop;
      let a=points[0], b=points[points.length-1];
      for(let i=1;i<points.length;i++) {
        if(points[i][axis]>=value) {a=points[i-1];b=points[i];break;}
      }
      const distance=b[axis]-a[axis];
      position=distance>0?a[other]+(value-a[axis])*(b[other]-a[other])/distance:0;
    }
    to.scrollTop=Math.max(0,Math.min(maxTo,position));
    appliedScroll[target]=to.scrollTop;
  }
  function queueScroll(driver) {
    if(prefs.mode!=='splitMode')return;
    const el=driver==='source'?source:rich, applied=appliedScroll[driver];
    if(applied!==null && Math.abs(el.scrollTop-applied)<1)return;
    appliedScroll[driver]=null;scrollDriver=driver;
    if(!scrollFrame)scrollFrame=requestAnimationFrame(()=>{
      scrollFrame=0;syncScroll(scrollDriver);
    });
  }
  source.addEventListener('scroll',()=>queueScroll('source'),{passive:true});
  rich.addEventListener('scroll',()=>queueScroll('rich'),{passive:true});
  window.addEventListener('resize',()=>{invalidateScrollMap();if(prefs.mode==='splitMode')queueScroll('source');});
  rich.addEventListener('load',e=>{if(e.target.tagName==='IMG')invalidateScrollMap();},true);
  const tick = String.fromCharCode(96);
  const md = window.markdownit({html:true, linkify:false, typographer:false, breaks:false});
  const defaultFenceRenderer=md.renderer.rules.fence;
  md.renderer.rules.fence=(tokens,index,options,env,renderer)=>{
    const token=tokens[index], info=token.info.trim().split(/\s+/)[0].toLowerCase();
    if(info==='mermaid')return '<div class="mdedit-mermaid" data-source="'+md.utils.escapeHtml(token.content)+'">'+md.utils.escapeHtml(token.content)+'</div>';
    return defaultFenceRenderer(tokens,index,options,env,renderer);
  };
  function configureMermaidTheme() {
    mermaidThemeRevision++;
    const dark=prefs.theme==='dark' || prefs.theme==='system' && matchMedia('(prefers-color-scheme: dark)').matches;
    mermaid.initialize({
      startOnLoad:false,securityLevel:'strict',suppressErrorRendering:true,htmlLabels:false,
      theme:dark?'dark':'default',
      themeVariables:dark
        ? {background:'#1d2431',primaryColor:'#293b59',primaryTextColor:'#e4e9f2',primaryBorderColor:'#79a5ff',lineColor:'#a2aec0',secondaryColor:'#202b3c',tertiaryColor:'#141923',mainBkg:'#293b59',secondBkg:'#202b3c',tertiaryBkg:'#1d2431',clusterBkg:'#202b3c',clusterBorder:'#64748b',edgeLabelBackground:'#202b3c',nodeTextColor:'#e4e9f2',textColor:'#e4e9f2',fontFamily:'Segoe UI, sans-serif'}
        : {background:'#ffffff',primaryColor:'#e8efff',primaryTextColor:'#202b3c',primaryBorderColor:'#2563eb',lineColor:'#64748b',secondaryColor:'#f4f6fa',tertiaryColor:'#ffffff',mainBkg:'#e8efff',secondBkg:'#f4f6fa',tertiaryBkg:'#ffffff',clusterBkg:'#f4f6fa',clusterBorder:'#d6dce6',edgeLabelBackground:'#ffffff',nodeTextColor:'#202b3c',textColor:'#202b3c',fontFamily:'Segoe UI, sans-serif'},
      flowchart:{htmlLabels:false,useMaxWidth:true}
    });
  }
  let mermaidId=0, mermaidThemeRevision=0;
  let selectedFlow=null;
  const turndown = new TurndownService({headingStyle:'atx', codeBlockStyle:'fenced', bulletListMarker:'-', emDelimiter:'*', strongDelimiter:'**'});
  turndown.use(turndownPluginGfm.gfm);
  turndown.addRule('underline', {filter:['u'],replacement:content=>'<u>'+content+'</u>'});
  turndown.addRule('fencedLanguage', {
    filter: n => n.nodeName === 'PRE' && n.firstElementChild && n.firstElementChild.nodeName === 'CODE',
    replacement: (_, n) => {
      const code = n.firstElementChild;
      const lang = (code.className.match(/(?:^|\s)language-([\w+-]+)/) || [,''])[1];
      const content = code.textContent.replace(/\n$/, '');
      const fence = tick.repeat(Math.max(3, ...Array.from(content.matchAll(/`+/g), m => m[0].length + 1)));
      return '\n\n' + fence + lang + '\n' + content + '\n' + fence + '\n\n';
    }
  });
  turndown.addRule('localImage', {
    filter: n=>n.nodeName==='IMG' && n.hasAttribute('data-md-src'),
    replacement: (_,n)=>'!['+(n.getAttribute('alt')||'')+']('+n.getAttribute('data-md-src')+')'
  });
  turndown.addRule('mermaidDiagram', {
    filter:n=>n.nodeName==='DIV' && n.classList.contains('mdedit-mermaid') && n.hasAttribute('data-source'),
    replacement:(_,n)=>'\n\n'+tick.repeat(3)+'mermaid\n'+(n.getAttribute('data-source')||'').replace(/\n+$/,'')+'\n'+tick.repeat(3)+'\n\n'
  });
  async function renderMermaid() {
    for(const element of rich.querySelectorAll('.mdedit-mermaid')) {
      const themeRevision=mermaidThemeRevision;
      const savedSource=element.getAttribute('data-source');
      const sourceCode=savedSource===null?element.textContent:savedSource;
      if(savedSource===null)element.setAttribute('data-source',sourceCode);
      try {
        const result=await mermaid.render('mdedit-mermaid-'+(++mermaidId),sourceCode);
        if(!rich.contains(element) || element.getAttribute('data-source')!==sourceCode || themeRevision!==mermaidThemeRevision)continue;
        element.innerHTML=DOMPurify.sanitize(result.svg);
        element.setAttribute('role','img');
        element.setAttribute('aria-label','Mermaid flowchart');
        snapshotRich();invalidateScrollMap();
        if(prefs.mode==='splitMode' && pane==='source')requestAnimationFrame(()=>syncScroll('source'));
      } catch(error) {
        if(!rich.contains(element) || element.getAttribute('data-source')!==sourceCode || themeRevision!==mermaidThemeRevision)continue;
        element.classList.add('mermaid-error');
        element.title=String(error.message||error);
      }
    }
  }
  const formatActions = new Set([
    'bold','italic','underline','strike','code','h1','h2','h3','h4','h5','h6','paragraph',
    'link','image','quote','ul','ol','task','fence','rule','break','autoLink','escape','html','table',
    'addColumn','addRow','removeColumn','removeRow','addBlock','addSuccessor','addPredecessor','deleteBlock'
  ]);
  const formatIcons = {
    bold:'B',italic:'I',underline:'U',strike:'S',code:'</>',ul:'• ≡',ol:'1. ≡',task:'☑',fence:'{ }',
    link:'↗',image:'▧',quote:'❝',html:'</>',escape:'\\',rule:'―',table:'▦',addColumn:'Col+',addRow:'Row+',
    removeColumn:'Col−',removeRow:'Row−',addBlock:'Block+',addSuccessor:'↓+',addPredecessor:'↑+',deleteBlock:'×'
  };
  const defaults = {
    new:'Ctrl+N',open:'Ctrl+O',save:'Ctrl+S',saveAs:'Ctrl+Shift+S',closeTab:'Ctrl+W',quit:'Escape',settings:'Ctrl+,',about:'Ctrl+F1',associateAction:'Ctrl+Shift+R',print:'Ctrl+P',
    undo:'Ctrl+Z',redo:'Ctrl+Y',cut:'Ctrl+X',copy:'Ctrl+C',paste:'Ctrl+V',selectAll:'Ctrl+A',find:'Ctrl+F',
    sourceMode:'Alt+1',splitMode:'Alt+2',richMode:'Alt+3',
    bold:'Ctrl+B',italic:'Ctrl+I',underline:'Ctrl+U',strike:'Ctrl+Shift+X',code:'Ctrl+E',
    h1:'Ctrl+Alt+1',h2:'Ctrl+Alt+2',h3:'Ctrl+Alt+3',h4:'Ctrl+Alt+4',h5:'Ctrl+Alt+5',h6:'Ctrl+Alt+6',paragraph:'Ctrl+Alt+0',
    link:'Ctrl+K',image:'Ctrl+Shift+I',quote:'Ctrl+Shift+Q',ul:'Ctrl+Shift+U',ol:'Ctrl+Shift+O',task:'Ctrl+Shift+L',
    fence:'Ctrl+Shift+E',rule:'Ctrl+Alt+R',table:'Ctrl+Alt+T',break:'Shift+Enter',autoLink:'Ctrl+Alt+L',escape:'Ctrl+Alt+E',html:'Ctrl+Alt+H',
    addColumn:'Ctrl+Alt+Shift+C',addRow:'Ctrl+Alt+Shift+R',removeColumn:'Ctrl+Alt+Shift+X',removeRow:'Ctrl+Alt+Shift+Delete',
    addBlock:'Ctrl+Alt+Shift+B',addSuccessor:'Ctrl+Alt+Shift+Down',addPredecessor:'Ctrl+Alt+Shift+Up',deleteBlock:'Ctrl+Alt+Shift+Backspace'
  };
  let prefs = {theme:'system',language:'system',restore:false,mode:'splitMode',shortcuts:{...defaults}};
  let languages = {}, systemLocale = 'en', version = '', platform = '', docs = [], current = -1, pane = 'source', richRange = null, richSnapshot = null, closing = false, seq = 0;
  const pending = new Map();
  function rpc(op, data={}) {
    return new Promise((resolve,reject) => {
      const id = ++seq;
      pending.set(id,{resolve,reject});
      window.ipc.postMessage(JSON.stringify({id,op,...data}));
    });
  }
  window.receive = message => {
    const p = pending.get(message.id);
    if (!p) return;
    pending.delete(message.id);
    if (message.ok) p.resolve(message.data); else p.reject(new Error(message.error));
  };
  const language = () => prefs.language === 'system' ? (languages[systemLocale] ? systemLocale : 'en') : prefs.language;
  const t = key => (languages[language()] || {})[key] || (languages.en || {})[key] || key;
  const doc = () => docs[current];
  const name = d => d.path ? d.path.split(/[\\/]/).pop() : t('untitled') + ' ' + d.number;
  let nextNumber = 1;
  function makeDoc(data={}) {
    const text = data.text || '';
    return {path:data.path || '',text,saved:text,bom:!!data.bom,eol:data.eol || 'lf',number:nextNumber++,history:[text],index:0,sel:[0,0]};
  }
  function addDocs(list) {
    for (const data of list) {
      const existing = docs.findIndex(d => d.path && d.path.toLowerCase() === data.path.toLowerCase());
      if (existing >= 0) {current=existing; continue;}
      docs.push(makeDoc(data)); current=docs.length-1;
    }
    if (!docs.length) {docs.push(makeDoc()); current=0;}
    renderDocument();
  }
  function rememberSelection() {
    if (document.activeElement === source && doc()) doc().sel=[source.selectionStart,source.selectionEnd];
    const selection = window.getSelection();
    if (selection.rangeCount && rich.contains(selection.anchorNode) && rich.contains(selection.focusNode)) richRange=selection.getRangeAt(0).cloneRange();
  }
  document.addEventListener('selectionchange', rememberSelection);
  source.addEventListener('focus', () => {pane='source';});
  rich.addEventListener('focus', () => {pane='rich';});
  source.addEventListener('select', rememberSelection);
  function renderRich() {
    invalidateScrollMap();
    rich.innerHTML = DOMPurify.sanitize(md.render(doc() ? doc().text : ''));
    for (const li of rich.querySelectorAll('li')) {
      const first=li.firstChild;
      if (first && first.nodeType === Node.TEXT_NODE) {
        const m=first.textContent.match(/^\[([ xX])\]\s+/);
        if (m) {
          first.textContent=first.textContent.slice(m[0].length);
          const box=document.createElement('input'); box.type='checkbox'; box.checked=m[1]!==' ';
          li.insertBefore(document.createTextNode(' '),first); li.insertBefore(box,li.firstChild);
        }
      }
    }
    richRange=null;
    snapshotRich();
    renderMermaid();
    const path=doc() && doc().path;
    if(path) for(const img of rich.querySelectorAll('img')) {
      const src=img.getAttribute('src') || '';
      if(!src || /^(?:[a-z][a-z\d+.-]*:|\/|#)/i.test(src))continue;
      let relative;
      try {relative=decodeURIComponent(src.split(/[?#]/)[0]);} catch {continue;}
      rpc('image',{path,src:relative}).then(data=>{
        if(!rich.contains(img) || img.getAttribute('src')!==src)return;
        img.setAttribute('data-md-src',src);img.setAttribute('src',data);snapshotRich();invalidateScrollMap();
      }).catch(()=>{});
    }
  }
  function richNodes() {
    return Array.from(rich.childNodes).filter(n=>n.nodeType!==Node.TEXT_NODE || n.textContent.trim());
  }
  function nodeSignature(n) {return n.nodeType===Node.ELEMENT_NODE?n.outerHTML:n.textContent;}
  function snapshotRich() {
    const text=doc()?doc().text:'', lines=text.split('\n'), offsets=[0];
    for(let i=0;i<lines.length;i++) offsets.push(Math.min(text.length,offsets[i]+lines[i].length+1));
    const tokens=md.parse(text,{});
    const blocks=tokens.filter(t=>t.level===0 && t.map && t.nesting!==-1);
    const nodes=richNodes();
    richSnapshot=blocks.length===nodes.length ? {
      text,
      blocks:blocks.map((b,i)=>({start:offsets[b.map[0]],end:offsets[b.map[1]],signature:nodeSignature(nodes[i])}))
    } : null;
  }
  function renderDocument() {
    if (!doc()) return;
    source.value=doc().text;
    source.setSelectionRange(...doc().sel.map(n => Math.min(n,doc().text.length)));
    renderRich(); renderTabs(); renderStatus();
  }
  function renderTabs() {
    $('files').replaceChildren();
    docs.forEach((d,i) => {
      const tab=document.createElement('div'); tab.className='tab'+(i===current?' active':'');
      const label=document.createElement('button'); label.textContent=name(d)+(d.text!==d.saved?' •':''); label.title=d.path || name(d);
      label.onclick=() => {rememberSelection();current=i;renderDocument();focusEditor();};
      const close=document.createElement('button'); close.textContent='×'; close.title=t('closeTab'); close.onclick=() => closeTab(i).catch(showError);
      tab.append(label,close); $('files').append(tab);
    });
    document.title=(doc()?name(doc())+' — ':'')+'MDedit';
    window.ipc.postMessage(JSON.stringify({op:'title',title:document.title}));
  }
  function focusEditor() {
    if(!doc())return;
    if(prefs.mode==='richMode') {
      pane='rich';rich.focus();
      const sel=window.getSelection();
      if(richRange && rich.contains(richRange.commonAncestorContainer)){sel.removeAllRanges();sel.addRange(richRange);}
      else {const range=document.createRange();range.selectNodeContents(rich);range.collapse(false);sel.removeAllRanges();sel.addRange(range);}
    } else {
      pane='source';source.focus();
      const [start,end]=doc().sel.map(n=>Math.min(n,doc().text.length));
      source.setSelectionRange(start,end);
    }
  }
  function renderStatus() {
    const text=doc()?doc().text:'';
    $('status').replaceChildren();
    const left=document.createElement('span'), right=document.createElement('span');
    left.textContent=doc()?name(doc())+(text!==doc().saved?' •':''):'';
    right.textContent=(text.trim()?text.trim().split(/\s+/).length:0)+' '+t('words')+' · '+text.length+' '+t('characters');
    $('status').append(left,right);
  }
  function record(text) {
    const d=doc(); if (!d || d.text===text) return;
    d.text=text; d.history=d.history.slice(0,d.index+1); d.history.push(text);
    if (d.history.length>300) d.history.shift();
    d.index=d.history.length-1; renderTabs(); renderStatus();
  }
  source.addEventListener('input', () => {
    record(source.value); rememberSelection();
    if (prefs.mode==='splitMode') {renderRich();requestAnimationFrame(()=>syncScroll('source'));}
  });
  function richChanged() {
    const nodes=richNodes(), signatures=nodes.map(nodeSignature), old=richSnapshot;
    let text;
    if(old && old.text===doc().text) {
      const blocks=old.blocks;
      let first=0, lastOld=blocks.length, lastNew=nodes.length;
      while(first<lastOld && first<lastNew && blocks[first].signature===signatures[first]) first++;
      if(first===lastOld && first===lastNew)return;
      while(lastOld>first && lastNew>first && blocks[lastOld-1].signature===signatures[lastNew-1]) {lastOld--;lastNew--;}
      const start=first<blocks.length?blocks[first].start:(blocks.length?blocks[blocks.length-1].end:0);
      const end=lastOld>first?blocks[lastOld-1].end:start;
      const fragment=document.createElement('div');
      for(const node of nodes.slice(first,lastNew)) fragment.append(node.cloneNode(true));
      let replacement=turndown.turndown(fragment);
      const before=old.text.slice(0,start), after=old.text.slice(end);
      if(replacement) {
        if(before && !before.endsWith('\n')) replacement='\n\n'+replacement;
        if(after && !after.startsWith('\n')) replacement+='\n\n';
        else if(after || old.text.slice(start,end).endsWith('\n')) replacement+='\n';
      }
      text=before+replacement+after;
    } else {
      text=turndown.turndown(rich);
    }
    const top=source.scrollTop;
    record(text);source.value=text;source.scrollTop=top;snapshotRich();invalidateScrollMap();
    if(prefs.mode==='splitMode')requestAnimationFrame(()=>syncScroll('rich'));
  }
  rich.addEventListener('input',richChanged);
  rich.addEventListener('change', e => {if(e.target.type==='checkbox') {e.target.toggleAttribute('checked',e.target.checked);richChanged();}});
  rich.addEventListener('click', e => {
    if(e.target.closest('a')) e.preventDefault();
    const diagram=e.target.closest('.mdedit-mermaid');
    if(!diagram)return;
    const diagrams=Array.from(rich.querySelectorAll('.mdedit-mermaid'));
    const diagramIndex=diagrams.indexOf(diagram), code=diagram.getAttribute('data-source')||'';
    const group=e.target.closest('g.node');
    const ids=flowNodeEntries(code).map(x=>x.id);
    const id=group && ids.find(candidate=>group.id && group.id.startsWith('flowchart-'+candidate+'-'));
    selectedFlow={document:doc(),diagramIndex,id:id||ids[0]||null};
  });
  function updateMode() {
    source.hidden=prefs.mode==='richMode'; rich.hidden=prefs.mode==='sourceMode';
    pane=prefs.mode==='richMode'?'rich':'source';
    if (doc()) renderDocument();
    renderChrome();
    if(prefs.mode==='splitMode')requestAnimationFrame(()=>syncScroll(pane));
    focusEditor();
  }
  function updateTheme() {
    if (prefs.theme==='system') delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme=prefs.theme;
    document.documentElement.lang=language();
    configureMermaidTheme();
    if(rich.isConnected && rich.querySelector('.mdedit-mermaid'))renderMermaid();
  }
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change',()=>{
    if(prefs.theme==='system')updateTheme();
  });
  function persist() {return rpc('state',{preferences:prefs,paths:docs.filter(d=>d.path).map(d=>d.path)});}
  function makeButton(action, label, icon) {
    const b=document.createElement('button'); b.dataset.action=action; b.textContent=icon || t(action);
    b.title=t(action)+' ('+(prefs.shortcuts[action] || '')+')'; b.setAttribute('aria-label',t(action));
    b.onpointerdown=e => {rememberSelection();e.preventDefault();};
    b.onclick=() => run(action).catch(showError);
    if (label) b.classList.add(label);
    return b;
  }
  function renderChrome() {
    document.querySelectorAll('header [data-action]').forEach(b => {
      const a=b.dataset.action;if(a!=='about')b.textContent=t(a);b.title=t(a)+' ('+(prefs.shortcuts[a]||'')+')';b.setAttribute('aria-label',t(a));
    });
    const primary=$('primaryToolbar'),format=$('formattingToolbar');
    primary.replaceChildren();format.replaceChildren();
    const sep=container=>{const el=document.createElement('span');el.className='sep';container.append(el);};
    const button=(container,a,icon,label=true)=>{
      const b=makeButton(a,label?'labelButton':null,icon);
      container.append(b);return b;
    };
    button(primary,'undo','↶',false);button(primary,'redo','↷',false);sep(primary);
    button(primary,'open','▱');button(primary,'save','▣');button(primary,'print','▤');button(primary,'closeTab','×');sep(primary);
    button(primary,'find','⌕');sep(primary);
    const modes=document.createElement('span');modes.className='group';
    for(const a of ['sourceMode','splitMode','richMode']) {
      const b=makeButton(a,prefs.mode===a?'active':null);
      modes.append(b);
    }
    primary.append(modes);

    button(format,'bold',formatIcons.bold,false).style.fontWeight='800';
    const italic=button(format,'italic',formatIcons.italic,false);italic.style.fontStyle='italic';
    const underline=button(format,'underline',formatIcons.underline,false);underline.style.textDecoration='underline';
    sep(format);
    const heading=document.createElement('select');heading.dataset.action='headingStyle';heading.title=t('style');
    for(const a of ['paragraph','h1','h2','h3','h4','h5','h6']) {
      const option=document.createElement('option');option.value=a;option.textContent=a==='paragraph'?t(a):a.toUpperCase();heading.append(option);
    }
    heading.onpointerdown=rememberSelection;
    heading.onchange=()=>run(heading.value).catch(showError);
    format.append(heading);
    for(const [a,icon] of [['code',formatIcons.code],['ul',formatIcons.ul],['ol',formatIcons.ol],['task',formatIcons.task],['rule',formatIcons.rule]])button(format,a,icon,false);
    sep(format);
    for(const [a,icon] of [['fence',formatIcons.fence],['link',formatIcons.link],['image',formatIcons.image],['quote',formatIcons.quote],['html',formatIcons.html],['escape',formatIcons.escape]])button(format,a,icon,false);
    sep(format);
    for(const a of ['table','addColumn','addRow','removeColumn','removeRow'])button(format,a,formatIcons[a],false);
    sep(format);
    for(const a of ['addBlock','addSuccessor','addPredecessor','deleteBlock'])button(format,a,formatIcons[a],false);
    renderTabs(); renderStatus();
  }
  document.querySelectorAll('header [data-action]').forEach(b => {
    b.onpointerdown=e => {rememberSelection();e.preventDefault();};
    b.onclick=() => b.dataset.action==='about'?about().catch(showError):run(b.dataset.action).catch(showError);
  });
  function modal(title, content, buttons) {
    return new Promise(resolve => {
      $('dialogTitle').textContent=title; $('dialogBody').replaceChildren(); $('dialogButtons').replaceChildren();
      if (typeof content==='string') $('dialogBody').textContent=content; else $('dialogBody').append(content);
      const finish = value => {dialog.close();dialog.oncancel=null;resolve(value);};
      for (const [label,value,primary] of buttons) {
        const b=document.createElement('button'); b.type='button'; b.textContent=t(label);
        if(primary) {b.className='primary';b.autofocus=true;}
        b.onclick=()=>finish(value); $('dialogButtons').append(b);
      }
      $('dialogForm').onsubmit=e=>{e.preventDefault(); const b=$('dialogButtons').querySelector('.primary'); if(b) b.click();};
      dialog.oncancel=e=>{e.preventDefault();finish(null);};
      dialog.showModal();
      const input=$('dialogBody').querySelector('input:not([type=checkbox])'); if(input) {input.focus(); if(input.select) input.select();}
    });
  }
  async function showError(error) {
    if (dialog.open) {console.error(error);return;}
    await modal(t('error'),String(error.message || error),[['apply',true,true]]);
  }
  function field(parent,label,value,type='text') {
    const row=document.createElement('label'); row.className='row';
    const span=document.createElement('span'); span.textContent=t(label);
    const input=document.createElement('input');input.type=type;input.value=value;
    row.append(span,input);parent.append(row);return input;
  }
  function selectField(parent,label,value,options) {
    const row=document.createElement('label');row.className='row';
    const span=document.createElement('span');span.textContent=t(label);
    const select=document.createElement('select');
    for(const [v,l] of options){const o=document.createElement('option');o.value=v;o.textContent=l;select.append(o);}
    select.value=value;row.append(span,select);parent.append(row);return select;
  }
  function keyName(e) {
    if (['Control','Shift','Alt','Meta'].includes(e.key)) return '';
    let k=e.key;
    if(k===' ') k='Space';
    else if(k==='Esc') k='Escape';
    else if(k.length===1) k=k.toUpperCase();
    return [...(e.ctrlKey?['Ctrl']:[]),...(e.altKey?['Alt']:[]),...(e.shiftKey?['Shift']:[]),...(e.metaKey?['Meta']:[]),k].join('+');
  }
  async function settings() {
    const body=document.createElement('div');
    const theme=selectField(body,'theme',prefs.theme,['system','light','dark'].map(x=>[x,t(x)]));
    const lang=selectField(body,'language',prefs.language,[['system',t('system')],...Object.keys(languages).sort().map(x=>[x,x==='cs'?'Čeština':x==='en'?'English':x])]);
    const restore=field(body,'restore','','checkbox');restore.checked=prefs.restore;
    const assoc=document.createElement('button');assoc.type='button';assoc.textContent=t('associate');
    assoc.onclick=()=>rpc('associate').then(()=>{assoc.textContent=t(platform==='linux'?'associationLinux':'associationDone');}).catch(e=>{assoc.textContent=e.message;});
    body.append(assoc);
    const details=document.createElement('details');details.className='shortcuts';
    const summary=document.createElement('summary');summary.textContent=t('shortcuts');details.append(summary);body.append(details);
    const inputs={};
    for(const a of Object.keys(defaults)) {
      const input=field(details,a,prefs.shortcuts[a]);input.readOnly=true;
      input.onkeydown=e=>{
        e.preventDefault();e.stopPropagation();
        const key=keyName(e);if(key) input.value=key;
      };
      inputs[a]=input;
    }
    const reset=document.createElement('button');reset.type='button';reset.textContent=t('redo');
    reset.onclick=()=>Object.keys(inputs).forEach(a=>inputs[a].value=defaults[a]);details.append(reset);
    const result=await modal(t('settings'),body,[['cancel',false],['apply',true,true]]);
    if(!result) return;
    const shortcuts=Object.fromEntries(Object.entries(inputs).map(([a,i])=>[a,i.value]));
    const values=Object.values(shortcuts);
    if(values.some(x=>!x) || new Set(values).size!==values.length) {await modal(t('settings'),t('shortcutConflict'),[['apply',true,true]]);return settings();}
    prefs={...prefs,theme:theme.value,language:lang.value,restore:restore.checked,shortcuts};
    updateTheme();renderChrome();await persist();
  }
  async function about() {
    const body=document.createElement('div');body.className='aboutContent';
    const icon=document.createElement('div');icon.className='aboutIcon';icon.append($('brandIcon').firstElementChild.cloneNode(true));
    const title=document.createElement('h2');title.textContent='MDedit';
    const info=document.createElement('p');info.textContent=t('version')+' '+version+' · '+t('author')+' Pavel Vraj · '+t('license')+' MIT';
    const link=document.createElement('a');link.href='https://github.com/pavelvraj/mdedit';link.textContent=t('sourceCode');
    link.onclick=e=>{e.preventDefault();rpc('sourcePage').catch(showError);};
    const credits=document.createElement('p');credits.textContent=t('credits')+': Rust, Wry, Tao, markdown-it, Turndown, DOMPurify, Mermaid';
    body.append(icon,title,info,link,credits);
    await modal(t('about'),body,[['close',true,true]]);
  }
  function focusPane() {
    if (pane==='rich' && !rich.hidden) {
      rich.focus();
      const sel=window.getSelection();
      if(richRange && rich.contains(richRange.commonAncestorContainer)) {sel.removeAllRanges();sel.addRange(richRange);}
      else if(!rich.contains(sel.anchorNode)) {const r=document.createRange();r.selectNodeContents(rich);r.collapse(false);sel.removeAllRanges();sel.addRange(r);}
      return 'rich';
    }
    pane='source';source.focus();
    if(doc())source.setSelectionRange(...doc().sel.map(n=>Math.min(n,source.value.length)));
    return 'source';
  }
  function sourceReplace(start,end,text,selectionStart,selectionEnd) {
    source.focus();source.setRangeText(text,start,end,'end');
    source.setSelectionRange(start+selectionStart,start+selectionEnd);
    record(source.value);rememberSelection();if(prefs.mode==='splitMode') {renderRich();requestAnimationFrame(()=>syncScroll('source'));}
  }
  const escHtml = s => String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  function wrap(left,right,placeholder) {
    const s=source.selectionStart,e=source.selectionEnd,content=source.value.slice(s,e)||placeholder;
    sourceReplace(s,e,left+content+right,left.length,left.length+content.length);
  }
  function lines(prefix) {
    const value=source.value,selectionStart=source.selectionStart,selectionEnd=source.selectionEnd;
    const s=value.lastIndexOf('\n',selectionStart-1)+1;
    let e=value.indexOf('\n',selectionEnd);if(e<0)e=value.length;
    const raw=value.slice(s,e).split('\n');
    const marker=/^(?:#{1,6}\s+|>\s?|[-*+]\s+(?:\[[ xX]\]\s+)?|\d+\.\s+)/;
    const output=raw.map((line,i)=>{
      const oldPrefix=line.match(marker)?.[0].length||0;
      const clean=line.slice(oldPrefix),newPrefix=prefix(i);
      const result=newPrefix+clean;
      return result;
    });
    const part=output.join('\n');
    const mapPosition=position => {
      const relative=position-s,parts=raw;
      let consumed=0,newConsumed=0;
      for(let i=0;i<parts.length;i++) {
        const line=parts[i],oldPrefix=line.match(marker)?.[0].length||0,newPrefix=prefix(i);
        const local=relative-consumed;
        if(local<=line.length || i===parts.length-1)
          return newConsumed+newPrefix.length+Math.max(0,Math.min(line.length-oldPrefix,local-oldPrefix));
        consumed+=line.length+1;newConsumed+=newPrefix.length+line.length-oldPrefix+1;
      }
      return part.length;
    };
    sourceReplace(s,e,part,mapPosition(selectionStart),mapPosition(selectionEnd));
  }
  function applyMarkdownEdit(start,end,replacement,relativeStart=0,relativeEnd=relativeStart) {
    const d=doc(),before=d.text;
    const text=before.slice(0,start)+replacement+before.slice(end);
    const target=prefs.mode==='richMode'?'rich':'source';
    record(text);source.value=text;
    const caretStart=start+relativeStart,caretEnd=start+relativeEnd;
    d.sel=[caretStart,caretEnd];
    renderTabs();renderStatus();renderRich();
    pane=target;
    if(target==='source') {source.focus();source.setSelectionRange(caretStart,caretEnd);rememberSelection();}
    else {
      rich.focus();
      const range=document.createRange();range.selectNodeContents(rich);range.collapse(false);
      const selection=window.getSelection();selection.removeAllRanges();selection.addRange(range);richRange=range.cloneRange();
    }
    if(prefs.mode==='splitMode')requestAnimationFrame(()=>syncScroll(target));
  }
  function splitTableRow(line) {
    let start=0,end=line.length;
    while(start<end && /\s/.test(line[start]))start++;
    while(end>start && /\s/.test(line[end-1]))end--;
    if(line[start]==='|')start++;
    if(line[end-1]==='|' && line[end-2]!=='\\')end--;
    const cells=[];let cellStart=start,escaped=false;
    for(let i=start;i<end;i++) {
      if(line[i]==='|' && !escaped) {cells.push(line.slice(cellStart,i).trim());cellStart=i+1;}
      escaped=line[i]==='\\'?!escaped:false;
    }
    cells.push(line.slice(cellStart,end).trim());
    return cells;
  }
  function tableLine(line) {return /(?<!\\)\|/.test(line);}
  function sourceTableContext() {
    const value=source.value,caret=source.selectionStart;
    const start=value.lastIndexOf('\n',caret-1)+1;let end=value.indexOf('\n',caret);if(end<0)end=value.length;
    const lines=value.slice(start,end).split('\n');
    if(!tableLine(lines[0]))return null;
    let blockStart=start,blockEnd=end;
    while(blockStart>0) {
      const previousEnd=blockStart-1,previousStart=value.lastIndexOf('\n',previousEnd-1)+1;
      if(!tableLine(value.slice(previousStart,previousEnd)))break;
      blockStart=previousStart;
    }
    while(blockEnd<value.length) {
      const nextStart=blockEnd+1;let nextEnd=value.indexOf('\n',nextStart);if(nextEnd<0)nextEnd=value.length;
      if(!tableLine(value.slice(nextStart,nextEnd)))break;
      blockEnd=nextEnd;
    }
    const rows=value.slice(blockStart,blockEnd).split('\n');
    let rowIndex=Math.max(0,Math.min(rows.length-1,value.slice(blockStart,start).split('\n').length-1));
    const cells=splitTableRow(rows[rowIndex]);
    const pipes=(value.slice(start,caret).match(/(?<!\\)\|/g)||[]).length,hasLeadingPipe=rows[rowIndex].trimStart().startsWith('|');
    let column=Math.max(0,Math.min(cells.length-1,pipes-(hasLeadingPipe?1:0)));
    return {start:blockStart,end:blockEnd,rows,rowIndex,column};
  }
  function applyTableAction(action) {
    if(pane==='rich' && !rich.hidden) {
      const selection=window.getSelection(),anchor=selection.anchorNode&&selection.anchorNode.nodeType===Node.ELEMENT_NODE?selection.anchorNode:selection.anchorNode&&selection.anchorNode.parentElement;
      const cell=anchor&&anchor.closest('td,th'),table=cell&&cell.closest('table');
      if(!table)return modal(t('table'),t('tableRequired'),[['apply',true,true]]);
      const column=cell.cellIndex, row=cell.parentElement, rows=Array.from(table.rows), width=Math.max(...rows.map(r=>r.cells.length));
      let focus=null;
      if(action==='addColumn') {
        for(const r of rows) {const c=document.createElement(r.parentElement.tagName==='THEAD'?'th':'td');c.textContent=' ';r.insertBefore(c,r.cells[column]||null);}
        focus=rows[Math.min(rows.length-1,rows.indexOf(row))].cells[column];
      } else if(action==='removeColumn') {
        if(width<=1)return modal(t('table'),t('lastTableColumn'),[['apply',true,true]]);
        for(const r of rows)if(r.cells[column])r.deleteCell(column);
        focus=row.cells[Math.min(column,row.cells.length-1)];
      } else if(action==='addRow') {
        const tr=document.createElement('tr');
        for(let i=0;i<width;i++){const c=document.createElement('td');c.textContent=' ';tr.append(c);}
        const body=row.parentElement.tagName==='THEAD'?table.tBodies[0]||table.createTBody():row.parentElement;
        if(row.parentElement.tagName==='THEAD')body.insertBefore(tr,body.firstChild);else row.after(tr);
        focus=tr.cells[Math.min(column,width-1)];
      } else {
        if(row.parentElement.tagName==='THEAD')return modal(t('table'),t('chooseDataRow'),[['apply',true,true]]);
        if(rows.length<=1)return modal(t('table'),t('lastTableRow'),[['apply',true,true]]);
        const next=row.nextElementSibling||row.previousElementSibling;row.remove();focus=next&&next.cells[Math.min(column,next.cells.length-1)];
      }
      if(focus){const range=document.createRange();range.selectNodeContents(focus);range.collapse(false);selection.removeAllRanges();selection.addRange(range);richRange=range.cloneRange();}
      richChanged();return;
    }
    const ctx=sourceTableContext();
    if(!ctx)return modal(t('table'),t('tableRequired'),[['apply',true,true]]);
    const rows=ctx.rows.map(splitTableRow),idx=ctx.column,width=Math.max(1,...rows.map(r=>r.length));
    const separator=row=>row.every(cell=>/^:?-{3,}:?$/.test(cell));
    if(action==='addColumn') rows.forEach((row,i)=>row.splice(Math.min(idx,row.length),0,separator(row)?'---':' '));
    else if(action==='removeColumn') {
      if(width<=1)return modal(t('table'),t('lastTableColumn'),[['apply',true,true]]);
      rows.forEach(row=>row.splice(Math.min(idx,row.length-1),1));
    } else if(action==='addRow') {
      const row=Array.from({length:width},()=> ' ');
      rows.splice(ctx.rowIndex<=1?rows.length:Math.min(rows.length,ctx.rowIndex+1),0,row);
    } else {
      if(rows.length<=2)return modal(t('table'),t('lastTableRow'),[['apply',true,true]]);
      if(ctx.rowIndex===0 || separator(rows[ctx.rowIndex]))return modal(t('table'),t('chooseDataRow'),[['apply',true,true]]);
      rows.splice(ctx.rowIndex,1);
      if(rows.length===1)rows.push(Array.from({length:Math.max(1,rows[0].length)},()=> '---'));
    }
    const text=rows.map(row=>'| '+row.join(' | ')+' |').join('\n');
    applyMarkdownEdit(ctx.start,ctx.end,text,text.length,text.length);
  }
  function flowNodeEntries(code) {
    const entries=[],reserved=new Set(['flowchart','graph','td','tb','lr','rl','bt','subgraph','end','direction']),re=/\b([A-Za-z_][A-Za-z0-9_-]*)\s*(?=\[|\(|\{|--|==|-\.|<--|$)/gm;let match;
    while((match=re.exec(code)))if(!reserved.has(match[1].toLowerCase()) && !entries.some(entry=>entry.id===match[1]))entries.push({id:match[1],start:match.index,end:match.index+match[1].length});
    return entries;
  }
  function mermaidBlocks(text) {
    const lines=text.split('\n'),blocks=[];let offset=0,open=null;
    lines.forEach((line,index)=>{
      const fence=line.match(/^\s*(`{3,}|~{3,})\s*([^\s]*)/);
      if(!open && fence && fence[2].toLowerCase()==='mermaid')open={index,start:offset,contentStart:offset+line.length+(index<lines.length-1?1:0),marker:fence[1][0],size:fence[1].length};
      else if(open && fence && fence[1][0]===open.marker && fence[1].length>=open.size) {
        blocks.push({...open,end:offset,closeEnd:offset+line.length,content:text.slice(open.contentStart,offset)});open=null;
      }
      offset+=line.length+(index<lines.length-1?1:0);
    });
    return blocks;
  }
  function activeFlow() {
    const text=doc().text,blocks=mermaidBlocks(text);let block=null,id=null;
    if(pane==='rich' && selectedFlow && selectedFlow.document===doc())block=blocks[selectedFlow.diagramIndex];
    else {
      const pos=source.selectionStart;block=blocks.find(b=>pos>=b.start && pos<=b.closeEnd);
      if(block) {
        const lineStart=text.lastIndexOf('\n',pos-1)+1,lineEnd=text.indexOf('\n',pos),line=text.slice(lineStart,lineEnd<0?text.length:lineEnd);
        const ids=flowNodeEntries(line),local=pos-lineStart;id=(ids.find(entry=>local>=entry.start && local<=entry.end)||ids[0]||{}).id;
      }
    }
    if(!block && selectedFlow && selectedFlow.document===doc())block=blocks[selectedFlow.diagramIndex];
    if(block && !id && selectedFlow && selectedFlow.document===doc())id=selectedFlow.id;
    if(!block)return null;
    const ids=flowNodeEntries(block.content);if(!id)id=ids[0]&&ids[0].id;
    return {block,id};
  }
  async function editFlow(action) {
    const active=activeFlow();
    if(!active)return modal(t('flowchart'),t('flowchartRequired'),[['apply',true,true]]);
    if(action==='deleteBlock' && !active.id)return modal(t('flowchart'),t('flowNodeRequired'),[['apply',true,true]]);
    if(action==='deleteBlock') {
      const escaped=active.id.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
      const reference=new RegExp('(^|[^A-Za-z0-9_-])'+escaped+'(?=$|[^A-Za-z0-9_-])');
      const lines=active.block.content.split('\n').filter(line=>!reference.test(line.replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/g,'').replace(/\[[^\]]*\]|\([^)]*\)|\{[^}]*\}/g,'')));
      replaceFlow(active.block,lines.join('\n'),active.id);return;
    }
    const body=document.createElement('div');
    const types=[['rect',t('rectNode')],['rounded',t('roundedNode')],['stadium',t('stadiumNode')],['diamond',t('diamondNode')],['circle',t('circleNode')],['hexagon',t('hexagonNode')]];
    const type=selectField(body,'flowNodeType','rect',types),label=field(body,'flowNodeLabel',t('flowNodeLabelDefault'));
    if(!await modal(t('flowNodePrompt'),body,[['cancel',false],['insert',true,true]]))return;
    const code=active.block.content,existing=new Set(flowNodeEntries(code).map(entry=>entry.id));let n=1,id;
    do{id='mdeditNode'+n++;}while(existing.has(id));
    const text=label.value.trim()||t('flowNodeLabelDefault');
    const safe=text.replace(/\\/g,'\\\\').replace(/"/g,'\\"').replace(/\n/g,' ');
    const shape={rect:'["'+safe+'"]',rounded:'("'+safe+'")',stadium:'(["'+safe+'"])',diamond:'{"'+safe+'"}',circle:'(("'+safe+'"))',hexagon:'{{"'+safe+'"}}'}[type.value];
    const nodes=flowNodeEntries(code),current=active.id||nodes[0]?.id;
    if(!current)return modal(t('flowchart'),t('flowNodeRequired'),[['apply',true,true]]);
    const contentLines=code.split('\n');
    const lineFor=contentLines.findIndex(line=>flowNodeEntries(line).some(entry=>entry.id===current));
    const at=lineFor<0?contentLines.length:lineFor;
    let newLine=id+shape;
    if(action==='addPredecessor')newLine=id+shape+' --> '+current;
    if(action==='addSuccessor')newLine=current+' --> '+id+shape;
    contentLines.splice(action==='addPredecessor'?at:Math.min(contentLines.length,at+1),0,newLine);
    replaceFlow(active.block,contentLines.join('\n'),action==='addPredecessor'?id:id);
  }
  function replaceFlow(block,content,selectedId) {
    const clean=content.replace(/^\n+|\n+$/g,'');
    applyMarkdownEdit(block.contentStart,block.end,clean,clean.length,clean.length);
    const blocks=mermaidBlocks(doc().text),index=blocks.findIndex(b=>b.start===block.start);
    selectedFlow={document:doc(),diagramIndex:Math.max(0,index),id:selectedId};
  }
  function insertText(text) {
    if(pane==='rich' && !rich.hidden) {document.execCommand('insertText',false,text);richChanged();}
    else {const s=source.selectionStart,e=source.selectionEnd;sourceReplace(s,e,text,text.length,text.length);}
  }
  async function format(a) {
    const target=focusPane();
    if(['addColumn','addRow','removeColumn','removeRow'].includes(a))return applyTableAction(a);
    if(['addBlock','addSuccessor','addPredecessor','deleteBlock'].includes(a))return editFlow(a);
    let label='',url='',rows=3,cols=2;
    if(['link','image','autoLink','html'].includes(a)) {
      const body=document.createElement('div');
      const selected=target==='source'?source.value.slice(source.selectionStart,source.selectionEnd):window.getSelection().toString();
      const txt=field(body,a==='image'?'alt':'text',selected || (a==='image'?t('imageText'):a==='link'?t('linkText'):''));
      const addr=a==='html'?null:field(body,'url','https://');
      const result=await modal(t(a),body,[['cancel',false],['insert',true,true]]);
      if(!result) {focusPane();return;}
      label=txt.value;url=addr?addr.value:'';
      focusPane();
    }
    if(a==='table') {
      const body=document.createElement('div');const r=field(body,'tableRows','3','number'),c=field(body,'tableCols','2','number');
      r.min=c.min=1;r.max=c.max=20;
      if(!await modal(t(a),body,[['cancel',false],['insert',true,true]])) {focusPane();return;}
      rows=Math.max(1,Math.min(20,Number(r.value)||3));cols=Math.max(1,Math.min(20,Number(c.value)||2));focusPane();
    }
    if(target==='source') {
      if(a==='bold') wrap('**','**',t('text'));
      else if(a==='italic') wrap('*','*',t('text'));
      else if(a==='underline') wrap('<u>','</u>',t('text'));
      else if(a==='strike') wrap('~~','~~',t('text'));
      else if(a==='code') wrap(tick,tick,t('codeText'));
      else if(/^h[1-6]$/.test(a)) lines(()=> '#'.repeat(Number(a[1]))+' ');
      else if(a==='paragraph') lines(()=> '');
      else if(a==='quote') lines(()=>'> ');
      else if(a==='ul') lines(()=>'- ');
      else if(a==='ol') lines(i=>(i+1)+'. ');
      else if(a==='task') lines(()=>'- [ ] ');
      else if(a==='fence') wrap(tick.repeat(3)+'\n','\n'+tick.repeat(3),t('codeText'));
      else if(a==='rule') insertText('\n\n---\n\n');
      else if(a==='break') insertText('  \n');
      else if(a==='link') insertText('['+label+']('+url+')');
      else if(a==='image') insertText('!['+label+']('+url+')');
      else if(a==='autoLink') insertText('<'+url+'>');
      else if(a==='escape') wrap('\\','',t('text'));
      else if(a==='html') insertText('\n\n'+label+'\n\n');
      else if(a==='table') {
        const line='| '+Array(cols).fill(' ').join(' | ')+' |\n';
        insertText('\n\n'+line+'| '+Array(cols).fill('---').join(' | ')+' |\n'+line.repeat(Math.max(0,rows-1))+'\n');
      }
    } else {
      const cmd=(c,v=null)=>document.execCommand(c,false,v);
      if(a==='bold') cmd('bold');
      else if(a==='italic') cmd('italic');
      else if(a==='underline') cmd('underline');
      else if(a==='strike') cmd('strikeThrough');
      else if(a==='ul') cmd('insertUnorderedList');
      else if(a==='ol') cmd('insertOrderedList');
      else if(/^h[1-6]$/.test(a)) cmd('formatBlock',a);
      else if(a==='paragraph') cmd('formatBlock','p');
      else if(a==='quote') cmd('formatBlock','blockquote');
      else if(a==='fence') cmd('formatBlock','pre');
      else if(a==='rule') cmd('insertHorizontalRule');
      else if(a==='break') cmd('insertHTML','<br>');
      else if(a==='code') cmd('insertHTML','<code>'+escHtml(window.getSelection().toString()||t('codeText'))+'</code>');
      else if(a==='link') cmd('insertHTML','<a href="'+escHtml(safeUrl(url))+'">'+escHtml(label||url)+'</a>');
      else if(a==='image') cmd('insertHTML','<img src="'+escHtml(safeUrl(url))+'" alt="'+escHtml(label)+'">');
      else if(a==='autoLink') cmd('insertHTML','<a href="'+escHtml(safeUrl(url))+'">'+escHtml(url)+'</a>');
      else if(a==='task') cmd('insertHTML','<ul><li><input type="checkbox"> '+escHtml(t('item'))+'</li></ul>');
      else if(a==='table') cmd('insertHTML','<table><thead><tr>'+('<th> </th>'.repeat(cols))+'</tr></thead><tbody>'+('<tr>'+('<td> </td>'.repeat(cols))+'</tr>').repeat(rows-1)+'</tbody></table><p><br></p>');
      else if(a==='escape') cmd('insertText',window.getSelection().toString()||t('text'));
      else if(a==='html') cmd('insertHTML',DOMPurify.sanitize(label));
      richChanged();
    }
  }
  function safeUrl(url) {return /^(?:https?:|mailto:|#|\/|\.\/|\.\.\/)/i.test(url)?url:'';}
  function historyStep(delta) {
    const d=doc();if(!d)return;
    const next=d.index+delta;if(next<0||next>=d.history.length)return;
    d.index=next;d.text=d.history[next];renderDocument();focusPane();
  }
  async function save(as=false) {
    const d=doc();if(!d)return false;
    const result=await rpc('save',{path:d.path,text:d.text,bom:d.bom,eol:d.eol,as});
    if(!result)return false;
    d.path=result.path;d.saved=d.text;renderTabs();renderStatus();await persist();return true;
  }
  async function confirmSave(i) {
    current=i;renderDocument();
    if(doc().text===doc().saved)return true;
    const answer=await modal(t('unsaved'),t('saveQuestion')+' '+name(doc())+'?',[['cancel','cancel'],['discard','discard'],['save','save',true]]);
    if(answer==='save')return await save();
    return answer==='discard';
  }
  async function closeTab(i) {
    const old=current;
    if(!await confirmSave(i))return;
    docs.splice(i,1);
    if(!docs.length){current=-1;await persist();return window.requestClose();}
    current=Math.min(old===i?i:old-(old>i?1:0),docs.length-1);
    renderDocument();focusEditor();await persist();
  }
  window.requestClose=async () => {
    if(closing || dialog.open)return;
    closing=true;
    try {
      const original=current;
      for(let i=0;i<docs.length;i++) if(docs[i].text!==docs[i].saved) {
        if(!await confirmSave(i)) {closing=false;return;}
      }
      current=original;await persist();window.ipc.postMessage(JSON.stringify({op:'quit'}));
    } catch(e) {closing=false;await showError(e);}
  };
  async function findReplace() {
    const body=document.createElement('div');const find=field(body,'search',''),replacement=field(body,'replace','');
    const result=await modal(t('find'),body,[['cancel',null],['search','find',true],['replaceAll','all']]);
    if(!result||!find.value)return;
    const d=doc(), needle=find.value;
    if(result==='all') {
      const count=d.text.split(needle).length-1;
      if(count){record(d.text.split(needle).join(replacement.value));renderDocument();}
      await modal(t('find'),t('replaced')+': '+count,[['apply',true,true]]);return;
    }
    const start=d.text.indexOf(needle,source.selectionEnd);
    const i=start<0?d.text.indexOf(needle):start;
    if(i<0){await modal(t('find'),t('noMatch'),[['apply',true,true]]);return;}
    if(prefs.mode==='richMode'){prefs.mode='splitMode';updateMode();await persist();}
    pane='source';source.focus();source.setSelectionRange(i,i+needle.length);rememberSelection();
  }
  async function clipboard(a) {
    const target=focusPane();
    if(a==='selectAll') {
      if(target==='source')source.select();else {const r=document.createRange();r.selectNodeContents(rich);const s=window.getSelection();s.removeAllRanges();s.addRange(r);rememberSelection();}
    } else if(a==='paste') {
      const text=await rpc('clipboardGet');focusPane();insertText(text);
    } else {
      const text=target==='source'?source.value.slice(source.selectionStart,source.selectionEnd):window.getSelection().toString();
      await rpc('clipboardSet',{text});
      if(a==='cut' && text) {focusPane();if(target==='source')sourceReplace(source.selectionStart,source.selectionEnd,'',0,0);else {document.execCommand('delete');richChanged();}}
    }
  }
  async function run(a) {
    if(dialog.open)return;
    if(formatActions.has(a))return format(a);
    if(a==='new'){docs.push(makeDoc());current=docs.length-1;renderDocument();focusEditor();return;}
    if(a==='open'){const result=await rpc('open');if(result.documents.length)addDocs(result.documents);focusEditor();if(result.errors.length)await showError(result.errors.join('\n'));return;}
    if(a==='save'||a==='saveAs'){const saved=await save(a==='saveAs');focusEditor();return saved;}
    if(a==='print'){window.print();return;}
    if(a==='closeTab')return closeTab(current);
    if(a==='quit')return window.requestClose();
    if(a==='settings')return settings();
    if(a==='about')return about();
    if(a==='associateAction'){await rpc('associate');return;}
    if(a==='undo'||a==='redo')return historyStep(a==='undo'?-1:1);
    if(['cut','copy','paste','selectAll'].includes(a))return clipboard(a);
    if(a==='find')return findReplace();
    if(['sourceMode','splitMode','richMode'].includes(a)){prefs.mode=a;updateMode();return persist();}
  }
  document.addEventListener('keydown',e=>{
    if(dialog.open)return;
    const key=keyName(e);
    const action=Object.keys(prefs.shortcuts).find(a=>prefs.shortcuts[a]===key);
    if(action){e.preventDefault();e.stopPropagation();run(action).catch(showError);}
  },true);
  async function init() {
    const data=await rpc('init');languages=data.languages;version=data.version;platform=data.platform;
    systemLocale=data.locale.toLowerCase().split(/[-_]/)[0];
    prefs={...prefs,...data.preferences,shortcuts:{...defaults,...(data.preferences.shortcuts||{})}};
    if(!['sourceMode','splitMode','richMode'].includes(prefs.mode))prefs.mode='splitMode';
    if(prefs.language!=='system'&&!languages[prefs.language])prefs.language='system';
    updateTheme();addDocs(data.documents);updateMode();
    if(data.errors.length)await showError(data.errors.join('\n'));
    window.mdeditReady=true;
  }
  init().catch(showError);
})();
