// look-shots.cjs: pictures of the game in fixed scenes, to compare one build with another.
//   node tools/look-shots.cjs <game.html> <folder> [scene,scene | all] [WxH] [look]      e.g. dist/game.html shots/a chase,peaks 960x540 moon
// looks: golden, ember, moon (src/look/light.js). Extra scenes: SCENES=file.cjs, exporting { name: { hud, f: (g) => ... } }, where g is window.__game.
// Drawing without a graphics card is slow, so at most two of these run at once on this computer (the rest wait their turn).
const { chromium } = require('playwright'); const fs = require('fs');
const [,, file, out, only, size='960x540', look] = process.argv; const [W,H]=size.split('x').map(Number);
fs.mkdirSync(out,{recursive:true});
const S = {
  title: {hud:1, title:1},
  chase: {hud:1, f:g=>{g.fly('frigate');const P=g.player;g.raiders.clear();P.repair(1);P.pos.set(0,900,0);P.heading=0;P.sail=.8;g.waves.state='calm';g.waves.timer=1e9;g.cam.yaw=0;g.cam.pitch=.2;g.cam.zoom=1;g.step(3,{});}},
  sunward: {f:g=>{g.fly('frigate');const P=g.player;g.raiders.clear();P.repair(1);P.pos.set(-2500,820,1500);P.heading=-1.9;P.sail=.8;g.waves.state='calm';g.waves.timer=1e9;g.cam.yaw=.5;g.cam.pitch=.06;g.cam.zoom=1;g.step(3,{});}},
  side: {f:g=>{g.fly('brig');const P=g.player;g.raiders.clear();P.repair(1);P.pos.set(3000,760,-1500);P.heading=.6;P.sail=.9;g.waves.state='calm';g.waves.timer=1e9;g.cam.yaw=1.5;g.cam.pitch=.08;g.cam.zoom=.8;g.step(3,{});}},
  down: {f:g=>{g.fly('galleon');const P=g.player;g.raiders.clear();P.repair(1);P.pos.set(-4200,1500,-1200);P.heading=2.2;P.sail=.7;g.waves.state='calm';g.waves.timer=1e9;g.cam.yaw=.7;g.cam.pitch=.62;g.cam.zoom=1.1;g.step(3,{});}},
  low: {f:g=>{g.fly('cutter');const P=g.player;g.raiders.clear();P.repair(1);P.pos.set(-5200,170,-1800);P.heading=2.6;P.sail=.7;g.waves.state='calm';g.waves.timer=1e9;g.cam.yaw=.3;g.cam.pitch=.18;g.cam.zoom=1.2;g.step(3,{});}},
  peaks: {f:g=>{g.fly('skiff');const P=g.player;g.raiders.clear();P.repair(1);P.pos.set(6800,620,-5200);P.heading=2.4;P.sail=.7;g.waves.state='calm';g.waves.timer=1e9;g.cam.yaw=.2;g.cam.pitch=.16;g.cam.zoom=1.2;g.step(3,{});}},
  fight: {hud:1, f:g=>{g.fly('frigate');const P=g.player;g.raiders.clear();P.repair(1);P.pos.set(0,900,0);P.heading=0;P.sail=.7;g.waves.timer=1e9;g.raiders.setAI(false);g.waves.state='fight';
    const foe=g.raiders.spawn('frigate',P.pos.clone().add({x:150,y:4,z:30}),.1);g.raiders.spawn('cutter',P.pos.clone().add({x:-60,y:30,z:420}),Math.PI);g.cam.yaw=1.2;g.cam.pitch=.12;g.cam.zoom=1;
    for(let i=0;i<12;i++)g.step(.25,{fire:i%3===0,sail:0});foe.f.hit('hull',foe.f.full.hull*.45);foe.f.hit('sails',foe.f.full.sails*.5);foe.f.hit('crystals',foe.f.full.crystals*.4);P.hit('hull',P.full.hull*.3);P.hit('sails',P.full.sails*.25);g.step(1,{});}},
  broadside: {f:g=>{g.fly('manowar');const P=g.player;g.raiders.clear();P.repair(1);P.pos.set(0,900,0);P.heading=0;P.sail=.7;g.waves.state='fight';g.waves.timer=1e9;g.raiders.setAI(false);
    const foe=g.raiders.spawn('galleon',P.pos.clone().add({x:230,y:10,z:60}),.15);g.raiders.spawn('manowar',P.pos.clone().add({x:-120,y:40,z:700}),Math.PI-.3);g.cam.yaw=1.1;g.cam.pitch=.1;g.cam.zoom=1;
    foe.f.hit('hull',foe.f.full.hull*.6);g.step(2.5,{});g.step(.18,{fire:true});}},
};
if (process.env.SCENES) Object.assign(S, require(require('path').resolve(process.env.SCENES)));
// two slots, taken by making a folder; a slot left behind by a dead process is freed
const slotDir = '/tmp/sunstone-slots'; let slot = null;
const take = async () => { fs.mkdirSync(slotDir, { recursive: true }); for (;;) { for (const i of [0, 1]) { const d = `${slotDir}/${i}`; try { fs.mkdirSync(d); fs.writeFileSync(d + '/pid', String(process.pid)); slot = d; return; } catch { try { process.kill(+fs.readFileSync(d + '/pid', 'utf8'), 0); } catch (e) { if (e.code === 'ESRCH') fs.rmSync(d, { recursive: true, force: true }); } } } await new Promise((r) => setTimeout(r, 500 + Math.random() * 500)); } };
const give = () => { if (slot) { fs.rmSync(slot, { recursive: true, force: true }); slot = null; } };
process.on('exit', give); for (const k of ['SIGINT', 'SIGTERM']) process.on(k, () => process.exit(1));
(async()=>{
  await take();
  const env={...process.env,__EGL_VENDOR_LIBRARY_FILENAMES:'/usr/share/glvnd/egl_vendor.d/50_mesa.json',LIBGL_ALWAYS_SOFTWARE:'1',EGL_PLATFORM:'surfaceless',LP_NUM_THREADS:'2'};
  const b=await chromium.launch({env,executablePath:[process.env.CHROME_PATH,'/opt/pw-browsers/chromium'].find((p)=>p&&fs.existsSync(p)),args:process.env.SWIFT?['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']:['--use-gl=angle','--use-angle=gl-egl','--ignore-gpu-blocklist']});
  const p=await b.newPage({viewport:{width:W,height:H}});
  p.on('pageerror',e=>console.log('PAGEERR',e.message)); p.on('console',m=>{if(['error','warning'].includes(m.type()))console.log(m.type(),m.text().slice(0,1200));});
  // the game's own drawing loop is held still: only the pictures asked for are drawn
  await p.addInitScript(()=>{window.requestAnimationFrame=()=>1;});
  let t=Date.now(); await p.goto('file://'+require('path').resolve(file));
  await p.waitForFunction(()=>window.__game?.ready||!document.getElementById('error').hidden,null,{timeout:300000,polling:200});
  console.log('open',Date.now()-t,'ms', await p.evaluate(()=>{const gl=__game.renderer.getContext();const x=gl.getExtension('WEBGL_debug_renderer_info');return gl.getParameter(x.UNMASKED_RENDERER_WEBGL)+' '+(document.getElementById('error').textContent||'')}));
  const names=(only&&only!=='all'?only.split(','):Object.keys(S)); let begun=false;
  for(const n of names){const s=S[n]; t=Date.now();
    if(!s.title&&!begun){await p.evaluate(()=>{__game.begin('free');document.getElementById('help').hidden=true;__game.guide?.skip?.();});begun=true;}
    if(s.f)await p.evaluate('('+s.f.toString()+')(window.__game)');
    if(look)await p.evaluate(l=>{const g=window.__game;g.light.set(l);g.step(.6,{});},look);
    await p.evaluate(h=>{let st=document.getElementById('nohud')||document.head.appendChild(Object.assign(document.createElement('style'),{id:'nohud'}));st.textContent=h?'#help,#guide{display:none!important}':'body>*:not(#stage){display:none!important}';},s.hud);
    await p.evaluate(()=>{window.__game.pause?.(true)}).catch(()=>{});
    // a few pictures one after another, so what's built up over time (soft clouds, the lens's eye) has settled
    await p.evaluate(n=>{const g=window.__game;document.body.classList.add('ready');g.lens.cut?.();for(let i=0;i<n;i++)g.stage.render();},+(process.env.DRAWS||4));
    await p.screenshot({path:`${out}/${n}.png`,timeout:300000});
        await p.evaluate(()=>{window.__game.pause?.(false)}).catch(()=>{});
    console.log(n,Date.now()-t,'ms');
  }
  await b.close();
})();
