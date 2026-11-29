(() => {
  'use strict';
  const $ = selector => document.querySelector(selector);
  const skinIds = ['light','amber','olive','bronze','brown','black'];
  const skinNames = ['Светлый','Тёплый','Оливковый','Бронзовый','Смуглый','Тёмный'];
  const telegram = window.Telegram?.WebApp;
  const arena = $('.adventure'), battlefield = $('.battlefield'), dialog = $('#game-dialog');
  const dialogPausesBattle=()=>dialog.open&&dialog.dataset.mode!=='hero';
  const autoButton = $('#auto-button'), resultPanel = $('#battle-result'), sceneFade = $('#scene-fade');
  const motionPreference = window.matchMedia('(prefers-reduced-motion: reduce)');
  let character = null, auto = true, wallet = 0;
  try {
    const saved = JSON.parse(localStorage.getItem('ember.character.v1'));
    if (saved?.version === 1 && skinIds.includes(saved.skin)) character = saved;
    auto = localStorage.getItem('ember.combat.auto.v1') !== 'off';
  } catch {}
  const demoParam=new URLSearchParams(window.location.search).get('archerDemo');
  const archerDemo=['all','solo','carry','revive'].includes(demoParam)?demoParam:null;
  const bastionIcePreview=!archerDemo&&new URLSearchParams(window.location.search).get('bastionIceTest')==='1';
  // Demo characters and their equipment/progression never write to the real save.
  const demoRecords=new Map();
  const demoStorage={getItem:key=>demoRecords.get(key)??null,setItem:(key,value)=>demoRecords.set(key,String(value))};
  let progressionStorage = null;
  try { progressionStorage = localStorage; } catch {}
  if (new URLSearchParams(window.location.search).get('battle') === 'test') auto = true;
  if(archerDemo){
    const savedArcher=character?.weapon==='bow';
    character={version:1,skin:character?.skin||'light',name:'Лучник · демо',level:25,weapon:'bow',outfit:'wanderer',outfitColor:savedArcher?character.outfitColor||'forest':'forest'};
    progressionStorage=demoStorage;auto=true;
    const archerLevels=Object.fromEntries(window.EmberProgression.archerCatalog.map(item=>[item.id,item.maxLevel]));
    demoStorage.setItem(window.EmberProgression.storageKey,JSON.stringify({version:1,gold:0,levels:{},archerLevels}));
    let equipmentSave={version:1,byClass:{bow:{}}};
    try{if(savedArcher){const saved=JSON.parse(localStorage.getItem('ember.equipment.v1'));if(saved?.version===1)equipmentSave=saved;const colors=localStorage.getItem('ember.equipment.colors.v1');if(colors)demoStorage.setItem('ember.equipment.colors.v1',colors);}}catch{}
    equipmentSave.byClass??={};equipmentSave.byClass.bow={...equipmentSave.byClass.bow,companion:archerDemo==='solo'?'none':'wolf'};
    demoStorage.setItem('ember.equipment.v1',JSON.stringify(equipmentSave));
  }
  if(bastionIcePreview){
    const savedWarrior=character?.weapon==='sword';
    character={version:1,skin:character?.skin||'light',name:'Воин · тест льда',level:25,weapon:'sword',outfit:'militia',outfitColor:savedWarrior?character.outfitColor||'sand':'sand'};
    progressionStorage=demoStorage;auto=true;
    demoStorage.setItem(window.EmberProgression.storageKey,JSON.stringify({version:1,gold:0,levels:{power:5,vitality:5,tempo:0,shieldBash:3,strongShield:3,bastion:5}}));
  }
  const loadouts = window.EmberLoadouts;
  const arrowSprite = 'assets/projectiles/arrow.png';
  const archerArrowSprite='assets/projectiles/archer-arrow-sprites-v1.png';
  const archerArrowRows=['piercing','poison','explosive','barbed'];
  let archerArrowAtlas=null;
  // The 13-frame LPC bow releases at frame 9. Flight ends at the original
  // engine hit time, so damage and combat cooldowns remain unchanged.
  const arrowReleaseFrame=9,arrowPoseFrames=13,arrowFlightDuration=.28;
  const loadout = loadouts?.selection(character) || null;
  const starterWeapon = loadout ? loadouts.weapon(loadout.weapon) : null;
  const starterOutfit = loadout ? loadouts.outfit(loadout.weapon,loadout.outfit) : null;
  // Opt-in visual QA: no saved ranks or rewards are modified.
  const wolfPreviewMode=archerDemo==='carry'?'1':archerDemo==='revive'?'revive':new URLSearchParams(window.location.search).get('wolfTest');
  const wolfRevivePreview=starterWeapon?.id==='bow'&&(wolfPreviewMode==='revive'||window.location.pathname?.endsWith('/wolf-revive.html'));
  const reducedMotion=(wolfRevivePreview||archerDemo||bastionIcePreview)?{matches:false}:motionPreference;
  const wolfDeathPreview=starterWeapon?.id==='bow'&&(wolfPreviewMode==='1'||wolfRevivePreview);
  const combatStats=()=>{
    const stats=progression.getStats();
    if(bastionIcePreview)return {...stats,heroDamage:500,heroMaxHp:100000,warrior_bastion:5};
    if(archerDemo&&!wolfDeathPreview)return {...stats,heroDamage:2,heroMaxHp:10000,companionMaxHp:24,dodgeSeed:42};
    if(!wolfDeathPreview)return stats;
    return {...Object.fromEntries(Object.keys(stats).map(key=>[key,key.startsWith('archer_')?0:stats[key]])),
      heroDamage:wolfRevivePreview?1:20,heroAttackSpeed:1,heroMaxHp:10000,companionMaxHp:1,
      ...(wolfRevivePreview?{wolfRevivePreview:true}:{})};
  };
  if(wolfDeathPreview)auto=true;
  const mageTalentHUD=starterWeapon?.id==='wand';
  // Mage has no manual autoplay toggle in the HUD; ignore a legacy off preference.
  if(mageTalentHUD)auto=true;
  $('#legacy-battle-abilities').hidden=mageTalentHUD;
  $('#battle-talents').hidden=!mageTalentHUD;
  const hudTalentCatalog=window.EmberProgression.talentCatalog||[];
  let hudTalentKey=null;
  function renderBattleTalents(state){
    if(!mageTalentHUD)return;
    const ids=state.activeTalents||[],key=ids.join('|');
    if(key===hudTalentKey)return;hudTalentKey=key;
    for(let i=0;i<3;i++){
      const slot=$('#battle-talent-slot-'+i),icon=$('#battle-talent-icon-'+i),talent=hudTalentCatalog.find(t=>t.id===ids[i]);
      slot.dataset.empty=String(!talent);slot.dataset.talent=talent?.id||'';slot.dataset.branch=talent?String(talent.branch):'';
      slot.setAttribute('aria-label',talent?.name||'Свободный слот');slot.setAttribute('title',talent?.name||'Свободный слот');
      icon.setAttribute('href','#'+(talent?.icon||'mage-mana'));
    }
  }
  // Every Mage casts both elements, even with an old saved magic value.
  const heroMagic = starterWeapon?.id==='wand'?'both':null;
  // Do not apply Warrior upgrades to Mage spells. Gold stays shared in one
  // atomic progression record; only the selected class's ranks affect combat.
  const progression = window.EmberProgression.createStore({storage:progressionStorage,classId:starterWeapon?.id||'sword',heroLevel:character?.level});
  wallet = progression.getState().gold;
  const equipment = window.EmberEquipment?.createStore({classId:starterWeapon?.id||'sword',...((archerDemo||bastionIcePreview)?{storage:demoStorage}:{})});
  const dyeEngine=window.EmberEquipmentDye?.create({canvasFactory:()=>document.createElement('canvas')});
  const equipmentArt = starterWeapon?.id==='sword' && equipment?.enabled
    ? window.EmberEquipmentArt?.create({loadImage,dye:dyeEngine,outfitColor:loadout?.outfitColor||'sand'}) : null;
  const ranged = starterWeapon && starterWeapon.projectile !== 'melee';
  const skin = character?.skin || 'light';
  const swordEquipment = starterWeapon?.id==='sword' && equipment?.enabled && loadout && window.EmberSwordEquipment
    ? window.EmberSwordEquipment.create({skin,color:loadout.outfitColor,loadImage,
      standardPath:pose=>loadouts.path(loadout,skin,pose)}) : null;
  const classEquipment = ['bow','wand'].includes(starterWeapon?.id) && equipment?.enabled && loadout && window.EmberClassEquipment
    ? window.EmberClassEquipment.create({classId:starterWeapon.id,skin,color:loadout.outfitColor,
      loadImage,standardPath:pose=>loadouts.path(loadout,skin,pose),
      canvasFactory:()=>document.createElement('canvas'),dye:dyeEngine}) : null;
  const dodgeTiming=window.EmberCombat.archerDodge,dodgeArt=window.EmberArcherDodge;
  let loadedClassSprites = null;
  function applyClassSprites(images){
    if(!images||!actors.hero.images.walk)return;
    const sets=actors.hero.images;
    for(const [kind,pose] of [['idle','walk'],['walk','walk'],['attack','attack']]){
      if(sets[kind])sets[kind].image=images[pose];
    }
    if(starterWeapon?.id==='bow'){sets.dodge=dodgeArt.build(images.attack);sets.skills=dodgeArt.buildSkills(images.attack);}
    actors.hero.lastKey=null;
  }
  let loadedSwordSprites = null;
  function applySwordSprites(images){
    if(!images||!actors.hero.images.walk)return;
    const sets=actors.hero.images;
    for(const [kind,pose] of [['idle','walk'],['walk','walk'],['attack','attack'],['block','block']]){
      if(sets[kind])sets[kind].image=images[pose];
    }
    for(const variant of ['slash','halfslash','backslash']){
      if(sets.attacks?.[variant])sets.attacks[variant].image=images[variant==='slash'?'attack':variant];
    }
    actors.hero.lastKey=null;
  }
  const name = typeof character?.name === 'string' && character.name.trim() ? character.name.slice(0,24) : 'Странник';
  const level = Number.isInteger(character?.level) ? Math.max(1,Math.min(99,character.level)) : 1;
  $('#player-name').textContent = name;
  $('.fighter-name').textContent = name;
  $('#level-badge').textContent = starterWeapon?.id==='wand'?progression.getTalents().level:level;
  const dragonBoss=Boolean(window.EmberDragon);
  const battle = window.EmberCombat.createBattle({heroName:name,heroProjectile:starterWeapon?.projectile,heroWeapon:starterWeapon?.id,heroMagic,
    dragonBossEnabled:dragonBoss,skeletonSwordsEnabled:true,bastionIcePreview,
    companionEnabled:equipment?.classId==='bow'&&equipment.getState().companion==='wolf',
    ...combatStats(),heroTalents:starterWeapon?.id==='wand'?progression.getTalents().equipped:[]});
  battle.pause();
  let ready = false, assetError = false, assetLoadVersion=0, lastFrameTime = null, restartRemaining = null, resultSummary = '';
  const paidDeaths = new Set();
  let creditedRunGold = 0;
  // The WebApp opts into the mixed wave; old standalone engine fixtures remain supported.
  const mixedWave=battle.getState().totalEnemies>(dragonBoss?5:4);
  const enemyDefinitions = {
    archer1:{type:'archer',spawn:.62,label:'Лучник',defaultLane:2},
    archer2:{type:'archer',spawn:.61,label:'Лучник I',defaultLane:1},
    archer3:{type:'archer',spawn:.80,label:'Лучник II',defaultLane:5},
    ...(mixedWave?{skeletonSword1:{type:'swordsman',spawn:.51,label:'Мечник I',defaultLane:2},skeletonSword2:{type:'swordsman',spawn:.60,label:'Мечник II',defaultLane:4}}:{}),
    orc:{type:'orc',spawn:.65,label:'Орк',defaultLane:4},
    ...(dragonBoss?{dragon:{type:'dragon',spawn:.76,label:'Красный дракон',defaultLane:3}}:{})
  };
  const actors = {};
  let dragonSprites=null;
  for (const id of ['hero',...Object.keys(enemyDefinitions)]) {
    const element = document.querySelector(`[data-fighter="${id}"]`);
    actors[id] = {element, canvas:element.querySelector('canvas'), bar:element.querySelector('.healthbar'), images:{}, animation:null, hitAt:-10, blockAt:-10, lastKey:null,statusCanvas:null,statusKey:null,frozenPose:null,poseAnimation:null,poseAge:100,defaultLane:3,...enemyDefinitions[id],depth:enemyDefinitions[id]?.defaultLane||3,x:null,distance:0,direction:1,moving:false};
  }
  // The Archer's equipped wolf is an independent melee attacker. Its bite
  // reaches the engine at the source animation's impact frame.
  const companion=window.EmberCompanion?.create({
    element:$('#companion-wolf'),store:equipment,loadImage,canvasFactory:()=>document.createElement('canvas')
  });
  const effects = [];
  const cuedArrows=new Map();
  const spellImages = {};
  let dragonFlameImage=null;
  const pendingIceImpacts = new Map();
  let statusImage = null;
  const mageSkillRows=['thermal','steam','chaos','absorption','rebirth','echo','overload','archmage'];
  const mageEffectTile=64;
  const mageEffects={};let sphereCanvas=null,sphereHitAt=-Infinity,sphereDrawKey=null;
  const sphereTile=128,sphereBreakDuration=.56;
  let laneStep = 0;
  arena.dataset.lanes='5';battlefield.dataset.lanes='5';
  let heroX = null, fieldWidth = null, moving = false, heroMoving = false, archerRetreatOffset=0,archerRetreatMotion=null,archerEvadeAt=-10;
  // The engine clock deliberately freezes for the 2.5s wave entrance.
  // Wolf sprite frames need their own pause-aware visual clock, otherwise
  // its x-coordinate moves while the legs stay on one static frame.
  let walkDistance = 0, walkDirection = 3, activeTime = 0, companionTime = 0;
  let companionDeathAt = null, companionHitAt = -10;
  let carryAtlas=null,carryAtlasPromise=null,wolfCarry=null,carryWolfImage=null,carryHeroImage=null;
  let sceneTransition = null;
  // At the start of EACH wave the hero walks in at a deliberate pace
  // from fully off-screen. The battle clock stays on hold until arrival.
  const heroEntranceDuration=2.5;
  let heroEntrance=null;
  function beginHeroEntrance(){
    heroEntrance={elapsed:0};
    walkDistance=0;walkDirection=3;heroMoving=moving=false;
    actors.hero.lastKey=null;
  }
  const waveExitDuration=window.EmberCombat.intermissionDuration||1.4;
  arena.dataset.transition='';sceneFade.dataset.opacity='0';sceneFade.style.opacity='0';
  let pairContacted = false, previousSeparation = null, contactTarget = null, previousTargetSeparation = null;
  try { telegram?.ready(); telegram?.expand(); telegram?.setHeaderColor('#14231f'); telegram?.setBackgroundColor('#161e18'); } catch {}
  function syncViewport() {
    const visible = window.visualViewport?.height || window.innerHeight;
    const tgHeight = telegram?.initData && Number(telegram.viewportHeight);
    document.documentElement.style.setProperty('--app-height', `${Math.floor(tgHeight > 0 ? Math.min(tgHeight,visible) : visible)}px`);
  }
  window.addEventListener('resize', syncViewport);
  window.visualViewport?.addEventListener('resize', syncViewport);
  telegram?.onEvent?.('viewportChanged', syncViewport);
  syncViewport();
  function projectFormation() {
    battlefield.dataset.laneStep=String(laneStep);
    battlefield.style.setProperty('--lane-step',`${laneStep}px`);
    for(const actor of Object.values(actors)){
      actor.depth=Math.max(1,Math.min(5,actor.depth));
      actor.element.dataset.defaultLane=String(actor.defaultLane);
      actor.element.dataset.depth=String(actor.depth);
      actor.element.dataset.lane=String(Math.round(actor.depth));
      actor.element.style.setProperty('--lane-offset',`${(actor.depth-3)*laneStep}px`);
      actor.element.style.zIndex=String(Math.round(100+(actor.depth-1)*100));
    }
  }
  function alignTerrain() {
    const bounds = arena.getBoundingClientRect(), fighter = actors.hero.element.getBoundingClientRect();
    // Measure the fixed middle of the road, cancelling the hero's current row.
    const feet = fighter.bottom - bounds.top - fighter.height * 2 / 64 - (actors.hero.depth-3)*laneStep;
    // Keep feet on the selected forest's road while covering any viewport.
    // Source art 1280×720: clear road spans approximately y=410..595.
    // Anchor the middle lane at y=510 without stretching or exposing empty edges.
    const sceneW = 1280, sceneH = 720, roadY = 510;
    const scale = Math.max(bounds.width / sceneW, feet / roadY, (bounds.height - feet) / (sceneH - roadY));
    const art = $('.battle-landscape');
    art.style.backgroundSize = `${sceneW * scale}px ${sceneH * scale}px`;
    art.style.backgroundPosition = `center ${feet - roadY * scale}px`;
    laneStep=Math.min(12,actors.hero.element.offsetWidth*.18,60*scale);
    updateMovement(0,battle.getState());
  }
  new ResizeObserver(alignTerrain).observe(arena);
  alignTerrain();
  function updateWallet() {
    $('.gold strong').textContent = wallet >= 10000 ? `${Math.floor(wallet/1000)}k` : wallet;
    $('.gold').setAttribute('aria-label', `Золото: ${wallet}`);
  }
  updateWallet();
  $('.power b').textContent = battle.getState().hero.damage;
  progression.subscribe((state,change) => {
    wallet = state.gold;
    updateWallet();
    if(starterWeapon?.id==='wand'){
      $('#level-badge').textContent=progression.getTalents().level;
      if(change?.type==='talents')battle.setTalents(progression.getTalents().equipped);
    }
    if(change?.type!=='purchase')return;
    const current = battle.getState().hero, stats = combatStats();
    const oldSpeed = current.attackSpeed || 1;
    if (current.damage !== stats.heroDamage || current.maxHp !== stats.heroMaxHp || oldSpeed !== stats.heroAttackSpeed || stats.heroBurnRank || stats.heroSphereRank || stats.heroShardRank || starterWeapon?.id==='wand'|| starterWeapon?.id==='bow'||stats.warriorShieldBash||Object.keys(stats).some(k=>k.startsWith('warrior_'))) {
      const ratio = oldSpeed / stats.heroAttackSpeed;
      const animation = actors.hero.animation;
      if (animation && ratio !== 1) {
        const age = Math.max(0,activeTime-animation.at);
        if (age < animation.duration) {
          animation.at = activeTime-age*ratio;
          animation.duration *= ratio;
        }
      }
      const guardAge = activeTime-actors.hero.blockAt;
      if (ratio !== 1 && guardAge >= 0 && guardAge < .28/oldSpeed) actors.hero.blockAt=activeTime-guardAge*ratio;
      battle.updateHeroStats(stats);
      $('.power b').textContent = battle.getState().hero.damage;
      if (ready) render(battle.getState());
    }
  });
  const skillUI=window.EmberSkillPanel?.mount({root:$('#skills-panel'),store:progression,heroLevel:level,classId:starterWeapon?.id||'sword'});
  let equipmentUI=null,talentUI=null;
  const talentPanel=$('#talents-panel');
  const showLowerPanel=mode=>{
    $('#skills-panel').hidden=mode!=='skills';
    if(talentPanel)talentPanel.hidden=mode!=='talents';
    if(mode==='skills')skillUI?.open?.();if(mode==='talents')talentUI?.open();
  };
  if(starterWeapon?.id==='wand'&&window.EmberTalentPanel&&talentPanel){
    talentUI=window.EmberTalentPanel.mount({root:talentPanel,store:progression,battle});
    for(const id of ['open-talents-tab']){const tab=$('#'+id);tab.disabled=false;tab.setAttribute('aria-label','Таланты');tab.addEventListener('click',()=>showLowerPanel('talents'));}
    $('#talent-skills-tab').addEventListener('click',()=>showLowerPanel('skills'));
  }
  const equipmentPanel=$('#equipment-panel'),skillsPanel=$('#skills-panel');
  if(equipment&&window.EmberEquipmentUI&&equipmentPanel&&skillsPanel){
    equipmentUI=window.EmberEquipmentUI.mount({
      root:equipmentPanel,store:equipment,
      outfitColor:loadout?.outfitColor||'sand',
      getSprite:()=>actors.hero.images.idle,
      loadItem:async(slot,id,colors)=>{
        // Stage the original wolf image before committing an equipment choice.
        // Companion selection must not rebuild the hero's LPC armor or bow.
        if(slot==='companion'){
          if(id==='wolf'){await companion?.load();await loadCarryAtlas();}
          return;
        }
        const nextLook={...equipment.getState(),[slot]:id};
        // Stage every layer before saving a selection. In particular, a new
        // shield must have its native foreground ready over the chest armor.
        if(classEquipment){
          loadedClassSprites=await classEquipment.load(nextLook,colors||equipment.getColors(nextLook));
        }else{
          const changingWeapon=slot==='weapon'||slot==='shield';
          const [_,images]=await Promise.all([
            equipmentArt?.prepareLook(nextLook,colors||equipment.getColors(nextLook)),
            changingWeapon&&swordEquipment?swordEquipment.load(nextLook):Promise.resolve(null)
          ]);
          if(images)loadedSwordSprites=images;
        }
      },
      paintItem:(ctx,pose)=>equipmentArt?.draw(ctx,pose),
      paintBack:(ctx,pose)=>equipmentArt?.drawBack(ctx,pose),
      onEquip:(_look,slot)=>{
        if(slot==='companion'){
          battle.setCompanionEnabled?.(equipment.classId==='bow'&&equipment.getState().companion==='wolf');
          companionDeathAt=null;wolfCarry=null;
          companion?.reset();
        }
        if(slot!=='companion'&&classEquipment&&loadedClassSprites)applyClassSprites(loadedClassSprites);
        if((slot==='weapon'||slot==='shield')&&loadedSwordSprites)applySwordSprites(loadedSwordSprites);
        actors.hero.lastKey=null;
        if(ready)render(battle.getState());
        equipmentUI?.refreshPreview();
      }
    });
  }
  function loadImage(path) {
    if(window.EmberPreloader)return window.EmberPreloader.loadImage(path);
    return new Promise((resolve,reject) => { const image = new Image(); image.onload = () => resolve(image); image.onerror = () => reject(new Error(path)); image.src = path; });
  }
  function ensureCarryAtlas(){
    const hero=actors.hero.images.walk?.image;
    if(!hero||!carryWolfImage)return null;
    if(hero!==carryHeroImage||!carryAtlas){
      try{
        carryAtlas=window.EmberCompanion.buildCarryAtlas(hero,carryWolfImage,()=>document.createElement('canvas'));
        carryHeroImage=hero;
      }catch{carryAtlas=null;carryHeroImage=null;}
    }
    return carryAtlas;
  }
  function loadCarryAtlas(){
    if(!carryAtlasPromise)carryAtlasPromise=loadImage(window.EmberCompanion.path).then(image=>{
      if(image.width===640&&image.height===384)carryWolfImage=image;
      return ensureCarryAtlas();
    }).catch(()=>{carryAtlasPromise=null;return null;});
    return carryAtlasPromise;
  }
  async function loadAssets() {
    const version=++assetLoadVersion;
    const loading=window.EmberPreloader?.begin({retry:loadAssets,message:'Загружаем мир…'});
    const current=()=>version===assetLoadVersion&&loading?.active!==false;
    ready = false; assetError = false; resultPanel.hidden=true; syncPause();
    try {
      loading?.progress(5,'Загружаем мир…');
      await Promise.all([loadImage('assets/battlefield-moonlit-forest-v2.webp'),window.EmberPreloader?.waitForFonts()]);
      if(!current())return;
      loading?.progress(18,'Подготавливаем героя…');
      let idle;
      if(starterWeapon?.id==='sword'&&!bloodlustAtlas)bloodlustAtlas=await loadImage(bloodlustAtlasData).catch(()=>null);
      if (loadout) {
        const swordSprites=swordEquipment?await swordEquipment.load(equipment.getState()):null;
        const classSprites=classEquipment?await classEquipment.load(equipment.getState(),equipment.getColors()):null;
        if(swordSprites)loadedSwordSprites=swordSprites;
        if(classSprites)loadedClassSprites=classSprites;
        const walk = classSprites?.walk||swordSprites?.walk||await loadImage(loadouts.path(loadout,skin,'walk'));
        const attack = classSprites?.attack||swordSprites?.attack||await loadImage(loadouts.path(loadout,skin,'attack'));
        idle = walk;
        actors.hero.images.idle = {image:walk,row:3,still:0,...starterWeapon.walk};
        actors.hero.images.walk = {image:walk,row:3,...starterWeapon.walk};
        actors.hero.images.attack = {image:attack,row:3,...starterWeapon.attack};
        if(starterWeapon.id==='bow'){actors.hero.images.dodge=dodgeArt.build(attack);actors.hero.images.skills=dodgeArt.buildSkills(attack);}
        if (starterWeapon.attacks) {
          const variants = await Promise.all(Object.entries(starterWeapon.attacks).map(async ([variant,geometry]) => {
            const image = variant === 'slash' ? attack : (swordSprites?.[variant]||await loadImage(loadouts.path(loadout,skin,variant)));
            return [variant,{image,row:3,...geometry}];
          }));
          actors.hero.images.attacks = Object.fromEntries(variants);
        }
        if (starterWeapon.block) {
          const block = swordSprites?.block||await loadImage(loadouts.path(loadout,skin,'block'));
          actors.hero.images.block = {image:block,row:3,still:0,...starterWeapon.block};
        }
      } else {
        idle = await loadImage(`assets/characters/${skin}.png`).catch(() => loadImage('assets/characters/light.png'));
        actors.hero.images.idle = {image:idle,frames:2,row:3};
        const walk = await loadImage(`assets/characters/combat/${skin}-walk.png`).catch(() => loadImage('assets/characters/combat/light-walk.png'));
        actors.hero.images.walk = {image:walk,frames:9,row:3};
        const attack = await loadImage(`assets/characters/combat/${skin}-attack.png`).catch(() => null);
        actors.hero.images.attack = attack ? {image:attack,frames:6,row:3} : actors.hero.images.idle;
      }
      if(!current())return;
      loading?.progress(40,'Загружаем противников…');
      await Promise.all([
        ['orc','orc-walk.png','orc-left.png',9,0],
        ['archer1','skeleton-shoot.png','skeleton-left.png',13,5]
      ].map(async ([id,sheet,fallback,frames,idleFrame]) => {
        try {
          const image = await loadImage(`assets/enemies/lpc/${sheet}`);
          actors[id].images.idle = {image,frames,row:1,still:idleFrame};
          actors[id].images.attack = {image,frames,row:1};
        } catch {
          const image = await loadImage(`assets/enemies/lpc/${fallback}`);
          actors[id].images.idle = actors[id].images.attack = {image,frames:1,row:0,still:0};
        }
      }));
      if(mixedWave){
        const [walk,attack]=await Promise.all([loadImage('assets/enemies/lpc/skeleton-sword-walk.svg'),loadImage('assets/enemies/lpc/skeleton-sword-attack.svg')]);
        for(const id of ['skeletonSword1','skeletonSword2'])actors[id].images={idle:{image:walk,frames:9,row:1,still:0},walk:{image:walk,frames:9,row:1},attack:{image:attack,frames:6,row:1,tile:128,origin:32}};
      }
      actors.archer2.images = {...actors.archer1.images};
      actors.archer3.images = {...actors.archer1.images};
      actors.orc.images.walk = { ...actors.orc.images.idle,still:undefined };
      // Red Dragon uses native 205×161 cells, not LPC 64×64 fighter cells.
      if(dragonBoss){
        dragonSprites=await window.EmberDragon.load(loadImage);
        if(window.EmberDragonFlame)dragonFlameImage=await loadImage(window.EmberDragonFlame.path).catch(()=>null);
      }
      if(!current())return;
      loading?.progress(65,'Загружаем эффекты боя…');
      const [orcAttack,statusAtlas] = await Promise.all([
        loadImage('assets/enemies/lpc/orc-attack.png').catch(() => null),
        loadImage('assets/magic/status-effects.png'),
        loadImage(arrowSprite),
        ...['fire','ice','shadow'].map(async magic=>{spellImages[magic]=await loadImage(`assets/magic/${magic}.png`);})
      ]);
      statusImage = statusAtlas;
      if(starterWeapon?.id==='bow')archerArrowAtlas=await loadImage(archerArrowSprite).catch(()=>null);
      if(starterWeapon?.id==='wand'){
        await Promise.all(['burn','shards','sphere','impact'].map(async effect=>{mageEffects[effect]=await loadImage(effect==='sphere'?'assets/magic/mage-sphere-v2.svg':effect==='impact'?'assets/magic/mage-barrier-impact.svg':`assets/magic/mage-${effect}.png`);}));
        mageEffects.advanced=await Promise.all(mageSkillRows.map(skill=>loadImage(skill==='echo'?'assets/magic/mage-echo-resonance-v2.png':`assets/magic/mage-${skill}.png`)));
      }
      if(!current())return;
      loading?.progress(85,'Проверяем экипировку…');
      actors.orc.images.attack = orcAttack ? {image:orcAttack,frames:6,row:1,tile:128,origin:32} : { ...actors.orc.images.idle,frames:1 };
      const face = $('#avatar').getContext('2d'); face.imageSmoothingEnabled = false;
      const avatarTile=loadout?starterWeapon.walk.tile:64, avatarOrigin=loadout?starterWeapon.walk.origin:0;
      face.drawImage(idle,avatarOrigin+19,avatarTile*2+avatarOrigin+12,26,26,0,0,32,32);
      // Helmet/armor are native pose overlays; sword/shield are complete, recomposed LPC sheets.
      if(equipmentArt)try{await equipmentArt.prepareLook(equipment.getState(),equipment.getColors());}
      catch{$('#status').textContent='Не удалось загрузить часть LPC-экипировки.';}
      // A missing cosmetic image should never block combat or hero creation.
      if(equipment?.getState().companion==='wolf')try{await companion?.load();await loadCarryAtlas();}catch{}
      if(!current())return;
      loading?.progress(96,'Открываем Забытый лес…');
      beginHeroEntrance();
      updateMovement(0,battle.getState());
      $('#status').textContent = dragonBoss
        ?'Бой готов: три волны и финальный красный дракон.'
        :'Бой готов: один лучник, смешанная волна скелетов, затем орк.';
      if(wolfDeathPreview)$('#status').textContent=wolfRevivePreview?'Тест воскрешения: волк 1 HP, возрождение через 2 с.':'Тест переноски: волк 1 HP, награды не сохраняются.';
      render(battle.getState()); equipmentUI?.refreshPreview();
      if(loading&&!await loading.finish())return;
      if(version!==assetLoadVersion)return;
      ready = true;syncPause();
    } catch {
      if(!current())return;
      assetError = true;
      $('#result-title').textContent = 'Не удалось загрузить бой';
      $('#result-copy').textContent = 'Проверь соединение и попробуй ещё раз.';
      $('#replay-button').textContent = 'Повторить загрузку'; resultPanel.hidden = false;
      $('#status').textContent = 'Не удалось загрузить спрайты боя.'; updateControls();
      loading?.fail('Не удалось загрузить игру. Проверь соединение и попробуй ещё раз.');
    }
  }
  function updateControls() {
    const state = battle.getState(), ended = ['victory','defeat'].includes(state.phase);
    renderBattleTalents(state);
    arena.classList.toggle('is-paused', !ready || !auto || dialogPausesBattle() || document.hidden);
    battlefield.classList.toggle('is-between-waves',state.phase==='intermission'||(state.phase==='paused'&&state.completedWaves>state.waveIndex));
    autoButton.disabled = !ready;
    autoButton.classList.toggle('active', auto);
    autoButton.setAttribute('aria-pressed', String(auto));
    autoButton.setAttribute('aria-label', `${ended?'Автоповтор':'Автобой'} ${auto ? 'включён' : 'приостановлен'}`);
    $('#auto-label').textContent = auto ? 'ВКЛ' : 'ВЫКЛ';
    $('#battle-state').textContent = !ready ? assetError ? 'Ошибка загрузки' : 'Загрузка боя' : !auto ? 'Пауза' : state.phase === 'victory' ? `Победа · ${state.waveCount}/${state.waveCount}` : state.phase === 'defeat' ? 'Поражение' : state.phase==='intermission' ? 'Следующая волна…' : heroEntrance ? 'Выход на арену' : moving ? 'Подход к цели' : `Волна ${state.waveNumber}/${state.waveCount}`;
    if(ended) updateCountdown();
  }
  function updateCountdown() {
    if(restartRemaining===null)return;
    $('#result-copy').textContent=`${resultSummary} ${auto ? `Новый бой через ${Math.max(1,Math.ceil(restartRemaining))} с.` : 'Автоповтор на паузе.'}`;
  }
  // Carry is a presentation-only transition. Combat time stays frozen
  // during the approach and lifting/lowering, not during normal combat.
  function beginWolfCarry(state){
    if(wolfCarry||!ensureCarryAtlas()||reducedMotion.matches||starterWeapon?.id!=='bow'||state.hero.hp<=0||state.companion?.hp!==0||companionDeathAt===null)return;
    const pose=companion?.getPose(),size=actors.hero.element.offsetWidth;
    if(!Number.isFinite(pose?.x))return;
    const to=pose.x-size*26/64,from=heroX??to,fromDepth=actors.hero.depth;
    const duration=Math.max(.18,Math.abs(to-from)/(size*1.75),Math.abs(pose.depth-fromDepth)*.16);
    wolfCarry={stage:'approach',age:0,from,to,fromDepth,depth:pose.depth,duration};
  }
  function moveCarryHero(x,depth,walking){
    const size=actors.hero.element.offsetWidth,old=heroX??x;
    walkDistance+=Math.abs(x-old)/size;
    if(Math.abs(x-old)>.001)walkDirection=x>=old?3:1;
    heroX=x;actors.hero.depth=depth;
    heroMoving=moving=walking;
    actors.hero.element.style.left=x+'px';projectFormation();
  }
  function stepWolfCarry(dt,state){
    if(!wolfCarry)return false;
    if(state.hero.hp<=0||state.companion?.hp!==0){wolfCarry=null;return false;}
    const c=wolfCarry,size=actors.hero.element.offsetWidth;
    if(c.stage==='approach'){
      c.age+=dt;const p=Math.min(1,c.age/c.duration);
      moveCarryHero(c.from+(c.to-c.from)*p,c.fromDepth+(c.depth-c.fromDepth)*p,p<1);
      if(p===1){c.stage='lift';c.age=0;walkDirection=3;}
      return true;
    }
    if(c.stage==='lift'){
      c.age+=dt;const p=Math.min(1,c.age/.9);
      // Atlas head shifts ten native pixels as the Ranger crouches.
      moveCarryHero(c.to+size*10/64*p,c.depth,false);
      if(p===1){c.stage='walk';c.age=0;if(sceneTransition){sceneTransition.depth=c.depth;sceneTransition.at=activeTime;sceneTransition.lastTime=activeTime;}}
      return true;
    }
    if(c.stage==='entry'){
      if(heroEntrance)updateMovement(dt,state);
      if(!heroEntrance){c.stage='lower';c.age=0;heroMoving=moving=false;}
      return true;
    }
    if(c.stage==='lower'){
      c.age+=dt;
      if(c.age>=.9){
        companion?.placeFallen(heroX+size*26/64,actors.hero.depth,3);
        companionDeathAt=companionTime-1;
        wolfCarry=null;actors.hero.lastKey=null;updateControls();
      }
      return true;
    }
    return false;
  }
  function paintWolfCarry(){
    const c=wolfCarry;
    if(!c||c.stage==='approach'||!ensureCarryAtlas())return false;
    const actor=actors.hero,canvas=actor.canvas;
    const frame=c.stage==='lift'?Math.min(4,Math.floor(c.age/.9*5)):
      c.stage==='lower'?Math.max(0,4-Math.floor(c.age/.9*5)):4+Math.floor(companionTime*8)%4;
    const key='wolf-carry:'+frame+':'+carryAtlas.src;
    if(actor.lastKey!==key){
      canvas.width=128;canvas.height=128;
      const ctx=canvas.getContext('2d');ctx.imageSmoothingEnabled=false;ctx.clearRect(0,0,128,128);
      ctx.drawImage(carryAtlas,frame*128,0,128,128,0,0,128,128);
      canvas.style.width='200%';canvas.style.height='200%';canvas.style.left='-50%';canvas.style.top='-50%';
      actor.lastKey=key;
    }
    actor.element.dataset.motion=c.stage==='lift'?'wolf-pickup':c.stage==='lower'?'wolf-putdown':'wolf-carry';
    return true;
  }
  function beginSceneTransition(phase,at) {
    sceneTransition={phase,at,lastTime:at,depth:actors.hero.depth,fresh:phase==='wave-in'};
    arena.dataset.transition=phase;sceneFade.dataset.phase=phase;
    if(phase==='wave-out'||phase==='victory'||phase==='defeat')actors.hero.animation=null;
    if(phase==='wave-out'||phase==='victory')beginWolfCarry(battle.getState());
    if(phase==='defeat')wolfCarry=null;
  }
  function clearSceneTransition() {
    sceneTransition=null;arena.dataset.transition='';sceneFade.dataset.phase='';sceneFade.dataset.opacity='0';sceneFade.style.opacity='0';
  }
  function renderSceneTransition(state) {
    if(!sceneTransition)return;
    const transition=sceneTransition;
    if((transition.phase==='wave-out'||transition.phase==='victory')&&['approach','lift'].includes(wolfCarry?.stage)){
      sceneFade.style.opacity='0';sceneFade.dataset.opacity='0';return;
    }
    // A wave reset gets one fully covered paint even if a frame crosses its boundary.
    const justSpawned=transition.fresh;
    if(justSpawned){transition.at=activeTime;transition.lastTime=activeTime;transition.fresh=false;}
    const age=transition.phase==='wave-in'&&heroEntrance
      ?(justSpawned?0:heroEntrance.elapsed)
      :Math.max(0,activeTime-transition.at);
    const outgoing=transition.phase==='wave-out'||transition.phase==='victory';
    if(outgoing&&state.hero.hp>0){
      if(!reducedMotion.matches){
        const elapsed=Math.max(0,activeTime-transition.lastTime),size=actors.hero.element.offsetWidth;
        const distance=size*.85*elapsed;
        heroX+=distance;walkDistance+=distance/size;
        walkDirection=3;heroMoving=true;moving=true;
      }else heroMoving=false;
      actors.hero.depth=transition.depth;
      actors.hero.element.style.left=`${heroX}px`;projectFormation();
    }
    transition.lastTime=activeTime;
    let opacity;
    if(transition.phase==='wave-in'){
      opacity=Math.max(0,1-age/.4);
      if(age>=.4){clearSceneTransition();return;}
    }else if(reducedMotion.matches)opacity=1;
    else if(transition.phase==='defeat')opacity=Math.min(1,age/.5);
    else opacity=Math.max(0,Math.min(1,(age-.5)/(waveExitDuration-.5)));
    sceneFade.style.opacity=String(opacity);sceneFade.dataset.opacity=String(opacity);
    if(transition.phase==='victory'||transition.phase==='defeat')resultPanel.hidden=opacity<.85;
  }
  function syncPause() {
    if (ready && auto && !document.hidden && !dialogPausesBattle()) battle.resume(); else battle.pause();
    lastFrameTime = null; updateControls();
  }
  autoButton.addEventListener('click', () => {
    if (!ready) return;
    auto = !auto; syncPause();
    try { if(!archerDemo&&!bastionIcePreview)localStorage.setItem('ember.combat.auto.v1',auto ? 'on' : 'off'); telegram?.HapticFeedback?.selectionChanged(); } catch {}
    $('#status').textContent = auto ? 'Бой продолжается' : 'Бой приостановлен';
  });
  document.addEventListener('visibilitychange', syncPause);
  function addEffect(type, sourceId, targetId, text, at,options={}) {
    if (reducedMotion.matches) return null;
    const element = document.createElement(type === 'arrow' ? 'img' : 'span');
    if (type === 'arrow') {
      // All flying arrows use the SAME original raster, alpha mask, size and pivot.
      // Special types change RGB only, never the silhouette or its dimensions.
      element.src = arrowSprite; element.alt = ''; element.draggable = false;
      element.width = 192; element.height = 30;
      if(sourceId==='hero'&&archerArrowRows.includes(options.arrowType))element.dataset.arrowType=options.arrowType;
      if(options.double)element.dataset.double=String(options.double);if(options.rainIndex){element.dataset.rainIndex=String(options.rainIndex);element.dataset.rainCount=String(options.rainCount);}if(options.retreat)element.dataset.retreat='true';
    }
    const floating = ['damage','heavy','counter','block','coin'].includes(type);
    element.className = floating ? `damage-number ${type}-number ${targetId === 'hero' && type !== 'block' ? 'enemy-damage' : ''}` : `projectile ${type}`;
    element.setAttribute('aria-hidden','true'); if (text) element.textContent = text;
    if(type==='arrow'){
      element.hidden=true;element.style.visibility='hidden';
      element.dataset.source=sourceId;
      element.dataset.target=targetId;
      element.dataset.releaseAt=String(at);
      element.dataset.impactAt=String(at+(options.duration||arrowFlightDuration));
    }
    const effect={element,type,floating,sourceId,targetId,...(options.double?{double:options.double}:{}),...(options.retreat?{retreat:true}:{}),
      at:options.at??activeTime,
      duration:options.duration??(type==='coin'?.65:floating?.85:.38)};
    battlefield.appendChild(element);effects.push(effect);
    return effect;
  }
  function addArcherArrowImpact(event){
    const row=archerArrowRows.indexOf(event.arrowType);
    if(!archerArrowAtlas||row<0||reducedMotion.matches)return;
    const element=document.createElement('canvas');element.width=element.height=32;
    element.className='archer-arrow-impact';element.dataset.arrowType=event.arrowType;
    element.setAttribute('aria-hidden','true');battlefield.appendChild(element);
    effects.push({element,type:'archer-arrow-impact',sourceId:event.sourceId,targetId:event.targetId,arrowRow:row,at:activeTime,duration:.32});
  }
  function addSpell(event) {
    if (reducedMotion.matches) return;
    const magic=['ice','fire','shadow'].includes(event.magic)?event.magic:(event.sourceId==='hero'||event.sourceId==='dragon'?'fire':'shadow');
    const element=document.createElement('canvas');
    element.width=64; element.height=64; element.className='spell-projectile';
    element.dataset.magic=magic; if(event.shards)element.dataset.shards='true';if(event.echo){element.dataset.echo='true';element.hidden=true;element.style.visibility='hidden';} element.dataset.source=event.sourceId; element.dataset.target=event.targetId;
    if(event.breath&&event.sourceId==='dragon'){
      // Each pulse is one independent fire spell, exactly like a Mage orb,
      // spawned from the dragon's visible mouth rather than body centre.
      element.dataset.dragonVolley='true';
      element.dataset.burst=String(event.burstIndex);
    }
    element.setAttribute('aria-hidden','true'); battlefield.appendChild(element);
    effects.push({element,type:'spell',sourceId:event.sourceId,targetId:event.targetId,magic,image:event.shards&&mageEffects.shards?mageEffects.shards:spellImages[magic],shards:Boolean(event.shards&&mageEffects.shards),
      castId:event.castId,at:event.at,impactAt:event.impactAt,appearDuration:event.appearDuration,echo:Boolean(event.echo),
      flightDuration:event.flightDuration,impactDuration:event.impactDuration,
      duration:event.appearDuration+event.flightDuration+event.impactDuration,
      dragonVolley:Boolean(event.breath&&event.sourceId==='dragon'),
      mouthOrigin:null,landed:false,lastKey:null,angle:null});
  }
  function addDragonBreath(event){
    if(reducedMotion.matches||!dragonFlameImage||!window.EmberDragonFlame)return;
    const spacing=window.EmberCombat.dragonBreath.spacing;
    const start=event.at-(event.burstIndex||0)*spacing,volley=`${event.sourceId}:${Math.round(start*1e6)}`;
    let effect=effects.find(item=>item.type==='dragon-breath'&&item.volley===volley);
    if(!effect){
      const element=document.createElement('canvas');element.width=1;element.height=64;
      element.className='dragon-breath';element.dataset.source=event.sourceId;element.dataset.target=event.targetId;element.dataset.volley=volley;
      element.setAttribute('aria-hidden','true');battlefield.appendChild(element);
      effect={type:'dragon-breath',element,sourceId:event.sourceId,targetId:event.targetId,magic:'fire',volley,at:start,duration:0,
        flightDuration:event.flightDuration,fadeDuration:event.impactDuration,castIds:new Set(),impacts:0,lastBlockAt:-Infinity};
      effects.push(effect);
    }
    effect.castIds.add(event.castId);
    // Extend only for emitted pulses. A frozen dragon may cancel the rest.
    effect.duration=Math.max(effect.duration,event.at-start+event.flightDuration+event.impactDuration);
    effect.element.dataset.pulses=String(effect.castIds.size);
  }
  // The sphere's visible rim is radius 50/128 of its 150% overlay.
  // Projectiles aim at that ellipse instead of the hero's body while it exists.
  const sphereRadius=size=>size*1.5*50/128;
  const heroMeleeSeparation=(state,heroSize,enemySize)=>(state.hero.sphere?.hp>0?sphereRadius(heroSize):heroSize*.23)+enemySize*.34;
  function barrierContact(target,field,sx,sy){
    const cx=target.left+target.width/2-field.left,cy=target.top+target.height/2-field.top;
    const rx=sphereRadius(target.width),ry=sphereRadius(target.height);
    let dx=sx-cx,dy=sy-cy;
    if(Math.hypot(dx,dy)<1e-6){dx=1;dy=0;}
    const scale=1/Math.hypot(dx/rx,dy/ry),x=cx+dx*scale,y=cy+dy*scale;
    const len=Math.hypot(dx,dy);
    return {x,y,nx:dx/len,ny:dy/len};
  }
  function aimAtBarrier(effect,state,target,field,sx,sy){
    if(effect.targetId!=='hero'||effect.sourceId==='hero'||!state.hero.sphere?.hp||effect.landed)return null;
    const contact=barrierContact(target,field,sx,sy);
    // Stop the arrow's leading tip, not its midpoint, at the glowing rim.
    const source=actors[effect.sourceId]?.element;
    const arrowWidth=effect.element.offsetWidth||source?.offsetWidth*.62||target.width*.62;
    const padding=effect.type==='arrow'?arrowWidth*.46:target.width*.13;
    effect.barrierContact=contact;
    effect.element.dataset.barrierX=String(contact.x);effect.element.dataset.barrierY=String(contact.y);
    return {x:contact.x+contact.nx*padding,y:contact.y+contact.ny*padding};
  }
  function bastionShieldPoint(target,field){
    return {x:target.left+target.width*48/64-field.left,y:target.top+target.height*37/64-field.top};
  }
  function shatterBastionArrow(event){
    if(reducedMotion.matches)return;
    const field=battlefield.getBoundingClientRect(),target=actors.hero.element.getBoundingClientRect();
    const match=effects.find(e=>e.type==='arrow'&&e.sourceId===event.sourceId&&e.targetId==='hero'&&Math.abs(e.at+e.duration-event.at)<.001);
    if(match){match.element.remove();effects.splice(effects.indexOf(match),1);}
    const point=bastionShieldPoint(target,field),scale=target.width/64;
    const element=document.createElement('canvas');element.width=96;element.height=96;
    element.className='bastion-arrow-break';element.dataset.source=event.sourceId;
    element.setAttribute('aria-hidden','true');
    Object.assign(element.style,{position:'absolute',pointerEvents:'none',zIndex:'602',imageRendering:'pixelated',width:96*scale+'px',height:96*scale+'px',left:point.x-24*scale+'px',top:point.y-32*scale+'px'});
    battlefield.appendChild(element);
    effects.push({type:'bastion-arrow-break',element,sourceId:event.sourceId,targetId:'hero',at:event.at,duration:.58,lastKey:null});
  }
  function shatterBastionMagic(event){
    if(reducedMotion.matches)return;
    const field=battlefield.getBoundingClientRect(),target=actors.hero.element.getBoundingClientRect();
    const match=effects.find(e=>e.targetId==='hero'&&(e.type==='spell'&&e.castId===event.castId||e.type==='dragon-breath'&&e.castIds.has(event.castId)));
    const magic=match?.magic||event.magic||'fire';
    if(match?.type==='dragon-breath')match.lastBlockAt=event.at;
    else if(match){match.element.remove();effects.splice(effects.indexOf(match),1);}
    const point=bastionShieldPoint(target,field),scale=target.width/64;
    const element=document.createElement('canvas');element.width=element.height=96;
    element.className='bastion-magic-break';element.dataset.magic=magic;element.dataset.castId=event.castId||'';
    element.setAttribute('aria-hidden','true');
    Object.assign(element.style,{position:'absolute',pointerEvents:'none',zIndex:'602',imageRendering:'pixelated',width:96*scale+'px',height:96*scale+'px',left:point.x-24*scale+'px',top:point.y-32*scale+'px'});
    battlefield.appendChild(element);
    effects.push({type:'bastion-magic-break',element,sourceId:event.sourceId,targetId:'hero',at:event.at,duration:.48,magic,lastKey:null});
  }
  // Separate faceted ice chips rather than a blue recolor of the fire effect.
  function paintBastionIce(ctx,frame){
    ctx.clearRect(0,0,96,96);
    if(frame>=11)return;
    if(frame<3){
      const n=[5,10,6][frame];
      pixelLine(ctx,24,32-n,24,32+n,'#358dbb',3);
      for(const [dx,dy] of [[1,-1],[1,0],[1,1],[.5,-1.4],[.5,1.4]]){
        const x=Math.round(24+dx*n),y=Math.round(32+dy*n);
        pixelLine(ctx,24,32,x,y,'#51c5ef',3);
        pixelLine(ctx,24,32,x,y,'#d6fbff');
      }
      ctx.fillStyle='#f1ffff';ctx.fillRect(23,30,3,5);
    }
    const chips=[[3.8,-2.9,9,4],[4.6,-.7,10,4],[3.5,2.2,8,4],[1.9,-3.5,6,3],[2.1,3.1,6,3],[5.3,.7,4,2],[2.8,-1.8,4,2]];
    for(let i=0;i<chips.length;i++){
      const [vx,vy,L,W]=chips[i],t=frame+.5;
      const x=Math.round(29+vx*t),y=Math.round(Math.max(8,Math.min(57,32+vy*t+.17*t*t)));
      const l=Math.max(1,Math.round(L*(1-frame/12))),w=Math.max(1,Math.round(W*(1-frame/12)));
      const angle=Math.atan2(vy+.3*t,vx)+(.15*(i%2?1:-1))*frame;
      const ux=Math.cos(angle),uy=Math.sin(angle),nx=-uy,ny=ux;
      // Rasterize a pointed diamond with unequal facets on its two sides.
      for(let yy=Math.max(0,y-l-w);yy<=Math.min(95,y+l+w);yy++)for(let xx=Math.max(24,x-l-w);xx<=Math.min(95,x+l+w);xx++){
        const dx=xx-x,dy=yy-y,a=dx*ux+dy*uy,b=dx*nx+dy*ny;
        const d=Math.abs(a)/l+Math.abs(b)/w;if(d>1)continue;
        ctx.globalAlpha=frame>=8?(11-frame)/3:1;
        ctx.fillStyle=d>.76?'#17638f':b<-.15?'#a5efff':b>.65?'#258bca':'#52c9ed';
        ctx.fillRect(xx,yy,1,1);
      }
      ctx.globalAlpha=1;
    }
    if(frame<8){ctx.fillStyle='#c6f6ff';for(const [vx,vy] of [[3,-4],[5,1],[2,4]])ctx.fillRect(Math.min(94,28+Math.round(vx*frame)),Math.max(1,Math.min(57,32+Math.round(vy*frame))),1,1);}
  }
  function paintBastionFire(ctx,frame,magic){
    ctx.clearRect(0,0,96,96);
    const colors=magic==='ice'?['#27628d','#65c8f0','#c9f7ff']:magic==='shadow'?['#563077','#ae73da','#f0d5ff']:['#b33412','#ff9b24','#fff1a1'];
    if(frame<3){
      const h=[9,13,10][frame],w=[5,8,5][frame];
      for(let y=-h;y<=h;y++){
        const width=Math.max(1,Math.round(w*(1-Math.abs(y)/(h+1))));
        ctx.fillStyle=colors[0];ctx.fillRect(24,32+y,width+2,1);
        ctx.fillStyle=colors[1];ctx.fillRect(24,32+y,width,1);
        if(Math.abs(y)<h*.65){ctx.fillStyle=colors[2];ctx.fillRect(24,32+y,Math.max(1,width-2),1);}
      }
    }
    const jets=[[2.5,-3.1,9],[3.5,-1.7,12],[4.4,-.3,12],[3.5,1.7,10],[2.6,3,8],[1.4,-3.8,5],[1.6,3.5,5]];
    const clamp=v=>Math.max(3,Math.min(92,Math.round(v)));
    for(const [vx,vy,len] of jets){
      if(frame>=9&&len>9)continue;
      const t=frame+.5,x=clamp(26+vx*t),y=clamp(32+vy*t+.065*t*t);
      const l=Math.max(1,Math.round(len*(1-frame/12))),norm=Math.hypot(vx,vy),ex=clamp(x+vx/norm*l),ey=clamp(y+vy/norm*l);
      ctx.globalAlpha=frame>=8?Math.max(.12,(12-frame)/4):1;
      pixelLine(ctx,x,y,ex,ey,colors[0],frame<5?4:2);
      pixelLine(ctx,x,y,ex,ey,colors[1],frame<5?2:1);
      if(frame<6)pixelLine(ctx,x,y,Math.round((x+ex)/2),Math.round((y+ey)/2),colors[2],1);
      ctx.globalAlpha=1;
    }
  }
  function paintBastionArrow(ctx,frame){
    ctx.clearRect(0,0,96,96);
    // The shield contact is (24,32), the boot/road line is y=57.
    if(frame<2){
      const n=frame===0?3:6;
      pixelLine(ctx,24-n,32,24+n,32,'#ffd36f');
      pixelLine(ctx,24,32-n,24,32+n,'#ffd36f');
      pixelLine(ctx,24-n,32-n,24+n,32+n,'#e4a046');
      pixelLine(ctx,24-n,32+n,24+n,32-n,'#e4a046');
      ctx.fillStyle='#fff5cc';ctx.fillRect(23,31,3,3);
    }
    // Two pieces of the arrow, with distinct shaft, tip and white fletching.
    const pieces=[{x:27,v:3.3,dy:-3,len:8,tip:true},{x:38,v:3.7,dy:-1,len:11,tip:false},{x:26,v:1.8,dy:-5,len:4,tip:false,chip:true}];
    for(const p of pieces){
      const t=frame,x=Math.min(78,Math.round(p.x+p.v*t)),y=Math.min(57,Math.round(32+p.dy*t+1.4*t*t)),angle=y>=57?0:(p.tip?-.4:.4)*t;
      const ex=Math.round(x+Math.cos(angle)*p.len),ey=Math.min(57,Math.round(y+Math.sin(angle)*p.len));
      if(frame>=9)ctx.globalAlpha=(12-frame)/3;
      pixelLine(ctx,x,y,ex,ey,'#4a2e20',2);pixelLine(ctx,x,y-1,ex,Math.max(0,ey-1),'#b78a55');
      if(p.tip){ctx.fillStyle='#d5dbe0';ctx.fillRect(x-2,y-1,3,2);}
      else if(!p.chip){ctx.fillStyle='#ddd9ce';ctx.fillRect(ex-2,Math.max(0,ey-2),3,2);}
      ctx.globalAlpha=1;
    }
  }
  function shatterBlockedProjectile(event){
    if(reducedMotion.matches||!mageEffects.impact||!['arrow','magic'].includes(event.projectile))return;
    const field=battlefield.getBoundingClientRect(),target=actors.hero.element.getBoundingClientRect();
    const source=actors[event.sourceId]?.element.getBoundingClientRect();
    if(!source)return;
    const match=effects.find(effect=>effect.sourceId===event.sourceId&&effect.targetId==='hero'&&
      (event.projectile==='arrow'?effect.type==='arrow'&&Math.abs(effect.at+effect.duration-event.at)<.001:
       effect.type==='spell'&&effect.castId===event.castId||effect.type==='dragon-breath'&&effect.castIds.has(event.castId)));
    const sx=match?.mouthOrigin?.x??(source.left+source.width*.3-field.left);
    const sy=match?.mouthOrigin?.y??(source.top+source.height*.45-field.top);
    const point=match?.barrierContact||barrierContact(target,field,sx,sy);
    // Consume the exact projectile at the engine-confirmed hit. The final
    // shield-breaking hit still shatters; excess damage is handled by combat.
    if(match&&match.type!=='dragon-breath'){match.element.remove();effects.splice(effects.indexOf(match),1);}
    const element=document.createElement('canvas');element.width=64;element.height=64;
    element.className='barrier-impact';element.dataset.kind=event.projectile==='arrow'?'arrow':'magic';
    element.dataset.source=event.sourceId;element.dataset.target='hero';
    if(event.castId)element.dataset.castId=event.castId;
    element.setAttribute('aria-hidden','true');battlefield.appendChild(element);
    const angle=Math.atan2(point.ny,point.nx)*180/Math.PI;
    element.style.left=point.x+'px';element.style.top=point.y+'px';
    element.style.transform=`translate(-50%,-50%) rotate(${angle}deg)`;
    effects.push({type:'barrier-impact',element,sourceId:event.sourceId,targetId:'hero',at:event.at,duration:.36,
      kind:element.dataset.kind,point,lastKey:null});
  }
  function removeEffects(keep) {
    for(let i=effects.length-1;i>=0;i--)if(!keep(effects[i])){effects[i].element.remove();effects.splice(i,1);}
  }
  function clearStatus(actor) {
    if(actor.statusCanvas)actor.statusCanvas.remove();
    actor.statusCanvas=null;actor.statusKey=null;actor.frozenPose=null;
    actor.element.classList.toggle('is-frozen',false);
    actor.element.classList.toggle('is-burning',false);
  }
  function isFrozen(unit,state) {
    return unit?.hp>0 && !['victory','defeat'].includes(state.phase) && unit.status?.type==='freeze' && unit.status.endsAt>state.elapsed+1e-7;
  }
  function syncFrozenPose(actor,unit,state) {
    const frozen=isFrozen(unit,state);
    if(frozen&&!actor.frozenPose){
      actor.frozenPose={animation:actor.animation,age:actor.poseAnimation===actor.animation?actor.poseAge:actor.animation?Math.max(0,activeTime-actor.animation.at):100};
    }else if(!frozen&&actor.frozenPose){
      // Only resume the captured animation. An attack emitted exactly at thaw is new.
      if(unit?.hp>0&&!['victory','defeat'].includes(state.phase)&&actor.animation&&actor.animation===actor.frozenPose.animation)actor.animation.at=activeTime-actor.frozenPose.age;
      actor.frozenPose=null;
    }
    actor.element.classList.toggle('is-frozen',frozen);
    return frozen;
  }
  function syncFrozenActors(state) {
    for(const id of Object.keys(enemyDefinitions))syncFrozenPose(actors[id],state.enemies.find(unit=>unit.id===id),state);
  }
  function drawStatus(actor,unit,state) {
    const status=unit?.status;
    if(!statusImage||!unit||unit.hp<=0||['victory','defeat'].includes(state.phase)||!status||status.endsAt<=state.elapsed+1e-7){
      if(actor.statusCanvas)actor.statusCanvas.remove();actor.statusCanvas=null;actor.statusKey=null;actor.element.classList.toggle('is-burning',false);return;
    }
    if(!actor.statusCanvas){
      const canvas=document.createElement('canvas');canvas.width=64;canvas.height=64;canvas.className='status-effect';
      canvas.setAttribute('aria-hidden','true');actor.element.appendChild(canvas);actor.statusCanvas=canvas;
    }
    const enhanced=status.enhanced&&mageEffects.burn;
    const frame=enhanced?(reducedMotion.matches?3:Math.floor((state.elapsed-status.startedAt)*12)%8):reducedMotion.matches?2:Math.min(5,Math.max(0,Math.floor((state.elapsed-status.startedAt)/(status.endsAt-status.startedAt)*6+1e-7)));
    const canvas=actor.statusCanvas,row=status.type==='freeze'?1:0,key=`${status.type}:${frame}:${Boolean(enhanced)}`;
    canvas.dataset.status=status.type;canvas.dataset.frame=String(frame);
    canvas.style.opacity=status.type==='freeze'?'0.65':'1';
    actor.element.classList.toggle('is-burning',status.type==='burn');
    if(actor.statusKey!==key){
      const width=(statusImage.naturalWidth||statusImage.width)/6,height=(statusImage.naturalHeight||statusImage.height)/2;
      const ctx=canvas.getContext('2d');ctx.clearRect(0,0,64,64);ctx.imageSmoothingEnabled=false;
      if(enhanced)ctx.drawImage(mageEffects.burn,frame*32,0,32,32,0,0,64,64);else ctx.drawImage(statusImage,frame*width,row*height,width,height,0,0,64,64);actor.statusKey=key;
    }
  }
  function addMageSkillEffect(event){
    const row=mageSkillRows.indexOf(event.skill);
    if(row<0||!mageEffects.advanced?.[row]||reducedMotion.matches)return;
    const element=document.createElement('canvas');element.width=mageEffectTile;element.height=mageEffectTile;element.className='mage-advanced-effect';
    element.dataset.skill=event.skill;element.dataset.target=event.targetId;element.setAttribute('aria-hidden','true');
    battlefield.appendChild(element);
    const resonance=event.skill==='echo'&&Number.isFinite(event.echoReleaseAt);
    effects.push({type:'mage-advanced',element,row,sourceId:event.sourceId,targetId:event.targetId,at:event.at,
      resonance,releaseAt:event.releaseAt,echoReleaseAt:event.echoReleaseAt,
      duration:resonance?event.echoReleaseAt-event.at+.40:event.skill==='archmage'?.9:.6,lastKey:null});
  }
  // Lock enemy missile endpoints once they leave the weapon. The archer's
  // subsequent movement must not steer a normal arrow or magic projectile.
  function targetsArcher(effect){
    return starterWeapon?.id==='bow'&&effect.targetId==='hero'&&effect.sourceId!=='hero'&&effect.sourceId!=='companion'&&(effect.type==='arrow'||effect.type==='spell');
  }
  function lockArcherTarget(effect,field,target){
    if(!targetsArcher(effect))return null;
    if(!effect.lockedTarget){
      effect.lockedTarget={x:target.left+target.width*.5-field.left,y:target.top+target.height*(effect.type==='spell'?.55:.4)-field.top};
      effect.element.dataset.aimX=String(effect.lockedTarget.x);effect.element.dataset.aimY=String(effect.lockedTarget.y);
    }
    return effect.lockedTarget;
  }
  function preserveIncomingAim(at,reservedSource){
    const field=battlefield.getBoundingClientRect(),target=actors.hero.element.getBoundingClientRect();
    for(const effect of effects){
      if(!targetsArcher(effect))continue;
      const launch=effect.at+(effect.type==='spell'?effect.appearDuration:0);
      if(launch<=at+1e-6||(effect.type==='arrow'&&effect.sourceId===reservedSource&&launch<=at+.05))lockArcherTarget(effect,field,target);
    }
  }
  function handleEvents(events) {
    for (const event of events) {
      if(event.type==='archerSkill'){
        if(event.skill==='retreat'||event.skill==='evasion'){
          if(event.dodgeShot){
            preserveIncomingAim(event.at,event.targetId);
            const from=currentRetreatOffset(),max=Math.max(0,Math.min(battlefield.clientWidth*.14,battlefield.clientWidth*(window.innerWidth>700?.18:.22)-actors.hero.element.offsetWidth*.65));
            archerRetreatOffset=Math.min(max,from+actors.hero.element.offsetWidth*.75);
            const depth=actors.hero.depth;
            // At the rear boundary, step across the road instead of jumping in place.
            const sideStep=archerRetreatOffset-from<actors.hero.element.offsetWidth*.20;
            const nextDepth=sideStep?(depth<=3?Math.min(5,depth+2):Math.max(1,depth-2)):depth;
            archerRetreatMotion={from,to:archerRetreatOffset,at:event.at,depth,toDepth:nextDepth};
            archerEvadeAt=event.at;actors.hero.lastKey=null;
          }
          addEffect('block','hero','hero',event.skill==='retreat'?'Отступление':'Уклонение',event.at);
        }
        else if(event.skill==='wolfRevive'){companionDeathAt=null;companion?.startSkill('revive',companionTime);addEffect('block','companion','companion','Возвращение',event.at);}
        else if(event.skill==='roar'){companion?.startSkill('howl',companionTime);addEffect('block','companion','companion','Рык',event.at);}
        else if(event.skill==='rendingBite')addEffect('heavy','companion',event.targetId,'Кровотечение',event.at);
        else if(event.skill==='arrowDance')addEffect('block','hero','hero','Танец стрел',event.at);
        else if(event.skill==='arrowRain')addEffect('block','hero','hero','Град стрел',event.at);
      }else if(event.type==='enemyWindup'){
        const actor=actors[event.sourceId];if(actor){actor.animation={at:event.at,duration:event.animationDuration};actor.dodgeWindupUntil=event.at+event.animationDuration;actor.moving=false;actor.lastKey=null;}
      }else if(event.type==='arrowLaunch'){
        const source=actors[event.sourceId];
        if(!event.dodgeShot){source.animation={at:event.at-event.animationDuration*arrowReleaseFrame/arrowPoseFrames,duration:event.animationDuration};source.lastKey=null;}
        const effect=addEffect('arrow',event.sourceId,event.targetId,null,event.at,{at:event.at,duration:event.impactAt-event.at,retreat:true});
        if(effect&&event.dodgeShot)effect.dodgeShot=true;
      }else if(event.type==='talentKnockback'){
        for(const id of event.targets){const actor=actors[id];if(!actor||actor.x==null)continue;const side=actor.x>=heroX?1:-1;actor.x+=side*actors.hero.element.offsetWidth*.65;actor.moving=false;actor.element.style.left=actor.x+'px';}
        pairContacted=false;projectFormation();
      }else if(event.type==='mageSkill'){
        addMageSkillEffect(event);
      }else if(event.type==='sphere'){
        if(event.absorbed>0){sphereHitAt=event.at;shatterBlockedProjectile(event);addEffect('block',event.sourceId,'hero',`Щит −${event.absorbed}`,event.at);}
      } else if (event.type === 'cast') {
        if(!event.shards&&!event.echo&&event.sourceId==='hero'&&event.magic==='ice')pendingIceImpacts.set(event.castId,{at:event.impactAt,targetId:event.targetId});
        const caster=actors[event.sourceId];
        if(event.sourceId==='dragon'&&event.breath){
          // One five-shot salvo must have ONE sustained open-jaw pose.
          // Individual pulse events may not restart/close the mouth.
          const spacing=window.EmberCombat.dragonBreath.spacing;
          const holdAfterLastShot=event.magic==='fire'?event.flightDuration+event.impactDuration:.22;
          if(event.burstIndex===0||!Number.isFinite(caster.breathUntil)
            ||event.at>caster.breathUntil){
            caster.breathStartedAt=event.at;
            caster.breathUntil=event.at+(event.magic==='fire'?0:(Math.max(1,event.burstCount)-1)*spacing)+holdAfterLastShot;
          }else{
            caster.breathUntil=Math.max(caster.breathUntil,event.at+holdAfterLastShot);
          }
        }else if(!event.shards&&!event.echo){
          caster.animation={at:event.at,duration:event.animationDuration||.66};
        }
        if(event.sourceId==='dragon'&&event.breath&&event.magic==='fire'&&dragonFlameImage&&window.EmberDragonFlame)addDragonBreath(event);else addSpell(event);
      } else if(event.type==='warriorSkill'&&event.skill==='shieldBash'){
        actors.hero.animation={at:event.at,duration:event.animationDuration,variant:'shieldBash',counter:true};
      } else if(event.type==='warriorSkill'&&swordSkillFrames[event.skill]){
        actors.hero.animation={at:event.at,duration:event.animationDuration,variant:event.skill,heavy:true,counter:false};
      } else if(event.type==='warriorStun'){
        addEffect('block','hero',event.targetId,'Оглушение',event.at);
      } else if (event.type === 'attack') {
        if(event.evaded&&event.targetId==='hero'&&event.projectile==='arrow'){
          const arrow=effects.find(effect=>targetsArcher(effect)&&effect.type==='arrow'&&effect.sourceId===event.sourceId&&Math.abs(effect.at+effect.duration-event.at)<1e-5);
          if(arrow){
            preserveIncomingAim(event.at);
            // Keep the original velocity: a missed arrow continues beyond
            // the old target point instead of disappearing on the hero.
            arrow.missUntil=event.at+.20;arrow.element.dataset.missed='true';
          }
        }
        if(event.sourceId==='hero'&&event.projectile==='arrow'&&event.arrowType&&!event.dot)addArcherArrowImpact(event);
        // Visual bow wind-up already began before impact. Do not restart it
        // at the moment the arrow reaches its target.
        if (!event.impact&&!event.dot&&!event.windup&&event.projectile!=='arrow'&&event.sourceId!=='companion')
          actors[event.sourceId].animation = {at:event.sourceId==='orc'?event.at:activeTime,duration:event.animationDuration || .66,
            variant:event.variant,heavy:event.heavy,counter:event.counter,swipe:event.dragonSwipe};
        if (event.impact) {
          const stream=effects.find(effect=>effect.type==='dragon-breath'&&effect.castIds.has(event.castId));
          if(stream){stream.lastImpactAt=event.at;stream.impacts++;stream.element.dataset.impacts=String(stream.impacts);}
          pendingIceImpacts.delete(event.castId);
          const spell=effects.find(effect=>effect.type==='spell'&&effect.castId===event.castId);
          if(spell){if(event.evaded){preserveIncomingAim(event.at);spell.element.dataset.missed='true';}spell.landed=true;spell.impactAt=event.at;spell.duration=event.at-spell.at+spell.impactDuration;}
        }
        if(!event.dot&&event.damage>0){
          if(event.targetId==='companion')companionHitAt=companionTime;
          else if(actors[event.targetId])actors[event.targetId].hitAt=activeTime;
        }
        // Round presentation only; preserve fractional damage in the battle engine.
        if(event.damage>0){const shown=Math.round(event.damage);addEffect(event.counter ? 'counter' : event.heavy ? 'heavy' : 'damage',event.sourceId,event.targetId,event.counter ? `Ответ −${shown}` : `−${shown}`,event.at);}
      } else if(event.type==='status'){
        syncFrozenActors(battle.getState());
      } else if (event.type === 'block') {
        actors.hero.blockAt = activeTime;actors.hero.blockStyle=event.skill==='bastion'?(event.projectile==='arrow'?'bastionArrow':'bastionMagic'):event.skill||'normal';actors.hero.lastKey=null;
        if(actors.hero.blockStyle==='bastionArrow')shatterBastionArrow(event);
        if(actors.hero.blockStyle==='bastionMagic')shatterBastionMagic(event);
        // The real LPC guard pose interrupts the swing; the following counter
        // starts its own animation instead of resuming a stale attack frame.
        actors.hero.animation = null;
        addEffect('block',event.sourceId,'hero',event.skill==='bastion'?'Оплот':event.skill==='strongShield'?'Крепкий щит':'Блок',event.at);
      } else if (event.type === 'death') {
        removeEffects(effect=>effect.type!=='dragon-breath'||effect.sourceId!==event.id&&effect.targetId!==event.id);
        if(event.id==='companion'){
          companionDeathAt=companionTime;
          $('#status').textContent='Боевой волк пал. Враги переключились на лучника.';
          continue;
        }
        clearStatus(actors[event.id]);
        if(event.id==='dragon'){
          // Boss death is authoritative. No flames, cast particles or
          // dragon-generated damage numbers may outlive the dragon sprite.
          removeEffects(effect=>effect.sourceId!=='dragon');
          actors.dragon.animation=null;
          actors.dragon.breathUntil=-1;
          actors.dragon.breathStartedAt=null;
        }
        for(const [id,impact]of pendingIceImpacts)if(impact.targetId===event.id)pendingIceImpacts.delete(id);
        removeEffects(effect=>effect.type!=='spell'||effect.targetId!==event.id||effect.landed);
        let rewardSaved = true, receivedReward = event.reward;
        if(event.id!=='hero'&&event.reward>0&&!paidDeaths.has(event.id)){
          paidDeaths.add(event.id);
          const award = (wolfDeathPreview||archerDemo||bastionIcePreview)?{ok:true,awarded:0}:progression.awardGold(event.reward,starterWeapon?.id==='wand'?10:0);
          rewardSaved = award.ok;
          if(award.ok){receivedReward=award.awarded;creditedRunGold+=receivedReward;if(receivedReward>0)addEffect('coin','hero',event.id,`+${receivedReward}`,event.at);}
        }
        $('#status').textContent = event.id === 'hero' ? 'Герой пал. Монеты за побеждённых врагов сохранены.' : rewardSaved ? `${actors[event.id].label} побеждён. +${receivedReward} монет.` : `${actors[event.id].label} побеждён. Не удалось сохранить награду — проверь доступ к хранилищу.`;
      } else if(event.type==='wave_clear'){
        removeEffects(effect=>effect.type!=='dragon-breath'&&(effect.type!=='spell'||effect.landed));
        beginSceneTransition('wave-out',event.at);
        $('#status').textContent=`Волна ${event.waveNumber} пройдена.`;
        updateControls();
      } else if(event.type==='wave'){
        prepareWave(battle.getState());talentUI?.render();
        // Reset actors under black, then fade while the new entrance walks in.
        // The engine clock is held during the entrance, so the fade follows
        // the local entrance clock instead of relying on combat time.
        beginSceneTransition('wave-in',event.at);
        $('#status').textContent=`Волна ${event.waveNumber} из ${event.waveCount}: ${event.enemies[0].type==='dragon'?'красный дракон':event.enemies.some(enemy=>enemy.type==='swordsman')?'два мечника и два лучника':event.enemies.length===2?'два лучника':event.enemies[0].type==='orc'?'орк':'один лучник'}.`;
        updateControls();
      } else if (event.type === 'end') {
        // Terminal transitions must not freeze a visible breath in place
        // while the result/auto-restart countdown is running.
        removeEffects(effect=>effect.sourceId!=='dragon'
          && (effect.type!=='spell'||effect.landed));
        pendingIceImpacts.clear();for(const actor of Object.values(actors))clearStatus(actor);
        restartRemaining=2;
        resultSummary=event.result==='victory'?`Все ${battle.getState().waveCount} волн пройдены. За бой: +${creditedRunGold} монет.`:`Герой пал. За бой сохранено: +${creditedRunGold} монет.`;
        $('#result-title').textContent = event.result === 'victory' ? 'Победа' : 'Поражение';
        beginSceneTransition(event.result,event.at);
        $('#replay-button').textContent = 'Начать сейчас'; resultPanel.hidden = true;
        $('#status').textContent = event.result === 'victory' ? `Победа. Следующий бой начнётся автоматически. Получено ${creditedRunGold} монет.` : 'Герой восстановится и начнёт бой заново. Заработанные монеты сохранены.';
        try { telegram?.HapticFeedback?.notificationOccurred(event.result === 'victory' ? 'success' : 'warning'); } catch {}
        removeEffects(effect=>effect.type!=='spell'||effect.landed);
        updateControls();
      }
    }
  }
  function drawDragon(actor,unit,state){
    if(!dragonSprites)return;
    const pose=companion?.getPose();
    const towardWolf=state.phase==='running'&&state.enemyTargetId==='companion'
      &&unit.hp>0&&Number.isFinite(pose?.x)
      &&Math.abs(actor.x-pose.x)<Math.max(145,actor.element.offsetWidth*2.2);
    // Descend visibly BEFORE swiping, and rise back up before breathing
    // fire at the hero. These are presentation coordinates only.
    const now=companionTime;
    const elapsed=actor.diveClock===null||actor.diveClock===undefined?0:
      Math.max(0,Math.min(.1,now-actor.diveClock));
    actor.diveClock=now;
    const desired=towardWolf?1:0;
    const current=actor.dive||0;
    actor.dive=Math.max(0,Math.min(1,current+Math.sign(desired-current)
      *Math.min(Math.abs(desired-current),elapsed*(desired?1.6:1.9))));
    const hoverHeight=Math.min(60,Math.max(30,actors.hero.element.offsetWidth*.7));
    const ageOfStrike=actor.animation?.swipe?activeTime-actor.animation.at:99;
    const lunge=ageOfStrike>=0&&ageOfStrike<.66
      ?Math.max(0,Math.sin(ageOfStrike/.66*Math.PI))*9:0;
    actor.element.style.setProperty('--dragon-hover',
      `${-hoverHeight*(1-actor.dive)
        +Math.sin(now*3.1)*(actor.dive>.95?.75:2)+lunge}px`);
    actor.element.dataset.dive=actor.dive>.92?'near-wolf':
      actor.dive>.08?'descending':'high';
    const age=actor.animation?activeTime-actor.animation.at:999;
    const ended=state.phase==='defeat'||state.phase==='victory';
    const hit=activeTime-actor.hitAt<.17;
    const breathing=unit.hp>0&&!ended
      &&(state.phase==='running'||state.phase==='paused')
      &&state.enemyTargetId==='hero'
      &&Number.isFinite(actor.breathUntil)
      &&activeTime+1e-7<actor.breathUntil;
    const attack=!ended&&unit.hp>0&&age>=0&&age<(actor.animation?.duration||0);
    // Breath overrides flapping, hit reactions and the gaps between casts.
    // Keep the actual open-mouth sprite through the last flame impact/fade.
    const kind=breathing?'breath':hit?'hit':attack?'attack':unit.hp>0?'fly':'idle';
    const frame=window.EmberDragon.frameAt(breathing?
      activeTime-(actor.breathStartedAt??activeTime)
      :hit?activeTime-actor.hitAt:attack?age:companionTime,
      kind,'left',reducedMotion.matches);
    actor.dragonFrame=frame;
    // Hover/dive transform is set above; never overwrite it with idle bob.
    const key=`${frame.direction}:${frame.frame}:${kind}`;
    if(actor.lastKey!==key){
      const geometry=window.EmberDragon.sheet;
      actor.canvas.width=geometry.frameWidth;actor.canvas.height=geometry.frameHeight;
      const ctx=actor.canvas.getContext('2d');
      window.EmberDragon.draw(ctx,dragonSprites,frame);
      actor.lastKey=key;
    }
    actor.element.dataset.motion=kind;
    actor.element.dataset.breathing=breathing?'true':'false';
    actor.element.dataset.facing='left';
    actor.element.classList.toggle('is-defeated',unit.hp<=0);
    actor.element.classList.toggle('is-target',unit.id===state.targetId);
    actor.element.classList.toggle('is-hit',!ended&&hit);
    actor.bar.querySelector('i').style.width=`${unit.hp/unit.maxHp*100}%`;
    actor.bar.setAttribute('aria-valuenow',unit.hp);
    actor.bar.setAttribute('aria-valuemax',unit.maxHp);
    actor.element.setAttribute('aria-label',
      `${unit.name}: ${unit.hp} из ${unit.maxHp} здоровья`);
    drawStatus(actor,unit,state);
  }
  // Approved eight-frame shield clip, assembled from the currently equipped
  // right-facing native LPC idle/guard poses (including all live overlays).
  // Eight-frame guard: fast raise, contact flash, recoil, recovery.
  // Keep the native LPC atlas, live equipment, and existing .28s timing.
  const guardFrames=[
    {kind:'idle',dx:0,dy:0},
    {kind:'block',dx:0,dy:0,shield:[34,32]},
    {kind:'block',dx:0,dy:0,shield:[35,29]},
    {kind:'block',dx:0,dy:0,shield:[35,29],spark:1,guardFlash:true},
    {kind:'block',dx:-3,dy:0,shield:[35,30],spark:2,guardFlash:true},
    {kind:'block',dx:-2,dy:0,shield:[34,30],spark:3,guardFlash:true},
    {kind:'block',dx:-1,dy:0,shield:[34,32]},
    {kind:'idle',dx:0,dy:0}
  ];
  // Strong shield: grounded stance; native LPC body and gear remain intact.
  const strongGuardFrames=guardFrames.map((pose,i)=>({...pose,dx:0,dy:0,strongPhase:i}));
  function paintStrongGuard(ctx,phase){
    if(phase<3||phase>5)return;
    // Short segmented golden crescent, facing the incoming melee strike.
    const wave=phase===3?[[49,21],[54,24],[57,28],[58,34],[57,40],[54,45],[49,48]]:
      phase===4?[[54,18],[58,22],[61,28],[62,34],[61,40],[58,47],[54,51]]:[];
    for(let i=1;i<wave.length;i++){
      const [x,y]=wave[i-1],[xx,yy]=wave[i];
      pixelLine(ctx,x,y,xx,yy,phase===3?'#a66d2f':'#936235',3);
      pixelLine(ctx,x,y,xx,yy,phase===3?'#ffe29a':'#cb984b',1);
    }
    if(phase===3)pixelLine(ctx,50,34,56,34,'#fff1b8',1);
    // Dust stays at the boot line; coarse opaque pixel clusters, not a halo.
    const dust=phase===3?[[19,59,4,2],[16,57,3,2],[38,59,5,2],[42,57,3,2],[13,60,3,1]]:
      phase===4?[[12,58,5,2],[10,55,3,2],[18,59,3,1],[43,58,6,2],[48,55,3,2],[50,60,3,1]]:
      [[8,59,3,1],[13,56,2,1],[49,57,2,1],[54,59,3,1]];
    ctx.fillStyle=phase===5?'#71614b':'#8f7958';
    for(const [x,y,w,h] of dust)ctx.fillRect(x,y,w,h);
    if(phase!==5){ctx.fillStyle='#c0a37a';for(const [x,y] of phase===3?[[17,57],[42,57],[22,59]]:[[11,55],[48,55],[45,58]])ctx.fillRect(x,y,2,1);}
  }
  const bashFrames=[
    {kind:'block',dx:0,dy:0,shield:[34,30]},
    {kind:'block',dx:-1,dy:1,shield:[33,30]},
    {kind:'block',dx:0,dy:1,shield:[34,30]},
    {kind:'block',dx:2,dy:0,shield:[38,30]},
    {kind:'block',dx:5,dy:0,shield:[40,30],spark:1},
    {kind:'block',dx:5,dy:0,shield:[40,30],spark:2},
    {kind:'block',dx:2,dy:0,shield:[36,30]},
    {kind:'block',dx:0,dy:0,shield:[34,30]}
  ];
  const guardShieldMask=[[24,26],[22,27],[22,28],[21,29],[21,29],[20,30],[20,30],[19,31],[19,31],[18,32],[18,32],[18,33],[18,32],[18,32],[18,31],[18,29],[18,28],[18,25]];
  function paintRaisedShield(ctx,walk,pose){
    // Copy the equipped heater shield face from its original walk atlas.
    if(pose.shield){
      ctx.save();
      ctx.translate(pose.shield[0]+17,pose.shield[1]);
      ctx.scale(-1,1);
      guardShieldMask.forEach(([left,right],y)=>{
        const width=right-left+1;
        ctx.drawImage(walk,left,3*64+34+y,width,1,left-18,y,width,1);
      });
      ctx.restore();
    }
    const x=pose.shield?Math.min(52,pose.shield[0]+14):48,y=pose.guardFlash?pose.shield[1]+8:35;
    if(pose.guardFlash){
      // Compact warm pixel spark at the leading edge of the raised shield.
      if(pose.spark===1){
        ctx.fillStyle='#d89335';
        for(const [dx,dy,w,h] of [[-6,0,13,1],[0,-6,1,13],[-4,-4,2,2],[4,-4,2,2],[-4,4,2,2],[4,4,2,2]])ctx.fillRect(x+dx,y+dy,w,h);
        ctx.fillStyle='#ffcf66';
        for(let n=-3;n<=3;n++){ctx.fillRect(x+n,y+n,1,1);ctx.fillRect(x+n,y-n,1,1);}
        ctx.fillRect(x-4,y,9,1);ctx.fillRect(x,y-4,1,9);
        ctx.fillStyle='#fff8d6';ctx.fillRect(x-1,y-1,3,3);
      }else if(pose.spark===2){
        ctx.fillStyle='#edb24f';
        for(const [dx,dy] of [[5,-5],[8,-2],[7,3],[3,6],[-3,-5]])ctx.fillRect(x+dx,y+dy,1,1);
      }else if(pose.spark===3){
        ctx.fillStyle='#ad7636';
        for(const [dx,dy] of [[9,-6],[10,4],[4,8]])ctx.fillRect(x+dx,y+dy,1,1);
      }
      return;
    }
    if(pose.spark===1){
      ctx.fillStyle='#f3b747';ctx.fillRect(x-4,y,10,1);ctx.fillRect(x,y-5,1,11);
      ctx.fillStyle='#ffe6a0';
      for(let n=-2;n<=2;n++){ctx.fillRect(x+n,y+n,1,1);ctx.fillRect(x+n,y-n,1,1);}
      ctx.fillStyle='#fff9da';ctx.fillRect(x-1,y-1,3,3);
    }else if(pose.spark===2){
      ctx.fillStyle='#e6a64d';for(const [dx,dy] of [[4,-4],[6,1],[2,5]])ctx.fillRect(x+dx,y+dy,1,1);
    }
  }
  // Original approved preview pose parameters. Rebuild the clip with live
  // equipment rather than loading a baked-in skin or weapon.
  const swordSkillFrames={
    swordThrust:[null,[-1,-1,1,37,45,5],[1,0,1,40,42,-3],[4,3,0,48,40,0],[5,3,0,48,40,0],[2,1,0,43,42,12],null],
    swordOverhead:[null,[-1,-1,0,37,30,-95],[-1,0,0,39,22,-95],[1,1,0,42,26,-65],[3,2,1,45,39,28,[-80,30]],[2,1,1,43,47,70,[10,70]],null],
    swordDouble:[null,[-1,0,0,38,33,-75],[2,2,1,45,43,35,[-70,35]],[0,0,1,40,46,100],[-1,0,0,37,47,135],[3,2,0,46,35,-35,[110,-35]],[1,0,0,42,37,-20],null],
    swordCleave:[null,[-2,-1,1,33,43,150],[-1,0,1,35,42,130],[1,2,1,42,42,70,[155,70]],[3,2,0,46,38,-15,[85,-15]],[2,1,0,43,34,-45,[-5,-45]],null]
  };
  // Approved raster artwork, reduced to a transparent 5 x 48px atlas.
  const bloodlustAtlasData='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAPAAAAAwCAMAAAAYYwcUAAAASFBMVEUAAACZFChvEiFiGypeGylnGynZGyyeFymgFynkXluWGizxnZT77OPIICmtTVeeN0TRIy7MMTQ6Eh6NOkTeSDn7xrbNNUT5iHK8weggAAAAGHRSTlMA8uldKZ77XCn5n/b8XN/iK5ZJruf8/Pwxbk01AAAFcklEQVR42u1Z25LjKgw0BiyBJ3bu8/9/upKAXBwblKqpOmd3wttMhK1WSy2Bu+6zPuuzPuuzPus/Xbv9L8N73v0uwPDX4sVDAB3EiP8GV7jTAMFuKGbO/V9ct/HOlWu6hU9Jaa2tbjiEbG597+UFjQ0/sJoY3CNVrgEBz4fnh1vvK/Y5luj7vo+AtCxtsFrfj2rDI/t9Q+raQbG8bpibmZzsk6HzvpVDfW96Wd4TatvcUFAwjuNRExYOfFq2XT/kcXHHC722TgE9vC/LO9phqwDwbp22oFMizpHV2hXMAmHT8B6d7A6bbmc15cLNc2OMRKmK2D3ATRsIMf40YleYKBxXKc4/Ft7sdoBKJhdTQcAv2CxLrliqXEjxNAkydK53P83x7X2CeA3w6xDgcpZuVP2Twjp/58zRT8uHw0I+EJL9QDti1/V6EAJY29S4PAXwCt6VycFnilWPp9oU/w0BfiFhgGXKMWKTNlA++zcZVpt7LrJVe4QtObWax5MJMOAhAV6MzOHwHFxWZzACmDeg9Xp6vX8DsCSpV5szZxuAcRkZj7H475YZvZNq2T+cFHwPkPDSjh7004eVmnyDYPLHKgvAYVKVVW+ectSyBsVY/N9QlUeNoEdHSYjAG/wbFexPXg2AiZg3AKzkDmmvuTLgFd8XOUozVOKL/TcK9yPXCtsHwtvrDxSU+yevAkBp5iih58lowsmzhOecC+TOSsW8FHzO5/DNhDXiiKnc2f48BlYtUFPsT50KL0kb9T9iLMx9VRB3hyJB4lK4ckLY6vlH8EPCe2H/YVPVU+/ykAV6GC7jIDIdlW3Jz9NJGxxvLeGdTP3RgDcZYryBnLHVCPFxD7l8CUD4Yv/jNl9E7p4wS/mS/fnyJRlN5wgdYD+HSYuXdYUBKEOJwu/IglLDC6xEmOBmvITGN6pXzCk+ly+pABq1wOvwdpO2YXNH1eO1wIobxg3JWkIwMeFlvni2bDUKkSu2TwndA6pkyE/j1Hdv4B3VeKXDhIsWr5TjmPC2NJrkStrR8J3x8iitotcwXt1RyXH7nQivQcXdAHpJuZH59c1+sc/yfMl01TsMFnkOFJ9vwWug7b/jdB5H45uWWaA5ncfJxPZQziNBL/SOore1xhUf2lF2n3fgfgFS8hW5H0Hu1kzvRVq2Ma17S766sEJvs78zACsHWzLvjGkcK+wtOETvV2Dv0S1nyHubZjYBYqb3S9ynf2B3XszNfK0D3I9MLNPJRdJZ8EY6K7p6PyUElJ5Tk14KbDmzNemVk54tJ7wwjuIMKyIMuHGISmprcvWmfGaGd4sKh7LB5NMC2Y+ZXhasw1BNZgI8k//NbiRXLQKBxDmYCPVccPmihny4jlztRFZKRVw9wz9UY2GLle7lLcBjCHEU0yxpklgluPw3YDxDfeQ7dTQ9NNuWu4nzFMLMb63HhuvdZnoTXLBbDd3dZkluXQUuZfeKYLExPZ7Pgn0JT2FXisY3hOI0TVOnPDyyOM8Mt3Gcck+zVRClRdx86MPsTLlfajfGNX0uMyak2w0Ozx0uCfQeLDbgqkdJgTtNc7Rq8wy3rfydjM7hu8DlYbrWjGKGe0N7iDTCATbOL/N8Olmnh2tmQqs8OTK9V0qGqJkCUOaSEK40OD9uWP/2me5y2D5TG2GPANg6rlHdq+8FWH/owf6d6LDq3L3ABtxB0CqigzbDHe55rLpUtup7unQzCW/YS4sEp7Wm0BxY1fKotatnTm5f9ALKY2aX9+xfrkBWS191zLfqG5ASnSd7qHUJieVNZw47uew8VBONj0IywPAhMgcpyuUW/sTHcPfmR8jXL2W1T9SLr0zp7F+xPx7XNTjVOv4jH4o/67M+67N+yfoDuIYtW7uBAcEAAAAASUVORK5CYII=';
  let bloodlustAtlas=null;
  function bloodlustTrailPose(variant,cell,frames,specialPose){
    if(variant==='shieldBash')return null;
    if(specialPose){
      if(variant==='swordThrust'){
        if(cell===3||cell===4)return {x:50,y:39,size:42,angle:-.85,alpha:cell===3?.85:.45};
        return null;
      }
      if(!specialPose[6])return null;
      const [dx,lean,crouch,hx,hy,angle]=specialPose;
      return {x:dx+hx+lean+10,y:crouch+hy-6,size:54,angle:variant==='swordDouble'&&cell===5?-.6:variant==='swordOverhead'?.3:variant==='swordCleave'?-.35:0,alpha:cell===5&&variant!=='swordDouble'?.5:1};
    }
    if(['swordThrust','swordOverhead','swordDouble','swordCleave'].includes(variant))return null;
    const p=cell/Math.max(1,frames-1);
    if(p<.3||p>.85)return null;
    return {x:55,y:35,size:54,angle:variant==='backslash'?-.45:variant==='halfslash'?.2:0,alpha:p>.65?.55:1};
  }
  function paintBloodlustTrail(ctx,atlas,stacks,origin,pose){
    if(!atlas||!pose||stacks<1||stacks>5)return;
    ctx.save();ctx.imageSmoothingEnabled=false;ctx.globalAlpha=pose.alpha;
    ctx.translate(origin+pose.x,origin+pose.y);ctx.rotate(pose.angle);
    ctx.drawImage(atlas,(stacks-1)*48,0,48,48,-pose.size/2,-pose.size/2,pose.size,pose.size);ctx.restore();
  }
  function tintBloodlustBlade(ctx,stacks,ox=0,oy=0){
    if(!stacks)return;
    // The LPC sword mask is shared with the special-attack blade extraction.
    // Preserve transparency and hue detail; tint metallic pixels only.
    const im=ctx.getImageData(ox+39,oy+43,17,13),d=im.data,weight=.12+.10*stacks;
    for(const [y,l,r] of swordPixelRuns)for(let x=l;x<=r;x++){
      const i=((y-43)*17+x-39)*4;if(!d[i+3])continue;
      const max=Math.max(d[i],d[i+1],d[i+2]),min=Math.min(d[i],d[i+1],d[i+2]);
      if(max<60||max-min>max*.38)continue;
      d[i]=Math.round(d[i]+(255-d[i])*weight);d[i+1]=Math.round(d[i+1]*(1-weight*.75));d[i+2]=Math.round(d[i+2]*(1-weight*.63));
    }
    ctx.putImageData(im,ox+39,oy+43);
  }
  const swordPixelRuns=[[43,40,42],[44,39,42],[45,39,41],[46,39,41],[47,39,43],[48,39,45],[49,41,47],[50,43,49],[51,45,51],[52,47,53],[53,49,55],[54,51,55],[55,53,55]];
  function scratch(actor,key){
    const c=actor[key]||(actor[key]=document.createElement('canvas'));c.width=c.height=64;
    const ctx=c.getContext('2d');ctx.imageSmoothingEnabled=false;ctx.clearRect(0,0,64,64);return {c,ctx};
  }
  function pixelLine(ctx,x0,y0,x1,y1,color,width=1){
    ctx.fillStyle=color;const steps=Math.max(Math.abs(x1-x0),Math.abs(y1-y0),1),off=Math.floor((width-1)/2);
    for(let i=0;i<=steps;i++)ctx.fillRect(Math.round(x0+(x1-x0)*i/steps)-off,Math.round(y0+(y1-y0)*i/steps)-off,width,width);
  }
  function drawSwordSkill(ctx,actor,pose,origin,rageStacks=0){
    const source=actor.images.idle.image,body=scratch(actor,'swordSkillBody'),blade=scratch(actor,'swordSkillBlade');
    const gearPose=equipmentArt?{equipped:equipment.getState(),colors:equipment.getColors(),row:3,frame:0,kind:'idle',variant:null,tile:64,origin:0}:null;
    if(gearPose)equipmentArt.drawBack(body.ctx,gearPose);
    body.ctx.drawImage(source,0,192,64,64,0,0,64,64);
    if(gearPose)equipmentArt.draw(body.ctx,gearPose);
    if(!pose){tintBloodlustBlade(body.ctx,rageStacks);ctx.drawImage(body.c,0,0,64,64,origin,origin,64,64);return;}
    // Sample the actual sleeve and skin palette before moving the sword.
    const sample=(x,y,fallback)=>{const a=body.ctx.getImageData(x,y,1,1).data;return a[3]?'rgb('+a[0]+','+a[1]+','+a[2]+')':fallback;};
    const cloth=sample(37,39,'#b7996a'),shade=sample(36,42,'#b78c41'),outline=sample(39,40,'#3e2613'),skin=sample(34,28,'#e4a47c'),light=sample(34,24,'#f9d5ba');
    for(const [y,l,r] of swordPixelRuns){const w=r-l+1;blade.ctx.drawImage(source,l,192+y,w,1,l,y,w,1);body.ctx.clearRect(l,y,w,1);}
    tintBloodlustBlade(blade.ctx,rageStacks);
    const [dx,lean,crouch,hx,hy,angle,trail]=pose,bx=origin+dx,by=origin+crouch;
    for(let y=0;y<64;y++){
      const shift=Math.round(lean*Math.max(0,Math.min(1,(52-y)/15))),oy=by+y-Math.round(crouch*Math.max(0,Math.min(1,(y-46)/16)));
      ctx.drawImage(body.c,0,y,64,1,bx+shift,oy,64,1);
    }
    const sx=bx+37+lean,sy=by+39,x=bx+hx+lean,y=by+hy;
    pixelLine(ctx,sx,sy,x,y,outline,6);pixelLine(ctx,sx,sy,x,y,cloth,4);pixelLine(ctx,sx,sy+1,x,y+1,shade);
    ctx.fillStyle=skin;ctx.fillRect(x-1,y-1,4,4);ctx.fillStyle=light;ctx.fillRect(x,y-1,1,1);
    if(trail){for(let i=0;i<24;i++){const a=(trail[0]+(trail[1]-trail[0])*i/24)*Math.PI/180,b=(trail[0]+(trail[1]-trail[0])*(i+1)/24)*Math.PI/180;const u=Math.round(x+19*Math.cos(a)),v=Math.round(y+19*Math.sin(a)),w=Math.round(x+19*Math.cos(b)),z=Math.round(y+19*Math.sin(b));pixelLine(ctx,u,v,w,z,'#998b63',3);pixelLine(ctx,u,v,w,z,'#e5d8b3',2);if(i>=17)pixelLine(ctx,u,v,w,z,'#fff4d8');}}
    ctx.save();ctx.translate(x,y);ctx.rotate((angle-29)*Math.PI/180);ctx.drawImage(blade.c,0,0,64,64,-40,-46,64,64);ctx.restore();
  }
  function drawActor(id, state) {
    const actor = actors[id], unit = id === 'hero' ? state.hero : state.enemies.find(enemy=>enemy.id===id);
    if(!unit){actor.element.hidden=true;clearStatus(actor);return;}
    actor.element.hidden=false;
    if(id==='dragon'){drawDragon(actor,unit,state);return;}
    if (!actor.images.idle) return;
    const frozen=syncFrozenPose(actor,unit,state);
    const age = actor.animation ? activeTime - actor.animation.at : 100;
    const ended = ['victory','defeat'].includes(state.phase);
    const walkingOut=id==='hero'&&(sceneTransition?.phase==='wave-out'||sceneTransition?.phase==='victory');
    const distance = id === 'hero' ? walkDistance : actor.distance;
    const walking = (id==='hero'?heroMoving:actor.moving) && distance > 0 && unit.hp > 0 && (!ended||walkingOut) && !reducedMotion.matches && actor.images.walk?.frames > 1;
    const preBastion=id==='hero'&&!ended&&unit.hp>0&&effects.some(e=>['arrow','spell','dragon-breath'].includes(e.type)&&e.bastionBlock&&e.targetId==='hero'&&(e.type!=='arrow'?e.impactAt:e.at+e.duration)-activeTime>0&&(e.type!=='arrow'?e.impactAt:e.at+e.duration)-activeTime<=.11);
    const blocking = (!walking||preBastion) && !ended && unit.hp > 0 && !reducedMotion.matches && actor.images.block && (preBastion||activeTime - actor.blockAt < .28/(state.hero.attackSpeed||1));
    const evading=id==='hero'&&starterWeapon?.id==='bow'&&!!actor.images.dodge&&!ended&&!walkingOut&&unit.hp>0&&!reducedMotion.matches&&activeTime>=archerEvadeAt&&activeTime-archerEvadeAt<dodgeTiming.duration;
    const attacking = !evading&&!walking && !blocking && !ended && age >= 0 && age < (actor.animation?.duration || 0) && unit.hp > 0 && !reducedMotion.matches;
    const kind = evading ? 'dodge' : walking ? 'walk' : blocking ? 'block' : attacking ? 'attack' : 'idle';
    const skillClip=attacking&&actor.images.skills?.[actor.animation.skillClip];
    const swordClip=id==='hero'&&attacking?swordSkillFrames[actor.animation?.variant]:null;
    const swordFrame=swordClip?Math.min(swordClip.length-1,Math.max(0,Math.floor(age/actor.animation.duration*swordClip.length))):-1;
    const blockFrame=blocking?Math.min(7,Math.max(0,Math.floor((activeTime-actor.blockAt)*8/(.28/(state.hero.attackSpeed||1))))):-1;
    const bashing=attacking&&actor.animation?.variant==='shieldBash';
    const bashFrame=bashing?Math.min(7,Math.max(0,Math.floor(age/actor.animation.duration*8))):-1;
    const arrowGuard=blocking&&(preBastion||actor.blockStyle==='bastionArrow'||actor.blockStyle==='bastionMagic');
    const guard=bashing?bashFrames[bashFrame]:arrowGuard?{kind:blockFrame>=7&&!preBastion?'idle':'block',dx:0,dy:0,...(blockFrame>=7&&!preBastion?{}:{shield:[34,29]})}:blockFrame>=0?(actor.blockStyle==='strongShield'?strongGuardFrames:guardFrames)[blockFrame]:null;
    const descriptor = guard?actor.images[guard.kind]:skillClip || attacking && actor.images.attacks?.[actor.animation.variant] || actor.images[kind];
    // LPC directions: 0=back, 1=left, 2=front, 3=right.
    // When moving toward a hero/wolf on the left, Orc must use the LEFT
    // profile (row 1), not the front-facing row 2.
    const defender=state.enemyTargetId==='companion'?companion?.getPose():null;
    const facingTargetX=defender?.x??heroX;
    const enemyFacing=['archer','swordsman'].includes(actor.type)?(facingTargetX>actor.x?3:1):descriptor.row;
    const row = evading||skillClip?0:walking&&!arrowGuard ? (id==='hero'?walkDirection:actor.direction) : enemyFacing;
    const tile = swordClip?128:descriptor.tile || 64, origin = swordClip?32:descriptor.origin || 0;
    const cell = swordClip?swordFrame:guard ? 0 : evading ? dodgeArt.frameAt(activeTime-archerEvadeAt,dodgeTiming) : walking ? 1 + Math.floor((distance / .75 % 1) * 8) : attacking ? Math.min(descriptor.frames-1,Math.floor((age+(actor.animation?.arrowCue?1e-6:0)) / actor.animation.duration * descriptor.frames)) : Number.isInteger(descriptor.still) ? descriptor.still : id === 'hero' && auto && unit.hp > 0 && !ended && !reducedMotion.matches ? Math.floor(activeTime / .65) % 2 : 0;
    const rageStacks=id==='hero'&&starterWeapon?.id==='sword'&&!ended&&unit.hp>0?Math.max(0,Math.min(5,state.warriorRage?.stacks||0)):0;
    const rageTrail=attacking&&!bashing&&!reducedMotion.matches&&rageStacks?bloodlustTrailPose(actor.animation?.variant,cell,swordClip?.length||descriptor.frames,swordClip?.[swordFrame]):null;
    if(id==='hero'){actor.element.dataset.bloodlustStacks=String(rageStacks);actor.element.dataset.bloodlustTrail=String(Boolean(rageTrail&&bloodlustAtlas));}
    const key = `${rageStacks}-${kind}-${descriptor.image.src}-${cell}-${row}-${tile}-${origin}-${blockFrame}-${arrowGuard?'bastionArrow':blocking?actor.blockStyle||'normal':''}-${bashFrame}-${swordClip?actor.animation.variant:''}`;
    if (!frozen&&actor.lastKey !== key) {
      actor.canvas.width = tile; actor.canvas.height = tile;
      const ctx = actor.canvas.getContext('2d'); ctx.clearRect(0,0,tile,tile); ctx.imageSmoothingEnabled = false;
      if(swordClip)drawSwordSkill(ctx,actor,swordClip[swordFrame],origin,rageStacks);
      else {
      if(guard){ctx.save();ctx.translate(guard.dx,guard.dy);}
      const gearPose=id==='hero'&&equipmentArt?{equipped:equipment.getState(),colors:equipment.getColors(),row,frame:cell,kind:guard?guard.kind:kind,
        variant:attacking?(actor.animation?.variant||'slash'):null,tile,origin}:null;
      if(gearPose)equipmentArt.drawBack(ctx,gearPose);
      ctx.drawImage(descriptor.image,cell*tile,row*tile,tile,tile,0,0,tile,tile);
      if(gearPose)equipmentArt.draw(ctx,gearPose);
      if(guard){paintRaisedShield(ctx,actor.images.walk.image,guard);ctx.restore();if(guard.strongPhase!==undefined)paintStrongGuard(ctx,guard.strongPhase);}
      }
      if(rageStacks){
        if(!swordClip&&!attacking&&!walking&&!guard&&row===3&&tile===64)tintBloodlustBlade(ctx,rageStacks);
        if(rageTrail)paintBloodlustTrail(ctx,bloodlustAtlas,rageStacks,origin,rageTrail);
      }
      actor.lastKey = key;
      actor.canvas.style.width = `${tile / 64 * 100}%`; actor.canvas.style.height = `${tile / 64 * 100}%`;
      actor.canvas.style.left = `${-origin / 64 * 100}%`; actor.canvas.style.top = `${-origin / 64 * 100}%`;
    }
    if(!frozen){
      actor.poseAge=age;actor.poseAnimation=actor.animation;
      actor.element.dataset.motion = kind;
      if(id==='hero')actor.element.dataset.skillAnimation=skillClip?.skill||'';
      actor.element.dataset.attack = attacking ? actor.animation.variant || 'basic' : '';
      actor.element.dataset.counter = String(Boolean(attacking && actor.animation.counter));
      actor.element.classList.toggle('is-heavy',Boolean(attacking && actor.animation.heavy));
      actor.element.classList.toggle('is-blocking',Boolean(blocking));
      if(id==='hero'){actor.element.dataset.blockFrame=blocking?String(blockFrame):'';actor.element.dataset.bashFrame=bashing?String(bashFrame):'';actor.element.dataset.swordSkillFrame=swordClip?String(swordFrame):'';}
    }
    actor.element.classList.toggle('is-defeated',unit.hp <= 0);
    actor.element.classList.toggle('is-target',id === state.targetId);
    actor.element.classList.toggle('is-hit',!ended && !blocking && !reducedMotion.matches && activeTime - actor.hitAt < .16);
    actor.bar.querySelector('i').style.width = `${unit.hp / unit.maxHp * 100}%`;
    actor.bar.setAttribute('aria-valuenow',unit.hp);
    actor.bar.setAttribute('aria-valuemax',unit.maxHp);
    actor.element.setAttribute('aria-label', `${unit.name}${id === 'hero' && loadout ? `, ${starterWeapon.name}, наряд ${starterOutfit.name}, ${loadouts.color(loadout.outfitColor).name}${starterWeapon?.id==='wand'?', огонь и лёд':''}` : ''}: ${unit.hp} из ${unit.maxHp} здоровья`);
    if(id==='hero'&&starterWeapon?.id==='bow'){
      actor.canvas.style.transform='';
      actor.element.dataset.evading=String(evading);
      actor.element.classList.toggle('is-arrow-dance',!ended&&!!state.archerEffects?.dance);
    }
    drawStatus(actor,unit,state);
  }
  function prepareWave(state) {
    removeEffects(()=>false);
    pendingIceImpacts.clear();
    cuedArrows.clear();
    heroX=null;archerRetreatOffset=0;archerRetreatMotion=null;archerEvadeAt=-10;fieldWidth=null;walkDistance=0;walkDirection=3;moving=heroMoving=false;
    const deadWolf=state.companion?.hp===0;
    const arrivingWithWolf=deadWolf&&wolfCarry?.stage==='walk'&&ensureCarryAtlas()&&!reducedMotion.matches;
    wolfCarry=arrivingWithWolf?{stage:'entry',age:0}:null;
    companionTime=0;companionDeathAt=deadWolf?-1:null;companionHitAt=-10;
    companion?.reset();
    pairContacted=false;previousSeparation=null;contactTarget=null;previousTargetSeparation=null;
    for(const actor of Object.values(actors)){
      clearStatus(actor);actor.poseAnimation=null;actor.poseAge=100;
      actor.x=null;actor.distance=0;actor.moving=false;actor.direction=1;
      actor.depth=actor.defaultLane;
      actor.animation=null;actor.dodgeWindupUntil=-1;actor.hitAt=-10;actor.blockAt=-10;actor.blockStyle='normal';actor.lastKey=null;
      if(actor.type==='dragon'){
        actor.dive=0;actor.diveClock=null;
        actor.breathStartedAt=null;actor.breathUntil=-1;
      }
    }
    beginHeroEntrance();
    updateMovement(0,state);
    if(deadWolf&&!arrivingWithWolf)companion?.placeFallen(battlefield.clientWidth*(window.innerWidth>700?.18:.22)-actors.hero.element.offsetWidth*.83,3,3);
  }
  // Range holds only melee cooldowns; archers shoot throughout the approach.
  function currentRetreatOffset(){
    if(!archerRetreatMotion)return archerRetreatOffset;
    const motion=archerRetreatMotion,age=Math.max(0,activeTime-motion.at);
    // Most displacement happens before the reserved impact at +.32s.
    const progress=reducedMotion.matches?1:dodgeArt.offset(age*1.4,dodgeTiming);
    actors.hero.depth=motion.depth+(motion.toDepth-motion.depth)*progress;
    if(age>=dodgeTiming.duration||reducedMotion.matches){archerRetreatMotion=null;return archerRetreatOffset;}
    return motion.from+(motion.to-motion.from)*progress;
  }
  function updateMovement(dt,state) {
    const activeIds=new Set(state.enemies.map(enemy=>enemy.id));
    for(const id of Object.keys(enemyDefinitions))actors[id].element.hidden=!activeIds.has(id);
    const width=battlefield.clientWidth;
    if(!width)return 0;
    const heroSize=actors.hero.element.offsetWidth;
    const home=width*(window.innerWidth>700?.18:.22)-(starterWeapon?.id==='bow'?currentRetreatOffset():0);
    if(heroX===null)heroX=home;
    for(const id of Object.keys(enemyDefinitions))if(actors[id].x===null)actors[id].x=width*actors[id].spawn;
    const resized=fieldWidth&&fieldWidth!==width;
    if(resized){const ratio=width/fieldWidth;heroX*=ratio;for(const id of Object.keys(enemyDefinitions))actors[id].x*=ratio;}
    fieldWidth=width;
    // The second zero-dt reconciliation in advanceBattleFrame must NOT
    // erase movement flags set when the Orc physically walked this frame.
    // That erased his walk animation and made him appear to slide.
    if(dt>0){
      moving=heroMoving=false;
      for(const id of Object.keys(enemyDefinitions))actors[id].moving=false;
    }
    let usedTime=0;
    const canMove=(state.phase==='running'||(state.phase==='paused'&&state.completedWaves===state.waveIndex))&&state.hero.hp>0;
    if(heroEntrance){
      // Use battlefield-relative coordinates to keep the intro at the same
      // percentage through a rotation/resize. No CSS transform blur.
      const from=-heroSize/2; // center just outside the leftmost visible pixel
      const previousX=heroX;
      if(reducedMotion.matches){
        heroEntrance=null;heroX=home;
      }else{
        usedTime=canMove?Math.min(dt,Math.max(0,heroEntranceDuration-heroEntrance.elapsed)):0;
        heroEntrance.elapsed=Math.min(heroEntranceDuration,heroEntrance.elapsed+usedTime);
        heroX=from+(home-from)*(heroEntrance.elapsed/heroEntranceDuration);
        if(usedTime>0)walkDistance+=Math.abs(heroX-previousX)/heroSize;
        walkDirection=3;
        moving=heroMoving=canMove&&heroEntrance.elapsed<heroEntranceDuration;
        if(heroEntrance.elapsed>=heroEntranceDuration-1e-8)heroEntrance=null;
      }
      actors.hero.element.style.left=`${heroX}px`;
      for(const id of Object.keys(enemyDefinitions))actors[id].element.style.left=`${actors[id].x}px`;
      projectFormation();
      return usedTime;
    }
    // Mixed wave: both swordsmen approach the current defender, while archers stay at their spawn points.
    const swords=state.enemies.filter(unit=>unit.type==='swordsman'&&unit.hp>0);
    if(canMove&&swords.length){
      if(ranged)heroX=home;
      else if(state.targetId){
        const target=actors[state.targetId],gap=target.x-heroX-heroSize*.23-target.element.offsetWidth*.34;
        if(Math.abs(gap)>.01){
          const step=Math.sign(gap)*Math.min(Math.abs(gap),reducedMotion.matches?Math.abs(gap):heroSize*.85*dt);
          const oldDepth=actors.hero.depth;
          heroX+=step;actors.hero.depth+=(target.depth-actors.hero.depth)*Math.min(1,Math.abs(step/gap));
          if(!reducedMotion.matches){walkDistance+=Math.hypot(step,(actors.hero.depth-oldDepth)*laneStep)/heroSize;heroMoving=moving=Math.abs(step)>.001;if(heroMoving)usedTime=dt;}
          if(step)walkDirection=step>0?3:1;
        }else if(dt>0){actors.hero.depth=target.depth;}
      }
      const wolf=state.enemyTargetId==='companion',pose=wolf?companion?.getPose():null;
      const defenderX=pose?.x??(wolf?heroX-heroSize*.83:heroX),defenderDepth=pose?.depth??actors.hero.depth;
      const contact=window.EmberCompanion?.contact||{enemy:.56,companion:.18};
      for(const unit of swords){
        const enemy=actors[unit.id],size=enemy.element.offsetWidth;
        const separation=wolf?size*contact.enemy+heroSize*contact.companion:heroMeleeSeparation(state,heroSize,size);
        const side=enemy.x>=defenderX?1:-1;
        const goal=defenderX+side*separation;
        if(!wolf&&state.hero.sphere?.hp>0&&Math.abs(enemy.x-defenderX)<separation)enemy.x=goal;
        if(isFrozen(unit,state)||activeTime<(enemy.dodgeWindupUntil??-1))continue;
        const gap=goal-enemy.x;
        const depthGoal=Math.max(1,Math.min(5,defenderDepth+(unit.id===state.targetId?0:.75)));
        const step=Math.sign(gap)*Math.min(Math.abs(gap),reducedMotion.matches?Math.abs(gap):size*.85*dt);
        const oldDepth=enemy.depth;
        if(Math.abs(gap)>.01){enemy.x+=step;enemy.depth+=(depthGoal-enemy.depth)*Math.min(1,Math.abs(step/gap));}
        else if(dt>0)enemy.depth=depthGoal;
        if(!reducedMotion.matches&&dt>0){enemy.distance+=Math.hypot(step,(enemy.depth-oldDepth)*laneStep)/size;enemy.moving=Math.abs(step)>.001;if(enemy.moving)usedTime=dt;}
        if(Math.abs(step)>1e-6)enemy.direction=step>0?3:1;
      }
      actors.hero.element.style.left=`${heroX}px`;
      for(const id of Object.keys(enemyDefinitions))actors[id].element.style.left=`${actors[id].x}px`;
      projectFormation();return usedTime;
    }
    // Only melee enemies chase the wolf or hero; ranged enemies fire from their positions.
    if(canMove&&ranged&&state.companion){
      const pose=state.enemyTargetId==='companion'?companion?.getPose():null;
      const defenderX=pose?.x??(state.enemyTargetId==='companion'?heroX-heroSize*.83:heroX);
      const defenderDepth=state.enemyTargetId==='companion'?(pose?.depth??actors.hero.depth):actors.hero.depth;
      heroX=home;
      for(const unit of state.enemies){
        if(unit.hp<=0)continue;
        const enemy=actors[unit.id];
        if(unit.projectile!=='melee')continue; // Archers and dragon hold their ranged positions.
        const enemySize=enemy.element.offsetWidth;
        // Exact shared stopping distance with the wolf's pursuit logic:
        // wolf.destination = enemy.x - (enemySize*.32 + wolfSize*.18).
        // Different distances make both actors endlessly walk past contact.
        const wolfContact=window.EmberCompanion?.contact||{enemy:.56,companion:.18};
        const separation=state.enemyTargetId==='companion'
          ?enemySize*wolfContact.enemy+heroSize*wolfContact.companion
          :heroMeleeSeparation(state,heroSize,enemySize);
        const goalX=defenderX+separation;
        if(state.enemyTargetId!=='companion'&&state.hero.sphere?.hp>0&&enemy.x<goalX)enemy.x=goalX;
        const gap=goalX-enemy.x;
        if(isFrozen(unit,state)||activeTime<(enemy.dodgeWindupUntil??-1))continue;
        const speed=enemySize*.85;
        const distance=reducedMotion.matches?Math.abs(gap):Math.min(Math.abs(gap),speed*dt);
        const step=Math.sign(gap)*distance;
        if(Math.abs(gap)>.01){
          const oldDepth=enemy.depth;
          const fraction=Math.min(1,distance/Math.abs(gap));
          enemy.x+=step;
          enemy.depth+=(defenderDepth-enemy.depth)*fraction;
          if(!reducedMotion.matches){
            enemy.distance+=Math.hypot(distance,(enemy.depth-oldDepth)*laneStep)/enemySize;
            if(dt>0){
              enemy.moving=distance>.001&&Math.abs(goalX-enemy.x)>.01;
              if(enemy.moving)usedTime=dt;
            }
          }
          // The battle engine reconciles formation again with dt=0.
          // A zero-length step is NOT rightward movement: preserve the
          // last real heading so Orc faces its target during every walk.
          if(Math.abs(step)>1e-6)enemy.direction=step>0?3:1;
        }else{
          // Exact contact aligns their feet on the same ground lane.
          enemy.depth=defenderDepth;
        }
      }
      actors.hero.element.style.left=`${heroX}px`;
      for(const id of Object.keys(enemyDefinitions))actors[id].element.style.left=`${actors[id].x}px`;
      projectFormation();
      return usedTime;
    }
    const melee=state.enemies.find(enemy=>enemy.type==='orc'&&enemy.hp>0);
    if(canMove&&melee){
      const enemy=actors[melee.id],enemySize=enemy.element.offsetWidth;
      if(ranged)heroX=home;
      const separation=heroMeleeSeparation(state,heroSize,enemySize);
      let gap=enemy.x-heroX-separation;
      if(gap<0||(pairContacted&&(resized||(!state.hero.sphere&&separation!==previousSeparation)))){
        if(ranged)enemy.x=heroX+separation;
        else{const middle=(heroX+enemy.x)/2;heroX=middle-separation/2;enemy.x=middle+separation/2;}
        gap=0;
      }
      previousSeparation=separation;
      if(gap>.01&&activeTime>=(enemy.dodgeWindupUntil??-1)){
        const heroSpeed=ranged?0:heroSize*.85,enemySpeed=isFrozen(melee,state)?0:enemySize*.85,closingSpeed=heroSpeed+enemySpeed;
        usedTime=reducedMotion.matches||!closingSpeed?0:Math.min(dt,gap/closingSpeed);
        const time=reducedMotion.matches&&closingSpeed?gap/closingSpeed:usedTime;
        const heroStep=heroSpeed*time,enemyStep=enemySpeed*time;
        const heroDepth=actors.hero.depth,enemyDepth=enemy.depth;
        const fraction=Math.min(1,(heroStep+enemyStep)/gap);
        if(ranged){
          if(enemyStep>0)enemy.depth+=(actors.hero.depth-enemy.depth)*fraction;
        }else if(heroStep>0)actors.hero.depth+=(enemy.depth-actors.hero.depth)*fraction;
        heroX+=heroStep;enemy.x-=enemyStep;
        if(!reducedMotion.matches){
          walkDistance+=Math.hypot(heroStep,(actors.hero.depth-heroDepth)*laneStep)/heroSize;
          enemy.distance+=Math.hypot(enemyStep,(enemy.depth-enemyDepth)*laneStep)/enemySize;
        }
        walkDirection=3;enemy.direction=1;
        moving=enemy.x-heroX-separation>.01&&closingSpeed>0;heroMoving=moving&&heroSpeed>0;enemy.moving=moving&&enemySpeed>0;
      }
      if(enemy.x-heroX-separation<=.01){
        if(ranged){if(!isFrozen(melee,state)&&activeTime>=(enemy.dodgeWindupUntil??-1))enemy.depth=actors.hero.depth;}
        else actors.hero.depth=enemy.depth;
        pairContacted=Math.abs(enemy.depth-actors.hero.depth)<=1e-4;
      }
    }else if(canMove&&state.targetId){
      if(ranged)heroX=home;
      else{
        const target=actors[state.targetId];
        const separation=heroSize*.23+target.element.offsetWidth*.34;
        const goal=Math.max(home,target.x-separation);
        if(contactTarget===state.targetId&&(resized||separation!==previousTargetSeparation))heroX=goal;
        previousTargetSeparation=separation;
        const gap=goal-heroX;
        if(Math.abs(gap)>.01){
          walkDirection=gap>=0?3:1;
          const speed=heroSize*.85;
          const distance=reducedMotion.matches?Math.abs(gap):Math.min(Math.abs(gap),speed*dt);
          const depth=actors.hero.depth;
          actors.hero.depth+=(target.depth-actors.hero.depth)*Math.min(1,distance/Math.abs(gap));
          heroX+=Math.sign(gap)*distance;
          if(!reducedMotion.matches)walkDistance+=Math.hypot(distance,(actors.hero.depth-depth)*laneStep)/heroSize;
          usedTime=reducedMotion.matches?0:distance/speed;
          moving=heroMoving=!reducedMotion.matches&&Math.abs(goal-heroX)>.01;
        }
        if(!moving){actors.hero.depth=target.depth;contactTarget=state.targetId;}
      }
    }
    actors.hero.element.style.left=`${heroX}px`;
    for(const id of Object.keys(enemyDefinitions))actors[id].element.style.left=`${actors[id].x}px`;
    projectFormation();
    return usedTime;
  }
  function cueArrowShots(state){
    if(!ready||!auto||dialogPausesBattle()||document.hidden||reducedMotion.matches
      ||heroEntrance||state.phase!=='running'
      ||sceneTransition&&sceneTransition.phase!=='wave-in')return;
    const shots=battle.getArrowSchedule?.()||[];
    const keyFor=shot=>shot.sourceId+':'+shot.targetId+':'+shot.at.toFixed(6);
    const valid=new Map(shots.map(shot=>[keyFor(shot),shot]));
    for(const [key,effect] of cuedArrows){
      if(activeTime+1e-6>=effect.at+effect.duration){cuedArrows.delete(key);continue;}
      const planned=valid.get(key);if(planned)effect.bastionBlock=Boolean(planned.bastionBlock);
      if(planned&&Boolean(planned.double)===Boolean(effect.paired)&&planned.arrowType===effect.element.dataset.arrowType&&dodgeArt.skillName(planned)===effect.skillClip)continue;
      for(const e of [effect,effect.paired].filter(Boolean)){e.element.remove();const i=effects.indexOf(e);if(i>=0)effects.splice(i,1);}
      const shooter=actors[effect.sourceId];
      if(shooter.animation?.arrowCue===key){shooter.animation=null;shooter.lastKey=null;}
      cuedArrows.delete(key);
    }
    for(const shot of shots){
      const source=actors[shot.sourceId],
        target=shot.targetId==='companion'?$('#companion-wolf'):actors[shot.targetId];
      if(!source?.images.attack||!target||!shot.animationDuration)continue;
      if(state.companion && shot.sourceId!=='hero' && source.moving)continue;
      const key=keyFor(shot);
      if(cuedArrows.has(key))continue;
      const releaseAt=shot.at-arrowFlightDuration;
      const skillClip=dodgeArt.skillName(shot),clip=source.images.skills?.[skillClip];
      const releaseFraction=clip?clip.releaseFrame/clip.frames:arrowReleaseFrame/arrowPoseFrames;
      const startAt=releaseAt-shot.animationDuration*releaseFraction;
      if(activeTime+1e-6<startAt||activeTime>shot.at)continue;
      source.animation={at:startAt,duration:shot.animationDuration,arrowCue:key,skillClip};
      source.lastKey=null;
      const opts={at:releaseAt,duration:arrowFlightDuration,arrowType:shot.arrowType,rainIndex:shot.rainIndex,rainCount:shot.rainCount};
      const effect=addEffect('arrow',shot.sourceId,shot.targetId,null,releaseAt,{...opts,...(shot.double?{double:1}:{})});
      if(effect){effect.bastionBlock=Boolean(shot.bastionBlock);effect.skillClip=skillClip;if(shot.double)effect.paired=addEffect('arrow',shot.sourceId,shot.targetId,null,releaseAt,{...opts,double:2});for(const e of [effect,effect.paired].filter(Boolean)){e.skillClip=skillClip;if(skillClip)e.element.dataset.skillAnimation=skillClip;}cuedArrows.set(key,effect);}
    }
  }
  // Orc's native 64px tile has the head near y=21..30 and torso at y=34..48.
  function impactPoint(id,bounds,field,defaultY=.4){
    return {x:bounds.left+bounds.width*.5-field.left,
      y:bounds.top+bounds.height*(id==='orc'?41/64:defaultY)-field.top};
  }
  function renderDragonBreath(effect,state,field){
    const dragon=actors.dragon,target=actors[effect.targetId]?.element;
    if(!dragonFlameImage||!dragon?.dragonFrame||!target||state.hero.hp<=0
      ||!['running','paused'].includes(state.phase)
      ||!state.enemies.some(unit=>unit.id===effect.sourceId&&unit.hp>0))return false;
    const mouth=window.EmberDragon.mouthAt(dragon.canvas.getBoundingClientRect(),dragon.dragonFrame);
    const source={x:mouth.x-field.left,y:mouth.y-field.top},bounds=target.getBoundingClientRect();
    let point=impactPoint(effect.targetId,bounds,field,.55),contact='hero';
    effect.mouthOrigin=source;
    if(state.hero.sphere?.hp>0){
      point=barrierContact(bounds,field,source.x,source.y);effect.barrierContact=point;contact='sphere';
    }else if(effect.bastionBlock||activeTime-effect.lastBlockAt<.18){
      point=bastionShieldPoint(bounds,field);contact='shield';
    }
    const age=activeTime-effect.at,g=window.EmberDragonFlame.geometry({source,target:point,modelSize:actors.hero.element.offsetWidth,age,
      duration:effect.duration,flightDuration:effect.flightDuration,fadeDuration:effect.fadeDuration,
      atlasWidth:dragonFlameImage.naturalWidth||dragonFlameImage.width,atlasHeight:dragonFlameImage.naturalHeight||dragonFlameImage.height});
    const canvas=effect.element;
    canvas.dataset.frame=String(g.frame);canvas.dataset.phase=g.phase;canvas.dataset.contact=contact;
    canvas.dataset.muzzleX=String(source.x);canvas.dataset.muzzleY=String(source.y);
    canvas.dataset.impactX=String(point.x);canvas.dataset.impactY=String(point.y);
    canvas.dataset.length=String(g.length);canvas.dataset.thickness=String(g.thickness);
    canvas.dataset.tiles=String(g.segments.filter(segment=>segment.kind==='body').length);
    Object.assign(canvas.style,{left:source.x+'px',top:source.y-g.anchorY+'px',width:g.width+'px',height:g.height+'px',transformOrigin:`0 ${g.anchorY}px`,transform:`rotate(${g.angle*180/Math.PI}deg)`});
    const key=[g.frame,g.length,g.thickness,g.alpha].join(':');
    if(effect.lastKey!==key){
      canvas.width=g.width;canvas.height=g.height;
      const ctx=canvas.getContext('2d');ctx.clearRect(0,0,g.width,g.height);ctx.save();ctx.translate(0,g.anchorY);
      window.EmberDragonFlame.draw(ctx,dragonFlameImage,g,{age,reducedMotion:reducedMotion.matches});ctx.restore();
      effect.lastKey=key;
    }
    return true;
  }
  function renderEffects(state) {
    const field = battlefield.getBoundingClientRect();
    for (let i=effects.length-1;i>=0;i--) {
      const effect = effects[i], age = activeTime - effect.at;
      if(effect.type==='dragon-breath'){
        if(age+1e-6>=effect.duration||reducedMotion.matches||!renderDragonBreath(effect,state,field)){
          effect.element.remove();effects.splice(i,1);
        }
        continue;
      }
      // Each dragon orb is finite, removed on impact or immediately on
      // source death, and never survives result screens or wave transitions.
      if(effect.retreat&&(!state.enemies.some(unit=>unit.id===effect.targetId&&unit.hp>0)||state.phase==='victory'||state.phase==='defeat')){effect.element.remove();effects.splice(i,1);continue;}
      if(effect.dragonVolley){
        const alive=state.phase==='running'
          &&state.enemies.some(unit=>unit.id==='dragon'&&unit.hp>0);
        if(!alive){effect.element.remove();effects.splice(i,1);continue;}
      }
      if (activeTime+1e-6 >= (effect.missUntil??(effect.at+effect.duration)) || reducedMotion.matches) { effect.element.remove(); effects.splice(i,1); continue; }
      if(effect.type==='bastion-magic-break'){
        const frame=Math.min(11,Math.max(0,Math.floor(age/effect.duration*12)));
        if(effect.lastKey!==frame){const ctx=effect.element.getContext('2d');if(effect.magic==='ice')paintBastionIce(ctx,frame);else paintBastionFire(ctx,frame,effect.magic);effect.lastKey=frame;}
        continue;
      }
      if(effect.type==='bastion-arrow-break'){
        const frame=Math.min(11,Math.max(0,Math.floor(age/effect.duration*12)));
        if(effect.lastKey!==frame){paintBastionArrow(effect.element.getContext('2d'),frame);effect.lastKey=frame;}
        continue;
      }
      if(effect.type==='archer-arrow-impact'){
        const actor=actors[effect.targetId]?.element;if(!actor){effect.element.remove();effects.splice(i,1);continue;}
        const bounds=actor.getBoundingClientRect();
        const point=impactPoint(effect.targetId,bounds,field,.42);
        effect.element.style.left=point.x+'px';effect.element.style.top=point.y+'px';
        const frame=4+Math.min(3,Math.max(0,Math.floor(age/effect.duration*4)));effect.element.dataset.frame=String(frame);
        if(effect.lastKey!==frame){const ctx=effect.element.getContext('2d');ctx.clearRect(0,0,32,32);ctx.imageSmoothingEnabled=false;ctx.drawImage(archerArrowAtlas,frame*32,effect.arrowRow*32,32,32,0,0,32,32);effect.lastKey=frame;}
        continue;
      }
      if(effect.type==='mage-advanced'){
        const actor=actors[effect.targetId]?.element;if(!actor){effect.element.remove();effects.splice(i,1);continue;}
        const bounds=actor.getBoundingClientRect();
        let frame=Math.min(5,Math.max(0,Math.floor(age/effect.duration*6)));
        if(effect.resonance){
          // Align with the projectile origin at the tip of the Mage's weapon.
          // Frame 2 is the primary release, frame 3 the actual echo release.
          const release=effect.releaseAt-effect.at,echo=effect.echoReleaseAt-effect.at;
          frame=age+1e-6<release?(age<release/2?0:1):age+1e-6<echo?2:3+Math.min(2,Math.max(0,Math.floor((age-echo+1e-6)/.14)));
          effect.element.style.left=(bounds.left+bounds.width*.88-field.left)+'px';
          effect.element.style.top=(bounds.top+bounds.height*.67-field.top)+'px';
          effect.element.style.width=effect.element.style.height=(bounds.width*1.65)+'px';
        }else{
          const point=impactPoint(effect.targetId,bounds,field,.5);
          effect.element.style.left=point.x+'px';effect.element.style.top=point.y+'px';
          const scale=effect.targetId==='orc'?(effect.row===2?1.35:1.05):(effect.row===2?2.7:1.9);
          effect.element.style.width=effect.element.style.height=(bounds.width*scale)+'px';
        }
        effect.element.dataset.frame=String(frame);
        if(effect.lastKey!==frame){const ctx=effect.element.getContext('2d');ctx.clearRect(0,0,mageEffectTile,mageEffectTile);ctx.imageSmoothingEnabled=false;ctx.drawImage(mageEffects.advanced[effect.row],frame*mageEffectTile,0,mageEffectTile,mageEffectTile,0,0,mageEffectTile,mageEffectTile);effect.lastKey=frame;}
        continue;
      }
      if(effect.type==='barrier-impact'){
        const frame=Math.min(5,Math.max(0,Math.floor(age/.06))),row=effect.kind==='arrow'?0:1;
        effect.element.dataset.frame=String(frame);
        if(effect.lastKey!==frame){const ctx=effect.element.getContext('2d');ctx.clearRect(0,0,64,64);ctx.imageSmoothingEnabled=false;ctx.drawImage(mageEffects.impact,frame*64,row*64,64,64,0,0,64,64);effect.lastKey=frame;}
        continue;
      }
      if(effect.echo){effect.element.hidden=age<0;effect.element.style.visibility=age<0?'hidden':'visible';if(age<0)continue;}
      if(effect.type==='arrow'&&age<0){effect.element.hidden=true;effect.element.style.visibility='hidden';continue;}
      if(effect.type==='arrow'){effect.element.hidden=false;effect.element.style.visibility='visible';}
      const sourceElement=effect.sourceId==='companion'?$('#companion-wolf'):actors[effect.sourceId]?.element;
      const targetElement=effect.targetId==='companion'?$('#companion-wolf'):actors[effect.targetId]?.element;
      if(!sourceElement||!targetElement){effect.element.remove();effects.splice(i,1);continue;}
      const target = targetElement.getBoundingClientRect(), source = sourceElement.getBoundingClientRect();
      const p = Math.max(0,age/effect.duration), point=impactPoint(effect.targetId,target,field),tx=point.x,ty=point.y;
      if (effect.type === 'spell') {
        const phase=effect.landed?'impact':age+1e-6<effect.appearDuration?'appear':'flight';
        const row=phase==='appear'?0:phase==='flight'?1:2;
        const phaseAge=Math.max(0,phase==='appear'?age:phase==='flight'?age-effect.appearDuration:activeTime-effect.impactAt);
        const phaseDuration=phase==='appear'?effect.appearDuration:phase==='flight'?effect.flightDuration:effect.impactDuration;
        const cell=phase==='flight'?Math.floor((phaseAge+1e-6)/(phaseDuration/6))%6:Math.min(5,Math.floor((phaseAge+1e-6)/(phaseDuration/6)));
        let sx=source.left+source.width*(effect.sourceId==='hero'?.88:.28)-field.left;
        let sy=source.top+source.height*(effect.sourceId==='hero'?.67:.53)-field.top;
        if(effect.dragonVolley){
          // Snapshot muzzle position ONCE at this shot's launch. Never
          // tether its trajectory to later wing/head frames.
          if(!effect.mouthOrigin){
            const dragon=actors.dragon;
            if(!dragon?.canvas||!dragon.dragonFrame){
              effect.element.remove();effects.splice(i,1);continue;
            }
            const mouth=window.EmberDragon.mouthAt(
              dragon.canvas.getBoundingClientRect(),dragon.dragonFrame);
            effect.mouthOrigin={x:mouth.x-field.left,y:mouth.y-field.top};
            effect.element.dataset.muzzleX=String(effect.mouthOrigin.x);
            effect.element.dataset.muzzleY=String(effect.mouthOrigin.y);
          }
          sx=effect.mouthOrigin.x;sy=effect.mouthOrigin.y;
        }
        const aim=phase==='appear'?null:lockArcherTarget(effect,field,target);
        if(aim){
          if(!effect.lockedOrigin)effect.lockedOrigin={x:sx,y:sy};
          sx=effect.lockedOrigin.x;sy=effect.lockedOrigin.y;
        }
        const barrier=effect.bastionBlock&&effect.targetId==='hero'?bastionShieldPoint(target,field):aimAtBarrier(effect,state,target,field,sx,sy);
        const hitX=aim?.x??barrier?.x??tx,hitY=aim?.y??barrier?.y??impactPoint(effect.targetId,target,field,.55).y;
        effect.element.dataset.impactX=String(hitX);effect.element.dataset.impactY=String(hitY);
        const progress=phase==='appear'?0:phase==='impact'?1:Math.min(1,phaseAge/effect.flightDuration);
        if(phase!=='impact'||effect.angle===null)effect.angle=Math.atan2(hitY-sy,hitX-sx)*180/Math.PI+180;
        effect.element.style.left=`${sx+(hitX-sx)*progress}px`;
        effect.element.style.top=`${sy+(hitY-sy)*progress}px`;
        effect.element.style.transform=`translate(-25%,-50%) rotate(${effect.angle}deg)`;
        effect.element.dataset.phase=phase;
        const key=`${row}:${cell}`;
        if(effect.lastKey!==key){
          const ctx=effect.element.getContext('2d');ctx.clearRect(0,0,64,64);ctx.imageSmoothingEnabled=false;
          if(effect.shards){const f=phase==='appear'?Math.min(1,cell):phase==='flight'?2+cell%3:5+Math.min(2,Math.floor(cell/2));ctx.drawImage(effect.image,f*32,0,32,32,0,0,64,64);effect.element.style.transform=`translate(-50%,-50%) rotate(${effect.angle-180}deg)`;}else ctx.drawImage(effect.image,cell*64,row*64,64,64,0,0,64,64);effect.lastKey=key;
        }
      } else if (effect.floating) {
        // Keep floating text beside the Orc instead of covering its head or badge.
        const floatX=effect.targetId==='orc'?tx+target.width*.34:tx;
        const floatY=effect.targetId==='orc'?target.top+target.height*.55-field.top:ty;
        effect.element.style.left = floatX+'px'; effect.element.style.top = (floatY-p*22)+'px'; effect.element.style.opacity = String(1-p);
      } else {
        let sx=source.left+source.width*(effect.sourceId==='hero'?.7:.3)-field.left, sy=source.top+source.height*.45-field.top;
        if(effect.dodgeShot){
          if(!effect.releaseOrigin)effect.releaseOrigin={x:source.left+source.width*46/64-field.left,y:source.top+source.height*25/64-field.top};
          sx=effect.releaseOrigin.x;sy=effect.releaseOrigin.y;
        }
        // Rain launches from the raised bow, and follows a visible lofted
        // trajectory. Keep its original 0.28-second impact schedule.
        const rain=effect.skillClip==='arrowRain';
        if(rain){
          if(!effect.releaseOrigin)effect.releaseOrigin={x:source.left+source.width*.53-field.left,y:source.top+source.height*.30-field.top};
          sx=effect.releaseOrigin.x;sy=effect.releaseOrigin.y;
        }
        const aim=lockArcherTarget(effect,field,target);
        if(aim){
          if(!effect.lockedOrigin)effect.lockedOrigin={x:sx,y:sy};
          sx=effect.lockedOrigin.x;sy=effect.lockedOrigin.y;
        }
        let barrier=effect.type==='arrow'?aimAtBarrier(effect,state,target,field,sx,sy):null;
        if(effect.type==='arrow'&&effect.bastionBlock&&effect.targetId==='hero'){
          const point=bastionShieldPoint(target,field),dx=sx-point.x,dy=sy-point.y,len=Math.hypot(dx,dy)||1;
          const pad=(effect.element.offsetWidth||source.width*.62)*.46;
          barrier={x:point.x+dx/len*pad,y:point.y+dy/len*pad};
        }
        const hitX=aim?.x??barrier?.x??tx,hitY=aim?.y??barrier?.y??ty;
        if(effect.type==='arrow'){effect.element.dataset.impactX=String(hitX);effect.element.dataset.impactY=String(hitY);}
        const arc=rain?Math.max(0,Math.min(source.width*.8,Math.max(0,sy-8)*.85,Math.abs(hitX-sx)*.35)):0;
        if(effect.type==='arrow'){
          const angle=Math.atan2(hitY-sy-4*arc*(1-2*p),hitX-sx)*180/Math.PI+180;
          effect.element.style.transform=`translate(-50%,-50%) rotate(${angle}deg)`;
        }
        const spread=effect.double?(effect.double===1?-1:1)*Math.sin(p*Math.PI)*source.width*.10:0;
        effect.element.style.left = `${sx+(hitX-sx)*p}px`; effect.element.style.top = `${sy+(hitY-sy)*p+spread-4*arc*p*(1-p)}px`;
      }
    }
  }
  function renderMageSphere(state){
    const sphere=state.hero.sphere;
    const age=sphere?.brokenAt==null?0:Math.max(0,state.elapsed-sphere.brokenAt);
    const ended=['victory','defeat'].includes(state.phase);
    // Battle time drives all atlas animation, including damage feedback.
    // Do not show a fresh or previously broken sphere on the result screen.
    const visible=Boolean(mageEffects.sphere&&sphere&&!ended&&
      (sphere.hp>0||sphere.brokenAt!==null&&age<sphereBreakDuration&&!reducedMotion.matches));
    if(!visible){if(sphereCanvas)sphereCanvas.remove();sphereCanvas=null;sphereDrawKey=null;return;}
    if(!sphereCanvas){
      sphereCanvas=document.createElement('canvas');sphereCanvas.width=sphereTile;sphereCanvas.height=sphereTile;
      sphereCanvas.className='mage-sphere';actors.hero.element.appendChild(sphereCanvas);
    }
    const fraction=sphere.hp/sphere.maxHp,pulse=reducedMotion.matches?0:Math.floor(state.elapsed*7)%4;
    const frame=sphere.hp<=0?8+Math.min(3,Math.floor(age/.14)):fraction>.5?pulse:fraction>.25?4+pulse%2:6+pulse%2;
    const hitAge=state.elapsed-sphereHitAt;
    const hitFrame=sphere.hp>0&&!reducedMotion.matches&&hitAge>=-1e-7&&hitAge<.32?
      12+Math.min(3,Math.floor(Math.max(0,hitAge)/.08)):-1;
    sphereCanvas.dataset.frame=String(frame);sphereCanvas.dataset.hitFrame=String(hitFrame);
    sphereCanvas.dataset.hp=String(sphere.hp);sphereCanvas.dataset.maxHp=String(sphere.maxHp);
    sphereCanvas.setAttribute('aria-label',`Прочность сферы: ${sphere.hp} из ${sphere.maxHp}`);
    const key=frame+':'+hitFrame;
    if(sphereDrawKey!==key){
      const ctx=sphereCanvas.getContext('2d');ctx.clearRect(0,0,sphereTile,sphereTile);ctx.imageSmoothingEnabled=false;
      ctx.drawImage(mageEffects.sphere,frame*sphereTile,0,sphereTile,sphereTile,0,0,sphereTile,sphereTile);
      if(hitFrame>=0)ctx.drawImage(mageEffects.sphere,hitFrame*sphereTile,0,sphereTile,sphereTile,0,0,sphereTile,sphereTile);
      sphereDrawKey=key;
    }
    sphereCanvas.style.opacity='1';
    actors.hero.element.style.setProperty('--sphere-hp',String(fraction));
  }

  // A 24x24 raster-style badge. The ring drains clockwise using the actual
  // combat clock; never an independent wall-clock animation.
  const bleedDrop=[
    '......k......',
    '.....krk.....',
    '.....krk.....',
    '....krrdk....',
    '...khrrddk...',
    '..khhrrdddk..',
    '..khlrrdddk..',
    '.khhrrrddddk.',
    '.khlrrrddddk.',
    '.krrrrddddd k'.replace(' ',''),
    '..krrdddddk..',
    '...kdddddk...',
    '....kkkkk....'
  ];
  const bleedPalette={k:'#180b10',d:'#8c1427',r:'#df263c',h:'#ff6770',l:'#ffd0be'};
  // Raster adaptation of approved green droplet with dark skull.
  const poisonDrop=[
    '......k......',
    '......dk.....',
    '.....dhd.....',
    '....khhrk....',
    '....dlhrd....',
    '...dhlhrrk...',
    '..khhrddhrk..',
    '..dhhdkdrhk..',
    '..drhhdhhhd..',
    '..drrdddrhd..',
    '..krrdhdhrk..',
    '...kdrhhhk...',
    '....kdddk....'
  ];
  const poisonPalette={k:'#103308',d:'#176508',r:'#39c900',h:'#91ed12',l:'#eaffbb'};
  function drawBleedBadge(canvas,fraction,poison=false){
    const ctx=canvas.getContext('2d');
    ctx.imageSmoothingEnabled=false;ctx.clearRect(0,0,24,24);
    for(let y=0;y<24;y++)for(let x=0;x<24;x++){
      const dx=x-11.5,dy=y-11.5,r=Math.hypot(dx,dy);
      if(r>=7.8&&r<=11.8){
        const angle=(Math.atan2(dx,-dy)+Math.PI*2)%(Math.PI*2);
        ctx.fillStyle=r<8.5||r>10.8?(poison?'#13240d':'#1a1114'):angle<Math.PI*2*fraction?(poison?'#8ce83c':'#f34c4c'):(poison?'#42583b':'#625357');
        ctx.fillRect(x,y,1,1);
      }
    }
    const drop=poison?poisonDrop:bleedDrop,palette=poison?poisonPalette:bleedPalette;
    for(let y=0;y<drop.length;y++)for(let x=0;x<drop[y].length;x++){
      const color=palette[drop[y][x]];if(!color)continue;
      ctx.fillStyle=color;ctx.fillRect(x+5,y+5,1,1);
    }
  }
  function renderDotBadge(actor,unit,state,poison=false){
    const slot=poison?'poisonBadge':'bleedBadge';
    const bleed=unit?.hp>0&&!['victory','defeat'].includes(state.phase)?unit[poison?'poisoning':'bleeding']:null;
    if(!bleed||bleed.count<1||bleed.remaining<=0||actor.element.hidden){
      if(actor[slot]){actor[slot].root.remove();actor[slot]=null;}
      return;
    }
    if(!actor[slot]){
      const root=document.createElement('div'),canvas=document.createElement('canvas'),count=document.createElement('span');
      root.className=poison?'poison-indicator':'bleed-indicator';canvas.width=24;canvas.height=24;
      canvas.setAttribute('aria-hidden','true');count.className=poison?'poison-count':'bleed-count';count.setAttribute('aria-hidden','true');
      root.appendChild(canvas);root.appendChild(count);actor.element.appendChild(root);
      actor[slot]={root,canvas,count,key:null};
    }
    const badge=actor[slot];
    if(Number.isFinite(actor.bar?.offsetTop))badge.root.style.top=(actor.bar.offsetTop-3)+'px';
    const fraction=Math.max(0,Math.min(1,bleed.remaining/bleed.duration));
    const frame=Math.ceil(fraction*48),key=frame+':'+bleed.count;
    badge.root.dataset.stacks=String(bleed.count);badge.root.dataset.remaining=String(bleed.remaining);
    badge.root.dataset.frame=String(frame);
    badge.root.setAttribute('aria-label',(poison?'Отравление: ':'Кровотечение: ')+bleed.count+' эффект(а), '+bleed.remaining.toFixed(1)+' с');
    if(badge.key!==key){
      drawBleedBadge(badge.canvas,frame/48,poison);
      badge.count.textContent=String(bleed.count);badge.key=key;
    }
  }
  function renderBleeding(actor,unit,state){
    renderDotBadge(actor,unit,state);
    renderDotBadge(actor,unit,state,true);
    const both=Boolean(actor.bleedBadge&&actor.poisonBadge);
    if(actor.bleedBadge)actor.bleedBadge.root.style.marginLeft=both?'-12px':'0px';
    if(actor.poisonBadge)actor.poisonBadge.root.style.marginLeft=both?'12px':'0px';
  }

  function render(state) {
    renderBattleTalents(state);
    renderSceneTransition(state);
    if(state.hero.hp>0&&state.companion?.hp>0&&(sceneTransition?.phase==='wave-out'||sceneTransition?.phase==='victory')){
      companion?.followExit({
        heroX:heroX??0,heroDepth:actors.hero.depth
      });
    }
    cueArrowShots(state);
    const magicBlocks=new Set((state.bastionMagic||[]).filter(p=>p.block).map(p=>p.castId));
    for(const effect of effects){
      if(effect.type==='spell'&&effect.targetId==='hero')effect.bastionBlock=magicBlocks.has(effect.castId);
      if(effect.type==='dragon-breath'){
        const incoming=(state.bastionMagic||[]).find(pulse=>effect.castIds.has(pulse.castId));
        effect.bastionBlock=Boolean(incoming?.block);effect.impactAt=incoming?.at;
      }
    }
    for (const id of Object.keys(actors)){drawActor(id,state);renderBleeding(actors[id],id==='hero'?state.hero:state.enemies.find(unit=>unit.id===id),state);}
    renderMageSphere(state);
    const carrying=paintWolfCarry();
    actors.hero.element.dataset.wolfCarry=wolfCarry?.stage||'';
    const wolfFallen=state.companion?.hp===0&&companionDeathAt!==null;
    const wolfDefeatedWithHero=state.phase==='defeat'&&state.companion?.hp>0;
    if(!carrying)companion?.render({
      time:companionTime,x:heroX??0,heroSize:actors.hero.element.offsetWidth,
      depth:actors.hero.depth,laneStep,
      moving:heroMoving,
      direction:walkDirection,
      action:wolfFallen||wolfDefeatedWithHero?'die':null,
      actionAge:wolfFallen?Math.max(0,companionTime-companionDeathAt)
        :sceneTransition?.phase==='defeat'?Math.max(0,activeTime-sceneTransition.at):0,
      reducedMotion:reducedMotion.matches,
      alive:state.hero.hp>0&&Boolean(state.companion?.hp>0),
      bond:state.wolfSkills?.bond||0,fury:!!state.wolfSkills?.fury,rendingNext:!!state.wolfSkills?.rendingNext
    });
    const wolfElement=$('#companion-wolf');
    if(archerDemo){const demo=$('#archer-demo-nav');if(demo){demo.hidden=false;demo.dataset.mode=archerDemo;}}
    if(wolfRevivePreview){const indicator=document.querySelector('#wolf-preview-indicator');if(indicator){indicator.hidden=false;indicator.textContent=state.companion?.hp===0?'ТЕСТ · Волк погиб · Воскрешение через 2 с':state.companion?'ТЕСТ · Воскрешение · 1 HP':'ТЕСТ · Экипируй волка';}}
    if(wolfElement){
      if(carrying)wolfElement.hidden=true;
      wolfElement.classList.toggle('is-hit',companionTime-companionHitAt<.16);
      wolfElement.classList.toggle('is-roaring',!!state.archerEffects?.roar);
      if(state.companion){
        const bar=$('#companion-health-fill');
        if(bar)bar.style.width=`${state.companion.hp/state.companion.maxHp*100}%`;
        wolfElement.setAttribute('aria-label',`Боевой волк: ${state.companion.hp} из ${state.companion.maxHp} HP`);
      }
    }
    $('#hero-vital').textContent = `${state.hero.hp} / ${state.hero.maxHp} HP`;
    const frenzy=$('#warrior-frenzy-meter');
    if(frenzy){const effect=state.warriorFrenzy;frenzy.hidden=!effect?.active||['victory','defeat'].includes(state.phase);if(effect?.active)frenzy.textContent=`Неистовство · +${effect.speedPercent}% СА · +${effect.damagePercent}% ур.`;}
    const rage=$('#warrior-rage-meter');
    if(rage){const data=state.warriorRage;rage.hidden=!data; if(data){rage.textContent=`Жажда ${data.stacks}/5 · +${data.bonusPercent}%`;rage.setAttribute('aria-label',`Жажда крови: ${data.stacks} из 5 зарядов, бонус урона ${data.bonusPercent}%`);}}
    const waves = document.querySelectorAll('.wave');
    waves.forEach((wave,i) => { wave.classList.toggle('done',i<state.completedWaves); wave.classList.toggle('current',i===state.waveIndex&&i>=state.completedWaves); });
    $('#wave-number').textContent=`${state.waveNumber}/${state.waveCount}`;
    $('.stage-progress').setAttribute('aria-label',`Волна ${state.waveNumber} из ${state.waveCount}. Пройдено: ${state.completedWaves}.`);
    renderEffects(state);
  }
  function attackAvailability(state) {
    const heroSize=actors.hero.element.offsetWidth;
    const inReach=(id,x)=>Math.abs(x-heroX)<=heroSize*.23+actors[id].element.offsetWidth*.34+.01&&Math.abs(actors[id].depth-actors.hero.depth)<=1e-4;
    const enemyReach=(id,x)=>Math.abs(x-heroX)<=heroMeleeSeparation(state,heroSize,actors[id].element.offsetWidth)+.01&&Math.abs(actors[id].depth-actors.hero.depth)<=1e-4;
    const target=state.targetId;
    const wolfBattle=Boolean(state.companion);
    const pose=state.enemyTargetId==='companion'?companion?.getPose():null;
    const defenderX=state.enemyTargetId==='companion'?pose?.x??heroX-heroSize*.83:heroX;
    const defenderDepth=state.enemyTargetId==='companion'?pose?.depth??actors.hero.depth:actors.hero.depth;
    const enemyCanAttack=Object.fromEntries(state.enemies.map(enemy=>{
      const actor=actors[enemy.id],size=actor.element.offsetWidth;
      const wolfContact=window.EmberCompanion?.contact||{enemy:.56,companion:.18};
      const reach=state.enemyTargetId==='companion'
        ?size*wolfContact.enemy+heroSize*wolfContact.companion+.01
        :heroMeleeSeparation(state,heroSize,size)+.01;
      if(enemy.projectile==='arrow'||(!wolfBattle&&enemy.type!=='swordsman'))return [enemy.id,enemy.hp>0];
      return [enemy.id,Boolean(enemy.hp>0
        &&(enemy.type==='dragon'&&state.enemyTargetId==='hero'
          ||Math.abs(actor.x-defenderX)<=reach)
        &&Math.abs(actor.depth-defenderDepth)<=(enemy.type==='swordsman'?.76:.06)
        &&(enemy.type!=='dragon'||state.enemyTargetId==='hero'
          ||(actor.dive||0)>=.92))];
    }));
    return {
      nearbyEnemies:Object.fromEntries(state.enemies.map(a=>[a.id,state.enemies.filter(b=>b.id!==a.id&&Math.hypot(actors[a.id].x-actors[b.id].x,(actors[a.id].depth-actors[b.id].depth)*laneStep)<=heroSize*1.6).sort((b,c)=>Math.hypot(actors[a.id].x-actors[b.id].x,(actors[a.id].depth-actors[b.id].depth)*laneStep)-Math.hypot(actors[a.id].x-actors[c.id].x,(actors[a.id].depth-actors[c.id].depth)*laneStep)).map(b=>b.id)])),
      heroCloseEnemy:Object.fromEntries(state.enemies.map(e=>[e.id,enemyReach(e.id,actors[e.id].x)])),
      heroCanRetreat:starterWeapon?.id==='bow'&&heroX>heroSize*.65&&archerRetreatOffset<Math.max(0,Math.min(battlefield.clientWidth*.14,battlefield.clientWidth*(window.innerWidth>700?.18:.22)-heroSize*.65))-.01,
      heroCanAttack:Boolean(target && (ranged || inReach(target,actors[target].x))),
      heroCloseRange:Boolean(target && inReach(target,actors[target].x)),
      orcCanAttack:wolfBattle?Boolean(enemyCanAttack.orc):
        state.enemies.some(enemy=>enemy.type==='orc'&&enemy.hp>0) && enemyReach('orc',actors.orc.x),
      immediateOrcContact:true,
      enemyCanAttack,
      // A second enemy may act on the same combat tick that the first
      // kills the wolf. It must not strike the hero from the wolf's location.
      enemyCanAttackHero:wolfBattle?Object.fromEntries(state.enemies.map(enemy=>{
        const actor=actors[enemy.id],size=actor.element.offsetWidth;
        const reach=heroMeleeSeparation(state,heroSize,size)+.01;
        if(enemy.projectile==='arrow')return [enemy.id,enemy.hp>0];
        return [enemy.id,Boolean(enemy.hp>0
          &&(enemy.type==='dragon'||Math.abs(actor.x-heroX)<=reach)
          &&Math.abs(actor.depth-actors.hero.depth)<=(enemy.type==='swordsman'?.76:.06)
          &&(enemy.type!=='dragon'||(actor.dive||0)<=.08))];
      })):undefined
    };
  }
  function advanceBattleFrame(dt) {
    let remaining=dt;
    const advance=(seconds,availability)=>{
      const events=battle.advance(seconds,availability);
      // A terminal hit may stop partway through a frame. Follow actual engine time
      // until the terminal countdown becomes the owner of the visual clock.
      activeTime=battle.getState().elapsed;
      handleEvents(events);
    };
    while(remaining>1e-7){
      const before=battle.getState();
      if(['victory','defeat'].includes(before.phase))break;
      let step=remaining;
      if(before.phase==='intermission')step=Math.min(step,before.intermissionRemaining);
      // Cast events supply their engine-time impact boundary even with reduced motion.
      // Status rendering itself always reads the enemy snapshot, never this schedule.
      for(const [id,impact]of pendingIceImpacts){
        if(impact.at<=before.elapsed+1e-7){pendingIceImpacts.delete(id);continue;}
        step=Math.min(step,impact.at-before.elapsed);
      }
      for(const unit of before.enemies)if(isFrozen(unit,before))step=Math.min(step,unit.status.endsAt-before.elapsed);
      step=Math.min(remaining,Math.max(1e-6,step));
      const wasMoving=moving;
      if(before.phase==='intermission'){
        advance(step,{heroCanAttack:Boolean(ranged),orcCanAttack:false});
      }else{
        // Entrance is presentation-only: the combat clock and cooldowns do not
        // advance until the character visibly reaches the battle position.
        let entryTime=0;
        if(heroEntrance){
          entryTime=updateMovement(step,before);
          if(!heroEntrance&&entryTime<step)updateControls();
        }
        const remainingCombat=step-entryTime;
        if(!heroEntrance&&remainingCombat>1e-7){
          const beforeRange=attackAvailability(before);
          const walkTime=updateMovement(remainingCombat,before);
          battle.resume();
          if(walkTime>0)advance(walkTime,beforeRange);
          if(remainingCombat>walkTime)advance(remainingCombat-walkTime,attackAvailability(battle.getState()));
        }
      }
      const after=battle.getState();
      syncFrozenActors(after);updateMovement(0,after);
      if(wolfCarry?.stage==='entry')break;
      if(moving!==wasMoving||after.phase!==before.phase)updateControls();
      remaining-=step;
    }
  }
  function updateCompanionCombat(dt) {
    if(!companion)return;
    const state=battle.getState();
    const target=state.targetId&&actors[state.targetId];
    const unit=state.enemies.find(enemy=>enemy.id===state.targetId);
    const bite=companion.advance({
      dt,time:companionTime,phase:state.phase,
      entering:Boolean(heroEntrance),
      exiting:sceneTransition?.phase==='wave-out'||sceneTransition?.phase==='victory',
      heroAlive:state.hero.hp>0,
      companionAlive:Boolean(state.companion?.hp>0),
      attackSpeed:state.wolfAttackSpeed||1,rendingNext:!!state.wolfSkills?.rendingNext,
      heroX:heroX??0,
      // Resting point must never follow the hero's wave-exit movement.
      anchorX:battlefield.clientWidth*(window.innerWidth>700?.18:.22),
      heroSize:actors.hero.element.offsetWidth,
      heroDepth:actors.hero.depth,reducedMotion:reducedMotion.matches,
      target:target&&unit?{id:unit.id,x:target.x,width:target.element.offsetWidth,
        depth:target.depth,hp:unit.hp}:null
    });
    // This hit is confirmed by the combat engine, which owns HP, death
    // rewards, wave transitions and victory. No Archer shot is delayed.
    if(bite){
      const events=battle.companionStrike?.(bite.targetId,wolfDeathPreview?1:bite.damage)||[];
      handleEvents(events);
    }
  }
  function tick(timestamp) {
    if(lastFrameTime===null)lastFrameTime=timestamp;
    const dt=Math.min(.1,Math.max(0,(timestamp-lastFrameTime)/1000));lastFrameTime=timestamp;
    if(ready&&auto&&!document.hidden&&!dialogPausesBattle()){
      // Advance visuals even while the combat simulation is held for entry.
      // Freeze this clock whenever automatic play, visibility or a modal
      // pauses the game, so bites remain synced to their actual frames.
      companionTime+=dt;
      const before=battle.getState();
      if(stepWolfCarry(dt,before)){
        // No attack, countdown or cooldown advances while picking up or
        // setting down the wolf. Rendering is still driven by the RAF.
      }else if(['victory','defeat'].includes(before.phase)){
        activeTime+=dt;
        if(restartRemaining!==null){
          restartRemaining=Math.max(0,restartRemaining-dt);
          if(restartRemaining<=1e-6)restartBattle(false);else updateCountdown();
        }
      }else{
        advanceBattleFrame(dt);
      }
      if(!wolfCarry||wolfCarry.stage==='approach')updateCompanionCombat(dt);
    }
    if(ready)render(battle.getState());
    window.requestAnimationFrame(tick);
  }
  function restartBattle(startAuto) {
    const prior=battle.getState(),keepFallen=!startAuto&&prior.phase==='victory'&&prior.companion?.hp===0;
    if(!keepFallen)wolfCarry=null;
    battle.restart({carryFallenWolf:keepFallen});talentUI?.render();if(startAuto)auto=true;
    activeTime=0;sphereHitAt=-Infinity;sphereDrawKey=null;restartRemaining=null;resultSummary='';paidDeaths.clear();creditedRunGold=0;
    clearSceneTransition();
    prepareWave(battle.getState());
    resultPanel.hidden=true;lastFrameTime=null;
    if(startAuto&&!archerDemo&&!bastionIcePreview)try{localStorage.setItem('ember.combat.auto.v1','on');}catch{}
    render(battle.getState());syncPause();$('#status').textContent='Битва 1–1. Волна 1: один лучник.';
  }
  $('#replay-button').addEventListener('click',()=>{
    if(assetError){resultPanel.hidden=true;loadAssets();return;}
    restartBattle(true);
  });
  const information = {
    gold: () => ['КОШЕЛЁК','Золото',`В кошельке ${wallet} золота. За каждого врага — 5 монет, за все ${battle.getState().waveCount} волны — ${battle.getState().totalEnemies*5}. Монеты сохраняются и при поражении. Сохранение — на этом устройстве.`],
    crystals: () => ['КОШЕЛЁК','Кристаллы','Редкие кристаллы для особых находок. Их история начнётся в следующих главах.'],
    rewards: () => ['НАГРАДЫ','Трофеи первого боя',`За каждого из ${battle.getState().totalEnemies} врагов — 5 монет. Полный проход приносит ${battle.getState().totalEnemies*5} монет; бонуса за победу нет. Сейчас в кошельке: ${wallet}.`],
    map: () => ['ГЛАВА I','Забытый лес',`Битва 1–1: один лучник, два мечника и два лучника, орк${dragonBoss?', затем красный дракон':''}. После победы или поражения бой начинается заново автоматически.`],
    fist: () => ['УМЕНИЕ','Натиск',starterWeapon?.id === 'sword' ? 'Мечник чередует короткий, рубящий и обратный удар. Третий удар наносит на 50% больше урона до брони. Щит смягчает каждый второй удар ближнего боя наполовину и открывает контратаку. Натиск откроется на 3 уровне.' : 'Откроется на 3 уровне. Сейчас герой использует базовую атаку своего оружия.'],
    dash: () => ['УМЕНИЕ','Рывок','Откроется на 5 уровне. В нужный момент решает один быстрый шаг.'],
    fire: () => ['УМЕНИЕ','Внутренний огонь','Откроется на 10 уровне. Сила, которую ещё предстоит пробудить.']
  };
  function openInfo(eyebrow,title,copy,profile=false) {
    dialog.dataset.mode=profile?'hero':'info';
    equipmentPanel.hidden=!profile||!equipmentUI;
    $('#dialog-eyebrow').textContent=eyebrow; $('#dialog-title').textContent=title; $('#dialog-copy').textContent=copy;
    const link=$('#profile-link'); link.hidden=!profile; link.textContent=character?'Изменить облик':'Создать героя';
    $('#sprite-credits').hidden=!profile;
    if (!dialog.open) dialog.showModal();
    if(profile)equipmentUI?.open();
    syncPause();
  }
  $('#profile-button').addEventListener('click', () => openInfo('ТВОЙ ГЕРОЙ',name,`Уровень ${starterWeapon?.id==='wand'?progression.getTalents().level:level} · Сила ${battle.getState().hero.damage} · ${skinNames[skinIds.indexOf(skin)]} оттенок кожи. ${loadout ? `${starterWeapon.name} · наряд «${starterOutfit.name}», ${loadouts.color(loadout.outfitColor).name.toLowerCase()} цвет.${starterWeapon?.id==='wand'?' Магия: огонь и лёд.':''}` : 'Без класса, брони и оружия.'} Максимум здоровья: ${battle.getState().hero.maxHp}.`,true));
  document.querySelectorAll('[data-info]').forEach(button=>button.addEventListener('click',()=>openInfo(...information[button.dataset.info]())));
  dialog.querySelectorAll('.dialog-close,.dialog-action').forEach(button=>button.addEventListener('click',()=>dialog.close()));
  dialog.addEventListener('close',syncPause);
  dialog.addEventListener('click',event=>{const r=dialog.getBoundingClientRect();if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)dialog.close();});
  loadAssets(); window.requestAnimationFrame(tick);
})();
