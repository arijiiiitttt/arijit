/*!
 * arijit.js - a little sprite companion for any web page.
 *
 *   <script src="https://YOUR-HOST/arijit.js"></script>        (in <head> or <body>)
 *
 * Optional attributes on the <script> tag:
 *   data-size="96"        standing height in px            data-speed="1"       movement speed multiplier
 *   data-follow="false"   don't chase the cursor           data-perch="false"   don't climb page elements
 *   data-interact="false" can't be poked / dragged         data-persist="false" don't remember position
 *   data-selector="..."   CSS selector of climbable things data-atlas="url"     use a different atlas image
 *   data-comments="false"  he stops commenting on images/buttons/links  data-entrance="false" no jump-in entrance on page load  data-dog="visit|follow|false"  dog mode (default visit)
 *   data-sound="false"    turn off the music/sfx (default on)         data-button="true"   show a small on/off button
 *   Hide/show: Alt+Shift+A.  Tips: put data-arijit-say="text" on any element.
 *
 * Opt an element out with data-arijit="ignore".  Opt extra elements in with data-arijit-perch.
 * Console / JS API: window.arijit  (say, goTo, perchOn, throwAt, pose, sleep, wake, play, dog, setSize, destroy)
 */
(function () {
  'use strict';
  if (window.__arijitLoaded) return;
  window.__arijitLoaded = true;

  /* ---- injected by build.py ------------------------------------------------ */
  var ATLAS = /*ATLAS*/;
  var ATLAS_URL = "/*ATLAS_URL*/";
  var ANIMS = /*ANIMS*/;
  /* -------------------------------------------------------------------------- */

  var script = document.currentScript;
  var ds = (script && script.dataset) || {};
  var bool = function (v, d) { return v === undefined ? d : !(v === 'false' || v === '0'); };
  var CFG = {
    size: +ds.size || 96,
    speed: +ds.speed || 1,
    follow: bool(ds.follow, true),
    perch: bool(ds.perch, true),
    interact: bool(ds.interact, true),
    comments: bool(ds.comments, true),
    persist: bool(ds.persist, true),
    entrance: bool(ds.entrance, true),
    dog: !ANIMS.dog ? 'off' : ds.dog === undefined ? 'visit' : (ds.dog === 'false' || ds.dog === '0' ? 'off' : ds.dog),
    sound: bool(ds.sound, true),
    button: bool(ds.button, false),
    selector: ds.selector ||
      'img, video, canvas, button, input, textarea, select, h1, h2, h3, nav, header, footer, aside, figure, table, pre, ' +
      '.card, .btn, [class*="card"], [class*="button"], [data-arijit-perch]',
    atlas: ds.atlas || ATLAS_URL
  };
  var REDUCED = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  var STORE = 'arijit:v1', ENTERED = 'arijit:entered';

  var rnd = function (a, b) { return a + Math.random() * (b - a); };
  var pick = function (arr) { return arr[Math.floor(Math.random() * arr.length)]; };
  var clamp = function (v, a, b) { return Math.max(a, Math.min(b, v)); };
  var clock = function () { return performance.now() / 1000; };
  var sc = function () { return CFG.size / ATLAS.target_h; };

  /* ======================================================================== */
  /*  Poses: what he can do while standing around. Add a row = add a behaviour */
  /*   anim: animation name   dur: [min,max] secs   say / sayList+sayEvery     */
  /*   w: {g: weight on ground, p: weight on a ledge}   minQuiet: secs without */
  /*   mouse movement required                                                 */
  /* ======================================================================== */
  var POSES = {
    stand:   { w: { g: 0.22, p: 0.18 } },
    sit:     { dur: [7, 14], w: { g: 0.20, p: 0.22 } },
    phone:   { anim: 'phone', dur: [4, 7], say: '…', w: { g: 0.08, p: 0.10 } },
    scout:   { then: 'lookthere', anim: 'scout', dur: [4, 6], say: '?', w: { g: 0.06, p: 0.08 } },
    map:     { then: 'lookthere', anim: 'map', dur: [5, 8], say: '…', w: { g: 0.05, p: 0.05 } },
    laptop:  { then: ['laptopwin', 'laptopstress', 'stretchlap'], anims: ['laptop', 'laptop_sit', 'laptop_desk'], dur: [7, 12], say: '…', w: { g: 0.05, p: 0.04 } },
    laptopwin:    { anim: 'laptop_win', dur: [1.8, 1.8], say: 'it works!' },
    laptopstress: { anim: 'laptop_stress', dur: [2.2, 2.2], say: 'why?!' },
    stretchlap:   { anim: 'laptop_stretch', dur: [1.8, 1.8], say: 'mmh…' },
    laptoplie:    { anim: 'laptop_lie', dur: [6, 10], say: '…', w: { g: 0.02, p: 0 }, minQuiet: 6 },
    floatcode:    { anim: 'laptop_float', dur: [4, 6], say: 'compiling…', w: { g: 0.02, p: 0.02 } },
    laptophop:    { anim: 'laptop_hop', dur: [3, 5], sayList: ['yay', 'ship it!'], sayEvery: 1.8, w: { g: 0.02, p: 0.02 } },
    think:        { then: ['idea', 'scratchhead', 'hmm'], anims: ['think_a', 'think_stool', 'idea_finger'], dur: [4, 7], say: 'hmm…', w: { g: 0.06, p: 0.06 } },
    idea:         { anim: 'idea', dur: [1.8, 1.8], say: 'idea!' },
    scratchhead:  { anims: ['cf_a', 'cf_b', 'cf_c', 'cf_d'], dur: [2.2, 2.2], say: '?' },
    hmm:          { anim: 'think_a', dur: [2, 2], say: '…' },
    notes:        { anim: 'notepad', dur: [4, 7], say: '✎', w: { g: 0.04, p: 0.04 } },
    stress:       { anim: 'headhands', dur: [2.5, 3.5], say: 'argh…', w: { g: 0.02, p: 0.03 } },
    wallLean:     { anim: 'lean_wall', dur: [5, 9], w: { g: 0.03, p: 0.02 }, minQuiet: 4 },
    poke:         { anim: 'squat_poke', dur: [3, 5], say: 'hm?', w: { g: 0.03, p: 0 } },
    cheer:   { anim: 'cheer', dur: [1.2, 1.2], say: '♥' },
    yell:    { anim: 'yell', dur: [1.4, 1.4], say: 'yay!' },
    throw:   { anim: 'throw', dur: [0.95, 0.95] },
    hide:    { anim: 'crouch', dur: [2, 3], face: 'face_scared' },
    dizzy:   { anim: 'sit_c', dur: [3, 3.5], face: 'face_shock' },
    worried: { anim: 'sit_c', dur: [2.4, 2.4], face: 'face_sad' },
    sad:     { anim: 'sit_c', dur: [2.6, 2.6], face: 'face_sad' },
    angry:   { anim: 'sit_angry', dur: [1.6, 1.6], face: 'face_angry' },
    laugh:   { anim: 'cheer', dur: [1.4, 1.4], face: 'face_laugh' },
    point:   { anim: 'point', anims: ['point', 'pt_up', 'pt_up2', 'pt_down', 'pt_yell', 'pt_walk', 'pt_two', 'pt_cheer', 'pt_hip', 'pt_kneel'], dur: [1.3, 1.3], say: '!' },
    waithip: { anims: ['wt_hip', 'wt_hip2'], dur: [3, 6], sayList: ['…', 'hmm', '*waits*'], sayEvery: 4, w: { g: 0.08, p: 0.08 }, minQuiet: 3 },
    waitcross: { anim: 'wt_cross', dur: [3, 6], sayList: ['…', 'still here', 'tap tap'], sayEvery: 4, w: { g: 0.07, p: 0.07 }, minQuiet: 4 },
    waitlook: { anims: ['wt_a', 'wt_b', 'wt_c'], dur: [3, 6], w: { g: 0.07, p: 0.07 }, minQuiet: 2 },
    scared:  { anim: 'scared', dur: [1.2, 1.8], sayList: ['aaah!', 'eek!'], sayEvery: 0.8, w: { g: 0.015, p: 0.015 } },
    joy:     { anims: ['joy', 'joy_b'], dur: [1.4, 2.2], sayList: ['weee!', 'yay yay!', 'woohoo!'], sayEvery: 1, w: { g: 0.04, p: 0.03 } },
    reach:   { anims: ['reach', 'reach_b'], dur: [1.2, 1.8], sayList: ['wait for me!', 'come back!'], sayEvery: 1.2, w: { g: 0.02, p: 0 } },
    surprise: { anim: 'pt_surprise', dur: [1.4, 2], sayList: ['ooh!', 'and you!'], sayEvery: 1, w: { g: 0.03, p: 0.03 } },
    overthere: { anim: 'pt_scratch', dur: [2, 3], say: 'over there…?', w: { g: 0.03, p: 0.03 } },
    sulk:    { anim: 'sulk', dur: [2.5, 4], sayList: ['hmph', '…'], sayEvery: 2, w: { g: 0.025, p: 0.03 } },
    thumbs:  { anim: 'thumb', dur: [1.4, 2], sayList: ['nice!', 'cool!'], sayEvery: 1, w: { g: 0.04, p: 0.04 } },
    pack:    { anim: 'pack', dur: [2.5, 4], say: 'ready!', w: { g: 0.025, p: 0.02 } },
    laptoplift: { anim: 'laptop_lift', dur: [2, 3], sayList: ['got it!', 'look!'], sayEvery: 1.2, w: { g: 0.02, p: 0.02 } },
    laptophug: { anim: 'laptop_hug', dur: [3, 5], sayList: ['mine!', 'my precious'], sayEvery: 2, w: { g: 0.02, p: 0.02 } },
    laptopperch: { anim: 'laptop_perch', dur: [5, 9], say: '…', w: { g: 0.03, p: 0.03 } },
    showoff: { anims: ['pt_run', 'pt_cheer', 'pt_peace', 'pt_thumb', 'pt_you'], dur: [1.6, 2.4], sayList: ['you!', 'nice!', 'there!'], sayEvery: 1.3, w: { g: 0.03, p: 0.03 } },
    confused: { then: ['scratchhead', 'shrug', 'hmm'], anims: ['cf_a', 'cf_f', 'cf_g', 'cf_h', 'cf_i', 'cf_j', 'cf_k', 'cf_l', 'cf_m', 'cf_n', 'cf_o', 'cf_p', 'cf_e'], dur: [2.6, 4.2], sayList: ['?', 'huh?', 'hmm…'], sayEvery: 1.8, w: { g: 0.05, p: 0.05 } },
    shrug:   { anims: ['sh_a', 'sh_b', 'sh_c', 'sh_d'], dur: [1.8, 2.4], sayList: ['idk', '¯\\_(ツ)_/¯', 'who knows'], sayEvery: 2, w: { g: 0.03, p: 0.03 } },
    lost:    { then: 'shrug', anim: 'cf_map', dur: [4, 6], say: 'where…?', w: { g: 0.03, p: 0.03 } },
    panic:   { anim: 'cf_panic', dur: [1.6, 2.2], sayList: ['aaah!', 'no no no'], sayEvery: 1, w: { g: 0.015, p: 0.02 } },
    stumble: { then: 'confused', anim: 'cf_stumble', dur: [1.4, 1.8], say: '!?', w: { g: 0.02, p: 0 } },
    slouch:  { anim: 'cf_slouch', dur: [2.5, 3.5], say: 'sigh…', w: { g: 0.02, p: 0.02 } },
    peek:    { anim: 'peek', dur: [3, 5], w: { g: 0.03, p: 0 } },
    tablet:  { then: 'cheer2', anim: 'tablet', dur: [5, 8], say: '…', w: { g: 0.05, p: 0.05 } },
    tiptoe:  { anim: 'tiptoe', dur: [3, 5], say: 'shh', w: { g: 0.04, p: 0.03 } },
    kneel:   { anim: 'kneel', dur: [3, 5], say: 'hm?', w: { g: 0.04, p: 0 } },
    chill:   { anim: 'chill', dur: [6, 11], w: { g: 0.03, p: 0.04 }, minQuiet: 5 },
    breath:  { anims: ['tired', 'ex_a', 'ex_b', 'ex_c'], dur: [1.6, 2.4], sayList: ['phew…', '*pant*'], sayEvery: 1.4 },
    skid:    { anims: ['skid', 'skid_b', 'skid_c', 'skid_d'], dur: [0.5, 0.5], then: 'breath', force: 1 },
    creep:   { anim: 'creep', dur: [3, 5], say: 'shh', w: { g: 0.03, p: 0.02 } },
    binoc:   { then: 'lookthere', anim: 'binoc', dur: [3, 5], say: '?', w: { g: 0.04, p: 0.05 } },
    wave:    { anim: 'wave', dur: [1.3, 1.3], sayList: ['hi!', 'hey!'], sayEvery: 9 },
    stretch: { anim: 'cheer_b', dur: [1, 1], say: 'mmh…' },
    hello:   { anim: 'cheer_b', dur: [1.3, 1.3], sayList: ['hi!', 'hey!'], sayEvery: 9 },
    remark:  { anim: 'point', dur: [3.6, 3.6] },
    ponder:  { anim: 'look', dur: [3.6, 3.6] },
    thanks:  { anim: 'cheer_b', dur: [1.5, 1.5], say: 'thank you!' },
    yawn:    { anim: 'cheer_b', dur: [1.7, 1.7], say: '*yaaawn*' },
    dance:   { then: 'breath', anims: 'dance_', dur: [5, 8], sayList: ['♪', '♫', '♪'], sayEvery: 1.2, w: { g: 0.03, p: 0.025 } },
    sitback: { anim: 'sit_back', dur: [7, 13], w: { g: 0.02, p: 0.07 } },
    lie:     { anim: 'lie', dur: [6, 10], w: { g: 0.03, p: 0 }, minQuiet: 5 },
    belly:   { anim: 'belly', dur: [4, 7], say: '…', w: { g: 0.02, p: 0 } },
    lookthere: { anims: ['pt_up', 'pt_up2', 'pt_run', 'pt_walk', 'point'], dur: [1.6, 1.6], say: 'look!', w: { g: 0.03, p: 0.03 } },
    knees:   { anim: 'sit_knees', dur: [6, 11], w: { g: 0.03, p: 0.04 }, minQuiet: 4 },
    rest:    { anim: 'sit_rest', dur: [7, 12], w: { g: 0.03, p: 0.05 }, minQuiet: 4 },
    drowse:  { anim: 'sit_drowse', dur: [5, 9], say: 'zzz…', w: { g: 0.02, p: 0.03 }, minQuiet: 8 },
    cheer2:  { anim: 'cheer_b', dur: [1.4, 1.4], say: 'woo!' }
  };

  /* ======================================================================== */
  /*  State                                                                    */
  /* ======================================================================== */
  var P = {
    x: 0, y: 0, z: 0,            // feet position (viewport px), z = hop height
    face: 1, dir: 'down',
    mode: 'idle',                // idle | alert | move | goto | climb | perched | jump | held | enter
    t: 0, hide: false,
    pose: 'stand', poseT: 0, poseDur: 3, sitAnim: 'sit_a', lastSay: 0, sleepAnim: 'sleep',
    anim: 'idle', animT: 0, walked: 0, vel: 0, zT: 1, dreamT: 14, remarkCool: 0, enterKind: 'time', pet: 0, petCool: 0, mediaCool: 0, shakeCool: 0, sawMedia: false, lullT: 6, lastHour: -1, awayFor: 60, awayMark: 0, enterBack: false, exitY: 0, away: false, hx: 1, hy: 0, lean: 0, energy: 0.8, ranDist: 0, lastFace: 1, hist: [], glanceT: 2, glanceUntil: 0, hiCool: 8, stopR: 0, tripD: 0, pauseAt: 0, pauseT: 0, alertDur: 0.35, alertAnim: 'look',
    idleT: 0, running: false, carry: false, sneak: false, push: false, pushAnim: 'push_box', costumeAnim: 'idle', hideCool: 0, reactCool: 0, game: null, stepT: 0, snoreT: 0,
    perch: null,                 // {el,u,t0}
    goal: null, jump: null, held: null, shot: null,
    travelMark: 0, stroll: null, lastHover: null
  };
  var mouse = { x: 0, y: 0, has: false, lastMove: -99, travel: 0, hover: null, speed: 0 };
var HID = false, NIGHT = false, pokes = [], tipEl = null, tipTimer = 0, awayAt = 0, scr = { y: 0, t: 0, acc: 0, cool: 0, dy: 0, sv: 0, on: false, sy: 0, st: 0 }, btnEl = null;
var SLEEPS = ['sleep', 'sleep_pillow', 'sleep_back', 'sleep_star', 'sleep_belly', 'sleep_curl', 'sleep_bag', 'sleep_side', 'sleep_drool', 'sleep_rock', 'sleep_e0', 'sleep_e5', 'sleep_e10', 'sleep_e21', 'sleep_e27', 'sleep_e29'];
var COSTUMES = Object.keys(ANIMS).filter(function (k) { return k.indexOf('cos_') === 0; });
  var door = null, dog = { on: false, x: 0, y: 0, dir: 1, t: 0, near: false, next: 0 };
  var pebble = null;
  var raf = 0, last = 0, alive = true, dtS = 0;
  var root, spriteEl, shadowEl, bubEl, doorEl, dogEl, pebEl, bubT = 0;

  /* ======================================================================== */
  /*  DOM                                                                      */
  /* ======================================================================== */
  /* ---- sprite rendering: atlas is pre-scaled ONCE to the on-screen size, each frame is a 1:1 pixel copy
         into a small canvas that is only repainted when the frame changes. Moving = transform only. */
  var DPR = Math.min(window.devicePixelRatio || 1, 2), SCALED = null, KS = 1, CW = 0, CH = 0, ATLAS_IMG = null;
  function rebuildAtlas() {
    KS = sc() * DPR;
    SCALED = document.createElement('canvas');
    SCALED.width = Math.ceil(ATLAS.w * KS); SCALED.height = Math.ceil(ATLAS.h * KS);
    var c = SCALED.getContext('2d');
    c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'high';
    c.drawImage(ATLAS_IMG, 0, 0, SCALED.width, SCALED.height);
    var mw = 0, mh = 0;
    for (var k in ATLAS.frames) { var f = ATLAS.frames[k]; if (f.w > mw) mw = f.w; if (f.h > mh) mh = f.h; }
    CW = Math.ceil(mw * sc()) + 8; CH = Math.ceil(mh * sc()) + 8;
    [spriteEl, doorEl, dogEl].forEach(function (L) {
      if (!L) return;
      L.el.width = Math.ceil(CW * DPR); L.el.height = Math.ceil(CH * DPR);
      L.el.style.width = CW + 'px'; L.el.style.height = CH + 'px';
      L.el.style.transformOrigin = (CW / 2) + 'px ' + (CH - 4) + 'px';
      L.key = null;
    });
    if (shadowEl) { shadowEl.style.height = Math.max(6, CFG.size * 0.1) + 'px'; shadowEl.style.width = CFG.size * 0.55 + 'px'; }
  }
  function layer() {
    var cv = document.createElement('canvas');
    cv.style.cssText = 'position:absolute;left:0;top:0;display:none;will-change:transform;image-rendering:auto;';
    return { el: cv, ctx: cv.getContext('2d'), key: null, shown: false, tf: '' };
  }
  // paint frame `name` into layer L (only if it changed) and place it with feet at (x,y)
  function draw(L, name, x, y, face, lift, tilt) {
    var f = ATLAS.frames[name]; if (!f) return 0;
    if (L.key !== name) {
      L.key = name;
      var sx = Math.floor(f.x * KS), sy = Math.floor(f.y * KS), sw = Math.ceil(f.w * KS), sh = Math.ceil(f.h * KS);
      var dx = Math.round(CW / 2 * DPR - f.ax * KS), dy = Math.round((CH - 4) * DPR - f.h * KS);
      L.ctx.clearRect(0, 0, L.el.width, L.el.height);
      L.ctx.drawImage(SCALED, sx, sy, sw, sh, dx, dy, sw, sh);
    }
    if (!L.shown) { L.el.style.display = 'block'; L.shown = true; }
    var px = Math.round((x - CW / 2) * DPR) / DPR, py = Math.round((y - (lift || 0) - (CH - 4)) * DPR) / DPR;
    var tf = 'translate3d(' + px + 'px,' + py + 'px,0) scaleX(' + face + ')' + (tilt ? ' rotate(' + tilt.toFixed(2) + 'deg)' : '');
    if (tf !== L.tf) { L.tf = tf; L.el.style.transform = tf; }
    return f.h * sc();
  }
  function hideLayer(L) { if (L.shown) { L.el.style.display = 'none'; L.shown = false; } }
  function build() {
    var st = document.createElement('style');
    st.id = 'arijit-style';
    st.textContent =
      '@keyframes arijitpop{0%{scale:.15;translate:0 26px;opacity:0}55%{scale:1.12;translate:0 -3px;opacity:1}100%{scale:1;translate:0 0;opacity:1}}' +
      '@keyframes arijitz{0%{opacity:0;transform:translate(0,0) scale(.5)}20%{opacity:1}100%{opacity:0;transform:translate(26px,-52px) scale(1.5) rotate(12deg)}}' +
      '@keyframes arijitring{0%{transform:translate(-50%,-50%) scale(.2);opacity:.9}100%{transform:translate(-50%,-50%) scale(1.6);opacity:0}}' +
      '#arijit-root,#arijit-root *{box-sizing:border-box}';
    document.documentElement.appendChild(st);

    root = document.createElement('div');
    root.id = 'arijit-root';
    root.setAttribute('aria-hidden', 'true');
    root.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;pointer-events:none;z-index:2147483647;overflow:visible;contain:layout style;';

    shadowEl = document.createElement('div');
    shadowEl.style.cssText = 'position:absolute;left:0;top:0;border-radius:50%;background:radial-gradient(ellipse at center,rgba(0,0,0,.28),rgba(0,0,0,0) 70%);will-change:transform;';
    doorEl = layer(); spriteEl = layer(); dogEl = layer();
    pebEl = document.createElement('div');
    pebEl.style.cssText = 'position:absolute;left:0;top:0;width:10px;height:10px;margin:-5px 0 0 -5px;border-radius:50%;display:none;' +
      'background:radial-gradient(circle at 35% 30%,#b9a6ff,#6b4fd1 60%,#3d2a8f);box-shadow:0 0 6px rgba(107,79,209,.7);will-change:transform;';
    bubEl = document.createElement('div');
    bubEl.style.cssText = 'position:absolute;left:0;top:0;display:none;background:#fff;color:#2b2233;border:2px solid #2b2233;' +
      'border-radius:9px;padding:1px 8px 3px;font:700 14px/1.25 ui-monospace,Menlo,Consolas,monospace;white-space:nowrap;' +
      'box-shadow:0 2px 0 rgba(0,0,0,.25);transform-origin:50% calc(100% + 8px);will-change:transform;';
    var tail = document.createElement('div');
    tail.style.cssText = 'position:absolute;left:50%;bottom:-6px;width:8px;height:8px;background:#fff;border:2px solid #2b2233;' +
      'border-top:none;border-left:none;transform:translateX(-50%) rotate(45deg);';
    bubEl.appendChild(tail);
    root.appendChild(shadowEl); root.appendChild(doorEl.el); root.appendChild(spriteEl.el);
    root.appendChild(dogEl.el); root.appendChild(pebEl); root.appendChild(bubEl);
    document.documentElement.appendChild(root);
  }

  // t = seconds in this animation, w = distance walked (px) in it. Locomotion anims have a `stride` (in body heights per
  // full cycle) so the legs always match the ground speed; others are time based.
  var RUNG = [['b09', 'hi!'], ['b20', 'hey!'], ['b07', 'over there!'], ['b06', 'wait!'], ['b11', '?'], ['b16', 'this way?'], ['a21', 'wheee'], ['a22', 'yay!'], ['a23', 'eek!'], ['b28', '!!'], ['b12', 'hehe'], ['b13', 'grr'], ['b23', 'late late late'], ['a11', 'got it'], ['i14', 'hi!'], ['j29', 'woo!'], ['i23', 'catch!'], ['j27', 'yay!'], ['i17', 'aaah!'], ['j25', 'eek!'], ['m29', 'haha'], ['m28', 'raaah'], ['m26', 'whoa'], ['m25', 'hmph'], ['m24', 'hehe'], ['n03', 'woo!'], ['n09', 'hehe'], ['n10', 'ow ow'], ['n13', 'yay!'], ['n22', 'hi!'], ['n28', 'phew'], ['n11', 'grr'], ['k19', 'this way!'], ['k20', 'look!']];
  function frameNameOf(animName, t, w) {
    if (P.runG && clock() < P.runG.until && (animName === 'run_side' || animName === 'run_fast' || animName === 'run_diag') && ATLAS.frames[P.runG.f]) return P.runG.f;
    var a = ANIMS[animName] || ANIMS.idle, names = a.frames, n = names.length, i;
    if (a.stride) i = Math.floor(w / (a.stride * CFG.size) * n) % n;
    else { i = Math.floor(t * a.fps); i = a.loop === false ? Math.min(i, n - 1) : i % n; }
    return names[i] && ATLAS.frames[names[i]] ? names[i] : ANIMS.idle.frames[0];
  }
  function bobOf(animName, t, w) {
    var a = ANIMS[animName];
    if (!a || !a.bob) return 0;
    if (a.stride) return Math.abs(Math.sin(w / (a.stride * CFG.size) * Math.PI * 2)) * a.bob * CFG.size;
    return Math.abs(Math.sin(t * (a.bobHz || 6))) * a.bob * CFG.size;
  }
  function frameNow() { return ATLAS.frames[frameNameOf(P.anim, P.animT, P.walked)]; }

  function render() {
    var natL = P.face < 0 && ANIMS[P.anim + '_L'] && !(P.runG && clock() < P.runG.until), rAnim = natL ? P.anim + '_L' : P.anim;   // real left-facing art: no mirroring (keeps the S readable)
    var name = frameNameOf(rAnim, P.animT, P.walked), f = ATLAS.frames[name], h;
    var lift = P.z + bobOf(P.anim, P.animT, P.walked) - scr.sy;
    if (P.hide) { hideLayer(spriteEl); shadowEl.style.display = 'none'; h = f.h * sc(); }
    else {
      shadowEl.style.display = 'block';
      var lt = P.moving ? (P.running ? 5.5 : 1.8) * Math.min(1, P.vel / (CFG.size * 1.2)) : 0;
      P.lean += (lt - P.lean) * 0.18;
      h = draw(spriteEl, name, P.x, P.y, natL ? 1 : P.face, lift, Math.abs(P.lean) < 0.05 ? 0 : P.lean);
      var shrink = 1 - Math.min(P.z / (CFG.size * 1.2), 0.5);
      shadowEl.style.transform = 'translate3d(' + (P.x - CFG.size * 0.275) + 'px,' + (P.y + scr.sy - CFG.size * 0.05) + 'px,0) scaleX(' + shrink + ')';
    }
    // door prop (entrance)
    if (door && ATLAS.frames.prop_door) { draw(doorEl, 'prop_door', door.x, door.y, 1, 0); doorEl.el.style.opacity = door.a; }
    else hideLayer(doorEl);
    // dog
    if (dog.on) {
      var dn = frameNameOf('dog', dog.t, 0);
      draw(dogEl, dn, dog.x, dog.y, dog.dir, dog.moving === false ? 0 : bobOf('dog', dog.t, 0));
    } else hideLayer(dogEl);
    // pebble
    if (pebble) {
      pebEl.style.display = 'block';
      pebEl.style.transform = 'translate3d(' + pebble.px + 'px,' + pebble.py + 'px,0)';
    } else pebEl.style.display = 'none';
    // speech bubble
    bubLift = lift; bubH = h;
    if (bubT > 0 && !P.hide) {
      placeBubble();
      var fade = bubT < 0.2 ? bubT / 0.2 : 1;
      bubEl.style.opacity = fade; bubEl.style.scale = fade < 1 ? 0.7 + 0.3 * fade : '';
    } else bubEl.style.display = 'none';
  }

  // The bubble is placed with left/top (not transform) so that its pop animation scales around the tail tip,
  // which sits on his head - it grows out of him instead of flying in from the page corner.
  var bubLift = 0, bubH = 0, bubW = 0, bubHt = 0;
  function measureBubble() { bubEl.style.display = 'block'; bubW = bubEl.offsetWidth; bubHt = bubEl.offsetHeight; }
  function placeBubble() {
    bubEl.style.display = 'block';
    bubEl.style.left = Math.round(P.x - bubW / 2) + 'px';
    bubEl.style.top = Math.round(P.y - bubLift - bubH + CFG.size * 0.06 - bubHt - 8) + 'px';
  }
  function say(text, secs) {
    bubT = secs || 1.6;
    while (bubEl.childNodes.length > 1) bubEl.removeChild(bubEl.lastChild);
    var long = text.length > 22;
    bubEl.style.padding = '1px 8px 3px';
    bubEl.style.whiteSpace = long ? 'normal' : 'nowrap';
    bubEl.style.width = long ? '210px' : 'auto';
    bubEl.style.textAlign = 'center';
    bubEl.appendChild(document.createTextNode(text));
    measureBubble(); placeBubble();
    bubEl.style.animation = 'none'; void bubEl.offsetWidth; bubEl.style.animation = 'arijitpop .26s cubic-bezier(.2,.9,.3,1.2)';
    sfx('pop');
  }
  // show one of his own faces from the sheets in the bubble
  function emote(name, secs) {
    var f = ATLAS.frames[name];
    if (!f) { say('!', secs); return; }
    bubT = secs || 1.6; jingle(name);
    while (bubEl.childNodes.length > 1) bubEl.removeChild(bubEl.lastChild);
    var fd = document.createElement('canvas');
    var fsx = Math.floor(f.x * KS), fsy = Math.floor(f.y * KS), fsw = Math.ceil(f.w * KS), fsh = Math.ceil(f.h * KS);
    fd.width = fsw; fd.height = fsh; fd.style.cssText = 'display:block;width:' + fsw / DPR + 'px;height:' + fsh / DPR + 'px;';
    fd.getContext('2d').drawImage(SCALED, fsx, fsy, fsw, fsh, 0, 0, fsw, fsh);
    bubEl.style.padding = '3px'; bubEl.style.width = 'auto'; bubEl.style.whiteSpace = 'nowrap';
    bubEl.appendChild(fd);
    measureBubble(); placeBubble();
    bubEl.style.animation = 'none'; void bubEl.offsetWidth; bubEl.style.animation = 'arijitpop .26s cubic-bezier(.2,.9,.3,1.2)';
    sfx('pop');
  }

  /* ---- tiny synth sound (off unless data-sound="true") -------------------- */
  var AC = null;
  function audio(create) {
    if (!AC && create) { try { AC = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) {} }
    if (AC && AC.state === 'suspended') AC.resume();
    return AC;
  }
  function tone(f, d, type, vol, slide, at) {
    if (!CFG.sound || HID) return;
    var c = audio(false); if (!c || c.state !== 'running') return;
    var o = c.createOscillator(), g = c.createGain(), t = c.currentTime + (at || 0), v = vol || 0.04;
    o.type = type || 'square'; o.frequency.setValueAtTime(f, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + d);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + Math.min(0.012, d / 4));
    g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    o.connect(g); g.connect(c.destination); o.start(t); o.stop(t + d + 0.02);
  }
  // little melodies: notes like "C5 E5 G5", '-' is a rest, b/# for flats/sharps. Played with accurate audio-clock timing.
  var SEMI = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  function hz(n) {
    var m = /^([A-G])([#b]?)(\d)$/.exec(n); if (!m) return 0;
    var midi = 12 * (+m[3] + 1) + SEMI[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
    return 440 * Math.pow(2, (midi - 69) / 12);
  }
  var JING = {
    sit:     ['G4 E4', 0.16, 'sine', 0.035],           phone:   ['E5 C5 E5 -', 0.09, 'square', 0.02],
    guitar:  ['C4 E4 G4 C5 G4 E4 G4 C5', 0.13, 'triangle', 0.05],   scout:   ['C5 D5 E5 G5', 0.09, 'triangle', 0.04],
    map:     ['A4 C5 B4 E5', 0.12, 'triangle', 0.04],   books:   ['D4 F4 A4 D5', 0.12, 'sine', 0.04],
    sword:   ['C5 G4 C5 E5 G5', 0.07, 'sawtooth', 0.02], laptop:  ['G6 G6 - G6 A6 G6', 0.05, 'square', 0.015],
    cheer:   ['C5 E5 G5 C6', 0.08, 'triangle', 0.05],   yell:    ['G5 G5 C6', 0.09, 'square', 0.03],
    cheer2:  ['C5 G5 C6 E6', 0.07, 'triangle', 0.05],   hello:   ['G5 C6', 0.09, 'triangle', 0.05],
    hide:    ['E4 Eb4 D4', 0.14, 'sine', 0.04],         dizzy:   ['C5 B4 Bb4 A4 Ab4 G4', 0.07, 'sine', 0.04],
    worried: ['E4 D4 C4', 0.16, 'sine', 0.04],          sad:     ['A4 G4 E4 D4', 0.2, 'sine', 0.04],
    angry:   ['C3 C3 Db3', 0.1, 'sawtooth', 0.03],      laugh:   ['C5 E5 C5 E5 G5', 0.07, 'triangle', 0.05],
    point:   ['A5 E6', 0.07, 'square', 0.025],          cosplay: ['C5 C5 E5 G5 C6', 0.1, 'triangle', 0.05],
    peek:    ['E4 G4', 0.1, 'sine', 0.035],             drink:   ['C4 G3', 0.07, 'sine', 0.04],
    tablet:  ['E6 G6 E6', 0.05, 'square', 0.015],       box:     ['C3 C3 - C3', 0.07, 'square', 0.04],
    tiptoe:  ['C5 - E5 - G5 -', 0.07, 'triangle', 0.035], kneel:  ['F4 A4', 0.1, 'sine', 0.035],
    chill:   ['C4 E4 G4 B4', 0.22, 'sine', 0.03],       breath:  ['G4 E4 C4', 0.15, 'sine', 0.035],
    stretch: ['C4 E4 G4', 0.2, 'sine', 0.035],          sleep:   ['E4 G4 D4 F4 C4', 0.35, 'sine', 0.022],
    sitsleepy: ['G4 E4 C4', 0.3, 'sine', 0.025],        notice:  ['E5 A5', 0.045, 'triangle', 0.035],
    perch:   ['C5 G5 E5', 0.08, 'triangle', 0.045],     climb:   ['C4 D4 E4 F4', 0.1, 'triangle', 0.035],
    door:    ['C4 G4 C5', 0.12, 'triangle', 0.045],     woof:    ['D3 A2', 0.09, 'sawtooth', 0.04],
    tag:     ['D5 A4 D5 F5', 0.07, 'square', 0.03],     win:     ['C5 E5 G5 C6', 0.08, 'triangle', 0.05],
    face_scared: ['E4 Eb4 D4', 0.1, 'sine', 0.04],      face_angry: ['C3 C3 Db3', 0.1, 'sawtooth', 0.03],
    face_cry: ['A4 G4 E4', 0.2, 'sine', 0.04],          face_sad: ['A4 G4 E4', 0.2, 'sine', 0.04],
    face_laugh: ['C5 E5 C5 E5 G5', 0.07, 'triangle', 0.05], face_shock: ['G5 G3', 0.08, 'square', 0.03],
    face_think: ['C5 D5 -', 0.14, 'sine', 0.035],       face_skeptic: ['E4 Eb4', 0.14, 'sine', 0.035],
    face_determined: ['C4 G4 C5', 0.09, 'triangle', 0.045],
    face_wink: ['E5 G5', 0.07, 'triangle', 0.04], face_blush: ['G4 C5 E5', 0.12, 'sine', 0.035], face_grin: ['C5 E5 G5', 0.07, 'triangle', 0.045],
    face_stars: ['C5 E5 G5 C6 E6', 0.06, 'triangle', 0.045], face_smirk: ['E4 G4', 0.12, 'sine', 0.03], face_smug: ['G4 E4 C5', 0.1, 'sine', 0.03],
    face_dizzy: ['C5 B4 Bb4 A4', 0.08, 'sine', 0.035], face_sick: ['C4 B3 Bb3', 0.14, 'sine', 0.035], face_bored: ['E4 E4', 0.16, 'sine', 0.025],
    face_sob: ['A4 F4 E4 D4', 0.16, 'sine', 0.04], face_sob2: ['A4 F4 E4 D4', 0.16, 'sine', 0.04], face_shout: ['C3 E3', 0.08, 'sawtooth', 0.03],
    face_grumpy: ['D3 D3', 0.12, 'sawtooth', 0.02], face_worried: ['E4 D4 E4', 0.12, 'sine', 0.03], face_grimace: ['E4 F4 E4', 0.08, 'square', 0.02], face_calm: ['C5 G4', 0.12, 'sine', 0.025],
    dance:   ['C5 E5 G5 E5 C5 G4 C5', 0.12, 'triangle', 0.05], lie: ['C4 G3', 0.25, 'sine', 0.03], belly: ['E4 C4', 0.15, 'sine', 0.03],
    sitback: ['G4 C5', 0.2, 'sine', 0.03], lookthere: ['A5 E6', 0.07, 'square', 0.025], yawn: ['E4 C4 A3', 0.25, 'sine', 0.04],
    face_happy: ['C5 E5 G5 E5 G5 C6', 0.08, 'triangle', 0.05], face_surprised: ['G5 G3', 0.08, 'square', 0.03],
    face_confused: ['E5 D5 E5 C5', 0.1, 'sine', 0.035], face_think2: ['C5 D5 -', 0.14, 'sine', 0.035],
    face_scared2: ['E4 Eb4 D4 Db4', 0.09, 'sine', 0.04], face_sad2: ['A4 G4 E4', 0.2, 'sine', 0.04], thanks: ['C5 G5 C6', 0.09, 'triangle', 0.05],
    remark:  ['A5 E6', 0.07, 'square', 0.02], ponder: ['E5 G5', 0.09, 'sine', 0.03],
    showoff: ['C5 E5 G5 E5 G5', 0.07, 'triangle', 0.045], confused: ['E5 D5 E5 C5', 0.11, 'sine', 0.035], shrug: ['G4 E4 G4 D4', 0.1, 'triangle', 0.035],
    lost:    ['A4 B4 A4 G4 -', 0.13, 'triangle', 0.035], panic: ['C6 B5 C6 B5 C6', 0.05, 'square', 0.025], stumble: ['G5 E5 C5 G4', 0.06, 'square', 0.03],
    slouch:  ['E4 D4 C4', 0.2, 'sine', 0.035], scratchhead: ['E5 D5 E5', 0.09, 'sine', 0.03], hmm: ['C5 D5 -', 0.14, 'sine', 0.03],
    think:   ['C5 E5 D5 -', 0.13, 'sine', 0.035], idea: ['C5 G5 C6 E6', 0.06, 'triangle', 0.05], notes: ['E5 G5 E5', 0.12, 'sine', 0.025],
    stress:  ['E4 Eb4 D4 Db4', 0.09, 'sawtooth', 0.025], wallLean: ['C4 E4', 0.25, 'sine', 0.025], poke: ['D5 F5', 0.1, 'sine', 0.03],
    knees:   ['G4 E4', 0.2, 'sine', 0.025], rest: ['C4 G4', 0.22, 'sine', 0.025], drowse: ['E4 D4 C4', 0.3, 'sine', 0.02],
    creep:   ['C4 - D4 - E4 -', 0.12, 'triangle', 0.03], binoc: ['C5 E5 G5', 0.1, 'triangle', 0.035], wave: ['G5 C6 E6', 0.07, 'triangle', 0.05],
    scared: ['C6 B5 C6 B5', 0.05, 'square', 0.025], joy: ['C5 E5 G5 C6 G5 C6', 0.06, 'triangle', 0.05], reach: ['G4 C5 E5', 0.08, 'triangle', 0.04],
    surprise: ['G5 C6', 0.07, 'triangle', 0.045], overthere: ['E5 D5 E5', 0.1, 'sine', 0.03], sulk: ['D4 C4', 0.2, 'sine', 0.03], thumbs: ['C5 G5', 0.07, 'triangle', 0.05],
    pack: ['C4 E4 G4', 0.1, 'triangle', 0.035], laptoplift: ['C5 E5 G5', 0.08, 'triangle', 0.045], laptophug: ['E4 G4 E4', 0.12, 'sine', 0.03], laptopperch: ['G4 E4 C4', 0.2, 'sine', 0.025],
    skid:    ['G5 C5 G4', 0.05, 'sawtooth', 0.025], laptopwin: ['C5 E5 G5 C6', 0.07, 'triangle', 0.05], laptopstress: ['E4 D4 Db4', 0.1, 'square', 0.02],
    stretchlap: ['C4 E4 G4', 0.2, 'sine', 0.03], laptoplie: ['G4 E4', 0.22, 'sine', 0.025], floatcode: ['C6 E6 G6 E6', 0.07, 'square', 0.012],
    laptophop: ['C5 G5 C6 G5 E6', 0.06, 'triangle', 0.045], hello: ['G5 C6', 0.09, 'triangle', 0.05], run: ['C5 G5', 0.05, 'triangle', 0.03],
    ok:      ['C5 E5 G5 C6', 0.08, 'triangle', 0.05],   err:     ['E4 Eb4', 0.12, 'square', 0.03]
  };
  var lastJing = 0;
  function jingle(name) {
    var j = JING[name]; if (!j || !CFG.sound || HID) return;
    var tnow = clock(); if (tnow - lastJing < 0.25) return; lastJing = tnow;   // never stack melodies
    var ns = j[0].split(' '), step = j[1];
    for (var i = 0; i < ns.length; i++) { if (ns[i] === '-') continue; var f = hz(ns[i]); if (f) tone(f, step * 1.6, j[2], j[3], 0, i * step); }
  }
  var PENTA = ['C5', 'D5', 'E5', 'G5', 'A5', 'C6', 'A5', 'G5', 'E5', 'D5'], stepI = 0;
  function sfx(n) {
    if (!CFG.sound) return;
    switch (n) {
      case 'step': tone(120 + Math.random() * 30, 0.05, 'triangle', 0.02); tone(hz(PENTA[stepI++ % PENTA.length]), 0.12, 'sine', P.running ? 0.022 : 0.014); break;
      case 'pop': tone(520, 0.08, 'sine', 0.045, 820); break;
      case 'note': { var root = pick(['C4', 'D4', 'E4', 'G4']), r = hz(root); tone(r, 0.5, 'triangle', 0.045); tone(r * 1.25, 0.5, 'triangle', 0.03, 0, 0.05); tone(r * 1.5, 0.5, 'triangle', 0.03, 0, 0.1); break; }
      case 'snore': tone(110, 0.8, 'sine', 0.03, 70); break;
      case 'jump': tone(330, 0.2, 'triangle', 0.04, 660); break;
      case 'land': tone(120, 0.08, 'triangle', 0.04); tone(hz('G4'), 0.08, 'sine', 0.025, 0, 0.04); break;
      case 'throw': tone(600, 0.15, 'sawtooth', 0.02, 200); break;
      case 'hit': tone(180, 0.12, 'square', 0.04, 90); break;
    }
  }
  function ring(x, y) {
    var r = document.createElement('div');
    r.style.cssText = 'position:absolute;left:' + x + 'px;top:' + y + 'px;width:' + CFG.size * 0.7 + 'px;height:' + CFG.size * 0.7 + 'px;' +
      'border:3px solid #6b4fd1;border-radius:50%;animation:arijitring .5s ease-out forwards;';
    root.appendChild(r);
    setTimeout(function () { r.remove(); }, 600);
    sfx('hit');
  }

  /* ======================================================================== */
  /*  Helpers                                                                  */
  /* ======================================================================== */
  function setAnim(name) { if (P.anim !== name) { P.anim = name; P.animT = 0; P.walked = 0; } }
  function bounds() {
    return { minX: CFG.size * 0.3, maxX: innerWidth - CFG.size * 0.3, minY: CFG.size * 1.0, maxY: innerHeight - 2 };
  }
  function clampPos() {
    var b = bounds();
    P.x = clamp(P.x, b.minX, b.maxX); P.y = clamp(P.y, b.minY, b.maxY);
  }
  function mdist() { return mouse.has ? Math.hypot(mouse.x - P.x, mouse.y - P.y) : Infinity; }
  function faceMouse() { if (mouse.has && Math.abs(mouse.x - P.x) > 8) P.face = mouse.x >= P.x ? 1 : -1; }
  var STOP_R = function () { return CFG.size * 0.7; };
  var asleep = function () { return P.pose === 'sleep' || P.pose === 'sitsleepy'; };

  function steer(tx, ty, dt, allowRun) {
    var dx = tx - P.x, dy = ty - P.y, d = Math.hypot(dx, dy);
    if (d < 0.5) return 0;
    // heading eases toward the target so paths curve instead of snapping, and animation direction never flickers
    var ux = dx / d, uy = dy / d;
    if (P.vel < 12 || d < CFG.size * 0.5) { P.hx = ux; P.hy = uy; }
    else { var kk = Math.min(1, dt * 8); P.hx += (ux - P.hx) * kk; P.hy += (uy - P.hy) * kk; var hl = Math.hypot(P.hx, P.hy) || 1; P.hx /= hl; P.hy /= hl; }
    var ax = Math.abs(P.hx), ay = Math.abs(P.hy);
    var bias = P.dir === 'side' ? 1.5 : 0.8;
    P.dir = ax * bias > ay ? 'side' : (P.hy > 0 ? 'down' : 'up');
    if (P.dir === 'side') { if (Math.abs(P.hx) > 0.12) P.face = P.hx >= 0 ? 1 : -1; }
    else if (P.dir === 'up') { if (ax > ay * 0.3) P.face = P.hx >= 0 ? 1 : -1; else if (ax < ay * 0.15) P.face = 1; }
    else P.face = 1;
    var canRun = allowRun && !P.carry && !P.sneak && !P.push;
    if (P.running && P.dir === 'side' && clock() > (P.runGNext || 0) && P.vel > CFG.size * 2.5) {     // a little gesture while running
      P.runGNext = clock() + rnd(5, 11);
      if (Math.random() < 0.3) { var rg = pick(RUNG); P.runG = { f: rg[0], until: clock() + rnd(0.3, 0.45) }; jingle('run'); if (Math.random() < 0.5) say(rg[1], 1); }
    }
    if (canRun) {
      if (!P.running && d > CFG.size * 2.8) P.running = true;
      if (P.running && d < CFG.size * 1.6) P.running = false;
    } else P.running = false;
    if (P.dir === 'side' && P.face !== P.lastFace) P.vel *= 0.3;   // turning around takes a moment
    P.lastFace = P.face;
    var speed = (P.running ? CFG.size * 4.2 : (P.sneak ? CFG.size * 0.8 : (P.push ? CFG.size * 0.85 : CFG.size * 1.9))) * CFG.speed;
    speed = Math.min(speed, d * 7 + CFG.size * 0.35);           // ease out when close
    P.vel += (speed - P.vel) * Math.min(1, dt * 12);             // ease in
    P.steered = true;
    var step = Math.min(P.vel * dt, d);
    speed *= 0.82 + P.energy * 0.28;                               // tired = slower
    P.x += P.hx * step; P.y += P.hy * step; P.walked += step;
    if (P.running) P.ranDist += step; P.tripD += step;
    if (P.carry) setAnim(P.dir === 'side' ? 'carry_side' : 'carry_down');
    else if (P.sneak) setAnim(P.dir === 'side' ? 'crawl_side' : 'crawl_slow');
    else if (P.push) setAnim(P.pushAnim);
    else {
      var kind = P.dir === 'up' ? (ax > ay * 0.3 ? 'updiag' : 'up') : P.dir === 'side' ? (P.hy < 0 && ay > ax * 0.5 ? 'updiag' : 'side') : P.dir;
      setAnim((P.running ? (kind === 'side' && P.vel > CFG.size * 9 && ANIMS.run_fast ? 'run_fast' : 'run_') + (kind === 'side' && P.vel > CFG.size * 9 && ANIMS.run_fast ? '' : kind) : 'walk_' + kind));
    }
    return d - step;
  }

  function toIdle() {
    P.mode = 'idle'; P.pose = 'stand'; P.poseT = 0; P.poseDur = rnd(2.5, 5); P.idleT = 0;
    P.perch = null; P.goal = null; P.running = false; P.z = 0; P.carry = false; P.sneak = false; P.push = false; P.hide = false;
    P.travelMark = mouse.travel;
    faceMouse();
  }

  /* ---- finding things to stand on ---------------------------------------- */
  function candidates() {
    var out = [], els, vw = innerWidth, vh = innerHeight, minTop = CFG.size * 1.15;
    try { els = document.querySelectorAll(CFG.selector); } catch (e) { return out; }
    for (var i = 0; i < els.length && out.length < 80; i++) {
      var el = els[i];
      if (root.contains(el) || el.closest('[data-arijit="ignore"]')) continue;
      var r = el.getBoundingClientRect();
      if (r.width < CFG.size * 0.8 || r.height < 24) continue;
      if (r.top < minTop || r.top > vh - 30 || r.left > vw - 20 || r.right < 20) continue;
      if (r.height > vh * 0.75) continue;
      var cs = getComputedStyle(el);
      if (cs.visibility === 'hidden' || cs.display === 'none' || +cs.opacity < 0.2) continue;
      out.push({ el: el, r: r });
    }
    return out;
  }
  function perchOk(el) {
    if (!el || !el.isConnected) return null;
    var r = el.getBoundingClientRect();
    if (r.top < CFG.size * 0.8 || r.top > innerHeight - 8 || r.width < CFG.size * 0.5) return null;
    return r;
  }

  /* ---- high-level actions ------------------------------------------------- */
  function startPerchTrip(c) {
    if (!c) { var list = candidates(); if (!list.length) return false; c = pick(list); }
    var el = c.el || c, r = c.r || el.getBoundingClientRect();
    var left = r.left - 6, right = r.right + 6;
    var useLeft = P.x < r.left + r.width / 2;
    if (useLeft && left < CFG.size * 0.35) useLeft = false;
    if (!useLeft && right > innerWidth - CFG.size * 0.35) useLeft = true;
    P.goal = { type: 'perch', el: el, side: useLeft ? -1 : 1 };
    P.mode = 'goto'; P.t = 0; P.perch = null;
    P.carry = Math.random() < 0.2; P.sneak = false; P.push = false;
    return true;
  }
  function startWander() {
    var b = bounds();
    P.goal = { type: 'point', x: clamp(P.x + rnd(-1, 1) * CFG.size * 3, b.minX, b.maxX), y: clamp(P.y + rnd(-1, 1) * CFG.size * 1.5, b.minY, b.maxY) };
    P.mode = 'goto'; P.t = 0;
    var r = Math.random();
    P.carry = r < 0.2; P.sneak = !P.carry && r < 0.35; P.push = !P.carry && !P.sneak && r < 0.5;
    if (P.push) {
      P.pushAnim = pick(['push_box', 'push_gray']);
      P.goal.y = P.y; P.goal.x = clamp(P.x + (Math.random() < 0.5 ? -1 : 1) * CFG.size * rnd(1.5, 3), b.minX, b.maxX);
    }
  }
  function beginFollow(force) {
    var long = P.idleT > 4 || P.pose === 'sit' || asleep();
    P.perch = null; P.carry = false; P.sneak = false; P.push = false;
    P.stopR = CFG.size * rnd(0.7, 1.5); P.tripD = 0; P.pauseAt = rnd(5, 9) * CFG.size; P.pauseT = 0;
    if (asleep()) { P.pose = 'stand'; P.poseT = 0; P.mode = 'alert'; P.t = 0; P.alertDur = 1.1; P.alertAnim = 'cheer_b'; say('mmh…', 1); jingle('stretch'); }
    else if (long && !force) {
      P.mode = 'alert'; P.t = 0; P.alertDur = rnd(0.35, 0.75); P.alertAnim = 'look'; setAnim('look'); faceMouse(); say('!', 0.7); jingle('notice');
    } else if (!force && Math.random() < 0.5) {            // small human reaction delay
      P.mode = 'alert'; P.t = 0; P.alertDur = rnd(0.12, 0.3); P.alertAnim = 'look'; faceMouse();
    } else { P.mode = 'move'; P.t = 0; }
  }
  function jumpTo(tx, ty, opts) {
    opts = opts || {};
    P.afterJump = null; P.carry = false; P.sneak = false; P.push = false;
    var dist = Math.hypot(tx - P.x, ty - P.y);
    P.jump = { x0: P.x, y0: P.y, tx: tx, ty: ty, t: 0, dur: clamp(0.35 + dist / (CFG.size * 5), 0.4, 0.9),
      h: opts.h != null ? opts.h : CFG.size * 0.45, perch: opts.perch || null };
    P.mode = 'jump'; P.perch = null; setAnim('jump'); sfx('jump');
    P.face = tx >= P.x ? 1 : -1;
  }
  function leavePerch() {
    var tx, ty;
    if (mouse.has && clock() - mouse.lastMove < 4) {
      var ang = Math.atan2(mouse.y - P.y, mouse.x - P.x);
      tx = P.x + Math.cos(ang) * CFG.size * 1.2; ty = clamp(mouse.y, P.y + CFG.size * 0.6, innerHeight - 4);
    } else { tx = P.x + rnd(-1, 1) * CFG.size; ty = Math.min(innerHeight - 4, P.y + CFG.size * rnd(1.0, 1.8)); }
    tx = clamp(tx, CFG.size * 0.4, innerWidth - CFG.size * 0.4);
    P.perch = null;
    jumpTo(tx, ty, { h: CFG.size * 0.35 });
    P.afterJump = function () { if (mouse.has && clock() - mouse.lastMove < 5 && mdist() > STOP_R()) beginFollow(true); else toIdle(); };
  }
  function throwAt(tx, ty) {
    if (P.mode === 'held' || P.mode === 'jump' || P.mode === 'climb' || P.mode === 'enter') return;
    if (P.mode !== 'idle' && P.mode !== 'perched') { var pp = P.perch; toIdle(); if (pp) P.perch = null; }
    P.face = tx >= P.x ? 1 : -1;
    P.shot = { tx: tx, ty: ty, fired: false };
    startPose('throw', 0.95);
  }

  /* ---- pose logic shared by ground + perch -------------------------------- */
  function startPose(name, dur) {
    var def = POSES[name] || {};
    P.pose = name; P.poseT = 0; P.lastSay = 0;
    if (name !== 'stand' && name !== 'sleep') { P.hist.push(name); if (P.hist.length > 3) P.hist.shift(); }
    P.poseDur = dur != null ? dur : (def.dur ? rnd(def.dur[0], def.dur[1]) : rnd(3, 6));
    if (name === 'sit') P.sitAnim = P.perch ? 'sit_side' : pick(['sit_a', 'sit_b', 'sit_c', 'sit_d', 'sit_e', 'sit_f', 'sit_g', 'sit_h', 'sit_i', 'sit_k', 'sit_l']);
    P.poseAnim = null;
    if (def.anims) { var pool = Array.isArray(def.anims) ? def.anims : Object.keys(ANIMS).filter(function (k) { return k.indexOf(def.anims) === 0; }); P.poseAnim = pick(pool); }
    if (name === 'cosplay') P.costumeAnim = COSTUMES.length ? pick(COSTUMES) : 'idle';
    jingle(name);
    if (def.face) emote(def.face, Math.min(P.poseDur, 2.2));
    else if (def.say) say(def.say, Math.min(P.poseDur, 2.2)); else bubT = 0;
    P.travelMark = mouse.travel;
  }
  var CALM = { think: 1, notes: 1, laptoplie: 1, wallLean: 1, sit: 1, phone: 1, tablet: 1, drink: 1, reading: 1, chill: 1, map: 1, books: 1, laptop: 1, peek: 1 };
  var ACTIVE = { sword: 1, box: 1, guitar: 1, scout: 1, tiptoe: 1, kneel: 1 };
  function timeMul(n) {
    var h = new Date().getHours();
    if (h >= 5 && h < 11) return n === 'drink' ? 2.4 : (n === 'sword' || n === 'box') ? 1.3 : 1;
    if (h >= 11 && h < 14) return n === 'drink' ? 1.8 : (n === 'reading' || n === 'books') ? 1.2 : 1;
    if (h >= 14 && h < 17) return 1;
    if (h >= 17 && h < 22) return (n === 'reading' || n === 'laptop' || n === 'tablet' || n === 'chill' || n === 'guitar' || n === 'dance') ? 1.6 : 1;
    return (n === 'chill' || n === 'sit' || n === 'lie' || n === 'sitback') ? 2.2 : (n === 'box' || n === 'sword' || n === 'dance' || n === 'cheer2') ? 0.25 : 1;
  }
  function pickPose(onPerch, quiet) {
    var names = [], total = 0;
    for (var n in POSES) {
      var d = POSES[n]; if (!d.w) continue;
      if (d.minQuiet && quiet < d.minQuiet) continue;
      var w = onPerch ? d.w.p : d.w.g;
      if (CALM[n]) w *= 0.45 + (1 - P.energy) * 1.6; else if (ACTIVE[n]) w *= 0.3 + P.energy * 1.4;
      w *= timeMul(n);
      if (P.hist.indexOf(n) >= 0) w *= 0.25;                   // don't repeat the last few things
      if (w > 0) { names.push([n, w]); total += w; }
    }
    var r = Math.random() * total;
    for (var i = 0; i < names.length; i++) { r -= names[i][1]; if (r <= 0) return names[i][0]; }
    return 'stand';
  }
  function wakeAndFollow() {
    if (P.perch) { say('!', 0.7); leavePerch(); return; }
    beginFollow();
  }
  function posesTick(dt) {
    P.poseT += dt; P.idleT += dt;
    var quiet = clock() - mouse.lastMove;
    var onPerch = !!P.perch, d = mdist();

    // cursor woke us up?
    if (CFG.follow && mouse.has) {
      var moved = mouse.travel - P.travelMark;
      var need = asleep() ? 140 : 40;
      var far = onPerch ? d > CFG.size * 2.5 : d > STOP_R() * 1.5;
      var thresh = onPerch ? Math.max(need, 320) : need;
      if (far && moved > thresh && quiet < 1.5) { wakeAndFollow(); return; }
    }

    var def = POSES[P.pose];
    switch (P.pose) {
      case 'stand':
        P.glanceT -= dt; P.hiCool -= dt;
        if (d < CFG.size * 4 && d !== Infinity) {
          faceMouse(); setAnim(Math.abs(mouse.x - P.x) > 14 ? 'look' : 'idle');
          if (quiet > 3 && P.hiCool <= 0 && Math.random() < dt * 0.08) { P.hiCool = rnd(25, 50); startPose('hello'); return; }
        } else {
          if (P.glanceT <= 0) {                                  // looks around by himself
            P.glanceT = rnd(2, 5); P.glanceUntil = P.t + rnd(0.7, 1.4);
            if (Math.random() < 0.6) P.face = -P.face;
          }
          setAnim(P.t < P.glanceUntil ? 'look' : 'idle');
        }
        break;
      case 'sit': setAnim(P.sitAnim); break;
      case 'sitsleepy': setAnim('sit_sleepy'); break;
      case 'sleep': setAnim(P.sleepAnim); P.snoreT += dt; if (P.snoreT > 2.8) { P.snoreT = 0; sfx('snore'); } break;
      case 'custom': break;
      case 'cosplay': setAnim(P.costumeAnim); break;
      case 'stroll': {
        var r = P.perch && perchOk(P.perch.el);
        if (!r) break;
        var tu = P.stroll, cur = P.perch.u, spd = CFG.size * 0.9 * CFG.speed / r.width * dt;
        if (Math.abs(tu - cur) <= spd) { P.perch.u = tu; startPose('stand', rnd(2, 5)); }
        else { P.perch.u += Math.sign(tu - cur) * spd; P.face = tu > cur ? 1 : -1; setAnim('walk_side'); }
        return;
      }
      default:
        if (P.poseAnim) setAnim(P.poseAnim); else if (def && def.anim) setAnim(def.anim);
        if (def && def.sayList && P.poseT - P.lastSay > def.sayEvery) { P.lastSay = P.poseT; say(pick(def.sayList), 1.3); if (P.pose === 'guitar' || P.pose === 'dance') sfx('note'); }
    }

    if (P.pose === 'throw' && P.shot && !P.shot.fired && P.poseT > 0.4) {
      var S = P.shot; S.fired = true;
      var sx = P.x + P.face * CFG.size * 0.35, sy = P.y - CFG.size * 0.62;
      var dist = Math.hypot(S.tx - sx, S.ty - sy);
      sfx('throw');
      pebble = { x0: sx, y0: sy, tx: S.tx, ty: S.ty, t: 0, dur: clamp(dist / (CFG.size * 9), 0.3, 0.9), arc: Math.min(dist * 0.25, CFG.size * 1.4), px: sx, py: sy };
    }

    if (P.poseT < P.poseDur && P.pose !== 'stroll') return;
    P.shot = null;

    // choose what to do next
    if (def && def.then && !asleep() && Math.random() < (def.force ? 1 : 0.55)) { startPose(Array.isArray(def.then) ? pick(def.then) : def.then); return; }
    if (P.pose === 'sleep') { P.poseDur = 999; return; }
    if (P.pose === 'yawn') { startPose('sitsleepy', 3.5); return; }
    if (P.pose === 'sitsleepy') {
      P.sleepAnim = pick(SLEEPS);
      startPose('sleep', 999); return;
    }
    if (P.idleT > (NIGHT ? 10 : 22) && quiet > (NIGHT ? 8 : 18)) {
      startPose('yawn', 1.7); return;
    }

    var roll = Math.random();
    if (P.pose !== 'stand') { startPose('stand', rnd(2.5, 6)); return; }
    if (onPerch) {
      var r2 = perchOk(P.perch.el);
      if (!r2 || (clock() - P.perch.t0 > 70)) { leavePerch(); return; }
      if (roll < 0.28) { P.stroll = rnd(0.1, 0.9); P.pose = 'stroll'; P.poseT = 0; }
      else if (roll < 0.36 && quiet > 6) leavePerch();
      else if (CFG.comments && quiet > 1.5 && roll < 0.55 && clock() > P.remarkCool && remarkSomething()) { /* remarked */ }
      else startPose(pickPose(true, quiet));
    } else {
      if (roll < 0.12 && !REDUCED) startWander();
      else if (roll < 0.30 && CFG.perch && quiet > 3.5) { if (!startPerchTrip()) startPose('stand', rnd(3, 6)); }
      else if (CFG.comments && quiet > 1.5 && roll < 0.55 && clock() > P.remarkCool && remarkSomething()) { /* remarked */ }
      else startPose(pickPose(false, quiet));
    }
  }

  function startTag(secs) {
    if (!mouse.has || REDUCED) return;
    P.perch = null; P.carry = false; P.sneak = false; P.push = false; P.jump = null; P.z = 0; P.hide = false;
    P.mode = 'flee'; P.game = { t: 0, dur: secs || 14, caught: 0, cool: 0, stun: 0 };
    say('catch me!', 1.6); jingle('tag');
  }
  function updateFlee(dt) {
    var G = P.game;
    G.t += dt; G.cool -= dt;
    if (G.t > G.dur || !mouse.has) {
      var n = G.caught; P.game = null; toIdle();
      startPose('laugh'); say(n > 0 ? 'caught ' + n + 'x!' : 'too slow!', 2.6); jingle(n > 0 ? 'win' : 'sad'); return;
    }
    if (G.stun > 0) { G.stun -= dt; setAnim('cheer'); return; }
    var dx = P.x - mouse.x, dy = P.y - mouse.y, d = Math.hypot(dx, dy) || 1;
    if (d < CFG.size * 0.65 && G.cool <= 0) { G.caught++; G.cool = 1.4; G.stun = 0.7; say('caught!', 1); return; }
    var b = bounds(), fx = dx / d, fy = dy / d;
    if (P.x < b.minX + CFG.size) fx += 1.4; if (P.x > b.maxX - CFG.size) fx -= 1.4;
    if (P.y < b.minY + CFG.size * 0.4) fy += 1.4; if (P.y > b.maxY - CFG.size * 0.3) fy -= 1.4;
    var l = Math.hypot(fx, fy) || 1;
    if (d < CFG.size * 4.5) steer(P.x + fx / l * 420, P.y + fy / l * 420, dt, true);
    else { faceMouse(); setAnim('look'); }
    clampPos();
  }

  /* ---- visitors ------------------------------------------------------------ */
  function startDog() {
    dog.on = true; dog.moving = true; dog.dir = Math.random() < 0.5 ? 1 : -1; dog.t = 0; dog.near = false;
    dog.x = dog.dir > 0 ? -CFG.size : innerWidth + CFG.size; dog.y = innerHeight - 4;
  }
  function updateDog(dt) {
    if (CFG.dog === 'follow') {
      if (P.hide) { dog.on = false; return; }
      if (!dog.on) { dog.on = true; dog.x = P.x - CFG.size; dog.y = P.y; dog.dir = 1; dog.t = 0; }
      var ox = dog.x, oy = dog.y, k = Math.min(1, dt * 2.2);
      dog.x += (P.x - P.face * CFG.size * 0.9 - dog.x) * k; dog.y += (P.y - dog.y) * k;
      dog.moving = Math.hypot(dog.x - ox, dog.y - oy) / Math.max(dt, 0.001) > 25;
      if (dog.moving) { dog.dir = dog.x >= ox ? 1 : -1; dog.t += dt; } else dog.dir = P.x >= dog.x ? 1 : -1;
      return;
    }
    if (CFG.dog !== 'visit') return;
    if (!dog.on) {
      if (CFG.dog === 'visit' && clock() > dog.next && (P.mode === 'idle' || P.mode === 'perched') && !asleep()) startDog();
      return;
    }
    dog.t += dt; dog.x += dog.dir * CFG.size * 3.6 * dt;
    if (!dog.near && Math.abs(dog.x - P.x) < CFG.size * 2.2 && (P.mode === 'idle' || P.mode === 'perched') && !asleep()) {
      dog.near = true; jingle('woof'); P.face = dog.x >= P.x ? 1 : -1; (Math.random() < 0.5 ? say(pick(['!', 'woof?']), 1.4) : emote('face_laugh', 1.4));
    }
    if ((dog.dir > 0 && dog.x > innerWidth + CFG.size) || (dog.dir < 0 && dog.x < -CFG.size)) {
      dog.on = false; dog.next = clock() + rnd(70, 160);
    }
  }


  /* ---- he looks at things on the page and comments (images by alt text / file name / caption, buttons, links...) ---- */
  var REMARKABLE = 'img,picture,video,canvas,button,[role=button],input:not([type=hidden]),select,textarea,a[href],h1,h2,h3,table,pre,nav,form,figure,iframe,audio,svg[role=img]';
  var remarked = new WeakMap();
  var SUBJ = [
    [/\b(cats?|kittens?|kitty|kitties)\b/, ['the cat is so cute!', 'aww, a kitty!', 'meow! so cute']],
    [/\b(dogs?|pupp(y|ies)|doggo|labrador|retriever)\b/, ['what a good boy!', 'aww, a puppy!', 'the dog is so cute!']],
    [/\b(babys?|babies|toddler|infant)\b/, ['aww, a baby!', 'so tiny and cute!']],
    [/\b(birds?|parrots?|owls?|eagles?|sparrows?|peacocks?)\b/, ['what a pretty bird!', 'tweet tweet!']],
    [/\b(horses?|ponys?|ponies|cows?|sheep|goats?|ducks?|chickens?|pigs?)\b/, ['what a lovely animal!']],
    [/\b(rabbits?|bunny|bunnies|hamsters?|pandas?|bears?|foxe?s?|koalas?)\b/, ['so fluffy!', 'aww, so cute!']],
    [/\b(lions?|tigers?|elephants?|monkeys?|giraffes?|zebras?|wolf|wolves|animals?|wildlife)\b/, ['wow, a wild animal!']],
    [/\b(fish|sharks?|dolphins?|whales?|turtles?|aquarium)\b/, ['blub blub!']],
    [/\b(pizza)\b/, ['pizza!! I want some']], [/\b(coffee|latte|espresso|cappuccino)\b/, ['coffee time!']],
    [/\b(burgers?|cakes?|cookies?|donuts?|ice ?cream|dessert|chocolate|sandwich|noodles?|pasta|sushi|fruits?|salad|food|dish|meal|breakfast|lunch|dinner|snacks?|tea|biryani|curry|rice)\b/, ['that looks yummy!', 'I am getting hungry…']],
    [/\b(flowers?|roses?|garden|blossom|tulips?)\b/, ['pretty flowers!', 'it smells nice, I bet']],
    [/\b(mountains?|beach|sea|ocean|sunset|sunrise|forest|trees?|sky|lakes?|rivers?|waterfalls?|nature|landscape|clouds?|snow|island|valley|hills?|desert|view)\b/, ['what a lovely view!', 'wow, so pretty!']],
    [/\b(cars?|bikes?|bicycles?|motorcycles?|buses|bus|trains?|planes?|airplanes?|ships?|boats?|trucks?|vehicles?)\b/, ['vroom vroom!', 'I want a ride!']],
    [/\b(guitar|pianos?|music|band|concert|singer|headphones?|drums?|songs?|album)\b/, ['I love music!', 'nice tune!']],
    [/\b(games?|gaming|controller|console|esports?)\b/, ['game time!']],
    [/\b(books?|library|novel|reading)\b/, ['I like books!']],
    [/\b(laptops?|computers?|codes?|coding|programming|phones?|mobile|screens?|dashboard|apps?|software|developer|server|database)\b/, ['looks techy!', 'smart stuff!']],
    [/\b(charts?|graphs?|analytics|statistics|stats|data)\b/, ['ooh, numbers!']],
    [/\b(logo|brand)\b/, ['nice logo!']], [/\b(avatar|profile)\b/, ['nice profile picture!']],
    [/\b(team|people|persons?|crowd|friends?|family|students?|girls?|boys?|woman|women|man|men|portrait|selfie|faces?|kids?|children)\b/, ['who is that?', 'they look friendly!']],
    [/\b(shoes?|sneakers?|bags?|watch|watches|jackets?|dress|shirt|clothes|fashion|product|gadget)\b/, ['nice stuff!', 'I want that!']],
    [/\b(city|building|buildings|skyline|street|bridge|tower|house|home|architecture|room|interior)\b/, ['nice place!', 'what a cool place!']],
    [/\b(banner|hero|cover|header|background)\b/, ['big and bold!']]
  ];
  function textOf(el, n) { return (el.innerText || el.value || el.getAttribute('aria-label') || el.getAttribute('title') || el.getAttribute('placeholder') || '').replace(/\s+/g, ' ').trim().slice(0, n || 26); }
  function imageWords(el) {
    var f = el.tagName === 'FIGURE' ? el.querySelector('img,video') : el, bits = [el.getAttribute('alt'), el.getAttribute('title'), el.getAttribute('aria-label')];
    var fig = el.closest && el.closest('figure'); if (fig) { var cap = fig.querySelector('figcaption'); if (cap) bits.push(cap.textContent); }
    if (f) {
      bits.push(f.getAttribute && f.getAttribute('alt'), f.getAttribute && f.getAttribute('aria-label'));
      var src = f.currentSrc || f.src || f.getAttribute('data-src') || f.getAttribute('poster') || '';
      try { src = decodeURIComponent(src.split('?')[0].split('/').pop()).replace(/\.[a-z0-9]+$/i, '').replace(/[-_.+%0-9]+/g, ' '); } catch (e) { src = ''; }
      bits.push(src);
    }
    if (typeof el.className === 'string') bits.push(el.className.replace(/[-_]+/g, ' '));
    return bits.filter(Boolean).join(' ').toLowerCase();
  }
  function remarkText(el, hover) {
    var tag = el.tagName, t;
    if (/^(IMG|PICTURE|FIGURE|VIDEO|CANVAS|svg)$/i.test(tag)) {
      var r = el.getBoundingClientRect(); if (r.width < 48 || r.height < 48) return '';
      var w = imageWords(el);
      for (var i = 0; i < SUBJ.length; i++) if (SUBJ[i][0].test(w)) return pick(SUBJ[i][1]);
      var alt = (el.getAttribute('alt') || (el.querySelector && el.querySelector('img[alt]') ? el.querySelector('img[alt]').getAttribute('alt') : '') || '').trim();
      if (tag === 'VIDEO') return pick(['a video! play it?', 'ooh, a video!']);
      if (alt && alt.length > 2 && alt.length < 40) return pick(['ooh, ' + alt.toLowerCase() + '!', 'I like ' + alt.toLowerCase() + '!']);
      return pick(['nice picture!', 'ooh, pretty!', 'cool image!', 'I like this one!']);
    }
    if (tag === 'BUTTON' || el.getAttribute('role') === 'button' || (tag === 'INPUT' && /^(submit|button|reset)$/i.test(el.type))) {
      t = textOf(el); var lt = t.toLowerCase();
      if (/buy|order|checkout|cart|purchase/.test(lt)) return 'shopping time!';
      if (/log ?in|sign ?in/.test(lt)) return 'logging in?';
      if (/sign ?up|register|join|subscribe/.test(lt)) return 'join in!';
      if (/download/.test(lt)) return 'ooh, a download!';
      if (/search|find/.test(lt)) return 'looking for something?';
      if (/play|start|watch/.test(lt)) return 'press it, press it!';
      if (/delete|remove|cancel/.test(lt)) return 'careful with that one!';
      if (/send|submit|save|post/.test(lt)) return 'ready to send?';
      if (/menu|more|open/.test(lt)) return 'what is in there?';
      return t ? (hover ? pick(['this is a button: "' + t + '"', 'a button! it says "' + t + '"']) : pick(['oh, a cool button!', '"' + t + '"… cool button!', 'I want to press "' + t + '"'])) : 'oh, a cool button!';
    }
    if (tag === 'A') { t = textOf(el, 22); return t ? (hover ? pick(['a link: "' + t + '"', 'this link says "' + t + '"']) : pick(['ooh, "' + t + '"…', 'where does "' + t + '" go?', 'a link! let us see'])) : 'a link!'; }
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
      var ty = (el.type || '').toLowerCase();
      if (ty === 'password') return 'shh… a password!';
      if (ty === 'email') return 'email please?';
      if (ty === 'search') return 'search something!';
      if (ty === 'checkbox' || ty === 'radio') return 'tick tick!';
      return pick(['type something!', 'write here!', 'what will you type?']);
    }
    if (/^H[123]$/.test(tag)) { t = textOf(el, 30); return t ? (tag === 'H1' ? pick(['"' + t + '" — nice title!', 'I like "' + t + '"']) : pick(['"' + t + '"… interesting', 'ooh, "' + t + '"'])) : ''; }
    if (tag === 'TABLE') return pick(['so many cells!', 'a table! so tidy']);
    if (tag === 'PRE') return pick(['code! looks smart', 'is that code? wow']);
    if (tag === 'NAV') return 'the menu!';
    if (tag === 'FORM') return 'a form! fill it in';
    if (tag === 'IFRAME') return 'a window inside a page!';
    if (tag === 'AUDIO') return 'music? play it!';
    return '';
  }
  function visibleBox(el) {
    var r = el.getBoundingClientRect();
    if (r.width < 20 || r.height < 14 || r.bottom < 10 || r.top > innerHeight - 10 || r.right < 0 || r.left > innerWidth) return null;
    var cs = getComputedStyle(el); if (cs.visibility === 'hidden' || cs.display === 'none' || +cs.opacity < 0.2) return null;
    return r;
  }
  function remark(el, hover) {
    var n = clock();
    if (!CFG.comments || HID || REDUCED || n < P.remarkCool || !el || (root && root.contains(el))) return false;
    if (el.closest('[data-arijit="ignore"],[data-arijit-say]')) return false;
    var seen = remarked.get(el); if (seen && n - seen < (hover ? 20 : 60)) return false;
    var r = visibleBox(el); if (!r) return false;
    var txt = remarkText(el, hover); if (!txt) return false;
    remarked.set(el, n); P.remarkCool = n + (hover ? 2.5 : rnd(14, 26));
    var face = (r.left + r.width / 2) >= P.x ? 1 : -1, big = /^(IMG|PICTURE|FIGURE|VIDEO|BUTTON|A)$/i.test(el.tagName);
    startPose(big || hover ? 'remark' : 'ponder', 3.6); P.face = face; say(txt, 3.3);
    var cy = r.top + r.height / 2, dy = cy - (P.y - CFG.size * 0.55);   // aim the finger at it
    P.poseAnim = dy < -CFG.size * 0.8 ? pick(['pt_up', 'pt_up2']) : dy > CFG.size * 0.4 ? 'pt_down' : pick(['point', 'pt_walk', 'pt_two']);
    return true;
  }
  function remarkSomething() {
    if (!CFG.comments) return false;
    var all = document.querySelectorAll(REMARKABLE), c = [], i;
    for (i = 0; i < all.length && c.length < 80; i++) {
      var el = all[i], r = el.getBoundingClientRect();
      if (r.width < 20 || r.height < 14 || r.bottom < 10 || r.top > innerHeight - 10) continue;
      var w = /^(IMG|PICTURE|VIDEO|FIGURE)$/i.test(el.tagName) ? 4 : /^(BUTTON)$/i.test(el.tagName) || el.getAttribute('role') === 'button' ? 3 : /^H[12]$/.test(el.tagName) ? 2 : 1;
      for (var k = 0; k < w; k++) c.push(el);
    }
    for (i = 0; i < 6 && c.length; i++) if (remark(c[Math.floor(Math.random() * c.length)], false)) return true;
    return false;
  }

  /* ---- greetings by time of day / day of week / special dates ---------------- */
  var visits = 1;
  function titleLine() {
    var t = (document.title || '').replace(/\s+/g, ' ').trim();
    if (!t) { var seg = decodeURIComponent((location.pathname.split('/').filter(Boolean).pop() || 'home')).replace(/[-_]+/g, ' '); t = seg; }
    return '\u201c' + (t.length > 40 ? t.slice(0, 38) + '\u2026' : t) + '\u201d';
  }
  function greetLines(kind) {
    if (kind === 'page') {
      if (/^\/(index\.(html?|php))?$/i.test(location.pathname)) return [pick(['you came back home!', 'welcome back home!', 'back home again!'])];
      return ['oh, a new page!', titleLine()];
    }
    var back = kind === 'again';
    var d = new Date(), h = d.getHours(), wd = d.getDay(), md = (d.getMonth() + 1) + '/' + d.getDate(), out = [];
    var special = { '1/1': 'happy new year!', '12/25': 'merry christmas!', '10/31': 'boo! happy halloween!', '2/14': "happy valentine's day!", '8/15': 'happy independence day!', '1/26': 'happy republic day!' };
    var base = h < 5 ? 'still awake? good night!' : h < 12 ? 'good morning!' : h < 17 ? 'good afternoon!' : h < 21 ? 'good evening!' : 'good night!';
    if (back) base = pick(['welcome back!', "you're back!", 'there you are!']);
    out.push(special[md] || base);
    if (!back) {
      if (h >= 12 && h < 14) out.push('lunch time?');
      else if (h >= 21 || h < 5) out.push(h >= 23 || h < 5 ? 'go get some sleep!' : 'getting late…');
      else if (wd === 1 && h < 17) out.push('ugh… monday');
      else if (wd === 5) out.push("it's friday!");
      else if (wd === 0 || wd === 6) out.push('enjoy the weekend!');
      else if (visits > 2) out.push('nice to see you again');
    }
    return out;
  }
  function greet(kind) {
    var l = greetLines(kind); say(l[0], 2.6);
    for (var i = 1; i < l.length; i++) (function (t, k) { setTimeout(function () { if (alive && !HID && P.mode !== 'held' && !asleep()) say(t, 2.4); }, 2900 * k); })(l[i], i);
  }
  /* ---- entrance: he jumps in over the screen and lands on an empty part of the page, near the centre ---- */
  function overText(el, x, y) {
    var r = document.createRange(), pad = 10;
    for (var i = 0; i < el.childNodes.length; i++) {
      var n = el.childNodes[i];
      if (n.nodeType !== 3 || !n.nodeValue.trim()) continue;
      r.selectNodeContents(n);
      var rs = r.getClientRects();
      for (var j = 0; j < rs.length; j++) if (x >= rs[j].left - pad && x <= rs[j].right + pad && y >= rs[j].top - pad && y <= rs[j].bottom + pad) return true;
    }
    return false;
  }
  function isBlankAt(x, y) {
    if (x < 4 || y < 4 || x > innerWidth - 4 || y > innerHeight - 4) return false;
    var el = document.elementFromPoint(x, y);
    if (!el || el === document.documentElement || el === document.body) return true;
    if (root && root.contains(el)) return true;
    if (/^(IMG|VIDEO|CANVAS|SVG|PICTURE|INPUT|BUTTON|TEXTAREA|SELECT|A|IFRAME|FIGURE|AUDIO)$/i.test(el.tagName)) return false;
    if (overText(el, x, y)) return false;
    var cs = getComputedStyle(el);
    if (cs.backgroundImage !== 'none') return false;
    if (parseFloat(cs.borderTopWidth) > 0 || parseFloat(cs.borderLeftWidth) > 0 || cs.boxShadow !== 'none') return false;
    var bg = cs.backgroundColor, bb = getComputedStyle(document.body).backgroundColor;
    var clear = !bg || bg === 'transparent' || /,\s*0\)$/.test(bg);
    if (!clear && bg !== bb) {
      var hb = getComputedStyle(document.documentElement).backgroundColor;
      if (bg !== hb) return false;                 // a coloured box (card, hero, header) is not empty space
    }
    return true;
  }
  function blankSpot() {
    var S = CFG.size, W = innerWidth, H = innerHeight, cx = W / 2, cy = H * 0.5 + S * 0.55;
    function ok(x, y) {
      return isBlankAt(x, y) && isBlankAt(x, y - S * 1.1) && isBlankAt(x - S * 0.5, y - S * 0.55) && isBlankAt(x + S * 0.5, y - S * 0.55) &&
             isBlankAt(x - S * 0.5, y) && isBlankAt(x + S * 0.5, y);
    }
    for (var r = 0; r <= Math.max(W, H) * 0.6; r += S * 0.3) {
      var n = r === 0 ? 1 : Math.max(8, Math.round(r / (S * 0.22)));
      for (var k = 0; k < n; k++) {
        var ang = k / n * Math.PI * 2, x = cx + Math.cos(ang) * r * 1.5, y = cy + Math.sin(ang) * r;
        if (y < S * 1.4 || y > H - S * 0.15) continue;
        if (ok(x, y)) return { x: x, y: y };
      }
    }
    return { x: clamp(cx, S, W - S), y: clamp(cy, S * 1.4, H - S * 0.2) };
  }
  function startEnter(kind) {
    P.perch = null; P.carry = false; P.sneak = false; P.push = false; P.jump = null; P.z = 0; P.running = false; P.hide = false;
    var t = blankSpot(), S = CFG.size, from = rnd(-2.2, 2.2) * S;
    P.enter = { tx: t.x, ty: t.y, x0: clamp(t.x + from, S * 0.5, innerWidth - S * 0.5), y0: -S * 1.6, dur: 0.95 };
    P.mode = 'enter'; P.t = 0; P.enterKind = kind || 'time'; P.x = P.enter.x0; P.y = P.enter.y0; sfx('jump');
  }
  // little life events that run on their own: Zzz while asleep, dreams, hourly chime, coming back from the door
  var mediaEls = [];
  function onMediaPlay(e) { var t = e.target; if (t && (t.tagName === 'AUDIO' || t.tagName === 'VIDEO') && mediaEls.indexOf(t) < 0) mediaEls.push(t); }
  var curPath = '', navT = 0;
  function onNav() {
    clearTimeout(navT);
    navT = setTimeout(function () {                         // wait a moment so the new page can set its title
      if (!alive || location.pathname === curPath) return;
      curPath = location.pathname;
      try { sessionStorage.setItem('arijit:last', curPath); } catch (e) {}
      if (HID || P.mode === 'enter' || P.mode === 'held' || (P.mode !== 'idle' && P.mode !== 'perched')) return;
      if (asleep()) startPose('stand', 1);
      startPose('lookthere', 3); greet('page');
    }, 700);
  }
  function spawnZ() {
    var z = document.createElement('div');
    z.textContent = pick(['z', 'Z', 'z']);
    z.style.cssText = 'position:absolute;left:' + Math.round(P.x + P.face * CFG.size * 0.16) + 'px;top:' + Math.round(P.y - bubLift - Math.max(bubH, CFG.size * 0.45) + 4) + 'px;' +
      'font:800 ' + Math.round(CFG.size * 0.17) + 'px/1 ui-monospace,Menlo,Consolas,monospace;color:#fff;' +
      'text-shadow:-1px 0 #2b2233,1px 0 #2b2233,0 -1px #2b2233,0 1px #2b2233;animation:arijitz 2.6s ease-out forwards;pointer-events:none;';
    root.appendChild(z); setTimeout(function () { z.remove(); }, 2700);
  }
  function ambient(dt) {
    if ((P.mode === 'idle' || P.mode === 'perched') && asleep() && !HID) {
      P.zT -= dt; if (P.zT <= 0) { P.zT = 1.6; spawnZ(); }
      if (P.pose === 'sleep') {
        P.dreamT -= dt; if (P.dreamT <= 0) { P.dreamT = rnd(13, 22); emote(pick(['face_laugh', 'face_think', 'face_determined', 'face_stars', 'face_smug', 'face_wink', 'face_blush']), 2.4); }
        P.lullT -= dt; if (P.lullT <= 0) { P.lullT = 17; jingle('sleep'); }
      }
    }
    // resting the cursor on an image / button / link: he comments on it
    if (mouse.el && mouse.elDone !== mouse.el && clock() - mouse.elAt > 0.55 && clock() - mouse.lastMove > 0.35 && !HID && (P.mode === 'idle' || P.mode === 'perched') && !asleep()) {
      mouse.elDone = mouse.el; remark(mouse.el, true);
    }
    // petting: leave the cursor on him for a moment
    if (!HID && mouse.has && (P.mode === 'idle' || P.mode === 'perched') && !asleep() && hitPet(mouse.x, mouse.y)) {
      P.pet += dt;
      if (P.pet > 1.3 && clock() > P.petCool) { P.petCool = clock() + 9; P.pet = 0; emote(pick(['face_happy', 'face_happy', 'face_blush', 'face_stars', 'face_grin']), 2.4); P.idleT = 0; }
    } else P.pet = Math.max(0, P.pet - dt * 2);
    // music / video playing on the page: he dances or watches
    if (!HID && (P.mode === 'idle') && !asleep()) {
      var playing = null;
      for (var mi = 0; mi < mediaEls.length; mi++) { var me = mediaEls[mi]; if (me && !me.paused && !me.ended && me.readyState > 2) { playing = me; if (me.tagName === 'AUDIO') break; } }
      if (playing && clock() > P.mediaCool && P.pose !== 'dance' && P.pose !== 'hello' && P.pose !== 'sit') {
        P.mediaCool = clock() + 0.3; P.idleT = 0;
        if (playing.tagName === 'VIDEO') { P.sitAnim = pick(['sit_a', 'sit_b', 'sit_h']); startPose('sit', 14); if (!P.sawMedia) say('movie time!', 2); }
        else { startPose('dance', 10); if (!P.sawMedia) say('ooh, music!', 2); }
        P.sawMedia = true;
      } else if (!playing) P.sawMedia = false;
    }
    var d = new Date(), h = d.getHours();
    if (P.lastHour < 0) P.lastHour = h;
    if (d.getMinutes() === 0 && h !== P.lastHour) {
      P.lastHour = h;
      if (!HID && !document.hidden && (P.mode === 'idle' || P.mode === 'perched') && !asleep()) {
        say(h === 0 ? "it's midnight!" : h === 12 ? "it's noon!" : "it's " + (h % 12) + (h < 12 ? ' AM' : ' PM'), 2.4); jingle('notice');
      }
    } else if (d.getMinutes() !== 0) P.lastHour = h;
  }
  // reads the text of the thing he just climbed (or its data-arijit-say tip)
  function readPerch(el) {
    if (!el) return;
    var txt = el.getAttribute('data-arijit-say') || el.getAttribute('aria-label') || el.getAttribute('alt') || '';
    if (!txt) { var it = (el.innerText || el.value || el.placeholder || '').split('\n'); for (var i = 0; i < it.length; i++) { if (it[i].trim()) { txt = it[i].trim(); break; } } }
    txt = txt.replace(/\s+/g, ' ').trim();
    if (txt.length < 2) return;
    if (!el.hasAttribute('data-arijit-say') && Math.random() < 0.4) return;
    say(txt.length > 46 ? txt.slice(0, 44) + '…' : txt, 3);
  }

  /* ======================================================================== */
  /*  Main update                                                              */
  /* ======================================================================== */
  function update(dt) {
    P.t += dt; P.animT += dt;
    if (!P.steered) P.vel = 0;
    if (P.steered) P.energy -= dt * (P.running ? 0.022 : 0.006);
    else P.energy += dt * (asleep() ? 0.04 : 0.011);
    P.energy = clamp(P.energy, 0, 1);
    P.moving = P.steered; P.steered = false;
    if (bubT > 0) bubT -= dt;
    if (clock() - mouse.lastMove > 0.12) mouse.speed = 0;

    // footsteps
    if (CFG.sound && (P.mode === 'move' || P.mode === 'goto' || P.mode === 'flee') && /^(walk|run|carry|crawl|push)/.test(P.anim)) {
      P.stepT += dt;
      if (P.stepT > (P.running ? 0.17 : 0.3)) { P.stepT = 0; sfx('step'); }
    }
    // flinch when the cursor lunges at him
    if ((P.mode === 'idle' || P.mode === 'perched') && !asleep() && P.pose !== 'hide' && P.pose !== 'cheer' && P.pose !== 'throw' &&
        mouse.speed > 2200 && mdist() < CFG.size * 2.2 && clock() > P.hideCool) { P.hideCool = clock() + 6; startPose('hide'); }

    // projectile
    if (pebble) {
      pebble.t += dt / pebble.dur;
      var k = Math.min(pebble.t, 1);
      pebble.px = pebble.x0 + (pebble.tx - pebble.x0) * k;
      pebble.py = pebble.y0 + (pebble.ty - pebble.y0) * k - Math.sin(Math.PI * k) * pebble.arc;
      if (pebble.t >= 1) { ring(pebble.tx, pebble.ty); pebble = null; }
    }
    // door prop
    if (door) {
      door.t += dt;
      door.a = door.t < 0.4 ? door.t / 0.4 : (door.t < door.fadeAt ? 1 : Math.max(0, 1 - (door.t - door.fadeAt) / 0.6));
      if (door.t > door.fadeAt && door.a <= 0) door = null;
    }
    updateDog(dt);

    // reacting to hovering things
    if (mouse.hover !== P.lastHover) {
      P.lastHover = mouse.hover;
      if (mouse.hover && (P.mode === 'idle' || P.mode === 'perched') && !asleep() && Math.random() < 0.45 && mdist() < CFG.size * 5) { if (Math.random() < 0.5) say('?', 1.2); else emote('face_skeptic', 1.4); }
    }

    switch (P.mode) {

      case 'enter': {            // jump in over the screen, land on empty space
        var E = P.enter, u = Math.min(1, P.t / E.dur);
        P.hide = false; P.face = E.tx >= E.x0 ? 1 : -1; P.dir = 'side';
        P.x = E.x0 + (E.tx - E.x0) * u; P.y = E.y0 + (E.ty - E.y0) * u * u;
        setAnim('jump');
        if (u >= 1) {
          P.x = E.tx; P.y = E.ty; toIdle(); sfx('land'); ring(P.x, P.y);
          var hh = new Date().getHours(); startPose(P.enterKind === 'time' && hh >= 5 && hh < 9 ? 'stretch' : P.enterKind === 'page' ? 'lookthere' : 'cheer'); greet(P.enterKind);
        }
        break;
      }

      case 'idle':
        if (CFG.follow && mouse.has && mdist() > STOP_R() * 1.5 && clock() - mouse.lastMove < 4 &&
            !asleep() && P.pose !== 'cheer' && P.pose !== 'yell' && P.pose !== 'throw') { beginFollow(); break; }
        posesTick(dt);
        if (P.mode === 'idle') clampPos();
        break;

      case 'flee': updateFlee(dt); break;

      case 'alert':
        faceMouse(); setAnim(P.alertAnim);
        if (P.t > P.alertDur) { P.mode = 'move'; P.t = 0; }
        break;

      case 'move': {
        if (!mouse.has) { toIdle(); break; }
        if (mdist() <= (P.stopR || STOP_R())) {
          var tired = P.ranDist > CFG.size * 4;
          P.ranDist = 0; toIdle();
          if (tired) startPose(P.dir === 'up' ? 'breath' : 'skid');
          break;
        }
        if (P.pauseT > 0) {                                   // stops to look around mid-way, like he's unsure
          P.pauseT -= dt; faceMouse(); setAnim('look'); P.vel = 0; break;
        }
        if (P.tripD > P.pauseAt && mdist() > CFG.size * 3) {
          P.tripD = 0; P.pauseAt = rnd(6, 12) * CFG.size;
          if (Math.random() < 0.3) { P.pauseT = rnd(0.5, 1.1); P.running = false; break; }
        }
        steer(mouse.x, mouse.y, dt, true);
        clampPos();
        break;
      }

      case 'goto': {
        var g = P.goal, tx, ty;
        if (!g) { toIdle(); break; }
        if (g.type === 'perch') {
          var r = perchOk(g.el);
          if (!r) { toIdle(); break; }
          tx = g.side < 0 ? r.left - 6 : r.right + 6;
          ty = Math.min(r.bottom, innerHeight - 4);
          tx = clamp(tx, CFG.size * 0.3, innerWidth - CFG.size * 0.3);
          var rem = steer(tx, ty, dt, true);
          if (rem < 3) {
            var h = ty - r.top;
            if (h < CFG.size * 0.9) {
              var u = g.side < 0 ? 0.12 : 0.88;
              jumpTo(r.left + u * r.width, r.top, { perch: { el: g.el, u: u }, h: Math.max(h * 0.5, CFG.size * 0.3) });
            } else {
              P.carry = false; P.sneak = false; P.push = false; emote('face_determined', 1.2);
              P.mode = 'climb'; P.t = 0; P.climb = { el: g.el, side: g.side, rel: h }; jingle('climb');
            }
          }
        } else {
          var rem2 = steer(g.x, g.y, dt, false);
          if (rem2 < 3) toIdle();
        }
        if (g.type === 'point' && CFG.follow && mouse.has && clock() - mouse.lastMove < 0.6 && mdist() > STOP_R() * 2) beginFollow(true);
        clampPos();
        break;
      }

      case 'climb': {
        var c = P.climb, rc = perchOk(c.el);
        if (!rc) { P.perch = null; jumpTo(P.x, Math.min(innerHeight - 4, P.y + CFG.size * 0.8), { h: 6 }); P.afterJump = toIdle; break; }
        c.rel -= CFG.size * 0.75 * CFG.speed * dt;
        P.x = c.side < 0 ? rc.left - 4 : rc.right + 4;
        P.y = rc.top + Math.max(c.rel, 0);
        P.face = 1; setAnim('climb');
        if (c.rel <= 0) {
          P.perch = { el: c.el, u: clamp((P.x - rc.left) / rc.width, 0.05, 0.95), t0: clock() };
          P.mode = 'perched'; P.idleT = 0; P.running = false; jingle('perch');
          startPose('cheer'); readPerch(c.el);
        }
        break;
      }

      case 'perched': {
        var rp = perchOk(P.perch.el);
        if (!rp) { P.perch = null; jumpTo(P.x, Math.min(innerHeight - 4, P.y + CFG.size * 1.4), { h: CFG.size * 0.2 }); P.afterJump = toIdle; break; }
        P.x = rp.left + P.perch.u * rp.width; P.y = rp.top;
        P.x = clamp(P.x, rp.left + 4, rp.right - 4);
        posesTick(dt);
        break;
      }

      case 'jump': {
        var J = P.jump;
        J.t += dt / J.dur;
        var ttx = J.tx, tty = J.ty;
        if (J.perch) { var rj = perchOk(J.perch.el); if (rj) { ttx = rj.left + J.perch.u * rj.width; tty = rj.top; } }
        var kk = Math.min(J.t, 1), e = kk * kk * (3 - 2 * kk);
        P.x = J.x0 + (ttx - J.x0) * e; P.y = J.y0 + (tty - J.y0) * kk;
        P.z = Math.sin(Math.PI * kk) * J.h;
        P.face = ttx >= J.x0 + 1 ? 1 : (ttx <= J.x0 - 1 ? -1 : P.face);
        setAnim('jump');
        if (J.t >= 1) {
          P.z = 0; P.jump = null;
          if (J.perch && perchOk(J.perch.el)) {
            P.perch = { el: J.perch.el, u: J.perch.u, t0: clock() };
            P.mode = 'perched'; P.idleT = 0; startPose('cheer'); readPerch(J.perch.el);
          } else {
            var cb = P.afterJump; P.afterJump = null;
            clampPos();
            if (cb) cb(); else toIdle();
          }
        }
        break;
      }

      case 'held': {
        P.x = mouse.x; P.y = mouse.y + CFG.size * 0.85; clampPos();
        P.z = 0; setAnim('cheer');
        break;
      }
    }
  }

  /* ======================================================================== */
  /*  Input                                                                    */
  /* ======================================================================== */
  function setMouse(e) {
    var x = e.clientX, y = e.clientY;
    if (mouse.has) {
      var dd = Math.hypot(x - mouse.x, y - mouse.y), dtm = Math.max(0.008, clock() - mouse.lastMove);
      mouse.travel += dd; mouse.speed = 0.6 * mouse.speed + 0.4 * (dd / dtm);
    }
    if (leftWin && clock() - leftWin > 3 && !HID && (P.mode === 'idle') && !asleep()) { say('there you are!', 1.8); }
    leftWin = 0;
    mouse.x = x; mouse.y = y; mouse.has = true; mouse.lastMove = clock();
  }
  function hitPet(x, y) {
    var f = frameNow(), s = sc(), w = f.w * s, h = f.h * s;
    return !P.hide && Math.abs(x - P.x) < Math.max(w, CFG.size * 0.5) * 0.5 && y < P.y && y > P.y - Math.max(h, CFG.size * 0.5);
  }
  function onDown(e) {
    setMouse(e);
    if (!CFG.interact || e.button !== 0 || REDUCED) return;
    if (P.mode === 'enter' || !hitPet(e.clientX, e.clientY)) return;
    if (P.mode === 'held') return;
    P.held = { t0: clock(), x0: e.clientX, y0: e.clientY, prevPerch: P.perch, moved: false, ground: { x: P.x, y: P.y } };
    P.mode = 'held'; P.perch = null; P.jump = null; P.z = 0; P.carry = false; P.sneak = false; P.push = false;
    e.preventDefault();
    e.stopPropagation();
  }
  var shk = { sg: 0, n: 0, t0: 0 };
  function onShake() {
    var n = clock();
    if (HID || n < P.shakeCool) return;
    if (P.mode === 'held') { P.shakeCool = n + 2.5; emote('face_scared2', 1.6); say(pick(['whoa!', 'aaa!', 'too fast!']), 1.4); return; }
    if ((P.mode === 'idle' || P.mode === 'perched') && !asleep() && mdist() < CFG.size * 6) { P.shakeCool = n + 7; emote(pick(['face_confused', 'face_dizzy', 'face_sick']), 2); }
  }
  function onMove(e) {
    var px = mouse.x; setMouse(e);
    var ddx = mouse.x - px, nn = clock();
    if (Math.abs(ddx) > 5) {
      var sg = ddx > 0 ? 1 : -1;
      if (nn - shk.t0 > 0.9) { shk.t0 = nn; shk.n = 0; }
      if (sg !== shk.sg) { shk.sg = sg; shk.n++; if (shk.n >= 7) { shk.n = 0; shk.t0 = nn; onShake(); } }
    }
    if (P.mode === 'held' && P.held && Math.hypot(e.clientX - P.held.x0, e.clientY - P.held.y0) > 6) P.held.moved = true;
  }
  function onUp() {
    if (P.mode !== 'held' || !P.held) return;
    var H = P.held; P.held = null;
    if (!H.moved) {          // a poke
      var pr = H.prevPerch && perchOk(H.prevPerch.el);
      if (pr) { P.perch = H.prevPerch; P.mode = 'perched'; P.x = pr.left + P.perch.u * pr.width; P.y = pr.top; }
      else { P.x = H.ground.x; P.y = H.ground.y; toIdle(); }
      P.idleT = 0; startPose(Math.random() < 0.4 ? 'yell' : 'cheer');
      var nowp = clock(); pokes = pokes.filter(function (t) { return nowp - t < 2.5; }); pokes.push(nowp);
      if (pokes.length >= 3) { pokes = []; emote(pick(['face_angry', 'face_shout', 'face_grumpy']), 1.2); startTag(14); }
      return;
    }
    var list = CFG.perch ? candidates() : [], best = null;
    for (var i = 0; i < list.length; i++) {
      var r = list[i].r;
      if (P.x > r.left + 6 && P.x < r.right - 6 && Math.abs(P.y - r.top) < CFG.size * 0.6) { best = list[i]; break; }
    }
    if (best) {
      var u = clamp((P.x - best.r.left) / best.r.width, 0.08, 0.92);
      jumpTo(best.r.left + u * best.r.width, best.r.top, { perch: { el: best.el, u: u }, h: CFG.size * 0.2 });
    } else {
      jumpTo(P.x, Math.min(innerHeight - 4, P.y + CFG.size * 0.35), { h: CFG.size * 0.25 });
      P.afterJump = function () { toIdle(); say('!', 0.8); };
    }
  }
  function onKey(e) {
    if (e.altKey && e.shiftKey && (e.key === 'A' || e.key === 'a')) { setHidden(!HID); return; }
    if (e.altKey && e.shiftKey && (e.key === 'M' || e.key === 'm')) { CFG.sound = !CFG.sound; if (CFG.sound) { audio(true); jingle('hello'); } return; }
    if (HID || REDUCED || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === 'Shift' || e.key === 'Control' || e.key === 'Alt' || e.key === 'Meta' || e.key === 'CapsLock') return;
    if (P.mode !== 'idle' && P.mode !== 'perched') return;
    if (asleep()) { startPose('stand', 3); say('!', 0.8); return; }
    if (P.pose === 'laptop') { P.poseT = 0; return; }
    if (P.pose === 'cheer' || P.pose === 'yell' || P.pose === 'throw') return;
    P.idleT = 0; startPose('laptop', 6);
  }
  function onDbl(e) {
    if (REDUCED || !CFG.interact || hitPet(e.clientX, e.clientY)) return;
    if (asleep()) { startPose('stand', 2); say('!', 0.8); return; }
    throwAt(e.clientX, e.clientY);
  }
  function onOver(e) {
    var t = e.target && e.target.closest ? e.target : null;
    mouse.hover = t && t.closest('a,button,[role=button],input,textarea,select,summary,[data-arijit-hover]');
    var rel = t && t.closest(REMARKABLE); if (rel !== mouse.el) { mouse.el = rel; mouse.elAt = clock(); mouse.elDone = null; }
    var tip = t && t.closest('[data-arijit-say]');
    if (tip !== tipEl) {
      clearTimeout(tipTimer); tipEl = tip;
      if (tip && !HID) tipTimer = setTimeout(function () { if (P.mode !== 'held' && P.mode !== 'enter') say(tip.getAttribute('data-arijit-say'), 3.6); }, 350);
    }
  }
  function onClick(e) {
    if (REDUCED || HID || (P.mode !== 'idle' && P.mode !== 'perched') || asleep() || hitPet(e.clientX, e.clientY)) return;
    var t = e.target; if (!t || !t.closest) return;
    if (t.closest('a[href]')) startPose('laugh');
    else if (t.closest('button,[role=button],input[type=submit],input[type=button]')) {
      var bt = t.closest('button,[role=button],input[type=submit],input[type=button]');
      if (bt.form) return;   // submit / invalid handlers react to forms
      if (P.mode === 'idle' && P.pose !== 'cheer') {
        var f = P.face; jumpTo(P.x, P.y, { h: CFG.size * 0.35 }); P.face = f;
        P.afterJump = function () { toIdle(); startPose('cheer'); };
      } else startPose('cheer');
    }
  }
  function react(name) {
    var n = clock();
    if (HID || REDUCED || n < P.reactCool || (P.mode !== 'idle' && P.mode !== 'perched') || asleep()) return;
    P.reactCool = n + 1.5; startPose(name);
  }
  function onSubmit() { react('yell'); }
  function onContext() { react('hide'); }
  function onCopy() { if (!HID && !asleep() && (P.mode === 'idle' || P.mode === 'perched') && clock() > P.reactCool) { P.reactCool = clock() + 3; say('copycat!', 1.6); } }
  function onOffline() { if (!HID && !asleep() && (P.mode === 'idle' || P.mode === 'perched')) { startPose('sad'); say('no internet…', 2.6); } }
  function onOnline() { if (!HID && !asleep() && (P.mode === 'idle' || P.mode === 'perched')) { startPose('cheer'); say("we're back online!", 2.6); } }
  var leftWin = 0, rzT = 0;
  function onLeave(e) { if (e && e.relatedTarget) return; leftWin = clock(); if (!HID && !asleep() && (P.mode === 'idle') && mdist() < CFG.size * 5) say('where are you going?', 2.2); }
  function onResizeFun() { clearTimeout(rzT); rzT = setTimeout(function () { if (!HID && !asleep() && (P.mode === 'idle' || P.mode === 'perched') && clock() > P.reactCool) { P.reactCool = clock() + 4; emote('face_shock', 1.4); } }, 350); }
  var KONAMI = ['ArrowUp', 'ArrowUp', 'ArrowDown', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ArrowLeft', 'ArrowRight', 'b', 'a'], kpos = 0;
  function konami(e) {
    kpos = (e.key === KONAMI[kpos] || e.key.toLowerCase() === KONAMI[kpos]) ? kpos + 1 : (e.key === KONAMI[0] ? 1 : 0);
    if (kpos === KONAMI.length) { kpos = 0; if (!HID && (P.mode === 'idle' || P.mode === 'perched')) { if (asleep()) startPose('stand', 1); startPose('dance', 9); say('party time!', 2); P.idleT = 0; } }
  }
  function onInvalid() { react('worried'); }
  // Scrolling the page makes him run/walk down or up with it: his legs match the scroll speed and he drifts ahead on screen.
  function scrollRun(dt) {
    scr.sv += (scr.dy / Math.max(dt, 0.001) - scr.sv) * Math.min(1, dt * 9); scr.dy = 0;
    var av = Math.abs(scr.sv), ok = av > 70 && P.mode === 'idle' && !asleep() && !P.perch && !REDUCED &&
      P.pose !== 'hide' && P.pose !== 'throw' && P.pose !== 'cheer' && P.pose !== 'yell' && P.pose !== 'dizzy';
    var want = 0;
    if (ok) {
      if (!scr.on) { scr.on = true; if (P.pose !== 'stand' && P.pose !== 'custom') startPose('stand', 3); bubT = 0; }
      P.running = av > 650; P.dir = scr.sv > 0 ? 'down' : 'up'; P.face = 1;
      setAnim((P.running ? 'run_' : 'walk_') + P.dir);
      P.walked += av * dt * 0.85; P.vel = Math.max(av, CFG.size * 1.2); P.moving = true;
      P.poseT = 0; P.idleT = 0; P.travelMark = mouse.travel;
      want = (scr.sv > 0 ? 1 : -1) * Math.min(1, av / 1100) * CFG.size * 0.4;
      scr.st += dt; if (CFG.sound && scr.st > (P.running ? 0.17 : 0.3)) { scr.st = 0; sfx('step'); }
    } else if (scr.on) {
      scr.on = false; P.running = false; P.vel = 0;
      startPose(av > 400 ? 'breath' : 'stand', 1.6);
    }
    scr.sy += (want - scr.sy) * Math.min(1, dt * 6);
  }
  function onScroll() {
    var n = clock(), y = window.scrollY || 0;
    var maxY = document.documentElement.scrollHeight - innerHeight;
    if (maxY > 400) {
      var atB = y >= maxY - 6, atT = y <= 4;
      if (atB && !scr.atB) { scr.atB = true; setTimeout(function () { if (alive && !HID && (window.scrollY || 0) >= maxY - 10 && P.mode === 'idle' && !asleep()) { startPose('cheer2'); say('the end!', 2); } }, 900); }
      else if (!atB) scr.atB = false;
      if (atT && scr.wasFar) { scr.wasFar = false; setTimeout(function () { if (alive && !HID && (window.scrollY || 0) < 8 && P.mode === 'idle' && !asleep()) { startPose('cheer'); say('back at the top!', 2); } }, 900); }
      if (y > 500) scr.wasFar = true;
    }
    scr.acc = scr.acc * Math.exp(-(n - scr.t) / 0.8) + Math.abs(y - scr.y); scr.dy += y - scr.y; scr.y = y; scr.t = n;
    if (scr.acc > 9000 && n > scr.cool && !HID && (P.mode === 'idle' || P.mode === 'perched') && !asleep()) { scr.cool = n + 10; scr.acc = 0; startPose('dizzy'); }
  }
  function setHidden(v) {
    HID = !!v;
    if (root) root.style.display = HID ? 'none' : '';
    try { localStorage.setItem('arijit:hidden', HID ? '1' : '0'); } catch (e) {}
    if (btnEl) btnEl.style.opacity = HID ? '0.45' : '1';
    if (!HID) last = performance.now();
  }
  function makeButton() {
    btnEl = document.createElement('button');
    btnEl.type = 'button'; btnEl.textContent = '☺'; btnEl.title = 'Show / hide the companion (Alt+Shift+A)';
    btnEl.setAttribute('aria-label', 'Show or hide the companion');
    btnEl.style.cssText = 'position:fixed;right:10px;bottom:10px;width:28px;height:28px;border-radius:50%;border:2px solid #2b2233;background:#ffd24a;color:#2b2233;' +
      'font:700 15px/1 system-ui,sans-serif;cursor:pointer;z-index:2147483646;padding:0;box-shadow:0 2px 0 rgba(0,0,0,.25);';
    btnEl.addEventListener('click', function () { setHidden(!HID); });
    document.documentElement.appendChild(btnEl);
  }
  function onOut() { mouse.hover = null; }
  function onResize() { clampPos(); }
  function applySize() { rebuildAtlas(); }
  function save() {
    if (!CFG.persist) return;
    try { localStorage.setItem(STORE, JSON.stringify({ x: P.x / innerWidth, y: P.y / innerHeight })); } catch (e) {}
  }

  /* ======================================================================== */
  /*  Loop + boot                                                              */
  /* ======================================================================== */
  function loop(now) {
    if (!alive) return;
    var raw = Math.min(0.05, (now - last) / 1000); last = now;
    var dt = dtS = dtS ? dtS * 0.5 + raw * 0.5 : raw;
    if (!HID) { update(dt); scrollRun(dt); ambient(dt); render(); }
    raf = requestAnimationFrame(loop);
  }

  function boot() {
    build(); rebuildAtlas();
    var saved = null;
    if (CFG.persist) { try { saved = JSON.parse(localStorage.getItem(STORE)); } catch (e) {} }
    var entered = false;
    try { entered = !!sessionStorage.getItem(ENTERED); sessionStorage.setItem(ENTERED, '1'); } catch (e) {}

    if (saved && isFinite(saved.x) && isFinite(saved.y)) { P.x = saved.x * innerWidth; P.y = saved.y * innerHeight; }
    else { P.x = Math.min(innerWidth - CFG.size, CFG.size * 1.8); P.y = innerHeight - CFG.size * 0.8 - 8; }
    clampPos();
    P.travelMark = 0;

    if (REDUCED) { P.anim = 'idle'; render(); return; }

    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('pointerdown', onDown, true);
    window.addEventListener('pointerup', onUp, true);
    window.addEventListener('pointercancel', onUp, true);
    window.addEventListener('keydown', onKey, { passive: true });
    window.addEventListener('click', onClick, { passive: true, capture: true });
    window.addEventListener('scroll', onScroll, { passive: true });
    document.addEventListener('submit', onSubmit, true);
    document.addEventListener('invalid', onInvalid, true);
    // Browsers only allow sound after a click / tap / key press, so the music starts at the first one (a hello tune confirms it).
    var unlocked = false, unlockEv = ['pointerdown', 'mousedown', 'touchstart', 'touchend', 'click', 'keydown'];
    var unlock = function () {
      if (!CFG.sound || unlocked) return;
      var c = audio(true);
      if (c && c.state === 'running') { unlocked = true; unlockEv.forEach(function (n) { window.removeEventListener(n, unlock, true); }); setTimeout(function () { jingle('hello'); }, 60); }
      else if (c) c.resume && c.resume().then(function () { if (!unlocked && c.state === 'running') unlock(); }).catch(function () {});
    };
    unlockEv.forEach(function (n) { window.addEventListener(n, unlock, { passive: true, capture: true }); });
    try { if (CFG.sound && navigator.getAutoplayPolicy && navigator.getAutoplayPolicy('audiocontext') === 'allowed') unlock(); } catch (e) {}
    setTimeout(function () {
      var shown = false; try { shown = !!sessionStorage.getItem('arijit:hint'); } catch (e) {}
      if (alive && CFG.sound && !unlocked && !shown && !HID && P.mode !== 'held' && !asleep()) {
        try { sessionStorage.setItem('arijit:hint', '1'); } catch (e) {}
        say('click anywhere to turn my music on ♪', 4);
      }
    }, 5200);
    window.addEventListener('dblclick', onDbl, { passive: true });
    document.addEventListener('mouseover', onOver, { passive: true });
    document.addEventListener('mouseout', onOut, { passive: true });
    window.addEventListener('resize', onResize);
    window.addEventListener('pagehide', save);
    document.addEventListener('contextmenu', onContext, true); document.addEventListener('copy', onCopy, true);
    window.addEventListener('offline', onOffline); window.addEventListener('online', onOnline);
    document.documentElement.addEventListener('mouseleave', onLeave); window.addEventListener('resize', onResizeFun);
    window.addEventListener('keydown', konami, { passive: true });
    document.addEventListener('play', onMediaPlay, true);
    window.addEventListener('popstate', onNav); window.addEventListener('arijit:nav', onNav);
    if (!history.__arijit) {
      history.__arijit = true;
      ['pushState', 'replaceState'].forEach(function (m) { var o = history[m]; history[m] = function () { var r = o.apply(this, arguments); try { window.dispatchEvent(new Event('arijit:nav')); } catch (e) {} return r; }; });
    }
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) { save(); awayAt = clock(); }
      else {
        last = performance.now();
        if (awayAt && clock() - awayAt > 25 && !HID && (P.mode === 'idle' || P.mode === 'perched')) {
          var gone = clock() - awayAt; if (asleep()) startPose('stand', 2);
          if (gone > 180) { startPose('sad'); setTimeout(function () { if (alive) say('where were you?', 2.4); }, 2300); } else { startPose('cheer'); say('welcome back!', 2.2); }
        }
        awayAt = 0;
      }
    });
    var hr = new Date().getHours(), dark = false;
    try { dark = matchMedia('(prefers-color-scheme: dark)').matches; } catch (e) {}
    NIGHT = hr >= 23 || hr < 5 || (dark && hr >= 20);
    scr.y = window.scrollY || 0; scr.t = clock();
    if (CFG.button) makeButton();
    try { if (localStorage.getItem('arijit:hidden') === '1') setHidden(true); } catch (e) {}

    dog.next = clock() + rnd(40, 90);
    try { visits = (+localStorage.getItem('arijit:visits') || 0) + (entered ? 0 : 1); localStorage.setItem('arijit:visits', String(visits)); } catch (e) {}
    var lastPath = null; try { lastPath = sessionStorage.getItem('arijit:last'); sessionStorage.setItem('arijit:last', location.pathname); } catch (e) {}
    var kind = !entered ? 'time' : (lastPath === location.pathname ? 'again' : 'page');
    curPath = location.pathname;
    if (CFG.entrance && !REDUCED) startEnter(kind);
    else { startPose('cheer', 2.4); greet(kind); }
    last = performance.now();
    raf = requestAnimationFrame(loop);
  }

  /* ---- public API ---------------------------------------------------------- */
  window.arijit = {
    say: function (t, s) { say(String(t), s); },
    goTo: function (x, y) { P.goal = { type: 'point', x: x, y: y }; P.mode = 'goto'; P.perch = null; P.carry = false; P.sneak = false; P.push = false; },
    perchOn: function (target) {
      var el = typeof target === 'string' ? document.querySelector(target) : target;
      if (el) startPerchTrip({ el: el });
    },
    throwAt: throwAt,
    pose: function (name, secs) { if (POSES[name]) { if (P.mode !== 'idle' && P.mode !== 'perched') toIdle(); startPose(name, secs); } },
    sleep: function () { toIdle(); P.sleepAnim = pick(SLEEPS); startPose('sleep', 999); },
    wake: function () { if (P.mode === 'idle' || P.mode === 'perched') { startPose('stand', 3); say('!', 0.8); } },
    play: function (anim, secs) { if (ANIMS[anim]) { toIdle(); P.pose = 'custom'; P.poseDur = secs || 2; P.poseT = 0; setAnim(anim); } },
    dog: function () { if (CFG.dog === 'visit' && !dog.on) startDog(); },
    emote: function (n, s) { emote(n.indexOf('face_') === 0 ? n : 'face_' + n, s); },
    tag: function (secs) { startTag(secs); },
    blankSpot: function () { return blankSpot(); },
    enter: function () { if (P.mode === 'idle' || P.mode === 'perched') startEnter('time'); },
    greet: function () { greet('time'); },
    remark: function (el) { return remark(typeof el === 'string' ? document.querySelector(el) : el, true); },
    hide: function () { setHidden(true); },
    show: function () { setHidden(false); },
    setSize: function (px) { CFG.size = px; rebuildAtlas(); },
    poses: function () { return Object.keys(POSES); },
    animations: function () { return Object.keys(ANIMS); },
    state: P,
    config: CFG,
    destroy: function () {
      alive = false; cancelAnimationFrame(raf);
      window.removeEventListener('pointermove', onMove); window.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('pointerup', onUp, true); window.removeEventListener('pointercancel', onUp, true);
      window.removeEventListener('keydown', onKey); window.removeEventListener('dblclick', onDbl);
      window.removeEventListener('click', onClick, true); window.removeEventListener('scroll', onScroll);
      document.removeEventListener('submit', onSubmit, true); document.removeEventListener('invalid', onInvalid, true);
      document.removeEventListener('contextmenu', onContext, true); document.removeEventListener('copy', onCopy, true);
      window.removeEventListener('offline', onOffline); window.removeEventListener('online', onOnline);
      document.documentElement.removeEventListener('mouseleave', onLeave); window.removeEventListener('resize', onResizeFun); window.removeEventListener('keydown', konami); document.removeEventListener('play', onMediaPlay, true); window.removeEventListener('popstate', onNav); window.removeEventListener('arijit:nav', onNav);
      if (btnEl) btnEl.remove();
      document.removeEventListener('mouseover', onOver); document.removeEventListener('mouseout', onOut);
      window.removeEventListener('resize', onResize); window.removeEventListener('pagehide', save);
      if (root) root.remove();
      var s = document.getElementById('arijit-style'); if (s) s.remove();
      window.__arijitLoaded = false; delete window.arijit;
    }
  };

  function start() {
    var img = new Image();
    img.onload = function () { ATLAS_IMG = img; boot(); };
    img.onerror = function () { console.warn('[arijit] could not load sprite atlas:', CFG.atlas); };
    img.src = CFG.atlas;
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
