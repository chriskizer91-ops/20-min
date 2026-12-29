// garage.js: the port's garage, the panel the Captain spends shards in and picks the next voyage from. Five tabs:
//   Charts    which chart to sail next (Fair Winds, Rough Air, Black Sky): each one's next voyage, its danger, and how
//             ready the Captain's ship is for it
//   Ships     buy the next ship up, or choose which one to sail
//   Parts     buy parts and their upgrades (Mk I to V), and fit them into the ship's slots
//   Tuning    share the crystal power between sails, guns and lift (free)
//   Captain   the Captain's level and renown, and skill points for the Helm, Gunnery, Crew and Crystals
// Every change shows on the ship at once (her fittings, her numbers), and is saved.
import * as P from './progress.js';
import { STATS } from '../ships/index.js';
import { handling } from './flight.js';
import { icon, silhouette, skyArt } from './icons.js';

const $ = (id) => document.getElementById(id);
const MK = P.MARKS;
const pct = (x) => (Math.abs(x) < 0.005 ? '0%' : `${x > 0 ? '+' : '−'}${Math.round(Math.abs(x) * 100)}%`);
const WORDS = { hull: 'hull', sails: 'sails', crystals: 'crystals', speed: 'speed', turn: 'turning', climb: 'climbing', damage: 'damage',
  reload: 'reload time', range: 'range', pitch: 'gun tilt', swing: 'gun swing', power: 'power to share', repair: 'repairs' };
const { GAIN, COST } = P;
const CLASS = { skiff: 'Skiff', cutter: 'Cutter', brig: 'Brig', frigate: 'Frigate', galleon: 'Galleon', manowar: 'Man-o\'-war' };

