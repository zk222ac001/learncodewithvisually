const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'..','pro-preview');
const {scenarios,answer}=require('../pro-preview/labs-core.js');
test('three distinct labs have complete deterministic traces and feedback',()=>{
  assert.equal(scenarios.length,3);assert.equal(new Set(scenarios.map(s=>s.id)).size,3);
  for(const s of scenarios){assert.equal(s.steps.length,4);for(const [i,step] of s.steps.entries()){
    assert.ok(step.code&&step.question&&step.state.length>=2&&step.why);
    assert.equal(step.choices.length,3);
    for(let n=0;n<3;n++)assert.equal(answer(s.id,i,n).correct,n===step.correct);
  }}
  assert.equal(answer('constructor',0,0),null);assert.equal(answer('memory',-1,0),null);assert.equal(answer('memory',0,9),null);
});
test('public samples have explicit noindex and no commerce or personal data interactions',()=>{
  const html=fs.readFileSync(path.join(root,'labs.html'),'utf8');
  assert.match(html,/noindex,nofollow/);assert.match(html,/public samples/);
  const ui=fs.readFileSync(path.join(root,'labs.js'),'utf8');
  assert.doesNotMatch(ui,/\b(fetch|XMLHttpRequest|localStorage|sessionStorage|innerHTML|eval)\b/);
  for(const sku of ['memory-workbook','oop-masterclass','python-projects']){
    const sample=fs.readFileSync(path.join(root,'samples',sku+'.md'),'utf8');
    assert.match(sample,/public sample/);assert.match(sample,/Assessment:/);
    assert.match(fs.readFileSync(path.join(root,'store.html'),'utf8'),new RegExp('samples/'+sku+'\\.md'));
  }
});
test('lab interface scores once, advances, completes, switches and resets',()=>{
  const vm=require('node:vm');
  const ids=['lab-picker','lab-title','lab-intro','progress','code','question','state','choices','feedback','next','reset'];
  function element(){return {textContent:'',disabled:false,children:[],attrs:{},
    append(node){this.children.push(node);},replaceChildren(){this.children=[];},
    setAttribute(k,v){this.attrs[k]=v;},addEventListener(k,fn){this[k]=fn;},focus(){}};}
  const els=Object.fromEntries(ids.map(id=>[id,element()]));
  const context={document:{getElementById:id=>els[id],createElement:()=>element()}};
  vm.createContext(context);
  for(const name of ['labs-core.js','labs.js'])vm.runInContext(fs.readFileSync(path.join(root,name),'utf8'),context);
  assert.equal(els.next.disabled,true);
  for(let i=0;i<4;i++){
    const correct=scenarios[0].steps[i].correct;
    els.choices.children[correct].click();els.choices.children[correct].click();
    assert.match(els.feedback.textContent,/Correct\./);
    if(i<3){assert.equal(els.next.disabled,false);els.next.click();}
  }
  assert.match(els.feedback.textContent,/Completed: 4\/4/);assert.equal(els.next.disabled,true);
  els['lab-picker'].children[2].click();assert.match(els['lab-title'].textContent,/Python/);
  els.choices.children[0].click();assert.match(els.feedback.textContent,/Not quite/);
  els.reset.click();assert.match(els.progress.textContent,/Step 1 of 4 · Correct: 0/);
  assert.equal(els.next.disabled,true);
});
