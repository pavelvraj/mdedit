(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const source = $('source'), sourcePane=$('sourcePane'), highlighted=$('highlighted'), rich = $('rich'), dialog = $('dialog');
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
    if(activeMode()!=='splitMode' || sourcePane.hidden || rich.hidden)return;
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
    if(activeMode()!=='splitMode')return;
    const el=driver==='source'?source:rich, applied=appliedScroll[driver];
    if(applied!==null && Math.abs(el.scrollTop-applied)<1)return;
    appliedScroll[driver]=null;scrollDriver=driver;
    if(!scrollFrame)scrollFrame=requestAnimationFrame(()=>{
      scrollFrame=0;syncScroll(scrollDriver);
    });
  }
  function syncHighlightScroll() {
    if(highlighted.hidden)return;
    highlighted.style.transform='translate('+(-source.scrollLeft)+'px,'+(-source.scrollTop)+'px)';
  }
  source.addEventListener('scroll',()=>{syncHighlightScroll();queueScroll('source');},{passive:true});
  rich.addEventListener('scroll',()=>queueScroll('rich'),{passive:true});
  window.addEventListener('resize',()=>{invalidateScrollMap();if(activeMode()==='splitMode')queueScroll('source');});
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
  const turndown = new TurndownService({headingStyle:'atx', codeBlockStyle:'fenced', bulletListMarker:'-', emDelimiter:'*', strongDelimiter:'**'});
  turndown.use(turndownPluginGfm.gfm);
  turndown.addRule('stableFencedCode', {
    filter:node=>node.nodeName==='PRE',
    replacement:(_,node)=>{
      const codeNode=node.querySelector('code')||node;
      let code=codeNode!==node?(codeNode.textContent||''):(typeof node.innerText==='string'?node.innerText:node.textContent||'');
      code=code.replace(/\r\n?/g,'\n');if(codeNode===node)code=code.replace(/\n$/,'');
      const language=(codeNode.getAttribute('class')||'').match(/(?:^|\s)language-([^\s]+)/)?.[1]||'';
      const longest=Math.max(0,...Array.from(code.matchAll(/`+/g),match=>match[0].length));
      const fence=tick.repeat(Math.max(3,longest+1));
      return '\n\n'+fence+language+'\n'+code+'\n'+fence+'\n\n';
    }
  });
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
        installFlowchartControls(element,sourceCode);
        snapshotRich();invalidateScrollMap();
        if(activeMode()==='splitMode' && pane==='source')requestAnimationFrame(()=>syncScroll('source'));
      } catch(error) {
        if(!rich.contains(element) || element.getAttribute('data-source')!==sourceCode || themeRevision!==mermaidThemeRevision)continue;
        element.classList.add('mermaid-error');
        element.title=String(error.message||error);
      }
    }
  }
  function flowNodeGroup(diagram,id,sourceCode) {
    if(!id)return null;
    const ids=flowNodeEntries(sourceCode).map(entry=>entry.id);
    const actual=ids.find(candidate=>candidate===id);
    return actual?Array.from(diagram.querySelectorAll('g.node')).find(group=>group.id&&group.id.startsWith('flowchart-'+actual+'-'))||null:null;
  }
  function flowNodeId(group,sourceCode) {
    if(!group)return null;
    const ids=flowNodeEntries(sourceCode).map(entry=>entry.id);
    return group.getAttribute('data-mdedit-flow-id')||ids.find(id=>group.id&&group.id.startsWith('flowchart-'+id+'-'))||null;
  }
  function flowLabelRange(code,id) {
    const escaped=id.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),references=new RegExp('(^|[^A-Za-z0-9_-])'+escaped+'(?=$|[^A-Za-z0-9_-])','gm');
    const shapes=[['([','])',false],['(((',')))',false],['((', '))',false],['[[',']]',false],['{{','}}',false],['[(',')]',false],['[/','/]',false],['[\\','\\]',false],['(-','-)',false],['[',']',false],['(',')',false],['{','}',false],['>',']',true]];
    let match;
    while((match=references.exec(code))) {
      let position=match.index+match[1].length+id.length;
      while(code[position]===' '||code[position]==='\t')position++;
      let shape=shapes.find(([opening])=>code.startsWith(opening,position));if(!shape)continue;
      position+=shape[0].length;while(code[position]===' '||code[position]==='\t')position++;
      const lineEnd=code.indexOf('\n',position),limit=lineEnd<0?code.length:lineEnd,quote=code[position];
      if(quote==='"'||quote==="'") {
        for(let end=position+1;end<limit;end++)if(code[end]===quote) {
          let slashes=0;for(let back=end-1;back>position&&code[back]==='\\';back--)slashes++;
          if(slashes%2===0)return {start:position+1,end,quote,raw:shape[2]};
        }
      }
      const close=code.indexOf(shape[1],position);
      if(close>=position&&close<limit)return {start:position,end:close,quote:null,raw:shape[2]};
    }
    return null;
  }
  function replaceFlowNodeLabel(code,id,value) {
    const range=flowLabelRange(code,id);if(!range)return code;
    const label=String(value).replace(/\u200b/g,'').replace(/\s+/g,' ').trim();let replacement;
    if(range.quote)replacement=label.replace(/\\/g,'\\\\').replace(new RegExp(range.quote==='"'?'"':"'",'g'),'\\'+range.quote);
    else if(range.raw)replacement=label.replace(/\]/g,'\\]');
    else replacement='"'+label.replace(/\\/g,'\\\\').replace(/"/g,'\\"')+'"';
    return code.slice(0,range.start)+replacement+code.slice(range.end);
  }
  function syncRichFlowLabel(target) {
    const element=target instanceof Element?target:target&&target.parentElement;
    const selectionNode=window.getSelection()?.anchorNode,selectionElement=selectionNode instanceof Element?selectionNode:selectionNode&&selectionNode.parentElement;
    const editor=(element&&element.closest('.mdedit-flow-label-editor'))||(selectionElement&&selectionElement.closest('.mdedit-flow-label-editor'));
    const diagram=editor&&editor.closest('.mdedit-mermaid');
    if(!editor||!diagram)return null;
    const code=diagram.getAttribute('data-source')||'',id=editor.dataset.flowId,diagramIndex=Array.from(rich.querySelectorAll('.mdedit-mermaid')).indexOf(diagram);
    if(!id||diagramIndex<0)return null;
    const updated=replaceFlowNodeLabel(code,id,editor.textContent||'');
    if(updated===code)return null;
    diagram.setAttribute('data-source',updated);selectedFlow={document:doc(),diagramIndex,id};
    return diagram;
  }
  function flowEdgeEndpoints(edge,sourceCode) {
    const ids=flowNodeEntries(sourceCode).map(entry=>entry.id),classes=Array.from(edge.classList);
    const start=classes.find(value=>value.startsWith('LS-')),end=classes.find(value=>value.startsWith('LE-'));
    const from=start&&ids.find(id=>start==='LS-'+id),to=end&&ids.find(id=>end==='LE-'+id);
    return from&&to?{from,to}:null;
  }
  function flowEdgePattern(from,to) {
    const shape='(?:\\s*(?:\\[\\[[^\\]\\n]*\\]\\]|\\[\\([^\\]\\n]*\\)\\]|\\[[^\\]\\n]*\\]|\\(\\([^\\)\\n]*\\)\\)|\\([^\\)\\n]*\\)|\\{\\{[^}\\n]*\\}\\}|\\{[^}\\n]*\\}))?';
    const node=id=>id+shape;
    const connector='\\s*(?:\\|[^|\\n]*\\|\\s*)?(?:<-->|<==>|-->|---|==>|===|-\\.->|\\.->|--o|--x|o-->|x-->|<--|<==)(?:\\s*\\|[^|\\n]*\\|)?\\s*';
    return new RegExp('('+node(from)+')'+connector+'('+node(to)+')');
  }
  function clearFlowLabelEditor(diagram) {
    const editor=diagram.querySelector(':scope > .mdedit-flow-label-editor');if(!editor)return;
    const group=flowNodeGroup(diagram,editor.dataset.flowId,diagram.getAttribute('data-source')||''),label=group&&group.querySelector('.nodeLabel');
    if(label){label.style.removeProperty('visibility');if(!label.getAttribute('style')?.trim())label.removeAttribute('style');label.removeAttribute('data-mdedit-flow-label-hidden');}
    editor.remove();
  }
  function installFlowchartControls(diagram,sourceCode,focusLabelEditor=false) {
    diagram.style.position='relative';
    const diagramIndex=Array.from(rich.querySelectorAll('.mdedit-mermaid')).indexOf(diagram);
    if(!diagram.dataset.flowUiHooks) {
      diagram.dataset.flowUiHooks='true';
      diagram.addEventListener('pointerover',event=>{
        if(event.target.closest('.mdedit-flow-connect,.mdedit-flow-edge-remove'))return;
        const edge=event.target.closest('g.edgePath');
        if(!edge||!diagram.contains(edge)||edge.contains(event.relatedTarget))return;
        const endpoints=flowEdgeEndpoints(edge,diagram.getAttribute('data-source')||'');if(!endpoints)return;
        diagram.querySelector('.mdedit-flow-edge-remove')?.remove();
        const button=document.createElement('button');button.type='button';button.className='mdedit-flow-edge-remove';button.textContent='×';button.title=t('flowDisconnect');button.setAttribute('aria-label',t('flowDisconnect'));button.contentEditable='false';
        button.addEventListener('pointerdown',click=>click.preventDefault());
        const edgeRect=edge.getBoundingClientRect(),diagramRect=diagram.getBoundingClientRect();
        button.style.left=(edgeRect.left-diagramRect.left+diagram.scrollLeft+edgeRect.width/2)+'px';
        button.style.top=(edgeRect.top-diagramRect.top+diagram.scrollTop+edgeRect.height/2)+'px';
        button.onclick=click=>{click.preventDefault();click.stopPropagation();removeFlowConnection(diagramIndex,endpoints.from,endpoints.to).catch(showError);};
        diagram.append(button);
      });
      diagram.addEventListener('pointerleave',()=>diagram.querySelector('.mdedit-flow-edge-remove')?.remove());
    }
    let control=diagram.querySelector(':scope > .mdedit-flow-connect');
    if(!control) {
      control=document.createElement('button');control.type='button';control.className='mdedit-flow-connect';control.textContent='⬇';control.title=t('flowConnect');control.setAttribute('aria-label',t('flowConnect'));control.contentEditable='false';
      control.addEventListener('pointerdown',event=>event.preventDefault());
      control.onclick=event=>{
        event.preventDefault();event.stopPropagation();
        if(!selectedFlow||selectedFlow.document!==doc()||selectedFlow.diagramIndex!==diagramIndex||!selectedFlow.id)return;
        pendingFlowLink={document:doc(),diagramIndex,from:selectedFlow.id};
        control.classList.add('armed');
      };
      diagram.append(control);
    }
    const active=selectedFlow&&selectedFlow.document===doc()&&selectedFlow.diagramIndex===diagramIndex?flowNodeGroup(diagram,selectedFlow.id,sourceCode):null;
    diagram.querySelectorAll('g.node.mdedit-flow-active').forEach(node=>node.classList.remove('mdedit-flow-active'));
    if(!active){control.hidden=true;clearFlowLabelEditor(diagram);return;}
    active.classList.add('mdedit-flow-active');control.hidden=false;
    if(pendingFlowLink&&pendingFlowLink.document===doc()&&pendingFlowLink.diagramIndex===diagramIndex)control.classList.add('armed');else control.classList.remove('armed');
    const nodeRect=active.getBoundingClientRect(),diagramRect=diagram.getBoundingClientRect();
    const controlSize=26;
    // Keep the helper fully outside the node, below its right edge. The diagram
    // already reserves 12px of bottom padding, so this placement avoids adding
    // a scroll area while keeping the button clear of the label.
    control.style.left=(nodeRect.right-diagramRect.left+diagram.scrollLeft+controlSize/2+4)+'px';
    control.style.top=(nodeRect.bottom-diagramRect.top+diagram.scrollTop-1)+'px';
    updateFlowArrowTransparency();
    if(focusLabelEditor) {
      let editor=diagram.querySelector(':scope > .mdedit-flow-label-editor');
      if(editor&&editor.dataset.flowId!==selectedFlow.id){clearFlowLabelEditor(diagram);editor=null;}
      if(!editor) {
        editor=document.createElement('div');editor.className='mdedit-flow-label-editor';editor.contentEditable='true';editor.spellcheck=false;editor.dataset.flowId=selectedFlow.id;editor.setAttribute('role','textbox');editor.setAttribute('aria-label',t('flowNodeLabel'));
        editor.textContent=active.querySelector('.nodeLabel')?.textContent.replace(/\u200b/g,'')||'';
        if(!editor.textContent.trim())editor.append(document.createElement('br'));
        diagram.append(editor);
      }
      const activeLabel=active.querySelector('.nodeLabel');if(activeLabel){activeLabel.style.visibility='hidden';activeLabel.setAttribute('data-mdedit-flow-label-hidden','true');}
      editor.style.left=(nodeRect.left-diagramRect.left+diagram.scrollLeft)+'px';editor.style.top=(nodeRect.top-diagramRect.top+diagram.scrollTop)+'px';editor.style.width=nodeRect.width+'px';editor.style.height=nodeRect.height+'px';
      editor.focus();const range=document.createRange();range.selectNodeContents(editor);range.collapse(false);const selection=window.getSelection();selection.removeAllRanges();selection.addRange(range);richRange=range.cloneRange();rememberSelection();
    }
  }
  function appendFlowConnection(diagramIndex,from,to) {
    const block=mermaidBlocks(doc().text)[diagramIndex];if(!block)return;
    const lines=block.content.replace(/\n+$/,'').split('\n');
    const exists=lines.some(line=>flowEdgePattern(from,to).test(line));
    if(!exists)lines.push('    '+from+' --> '+to);
    pendingFlowLink=null;replaceFlow(block,lines.join('\n'),to);
  }
  function removeFlowConnection(diagramIndex,from,to) {
    const block=mermaidBlocks(doc().text)[diagramIndex];if(!block)return;
    const lines=block.content.split('\n'),pattern=flowEdgePattern(from,to);let changed=false;
    const updated=lines.map(line=>{
      if(changed||!pattern.test(line))return line;
      changed=true;return line.replace(pattern,'$1\n$2');
    }).flatMap(line=>line.split('\n'));
    if(changed)replaceFlow(block,updated.join('\n'),from);
  }
  const formatActions = new Set([
    'bold','italic','underline','strike','code','h1','h2','h3','h4','h5','h6','paragraph',
    'link','image','quote','ul','ol','task','fence','rule','break','autoLink','escape','html','table',
    'addColumn','addRow','removeColumn','removeRow','addBlock','addSuccessor','addPredecessor','deleteBlock'
  ]);
  const formatIcons = {
    bold:'B',italic:'I',underline:'U',strike:'S',code:'[{ }]',ul:'• ≡',ol:'1. ≡',task:'☑',fence:'{ }',
    link:'↗',image:'▧',quote:'❝',html:'</>',escape:'\\',rule:'―',table:'▦',addColumn:'▥+',addRow:'▤+',
    removeColumn:'▥×',removeRow:'▤×',addBlock:'▭+',addSuccessor:'↓+',addPredecessor:'↑+',deleteBlock:'▭×'
  };
  const defaults = {
    new:'Ctrl+N',open:'Ctrl+O',save:'Ctrl+S',saveAs:'Ctrl+Shift+S',closeTab:'Ctrl+W',quit:'Escape',settings:'Ctrl+,',about:'Ctrl+F1',associateAction:'Ctrl+Shift+R',print:'Ctrl+P',zoomIn:'Ctrl+=',zoomOut:'Ctrl+-',
    undo:'Ctrl+Z',redo:'Ctrl+Y',cut:'Ctrl+X',copy:'Ctrl+C',paste:'Ctrl+V',selectAll:'Ctrl+A',find:'Ctrl+F',toggleWhitespace:'Ctrl+Alt+W',
    sourceMode:'Alt+1',splitMode:'Alt+2',richMode:'Alt+3',
    bold:'Ctrl+B',italic:'Ctrl+I',underline:'Ctrl+U',strike:'Ctrl+Shift+X',code:'Ctrl+E',
    h1:'Ctrl+Alt+1',h2:'Ctrl+Alt+2',h3:'Ctrl+Alt+3',h4:'Ctrl+Alt+4',h5:'Ctrl+Alt+5',h6:'Ctrl+Alt+6',paragraph:'Ctrl+Alt+0',
    link:'Ctrl+K',image:'Ctrl+Shift+I',quote:'Ctrl+Shift+Q',ul:'Ctrl+Shift+U',ol:'Ctrl+Shift+O',task:'Ctrl+Shift+L',
    fence:'Ctrl+Shift+E',rule:'Ctrl+Alt+R',table:'Ctrl+Alt+T',break:'Shift+Enter',autoLink:'Ctrl+Alt+L',escape:'Ctrl+Alt+E',html:'Ctrl+Alt+H',
    addColumn:'Ctrl+Alt+Shift+C',addRow:'Ctrl+Alt+Shift+R',removeColumn:'Ctrl+Alt+Shift+X',removeRow:'Ctrl+Alt+Shift+Delete',
    addBlock:'Ctrl+Alt+Shift+B',addSuccessor:'Ctrl+Alt+Shift+Down',addPredecessor:'Ctrl+Alt+Shift+Up',deleteBlock:'Ctrl+Alt+Shift+Backspace'
  };
  let prefs = {theme:'system',language:'system',restore:false,mode:'splitMode',defaultRichMode:'last',tabMaxWidth:220,editorZoom:100,findAllFiles:false,singleInstance:false,flowArrowTransparency:20,showWhitespace:false,shortcuts:{...defaults}};
  let languages = {}, systemLocale = 'en', version = '', platform = '', docs = [], current = -1, pane = 'source', richRange = null, richSnapshot = null, richCell = null, selectedFlow = null, pendingFlowLink = null, zoomWheelRemainder = 0, closing = false, seq = 0;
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
  window.openDocuments = data => {
    if(data.documents?.length){addDocs(data.documents);updateMode();}
    if(data.errors?.length)showError(data.errors.join('\n')).catch(console.error);
  };
  const language = () => prefs.language === 'system' ? (languages[systemLocale] ? systemLocale : 'en') : prefs.language;
  const t = key => (languages[language()] || {})[key] || (languages.en || {})[key] || key;
  function updateEditorZoom() {
    const zoom=Math.max(60,Math.min(200,Number(prefs.editorZoom)||100))/100;
    document.documentElement.style.setProperty('--source-font-size',(14*zoom)+'px');
    document.documentElement.style.setProperty('--rich-font-size',(16*zoom)+'px');
  }
  function changeEditorZoom(direction) {
    prefs.editorZoom=Math.max(60,Math.min(200,(Number(prefs.editorZoom)||100)+direction*10));
    updateEditorZoom();persist().catch(showError);
  }
  function updateFlowArrowTransparency() {
    const transparency=Math.max(0,Math.min(100,Number(prefs.flowArrowTransparency??20)));
    rich.querySelectorAll('.mdedit-flow-connect').forEach(button=>button.style.opacity=String(1-transparency/100));
  }
  const doc = () => docs[current];
  const name = d => d.path ? d.path.split(/[\\/]/).pop() : t('untitled') + ' ' + d.number;
  const extension = d => d&&d.path ? (d.path.split(/[\\/]/).pop().match(/\.([^.]+)$/)?.[1]||'').toLowerCase() : '';
  function docKind(d) {
    if(!d||!d.path)return 'markdown';
    const ext=extension(d);
    if(['md','markdown','mdown','mkd','mkdn'].includes(ext))return 'markdown';
    if(['html','htm','xhtml'].includes(ext))return 'html';
    if(ext==='rtf')return 'rtf';
    return 'text';
  }
  const supportsRich = d => ['markdown','html','rtf'].includes(docKind(d));
  const activeMode = () => supportsRich(doc())?prefs.mode:'sourceMode';
  const sourceLanguages = {
    rs:'rust',js:'javascript',mjs:'javascript',cjs:'javascript',jsx:'javascript',ts:'typescript',tsx:'typescript',py:'python',pyw:'python',
    c:'c',h:'c',cc:'cpp',cpp:'cpp',cxx:'cpp',hpp:'cpp',cs:'csharp',go:'go',java:'java',kt:'kotlin',kts:'kotlin',swift:'swift',rb:'ruby',php:'php',
    sh:'bash',bash:'bash',zsh:'bash',ps1:'powershell',psm1:'powershell',bat:'dos',cmd:'dos',sql:'sql',lua:'lua',pl:'perl',r:'r',scala:'scala',
    html:'xml',htm:'xml',xhtml:'xml',xml:'xml',svg:'xml',css:'css',scss:'scss',less:'less',json:'json',jsonc:'json',yaml:'yaml',yml:'yaml',
    toml:'toml',ini:'ini',cfg:'ini',conf:'ini',properties:'ini',env:'bash',diff:'diff',patch:'diff',mk:'makefile',gradle:'groovy',vue:'xml',svelte:'xml'
  };
  function sourceLanguage(d) {
    if(!d||docKind(d)==='markdown'||docKind(d)==='rtf')return '';
    const base=name(d).toLowerCase();
    if(['dockerfile','containerfile'].includes(base))return 'dockerfile';
    if(['makefile','gnumakefile'].includes(base))return 'makefile';
    if(['.editorconfig','.gitconfig'].includes(base))return 'ini';
    return sourceLanguages[extension(d)]||'';
  }
  let highlightFrame=0;
  function markedWhitespace(html) {
    const template=document.createElement('template');template.innerHTML=html;
    const walker=document.createTreeWalker(template.content,NodeFilter.SHOW_TEXT),nodes=[];
    while(walker.nextNode())if(/[ \t\n]/.test(walker.currentNode.nodeValue||''))nodes.push(walker.currentNode);
    for(const node of nodes) {
      const value=node.nodeValue||'',fragment=document.createDocumentFragment();let plain='';
      const flush=()=>{if(plain){fragment.append(document.createTextNode(plain));plain='';}};
      for(const char of value) {
        if(char===' '||char==='\t') {
          flush();const marker=document.createElement('span');marker.className=char===' '?'mdedit-whitespace-space':'mdedit-whitespace-tab';marker.textContent=char;fragment.append(marker);
        } else if(char==='\n') {
          flush();const marker=document.createElement('span');marker.className='mdedit-whitespace-eol';fragment.append(marker,document.createTextNode('\n'));
        } else plain+=char;
      }
      flush();node.replaceWith(fragment);
    }
    return template.innerHTML;
  }
  function renderHighlight() {
    const lang=sourceLanguage(doc()),showWhitespace=Boolean(prefs.showWhitespace);
    sourcePane.classList.toggle('syntax',!!lang);sourcePane.classList.toggle('show-whitespace',showWhitespace);highlighted.hidden=!lang&&!showWhitespace;
    if(!lang&&!showWhitespace){highlighted.replaceChildren();return;}
    const activeLanguage=lang&&hljs.getLanguage(lang)?lang:'plaintext';
    let result;
    if(lang)result=hljs.highlight(source.value,{language:activeLanguage,ignoreIllegals:true}).value+(source.value.endsWith('\n')?'\n':'');
    else {const text=document.createElement('span');text.textContent=source.value;result=text.innerHTML;}
    if(showWhitespace)result=markedWhitespace(result);
    highlighted.innerHTML='<code class="hljs language-'+activeLanguage+'">'+result+'</code>';
    syncHighlightScroll();
  }
  function decorateRichWhitespace(root,enabled) {
    if(!root)return;
    root.classList.toggle('mdedit-show-whitespace',enabled);
    if(!enabled) {
      Array.from(root.querySelectorAll('.mdedit-whitespace-char')).reverse().forEach(marker=>marker.replaceWith(...Array.from(marker.childNodes)));
      root.querySelectorAll('.mdedit-rich-eol').forEach(marker=>marker.remove());
      return;
    }
    const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT),nodes=[];
    while(walker.nextNode()) {
      const node=walker.currentNode,parent=node.parentElement;
      if(!/[ \t]/.test(node.nodeValue||'')||parent?.closest('.mdedit-whitespace-char,.mdedit-flow-label-editor,.mdedit-mermaid,[data-mdedit-editor-only],button,svg'))continue;
      nodes.push(node);
    }
    for(const node of nodes)for(let index=(node.nodeValue||'').length-1;index>=0;index--) {
      const char=node.nodeValue[index];if(char!==' '&&char!=='\t')continue;
      const range=document.createRange();range.setStart(node,index);range.setEnd(node,index+1);
      const marker=document.createElement('span');marker.className='mdedit-whitespace-char '+(char===' '?'mdedit-whitespace-space':'mdedit-whitespace-tab');
      try {range.surroundContents(marker);} catch {}
    }
    root.querySelectorAll('br').forEach(br=>{
      if(br.closest('.mdedit-flow-label-editor,.mdedit-mermaid,[data-mdedit-editor-only],button'))return;
      if(br.previousSibling instanceof Element&&br.previousSibling.classList.contains('mdedit-rich-eol'))return;
      const marker=document.createElement('span');marker.className='mdedit-rich-eol';marker.setAttribute('aria-hidden','true');br.before(marker);
    });
  }
  function queueHighlight() {
    if(highlightFrame)return;
    highlightFrame=requestAnimationFrame(()=>{highlightFrame=0;renderHighlight();});
  }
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
    if (selection.rangeCount && rich.contains(selection.anchorNode) && rich.contains(selection.focusNode)) {
      richRange=selection.getRangeAt(0).cloneRange();
      const element=selection.anchorNode.nodeType===Node.ELEMENT_NODE?selection.anchorNode:selection.anchorNode.parentElement;
      const cell=element&&element.closest('td,th');
      if(richCell&&richCell!==cell)richCell.classList.remove('mdedit-active-cell');
      richCell=cell||null;if(richCell)richCell.classList.add('mdedit-active-cell');
    } else if(richCell && !rich.contains(richCell))richCell=null;
  }
  function richDirectChild(node) {
    let element=node&&node.nodeType===Node.ELEMENT_NODE?node:node&&node.parentElement;
    while(element&&element.parentNode!==rich)element=element.parentElement;
    return element&&element.parentNode===rich?element:null;
  }
  function richPointToMarkdown(node,offset) {
    if(!doc())return 0;
    const root=richDirectChild(node),nodes=richNodes(),index=nodes.indexOf(root);
    let block=richSnapshot&&richSnapshot.text===doc().text?richSnapshot.blocks[index]:null;
    if(!block&&index>=0) {
      const tokens=md.parse(doc().text,{}).filter(token=>token.level===0&&token.map&&token.nesting!==-1),lines=doc().text.split('\n'),offsets=[0];
      for(let i=0;i<lines.length;i++)offsets.push(Math.min(doc().text.length,offsets[i]+lines[i].length+1));
      const token=tokens[index];if(token)block={start:offsets[token.map[0]],end:offsets[token.map[1]]};
    }
    if(!root||!block)return doc().sel?.[0]||0;
    try {
      const range=document.createRange(),fragment=document.createElement('div');
      range.selectNodeContents(root);range.setEnd(node,offset);fragment.append(range.cloneContents());
      const prefix=turndown.turndown(fragment).replace(/^\n+|\n+$/g,'');
      return Math.max(block.start,Math.min(block.end,block.start+prefix.length));
    } catch {return doc().sel?.[0]||0;}
  }
  function markdownSelection() {
    if(pane!=='rich'||rich.hidden)return {start:source.selectionStart,end:source.selectionEnd};
    const selection=window.getSelection();
    if(selection.rangeCount&&rich.contains(selection.anchorNode)&&rich.contains(selection.focusNode)) {
      const a=richPointToMarkdown(selection.anchorNode,selection.anchorOffset),b=richPointToMarkdown(selection.focusNode,selection.focusOffset);
      return {start:Math.min(a,b),end:Math.max(a,b)};
    }
    const [start,end]=doc()?.sel||[0,0];return {start,end};
  }
  document.addEventListener('selectionchange', rememberSelection);
  source.addEventListener('focus', () => {pane='source';});
  rich.addEventListener('focus', () => {pane='rich';});
  source.addEventListener('select', rememberSelection);
  function htmlAttributes(element) {
    return Array.from(element.attributes,attribute=>' '+attribute.name+'="'+escHtml(attribute.value)+'"').join('');
  }
  function rtfToHtml(text) {
    let state={bold:false,italic:false,underline:false,strike:false},uc=1,html='',open=[],skip=false;
    const stack=[],tags=current=>[...(current.bold?['strong']:[]),...(current.italic?['em']:[]),...(current.underline?['u']:[]),...(current.strike?['s']:[])];
    const transition=()=>{
      const desired=skip?[]:tags(state);let common=0;
      while(common<open.length&&common<desired.length&&open[common]===desired[common])common++;
      for(let i=open.length-1;i>=common;i--)html+='</'+open[i]+'>';
      open=open.slice(0,common);
      for(let i=common;i<desired.length;i++){html+='<'+desired[i]+'>';open.push(desired[i]);}
    };
    const emit=value=>{if(skip)return;transition();html+=escHtml(value);};
    const raw=value=>{if(skip)return;transition();html+=value;};
    for(let i=0;i<text.length;) {
      const ch=text[i];
      if(ch==='{') {
        stack.push({state:{...state},skip});
        if(!skip&&/^\s*\\(?:\*|fonttbl\b|colortbl\b|stylesheet\b|info\b|pict\b|object\b|header\b|footer\b|generator\b|filetbl\b|listtable\b|listoverridetable\b)/i.test(text.slice(i+1)))skip=true;
        i++;continue;
      }
      if(ch==='}') {const previous=stack.pop();if(previous){state=previous.state;skip=previous.skip;transition();}i++;continue;}
      if(ch!=='\\'){emit(ch);i++;continue;}
      const next=text[i+1];
      if(next==='\\'||next==='{'||next==='}') {emit(next);i+=2;continue;}
      if(next==="'") {
        const hex=text.slice(i+2,i+4);
        if(/^[\da-f]{2}$/i.test(hex))emit(new TextDecoder('windows-1252').decode(Uint8Array.of(parseInt(hex,16))));
        i+=4;continue;
      }
      if(next==='~'){emit('\u00a0');i+=2;continue;}
      if(next==='-'||next==='_'){emit(next==='-'?'\u00ad':'\u2011');i+=2;continue;}
      const match=text.slice(i+1).match(/^([a-z]+)(-?\d+)? ?/i);
      if(!match){i+=Math.min(2,text.length-i);continue;}
      const word=match[1].toLowerCase(),value=match[2]===undefined?null:Number(match[2]);i+=1+match[0].length;
      if(word==='uc'&&value!==null){uc=Math.max(0,Math.min(8,value));continue;}
      if(word==='u'&&value!==null){emit(String.fromCharCode(value<0?value+65536:value));let skipChars=uc;while(skipChars>0&&i<text.length&&text[i]!=='}'){if(text[i]==='\\'&&i+1<text.length)i+=2;else i++;skipChars--;}continue;}
      if(word==='b')state.bold=value!==0;
      else if(word==='i')state.italic=value!==0;
      else if(word==='ul')state.underline=value!==0;
      else if(word==='ulnone')state.underline=false;
      else if(word==='strike')state.strike=value!==0;
      else if(word==='plain')state={bold:false,italic:false,underline:false,strike:false};
      else if(word==='par'||word==='line')raw('<br>');
      else if(word==='cell')emit('\t');
      else if(word==='row')raw('<br>');
      else if(word==='tab')emit('\t');
      transition();
    }
    for(let i=open.length-1;i>=0;i--)html+='</'+open[i]+'>';
    return '<div>'+html+'</div>';
  }
  function htmlToRtf(markup) {
    const parsed=new DOMParser().parseFromString('<body>'+markup+'</body>','text/html');
    const escapeText=value=>{
      let output='';
      for(let i=0;i<value.length;i++) {
        const character=value[i],code=value.charCodeAt(i);
        if(character==='\\'||character==='{'||character==='}')output+='\\'+character;
        else if(character==='\n'||character==='\r')continue;
        else if(character==='\t')output+='\\tab ';
        else if(code>=32&&code<=126)output+=character;
        else if(code>=32)output+='\\u'+(code>32767?code-65536:code)+'?';
      }
      return output;
    };
    const walk=node=>{
      if(node.nodeType===Node.TEXT_NODE)return escapeText(node.nodeValue||'');
      if(node.nodeType!==Node.ELEMENT_NODE)return Array.from(node.childNodes,walk).join('');
      const tag=node.tagName.toLowerCase(),inside=Array.from(node.childNodes,walk).join('');
      if(tag==='br')return '\\line\n';
      if(tag==='p'||tag==='div'||/^h[1-6]$/.test(tag))return (/^h[1-6]$/.test(tag)?'{\\b\\fs'+(tag==='h1'?36:tag==='h2'?30:24)+' ':'')+inside+(/^h[1-6]$/.test(tag)?'}':'')+'\\par\n';
      if(tag==='strong'||tag==='b')return '{\\b '+inside+'}';
      if(tag==='em'||tag==='i')return '{\\i '+inside+'}';
      if(tag==='u')return '{\\ul '+inside+'}';
      if(tag==='s'||tag==='del'||tag==='strike')return '{\\strike '+inside+'}';
      if(tag==='pre'||tag==='code')return '{\\fmodern '+inside+'}';
      if(tag==='li')return '\\par\\bullet\\tab '+inside;
      if(tag==='a'&&node.getAttribute('href'))return '{\\field{\\*\\fldinst HYPERLINK "'+escapeText(node.getAttribute('href'))+'"}{\\fldrslt '+inside+'}}';
      if(tag==='img')return escapeText(node.getAttribute('alt')||'');
      if(tag==='td'||tag==='th')return inside+'\\tab ';
      if(tag==='tr')return inside+'\\par\n';
      return inside;
    };
    return '{\\rtf1\\ansi\\uc1 '+Array.from(parsed.body.childNodes,walk).join('')+'}';
  }
  function renderRich() {
    invalidateScrollMap();
    richCell=null;
    const current=doc(),kind=docKind(current);
    if(kind==='html') {
      const parsed=new DOMParser().parseFromString(current.text,'text/html');
      current.htmlEnvelope={wrapped:/<!doctype\b|<html\b|<head\b|<body\b/i.test(current.text),doctype:(current.text.match(/<!doctype[^>]*>/i)||[])[0]||'',htmlAttrs:htmlAttributes(parsed.documentElement),bodyAttrs:htmlAttributes(parsed.body),head:parsed.head.innerHTML,bodyScripts:Array.from(parsed.body.querySelectorAll('script'),script=>script.outerHTML).join('')};
      rich.innerHTML=DOMPurify.sanitize(parsed.body.innerHTML);
    } else if(kind==='rtf')rich.innerHTML=DOMPurify.sanitize(rtfToHtml(current.text));
    else if(kind==='markdown')rich.innerHTML=DOMPurify.sanitize(md.render(current.text));
    else rich.textContent=current?current.text:'';
    if(kind==='markdown')for (const li of rich.querySelectorAll('li')) {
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
    if(kind==='markdown')addRichBlankPlaceholders();
    decorateRichWhitespace(rich,Boolean(prefs.showWhitespace));
    richRange=null;
    if(kind==='markdown'){snapshotRich();renderMermaid();}else richSnapshot=null;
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
  function richHtmlForSave() {
    const copy=rich.cloneNode(true);
    Array.from(copy.querySelectorAll('.mdedit-whitespace-char')).reverse().forEach(marker=>marker.replaceWith(...Array.from(marker.childNodes)));
    copy.querySelectorAll('.mdedit-rich-eol').forEach(marker=>marker.remove());
    for(const image of copy.querySelectorAll('img[data-md-src]')) {image.setAttribute('src',image.getAttribute('data-md-src'));image.removeAttribute('data-md-src');}
    return copy.innerHTML;
  }
  function richNodes() {
    return Array.from(rich.childNodes).filter(n=>(n.nodeType!==Node.TEXT_NODE || n.textContent.trim())&&!(n.nodeType===Node.ELEMENT_NODE&&n.hasAttribute('data-mdedit-editor-only')));
  }
  function nodeSignature(n) {
    if(n.nodeType!==Node.ELEMENT_NODE)return n.textContent;
    if(!n.classList.contains('mdedit-mermaid'))return n.outerHTML;
    const copy=n.cloneNode(true);copy.querySelectorAll('.mdedit-flow-connect,.mdedit-flow-edge-remove,.mdedit-flow-label-editor').forEach(node=>node.remove());
    copy.querySelectorAll('[data-mdedit-flow-label-hidden]').forEach(node=>{node.style.removeProperty('visibility');if(!node.getAttribute('style')?.trim())node.removeAttribute('style');node.removeAttribute('data-mdedit-flow-label-hidden');});
    copy.querySelectorAll('.mdedit-flow-active').forEach(node=>node.classList.remove('mdedit-flow-active'));
    return copy.outerHTML;
  }
  function addRichBlankPlaceholders() {
    if(docKind(doc())!=='markdown')return;
    const text=doc().text,diagrams=Array.from(rich.querySelectorAll('.mdedit-mermaid')),blocks=mermaidBlocks(text);
    const addAfter=(start,count)=>{
      let anchor=start;
      for(let index=0;index<count;index++) {
        const paragraph=document.createElement('p');paragraph.className='mdedit-flow-exit';paragraph.setAttribute('data-mdedit-editor-only','true');paragraph.append(document.createElement('br'));
        anchor.after(paragraph);anchor=paragraph;
      }
    };
    blocks.forEach((block,index)=>{
      const gap=text.slice(block.closeEnd).match(/^\n+/)?.[0].length||0;
      if(gap>1&&diagrams[index])addAfter(diagrams[index],gap-1);
    });
    const lastFlow=blocks[blocks.length-1],flowAtEnd=lastFlow&&!text.slice(lastFlow.closeEnd).trim();
    if(!flowAtEnd) {
      const trailing=text.match(/\n+$/)?.[0].length||0,count=Math.max(0,trailing-1),anchor=rich.lastElementChild;
      if(anchor&&count)addAfter(anchor,count);
    }
  }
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
    renderHighlight();renderRich();renderTabs();renderStatus();
  }
  function renderTabs() {
    document.documentElement.style.setProperty('--tab-max-width',Math.max(100,Math.min(600,Number(prefs.tabMaxWidth)||220))+'px');
    $('files').replaceChildren();
    docs.forEach((d,i) => {
      const tab=document.createElement('div'); tab.className='tab'+(i===current?' active':'');
      const label=document.createElement('button'); label.textContent=name(d)+(d.text!==d.saved?' •':''); label.title=d.path || name(d);
      label.onclick=() => {rememberSelection();current=i;updateMode();};
      const close=document.createElement('button'); close.textContent='×'; close.title=t('closeTab'); close.onclick=() => closeTab(i).catch(showError);
      tab.append(label,close); $('files').append(tab);
    });
    document.title=(doc()?name(doc())+' — ':'')+'MDedit';
    window.ipc.postMessage(JSON.stringify({op:'title',title:document.title}));
  }
  function focusEditor() {
    if(!doc())return;
    if(activeMode()==='richMode') {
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
    queueHighlight();
    if (activeMode()==='splitMode') {renderRich();requestAnimationFrame(()=>syncScroll('source'));}
  });
  function richChanged() {
    if(prefs.showWhitespace){decorateRichWhitespace(rich,false);decorateRichWhitespace(rich,true);rememberSelection();}
    if(docKind(doc())==='html'||docKind(doc())==='rtf') {
      const current=doc(),shell=current.htmlEnvelope;
      const text=docKind(current)==='html'
        ? (shell&&shell.wrapped
          ? (shell.doctype?shell.doctype+'\n':'')+'<html'+shell.htmlAttrs+'><head>'+shell.head+'</head><body'+shell.bodyAttrs+'>'+richHtmlForSave()+(shell.bodyScripts||'')+'</body></html>'
          : richHtmlForSave()+(shell&&shell.bodyScripts||''))
        : htmlToRtf(rich.innerHTML);
      const top=source.scrollTop;record(text);source.value=text;source.scrollTop=top;renderHighlight();invalidateScrollMap();
      if(activeMode()==='splitMode')requestAnimationFrame(()=>syncScroll('rich'));
      return;
    }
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
        if(after&&!replacement.endsWith('\n'))replacement+=after.startsWith('\n')?'\n':'\n\n';
        else if(!after&&old.text.slice(start,end).endsWith('\n')&&!replacement.endsWith('\n'))replacement+='\n';
      }
      text=before+replacement+after;
    } else {
      const serializable=rich.cloneNode(true);
      serializable.querySelectorAll('[data-mdedit-editor-only],.mdedit-flow-connect,.mdedit-flow-edge-remove,.mdedit-flow-label-editor').forEach(node=>node.remove());
      text=turndown.turndown(serializable);
      const trailing=doc().text.match(/\n+$/)?.[0]||'';
      if(trailing&&!text.endsWith(trailing))text=text.replace(/\n*$/,'')+trailing;
    }
    const top=source.scrollTop;
    record(text);source.value=text;source.scrollTop=top;snapshotRich();renderHighlight();invalidateScrollMap();
    if(activeMode()==='splitMode')requestAnimationFrame(()=>syncScroll('rich'));
  }
  rich.addEventListener('input',event=>{
    syncRichFlowLabel(event.target);
    const placeholder=richSelectionAncestor('[data-mdedit-editor-only]');
    if(placeholder)placeholder.removeAttribute('data-mdedit-editor-only');
    richChanged();
  });
  rich.addEventListener('focusout',event=>{
    const target=event.target instanceof Element?event.target:event.target&&event.target.parentElement;
    const label=target&&target.closest('.nodeLabel[contenteditable="true"]');
    const selectedDiagram=selectedFlow&&selectedFlow.document===doc()?rich.querySelectorAll('.mdedit-mermaid')[selectedFlow.diagramIndex]:null;
    const diagram=label&&label.closest('.mdedit-mermaid')||selectedDiagram;
    if(diagram)setTimeout(()=>{if(rich.contains(diagram)&&!diagram.contains(document.activeElement))renderMermaid();},0);
  });
  function insertRichCodeNewline() {
    const selection=window.getSelection();if(!selection.rangeCount)return;
    const range=selection.getRangeAt(0);range.deleteContents();
    const node=range.startContainer,offset=range.startOffset;
    if(node.nodeType===Node.TEXT_NODE) {
      node.insertData(offset,'\n');range.setStart(node,offset+1);
    } else {
      const newline=document.createTextNode('\n');range.insertNode(newline);range.setStartAfter(newline);
    }
    range.collapse(true);selection.removeAllRanges();selection.addRange(range);richRange=range.cloneRange();richChanged();
  }
  function splitRichInlineCodeOnEnter(code) {
    const selection=window.getSelection();if(!selection.rangeCount)return;
    const range=selection.getRangeAt(0);range.deleteContents();
    const cursor=selection.getRangeAt(0).cloneRange();cursor.collapse(true);
    const block=code.closest('li,p,h1,h2,h3,h4,h5,h6')||code.parentElement;
    if(!block||!block.parentNode)return;
    const tailRange=document.createRange();tailRange.setStart(cursor.startContainer,cursor.startOffset);tailRange.setEnd(block,block.childNodes.length);
    const tail=tailRange.extractContents(),next=document.createElement(block.tagName==='LI'?'li':'p');
    if(tail.childNodes.length)next.append(tail);else next.append(document.createElement('br'));
    block.after(next);setRichCaret(next,true);richChanged();
  }
  function enterRichFlowchart() {
    if(!selectedFlow||selectedFlow.document!==doc())return false;
    const diagram=rich.querySelectorAll('.mdedit-mermaid')[selectedFlow.diagramIndex];if(!diagram)return false;
    let paragraph=diagram.nextElementSibling;
    if(!paragraph||!paragraph.hasAttribute('data-mdedit-editor-only')) {
      paragraph=document.createElement('p');paragraph.className='mdedit-flow-exit';paragraph.setAttribute('data-mdedit-editor-only','true');paragraph.append(document.createElement('br'));diagram.after(paragraph);
    }
    selectedFlow=null;pendingFlowLink=null;clearFlowLabelEditor(diagram);installFlowchartControls(diagram,diagram.getAttribute('data-source')||'');setRichCaret(paragraph,true);return true;
  }
  rich.addEventListener('keydown',event=>{
    if(event.key.startsWith('Arrow')&&moveRichTableCaret(event.key)){event.preventDefault();return;}
    if(event.key!=='Enter'||event.isComposing)return;
    if(enterRichFlowchart()){event.preventDefault();return;}
    if(richSelectionAncestor('pre')){event.preventDefault();insertRichCodeNewline();return;}
    const code=richSelectionAncestor('code');
    if(code&&!code.closest('pre')){event.preventDefault();splitRichInlineCodeOnEnter(code);}
  });
  rich.addEventListener('beforeinput',event=>{
    if(event.inputType!=='insertParagraph'&&event.inputType!=='insertLineBreak')return;
    const pre=richSelectionAncestor('pre');
    if(pre){event.preventDefault();insertRichCodeNewline();return;}
    const code=richSelectionAncestor('code');
    if(code&&!code.closest('pre')){event.preventDefault();splitRichInlineCodeOnEnter(code);}
  });
  rich.addEventListener('change', e => {if(e.target.type==='checkbox') {e.target.toggleAttribute('checked',e.target.checked);richChanged();}});
  rich.addEventListener('click', e => {
    if(e.target.closest('a')) e.preventDefault();
    if(e.target.closest('.mdedit-flow-label-editor'))return;
    const diagram=e.target.closest('.mdedit-mermaid');
    if(!diagram){selectedFlow=null;pendingFlowLink=null;return;}
    if(e.target.closest('.mdedit-flow-connect,.mdedit-flow-edge-remove'))return;
    const diagrams=Array.from(rich.querySelectorAll('.mdedit-mermaid'));
    const diagramIndex=diagrams.indexOf(diagram), code=diagram.getAttribute('data-source')||'';
    const group=e.target.closest('g.node');
    const id=flowNodeId(group,code);
    if(id&&pendingFlowLink&&pendingFlowLink.document===doc()&&pendingFlowLink.diagramIndex===diagramIndex) {
      if(pendingFlowLink.from!==id)appendFlowConnection(diagramIndex,pendingFlowLink.from,id);
      else {pendingFlowLink=null;selectedFlow={document:doc(),diagramIndex,id};installFlowchartControls(diagram,code,true);}
      return;
    }
    selectedFlow={document:doc(),diagramIndex,id:id||null};
    installFlowchartControls(diagram,code,true);
  });
  function updateMode() {
    const mode=activeMode();sourcePane.hidden=mode==='richMode';rich.hidden=mode==='sourceMode';
    pane=mode==='richMode'?'rich':'source';
    if (doc()) renderDocument();
    renderChrome();
    if(mode==='splitMode')requestAnimationFrame(()=>syncScroll(pane));
    focusEditor();
  }
  function updateTheme() {
    if (prefs.theme==='system') delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme=prefs.theme;
    document.documentElement.lang=language();
    const dark=prefs.theme==='dark'||prefs.theme==='system'&&matchMedia('(prefers-color-scheme: dark)').matches;
    $('highlightLightTheme').disabled=dark;$('highlightDarkTheme').disabled=!dark;
    configureMermaidTheme();
    if(rich.isConnected && rich.querySelector('.mdedit-mermaid'))renderMermaid();
  }
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change',()=>{
    if(prefs.theme==='system')updateTheme();
  });
  function persist() {return rpc('state',{preferences:prefs,paths:docs.filter(d=>d.path).map(d=>d.path)});}
  function makeButton(action, label, icon) {
    const b=document.createElement('button'); b.dataset.action=action; b.textContent=icon || t(action);
    b.title=(action==='escape'?t('escapeHelp'):t(action))+' ('+(prefs.shortcuts[action] || '')+')'; b.setAttribute('aria-label',t(action));
    b.onpointerdown=e => {rememberSelection();e.preventDefault();};
    b.onclick=() => run(action).catch(showError);
    if (label) b.classList.add(label);
    return b;
  }
  function renderChrome() {
    document.querySelectorAll('header [data-action]').forEach(b => {
      const a=b.dataset.action;
      if(a==='new')b.textContent='+';else if(a==='settings')b.textContent='⚙';
      b.title=t(a)+' ('+(prefs.shortcuts[a]||'')+')';b.setAttribute('aria-label',t(a));
    });
    const primary=$('primaryToolbar'),format=$('formattingToolbar');
    primary.replaceChildren();format.replaceChildren();
    format.hidden=!supportsRich(doc());
    const sep=container=>{const el=document.createElement('span');el.className='sep';container.append(el);};
    const button=(container,a,icon,label=true)=>{
      const b=makeButton(a,label?'labelButton':null,icon);
      container.append(b);return b;
    };
    button(primary,'undo','↶',false);button(primary,'redo','↷',false);sep(primary);
    button(primary,'open','↝',false);button(primary,'save','⨃',false);button(primary,'print','⁛',false);button(primary,'closeTab','✕',false);sep(primary);
    button(primary,'copy','▢',false);button(primary,'cut','✂',false);button(primary,'paste','▣',false);sep(primary);
    button(primary,'find','⌕',false);
    const whitespace=button(primary,'toggleWhitespace','¶',false),whitespaceLabel=t(prefs.showWhitespace?'hideWhitespace':'showWhitespace');
    whitespace.classList.toggle('active',Boolean(prefs.showWhitespace));whitespace.title=whitespaceLabel+' ('+(prefs.shortcuts.toggleWhitespace||'')+')';whitespace.setAttribute('aria-label',whitespaceLabel);sep(primary);
    const modes=document.createElement('span');modes.className='group';
    modes.hidden=!supportsRich(doc());
    for(const a of ['sourceMode','splitMode','richMode']) {
      const b=makeButton(a,activeMode()===a?'active':null);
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
    for(const [a,icon] of [['ul',formatIcons.ul],['ol',formatIcons.ol],['task',formatIcons.task],['rule',formatIcons.rule]])button(format,a,icon,false);
    sep(format);
    for(const [a,icon] of [['fence',formatIcons.fence],['code',formatIcons.code],['link',formatIcons.link],['image',formatIcons.image],['quote',formatIcons.quote],['html',formatIcons.html],['escape',formatIcons.escape]])button(format,a,icon,false);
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
      const input=$('dialogBody').querySelector('input:not([type=checkbox]),textarea'); if(input) {input.focus(); if(input.select) input.select();}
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
    const defaultRichMode=selectField(body,'defaultRichMode',prefs.defaultRichMode||'last',[['sourceMode',t('sourceMode')],['splitMode',t('splitMode')],['richMode',t('richMode')],['last',t('lastUsed')]]);
    const restore=field(body,'restore','','checkbox');restore.checked=prefs.restore;
    const singleInstance=field(body,'singleInstance','','checkbox');singleInstance.checked=Boolean(prefs.singleInstance);
    const flowArrowTransparency=field(body,'flowArrowTransparency',String(prefs.flowArrowTransparency??20),'number');flowArrowTransparency.min=0;flowArrowTransparency.max=100;flowArrowTransparency.step=5;
    const tabWidth=field(body,'tabMaxWidth',String(prefs.tabMaxWidth||220),'number');tabWidth.min=100;tabWidth.max=600;tabWidth.step=10;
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
    prefs={...prefs,theme:theme.value,language:lang.value,defaultRichMode:defaultRichMode.value,restore:restore.checked,singleInstance:singleInstance.checked,flowArrowTransparency:Math.max(0,Math.min(100,Number(flowArrowTransparency.value)||0)),tabMaxWidth:Math.max(100,Math.min(600,Number(tabWidth.value)||220)),shortcuts};
    updateTheme();updateEditorZoom();updateFlowArrowTransparency();renderChrome();await persist();
  }
  async function about() {
    const body=document.createElement('div');body.className='aboutContent';
    const icon=document.createElement('div');icon.className='aboutIcon';icon.append($('brandIcon').firstElementChild.cloneNode(true));
    const title=document.createElement('h2');title.textContent='MDedit';
    const info=document.createElement('p');info.textContent=t('version')+' '+version+' · '+t('author')+' Pavel Vraj · '+t('license')+' MIT';
    const link=document.createElement('a');link.href='https://github.com/pavelvraj/mdedit';link.textContent=t('sourceCode');
    link.onclick=e=>{e.preventDefault();rpc('sourcePage').catch(showError);};
    const credits=document.createElement('p');credits.textContent=t('credits')+': Rust, Wry, Tao, markdown-it, Turndown, DOMPurify, Mermaid, Highlight.js';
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
  function richSelectionAncestor(selector) {
    const selection=window.getSelection();
    if(!selection.rangeCount||!rich.contains(selection.anchorNode))return null;
    const node=selection.anchorNode.nodeType===Node.ELEMENT_NODE?selection.anchorNode:selection.anchorNode.parentElement;
    const found=node&&node.closest(selector);return found&&rich.contains(found)?found:null;
  }
  function setRichCaret(node,atStart=false) {
    if(!node)return;
    rich.focus();const range=document.createRange();range.selectNodeContents(node);range.collapse(atStart);
    const selection=window.getSelection();selection.removeAllRanges();selection.addRange(range);richRange=range.cloneRange();rememberSelection();
  }
  function setRichCellCaret(cell,offset=0) {
    if(!cell)return;
    rich.focus();const walker=document.createTreeWalker(cell,NodeFilter.SHOW_TEXT);let node,last=null,remaining=Math.max(0,offset),placed=false,range=document.createRange();
    while((node=walker.nextNode())) {
      last=node;if(remaining<=node.length){range.setStart(node,remaining);placed=true;break;}remaining-=node.length;
    }
    if(!placed){if(last)range.setStart(last,last.length);else range.setStart(cell,0);}
    range.collapse(true);const selection=window.getSelection();selection.removeAllRanges();selection.addRange(range);richRange=range.cloneRange();rememberSelection();
  }
  function moveRichTableCaret(key) {
    const cell=richSelectionAncestor('td,th'),selection=window.getSelection();
    if(!cell||!selection.rangeCount||!selection.getRangeAt(0).collapsed)return false;
    const table=cell.closest('table'),rows=Array.from(table.rows),row=cell.parentElement,rowIndex=rows.indexOf(row),column=cell.cellIndex,cells=rows.flatMap(item=>Array.from(item.cells)),index=cells.indexOf(cell);
    const range=selection.getRangeAt(0),prefix=document.createRange();prefix.selectNodeContents(cell);prefix.setEnd(range.endContainer,range.endOffset);
    const offset=prefix.toString().length,total=cell.textContent.length;let target=null;
    if(key==='ArrowLeft'&&offset===0)target=cells[index-1]||null;
    else if(key==='ArrowRight'&&offset===total)target=cells[index+1]||null;
    else if(key==='ArrowUp'){const previous=rows[rowIndex-1];target=previous?.cells[Math.min(column,previous.cells.length-1)]||null;}
    else if(key==='ArrowDown'){const next=rows[rowIndex+1];target=next?.cells[Math.min(column,next.cells.length-1)]||null;}
    if(!target)return false;
    setRichCellCaret(target,Math.min(offset,target.textContent.length));return true;
  }
  function insertRichTable(rows,cols) {
    if(docKind(doc())==='markdown') {
      const range=markdownSelection(),before=doc().text.slice(0,range.start),after=doc().text.slice(range.end);
      const row=()=> '| '+Array(cols).fill('').join(' | ')+' |',separator='| '+Array(cols).fill('---').join(' | ')+' |';
      const tableText=[row(),separator,...Array.from({length:Math.max(0,rows-1)},row)].join('\n');
      const prefix=!before?'':before.endsWith('\n\n')?'':before.endsWith('\n')?'\n':'\n\n';
      const suffix=!after?'':after.startsWith('\n\n')?'':after.startsWith('\n')?'\n':'\n\n';
      const tableIndex=md.parse(before,{}).filter(token=>token.type==='table_open').length;
      applyMarkdownEdit(range.start,range.end,prefix+tableText+suffix,prefix.length+2,prefix.length+2);
      const table=rich.querySelectorAll('table')[tableIndex],cell=table&&table.querySelector('tbody td,thead th');
      if(cell)setRichCaret(cell,true);return;
    }
    const previous=new Set(rich.querySelectorAll('table'));
    const header=Array.from({length:cols},()=>'<th><br></th>').join('');
    const body=Array.from({length:Math.max(0,rows-1)},()=>'<tr>'+Array.from({length:cols},()=>'<td><br></td>').join('')+'</tr>').join('');
    document.execCommand('insertHTML',false,'<table><thead><tr>'+header+'</tr></thead><tbody>'+body+'</tbody></table><p><br></p>');
    const table=Array.from(rich.querySelectorAll('table')).find(node=>!previous.has(node));
    const cell=table&&table.querySelector('tbody td,thead th');
    if(cell)setRichCaret(cell);
    richChanged();
  }
  function exitRichListItem(item) {
    const list=item.parentElement;if(!list)return;
    const trailing=list.cloneNode(false);let next=item.nextSibling;
    while(next){const after=next.nextSibling;trailing.append(next);next=after;}
    const paragraph=document.createElement('p');
    for(const child of Array.from(item.childNodes))if(!(child.nodeType===Node.ELEMENT_NODE&&child.matches('input[type="checkbox"]')))paragraph.append(child);
    if(!paragraph.hasChildNodes())paragraph.append(document.createElement('br'));
    item.remove();list.after(paragraph);if(trailing.childNodes.length)paragraph.after(trailing);if(!list.querySelector('li'))list.remove();
    setRichCaret(paragraph);richChanged();
  }
  function exitRichQuote(quote) {
    let node=window.getSelection().anchorNode;
    if(node&&node.nodeType!==Node.ELEMENT_NODE)node=node.parentElement;
    while(node&&node.parentElement!==quote)node=node.parentElement;
    if(!node){node=quote.firstElementChild||quote.firstChild;}
    const trailing=quote.cloneNode(false);let next=node&&node.nextSibling;
    while(next){const after=next.nextSibling;trailing.append(next);next=after;}
    const paragraph=document.createElement('p');
    if(node)while(node.firstChild)paragraph.append(node.firstChild);else paragraph.append(document.createElement('br'));
    if(!paragraph.hasChildNodes())paragraph.append(document.createElement('br'));
    if(node)node.remove();quote.after(paragraph);if(trailing.childNodes.length)paragraph.after(trailing);if(!quote.childNodes.length)quote.remove();
    setRichCaret(paragraph);richChanged();
  }
  function toggleRichInlineCode() {
    let code=richSelectionAncestor('code');if(code&&code.closest('pre'))code=null;
    if(code) {
      const parent=code.parentNode,after=code.nextSibling;
      while(code.firstChild)parent.insertBefore(code.firstChild,code);
      code.remove();const selection=window.getSelection(),range=document.createRange();
      if(after&&after.parentNode===parent){range.setStartBefore(after);range.collapse(true);}else {range.selectNodeContents(parent);range.collapse(false);}
      selection.removeAllRanges();selection.addRange(range);richRange=range.cloneRange();rememberSelection();richChanged();return;
    }
    const selection=window.getSelection();if(!selection.rangeCount)return;
    const range=selection.getRangeAt(0),hasSelection=!range.collapsed,content=selection.toString()||t('codeText');
    range.deleteContents();const codeNode=document.createElement('code'),textNode=document.createTextNode(content);codeNode.append(textNode);range.insertNode(codeNode);
    const next=document.createRange();if(hasSelection){next.setStart(textNode,textNode.length);next.collapse(true);}else {next.selectNodeContents(textNode);}
    selection.removeAllRanges();selection.addRange(next);richRange=next.cloneRange();rememberSelection();richChanged();
  }
  function toggleRichCodeBlock() {
    const pre=richSelectionAncestor('pre');
    if(pre) {
      const selection=window.getSelection(),range=selection.getRangeAt(0),code=pre.querySelector('code')||pre,text=code.textContent||'';
      const point=document.createRange();point.selectNodeContents(code);point.setEnd(range.startContainer,range.startOffset);
      const start=point.toString().length;
      const lineStart=text.lastIndexOf('\n',Math.max(0,start-1))+1;
      let lineEnd=text.indexOf('\n',start);if(lineEnd<0)lineEnd=text.length;
      const before=text.slice(0,lineStart),line=text.slice(lineStart,lineEnd),after=text.slice(lineEnd<text.length?lineEnd+1:text.length);
      const replacement=document.createDocumentFragment(),language=code.getAttribute('class');
      const makeCodeBlock=value=>{const next=document.createElement('pre'),nextCode=document.createElement('code');if(language)nextCode.setAttribute('class',language);nextCode.textContent=value;next.append(nextCode);return next;};
      if(before)replacement.append(makeCodeBlock(before));
      const paragraph=document.createElement('p'),lineNode=document.createTextNode(line);if(line)paragraph.append(lineNode);else paragraph.append(document.createElement('br'));replacement.append(paragraph);
      if(after)replacement.append(makeCodeBlock(after));
      pre.replaceWith(replacement);
      const caretOffset=Math.max(0,Math.min(line.length,start-lineStart)),caret=document.createRange();
      if(line)caret.setStart(lineNode,caretOffset);else caret.setStart(paragraph,0);
      caret.collapse(true);selection.removeAllRanges();selection.addRange(caret);richRange=caret.cloneRange();rememberSelection();richChanged();return;
    }
    document.execCommand('formatBlock',false,'pre');
    const active=richSelectionAncestor('pre');
    if(active) {
      let code=active.querySelector('code');
      if(!code){code=document.createElement('code');while(active.firstChild)code.append(active.firstChild);active.append(code);}
      setRichCaret(code);
    }
    richChanged();
  }
  function toggleRichTask() {
    const item=richSelectionAncestor('li');
    if(item&&item.querySelector('input[type="checkbox"]')){exitRichListItem(item);return;}
    if(item) {
      const checkbox=document.createElement('input');checkbox.type='checkbox';item.insertBefore(checkbox,item.firstChild);
      if(checkbox.nextSibling&&checkbox.nextSibling.nodeType===Node.TEXT_NODE&&!/^\s/.test(checkbox.nextSibling.textContent))item.insertBefore(document.createTextNode(' '),checkbox.nextSibling);
      setRichCaret(item);richChanged();return;
    }
    const previous=new Set(rich.querySelectorAll('li'));
    document.execCommand('insertHTML',false,'<ul><li><input type="checkbox"> '+escHtml(t('item'))+'</li></ul>');
    const inserted=Array.from(rich.querySelectorAll('li')).find(node=>!previous.has(node));if(inserted)setRichCaret(inserted);richChanged();
  }
  function sourceReplace(start,end,text,selectionStart,selectionEnd) {
    source.focus();source.setRangeText(text,start,end,'end');
    source.setSelectionRange(start+selectionStart,start+selectionEnd);
    record(source.value);rememberSelection();renderHighlight();if(activeMode()==='splitMode') {renderRich();requestAnimationFrame(()=>syncScroll('source'));}
  }
  const escHtml = s => String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  function wrap(left,right,placeholder) {
    const s=source.selectionStart,e=source.selectionEnd,content=source.value.slice(s,e)||placeholder;
    sourceReplace(s,e,left+content+right,left.length,left.length+content.length);
  }
  function toggleSourceInlineCode() {
    const value=source.value,start=source.selectionStart,end=source.selectionEnd;
    const before=value.slice(0,start).match(/(`+)$/)?.[1],after=value.slice(end).match(/^(`+)/)?.[1];
    if(before&&after&&before.length===after.length) {
      const content=value.slice(start,end);sourceReplace(start-before.length,end+after.length,content,0,content.length);return;
    }
    wrap(tick,tick,t('codeText'));
  }
  function sourceFenceAt(position) {
    const value=source.value,lines=value.split('\n');let offset=0,open=null;
    for(let index=0;index<lines.length;index++) {
      const line=lines[index],match=line.match(/^\s*(`{3,}|~{3,})/),lineEnd=offset+line.length;
      if(!open&&match)open={start:offset,contentStart:lineEnd+(index<lines.length-1?1:0),marker:match[1][0],size:match[1].length};
      else if(open&&match&&match[1][0]===open.marker&&match[1].length>=open.size) {
        const closeEnd=lineEnd;
        if(position>=open.start&&position<=closeEnd)return {...open,closeStart:offset,closeEnd};
        open=null;
      }
      offset=lineEnd+(index<lines.length-1?1:0);
    }
    return null;
  }
  function toggleSourceFence() {
    const start=source.selectionStart,end=source.selectionEnd,block=sourceFenceAt(start);
    if(block) {
      const content=source.value.slice(block.contentStart,block.closeStart),relativeStart=Math.max(0,Math.min(content.length,start-block.contentStart)),relativeEnd=Math.max(relativeStart,Math.min(content.length,end-block.contentStart));
      const lineStart=content.lastIndexOf('\n',Math.max(0,relativeStart-1))+1;
      let lineEnd=content.indexOf('\n',Math.max(relativeStart,relativeEnd));if(lineEnd<0)lineEnd=content.length;
      const before=content.slice(0,lineStart),line=content.slice(lineStart,lineEnd),after=content.slice(lineEnd<content.length?lineEnd+1:content.length);
      const opening=source.value.slice(block.start,block.contentStart),closing=source.value.slice(block.closeStart,block.closeEnd);
      const previous=before?opening+before+closing:'',following=after?opening+after+closing:'';
      const pieces=[];if(previous)pieces.push(previous);const plainOffset=pieces.length?previous.length+1:0;pieces.push(line);if(following)pieces.push(following);
      const replacement=pieces.join('\n'),caretStart=plainOffset+Math.max(0,Math.min(line.length,relativeStart-lineStart)),caretEnd=plainOffset+Math.max(0,Math.min(line.length,relativeEnd-lineStart));
      sourceReplace(block.start,block.closeEnd,replacement,caretStart,caretEnd);return;
    }
    wrap(tick.repeat(3)+'\n','\n'+tick.repeat(3),t('codeText'));
  }
  function wrapCurrentLine(left,right) {
    const value=source.value,start=value.lastIndexOf('\n',source.selectionStart-1)+1;let end=value.indexOf('\n',source.selectionEnd);if(end<0)end=value.length;
    const content=value.slice(start,end),selectionStart=source.selectionStart,selectionEnd=source.selectionEnd;
    sourceReplace(start,end,left+content+right,left.length+Math.max(0,selectionStart-start),left.length+Math.max(0,selectionEnd-start));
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
    const target=activeMode()==='richMode'?'rich':'source';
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
    if(activeMode()==='splitMode')requestAnimationFrame(()=>syncScroll(target));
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
      const root=richDirectChild(table),tableIndex=richNodes().indexOf(root),sourceBlock=docKind(doc())==='markdown'&&richSnapshot&&richSnapshot.text===doc().text?richSnapshot.blocks[tableIndex]:null;
      const column=cell.cellIndex, row=cell.parentElement, rows=Array.from(table.rows), width=Math.max(...rows.map(r=>r.cells.length));
      let focus=null;
      if(action==='addColumn') {
        for(const r of rows) {const c=document.createElement(r.parentElement.tagName==='THEAD'?'th':'td');c.append(document.createElement('br'));r.insertBefore(c,r.cells[column]||null);}
        focus=rows[Math.min(rows.length-1,rows.indexOf(row))].cells[column];
      } else if(action==='removeColumn') {
        if(width<=1)return modal(t('table'),t('lastTableColumn'),[['apply',true,true]]);
        for(const r of rows)if(r.cells[column])r.deleteCell(column);
        focus=row.cells[Math.min(column,row.cells.length-1)];
      } else if(action==='addRow') {
        const tr=document.createElement('tr');
        for(let i=0;i<width;i++){const c=document.createElement('td');c.append(document.createElement('br'));tr.append(c);}
        const body=row.parentElement.tagName==='THEAD'?table.tBodies[0]||table.createTBody():row.parentElement;
        if(row.parentElement.tagName==='THEAD')body.insertBefore(tr,body.firstChild);else row.after(tr);
        focus=tr.cells[Math.min(column,width-1)];
      } else {
        if(row.parentElement.tagName==='THEAD')return modal(t('table'),t('chooseDataRow'),[['apply',true,true]]);
        if(rows.length<=1)return modal(t('table'),t('lastTableRow'),[['apply',true,true]]);
        const next=row.nextElementSibling||row.previousElementSibling;row.remove();focus=next&&next.cells[Math.min(column,next.cells.length-1)];
      }
      if(sourceBlock) {
        const rowIndex=focus?Array.from(table.rows).indexOf(focus.parentElement):0,focusColumn=focus?focus.cellIndex:column,markdown=richTableToMarkdown(table);
        applyMarkdownEdit(sourceBlock.start,sourceBlock.end,markdown,markdown.length,markdown.length);
        const rendered=rich.querySelectorAll('table')[tableIndex],renderedCell=rendered&&rendered.rows[Math.min(Math.max(0,rowIndex),rendered.rows.length-1)]?.cells[Math.min(Math.max(0,focusColumn),rendered.rows[0]?.cells.length-1)];
        if(renderedCell)setRichCaret(renderedCell);return;
      }
      if(focus)setRichCaret(focus);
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
  function richTableToMarkdown(table) {
    const rows=Array.from(table.rows);if(!rows.length)return '';
    const cellText=cell=>{
      const content=document.createElement('div');for(const child of Array.from(cell.childNodes))content.append(child.cloneNode(true));
      if(Array.from(content.childNodes).every(child=>child.nodeName==='BR'))return '';
      return turndown.turndown(content).replace(/\r\n?/g,'\n').replace(/\n+/g,'<br>').replace(/\|/g,'\\|').trim();
    };
    const width=Math.max(1,...rows.map(row=>row.cells.length));
    const values=rows.map(row=>Array.from({length:width},(_,index)=>row.cells[index]?cellText(row.cells[index]):''));
    const alignment=Array.from({length:width},(_,index)=>{
      const cell=rows[0].cells[index],align=(cell?.getAttribute('align')||cell?.style.textAlign||'').toLowerCase();
      return align==='left'?':---':align==='right'?'---:':align==='center'?':---:':'---';
    });
    return [values[0],alignment,...values.slice(1)].map(row=>'| '+row.join(' | ')+' |').join('\n');
  }
  function flowNodeEntries(code) {
    const entries=[],reserved=new Set(['flowchart','graph','td','tb','lr','rl','bt','subgraph','end','direction']),re=/\b([A-Za-z_][A-Za-z0-9_-]*)\s*(?=\[|\(|\{|>|--|==|-\.|<--|$)/gm;let match;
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
    if(!block && pane==='rich' && selectedFlow && selectedFlow.document===doc())block=blocks[selectedFlow.diagramIndex];
    if(block && !id && pane==='rich' && selectedFlow && selectedFlow.document===doc())id=selectedFlow.id;
    if(!block)return null;
    const ids=flowNodeEntries(block.content);if(!id)id=ids[0]&&ids[0].id;
    return {block,id};
  }
  function nodeTypePicker(parent,types) {
    const grid=document.createElement('div');grid.className='flowNodeGrid';grid.setAttribute('role','radiogroup');grid.setAttribute('aria-label',t('flowNodeType'));
    let selected='rect';
    const choices=[];
    const shape=(tag,attrs={})=>{const el=document.createElementNS('http://www.w3.org/2000/svg',tag);for(const [key,value] of Object.entries(attrs))el.setAttribute(key,value);el.classList.add('flowShape');return el;};
    for(const [kind,label] of types) {
      const button=document.createElement('button');button.type='button';button.className='flowNodeChoice';button.setAttribute('role','radio');button.setAttribute('aria-checked',String(kind===selected));
      const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 100 48');svg.setAttribute('aria-hidden','true');
      const add=(...elements)=>elements.forEach(element=>svg.append(element));
      if(kind==='rect')add(shape('rect',{x:10,y:7,width:80,height:34,rx:2}));
      else if(kind==='rounded')add(shape('rect',{x:10,y:7,width:80,height:34,rx:10}));
      else if(kind==='stadium')add(shape('rect',{x:10,y:7,width:80,height:34,rx:17}));
      else if(kind==='diamond')add(shape('polygon',{points:'50,4 94,24 50,44 6,24'}));
      else if(kind==='circle')add(shape('ellipse',{cx:50,cy:24,rx:21,ry:19}));
      else if(kind==='doubleCircle')add(shape('ellipse',{cx:50,cy:24,rx:23,ry:21}),shape('ellipse',{cx:50,cy:24,rx:18,ry:16}));
      else if(kind==='ellipse')add(shape('ellipse',{cx:50,cy:24,rx:38,ry:17}));
      else if(kind==='hexagon')add(shape('polygon',{points:'21,6 79,6 94,24 79,42 21,42 6,24'}));
      else if(kind==='subroutine')add(shape('rect',{x:10,y:7,width:80,height:34,rx:2}),shape('path',{d:'M20 8V40 M80 8V40',fill:'none'}));
      else if(kind==='database')add(shape('path',{d:'M15 10 C15 3 85 3 85 10 V38 C85 45 15 45 15 38 Z'}),shape('path',{d:'M15 10 C15 17 85 17 85 10 M15 24 C15 31 85 31 85 24',fill:'none'}));
      else if(kind==='parallelogram')add(shape('polygon',{points:'24,7 94,7 76,41 6,41'}));
      else if(kind==='parallelogramAlt')add(shape('polygon',{points:'6,7 76,7 94,41 24,41'}));
      else if(kind==='trapezoid')add(shape('polygon',{points:'20,7 80,7 94,41 6,41'}));
      else if(kind==='trapezoidAlt')add(shape('polygon',{points:'6,7 94,7 80,41 20,41'}));
      else if(kind==='asymmetric')add(shape('polygon',{points:'8,7 74,7 94,24 74,41 8,41'}));
      const sample=shape('text',{x:50,y:28,'text-anchor':'middle'});sample.textContent='Aa';add(sample);
      const caption=document.createElement('span');caption.textContent=t(label);button.append(svg,caption);
      button.onclick=()=>{selected=kind;for(const choice of choices)choice.setAttribute('aria-checked',String(choice===button));};
      choices.push(button);grid.append(button);
    }
    parent.append(grid);return ()=>selected;
  }
  function flowNodeDefinition(type,label) {
    const safe=label.replace(/\\/g,'\\\\').replace(/"/g,'\\"').replace(/\n/g,' ');
    const quoted='"'+safe+'"',slash='\\';
    const shapes={
      rect:'['+quoted+']',rounded:'('+quoted+')',stadium:'(['+quoted+'])',diamond:'{'+quoted+'}',circle:'(('+quoted+'))',doubleCircle:'((('+quoted+')))',
      ellipse:'(-'+quoted+'-)',hexagon:'{{'+quoted+'}}',subroutine:'[['+quoted+']]',database:'[('+quoted+')]',parallelogram:'[/'+quoted+'/]',
      parallelogramAlt:'['+slash+quoted+slash+']',trapezoid:'[/'+quoted+slash+']',trapezoidAlt:'['+slash+quoted+'/]',asymmetric:'>'+safe+']'
    };
    return shapes[type]||shapes.rect;
  }
  async function editFlow(action) {
    const active=activeFlow();
    const createChart=!active&&action==='addBlock';
    const insertion=createChart?markdownSelection():null;
    if(!active&&!createChart)return modal(t('flowchart'),t('flowchartRequired'),[['apply',true,true]]);
    if(action==='deleteBlock' && !active.id)return modal(t('flowchart'),t('flowNodeRequired'),[['apply',true,true]]);
    if(action==='deleteBlock') {
      const escaped=active.id.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
      const reference=new RegExp('(^|[^A-Za-z0-9_-])'+escaped+'(?=$|[^A-Za-z0-9_-])');
      const lines=active.block.content.split('\n').filter(line=>!reference.test(line.replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/g,'').replace(/\[[^\]]*\]|\([^)]*\)|\{[^}]*\}/g,'')));
      const surviving=new Set(flowNodeEntries(lines.join('\n')).map(entry=>entry.id)),removed=flowNodeEntries(active.block.content).map(entry=>entry.id).filter(id=>!surviving.has(id));
      if(removed.length>1) {
        const message=t('flowDeleteCascade').replace('{count}',String(removed.length));
        if(!await modal(t('flowchart'),message,[['cancel',false],['confirmDelete',true,true]]))return;
      }
      replaceFlow(active.block,lines.join('\n'),active.id);return;
    }
    const body=document.createElement('div');
    const types=[['rect','rectNode'],['rounded','roundedNode'],['stadium','stadiumNode'],['diamond','diamondNode'],['circle','circleNode'],['doubleCircle','doubleCircleNode'],['ellipse','ellipseNode'],['hexagon','hexagonNode'],['subroutine','subroutineNode'],['database','databaseNode'],['parallelogram','parallelogramNode'],['parallelogramAlt','parallelogramAltNode'],['trapezoid','trapezoidNode'],['trapezoidAlt','trapezoidAltNode'],['asymmetric','asymmetricNode']];
    const selectedType=nodeTypePicker(body,types),label=field(body,'flowNodeLabel',t('flowNodeLabelDefault'));
    if(!await modal(t('flowNodePrompt'),body,[['cancel',false],['insert',true,true]]))return;
    const code=active?active.block.content:'',existing=new Set(flowNodeEntries(code).map(entry=>entry.id));let n=1,id;
    do{id='mdeditNode'+n++;}while(existing.has(id));
    const text=label.value.trim()||t('flowNodeLabelDefault');
    const shape=flowNodeDefinition(selectedType(),text);
    if(createChart) {
      const documentText=doc().text;
      const start=Math.max(0,Math.min(documentText.length,insertion.start)),end=Math.max(start,Math.min(documentText.length,insertion.end));
      const before=documentText.slice(0,start),after=documentText.slice(end);
      const prefix=!before?'':before.endsWith('\n\n')?'':before.endsWith('\n')?'\n':'\n\n';
      const suffix=!after?'':after.startsWith('\n\n')?'':after.startsWith('\n')?'\n':'\n\n';
      const snippet=prefix+'```mermaid\nflowchart TD\n    '+id+shape+'\n```'+suffix;
      applyMarkdownEdit(start,end,snippet,snippet.length,snippet.length);
      const blocks=mermaidBlocks(doc().text),index=blocks.findIndex(block=>block.start<=start+prefix.length&&block.closeEnd>=start+prefix.length);
      selectedFlow={document:doc(),diagramIndex:Math.max(0,index),id};return;
    }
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
    const replacement=clean+'\n';
    applyMarkdownEdit(block.contentStart,block.end,replacement,replacement.length,replacement.length);
    const blocks=mermaidBlocks(doc().text),index=blocks.findIndex(b=>b.start===block.start);
    selectedFlow={document:doc(),diagramIndex:Math.max(0,index),id:selectedId};
  }
  function insertText(text) {
    if(pane==='rich' && !rich.hidden) {document.execCommand('insertText',false,text);richChanged();}
    else {const s=source.selectionStart,e=source.selectionEnd;sourceReplace(s,e,text,text.length,text.length);}
  }
  function escapeMarkdownCharacters(value) {
    const punctuation="!\"#$%&'()*+,-./:;<=>?@[\\]^_{|}~"+String.fromCharCode(96);
    return Array.from(value,character=>punctuation.includes(character)?'\\'+character:character).join('');
  }
  function escapeMarkdownSelection() {
    if(pane==='rich'&&!rich.hidden) {
      const selected=window.getSelection().toString();
      if(docKind(doc())==='markdown') {
        const range=markdownSelection(),raw=source.value.slice(range.start,range.end);
        if(!selected) {applyMarkdownEdit(range.start,range.start,'\\',1,1);return;}
        if(raw===selected) {
          const escaped=escapeMarkdownCharacters(selected);applyMarkdownEdit(range.start,range.end,escaped,escaped.length,escaped.length);return;
        }
      }
      const escaped=escapeMarkdownCharacters(selected)||'\\';
      document.execCommand('insertText',false,escaped);richChanged();return;
    }
    const start=source.selectionStart,end=source.selectionEnd,selected=source.value.slice(start,end);
    const escaped=selected?escapeMarkdownCharacters(selected):'\\';
    sourceReplace(start,end,escaped,escaped.length,escaped.length);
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
    if(target==='source'&&docKind(doc())==='html') {
      if(a==='bold')wrap('<strong>','</strong>',t('text'));
      else if(a==='italic')wrap('<em>','</em>',t('text'));
      else if(a==='underline')wrap('<u>','</u>',t('text'));
      else if(a==='strike')wrap('<del>','</del>',t('text'));
      else if(a==='code')wrap('<code>','</code>',t('codeText'));
      else if(/^h[1-6]$/.test(a))wrapCurrentLine('<'+a+'>','</'+a+'>');
      else if(a==='paragraph')wrapCurrentLine('<p>','</p>');
      else if(a==='quote')wrapCurrentLine('<blockquote>','</blockquote>');
      else if(a==='ul')wrapCurrentLine('<ul><li>','</li></ul>');
      else if(a==='ol')wrapCurrentLine('<ol><li>','</li></ol>');
      else if(a==='task')wrapCurrentLine('<ul><li><input type="checkbox"> ','</li></ul>');
      else if(a==='fence')wrap('<pre><code>','</code></pre>',t('codeText'));
      else if(a==='rule')insertText('<hr>');
      else if(a==='break')insertText('<br>');
      else if(a==='link')insertText('<a href="'+escHtml(safeUrl(url))+'">'+escHtml(label||url)+'</a>');
      else if(a==='image')insertText('<img src="'+escHtml(safeUrl(url))+'" alt="'+escHtml(label)+'">');
      else if(a==='autoLink')insertText('<a href="'+escHtml(safeUrl(url))+'">'+escHtml(url)+'</a>');
      else if(a==='escape')insertText(escHtml(source.value.slice(source.selectionStart,source.selectionEnd)||'\\'));
      else if(a==='html')insertText(label);
      else if(a==='table')insertText('<table><thead><tr>'+('<th> </th>'.repeat(cols))+'</tr></thead><tbody>'+('<tr>'+('<td> </td>'.repeat(cols))+'</tr>').repeat(rows-1)+'</tbody></table>');
      return;
    }
    if(target==='source'&&docKind(doc())==='rtf') {
      if(a==='bold')wrap('{\\b ','}',t('text'));
      else if(a==='italic')wrap('{\\i ','}',t('text'));
      else if(a==='underline')wrap('{\\ul ','}',t('text'));
      else if(a==='strike')wrap('{\\strike ','}',t('text'));
      else if(a==='code')wrap('{\\fmodern ','}',t('codeText'));
      else if(/^h[1-6]$/.test(a))wrapCurrentLine('{\\b\\fs'+(a==='h1'?36:Number(a[1])*6+8)+' ','}\\par');
      else if(a==='paragraph')wrapCurrentLine('','\\par');
      else if(a==='quote')wrapCurrentLine('{\\i ','}\\par');
      else if(a==='ul'||a==='ol'||a==='task')wrapCurrentLine('\\par\\bullet\\tab ','\\par');
      else if(a==='fence')wrap('{\\fmodern ','}');
      else if(a==='rule')insertText('\\par\\line\\par');
      else if(a==='break')insertText('\\line ');
      else if(a==='link')insertText('{\\field{\\*\\fldinst HYPERLINK "'+rtfEscape(safeUrl(url))+'"}{\\fldrslt '+rtfEscape(label)+'}}');
      else if(a==='image')insertText(label);
      else if(a==='autoLink')insertText('{\\field{\\*\\fldinst HYPERLINK "'+rtfEscape(safeUrl(url))+'"}{\\fldrslt '+rtfEscape(url)+'}}');
      else if(a==='escape')insertText(source.value.slice(source.selectionStart,source.selectionEnd).replace(/[\\{}]/g,'\\$&')||'\\');
      else if(a==='html')insertText(label);
      else if(a==='table')insertText(Array.from({length:rows},(_,i)=>Array(cols).fill(' ').join('\\tab ')+(i<rows-1?'\\par\n':'' )).join(''));
      return;
    }
    if(target==='source') {
      if(a==='bold') wrap('**','**',t('text'));
      else if(a==='italic') wrap('*','*',t('text'));
      else if(a==='underline') wrap('<u>','</u>',t('text'));
      else if(a==='strike') wrap('~~','~~',t('text'));
      else if(a==='code') toggleSourceInlineCode();
      else if(/^h[1-6]$/.test(a)) lines(()=> '#'.repeat(Number(a[1]))+' ');
      else if(a==='paragraph') lines(()=> '');
      else if(a==='quote') lines(()=>'> ');
      else if(a==='ul') lines(()=>'- ');
      else if(a==='ol') lines(i=>(i+1)+'. ');
      else if(a==='task') lines(()=>'- [ ] ');
      else if(a==='fence') toggleSourceFence();
      else if(a==='rule') insertText('\n\n---\n\n');
      else if(a==='break') insertText('  \n');
      else if(a==='link') insertText('['+label+']('+url+')');
      else if(a==='image') insertText('!['+label+']('+url+')');
      else if(a==='autoLink') insertText('<'+url+'>');
      else if(a==='escape') escapeMarkdownSelection();
      else if(a==='html') insertText('\n\n'+label+'\n\n');
      else if(a==='table') {
        const line='| '+Array(cols).fill(' ').join(' | ')+' |\n';
        insertText('\n\n'+line+'| '+Array(cols).fill('---').join(' | ')+' |\n'+line.repeat(Math.max(0,rows-1))+'\n');
      }
    } else {
      const cmd=(c,v=null)=>document.execCommand(c,false,v);
      if(a==='code')return toggleRichInlineCode();
      if(a==='fence')return toggleRichCodeBlock();
      if(a==='task')return toggleRichTask();
      if(a==='table')return insertRichTable(rows,cols);
      if(a==='bold') cmd('bold');
      else if(a==='italic') cmd('italic');
      else if(a==='underline') cmd('underline');
      else if(a==='strike') cmd('strikeThrough');
      else if(a==='ul') {const item=richSelectionAncestor('li');if(item&&item.parentElement.tagName==='UL')return exitRichListItem(item);cmd('insertUnorderedList');}
      else if(a==='ol') {const item=richSelectionAncestor('li');if(item&&item.parentElement.tagName==='OL')return exitRichListItem(item);cmd('insertOrderedList');}
      else if(/^h[1-6]$/.test(a)) cmd('formatBlock',a);
      else if(a==='paragraph') cmd('formatBlock','p');
      else if(a==='quote') {const quote=richSelectionAncestor('blockquote');if(quote)return exitRichQuote(quote);cmd('formatBlock','blockquote');}
      else if(a==='rule') cmd('insertHorizontalRule');
      else if(a==='break') cmd('insertHTML','<br>');
      else if(a==='link') cmd('insertHTML','<a href="'+escHtml(safeUrl(url))+'">'+escHtml(label||url)+'</a>');
      else if(a==='image') cmd('insertHTML','<img src="'+escHtml(safeUrl(url))+'" alt="'+escHtml(label)+'">');
      else if(a==='autoLink') cmd('insertHTML','<a href="'+escHtml(safeUrl(url))+'">'+escHtml(url)+'</a>');
      else if(a==='escape') escapeMarkdownSelection();
      else if(a==='html') cmd('insertHTML',DOMPurify.sanitize(label));
      richChanged();
    }
  }
  function safeUrl(url) {return /^(?:https?:|mailto:|#|\/|\.\/|\.\.\/)/i.test(url)?url:'';}
  const rtfEscape = value => String(value).replace(/[\\{}]/g,'\\$&');
  function historyStep(delta) {
    const d=doc();if(!d)return;
    const next=d.index+delta;if(next<0||next>=d.history.length)return;
    d.index=next;d.text=d.history[next];renderDocument();focusPane();
  }
  async function save(as=false) {
    const d=doc();if(!d)return false;
    const oldKind=docKind(d);
    const result=await rpc('save',{path:d.path,text:d.text,bom:d.bom,eol:d.eol,as});
    if(!result)return false;
    d.path=result.path;d.saved=d.text;
    if(docKind(d)!==oldKind)updateMode();else {renderTabs();renderStatus();}
    await persist();return true;
  }
  async function confirmSave(i) {
    current=i;updateMode();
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
    updateMode();await persist();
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
    const initialPosition=markdownSelection().end;
    const body=document.createElement('div'),switcher=document.createElement('div'),fields=document.createElement('div'),allFilesRow=document.createElement('label'),allFiles=document.createElement('input');
    switcher.className='modeSwitch';switcher.setAttribute('role','group');switcher.setAttribute('aria-label',t('findMode'));
    fields.className='findFields';allFilesRow.className='row findAllFiles';allFiles.type='checkbox';allFiles.checked=Boolean(prefs.findAllFiles);
    allFiles.addEventListener('change',()=>{prefs.findAllFiles=allFiles.checked;persist().catch(showError);});
    const allFilesText=document.createElement('span');allFilesText.textContent=t('allFiles');allFilesRow.append(allFiles,allFilesText);
    body.append(switcher,allFilesRow,fields);
    let mode='basic',findValue='',replaceValue='',flagsValue='g',findInput=null,replaceInput=null,flagsInput=null;
    const options=[['basic','basicMode'],['regex','regexMode'],['advanced','advancedMode']];
    function switchMode(value) {
      findValue=findInput?findInput.value:findValue;replaceValue=replaceInput?replaceInput.value:replaceValue;flagsValue=flagsInput?flagsInput.value:flagsValue;
      mode=value;renderSwitch();renderFields();findInput.focus();findInput.select();
    }
    function renderSwitch() {
      switcher.replaceChildren();
      for(const [value,label] of options) {
        const button=document.createElement('button');button.type='button';button.textContent=t(label);button.setAttribute('aria-pressed',String(mode===value));
        if(mode===value)button.classList.add('active');
        button.onclick=()=>switchMode(value);
        switcher.append(button);
      }
    }
    function renderFields() {
      fields.replaceChildren();
      const makeText=(label,value,multiline)=>{
        if(!multiline)return field(fields,label,value);
        const row=document.createElement('label');row.className='row multiRow';const caption=document.createElement('span');caption.textContent=t(label);const area=document.createElement('textarea');area.rows=4;area.value=value;row.append(caption,area);fields.append(row);return area;
      };
      const multiline=mode==='advanced';
      findInput=makeText('search',findValue,multiline);replaceInput=makeText('replace',replaceValue,multiline);
      if(!multiline){findInput.classList.add('findWide');replaceInput.classList.add('findWide');findInput.parentElement.classList.add('findWideRow');replaceInput.parentElement.classList.add('findWideRow');}
      if(mode==='regex')flagsInput=field(fields,'regexFlags',flagsValue);else flagsInput=null;
      findInput.oninput=()=>findValue=findInput.value;replaceInput.oninput=()=>replaceValue=replaceInput.value;if(flagsInput)flagsInput.oninput=()=>flagsValue=flagsInput.value;
    }
    renderSwitch();renderFields();
    body.addEventListener('keydown',event=>{
      if(!event.ctrlKey||event.key!=='Tab')return;
      event.preventDefault();event.stopPropagation();
      const current=options.findIndex(([value])=>value===mode),step=event.shiftKey?-1:1,next=(current+step+options.length)%options.length;
      switchMode(options[next][0]);
    },true);
    const result=await modal(t('find'),body,[['cancel',null],['search','find',true],['replaceAll','all']]);
    findValue=findInput?findInput.value:findValue;replaceValue=replaceInput?replaceInput.value:replaceValue;flagsValue=flagsInput?flagsInput.value:flagsValue;
    if(!result||!findValue)return;
    const regexFlags=()=>[...new Set((flagsValue.replace(/y/g,'')+'g').split(''))].join('');
    const replaceText=text=>{
      if(mode==='regex') {
        const expression=new RegExp(findValue,regexFlags()),count=Array.from(text.matchAll(new RegExp(findValue,regexFlags()))).length;
        return {text:text.replace(expression,replaceValue),count};
      }
      const parts=text.split(findValue);return {text:parts.join(replaceValue),count:parts.length-1};
    };
    if(result==='all') {
      const original=current,indices=allFiles.checked?docs.map((_,index)=>index):[current];let count=0,changed=false;
      try {
        for(const index of indices) {
          const target=docs[index],result=replaceText(target.text);count+=result.count;
          if(result.text!==target.text){current=index;record(result.text);changed=true;}
        }
      } catch(error) {await modal(t('error'),String(error.message||error),[['apply',true,true]]);return findReplace();}
      current=original;if(changed)renderDocument();
      await modal(t('find'),t('replaced')+': '+count,[['apply',true,true]]);return;
    }
    let found=null;
    const indices=allFiles.checked?docs.map((_,index)=>(current+index)%docs.length):[current];
    const findIn=(text,from)=>{
      if(mode==='regex') {
        const expression=new RegExp(findValue,regexFlags());expression.lastIndex=Math.max(0,Math.min(text.length,from));
        const match=expression.exec(text);if(match)return {start:match.index,length:match[0].length};
        if(from>0){expression.lastIndex=0;const wrapped=expression.exec(text);if(wrapped)return {start:wrapped.index,length:wrapped[0].length};}
      } else {
        const start=text.indexOf(findValue,Math.max(0,Math.min(text.length,from)));
        if(start>=0)return {start,length:findValue.length};
        if(from>0){const wrapped=text.indexOf(findValue);if(wrapped>=0)return {start:wrapped,length:findValue.length};}
      }
      return null;
    };
    try {
      for(const index of indices) {
        const from=index===current?initialPosition:(docs[index].sel?.[1]||0),match=findIn(docs[index].text,from);
        if(match){found={index,...match};break;}
      }
    } catch(error) {await modal(t('error'),String(error.message||error),[['apply',true,true]]);return findReplace();}
    if(!found){await modal(t('find'),t('noMatch'),[['apply',true,true]]);return;}
    current=found.index;
    if(prefs.mode==='richMode'){prefs.mode='splitMode';await persist();}
    updateMode();pane='source';source.focus();source.setSelectionRange(found.start,found.start+found.length);rememberSelection();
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
  function printDocument() {
    document.getElementById('printContent')?.remove();
    const printable=document.createElement('section');printable.id='printContent';
    if(activeMode()==='sourceMode'||!supportsRich(doc())) {
      const pre=document.createElement('pre');pre.textContent=source.value;printable.append(pre);
    } else {
      const copy=rich.cloneNode(true);
      copy.querySelectorAll('.mdedit-flow-connect,.mdedit-flow-edge-remove,.mdedit-flow-label-editor,[data-mdedit-editor-only]').forEach(node=>node.remove());
      copy.classList.remove('mdedit-show-whitespace');
      Array.from(copy.querySelectorAll('.mdedit-whitespace-char')).reverse().forEach(marker=>marker.replaceWith(...Array.from(marker.childNodes)));
      copy.querySelectorAll('.mdedit-rich-eol').forEach(marker=>marker.remove());
      copy.querySelectorAll('.mdedit-flow-active').forEach(node=>node.classList.remove('mdedit-flow-active'));
      printable.append(copy);
    }
    document.body.append(printable);
    const cleanup=()=>printable.remove();
    window.addEventListener('afterprint',cleanup,{once:true});
    window.print();
  }
  async function run(a) {
    if(dialog.open)return;
    if(formatActions.has(a)){if(!supportsRich(doc()))return;return format(a);}
    if(a==='new'){docs.push(makeDoc());current=docs.length-1;updateMode();return;}
    if(a==='open'){const result=await rpc('open');if(result.documents.length){addDocs(result.documents);updateMode();}else focusEditor();if(result.errors.length)await showError(result.errors.join('\n'));return;}
    if(a==='save'||a==='saveAs'){const saved=await save(a==='saveAs');focusEditor();return saved;}
    if(a==='print'){printDocument();return;}
    if(a==='closeTab')return closeTab(current);
    if(a==='quit')return window.requestClose();
    if(a==='settings')return settings();
    if(a==='about')return about();
    if(a==='zoomIn'){changeEditorZoom(1);return;}
    if(a==='zoomOut'){changeEditorZoom(-1);return;}
    if(a==='associateAction'){await rpc('associate');return;}
    if(a==='undo'||a==='redo')return historyStep(a==='undo'?-1:1);
    if(['cut','copy','paste','selectAll'].includes(a))return clipboard(a);
    if(a==='find')return findReplace();
    if(a==='toggleWhitespace') {
      prefs.showWhitespace=!prefs.showWhitespace;renderHighlight();decorateRichWhitespace(rich,prefs.showWhitespace);
      if(docKind(doc())==='markdown')snapshotRich();
      const button=$('primaryToolbar').querySelector('[data-action="toggleWhitespace"]'),label=t(prefs.showWhitespace?'hideWhitespace':'showWhitespace');
      if(button){button.classList.toggle('active',prefs.showWhitespace);button.title=label+' ('+(prefs.shortcuts.toggleWhitespace||'')+')';button.setAttribute('aria-label',label);}
      rememberSelection();return persist();
    }
    if(['sourceMode','splitMode','richMode'].includes(a)){prefs.mode=a;updateMode();return persist();}
  }
  document.addEventListener('keydown',e=>{
    if(dialog.open)return;
    if(e.ctrlKey&&!e.altKey&&!e.metaKey&&(e.key==='+'||e.key==='=')){e.preventDefault();changeEditorZoom(1);return;}
    if(e.ctrlKey&&!e.altKey&&!e.metaKey&&e.key==='-'){e.preventDefault();changeEditorZoom(-1);return;}
    const selectionNode=window.getSelection()?.anchorNode,selectionElement=selectionNode instanceof Element?selectionNode:selectionNode&&selectionNode.parentElement;
    const editingFlowLabel=(e.target instanceof Element&&e.target.closest('.mdedit-flow-label-editor'))||(selectionElement&&selectionElement.closest('.mdedit-flow-label-editor'));
    if(editingFlowLabel&&e.key!=='Escape')return;
    const key=keyName(e);
    const action=Object.keys(prefs.shortcuts).find(a=>prefs.shortcuts[a]===key);
    if(action){e.preventDefault();e.stopPropagation();run(action).catch(showError);}
  },true);
  document.addEventListener('wheel',event=>{
    if(!event.ctrlKey||!(event.target instanceof Element)||!event.target.closest('#sourcePane,#rich'))return;
    event.preventDefault();zoomWheelRemainder+=event.deltaY;
    while(Math.abs(zoomWheelRemainder)>=60) {
      const direction=zoomWheelRemainder<0?1:-1;zoomWheelRemainder+=direction*60;changeEditorZoom(direction);
    }
  },{passive:false});
  async function init() {
    const data=await rpc('init');languages=data.languages;version=data.version;platform=data.platform;
    systemLocale=data.locale.toLowerCase().split(/[-_]/)[0];
    const migrateArrowTransparency=Number(data.preferences?.flowArrowTransparency)===80;
    prefs={...prefs,...data.preferences,shortcuts:{...defaults,...(data.preferences.shortcuts||{})}};
    if(migrateArrowTransparency)prefs.flowArrowTransparency=20;
    prefs.editorZoom=Math.max(60,Math.min(200,Number(prefs.editorZoom)||100));
    if(!['sourceMode','splitMode','richMode'].includes(prefs.mode))prefs.mode='splitMode';
    if(!['last','sourceMode','splitMode','richMode'].includes(prefs.defaultRichMode))prefs.defaultRichMode='last';
    if(prefs.defaultRichMode!=='last')prefs.mode=prefs.defaultRichMode;
    if(prefs.language!=='system'&&!languages[prefs.language])prefs.language='system';
    updateTheme();updateEditorZoom();updateFlowArrowTransparency();addDocs(data.documents);updateMode();
    if(migrateArrowTransparency)persist().catch(showError);
    if(data.errors.length)await showError(data.errors.join('\n'));
    window.mdeditReady=true;
    window.ipc.postMessage(JSON.stringify({op:'ready'}));
  }
  init().catch(showError);
})();
