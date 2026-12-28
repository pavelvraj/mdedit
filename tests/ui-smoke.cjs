// Run against a debug instance with WebView2 remote debugging enabled.
// WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9337
const assert = require('node:assert/strict');
const port = process.argv[2] || 9337;
(async () => {
  const pages = await (await fetch('http://127.0.0.1:' + port + '/json/list')).json();
  const ws = new WebSocket(pages.find(p => p.type === 'page').webSocketDebuggerUrl);
  await new Promise((resolve,reject) => {ws.onopen=resolve;ws.onerror=reject;});
  let id=0; const pending=new Map(), errors=[];
  ws.onmessage=e=>{
    const m=JSON.parse(e.data);
    if(m.method==='Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.text);
    if(m.id && pending.has(m.id)){const [resolve,reject]=pending.get(m.id);pending.delete(m.id);m.error?reject(m.error):resolve(m.result);}
  };
  const call=(method,params={})=>new Promise((resolve,reject)=>{const n=++id;pending.set(n,[resolve,reject]);ws.send(JSON.stringify({id:n,method,params}));});
  const evaluate=async expression=>{
    const r=await call('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});
    if(r.exceptionDetails) throw Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  };
  await call('Runtime.enable');
  await evaluate("new Promise((resolve,reject)=>{let n=0;const timer=setInterval(()=>{if(window.mdeditReady){clearInterval(timer);resolve()}else if(++n>800){clearInterval(timer);reject(Error('Editor did not initialize '+document.readyState+' '+location.href+' mermaid='+typeof mermaid+' markdown='+typeof markdownit+' ipc='+!!window.ipc+' title='+document.title+' loads='+performance.getEntriesByType('resource').length))}},25)})");
  await evaluate("(async()=>{document.querySelector('[data-action=splitMode]').click();await new Promise(r=>setTimeout(r,100))})()");
  const result=await evaluate("(async()=>{const s=document.querySelector('#source');s.focus();s.value='hello';s.dispatchEvent(new Event('input',{bubbles:true}));s.setSelectionRange(0,5);document.querySelector('[data-action=bold]').click();await new Promise(r=>setTimeout(r,100));return [s.value,document.querySelector('#rich').innerHTML,document.querySelector('#dialogBody').textContent]})()");
  assert.equal(result[0],'**hello**');assert.match(result[1],/<strong>hello<\/strong>/);
  const rich=await evaluate("(async()=>{document.querySelector('[data-action=richMode]').click();const r=document.querySelector('#rich');r.focus();const range=document.createRange();range.selectNodeContents(r);const s=getSelection();s.removeAllRanges();s.addRange(range);document.execCommand('insertText',false,'Rich example');return [r.hidden,document.querySelector('#source').value]})()");
  assert.equal(rich[0],false);assert.match(rich[1],/Rich example/);
  const diagram=await evaluate("(async()=>{document.querySelector('[data-action=sourceMode]').click();await new Promise(r=>setTimeout(r,80));const s=document.querySelector('#source'),f=String.fromCharCode(96).repeat(3),code='flowchart TD\\n A[\"Zákazník / webový účet\"] --> W[\"Objednávka\"]\\n W <--> L[\"Licence\"]\\n L --> P[\"Platba\"]';s.value=f+'mermaid\\n'+code+'\\n'+f;s.dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('[data-action=richMode]').click();await new Promise(r=>setTimeout(r,700));const e=document.querySelector('#rich .mdedit-mermaid'),svg=e&&e.querySelector('svg');return [!!svg,svg&&Array.from(svg.querySelectorAll('text')).map(x=>x.textContent).join(' '),document.querySelector('#source').value]})()");
  assert.equal(diagram[0],true);assert.match(diagram[1],/Zákazník/);assert.match(diagram[1],/Objednávka/);assert.match(diagram[2],/flowchart TD/);
  const themes=await evaluate("(async()=>{document.querySelector('[data-action=settings]').click();document.querySelectorAll('#dialog select')[0].value='dark';document.querySelectorAll('#dialog select')[0].dispatchEvent(new Event('change',{bubbles:true}));document.querySelector('#dialogButtons .primary').click();await new Promise(r=>setTimeout(r,500));const d=document.querySelector('#rich .mdedit-mermaid svg style');const dark=d&&d.textContent.includes('#293b59');document.querySelector('[data-action=settings]').click();document.querySelectorAll('#dialog select')[0].value='light';document.querySelectorAll('#dialog select')[0].dispatchEvent(new Event('change',{bubbles:true}));document.querySelector('#dialogButtons .primary').click();await new Promise(r=>setTimeout(r,500));const l=document.querySelector('#rich .mdedit-mermaid svg style');return [dark,l&&l.textContent.includes('#e8efff')]})()");
  assert.deepEqual(themes,[true,true]);
  const settings=await evaluate("(async()=>{document.querySelector('[data-action=settings]').click();return [document.querySelector('#dialog').open,document.querySelectorAll('#dialog input').length]})()");
  assert.equal(settings[0],true);assert.ok(settings[1]>30);
  await evaluate("document.querySelector('#dialogButtons button').click()");
  const about=await evaluate("(async()=>{document.querySelector('[data-action=about]').click();await new Promise(r=>setTimeout(r,50));return [document.querySelector('#dialog').open,document.querySelector('#dialogBody').textContent,!!document.querySelector('.aboutIcon svg')]})()");
  assert.equal(about[0],true);assert.match(about[1],/MDedit/);assert.equal(about[2],true);
  await evaluate("document.querySelector('#dialogButtons button').click()");
  const preserved=await evaluate("(async()=>{document.querySelector('[data-action=sourceMode]').click();const s=document.querySelector('#source');s.value='[ref]: https://example.com\\n\\nFirst [link][ref]\\n\\nSecond\\n';s.dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('[data-action=richMode]').click();const r=document.querySelector('#rich');r.focus();const p=r.querySelectorAll('p')[1];const range=document.createRange();range.selectNodeContents(p);const sel=getSelection();sel.removeAllRanges();sel.addRange(range);document.execCommand('insertText',false,'Changed');await new Promise(r=>setTimeout(r,50));return s.value})()");
  assert.match(preserved,/\[ref\]: https:\/\/example\.com/);assert.match(preserved,/\[link\]\[ref\]/);assert.match(preserved,/Changed/);
  const scrolling=await evaluate("(async()=>{const wait=()=>new Promise(r=>setTimeout(r,180));document.querySelector('[data-action=splitMode]').click();await wait();const s=document.querySelector('#source'),r=document.querySelector('#rich');s.value=Array.from({length:100},(_,i)=>'# Heading '+i+'\\n\\n'+('Long paragraph text. '.repeat(12))+'\\n').join('\\n');s.dispatchEvent(new Event('input',{bubbles:true}));await wait();s.scrollTop=(s.scrollHeight-s.clientHeight)*0.45;await wait();const forward=[s.scrollTop,r.scrollTop];r.scrollTop=(r.scrollHeight-r.clientHeight)*0.8;await wait();const reverse=[s.scrollTop,r.scrollTop];r.scrollTop=r.scrollHeight;await wait();return {forward,reverse,bottom:[s.scrollTop,s.scrollHeight-s.clientHeight],heights:[s.scrollHeight,r.scrollHeight]}})()");
  assert.ok(scrolling.forward[0]>0 && scrolling.forward[1]>0);
  assert.ok(scrolling.reverse[0]>scrolling.forward[0] && scrolling.reverse[1]>scrolling.forward[1]);
  assert.ok(Math.abs(scrolling.bottom[0]-scrolling.bottom[1])<=2);
  assert.deepEqual(errors,[]);
  ws.close();console.log('UI smoke tests passed');
})().catch(e=>{console.error(e);process.exit(1);});