// env: { captain(), names: { id: name }, changed(), setSail(), free() }
export function makeGarage(env) {
  let tab = 'charts', note = '', shown = '';
  const READY = { ready: 'ready for it', hard: 'a hard fight', beyond: 'not ready: it needs a stronger ship' };
  const C = () => env.captain();
  const say = (err, ok) => { note = err ?? ok ?? ''; if (!err) { P.save(C()); env.changed(); } render(); };

  function tabs() {
    for (const b of $('g-tabs').children) { b.setAttribute('aria-selected', String(b.dataset.tab === tab)); b.tabIndex = b.dataset.tab === tab ? 0 : -1; }
  }
  // what the part does at a mark, in words with numbers
  function partLine(Pt, m) {
    const g = Object.entries(Pt.plus).map(([k, x]) => `${pct(x * GAIN[m])} ${WORDS[k]}`).join(', ');
    const c = Object.entries(Pt.minus).map(([k, x]) => `${pct(x * COST[m])} ${WORDS[k]}`).join(', ');
    return `<small class="gain">${g}</small><small class="cost">${c}</small>`;
  }
  // how each ship fights, in a line (after the ship roles in the version made with ChatGPT that Chris sent)
  const ROLE = {
    skiff: ['Scout', 'Out-turns and out-climbs everything. Keep moving and trade shots with her bow gun.'],
    cutter: ['Fast raider', 'The fastest ship in the sky: choose your fight, then turn to bring her three side guns round.'],
    brig: ['All-rounder', 'Six guns a side. Fire one broadside while the other reloads.'],
    frigate: ['Hunter', 'Ten guns a side and a strong hull. Turn early and make each broadside count.'],
    galleon: ['Treasure fortress', 'Sixteen guns a side on two decks, and slow to turn: keep the raiders abeam and let them come.'],
    manowar: ['Ship of the line', 'Twenty-four guns a side and a hull of iron. She barely turns: the fight comes to her.'],
  };
  // what the next mark of a part would do to the strength of the ship being sailed (fitted in a free slot if it isn't)
  function strengthAfter(c, id) {
    const list = c.fitted[c.ship];
    const t = { ...c, parts: { ...c.parts, [id]: (c.parts[id] ?? 0) + 1 }, fitted: { ...c.fitted, [c.ship]: [...list] } };
    if (!list.includes(id) && P.fitPart(t, id) !== null) return null; // no slot for it (or the other kind of canvas): nothing to show
    return P.strength(t);
  }
  function shipStats(id) {
    const c = C(), S = STATS[id], H = handling(S), e = P.effects(c, id);
    const kmh = (v) => Math.round(v * 3.6);
    const row = (k, base, mult, unit = '') => `<dt>${k}</dt><dd>${Math.round(base * mult).toLocaleString()}${unit}${Math.abs(mult - 1) > 0.005 ? ` <i>${pct(mult - 1)}</i>` : ''}</dd>`;
    return `<dl class="g-stats">${row('Hull', S.hull, e.hull)}${row('Sails', S.sails, e.sails)}${row('Crystals', S.crystals, e.crystals)}`
      + `${row('Top speed', kmh(H.vmax), e.speed, ' km/h')}${row('Turning', (H.turn * 180) / Math.PI, e.turn, '° a second')}${row('Climbing', H.climb, e.climb, ' m/s')}`
      + `<dt>Strength</dt><dd>${P.strength(c, id).toFixed(1)}</dd><dt>Part slots</dt><dd>${P.SLOTS[id]}</dd>`
      + `<dt>Guns</dt><dd class="wide">${[[S.bow, 'at the bow'], [S.side, 'a side'], [S.stern, 'at the stern']].filter(([n]) => n).map((x) => x.join(' ')).join(', ')}</dd></dl>`;
  }

  function render() {
    const c = C(), free = env.free();
    tabs();
    const lv = P.levelOf(c.renown);
    const at = P.on(c), chart = P.CHARTS[c.chart];
    $('g-purse').innerHTML = free ? '<b>Free flight</b>everything is yours' : `<b>${icon('shard')} ${c.shards.toLocaleString()}<span class="quiet"> shards</span></b>${chart.name}, voyage ${at.voyage}, wave ${at.wave} of ${P.wavesIn(at.voyage)}`;
    $('g-sail').firstChild.textContent = free ? 'Back to the fight' : `Set sail: ${chart.name}, voyage ${at.voyage}`;
    $('g-note').textContent = note;
    let html = '';
    if (tab === 'charts') {
      html = `<p class="g-about">Pick the chart to sail. Each voyage has a danger, and needs a ship of a certain strength: your ship's
        strength comes from her class, her parts and your skills. The harder charts pay more, and Black Sky needs a strong ship.</p>` + P.CHART_ORDER.map((id) => {
        const C = P.CHARTS[id], a = P.on(c, id), open = P.chartOpen(c, id), sailing = c.chart === id;
        const D = P.dangerOf(id, a.voyage), n = P.wavesIn(a.voyage), ready = P.readiness(c, id);
        const btn = !open ? `<small class="later">${icon('lock')}Opens after ${C.opens.after} ${P.CHARTS[C.opens.chart].name} voyages</small>`
          : sailing ? '<button type="button" class="chip" disabled>Sailing this chart</button>'
            : `<button type="button" class="chip" data-act="chart" data-id="${id}">Sail this chart</button>`;
        return `<article class="g-chart g-${id}${sailing ? ' on' : ''}${open ? '' : ' shut'}">${skyArt(id)}<header><b>${C.name}</b><span>${P.doneOn(c, id)} voyage${P.doneOn(c, id) === 1 ? '' : 's'} done</span>${btn}</header>
          <p class="g-next">Voyage ${a.voyage}${a.wave > 1 ? `, wave ${a.wave} of ${n}` : `, ${n} waves`} · <b>danger ${D}</b> · needs strength ${P.needFor(id, a.voyage).toFixed(1)}</p>
          ${open ? `<p class="g-ready ${ready}">The ${env.names[c.ship]}, strength ${P.strength(c).toFixed(1)}: ${READY[ready]}</p>` : ''}
          <small>${C.about}</small></article>`;
      }).join('');
    } else if (tab === 'ships') {
      html = P.SHIP_ORDER.map((id) => {
        const own = c.ships.includes(id), sailing = c.ship === id, price = P.SHIP_PRICE[id];
        const btn = sailing ? '<button type="button" class="chip" disabled>Sailing her</button>'
          : own ? `<button type="button" class="chip" data-act="sail" data-id="${id}">Sail her</button>`
            : `<button type="button" class="chip buy" data-act="buyship" data-id="${id}"${c.shards < price ? ' aria-disabled="true"' : ''}>Buy · ${price.toLocaleString()}</button>`;
        return `<article class="g-card${sailing ? ' on' : ''}">${silhouette(id)}<header><b>${env.names[id]}</b><span>${CLASS[id]}</span>${btn}</header>`
          + `<p class="g-role"><b>${ROLE[id][0]}.</b> ${ROLE[id][1]}</p>${shipStats(id)}</article>`;
      }).join('');
    } else if (tab === 'parts') {
      const list = c.fitted[c.ship], slots = P.SLOTS[c.ship];
      html = `<p class="g-slots">${list.length} of ${slots} slot${slots > 1 ? 's' : ''} used on the ${env.names[c.ship]}</p>` + P.PARTS.map((Pt) => {
        const m = c.parts[Pt.id] ?? 0, fitted = list.includes(Pt.id), next = m + 1;
        const buy = m >= P.MAX_MARK ? '' : !P.markOpen(c, next) ? `<small class="later">${MK[next]} once you've beaten danger ${P.MARK_FROM[next]}</small>`
          : `<button type="button" class="chip buy" data-act="buypart" data-id="${Pt.id}"${c.shards < Pt.price[m] && !free ? ' aria-disabled="true"' : ''}>${m ? `Upgrade to ${MK[next]}` : 'Buy Mk I'} · ${Pt.price[m].toLocaleString()}</button>`;
        const fit = !m ? '' : `<button type="button" class="chip" data-act="${fitted ? 'unfit' : 'fit'}" data-id="${Pt.id}" aria-pressed="${fitted}">${fitted ? `${icon('tick')} Fitted` : 'Fit'}</button>`;
        const after = m < P.MAX_MARK && P.markOpen(c, next) ? strengthAfter(c, Pt.id) : null, now = P.strength(c);
        const preview = after == null ? '' : `<small class="g-preview">${MK[next]} on the ${env.names[c.ship]}: strength ${now.toFixed(1)}, then <b class="${after > now ? 'up' : after < now ? 'down' : ''}">${after.toFixed(1)}</b></small>`;
        return `<article class="g-part${fitted ? ' on' : ''}"><header><b>${Pt.name}</b><span>${m ? MK[m] : 'Not bought'}</span></header>`
          + `<div class="g-what">${partLine(Pt, Math.max(1, m))}${preview}</div><footer>${fit}${buy}</footer></article>`;
      }).join('');
    } else if (tab === 'tuning') {
      const e = P.effects(c);
      const row = (k, name) => `<div class="g-row"><label for="g-p-${k}">${icon({ sails: 'sails', guns: 'gun', lift: 'crystals' }[k])}${name}</label><input id="g-p-${k}" type="range" min="0" max="100" value="${Math.round(c.power[k] * 100)}" data-power="${k}"><output>${Math.round(c.power[k] * 100)}%</output></div>`;
      html = `<p class="g-about">Tuning is free. More power to the sails is more speed; to the guns, faster reloads and a little more damage;
        to the lift, faster climbing. The pipes on deck glow with each share.</p>${row('sails', 'Sails')}${row('guns', 'Guns')}${row('lift', 'Lift')}
        <p class="g-about">With this tuning and her parts: speed ${pct(e.speed - 1)}, reload time ${pct(e.reload - 1)}, damage ${pct(e.damage - 1)}, climbing ${pct(e.climb - 1)}.</p>
        <button type="button" class="chip" data-act="even">Share evenly</button>`;
    } else {
      const pts = P.skillPoints(c);
      html = `<div class="g-level"><b>Level ${lv.level}</b>${lv.need ? `<span class="meter"><i style="width:${(lv.into / lv.need) * 100}%"></i></span><small>${lv.into} of ${lv.need} renown to level ${lv.level + 1}</small>` : '<small>The top level</small>'}</div>
        <p class="g-about">${pts > 0 ? `<b>${pts}</b> skill point${pts > 1 ? 's' : ''} to spend.` : 'Renown from raiders and waves wins levels; each level is a skill point.'}
        ${c.best ? `Best voyage beaten: danger ${c.best}.` : ''}</p>` + P.SKILLS.map((S) => {
        const r = c.ranks[S.id], A = S.ability;
        const pips = Array.from({ length: P.MAX_RANK }, (_, i) => `<i class="${i < r ? 'on' : ''}${i === 1 || i === 3 || i === 5 ? ' mark' : ''}"></i>`).join('');
        const per = Object.entries(S.per).map(([k, x]) => `${pct(x)} ${WORDS[k]}`).join(', ');
        return `<article class="g-skill"><header><b>${S.name}</b><span class="pips">${pips}</span>
          <button type="button" class="chip buy" data-act="rank" data-id="${S.id}"${pts <= 0 || r >= P.MAX_RANK ? ' aria-disabled="true"' : ''}>Rank up</button></header>
          <small>Each rank: ${per}.</small>
          <small class="${r >= 2 ? 'gain' : ''}">${A.name} (${A.key.toUpperCase()}): ${A.about.toLowerCase()} for ${A.time[0]} s, every ${A.cooldown} s. ${r >= 2 ? 'Unlocked' : 'Unlocks at rank 2'}; stronger at rank 4, sooner at rank 6.</small></article>`;
      }).join('');
    }
    const stay = shown === tab ? $('g-body').scrollTop : 0; shown = tab;
    $('g-body').innerHTML = html; $('g-body').scrollTop = stay;
  }

  // one handler for every button and slider in the panel
  $('g-body').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-act]'); if (!b) return;
    const c = C(), id = b.dataset.id, free = env.free();
    switch (b.dataset.act) {
      case 'chart': if (!P.chartOpen(c, id)) return say('That chart isn\'t open yet'); c.chart = id; return say(null, `${P.CHARTS[id].name} it is: set sail when you're ready`);
      case 'buyship': return say(P.buyShip(c, id), `The ${env.names[id]} is yours`);
      case 'sail': return say(P.chooseShip(c, id), `Sailing the ${env.names[id]}`);
      case 'buypart': {
        if (free) { c.parts[id] = Math.min(P.MAX_MARK, (c.parts[id] ?? 0) + 1); return say(null, ''); }
        const m = P.nextMark(c, id), err = P.buyPart(c, id);
        return say(err, `${P.partById(id).name} ${MK[m]} bought${c.fitted[c.ship].includes(id) ? '' : ': fit it to use it'}`);
      }
      case 'fit': return say(P.fitPart(c, id, true), `${P.partById(id).name} fitted`);
      case 'unfit': return say(P.fitPart(c, id, false), `${P.partById(id).name} taken off`);
      case 'rank': return say(P.rankUp(c, id), `${P.SKILLS.find((S) => S.id === id).name} rank ${c.ranks[id]}`);
      case 'even': c.power = { sails: 1 / 3, guns: 1 / 3, lift: 1 / 3 }; return say(null, '');
    }
  });
  $('g-body').addEventListener('input', (e) => {
    const k = e.target.dataset.power; if (!k) return;
    P.setPower(C(), k, +e.target.value / 100);
    for (const key of ['sails', 'guns', 'lift']) { const el = $(`g-p-${key}`); if (el !== e.target) el.value = Math.round(C().power[key] * 100); el.nextElementSibling.textContent = `${Math.round(C().power[key] * 100)}%`; }
    P.save(C()); env.changed();
  });
  $('g-body').addEventListener('change', (e) => { if (e.target.dataset.power) { note = ''; render(); } });
  for (const b of $('g-tabs').children) b.addEventListener('click', () => { tab = b.dataset.tab; note = ''; render(); });
  // the arrow keys move along the tabs
  $('g-tabs').addEventListener('keydown', (e) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (!step) return;
    e.preventDefault(); e.stopPropagation();
    const all = [...$('g-tabs').children], b = all[(all.findIndex((x) => x.dataset.tab === tab) + step + all.length) % all.length]; b.click(); b.focus();
  });
  $('g-sail').addEventListener('click', () => env.setSail());

  return {
    open() { $('port').hidden = false; document.body.classList.add('in-port'); note = ''; $('g-body').scrollTop = 0; tab = env.free() ? 'ships' : 'charts'; render(); },
    close() { $('port').hidden = true; document.body.classList.remove('in-port'); },
    render, get tab() { return tab; }, set tab(t) { tab = t; render(); },
  };
}
