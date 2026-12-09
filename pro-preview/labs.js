'use strict';
(() => {
  const el=id=>document.getElementById(id);
  let current=scenarios[0],step=0,score=0,answered=false;
  const picker=el('lab-picker');
  const buttons=scenarios.map(lab=>{
    const button=document.createElement('button');button.textContent=lab.title;
    button.addEventListener('click',()=>start(lab));picker.append(button);return button;
  });
  function start(lab){current=lab;step=0;score=0;render();}
  function render(){
    answered=false;
    buttons.forEach((b,i)=>b.setAttribute('aria-pressed',String(scenarios[i]===current)));
    el('lab-title').textContent=current.title;el('lab-intro').textContent=current.intro;
    el('progress').textContent='Step '+(step+1)+' of '+current.steps.length+' · Correct: '+score;
    const item=current.steps[step];el('code').textContent=item.code;el('question').textContent=item.question;
    el('state').replaceChildren();el('choices').replaceChildren();
    for(const text of item.state){const li=document.createElement('li');li.textContent=text;el('state').append(li);}
    item.choices.forEach((text,index)=>{
      const b=document.createElement('button');b.textContent=text;b.setAttribute('aria-pressed','false');
      b.addEventListener('click',()=>{
        if(answered)return;answered=true;const result=answer(current.id,step,index);
        if(result.correct)score++;
        b.setAttribute('aria-pressed','true');
        el('feedback').textContent=(result.correct?'Correct. ':'Not quite. ')+result.explanation;
        el('next').disabled=false;
        if(step===current.steps.length-1){el('next').disabled=true;el('feedback').textContent+=' Completed: '+score+'/'+current.steps.length+'. Restart to practice again.';}
      });el('choices').append(b);
    });
    el('next').disabled=true;el('feedback').textContent='Choose an answer to see feedback.';
  }
  el('next').addEventListener('click',()=>{if(answered&&step<current.steps.length-1){step++;render();el('question').setAttribute('tabindex','-1');el('question').focus();}});
  el('reset').addEventListener('click',()=>start(current));start(current);
})();
