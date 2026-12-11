/* Optional, single warm-up. Its clock runs from a timestamp in the workout draft. */
(() => {
  'use strict';
  const C = window.WorkoutCore;
  const icon = WorkoutUI.icon;
  const mounted = new Map();
  const speed=['Скорость','км/ч'];
  const incline=['Наклон','%'];
  const resistance=['Сопротивление','ур.'];
  const distance=['Дистанция','м'];
  const defaults=[
    ['Бег на дорожке',speed,incline],
    ['Ходьба на дорожке',speed,incline],
    ['Велотренажёр',speed,resistance],
    ['Эллипсоид',resistance,['Темп','об/мин']],
    ['Гребной тренажёр',distance,['Темп','гр/мин']],
    ['Зарядка']
  ];
  const safe = text => String(text).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
  const time = sec => [Math.floor(sec/60),sec%60].map(n=>String(n).padStart(2,'0')).join(':');
  const button = (action, label, cls='minor') => '<button type="button" class="'+cls+'" data-do="'+action+'">'+label+'</button>';
  const arrow = open => '<span class="endicon">'+icon(open?'up':'down')+'</span>';
  const round=(action,glyph,label,cls='')=>'<button type="button" class="orb '+cls+'" data-do="'+action+'" aria-label="'+label+'">'+icon(glyph)+'</button>';
  const control=(action,glyph,label,cls='')=>button(action,'<span class="circle">'+icon(glyph)+'</span>'+label,'action '+cls);
  const field=(label,key,value,unit='',placeholder='—',numeric=true)=>'<label class="field">'+safe(label)+'<span class="input-wrap"><input data-field="'+key+'" value="'+safe(value)+'" placeholder="'+safe(placeholder)+'" '+(numeric?'inputmode="decimal" maxlength="7"':'maxlength="36"')+' autocomplete="off">'+safe(unit)+'</span></label>';
  function summary(w,readOnly=false) {
    const details=parameters(w).filter(p=>p.value!=='').map(p=>{
      const prefix=['Скорость','Дистанция'].includes(p.label)?'':p.label.toLowerCase()+' ';
      return prefix+String(p.value).replace('.',',')+(p.unit==='%'?'':' ')+p.unit;
    });
    const inner='<span class="grow"><strong>'+safe(w.name)+'</strong><small>'+safe(details.join(' · ')||(w.startedAt?'Идёт разминка':'Разминка выполнена'))+'</small></span><span class="elapsed" data-warm-clock>'+time(C.warmupSeconds(w))+'</span>';
    return '<div class="warm prompt recorded">'+(readOnly?'<div class="summary row">'+inner+'</div>':'<button type="button" class="summary" data-do="edit" aria-label="Изменить разминку">'+inner+'</button>'+(w.startedAt?round('done','check','Завершить разминку','primary'):'<span class="green">'+icon('circle-check')+'</span>'))+'</div>';
  }
  const normalized=str=>String(str||'').trim().toLowerCase().replaceAll('ё','е');
  function parameters(w) {
    return Array.isArray(w.params) ? w.params.filter(p=>typeof p?.label==='string').map(p=>({
      label:p.label, unit:String(p.unit??''), value:String(p.value??'')
    })) : [];
  }
  function historyHtml(w) {
    return w?.name ? '<div class="wu-root wu-history">'+summary(w,true)+'</div>' : '';
  }

  function mount(root,workout,{editing=false,save,onChange}={}) {
    const idPrefix=root.id+'-';
    mounted.get(root.id)?.abort();
    const controller=new AbortController();
    mounted.set(root.id,controller);
    const on=(node,type,fn,opts)=>node.addEventListener(type,fn,{
      ...(opts===true?{capture:true}:opts),signal:controller.signal
    });
    const user=DATA.getCurrentUser();
    const content=root.closest('.workout-scroll,.run-scroll,.detail-screen-body');
    function ownsDraft(){
      if(user===DATA.getCurrentUser()&&(editing||DATA.getActiveWorkout(user)?.id===workout.id)) return true;
      showToast('Тренировка изменилась. Откройте её заново.');
      return false;
    }
    function revealCard(){
      if(!root.isConnected||!root.closest('.screen.active')) return;
      const bounds=content.getBoundingClientRect();
      const card=root.getBoundingClientRect();
      // The floating rest clock covers the bottom of the scroll viewport.
      const reserve=parseFloat(getComputedStyle(content).getPropertyValue('--rest-reserve'))||0;
      const overflow=card.bottom-bounds.bottom+reserve+6;
      if(overflow>0) content.scrollTop+=overflow;
    }
    const modes=defaults.slice();
    const previous=new Map();
    const indexOf=name=>modes.findIndex(m=>normalized(m[0])===normalized(name));
    function ensure(name) {
      const id=indexOf(name);
      return id<0 ? modes.push([name])-1 : id;
    }
    let recent=1;
    // Newest first. An empty list also matters when all default fields were removed.
    for(const item of DATA.getWorkoutHistory(user)){
      const w=item.warmup;
      if(!w?.name||item.id===workout.id||item.deleted||editing&&item.startedAt>=workout.startedAt) continue;
      const id=ensure(w.name);
      if(previous.has(id)) continue;
      if(!previous.size) recent=id;
      const params=parameters(w);
      previous.set(id,params);
      modes[id]=[modes[id][0],...params.map(p=>[p.label,p.unit])];
    }
    for(const name of DATA.getWarmupNames(user)) ensure(name);
    const duration=()=>C.warmupSeconds(workout.warmup);
    let panel='',query='',extraName='',extraUnit='',draft;
    const restore=document.createElement('button');
    restore.className='wu-return';
    restore.textContent='Вернуть разминку';
    root.parentElement.append(restore);
    on(restore,'click',()=>{
      if(!ownsDraft()) return;
      delete workout._warmupSkipped;
      save?.();
      render();
      root.scrollIntoView({block:'nearest'});
    });
    let interval;
    const screen=root.closest('.screen');
    const visibility=new MutationObserver(syncClock);
    visibility.observe(screen,{attributes:true,attributeFilter:['class']});
    controller.signal.addEventListener('abort',()=>{
      visibility.disconnect();
      clearInterval(interval);
      restore.remove();
    });

    function warmup(){
      if(panel) return expanded();
      if(workout.warmup) return summary(workout.warmup);
      if(workout._warmupSkipped) return '';
      return '<section class="warm prompt"><strong class="grow">Разминка</strong>'+round('skip','x','Пропустить разминку')+round('accept','check','Добавить разминку','primary')+'</section>';
    }
    function results(){
      const options=modes.map((mode,i)=>{
        if(!normalized(mode[0]).includes(normalized(query))) return '';
        return '<button data-do="mode" data-i="'+i+'" aria-pressed="'+(draft.id===i)+'"><span class="marker"></span><span class="grow">'+safe(mode[0])+'</span></button>';
      });
      return options.join('')||'<div class="empty-search">Совпадений нет</div>';
    }
    function library(){
      const search=modes.length>8?'<label class="input-wrap search">'+icon('search')+'<input data-field="query" aria-label="Поиск разминки" value="'+safe(query)+'" placeholder="Поиск по названию" maxlength="36"></label>':'';
      return '<div class="types">'+search+'<div class="library">'+results()+'</div>'+button('custom',icon('plus')+'Свой вариант','custom-type')+'</div>';
    }
    function hint(id,p) {
      const row=previous.get(id)?.find(old=>normalized(old.label)===normalized(p.label)&&normalized(old.unit)===normalized(p.unit));
      return row?.value??'';
    }
    function loadCell(p,i) {
      const id=idPrefix+'load-'+i;
      const last=hint(draft.id,p);
      const caption=safe(p.label)+(p.unit?'<span class="unit">, '+safe(p.unit)+'</span>':'');
      const description=last?' aria-description="В прошлый раз — '+safe(last)+'"':'';
      const input='<input id="'+id+'" data-field="param'+i+'" inputmode="decimal" maxlength="7" autocomplete="off" value="'+safe(p.value)+'" placeholder="'+safe(last||'—')+'"'+description+'>';
      const remove='<button type="button" class="delete-param" data-do="delete-param" data-i="'+i+'" aria-label="Удалить параметр «'+safe(p.label)+'»">'+icon('x')+'</button>';
      const wide=(p.label+p.unit).length>21?' wide':'';
      return '<div class="load'+wide+'"><label for="'+id+'">'+caption+'</label><div class="number-wrap">'+input+remove+'</div></div>';
    }
    function newField(key,label,value,placeholder){
      const id=idPrefix+key;
      return '<div class="load"><label for="'+id+'">'+label+'</label><input id="'+id+'" data-field="'+key+'" type="text" autocomplete="off" maxlength="36" value="'+safe(value)+'" placeholder="'+placeholder+'"></div>';
    }
    const padded=value=>String(value).padStart(2,'0');
    function offsetTime(key,delta){
      const value=(Number(draft[key])||0)+delta;
      if(key==='sec') return (value%60+60)%60;
      return Math.min(999,Math.max(0,value));
    }
    function dial(key,label){
      const minutes=key==='min';
      const stepButton=delta=>{
        const value=offsetTime(key,delta);
        const direction=delta>0?'Прибавить':'Убавить';
        const name=direction+(minutes?' минуту':' секунду');
        const disabled=minutes&&value===Number(draft[key])?' disabled':'';
        return '<button type="button" data-step="'+delta+'" aria-label="'+name+'"'+disabled+'><span class="neighbor">'+padded(value)+'</span></button>';
      };
      const input='<input id="'+idPrefix+'dial-'+key+'" data-field="'+key+'" aria-label="'+label+'" inputmode="numeric" autocomplete="off" maxlength="'+(minutes?3:2)+'" value="'+padded(draft[key])+'">';
      const pickerId=idPrefix+'wheel-'+key;
      const toggle='<button type="button" class="time-toggle" aria-controls="'+pickerId+'" aria-expanded="false"><span class="time-name">'+label+'</span><span class="time-value">'+padded(Number(draft[key]))+'</span></button>';
      return '<div class="time-part">'+toggle+'<div class="dial" id="'+pickerId+'" data-dial="'+key+'" hidden>'+stepButton(-1)+input+stepButton(1)+'</div></div>';
    }
    function syncDial(el){
      const key=el.dataset.dial;
      for(const button of el.querySelectorAll('[data-step]')){
        const value=offsetTime(key,Number(button.dataset.step));
        button.disabled=key==='min'&&value===Number(draft[key]);
        button.firstElementChild.textContent=padded(value);
      }
    }
    function moveDial(el,steps){
      const key=el.dataset.dial;
      const input=el.querySelector('input');
      const value=offsetTime(key,steps);
      if(value===Number(draft[key])) return;
      draft[key]=value;
      root.querySelector('.error').hidden=true;
      input.value=padded(value);
      syncDial(el);
      if(!matchMedia('(prefers-reduced-motion: reduce)').matches){
        for(const item of el.querySelectorAll('.neighbor,input')){
          item.getAnimations().forEach(anim=>anim.cancel());
          item.animate([{transform:'translateY('+(Math.sign(steps)*8)+'px)',opacity:.55},{transform:'translateY(0)',opacity:1}],{duration:130,easing:'ease-out'});
        }
      }
      if(document.activeElement===input) input.select();
    }
    let swipe=null;
    let ignoredClick=null;
    on(root,'pointerdown',event=>{
      const el=event.target.closest('.dial');
      ignoredClick=null;
      if(!el||!event.isPrimary||event.button!==0) return;
      swipe={el,id:event.pointerId,y:event.clientY,moved:false};
    });
    on(root,'pointermove',event=>{
      if(!swipe||swipe.id!==event.pointerId) return;
      const steps=Math.trunc((swipe.y-event.clientY)/19);
      if(!steps) return;
      if(!swipe.moved) swipe.el.setPointerCapture(event.pointerId);
      swipe.moved=true;
      swipe.y-=steps*19;
      moveDial(swipe.el,steps);
    });
    function endSwipe(event){
      if(!swipe||swipe.id!==event.pointerId) return;
      if(swipe.moved) ignoredClick=swipe.el;
      swipe=null;
    }
    on(window,'pointerup',endSwipe);
    on(window,'pointercancel',endSwipe);
    on(root,'wheel',event=>{
      const el=event.target.closest('.dial');
      if(!el||!event.deltaY||event.ctrlKey) return;
      event.preventDefault();
      const now=performance.now();
      if(now-(el.lastMove||0)<56) return;
      el.lastMove=now;
      moveDial(el,Math.sign(event.deltaY));
    },{passive:false});
    on(root,'focusin',event=>{
      if(event.target.matches('.dial input')) event.target.select();
    });
    on(root,'focusout',event=>{
      const input=event.target;
      if(!input.matches('.dial input')) return;
      const el=input.closest('.dial');
      draft[el.dataset.dial]=Number(input.value)||0;
      input.value=padded(draft[el.dataset.dial]);
      syncDial(el);
    });
    function timeControl(){
      return '<div class="pairs time-control" role="group" aria-label="Время разминки">'+dial('min','Минуты')+dial('sec','Секунды')+'</div>';
    }
    function setTimeOpen(box,open){
      if(!box?.isConnected||box.classList.contains('open')===open) return;
      const before=box.getBoundingClientRect().height;
      box.getAnimations().forEach(animation=>animation.cancel());
      box.classList.toggle('open',open);
      for(const part of box.querySelectorAll('.time-part')){
        const toggle=part.querySelector('.time-toggle');
        const picker=part.querySelector('.dial');
        part.querySelector('.time-value').textContent=padded(Number(draft[picker.dataset.dial]));
        toggle.setAttribute('aria-expanded',String(open));
        picker.hidden=!open;
      }
      const after=box.getBoundingClientRect().height;
      const reveal=()=>{ if(open&&box.isConnected) revealCard(); };
      if(matchMedia('(prefers-reduced-motion: reduce)').matches) reveal();
      else {
        const transition=box.animate([{height:before+'px',overflow:'hidden'},{height:after+'px',overflow:'hidden'}],{duration:190,easing:'ease-out'});
        transition.finished.then(reveal,()=>{});
      }
    }
    function finishTime(box){
      const part=document.activeElement.closest('.time-part')||box.querySelector('.time-part');
      part.querySelector('.time-toggle').focus({preventScroll:true});
      setTimeOpen(box,false);
    }
    // Keep the Save button under the pointer until its click has been delivered.
    let pointerHeld=false;
    on(document,'pointerdown',()=>{pointerHeld=true},true);
    function releasePointer(){pointerHeld=false}
    on(document,'pointerup',releasePointer,true);
    on(document,'pointercancel',releasePointer,true);
    on(document,'click',event=>{
      const box=root.querySelector('.time-control.open');
      if(box&&!box.contains(event.target)) setTimeOpen(box,false);
    },true);
    on(root,'focusin',event=>{
      if(!pointerHeld&&event.target.matches('.time-toggle')){
        setTimeOpen(event.target.closest('.time-control'),true);
      }
    });
    on(root,'focusout',event=>{
      const box=event.target.closest('.time-control');
      if(!box||pointerHeld||box.contains(event.relatedTarget)) return;
      queueMicrotask(()=>{
        if(!box.contains(document.activeElement)) setTimeOpen(box,false);
      });
    });
    function settings(){
      const running=!!workout.warmup?.startedAt;
      const select='<div class="types"><button data-do="library" class="choice" aria-expanded="false"><span class="grow">'+safe(modes[draft.id][0])+'</span>'+arrow(false)+'</button></div>';
      const fields=draft.params.map(loadCell).join('');
      const params='<div class="pairs load-grid">'+fields+'</div>';
      const durationFields=panel==='manual'?timeControl():'';
      const manual=panel==='manual';
      let controls=control('manual','pencil','Вручную')+control('start','play','Запустить','primary');
      if(manual) controls=(workout.warmup?control('remove','trash','Убрать'):editing?control('close','arrow','Назад'):control('setup','timer','К таймеру'))+control('save','check','Сохранить','primary');
      if(running) controls=control('remove','trash','Отменить')+control('update','check','Сохранить','primary');
      return select+params+durationFields+'<div class="actions">'+controls+'</div>';
    }
    function expanded() {
      const editor=panel==='setup'||panel==='manual';
      const titles={setup:'Разминка',manual:'Разминка',library:'Вид разминки',custom:'Свой вариант',extra:'Новый параметр'};
      let body='';
      if(editor) body=settings();
      if(panel==='library') body=library();
      if(panel==='custom') body=field('Название','query',query,'','Например, разминка с резинкой',false)+'<div class="actions">'+control('custom-save','check','Сохранить','primary')+'</div>';
      if(panel==='extra') {
        const fields=newField('extraName','Параметр',extraName,'Пульс')+newField('extraUnit','Единица',extraUnit,'уд/мин');
        const actions=control('prev','arrow','Назад')+control('extra-save','check','Добавить','primary');
        body='<div class="pairs new-fields">'+fields+'</div><div class="actions">'+actions+'</div>';
      }
      const clock=workout.warmup?.startedAt?'<span class="timer" data-warm-clock>'+time(duration())+'</span>':'';
      const add=editor?'<button type="button" class="new-param" data-do="extra" aria-label="Добавить параметр"><span class="plus-disc">'+icon('plus')+'</span><span class="add-name">Параметр</span></button>':'';
      let back='';
      if(editor) back=round('close','up','Свернуть разминку');
      if(panel==='library') back=round('prev','up','Назад');
      if(panel==='custom') back=round('prev','arrow','Назад');
      return '<section class="warm editing" aria-label="Разминка"><div class="warm-head"><strong class="grow">'+titles[panel]+'</strong>'+clock+add+back+'</div><div class="warm-body">'+body+'<div class="error" role="alert" hidden></div></div></section>';
    }
    function choose(id){
      if(draft.id!=null) draft.byType.set(draft.id,draft.params);
      draft.id=id;
      if(draft.byType.has(id)){
        draft.params=draft.byType.get(id);
        return;
      }
      draft.params=modes[id].slice(1).map(([label,unit])=>({label,unit,value:''}));
    }
    function begin() {
      const w=workout.warmup;
      draft={min:5,sec:'00',manual:editing||!!w&&!w.startedAt,byType:new Map()};
      if(w){
        choose(ensure(w.name));
        draft.params=parameters(w);
        draft.min=Math.floor(duration()/60);
        draft.sec=String(duration()%60).padStart(2,'0');
      } else choose(recent);
      panel=draft.manual?'manual':'setup';
    }
    function invalid(message) {
      const node=root.querySelector('.error');
      node.hidden=false;
      node.textContent=message;
      node.scrollIntoView({block:'nearest'});
    }
    function commit(action) {
      const num=v=>Number(String(v).trim().replace(',','.'));
      for(const p of draft.params) {
        p.value=String(p.value).trim();
        if(p.value!==''&&(!Number.isFinite(num(p.value))||!/^[-+]?\d+(?:[.,]\d+)?$/.test(p.value))) {
          invalid('Проверьте поле «'+p.label+'»');
          return false;
        }
      }
      const minutes=num(draft.min),seconds=num(draft.sec);
      if(action==='save'&&(!Number.isInteger(minutes)||minutes<0||!Number.isInteger(seconds)||seconds<0||seconds>=60||minutes*60+seconds<=0)) {
        const box=root.querySelector('.time-control');
        setTimeOpen(box,true);
        const field=box.querySelector(seconds>=60?'[data-field="sec"]':'[data-field="min"]');
        field.focus({preventScroll:true});
        field.select();
        invalid('Укажите длительность. Секунды — от 0 до 59.');
        return false;
      }
      recent=draft.id;
      modes[recent]=[modes[recent][0],...draft.params.map(p=>[p.label,p.unit])];
      const params=draft.params.map(p=>({...p,value:p.value||hint(recent,p)}));
      const next={name:modes[recent][0],params};
      if(action==='save') next.durationSec=minutes*60+seconds;
      else next.startedAt=workout.warmup?.startedAt||Date.now();
      C.setWarmup(workout,next,editing);
      return true;
    }

    function syncClock(){
      clearInterval(interval);
      if(!workout.warmup?.startedAt||!screen.classList.contains('active')) return;
      const clock=root.querySelector('[data-warm-clock]');
      if(!clock) return;
      const tick=()=>{ clock.textContent=time(duration()); };
      tick();
      interval=setInterval(tick,1000);
    }
    function render(previousHeight=0,typesHeight=0) {
      root.innerHTML=warmup();
      restore.hidden=!workout._warmupSkipped;
      syncClock();
      onChange?.();
      if(matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      // Animate both the card and its type selector from their current visible size.
      for(const [selector,from] of [['.warm',previousHeight],['.types',typesHeight]]) {
        const node=root.querySelector(selector);
        if(!node||!from) continue;
        const to=node.getBoundingClientRect().height;
        if(Math.abs(to-from)>2) {
          node.animate([{height:from+'px'},{height:to+'px'}],{duration:240,easing:'cubic-bezier(.2,.75,.25,1)'});
        }
      }
    }
    on(root,'input',event=>{
      const key=event.target.dataset.field;
      const value=event.target.value;
      if(!key) return;
      if(key.startsWith('param')) draft.params[Number(key.slice(5))].value=value;
      if(key==='min'||key==='sec'){
        const digits=value.replace(/[^0-9]/g,'');
        draft[key]=digits;
        root.querySelector('.error').hidden=true;
        event.target.value=digits;
        syncDial(event.target.closest('.dial'));
      }
      if(key==='extraName') extraName=value;
      if(key==='extraUnit') extraUnit=value;
      if(key==='query') {
        query=value;
        if(panel==='library'){
          for(const list of root.querySelectorAll('.library')) {
            list.innerHTML=results();
            list.scrollTop=0;
          }
        }
      }
    });
    on(root,'keydown',event=>{
      const box=event.target.closest('.time-control.open');
      if(box&&event.key==='Escape'){
        event.preventDefault();
        finishTime(box);
        return;
      }
      const el=event.target.closest('.dial');
      if(el&&['ArrowUp','ArrowDown'].includes(event.key)){
        event.preventDefault();
        moveDial(el,event.key==='ArrowUp'?1:-1);
        return;
      }
      if(el&&event.key==='Enter'&&event.target.matches('input')){
        event.preventDefault();
        finishTime(box);
        return;
      }
      if(event.key==='Escape'&&panel) root.querySelector('[data-do="close"],[data-do="prev"]')?.click();
    });
    on(root,'click',event=>{
      const toggle=event.target.closest('.time-toggle');
      if(toggle){
        const box=toggle.closest('.time-control');
        setTimeOpen(box,!box.classList.contains('open'));
        return;
      }
      const el=event.target.closest('.dial');
      if(el){
        if(ignoredClick===el) {ignoredClick=null;return}
        const step=event.target.closest('[data-step]');
        if(step) moveDial(el,Number(step.dataset.step));
        if(event.target.matches('input')) event.target.select();
        return;
      }
      const b=event.target.closest('button');
      if(!b) return;
      const i=Number(b.dataset.i);
      const action=b.dataset.do;
      const previousHeight=b.closest('.warm')?.getBoundingClientRect().height||0;
      const typesHeight=root.querySelector('.types')?.getBoundingClientRect().height;
      if(!ownsDraft()) return;
      switch(action) {
        case 'accept': case 'edit': begin(); break;
        case 'skip': workout._warmupSkipped=true; break;
        case 'close': panel=''; break;
        case 'prev': panel=panel==='custom'?'library':draft.manual?'manual':'setup'; break;
        case 'manual': draft.manual=true; panel='manual'; break;
        case 'setup': draft.manual=false; panel='setup'; break;
        case 'library': query=''; panel='library'; break;
        case 'mode':
          if(i!==draft.id) choose(i);
          panel=draft.manual?'manual':'setup';
          break;
        case 'custom': panel='custom'; break;
        case 'custom-save': {
          const name=query.trim();
          if(!name) return invalid('Введите название разминки');
          let id=indexOf(name);
          if(id<0) {
            id=ensure(name);
            if(!editing) DATA.rememberWarmupName(user,name);
          }
          choose(id);
          panel=draft.manual?'manual':'setup';
          break;
        }
        case 'delete-param': draft.params.splice(i,1); break;
        case 'extra': extraName=''; extraUnit=''; panel='extra'; break;
        case 'extra-save': {
          const label=extraName.trim();
          if(!label) return invalid('Введите название параметра');
          if(draft.params.some(p=>p.label.toLowerCase()===label.toLowerCase())) return invalid('Такой параметр уже есть');
          draft.params.push({label,unit:extraUnit.trim(),value:''});
          panel=draft.manual?'manual':'setup';
          break;
        }
        case 'start': case 'save': case 'update':
          if(!commit(action)) return;
          panel=''; break;
        case 'done':
          C.setWarmup(workout,{...workout.warmup,startedAt:null,durationSec:Math.max(1,duration())});
          break;
        case 'remove': C.setWarmup(workout,null,editing); panel=''; break;
        default: return;
      }
      if(['skip','start','save','update','done','remove'].includes(action)) save?.();
      render(previousHeight,typesHeight);
      if(panel==='library'){
        const list=root.querySelector('.library');
        const chosen=list.querySelector('[aria-pressed=true]');
        if(chosen) list.scrollTop=chosen.offsetTop-list.firstElementChild.offsetTop-75;
      }
      if(panel==='extra'||panel==='custom') root.querySelector('.editing input')?.focus({preventScroll:true});
      if(panel){
        const cell=root.querySelector('.editing');
        const opening=cell.getAnimations()[0];
        if(opening) opening.finished.then(()=>{if(cell.isConnected) revealCard();},()=>{});
        else revealCard();
      }
    });
    render();
  }
  window.Warmup={mount,historyHtml};
})();
