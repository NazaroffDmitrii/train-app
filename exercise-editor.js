"use strict";
// Approved full-page editor. Persistence stays behind the existing DATA/shared-atlas boundaries.
(() => {
  if(new URLSearchParams(location.search).has("__exercise_design"))return;
  const {cardIcon,sectionShell,descriptionOrder,fillCardHeader,headerTags,libraryTabs}=window.ExerciseDetailPage;
  const clone=value=>JSON.parse(JSON.stringify(value)),E=escHtml;
  const icon=cardIcon;
  const titles={name:'Название',tip:'Дополнительно',media:'Материалы',level:'Тип упражнения',groups:'Группа',muscles:'Рабочие мышцы',movement:'Движения',technique:'Техника выполнения',mistakes:'Типичные ошибки',features:'Особенности',restrictions:'Ограничения'};
  const roles=[['target','Основные'],['synergist','Вспомогательные']];
  let draft,baseline,seed,root,form,context=[],contextKey='',dirty=false,pendingNew=false;
  let editorOptions={},editorOwner,editorUser,editorReturn;
  const validContext=()=>editorOwner===Auth.userId()&&editorUser===DATA.getCurrentUser()&&!Auth.contextChanged()&&editorOptions.isCurrent?.()!==false&&(!editorOptions.catalog||DATA.isAdmin());
  const quantity=(n,forms)=>n+' '+forms[n%100>10&&n%100<20?2:n%10===1?0:n%10>=2&&n%10<=4?1:2];
  const keyFor=values=>JSON.stringify(values.map(v=>[v.id,v.value]).sort((a,b)=>a[0].localeCompare(b[0])));
  const visibleRole=m=>m.role==='stabilizer'?'synergist':m.role;
  const variant=()=>contextKey?(draft.variants[contextKey]||={}):null;
  function baseField(kind){
    if(kind==='name')return draft.name;
    if(kind==='groups')return [draft.cat].filter(Boolean);
    if(kind==='level')return draft.level;
    if(kind==='media'||kind==='tip')return draft.extra[kind];
    return draft.base[kind];
  }
  function setField(kind,value){
    if(!contextKey){
      if(kind==='name')draft.name=value;
      else if(kind==='groups')draft.cat=value[0]||'';
      else if(kind==='level')draft.level=value;
      else if(kind==='media'||kind==='tip')draft.extra[kind]=value;
      else draft.base[kind]=value;
      return;
    }
    const rule=variant();delete rule[kind];
    const inherited=resolveDescription(kind);
    if(inherited.conflict||JSON.stringify(inherited.value)!==JSON.stringify(value))rule[kind]=value;
  }
  function resolveDescription(kind){
    const base=baseField(kind);
    if(!contextKey)return {value:base,key:'',conflict:false};
    const values=context;
    const result=ExerciseDescriptions.section(base,draft.variants,values,kind);
    return {...result,key:result.conditions.length?JSON.stringify(result.conditions):''};
  }
  const effective=kind=>resolveDescription(kind).value;
  const groupColor=name=>(editorOptions.catalog?DATA.categoryColor(DATA.atlasGroups().indexOf(name)):DATA.getCategoryColor(DATA.getCurrentUser(),name))||'#b9aeff';
  function fromExercise(ex){
    const a=ex.atlas||{};const snap=executionForExercise(DATA.getCurrentUser(),ex);

    return {id:ex.id,name:ex.name,cat:ex.cat||'',level:a.level||'',format:ex.type==='run'?'run':'strength',parameters:clone(snap?.executionParameters||a.executionParameters||[]),variants:ExerciseDescriptions.variants(ex),base:ExerciseDescriptions.base(ex),extra:{equipment:a.equipment||'',media:ex.media||'',reference:a.referenceUrl||'',tip:ex.tip||''},original:clone(ex)};
  }
  function newDraft(){return {id:'e_own_'+crypto.randomUUID(),name:'',cat:'',level:'',format:'strength',parameters:[],variants:{},base:{muscles:[],movement:[],technique:'',mistakes:[],features:[],restrictions:''},extra:{equipment:'',media:'',reference:'',tip:''},original:{atlas:{}}};}
  const serialized=value=>{const copy=clone(value);for(const key of Object.keys(copy.variants))if(!Object.keys(copy.variants[key]).length)delete copy.variants[key];return JSON.stringify(copy);};
  function touch(){dirty=serialized(draft)!==baseline;}
  function installTextSizing(form){
    if(CSS.supports('field-sizing','content'))return;
    const fit=field=>{
      if(!field.offsetWidth)return;
      field.style.height='auto';
      field.style.height=(field.scrollHeight+field.offsetHeight-field.clientHeight)+'px';
    };
    const fitAll=()=>form.querySelectorAll('textarea').forEach(fit);
    form.addEventListener('input',e=>{if(e.target.matches('textarea'))fit(e.target);});
    form.addEventListener('toggle',fitAll,true);
    let width=-1;
    const observer=new ResizeObserver(()=>{if(width!==form.clientWidth){width=form.clientWidth;fitAll();}});
    observer.observe(form);const contents=new MutationObserver(fitAll);contents.observe(form,{childList:true,subtree:true});
    form.stopTextSizing=()=>{observer.disconnect();contents.disconnect();};
    fitAll();
  }
  function field(label,id,value,placeholder='',area=false,extra=''){return `<div class="xe-field"><label class="xe-label ${extra==='xe-fix-input'?'xe-fix-label':''}" for="${id}">${label}</label>${area?`<textarea class="xe-input ${extra}" id="${id}" rows="1" placeholder="${E(placeholder)}">${E(value)}</textarea>`:`<input class="xe-input ${extra}" id="${id}" type="text" placeholder="${E(placeholder)}" value="${E(value)}">`}</div>`;}
  
  function count(kind){const value=effective(kind);if(kind==='level')return LEVEL_LABELS[value]||value||'Не указан';if(kind==='groups')return value.join(' · ')||'Не выбраны';if(kind==='muscles')return value.length?quantity(value.length,['мышца','мышцы','мышц']):'Не выбраны';if(kind==='movement')return value.length?quantity(value.length,['движение','движения','движений']):'Не выбраны';if(kind==='mistakes')return value.length?quantity(value.length,['ошибка','ошибки','ошибок']):'Не заполнено';if(kind==='features')return value.length?quantity(value.length,['карточка','карточки','карточек']):'Не заполнено';return value.trim()?'Заполнено':'Не заполнено';}
  function section(kind,content,open=false){
    return sectionShell(kind,{content,editing:true,open,count:count(kind)});
  }
  function legacyChoices(){
    if(!contextKey)return '';
    const exercises=DATA.libraryExercises(editorUser,editorOptions.catalog),links=ExerciseDescriptions.legacyMap(exercises);
    const members=exercises.filter(e=>e.id!==draft.id&&!links.has(e.id)&&!Object.values(ExerciseDescriptions.variants(e)).some(rule=>rule.sources?.length));
    if(links.has(draft.id))return '';
    const linked=variant().sources||[];
    const chips=linked.map(id=>'<span class="xe-tag">'+E(exercises.find(e=>e.id===id)?.name||id)+'<button type="button" data-unlink="'+E(id)+'" aria-label="Снять привязку">×</button></span>').join('');
    const candidates=members.filter(e=>!Object.values(draft.variants).some(rule=>rule.sources?.includes(e.id)));
    if(!chips&&!candidates.length)return '';
    return '<details class="xe-disclosure"><summary>Перенос прежней карточки</summary><div class="xe-disclosure-body">'+chips+
      (candidates.length?'<label class="xe-field">Прежняя карточка<select data-legacy-source><option value="">Выберите упражнение</option>'+
      candidates.sort((a,b)=>Number(!!seed?.groupId&&b.groupId===seed.groupId)-Number(!!seed?.groupId&&a.groupId===seed.groupId)||a.name.localeCompare(b.name,'ru')).map(e=>'<option value="'+E(e.id)+'">'+E(e.name)+'</option>').join('')+
      '</select></label><button type="button" class="btn-chip" data-link-source>Привязать к выполнению</button>':'')+
      '<p class="xe-note">После сохранения выбранная карточка и её подходы будут относиться к этому выполнению.</p></div></details>';
  }
  function linkSource(id){
    const ex=DATA.libraryExercises(editorUser,editorOptions.catalog).find(item=>item.id===id);if(!ex)return;
    const rule=variant(),old=ExerciseDescriptions.base(ex);
    for(const kind of Object.keys(titles))if(!Object.hasOwn(rule,kind)&&JSON.stringify(old[kind])!==JSON.stringify(effective(kind)))rule[kind]=clone(old[kind]);
    const ids=new Map();
    for(const p of normalizeExecutionParameters(ex.atlas?.executionParameters)){
      let dest=draft.parameters.find(other=>other.id===p.id||other.name===p.name);
      if(!dest){dest=clone(p);draft.parameters.push(dest);}
      else dest.options=[...new Set([...dest.options,...p.options])];
      ids.set(p.id,dest.id);
    }
    for(const [key,oldRule] of Object.entries(ExerciseDescriptions.variants(ex))){
      const values=new Map(context.map(v=>[v.id,v.value]));
      for(const [id,value] of JSON.parse(key))values.set(ids.get(id)||id,value);
      const target=keyFor([...values].map(([id,value])=>({id,value})));
      draft.variants[target]={...clone(oldRule),...draft.variants[target]};
    }
    rule.sources=[...new Set([...(rule.sources||[]),id])];
    render(root.querySelector('.xe-body').scrollTop);touch();
  }
  function classificationContent(kind){
    const choices=kind==='groups'?(editorOptions.catalog?DATA.atlasGroups():DATA.getAllCategories(editorUser)):['global','regional','local'];
    const current=[effective(kind)].flat().filter(Boolean);
    const available=[...new Set([...choices,...current])];
    const buttons=available.map(value=>
      `<button type="button" data-class-value="${E(value)}" aria-pressed="${current[0]===value}">${E(kind==='level'?(LEVEL_LABELS[value]||value):value)}</button>`).join('');
    let extra='';
    if(kind==='groups'&&contextKey){
      const others=available.filter(value=>value!==current[0]).map(value=>
        `<button type="button" data-other-group="${E(value)}" aria-pressed="${current.includes(value)}">${E(value)}</button>`).join('');
      const priority=current.map(value=>`<label><input type="checkbox" data-group-priority="${E(value)}" ${variant().preferredGroups?.includes(value)?'checked':''}>Показывать первым в группе «${E(value)}»</label>`).join('');
      extra='<details class="more-moves group-placement"><summary>Размещение в группах'+icon('down')+'</summary><div class="class-options">'+others+'</div>'+priority+'</details>';
    }
    return '<div class="class-options">'+buttons+'</div>'+extra;
  }
  function errorsHtml(){return effective('mistakes').map((m,n)=>`<article class="xe-entry" data-entry="mistakes"><div class="xe-entry-bar"><span>Ошибка ${n+1}</span><div class="xe-row-actions"><button type="button" data-delete-error="${n}" aria-label="Удалить ошибку ${n+1}">×</button></div></div>${field('Ошибка',`xe-error-${n}`,m.problem,'Что происходит при неправильном выполнении',true)}${field(icon('check')+'Исправление',`xe-fix-${n}`,m.correction,'Что сделать иначе',true,'xe-fix-input')}</article>`).join('')+`<button type="button" class="xe-soft-button" data-add-error>${icon('plus')}Добавить ошибку</button>`;}
  function featuresHtml(){return effective('features').map((text,n)=>`<article class="xe-entry" data-entry="features"><div class="xe-entry-bar"><span>Особенность ${n+1}</span><div class="xe-row-actions"><button type="button" data-delete-feature="${n}" aria-label="Удалить особенность ${n+1}">×</button></div></div>${field('Полный текст',`xe-feature-${n}`,text,'Одна особенность — одна карточка',true)}</article>`).join('')+`<button type="button" class="xe-soft-button" data-add-feature>${icon('plus')}Добавить особенность</button>`;}
  function musclesHtml(){
    return roles.map(([role,label])=>{const chosen=effective('muscles').map((m,n)=>({...m,index:n})).filter(m=>visibleRole(m)===role);
      const reference=editorOptions.catalog?DATA.atlasMuscles():DATA.refMuscles(editorUser);
      const chips=chosen.map(m=>{
        const names=m.bundles?.length?m.bundles:m.bundle?[m.bundle]:[];
        const hasBundles=reference.find(item=>item.name===m.muscle)?.bundles?.length;
        const tag=hasBundles?`<button type="button" data-edit-bundles="${m.index}" aria-label="Пучки мышцы ${E(m.muscle)}">${E(names.join(' · ')||'Вся мышца')}</button>`:names.length?`<small>${E(names.join(' · '))}</small>`:'';
        return `<div class="xe-role-muscle"><div><span>${E(m.muscle)}</span>${tag}</div><button class="xe-muscle-remove" type="button" data-delete-muscle="${m.index}" aria-label="Убрать ${E(m.muscle)}">×</button></div>`;
      }).join('');
      return `<details class="xe-role-field" data-muscle-role="${role}" open><summary class="xe-role-heading"><b>${label}</b><small>${E(chosen.map(m=>m.muscle).join(' · '))}</small>${icon('down')}</summary><div class="xe-role-selected">${chips}<button type="button" class="cell-plus" data-pick="muscles" data-role="${role}" aria-label="Добавить мышцы · ${label}" aria-expanded="false">${icon('plus')}<span>Добавить мышцы</span></button></div></details>`;
    }).join('');
  }
  function movesHtml(){
    const chips=effective('movement').map((name,index)=>
      `<div class="xe-role-muscle"><span>${E(name)}</span><button type="button" class="xe-muscle-remove" data-delete-move="${index}" aria-label="Убрать ${E(name)}">×</button></div>`).join('');
    return `<div class="xe-role-selected">${chips}<button type="button" class="cell-plus" data-pick="movement" aria-label="Добавить движения" aria-expanded="false">${icon('plus')}<span>Добавить движения</span></button></div>`;
  }
  function addButton(attr,label){return `<button type="button" class="add-control" ${attr}>${icon('plus')}${label}</button>`;}
  function paramsHtml(){
    const rows=draft.parameters.map((p,n)=>{
      const options=p.options.length?p.options:[''];
      const cells=options.map((value,j)=>{
        const remove=options.length>1?`<button type="button" class="parameter-remove" data-delete-param-value="${j}" data-param="${n}" aria-label="Удалить параметр ${j+1}"></button>`:'';
        const cell=`<div class="parameter-cell"><span class="parameter-field" data-text="${E(value||'Параметр')}"><input class="xe-input" data-param-value value="${E(value)}" maxlength="80" placeholder="Параметр" aria-label="Параметр ${j+1}"></span>${remove}</div>`;
        if(j<options.length-1)return cell;
        return `<div class="parameter-last">${cell}<button type="button" class="add-control parameter-plus" data-add-param-value="${n}" aria-label="Добавить параметр"${options.length>=20?' disabled':''}>${icon('plus')}</button></div>`;
      }).join('');
      return `<div class="xe-param-row" data-param-row><div class="parameter-name"><input class="xe-input" data-param-name aria-label="Название варианта выполнения" placeholder="Название" maxlength="80" value="${E(p.name)}"><button type="button" class="parameter-remove" data-delete-param="${n}" aria-label="Удалить вариант выполнения"></button></div>
        <p class="xe-label xe-values-label">Параметры</p><div class="parameter-cells">${cells}</div></div>`;
    }).join('');
    return rows+addButton('data-preset="custom"'+(draft.parameters.length>=12?' disabled':''),'Добавить вариант выполнения');
  }
  // Descriptions use option text as a storage key. Keep the last unambiguous
  // keys while the user clears a field or types through a sibling's name.
  const optionKeys=new WeakMap();
  function collectParameter(row,index){
    const p=draft.parameters[index];
    p.name=row.querySelector('[data-param-name]').value;
    const next=[...row.querySelectorAll('[data-param-value]')].map(input=>input.value);
    const keys=optionKeys.get(p)||p.options.map(v=>v.trim());
    const proposed=next.map((v,j)=>v.trim()||keys[j]||'');
    p.options=next;
    const nonempty=proposed.filter(Boolean);
    if(new Set(nonempty).size!==nonempty.length){optionKeys.set(p,keys);return;}
    const changes=new Map();
    keys.forEach((key,j)=>{if(key&&key!==proposed[j])changes.set(key,proposed[j]);});
    if(changes.size){
      const renamed={};
      for(const [key,description] of Object.entries(draft.variants)){
        const pairs=JSON.parse(key).map(([id,v])=>[id,id===p.id?(changes.get(v)??v):v]);
        renamed[JSON.stringify(pairs)]=description;
      }
      draft.variants=renamed;
      for(const v of context)if(v.id===p.id&&changes.has(v.value))v.value=changes.get(v.value);
      if(changes.has(p.defaultValue))p.defaultValue=changes.get(p.defaultValue);
      contextKey=context.length?keyFor(context):'';
    }
    optionKeys.set(p,proposed);
  }
  function deleteOption(n,j){
    const p=draft.parameters[n];
    if(p.options.length<=1)return;
    const value=optionKeys.get(p)?.[j]??p.options[j].trim();
    const keys=Object.keys(draft.variants).filter(key=>JSON.parse(key).some(pair=>pair[0]===p.id&&pair[1]===value));
    const remove=()=>{
      p.options.splice(j,1);
      optionKeys.get(p)?.splice(j,1);
      if(p.defaultValue===value)delete p.defaultValue;
      keys.forEach(key=>delete draft.variants[key]);
      if(context.some(v=>v.id===p.id&&v.value===value)){
        context=[];contextKey='';render(root.querySelector('.xe-body').scrollTop);
      }else refreshParameters();
      touch();
    };
    if(keys.some(key=>Object.keys(draft.variants[key]).length))confirmRemoval('Удалить параметр?','Отдельное описание для этого параметра тоже будет удалено.',remove);
    else remove();
  }
  function bundleDialog(index,trigger){
    const muscle=effective('muscles')[index];
    const reference=editorOptions.catalog?DATA.atlasMuscles():DATA.refMuscles(editorUser);
    const selected=new Set(muscle.bundles?.length?muscle.bundles:muscle.bundle?[muscle.bundle]:[]);
    const options=[...new Set([...(reference.find(item=>item.name===muscle.muscle)?.bundles||[]),...selected])];
    const panel=inlinePanel(trigger,'Пучки мышцы '+muscle.muscle,'<div class="xe-bundle-options"></div>',true);
    const choices=panel.querySelector('.xe-bundle-options');
    choices.innerHTML=['',...options].map(value=>
      `<button type="button" data-bundle="${E(value)}" aria-pressed="${value?selected.has(value):!selected.size}">${E(value||'Вся мышца')}</button>`).join('');
    choices.onclick=event=>{
      const button=event.target.closest('[data-bundle]');
      if(!button)return;
      const value=button.dataset.bundle;
      if(!value)selected.clear();
      else if(selected.has(value))selected.delete(value);
      else selected.add(value);
      const items=clone(effective('muscles')),names=[...selected];
      items[index]={...items[index],bundles:names,bundle:names.join(' · ')};
      setField('muscles',items);
      trigger.textContent=items[index].bundle||'Вся мышца';
      for(const option of choices.children)option.setAttribute('aria-pressed',option.dataset.bundle?selected.has(option.dataset.bundle):!selected.size);
      touch();
    };
  }

  function editorHeader(){
    const header=document.createElement('header');
    const back=document.createElement('button');back.type='button';back.dataset.close='';back.setAttribute('aria-label','Выйти из редактора');back.innerHTML=icon('back');
    const title=document.createElement('div');title.id='xe-name';title.className='xe-name';title.contentEditable='plaintext-only';title.setAttribute('role','textbox');title.setAttribute('aria-label','Название упражнения');title.dataset.placeholder='Название упражнения';
    const hero=document.createElement('article');hero.className='xd-hero';
    hero.innerHTML='<div class="xd-hero-meta"><span class="header-fields"></span></div>';
    const catalog=!!editorOptions.catalog,meta=hero.firstElementChild;
    meta.querySelector('.header-fields').innerHTML=headerTags(effective('groups'),effective('level'));
    const tabs=libraryTabs(catalog);if(!pendingNew&&!editorOptions.onCreated&&!editorOptions.isCurrent)meta.append(tabs);
    tabs.onclick=e=>{
      const scope=e.target.closest('[data-xd-scope]')?.dataset.xdScope;
      if(!validContext()||pendingNew||!scope||scope===(catalog?'catalog':'mine'))return;
      const nextCatalog=scope==='catalog';
      if(!DATA.libraryExercises(editorUser,nextCatalog).some(ex=>ex.id===draft.id)){
        inlinePanel(tabs,'Источник упражнения','<p>Этой карточки пока нет в выбранной библиотеке.</p>');return;
      }
      const id=draft.id,returnScreen=editorReturn.screen==='exerciseDetail'?editorReturn.returnScreen:editorReturn.screen;
      leaveEditor(()=>{
        dispose();setReferenceLibraryScope(scope);openExerciseDetail(id,returnScreen,{scope});
        if(canEditExerciseLibrary(nextCatalog))open(id,{catalog:nextCatalog});
      });
    };
    if(catalog&&!pendingNew){
      const bookmark=document.createElement('button');bookmark.type='button';bookmark.className='xd-membership';
      const update=()=>{const included=!DATA.isHidden(editorUser,draft.id);bookmark.setAttribute('aria-pressed',included);bookmark.setAttribute('aria-label',included?'Убрать из моих':'Добавить в мои');bookmark.innerHTML=exerciseMembershipIcon(included);};
      bookmark.onclick=()=>{if(!validContext())return;toggleExerciseLibrary(draft.id);update();};update();meta.append(bookmark);
    }
    fillCardHeader(header,{back,title,name:effective('name'),kind:seed?.kind,hero});
    return header;
  }

  function render(scroll=0){
    const opened=root?[...form.querySelectorAll('.exercise-section[open]')].map(el=>el.dataset.kind):[];
    activePanel?.close(false);form?.stopSectionLine?.();form?.stopTextSizing?.();root?.remove();root=document.createElement('div');root.className='xe'+(editorOptions.catalog?' from-catalog':'');root.setAttribute('role','dialog');root.setAttribute('aria-modal','true');root.setAttribute('aria-label',pendingNew?'Добавление упражнения':'Редактирование упражнения');root.innerHTML=`
    <main class="xe-body"><form class="xe-form xd-tree" id="xe-form" novalidate>
      <p class="xe-error" data-name-error hidden>Введите название упражнения.</p>
      ${sectionShell('parameters',{editing:true,open:false,attr:'data-parameters',contextLabel:contextLabel(),content:'<div id="xe-context-options" class="context-reveal" inert><div class="context-clip"><div class="context-choices"></div></div></div><div data-parameter-rows>'+paramsHtml()+'</div><p class="xe-error" data-param-error hidden></p>'})}
      ${section('groups',classificationContent('groups'))}${section('level',classificationContent('level'))}
      <p class="xe-error" data-cat-error hidden>Выберите группу.</p><p class="xe-error" data-level-error hidden>Выберите тип упражнения.</p>
      ${section('movement',movesHtml())}${section('muscles',musclesHtml())}
      ${descriptionOrder.map(kind=>kind==='additional'?sectionShell(kind,{editing:true,open:false,attr:'data-extra',content:field('Материалы · ссылка','xe-media',effective('media'),'Фото, видео, документ или другая ссылка')+field('Дополнительно','xe-tip',effective('tip'),'Любая дополнительная информация',true)+legacyChoices()}):section(kind,descriptionBody(kind))).join('')}
    </form></main><footer class="xe-footer"><div class="xe-footer-inner"><div class="xe-footer-actions"><button class="xe-cancel" type="button" data-discard>Отменить</button><button class="xe-save" type="button" data-save>${icon('check')}<span>${pendingNew?'Добавить':'Сохранить'}</span></button></div></div><p class="xe-error" data-general-error hidden></p></footer>`;
    root.style.setProperty('--cat-color',groupColor(effective('groups')[0]));root.prepend(editorHeader());document.body.append(root);
    if(!pendingNew){const editor=root;ExerciseDetailPage.mountRemoval(seed,editorReturn.screen==='exerciseDetail'?editorReturn.returnScreen:editorReturn.screen,{container:editor,catalog:!!editorOptions.catalog,isCurrent:()=>root===editor&&editor.isConnected&&validContext(),onRemoved:()=>{dirty=false;dispose();}});}
    form=root.querySelector('form');
    updateContextButton();
    const parameterSection=form.querySelector('[data-parameters]');
    const rows=parameterSection.querySelector('[data-parameter-rows]');
    rows.hidden=Boolean(contextKey);
    parameterSection.addEventListener('toggle',()=>{
      if(parameterSection.open||!parameterSection.isConnected)return;
      if(parameterSection.contains(activePanel))activePanel.close(false);
      rows.hidden=Boolean(contextKey);
    });
    form.stopSectionLine=ExerciseDetailPage.trackSectionLine(form);
    for(const kind of opened)form.querySelector('[data-kind="'+kind+'"]').open=true;
    root.querySelector('[data-xd-remove]')?.classList.add('card-action');
    root.querySelector('.xe-body').scrollTop=scroll;touch();
    installTextSizing(form);
    const name=root.querySelector('#xe-name');
    name.onbeforeinput=e=>{if(e.inputType==='insertParagraph'||e.inputType==='insertLineBreak')e.preventDefault();};
    const changed=()=>{if(!validContext()){dispose();return;}collect();touch();if(draft.name)root.querySelector('[data-name-error]').hidden=true;};
    root.addEventListener('click',event=>{if(!validContext()){event.stopImmediatePropagation();dispose();}},true);
    root.addEventListener('input',event=>{
      const input=event.target;
      if(input.matches('[data-param-value]'))input.parentElement.dataset.text=input.value||input.placeholder;
      if(input.matches('[data-param-name],[data-param-value]')&&activePanel?.trigger?.hasAttribute('data-context'))activePanel.close(false,true);
      changed();
    });root.addEventListener('change',event=>{
      const value=event.target.dataset.groupPriority;
      if(value&&validContext()&&contextKey){
        for(const [key,rule] of Object.entries(draft.variants)){
          if(key!==contextKey&&!event.target.checked)continue;
          if(rule.preferredGroups){rule.preferredGroups=rule.preferredGroups.filter(name=>name!==value);if(!rule.preferredGroups.length)delete rule.preferredGroups;}
        }
        if(event.target.checked)(variant().preferredGroups||=[]).push(value);
      }
      changed();
    });
    
    const body=root.querySelector('.xe-body');
    root.onclick=event=>{if(!validContext()){dispose();return;}const button=event.target.closest('button');if(!button)return;
      if(button.hasAttribute('data-link-source')){collect();linkSource(root.querySelector('[data-legacy-source]').value);return;}
      if(button.hasAttribute('data-unlink')){collect();variant().sources=variant().sources.filter(id=>id!==button.dataset.unlink);render(body.scrollTop);touch();return;}
      if(button.hasAttribute('data-class-value')||button.hasAttribute('data-other-group')){
        const row=button.closest('[data-kind]'),kind=row.dataset.kind,other=button.dataset.otherGroup,value=other||button.dataset.classValue;
        if(kind==='groups'){
          const previous=effective(kind);
          const groups=other?(previous.includes(other)?previous.filter(v=>v!==other):[...previous,other]):[value,...previous.slice(1).filter(v=>v!==value)];
          setField(kind,groups);
          if(contextKey&&variant().preferredGroups){variant().preferredGroups=variant().preferredGroups.filter(g=>groups.includes(g));if(!variant().preferredGroups.length)delete variant().preferredGroups;}
          root.style.setProperty('--cat-color',groupColor(groups[0]));refreshKind('movement');
        }else setField(kind,value);
        root.querySelector('.header-fields').innerHTML=headerTags(effective('groups'),effective('level'));
        const placementOpen=row.querySelector('.group-placement')?.open;
        row.querySelector('.xd-content').innerHTML=classificationContent(kind);
        row.querySelector('[data-count]').textContent=count(kind);
        if(placementOpen)row.querySelector('.group-placement').open=true;
        [...row.querySelectorAll(other?'[data-other-group]':'[data-class-value]')].find(b=>(b.dataset.otherGroup||b.dataset.classValue)===value)?.focus({preventScroll:true});
        const key=kind==='level'?'level':'cat';root.querySelector('[data-'+key+'-error]').hidden=true;
        touch();return;
      }
      if(button.hasAttribute('data-pick')){
        collect();
        if(activePanel?.trigger===button)activePanel.close();
        else pickReference(button,button.dataset.role);
      }
      if(button.hasAttribute('data-context')){event.preventDefault();collect();if(activePanel?.trigger===button)activePanel.close();else contextDialog(button);}
      if(button.hasAttribute('data-edit-bundles')){collect();if(activePanel?.trigger===button)activePanel.close();else bundleDialog(Number(button.dataset.editBundles),button);}
      if(button.hasAttribute('data-add-param-value')){
        collect();
        const n=Number(button.dataset.addParamValue);
        draft.parameters[n].options.push('');refreshParameters();
        form.querySelectorAll('[data-param-row]')[n].querySelector('.parameter-last input').focus({preventScroll:true});
        touch();
      }
      if(button.hasAttribute('data-delete-param-value')){collect();deleteOption(Number(button.dataset.param),Number(button.dataset.deleteParamValue));}
      if(button.hasAttribute('data-discard'))discardEditor();
      if(button.hasAttribute('data-close'))leaveEditor();
      if(button.hasAttribute('data-save'))save();

      if(button.hasAttribute('data-add-error'))mutate('mistakes',v=>v.push({problem:'',correction:''}));
      if(button.hasAttribute('data-add-feature'))mutate('features',v=>v.push(''));
      for(const [attr,kind] of [['error','mistakes'],['feature','features'],['muscle','muscles'],['move','movement']])if(button.hasAttribute('data-delete-'+attr))mutate(kind,v=>v.splice(Number(button.dataset['delete'+attr[0].toUpperCase()+attr.slice(1)]),1));
      if(button.hasAttribute('data-preset')){collect();draft.parameters.push({id:crypto.randomUUID(),name:'',options:['']});refreshParameters();form.querySelector('[data-param-row]:last-of-type [data-param-name]')?.focus();touch();}
      if(button.hasAttribute('data-delete-param')){
        collect();
        const n=Number(button.dataset.deleteParam),id=draft.parameters[n].id;
        const keys=Object.keys(draft.variants).filter(key=>JSON.parse(key).some(pair=>pair[0]===id));
        const named=draft.parameters[n].name.trim();
        const title=named?'Удалить вариант «'+named+'»?':'Удалить вариант выполнения?';
        const warning=keys.some(key=>Object.keys(draft.variants[key]).length)?'Его отдельные описания тоже будут удалены.':'';
        confirmRemoval(title,warning,()=>{
          draft.parameters.splice(n,1);
          keys.forEach(key=>delete draft.variants[key]);
          if(context.some(v=>v.id===id)){context=[];contextKey='';render(body.scrollTop);}
          else refreshParameters();
          touch();
        });
      }
    };
    form.onsubmit=event=>{event.preventDefault();save();};root.onkeydown=event=>{if(event.target.closest('dialog[open]'))return;if(event.key==='Tab'){const targets=[...root.querySelectorAll('button,input,textarea,select,summary')].filter(el=>!el.disabled&&el.type!=='hidden'&&el.getClientRects().length&&!el.closest('[inert]'));const first=targets[0],last=targets.at(-1);if(event.shiftKey&&document.activeElement===first){event.preventDefault();last?.focus();}else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first?.focus();}}if(event.key==='Escape'&&!document.querySelector('dialog[open]')){event.preventDefault();if(activePanel)activePanel.close();else leaveEditor();}};
  }
  function collect(){
    if(!form)return;const value=id=>root.querySelector('#'+id)?.value||'';
    const name=root.querySelector('#xe-name').innerText.replace(/\s*\n+\s*/g,' ').trim();
    if(name!==effective('name'))setField('name',name);
    if(pendingNew)draft.format='strength';
    for(const [key,id] of [['media','xe-media'],['tip','xe-tip']])if(value(id)!==effective(key))setField(key,value(id));
    form.querySelectorAll('[data-param-row]').forEach(collectParameter);
    const fields={technique:value('xe-technique'),restrictions:value('xe-restrictions'),
      mistakes:[...form.querySelectorAll('[data-entry="mistakes"]')].map((_,i)=>({problem:value('xe-error-'+i),correction:value('xe-fix-'+i)})),
      features:[...form.querySelectorAll('[data-entry="features"]')].map((_,i)=>value('xe-feature-'+i))};
    for(const [kind,next] of Object.entries(fields)){
      if(JSON.stringify(effective(kind))!==JSON.stringify(next))setField(kind,next);
      const label=form.querySelector('[data-count="'+kind+'"]');if(label)label.textContent=count(kind);
    }
    context.forEach(v=>{v.name=draft.parameters.find(p=>p.id===v.id)?.name||v.name;});
    updateContextButton();

  }
  function contextLabel(){return context.length?context.map(v=>v.name+' · '+v.value).join(' / '):'Базовое выполнение';}
  function updateContextButton(){
    const button=form.querySelector('[data-context]'),label=contextLabel();
    button.firstElementChild.textContent=label;
    button.setAttribute('aria-label','Выбрать выполнение: '+label);
    button.disabled=!contextKey&&!draft.parameters.some(p=>p.name.trim()&&p.options.some((_,j)=>selectableOption(p,j)));
  }
  function refreshParameters(){
    if(activePanel?.trigger?.hasAttribute('data-context'))activePanel.close(false,true);
    updateContextButton();
    root.querySelector('[data-parameter-rows]').innerHTML=paramsHtml();
    root.querySelector('[data-param-error]').hidden=true;
  }
  function descriptionBody(kind){
    if(kind==='technique')return `<div class="xe-field"><textarea class="xe-input" id="xe-technique" rows="1" aria-label="Техника выполнения" placeholder="Каждый шаг с новой строки">${E(effective(kind))}</textarea></div>`;
    if(kind==='restrictions')return field('Ограничения','xe-restrictions',effective(kind),'Укажите ограничения, если они есть',true);
    return kind==='features'?featuresHtml():errorsHtml();
  }
  function refreshKind(kind,keepPanel=false){
    const el=root.querySelector('[data-kind="'+kind+'"]');
    const content=kind==='movement'?movesHtml():kind==='muscles'?musclesHtml():descriptionBody(kind);
    const closed=[...el.querySelectorAll('[data-muscle-role]:not([open])')].map(n=>n.dataset.muscleRole);
    if(!keepPanel&&activePanel&&el.contains(activePanel))activePanel.close(false);
    el.querySelector('.xd-content').innerHTML=content;
    el.querySelector('[data-count]').textContent=count(kind);
    closed.forEach(role=>{form.querySelector('[data-muscle-role="'+role+'"]').open=false;});
  }
  function mutate(kind,fn){collect();const items=clone(effective(kind));fn(items);setField(kind,items);refreshKind(kind);touch();}
  let activePanel=null;
  function inlinePanel(trigger,title,html,fold=false){
    if(!trigger?.closest||!root.contains(trigger))trigger=root.querySelector('[data-save]');
    if(activePanel)activePanel.close(false);
    const panel=document.createElement('section');panel.className='inline-panel';panel.setAttribute('aria-label',title);
    if(fold)panel.classList.add('bundle-panel');
    panel.innerHTML=fold?html+'<button type="button" class="aw-param-fold aw-chevron" data-panel-close aria-label="Свернуть пучки">'+icon('down')+'</button>':`<div class="inline-panel-head"><strong>${E(title)}</strong><button type="button" data-panel-close aria-label="Свернуть">×</button></div>${html}`;
    const host=trigger.closest('.xe-role-field,.xe-role-muscle,.xe-param-row,.xd-content,.xe-footer,.card-header')||root.querySelector('form');
    host.append(panel);
    activePanel=panel;panel.trigger=trigger;trigger.setAttribute('aria-expanded','true');
    panel.close=(focus=true)=>{panel.remove();panel.trigger.setAttribute('aria-expanded','false');if(activePanel===panel)activePanel=null;if(focus&&panel.trigger.isConnected)panel.trigger.focus({preventScroll:true});};
    panel.querySelector('[data-panel-close]').onclick=()=>panel.close();
    panel.onkeydown=e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();panel.close();}};
    return panel;
  }
  function confirmRemoval(title,text,remove){
    const editor=root;
    const dialog=ExerciseDetailPage.decisionDialog(editor,title,
      '<button type="button" data-cancel>Отмена</button><button type="button" class="btn-chip danger" data-remove-confirm>Удалить</button>',
      text?'<p>'+E(text)+'</p>':'');
    dialog.querySelector('[data-cancel]').onclick=()=>dialog.close();
    dialog.querySelector('[data-remove-confirm]').onclick=()=>{
      dialog.close();
      if(root===editor&&validContext())remove();
    };
  }
  function pickReference(trigger,role){
    const kind=trigger.dataset.pick,movements=kind==='movement';
    const all=movements?(editorOptions.catalog?DATA.atlasMovements():DATA.refMovements(editorUser))
      :(editorOptions.catalog?DATA.atlasMuscles():DATA.refMuscles(editorUser));
    const panel=inlinePanel(trigger,movements?'Движения':roles.find(([id])=>id===role)[1],
      '<div class="muscle-filters"></div><div class="option-grid muscle-choices"></div><p class="xe-note" data-empty hidden>Ничего не найдено</p>');
    let group=effective('groups').find(name=>all.some(item=>item.group===name))||'';
    const filters=panel.querySelector('.muscle-filters'),choices=panel.querySelector('.muscle-choices');
    filters.innerHTML=['',...new Set(all.map(m=>m.group).filter(Boolean))].map(g=>`<button type="button" data-filter="${E(g)}" aria-pressed="${group===g}">${E(g||'Все')}</button>`).join('');
    function centerFilter(button){
      const offset=button.getBoundingClientRect().left-filters.getBoundingClientRect().left;
      filters.scrollLeft+=offset+(button.offsetWidth-filters.clientWidth)/2;
    }
    function draw(){
      const current=effective(kind);
      for(const filter of filters.children)filter.setAttribute('aria-pressed',filter.dataset.filter===group);
      const list=all.filter(m=>!group||m.group===group);
      choices.innerHTML=list.map(m=>{
        const existing=movements?current.includes(m.name):current.find(item=>item.muscle===m.name);
        const unavailable=!movements&&existing&&visibleRole(existing)!==role;
        return `<button type="button" data-choice="${E(m.name)}" aria-pressed="${!!existing&&!unavailable}" ${unavailable?'disabled':''}>${E(m.name)}${unavailable?`<small>${E(roles.find(([id])=>id===visibleRole(existing))?.[1]||'')}</small>`:''}</button>`;
      }).join('');
      panel.querySelector('[data-empty]').hidden=!!list.length;
    }
    filters.onclick=e=>{const b=e.target.closest('[data-filter]');if(b){group=b.dataset.filter;draw();centerFilter(b);}};
    choices.onclick=e=>{
      const b=e.target.closest('[data-choice]');if(!b||b.disabled)return;
      const name=b.dataset.choice,current=effective(kind);
      const next=b.getAttribute('aria-pressed')==='true'
        ?current.filter(item=>(movements?item:item.muscle)!==name)
        :[...current,movements?name:{muscle:name,role,bundle:'',bundles:[]}];
      setField(kind,next);touch();
      const filterOffset=filters.scrollLeft;
      refreshKind(kind,true);
      const nextTrigger=form.querySelector(movements?'[data-pick="movement"]':'[data-pick="muscles"][data-role="'+role+'"]');
      nextTrigger.closest('.xe-role-field,.xd-content').append(panel);
      nextTrigger.setAttribute('aria-expanded','true');panel.trigger=nextTrigger;
      filters.scrollLeft=filterOffset;
      draw();[...choices.children].find(option=>option.dataset.choice===name)?.focus({preventScroll:true});
    };
    draw();centerFilter(filters.querySelector('[aria-pressed="true"]'));
  }
  function validateParameters(){const values=draft.parameters;if(values.some(p=>!p.name.trim()||!p.options.length||p.options.some(value=>!value.trim())))return 'Укажите название варианта выполнения и заполните его параметры.';if(new Set(values.map(p=>p.name.trim().toLowerCase())).size!==values.length)return 'Названия вариантов выполнения должны быть разными.';if(values.length>12||values.some(p=>p.options.length>20||p.name.length>80||p.options.some(o=>o.length>80)))return 'До 12 параметров; до 20 вариантов длиной не более 80 символов.';if(values.some(p=>new Set(p.options.map(value=>value.trim().toLowerCase())).size!==p.options.length))return 'Параметры одного варианта не должны повторяться.';return '';}
  function selectableOption(p,j){
    const value=p.options[j].trim(),keys=optionKeys.get(p);
    return value&&(!keys||keys[j]===value);
  }
  function contextDialog(trigger){
    activePanel?.close(false);
    const section=trigger.closest('[data-parameters]'),panel=section.querySelector('.context-reveal');
    const d=panel.querySelector('.context-choices');
    const groups=draft.parameters.map((p,i)=>({p,i})).filter(({p})=>p.name.trim()&&p.options.some((_,j)=>selectableOption(p,j)));
    function fieldsets(combination){
      return groups.map(({p,i})=>{
        const buttons=p.options.map((v,j)=>{
          if(!selectableOption(p,j))return '';
          const selected=(combination||context.length===1)&&context.some(c=>c.id===p.id&&c.value.trim()===v.trim());
          const attrs=combination?`data-combo="${i}" data-opt="${j}"`:`data-quick-param="${i}" data-option="${j}"`;
          return `<button type="button" ${attrs} aria-pressed="${selected}">${E(v)}</button>`;
        }).join('');
        return `<fieldset><legend>${E(p.name)}</legend><div class="execution-options">${buttons}</div></fieldset>`;
      }).join('');
    }
    const combinations=groups.length>1?`<details class="context-combination"${context.length>1?' open':''}><summary>Сочетание параметров${icon('down')}</summary>${fieldsets(true)}<button type="button" data-combo-apply>Выбрать сочетание</button></details>`:'';
    d.innerHTML=`<button type="button" data-base aria-pressed="${!contextKey}">Базовое выполнение</button>${fieldsets(false)}${combinations}`;
    const rows=section.querySelector('[data-parameter-rows]');
    rows.hidden=false;
    section.open=true;
    panel.inert=false;
    trigger.setAttribute('aria-expanded','true');
    panel.trigger=trigger;
    activePanel=panel;
    panel.close=(focus=true,keepRows=false)=>{
      rows.hidden=Boolean(contextKey)&&!keepRows;
      panel.inert=true;
      trigger.setAttribute('aria-expanded','false');
      if(activePanel===panel)activePanel=null;
      if(focus)trigger.focus({preventScroll:true});
    };
    function apply(pairs){
      const body=root.querySelector('.xe-body'),previous=body.scrollTop;
      const next=executionSnapshot(draft.parameters,pairs.map(p=>({...p,value:p.value.trim()}))).executionValues;
      if(next.length!==pairs.length)return;
      context=next;
      contextKey=context.length?keyFor(context):'';render(previous);
      root.querySelector('[data-context]').focus({preventScroll:true});
    }
    d.querySelector('[data-base]').onclick=()=>apply([]);
    d.querySelectorAll('[data-quick-param]').forEach(button=>button.onclick=()=>{
      const p=draft.parameters[Number(button.dataset.quickParam)];apply([{id:p.id,value:p.options[Number(button.dataset.option)]}]);
    });
    const combo=d.querySelector('[data-combo-apply]');
    if(combo){
      d.querySelector('.context-combination').addEventListener('click',event=>{
        const option=event.target.closest('[data-combo]');if(!option)return;
        const select=option.getAttribute('aria-pressed')!=='true';
        for(const sibling of option.parentElement.children)sibling.setAttribute('aria-pressed',String(select&&sibling===option));
      });
      combo.onclick=()=>apply([...d.querySelectorAll('[data-combo][aria-pressed=true]')].map(option=>{
        const p=draft.parameters[Number(option.dataset.combo)];return {id:p.id,value:p.options[Number(option.dataset.opt)]};
      }));
    }
  }
  function validate(){collect();
    if(contextKey&&(!draft.name.trim()||!draft.cat.trim()||!draft.level.trim())){
      const error=root.querySelector('[data-general-error]');
      error.textContent='Для сохранения заполните название, группу и тип в базовом выполнении.';
      error.hidden=false;return false;
    }
    let first=null;for(const [key,element] of [['name',root.querySelector('#xe-name')],['cat',form.querySelector('[data-kind=groups]>summary')],['level',form.querySelector('[data-kind=level]>summary')]]){
      const invalid=!(key==='name'?effective('name'):draft[key]).trim();element.classList.toggle('xe-invalid',invalid);root.querySelector('[data-'+key+'-error]').hidden=!invalid;
      if(invalid&&!first)first=element;
    }if(first){first.focus();first.scrollIntoView({block:'center'});return false;}
    const parameterError=validateParameters();if(parameterError){const block=root.querySelector('[data-parameters]');block.open=true;block.querySelector('[data-parameter-rows]').hidden=false;const error=root.querySelector('[data-param-error]');error.hidden=false;error.textContent=parameterError;block.scrollIntoView({block:'center'});return false;}
    const general=root.querySelector('[data-general-error]');general.hidden=true;
    if(effective('name').length>180||Object.values(draft.variants).some(rule=>rule.name?.length>180)){const error=root.querySelector('[data-name-error]');error.textContent='До 180 символов в названии.';error.hidden=false;root.querySelector('#xe-name').focus();return false;}
    if(Object.values(draft.variants).some(rule=>Array.isArray(rule.groups)&&!rule.groups.length)){general.textContent='Выберите группу выполнения или уберите отличие от базовой группы.';general.hidden=false;return false;}
    const conflict=ExerciseDescriptions.conflictingCombination(draft.variants,draft.parameters);
    if(conflict){
      context=conflict.values;contextKey=keyFor(context);
      render(root.querySelector('.xe-body').scrollTop);
      const kind=['media','tip'].includes(conflict.kind)?'additional':conflict.kind;
      const error=root.querySelector('[data-general-error]'),section=root.querySelector('[data-kind="'+kind+'"]');
      error.textContent='Уточните раздел «'+titles[conflict.kind]+'» для сочетания '+context.map(v=>v.value).join(' · ')+'.';
      error.hidden=false;if(section){section.open=true;section.scrollIntoView({block:'center'});}return false;
    }
    // Complete pairs only: blank placeholder cards do not leak into the detail page.
    for(const description of [draft.base,...Object.values(draft.variants)])if(description.mistakes?.some(m=>!m.problem.trim()&&m.correction.trim())){general.textContent='Заполните текст ошибки, к которой добавлено исправление.';general.hidden=false;root.querySelector('[data-kind="mistakes"]').open=true;return false;}
    return true;
  }
  function toExercise(){
    const ex=clone(draft.original),a=ex.atlas||={};ex.id=draft.id;ex.name=draft.name.trim();ex.cat=draft.cat;ex.type=draft.format;ex.media=draft.extra.media.trim();ex.tip=draft.extra.tip;
    a.level=({'Глобальное':'global','Региональное':'regional','Локальное':'local'})[draft.level]||draft.level;a.executionParameters=normalizeExecutionParameters(draft.parameters);a.executionDescriptions={...a.executionDescriptions,version:1,variants:JSON.parse(serialized(draft)).variants};
    a.categories=clone(draft.base.movement);for(const role of ['target','synergist','stabilizer'])a[role]=draft.base.muscles.filter(m=>m.role===role).map(({role,...m})=>({...clone(m),bundles:clone(m.bundles||[]),bundle:m.bundles?.length?m.bundles.join(' · '):m.bundle||''}));
    a.technique=draft.base.technique.trim();ex.steps=a.technique.split('\n').map(s=>s.trim()).filter(Boolean);a.mistakeDetails=draft.base.mistakes.filter(m=>m.problem.trim()).map(m=>({problem:m.problem.trim(),correction:m.correction.trim()}));a.mistakes=a.mistakeDetails.map(m=>m.problem+(m.correction?' Исправление: '+m.correction:''));
    a.features=draft.base.features.map(t=>t.trim()).filter(Boolean);a.differences=a.features[0]||'';a.extra=a.features.slice(1).join('\n\n');a.contraindications=draft.base.restrictions;a.equipment=draft.extra.equipment;a.referenceUrl=draft.extra.reference;return ex;
  }
  function dispose(){
    activePanel?.close(false);form?.stopSectionLine?.();form?.stopTextSizing?.();root?.remove();root=null;form=null;document.querySelectorAll('.xe-dialog,.xe-preview-ribbon').forEach(el=>el.remove());
  }
  async function save(afterSave){
    if(!validContext()||!validate())return;const editor=root,button=editor.querySelector('[data-save]');if(button.disabled)return;const ex=toExercise();button.disabled=true;editor.inert=true;
    const payload={name:ex.name,type:ex.type,cat:ex.cat,media:ex.media,tip:ex.tip,atlas:ex.atlas};
    try{
      let id=draft.id;
      if(editorOptions.catalog){
        if(pendingNew)id='ae_'+crypto.randomUUID();
        await saveSharedExercises([{id,patch:payload,create:pendingNew}]);
      }else if(pendingNew){id=DATA.addExercise(editorUser,payload).id;SyncQueue.push('exercise:create',{id,name:ex.name});}
      else{if(!DATA.updateOwnExercise(editorUser,id,payload))throw Error('Упражнение больше недоступно');SyncQueue.push('exercise:update',{id});}
      if(root!==editor)return;
      if(!validContext()){dispose();return;}
      _executionDrafts.set(executionDraftKey(editorUser,id),executionSnapshot(ex.atlas.executionParameters,context));
      const wasNew=pendingNew,onCreated=editorOptions.onCreated;dirty=false;dispose();showToast(wasNew?'Упражнение добавлено':'Упражнение обновлено');
      if(wasNew&&onCreated){onCreated(id);return;}
      renderExercisesList(exercisesSearch.value);
      if(afterSave){afterSave();return;}
      if(editorReturn.screen==='exerciseDetail'||wasNew)openExerciseDetail(id,editorReturn.screen==='exerciseDetail'?editorReturn.returnScreen:editorReturn.screen==='exerciseReference'?'exerciseReference':'exercises',{scope:editorOptions.catalog?'catalog':'mine'});
      else if(editorReturn.screen==='exerciseReference')renderExerciseReference();
    }catch(error){if(root===editor){const message=root.querySelector('[data-general-error]');message.textContent='Ошибка сохранения: '+error.message;message.hidden=false;}}finally{editor.inert=false;button.disabled=false;}
  }
  function discardEditor(){
    const {screen,exerciseId,returnScreen,scope,snapshot}=editorReturn;
    dispose();
    if(screen==='exerciseDetail'&&exerciseId)openExerciseDetail(exerciseId,returnScreen,{scope,executionSnapshot:snapshot});
  }
  function leaveEditor(destination){
    const leave=destination||discardEditor;
    collect();touch();
    if(!dirty){leave();return;}
    const dialog=ExerciseDetailPage.decisionDialog(root,'Сохранить изменения?',
      '<button type="button" data-leave>Выйти без сохранения</button><button type="button" data-commit>Сохранить</button>');
    dialog.querySelector('[data-leave]').onclick=()=>{dialog.close();leave();};
    dialog.querySelector('[data-commit]').onclick=()=>{dialog.close();save(destination);};
  }
  function open(exerciseId,options={}){
    if(!canEditExerciseLibrary(options.catalog))return;
    const user=DATA.getCurrentUser(),source=DATA.libraryExercises(user,options.catalog),ex=exerciseId?source.find(e=>e.id===exerciseId):null;if(exerciseId&&!ex)return;
    dispose();editorOptions={...options};editorOwner=Auth.userId();editorUser=user;
    const active=Object.entries(SCREENS).find(([,element])=>element.classList.contains('active'))?.[0]||'exercises';
    editorReturn={screen:active,exerciseId:_detailExerciseId,returnScreen:_exdReturnScreen,scope:_exdCatalog?'catalog':'mine'};
    const shown=ex&&active==='exerciseDetail'&&ExerciseDetailPage.currentExecution(ex.id,!!options.catalog,user);
    editorReturn.snapshot=shown||null;
    seed=ex;pendingNew=!ex;
    const selection=ex&&(shown||executionForExercise(user,ex));
    const chosen=selection?.executionValues.length?selection.executionValues:selection?ExerciseDescriptions.effectiveValues(selection):[];
    context=executionSnapshot(ex?.atlas?.executionParameters,chosen).executionValues;
    contextKey=context.length?keyFor(context):'';draft=ex?fromExercise(ex):newDraft();if(!ex)draft.cat=options.cat||'';
    baseline=serialized(draft);dirty=false;render();
    const detail=$('screen-exercise-detail'),reader=$('exd-body');
    if(active==='exerciseDetail')for(const row of detail.querySelectorAll('.exercise-section[open],section.exercise-section')){
      const matching=root.querySelector('[data-kind="'+row.dataset.sectionKind+'"]');if(matching)matching.open=true;
    }
    if(active==='exerciseDetail'&&reader.scrollTop>0){
      const edge=reader.getBoundingClientRect().top;
      const visible=[...reader.querySelectorAll('.exercise-section')].find(el=>el.getBoundingClientRect().bottom>edge+12);
      const match=visible&&root.querySelector('[data-kind="'+visible.dataset.sectionKind+'"]');
      if(match){const body=root.querySelector('.xe-body');body.scrollTop+=match.getBoundingClientRect().top-body.getBoundingClientRect().top-Math.max(0,visible.getBoundingClientRect().top-edge);}
    }
    if(options.focus==='parameters')root.querySelector('[data-parameters]').open=true;
  }
  window.addEventListener("train-auth-context-changed",dispose);
  window.ExerciseEditor={open,dispose};
})();
