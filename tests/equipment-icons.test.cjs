'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const data=require('../dist/equipment.js');
const dist=path.resolve(__dirname,'../dist');
const colors=['sand','forest','blue','red','purple','gray'];
// These portraits retain their base outfit-color directory in the icon build.
const coloredItems=[
  ['sword','armor','basic'],['sword','cape','tattered'],['sword','cape','solid'],
  ['bow','helmet','basic'],['bow','cape','tattered'],['bow','cape','solid'],
  ['wand','armor','basic'],['wand','helmet','basic'],['wand','cape','tattered'],['wand','cape','solid']
];

test('all three classes have transparent LPC item portrait paths for every selectable item',()=>{
  let total=0;
  for(const classId of ['sword','bow','wand']){
    const catalog=data.catalogForClass(classId);
    for(const slot of ['helmet','armor','weapon','shield','cape']){
      for(const item of catalog[slot]){
        const src=data.itemIconPath(classId,slot,item.id,'forest');
        assert.match(src,new RegExp('^assets/equipment/icons/'+classId+'/'+slot+'/'));
        assert.match(src,/\.png$/);
        assert.doesNotMatch(src,/\.\.|\/\//);
        total++;
      }
    }
    for(const slot of ['companion'])assert.equal(
      data.itemIconPath(classId,slot,catalog[slot][0].id),null,
      'unavailable slots should not advertise fake item icons');
  }
  assert.equal(total,43);
  assert.equal(data.itemIconPath('invalid','helmet','basic'),null);
  assert.equal(data.itemIconPath('bow','helmet','fake'),null);
});

test('original shirt and hood colors track the currently selected hero outfit',()=>{
  for(const classId of ['sword','wand']){
    const slot='armor';
    const first=data.itemIconPath(classId,slot,'basic','sand');
    const other=data.itemIconPath(classId,slot,'basic','purple');
    assert.notEqual(first,other);
    assert.match(first,/\/basic\/sand\.png$/);
    assert.match(other,/\/basic\/purple\.png$/);
  }
  for(const classId of ['bow','wand']){
    assert.notEqual(
      data.itemIconPath(classId,'helmet','basic','sand'),
      data.itemIconPath(classId,'helmet','basic','red'));
  }
  assert.equal(data.itemIconPath('sword','helmet','iron','red'),
    data.itemIconPath('sword','helmet','iron','blue'));
  assert.match(data.itemIconPath('wand','armor','basic','bad-color'),/\/sand\.png$/);
});

test('dyed shirts, hoods and capes resolve separate outfit-color and dye directories for all classes',()=>{
  for(const [classId,slot,item] of coloredItems)
    for(const outfitColor of colors)
      for(const dye of colors){
        const expected=path.posix.join('assets/equipment/icons/dyes',classId,slot,item,outfitColor,dye+'.png');
        assert.equal(data.itemIconPath(classId,slot,item,outfitColor,dye),expected);
      }
  assert.equal(data.itemIconPath('sword','armor','basic','sand','red'),
    'assets/equipment/icons/dyes/sword/armor/basic/sand/red.png');
});

test('non-color-dependent equipment omits the outfit-color directory and undyeable items keep original icons',()=>{
  const independent=[
    ['sword','helmet','iron'],['sword','helmet','royal'],['sword','armor','iron'],['sword','armor','royal'],
    ['bow','helmet','iron'],['bow','helmet','royal'],['bow','armor','basic'],['bow','armor','iron'],['bow','armor','royal'],
    ['wand','helmet','iron'],['wand','helmet','royal'],['wand','armor','iron'],['wand','armor','royal']
  ];
  for(const [classId,slot,item] of independent)
    for(const outfitColor of colors)
      for(const dye of colors)
        assert.equal(data.itemIconPath(classId,slot,item,outfitColor,dye),
          path.posix.join('assets/equipment/icons/dyes',classId,slot,item,dye+'.png'));
  for(const classId of ['sword','bow','wand'])
    for(const slot of ['weapon','shield'])
      for(const item of data.catalogForClass(classId)[slot])
        for(const dye of colors)
          assert.equal(data.itemIconPath(classId,slot,item.id,'purple',dye),
            path.posix.join('assets/equipment/icons',classId,slot,item.id+'.png'));
  for(const slot of ['helmet','cape'])
    assert.equal(data.itemIconPath('sword',slot,'none','purple','red'),
      `assets/equipment/icons/sword/${slot}/none.png`);
});

test('invalid outfit colors fall back to sand while invalid dyes retain the original portrait',()=>{
  for(const [classId,slot,item] of coloredItems){
    assert.equal(data.itemIconPath(classId,slot,item,'invalid-color','red'),
      path.posix.join('assets/equipment/icons/dyes',classId,slot,item,'sand/red.png'));
    assert.equal(data.itemIconPath(classId,slot,item,undefined,'blue'),
      path.posix.join('assets/equipment/icons/dyes',classId,slot,item,'sand/blue.png'));
    for(const dye of ['original','invalid-dye',null,undefined])
      assert.equal(data.itemIconPath(classId,slot,item,'forest',dye),
        path.posix.join('assets/equipment/icons',classId,slot,item,'forest.png'));
  }
  for(const [classId,slot,item] of [
    ['missing','armor','basic'],['sword','missing','basic'],['wand','helmet','missing'],
    ['bow','companion','wolf'],['sword','__proto__','none']
  ])assert.equal(data.itemIconPath(classId,slot,item,'sand','red'),null);
});

test('item buttons contain only a real image and the name, never a color swatch or descriptive subtitle',()=>{
  const js=fs.readFileSync(path.join(dist,'equipment-ui.js'),'utf8');
  const css=fs.readFileSync(path.join(dist,'equipment.css'),'utf8');
  const game=fs.readFileSync(path.join(dist,'game.js'),'utf8');
  assert.match(js,/createElement\('img'\)/);
  assert.match(js,/image\.src=data\.itemIconPath\(store\.classId,slot,item\.id,outfitColor,store\.getColor\(slot,item\.id\)\)/);
  assert.match(js,/image\.alt=''/);
  assert.match(js,/name\.textContent=item\.name/);
  assert.doesNotMatch(js,/item\.tone|item\.detail|equipment-item-swatch|createElement\('small'\)/);
  assert.doesNotMatch(css,/equipment-item-swatch/);
  assert.match(css,/\.equipment-item-image\{[^}]*image-rendering:pixelated/);
  assert.match(css,/\.equipment-item-art\{/);
  assert.match(game,/outfitColor:loadout\?\.outfitColor\|\|'sand'/);
  assert.match(js,/store\.equip\(slot,item\.id\)/);
  assert.match(js,/aria-pressed/);
});

test('the Pages build generates nonempty transparent LPC portraits for every displayed item',{
  skip:process.env.EMBER_EQUIPMENT_ICONS_BUILT!=='1'
},()=>{
  const folder=path.join(dist,'assets/equipment/icons');
  const manifest=JSON.parse(fs.readFileSync(path.join(folder,'manifest.json'),'utf8'));
  assert.equal(manifest.iconSize,64);
  assert.equal(manifest.icons.length,531);
  const included=new Set();
  for(const row of manifest.icons){
    assert.ok(row.path.startsWith('assets/equipment/icons/'));
    assert.ok(!included.has(row.path),'duplicate item icon: '+row.path);
    included.add(row.path);
    const png=fs.readFileSync(path.join(dist,row.path));
    assert.equal(png.subarray(1,4).toString(),'PNG',row.path);
    assert.equal(png.readUInt32BE(16),64,row.path);
    assert.equal(png.readUInt32BE(20),64,row.path);
    assert.ok(png.length>150,'unexpected empty asset: '+row.path);
  }
  const requested=new Set();
  for(const cls of ['sword','bow','wand'])
    for(const slot of ['helmet','armor','weapon','shield','cape'])
      for(const item of data.catalogForClass(cls)[slot])
        for(const outfitColor of colors)
          for(const dye of ['original',...colors]){
            const ref=data.itemIconPath(cls,slot,item.id,outfitColor,dye);
            assert.ok(included.has(ref),'missing item portrait: '+ref);
            requested.add(ref);
          }
  assert.equal(requested.size,531,'the runtime catalog must cover the complete generated icon manifest');
});
