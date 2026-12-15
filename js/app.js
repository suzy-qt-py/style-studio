// Style Studio — closet, outfits, add-photos and personal profile.
// Runs entirely in the browser; all data stays on this device.
(async function () {
  'use strict';

  // ---------- helpers ----------
  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => [...document.querySelectorAll(sel)];
  const show = (sel) => $(sel).classList.remove('hidden');
  const hide = (sel) => $(sel).classList.add('hidden');
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  let toastTimer = null;
  function toast(msg) {
    const t = $('#toast');
    t.textContent = msg;
    t.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.add('hidden'), 2600);
  }

  function loadImage(file) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = url;
    });
  }

  function loadImageSrc(src) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = src;
    });
  }

  // ---------- state ----------
  const CATEGORIES = ['Tops', 'Bottoms', 'Dresses', 'Outerwear', 'Shoes', 'Bags', 'Accessories'];
  const STYLE_WORDS = ['Classic', 'Minimal', 'Romantic', 'Boho', 'Edgy', 'Sporty', 'Chic', 'Cozy', 'Colourful', 'Elegant', 'Playful', 'Natural'];
  const SHAPES = {
    'Hourglass': 'Balanced bust and hips with a defined waist. Highlight the waist: wrap dresses, belted jackets, high-waisted bottoms, fitted knits.',
    'Pear': 'Hips wider than shoulders. Draw the eye up: boat necks, structured shoulders, statement tops, A-line skirts. Brighter colours above, deeper below.',
    'Apple': 'Weight sits around the middle, with great legs. Skim rather than cling: empire waists, V-necks, open layers, straight-leg trousers.',
    'Rectangle': 'Shoulders, waist and hips in one line. Create curves: peplum tops, ruching, belts, layering, fit-and-flare shapes.',
    'Inverted triangle': 'Shoulders wider than hips. Balance downward: V-necks, wide-leg trousers, A-line skirts. Keep shoulder details minimal.',
  };
  const CAPSULE = { Tops: 8, Bottoms: 5, Dresses: 2, Outerwear: 3, Shoes: 4, Bags: 2, Accessories: 4 };
  // Auto-layout spots for suggested outfits: [x, y, size] as fractions of the stage.
  const AUTOPOS = {
    Tops: [0.5, 0.26, 0.46], Dresses: [0.5, 0.44, 0.55], Bottoms: [0.5, 0.6, 0.46],
    Outerwear: [0.17, 0.35, 0.4], Shoes: [0.5, 0.87, 0.3], Bags: [0.83, 0.6, 0.26], Accessories: [0.83, 0.25, 0.22],
  };

  let items = [];
  let outfits = [];
  let profile = {};
  let pending = [];             // new items waiting for review in the Add tab
  let seg = null;               // batch-photo editor state {canvas, bg, boxes, selected}
  let segDrag = null;
  let currentFilter = 'All';
  let openItemId = null;
  let editorState = null;       // outfit editor state
  let lastSuggest = null;
  let selfieSamples = {};
  let sampleMode = null;

  await DB.open();
  items = (await DB.all('items')) || [];
  outfits = (await DB.all('outfits')) || [];
  profile = (await DB.kvGet('profile')) || {};

  async function saveProfile() {
    await DB.kvSet('profile', profile);
  }

  // ---------- tabs ----------
  function showTab(name) {
    $$('.view').forEach((v) => v.classList.toggle('active', v.id === 'view-' + name));
    $$('.tabbar button').forEach((b) => b.classList.toggle('active', b.dataset.tab === name));
    if (name === 'closet') renderCloset();
    if (name === 'outfits') renderOutfits();
    if (name === 'you') renderYou();
  }
  $$('.tabbar button').forEach((b) => b.addEventListener('click', () => showTab(b.dataset.tab)));

  // ---------- closet ----------
  function verdictBadge(it) {
    if (!profile.season || !it.colorHex) return '';
    const v = Color.paletteVerdict(it.colorHex, profile.season);
    if (v === 'great') return '<span class="badge good">✓ your colour</span>';
    if (v === 'clash') return '<span class="badge warn">✗ tricky colour</span>';
    return '';
  }

  function renderCloset() {
    const active = items.filter((i) => i.status !== 'letgo');
    const letgoN = items.length - active.length;
    const cats = CATEGORIES.filter((c) => active.some((i) => i.category === c));
    let chips = ['All', ...cats].map((c) =>
      `<button class="chip ${currentFilter === c ? 'active' : ''}" data-filter="${c}">${c}</button>`).join('');
    if (letgoN) chips += `<button class="chip ${currentFilter === 'letgo' ? 'active' : ''}" data-filter="letgo">💤 Let-go pile (${letgoN})</button>`;
    $('#closetFilters').innerHTML = chips;

    let list;
    if (currentFilter === 'letgo') list = items.filter((i) => i.status === 'letgo');
    else list = active.filter((i) => currentFilter === 'All' || i.category === currentFilter);
    list = list.slice().sort((a, b) => b.createdAt - a.createdAt);

    $('#closetGrid').innerHTML = list.map((it) => `
      <div class="card itemcard" data-id="${it.id}">
        <div class="thumb"><img src="${it.image}" alt=""></div>
        <div class="itemmeta">
          <span class="dot" style="background:${it.colorHex || '#ccc'}"></span>
          <span class="iname">${esc(it.name)}</span>
        </div>
        <div class="itemsub">${it.category} ${verdictBadge(it)}</div>
      </div>`).join('');

    $('#closetEmpty').classList.toggle('hidden', items.length > 0);
    $('#closetGrid').classList.toggle('hidden', list.length === 0);
  }

  $('#closetFilters').addEventListener('click', (e) => {
    const b = e.target.closest('[data-filter]');
    if (!b) return;
    currentFilter = b.dataset.filter;
    renderCloset();
  });

  $('#closetGrid').addEventListener('click', (e) => {
    const card = e.target.closest('[data-id]');
    if (card) openItem(card.dataset.id);
  });

  // ---------- item modal ----------
  function openItem(id) {
    const it = items.find((i) => i.id === id);
    if (!it) return;
    openItemId = id;
    $('#miImg').src = it.image;
    $('#miName').value = it.name || '';
    $('#miCat').innerHTML = CATEGORIES.map((c) => `<option ${c === it.category ? 'selected' : ''}>${c}</option>`).join('');
    $('#miColorDot').style.background = it.colorHex || '#ccc';
    $('#miColorName').textContent = it.colorHex ? Color.colorName(it.colorHex) : '';
    const v = profile.season && it.colorHex ? Color.paletteVerdict(it.colorHex, profile.season) : null;
    $('#miVerdict').textContent =
      v === 'great' ? '✓ This colour flatters you' :
      v === 'clash' ? '✗ This colour fights your palette' :
      v === 'neutral' ? 'Easy neutral — goes with everything' : '';
    $('#miWearN').textContent = it.wearCount || 0;
    $$('.ratebtn').forEach((b) => b.classList.toggle('active', b.dataset.r === it.rating));
    $('#miNotes').value = it.notes || '';
    $('#miLetgo').textContent = it.status === 'letgo' ? '↩ Bring back to closet' : '💤 Let it go';
    show('#itemModal');
  }

  $('#miWear').addEventListener('click', async () => {
    const it = items.find((i) => i.id === openItemId);
    if (!it) return;
    it.wearCount = (it.wearCount || 0) + 1;
    $('#miWearN').textContent = it.wearCount;
    await DB.put('items', it);
    toast('Logged — enjoy wearing it! 👗');
  });

  $$('.ratebtn').forEach((b) => b.addEventListener('click', async () => {
    const it = items.find((i) => i.id === openItemId);
    if (!it) return;
    it.rating = it.rating === b.dataset.r ? null : b.dataset.r;
    $$('.ratebtn').forEach((x) => x.classList.toggle('active', x.dataset.r === it.rating));
    await DB.put('items', it);
  }));

  $('#miLetgo').addEventListener('click', async () => {
    const it = items.find((i) => i.id === openItemId);
    if (!it) return;
    it.status = it.status === 'letgo' ? 'active' : 'letgo';
    await DB.put('items', it);
    hide('#itemModal');
    renderCloset();
    toast(it.status === 'letgo' ? 'Moved to the let-go pile 💤' : 'Welcome back! 👚');
  });

  $('#miSave').addEventListener('click', async () => {
    const it = items.find((i) => i.id === openItemId);
    if (!it) return;
    it.name = $('#miName').value.trim() || it.name || 'New item';
    it.category = $('#miCat').value;
    it.notes = $('#miNotes').value;
    await DB.put('items', it);
    hide('#itemModal');
    renderCloset();
    toast('Saved');
  });

  // ---------- add: single photos ----------
  $('#btnSingle').addEventListener('click', () => $('#fileSingle').click());
  $('#btnBatch').addEventListener('click', () => $('#fileBatch').click());
  $('#btnSingleCam').addEventListener('click', () => $('#fileSingleCam').click());
  $('#btnBatchCam').addEventListener('click', () => $('#fileBatchCam').click());

  function makePending(canvas, transparent) {
    return {
      id: uid(),
      img: canvas.toDataURL(transparent ? 'image/png' : 'image/jpeg', 0.85),
      colorHex: Color.dominantColor(canvas),
      name: '',
      category: 'Tops',
    };
  }

  $$('#fileSingle, #fileSingleCam').forEach((inp) => inp.addEventListener('change', async (e) => {
    const files = [...e.target.files];
    e.target.value = '';
    if (!files.length) return;
    toast(files.length > 1 ? `Processing ${files.length} photos…` : 'Processing photo…');
    const removeBg = $('#optRemoveBg').checked;
    const sens = +$('#segSense').value || 42;
    for (const f of files) {
      try {
        const img = await loadImage(f);
        const canvas = Segment.toCanvas(img, 1000);
        let bg = null;
        if (removeBg) {
          const ctx = canvas.getContext('2d');
          bg = Segment.borderColor(ctx.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height);
        }
        const out = Segment.crop(canvas, { x: 0, y: 0, w: canvas.width, h: canvas.height },
          { removeBg, bg, sensitivity: sens, maxDim: 700 });
        pending.push(makePending(out, removeBg));
      } catch (err) {
        console.error(err);
        toast('One photo could not be read — skipped it');
      }
    }
    renderPending();
  }));

  // ---------- add: batch photo with item detection ----------
  $$('#fileBatch, #fileBatchCam').forEach((inp) => inp.addEventListener('change', async (e) => {
    const f = e.target.files[0];
    e.target.value = '';
    if (!f) return;
    toast('Looking for items in your photo…');
    try {
      const img = await loadImage(f);
      const canvas = Segment.toCanvas(img, 1400);
      const sens = +$('#segSense').value || 42;
      const { bg, boxes } = Segment.detect(canvas, sens);
      seg = { canvas, bg, boxes, selected: boxes.length ? 0 : -1 };
      const sc = $('#segCanvas');
      sc.width = canvas.width;
      sc.height = canvas.height;
      hide('#addChoices');
      show('#segSection');
      drawSeg();
      $('#segHint').textContent = boxes.length
        ? `I found ${boxes.length} item${boxes.length > 1 ? 's' : ''}. Drag the boxes to adjust, then cut them out.`
        : 'I could not spot separate items — try raising the sensitivity, or add boxes by hand.';
    } catch (err) {
      console.error(err);
      toast('That photo could not be read');
    }
  }));

  function drawSeg() {
    if (!seg) return;
    const sc = $('#segCanvas');
    const ctx = sc.getContext('2d');
    ctx.clearRect(0, 0, sc.width, sc.height);
    ctx.drawImage(seg.canvas, 0, 0);
    const lw = Math.max(2, sc.width * 0.004);
    const hs = Math.max(8, sc.width * 0.014);
    seg.boxes.forEach((b, i) => {
      const sel = i === seg.selected;
      ctx.lineWidth = sel ? lw * 1.6 : lw;
      ctx.strokeStyle = sel ? '#c96f4f' : 'rgba(255,255,255,0.9)';
      ctx.strokeRect(b.x, b.y, b.w, b.h);
      ctx.lineWidth = 1;
      ctx.strokeStyle = 'rgba(0,0,0,0.35)';
      ctx.strokeRect(b.x - 1, b.y - 1, b.w + 2, b.h + 2);
      if (sel) {
        ctx.fillStyle = '#c96f4f';
        boxCorners(b).forEach(([cx, cy]) => ctx.fillRect(cx - hs / 2, cy - hs / 2, hs, hs));
      }
    });
  }

  const boxCorners = (b) => [[b.x, b.y], [b.x + b.w, b.y], [b.x, b.y + b.h], [b.x + b.w, b.y + b.h]];

  function segPos(e) {
    const sc = $('#segCanvas');
    const r = sc.getBoundingClientRect();
    return { x: (e.clientX - r.left) * sc.width / r.width, y: (e.clientY - r.top) * sc.height / r.height };
  }

  $('#segCanvas').addEventListener('pointerdown', (e) => {
    if (!seg) return;
    e.preventDefault();
    $('#segCanvas').setPointerCapture(e.pointerId);
    const p = segPos(e);
    const tol = seg.canvas.width * 0.025;
    // corner of the selected box first (resize)
    if (seg.selected >= 0 && seg.boxes[seg.selected]) {
      const corners = boxCorners(seg.boxes[seg.selected]);
      for (let c = 0; c < 4; c++) {
        if (Math.hypot(corners[c][0] - p.x, corners[c][1] - p.y) < tol) {
          segDrag = { mode: 'resize', idx: seg.selected, corner: c };
          return;
        }
      }
    }
    // otherwise: a box body (move) or empty space (deselect)
    for (let i = seg.boxes.length - 1; i >= 0; i--) {
      const b = seg.boxes[i];
      if (p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h) {
        seg.selected = i;
        segDrag = { mode: 'move', idx: i, dx: p.x - b.x, dy: p.y - b.y };
        drawSeg();
        return;
      }
    }
    seg.selected = -1;
    segDrag = null;
    drawSeg();
  });

  $('#segCanvas').addEventListener('pointermove', (e) => {
    if (!seg || !segDrag) return;
    e.preventDefault();
    const p = segPos(e);
    const b = seg.boxes[segDrag.idx];
    if (!b) return;
    if (segDrag.mode === 'move') {
      b.x = Math.min(Math.max(0, p.x - segDrag.dx), seg.canvas.width - b.w);
      b.y = Math.min(Math.max(0, p.y - segDrag.dy), seg.canvas.height - b.h);
    } else {
      const c = segDrag.corner;
      if (c === 0) { b.w += b.x - p.x; b.h += b.y - p.y; b.x = p.x; b.y = p.y; }
      if (c === 1) { b.w = p.x - b.x; b.h += b.y - p.y; b.y = p.y; }
      if (c === 2) { b.w += b.x - p.x; b.x = p.x; b.h = p.y - b.y; }
      if (c === 3) { b.w = p.x - b.x; b.h = p.y - b.y; }
    }
    drawSeg();
  });

  $('#segCanvas').addEventListener('pointerup', () => {
    if (!seg || !segDrag) return;
    const b = seg.boxes[segDrag.idx];
    if (b) {
      if (b.w < 0) { b.x += b.w; b.w = -b.w; }
      if (b.h < 0) { b.y += b.h; b.h = -b.h; }
      b.w = Math.max(20, b.w); b.h = Math.max(20, b.h);
      b.x = Math.min(Math.max(0, b.x), seg.canvas.width - b.w);
      b.y = Math.min(Math.max(0, b.y), seg.canvas.height - b.h);
    }
    segDrag = null;
    drawSeg();
  });

  $('#segRedetect').addEventListener('click', () => {
    if (!seg) return;
    const { bg, boxes } = Segment.detect(seg.canvas, +$('#segSense').value);
    seg.bg = bg;
    seg.boxes = boxes;
    seg.selected = boxes.length ? 0 : -1;
    drawSeg();
    $('#segHint').textContent = `Found ${boxes.length} item${boxes.length === 1 ? '' : 's'} at this sensitivity.`;
  });

  $('#segAddBox').addEventListener('click', () => {
    if (!seg) return;
    const w = seg.canvas.width * 0.3, h = seg.canvas.height * 0.3;
    seg.boxes.push({ x: (seg.canvas.width - w) / 2, y: (seg.canvas.height - h) / 2, w, h });
    seg.selected = seg.boxes.length - 1;
    drawSeg();
  });

  $('#segDelBox').addEventListener('click', () => {
    if (!seg || seg.selected < 0) { toast('Tap a box first to select it'); return; }
    seg.boxes.splice(seg.selected, 1);
    seg.selected = seg.boxes.length ? 0 : -1;
    drawSeg();
  });

  function closeSeg() {
    seg = null;
    hide('#segSection');
    show('#addChoices');
  }
  $('#segCancel').addEventListener('click', closeSeg);

  $('#segCut').addEventListener('click', () => {
    if (!seg || !seg.boxes.length) { toast('No boxes to cut out yet'); return; }
    const removeBg = $('#optRemoveBg').checked;
    const sens = +$('#segSense').value || 42;
    for (const b of seg.boxes) {
      const c = Segment.crop(seg.canvas, b, { removeBg, bg: seg.bg, sensitivity: sens, maxDim: 700 });
      pending.push(makePending(c, removeBg));
    }
    const n = seg.boxes.length;
    closeSeg();
    renderPending();
    toast(`Cut out ${n} item${n === 1 ? '' : 's'} ✂️`);
  });

  // ---------- add: review & save ----------
  function renderPending() {
    $('#reviewSection').classList.toggle('hidden', pending.length === 0);
    $('#pendingList').innerHTML = pending.map((p, i) => `
      <div class="card pendcard">
        <div class="thumb small"><img src="${p.img}" alt=""></div>
        <div class="pendfields">
          <input type="text" placeholder="Name it (e.g. white linen shirt)" value="${esc(p.name)}" data-pi="${i}" data-f="name">
          <select data-pi="${i}" data-f="category">
            ${CATEGORIES.map((c) => `<option ${c === p.category ? 'selected' : ''}>${c}</option>`).join('')}
          </select>
          <div class="row"><span class="dot" style="background:${p.colorHex}"></span><span class="hint">${Color.colorName(p.colorHex)}</span>
            <button class="chip" data-prem="${i}">remove</button></div>
        </div>
      </div>`).join('');
  }

  $('#pendingList').addEventListener('input', (e) => {
    const el = e.target.closest('[data-pi]');
    if (!el) return;
    pending[+el.dataset.pi][el.dataset.f] = el.value;
  });
  $('#pendingList').addEventListener('click', (e) => {
    const b = e.target.closest('[data-prem]');
    if (!b) return;
    pending.splice(+b.dataset.prem, 1);
    renderPending();
  });

  $('#saveAllBtn').addEventListener('click', async () => {
    if (!pending.length) return;
    for (const p of pending) {
      const item = {
        id: p.id, name: p.name.trim() || 'New item', category: p.category,
        colorHex: p.colorHex, image: p.img, createdAt: Date.now(),
        wearCount: 0, rating: null, status: 'active', notes: '',
      };
      items.push(item);
      await DB.put('items', item);
    }
    const n = pending.length;
    pending = [];
    renderPending();
    currentFilter = 'All';
    showTab('closet');
    toast(`${n} item${n === 1 ? '' : 's'} added to your closet 🎉`);
  });

  // ---------- cleanse ----------
  function cleanseVerdict(it) {
    let score = 0;
    const why = [];
    if (profile.season && it.colorHex) {
      const v = Color.paletteVerdict(it.colorHex, profile.season);
      if (v === 'great') { score += 2; why.push('the colour flatters you'); }
      else if (v === 'clash') { score -= 2; why.push('the colour fights your palette'); }
      else if (v === 'neutral') { score += 1; why.push('easy neutral'); }
    }
    if (it.rating === 'love') { score += 2; why.push('you love it'); }
    if (it.rating === 'meh') { score -= 2; why.push('it does not excite you'); }
    if ((it.wearCount || 0) >= 3) { score += 1; why.push(`worn ${it.wearCount}×`); }
    if (!it.wearCount) { score -= 1; why.push('no wears logged yet'); }
    const verdict = score >= 2 ? 'keep' : score <= -2 ? 'letgo' : 'consider';
    return { verdict, why };
  }

  $('#cleanseBtn').addEventListener('click', () => {
    const act = items.filter((i) => i.status !== 'letgo');
    if (!act.length) { toast('Add some clothes first, then I can help you cleanse'); return; }
    const groups = { keep: [], consider: [], letgo: [] };
    act.forEach((it) => {
      const r = cleanseVerdict(it);
      groups[r.verdict].push({ it, why: r.why });
    });
    const section = (key, title, tip) => {
      const g = groups[key];
      if (!g.length) return '';
      return `<h3>${title} <span class="hint">(${g.length})</span></h3><p class="hint">${tip}</p>` + g.map(({ it, why }) => `
        <div class="clrow">
          <img src="${it.image}" alt="">
          <div class="clmeta"><b>${esc(it.name)}</b><span class="hint">${why.join(' · ') || 'not enough info yet'}</span></div>
          ${key !== 'keep' ? `<button class="chip" data-cl="letgo" data-id="${it.id}">Let go</button>` : ''}
          ${key !== 'keep' ? `<button class="chip" data-cl="keep" data-id="${it.id}">Keep</button>` : ''}
        </div>`).join('');
    };
    const analysisNote = profile.season ? '' :
      '<p class="hint">💡 Do your <b>colour analysis</b> in the You tab first and this gets much smarter — I will factor in which colours flatter you.</p>';
    $('#cleanseBody').innerHTML = analysisNote +
      section('letgo', '💤 Ready to let go', 'These are not earning their space — colour, feeling or wear says so.') +
      section('consider', '🤔 Think it over', 'On the fence. Wear it once this week — then decide.') +
      section('keep', '💚 Keep with joy', 'These work for you. Wear them more!');
    show('#cleanseModal');
  });

  $('#cleanseBody').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-cl]');
    if (!b) return;
    const it = items.find((i) => i.id === b.dataset.id);
    if (!it) return;
    if (b.dataset.cl === 'letgo') {
      it.status = 'letgo';
      await DB.put('items', it);
      toast(`"${it.name}" moved to the let-go pile 💤`);
    } else {
      it.rating = it.rating || 'love';
      await DB.put('items', it);
      toast(`Keeping "${it.name}" 💚`);
    }
    b.closest('.clrow').style.opacity = 0.35;
    renderCloset();
  });

  // ---------- outfits ----------
  function renderOutfits() {
    $('#outfitsGrid').innerHTML = outfits.slice().sort((a, b) => b.createdAt - a.createdAt).map((o) => `
      <div class="card itemcard" data-oid="${o.id}">
        <div class="thumb"><img src="${o.thumb}" alt=""></div>
        <div class="itemmeta"><span class="iname">${esc(o.name)}</span></div>
      </div>`).join('');
    $('#outfitsEmpty').classList.toggle('hidden', outfits.length > 0);
  }

  $('#outfitsGrid').addEventListener('click', (e) => {
    const card = e.target.closest('[data-oid]');
    if (!card) return;
    const o = outfits.find((x) => x.id === card.dataset.oid);
    if (o) openOutfitEditor(o);
  });

  $('#newOutfitBtn').addEventListener('click', () => {
    const act = items.filter((i) => i.status !== 'letgo');
    if (!act.length) { toast('Add some clothes to your closet first'); return; }
    openOutfitEditor(null);
  });

  function openOutfitEditor(outfit) {
    editorState = outfit
      ? { id: outfit.id, name: outfit.name, placed: JSON.parse(JSON.stringify(outfit.placed || [])), createdAt: outfit.createdAt, selected: null }
      : { id: uid(), name: '', placed: [], selected: null };
    $('#oeName').value = editorState.name || '';
    $('#oeDelete').classList.toggle('hidden', !outfit);
    show('#outfitEditor');
    renderStage();
    renderDrawer();
  }

  function renderStage() {
    const st = $('#oeStage');
    st.innerHTML = '';
    const W = st.clientWidth || 340, H = st.clientHeight || 420;
    editorState.placed.forEach((p, idx) => {
      const it = items.find((i) => i.id === p.itemId);
      if (!it) return;
      const img = document.createElement('img');
      img.src = it.image;
      img.className = 'oeItem' + (editorState.selected === idx ? ' sel' : '');
      img.style.width = (p.s * W) + 'px';
      img.style.left = (p.x * W) + 'px';
      img.style.top = (p.y * H) + 'px';
      img.dataset.idx = idx;
      img.draggable = false;
      st.appendChild(img);
    });
    if (!editorState.placed.length) {
      st.innerHTML = '<div class="stagehint">Tap items below to add them, then drag to arrange ✨</div>';
    }
  }

  function renderDrawer() {
    const act = items.filter((i) => i.status !== 'letgo');
    $('#oeDrawer').innerHTML = act.map((it) =>
      `<img src="${it.image}" title="${esc(it.name)}" data-add="${it.id}">`).join('');
  }

  $('#oeDrawer').addEventListener('click', (e) => {
    const t = e.target.closest('[data-add]');
    if (!t) return;
    editorState.placed.push({ itemId: t.dataset.add, x: 0.5, y: 0.5, s: 0.42 });
    editorState.selected = editorState.placed.length - 1;
    renderStage();
  });

  $('#oeStage').addEventListener('pointerdown', (e) => {
    const img = e.target.closest('.oeItem');
    if (!img) { editorState.selected = null; renderStage(); return; }
    e.preventDefault();
    const idx = +img.dataset.idx;
    editorState.selected = idx;
    renderStage();
    const st = $('#oeStage');
    const r = st.getBoundingClientRect();
    const p = editorState.placed[idx];
    const move = (ev) => {
      p.x = Math.min(1, Math.max(0, (ev.clientX - r.left) / r.width));
      p.y = Math.min(1, Math.max(0, (ev.clientY - r.top) / r.height));
      const el = st.querySelector(`[data-idx="${idx}"]`);
      if (el) { el.style.left = (p.x * r.width) + 'px'; el.style.top = (p.y * r.height) + 'px'; }
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  });

  $('#oeBigger').addEventListener('click', () => {
    if (editorState.selected == null) { toast('Tap an item on the board first'); return; }
    editorState.placed[editorState.selected].s = Math.min(0.95, editorState.placed[editorState.selected].s * 1.15);
    renderStage();
  });
  $('#oeSmaller').addEventListener('click', () => {
    if (editorState.selected == null) { toast('Tap an item on the board first'); return; }
    editorState.placed[editorState.selected].s = Math.max(0.1, editorState.placed[editorState.selected].s * 0.87);
    renderStage();
  });
  $('#oeRemoveItem').addEventListener('click', () => {
    if (editorState.selected == null) { toast('Tap an item on the board first'); return; }
    editorState.placed.splice(editorState.selected, 1);
    editorState.selected = null;
    renderStage();
  });

  $('#oeDelete').addEventListener('click', async () => {
    if (!confirm('Remove this outfit? (Your clothes stay in the closet.)')) return;
    outfits = outfits.filter((o) => o.id !== editorState.id);
    await DB.del('outfits', editorState.id);
    hide('#outfitEditor');
    renderOutfits();
    toast('Outfit removed');
  });

  async function composeThumb(placed) {
    const c = document.createElement('canvas');
    c.width = 300; c.height = 380;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#f6efe7';
    ctx.fillRect(0, 0, 300, 380);
    for (const p of placed) {
      const it = items.find((i) => i.id === p.itemId);
      if (!it) continue;
      try {
        const img = await loadImageSrc(it.image);
        const w = p.s * 300;
        const h = w * img.naturalHeight / Math.max(1, img.naturalWidth);
        ctx.drawImage(img, p.x * 300 - w / 2, p.y * 380 - h / 2, w, h);
      } catch (e) { /* skip broken image */ }
    }
    return c.toDataURL('image/jpeg', 0.8);
  }

  $('#oeSave').addEventListener('click', async () => {
    if (!editorState.placed.length) { toast('Add at least one item first'); return; }
    editorState.name = $('#oeName').value.trim() || `Outfit ${outfits.length + 1}`;
    const o = {
      id: editorState.id, name: editorState.name, placed: editorState.placed,
      thumb: await composeThumb(editorState.placed), createdAt: editorState.createdAt || Date.now(),
    };
    const i = outfits.findIndex((x) => x.id === o.id);
    if (i >= 0) outfits[i] = o; else outfits.push(o);
    await DB.put('outfits', o);
    hide('#outfitEditor');
    renderOutfits();
    toast('Outfit saved ✨');
  });

  // ---------- outfit suggestions ----------
  function suggestOutfit() {
    const act = items.filter((i) => i.status !== 'letgo');
    const by = (c) => act.filter((i) => i.category === c);
    const pick = (arr) => arr[(Math.random() * arr.length) | 0];
    const tops = by('Tops'), bottoms = by('Bottoms'), dresses = by('Dresses');
    const shoes = by('Shoes'), extras = [...by('Accessories'), ...by('Bags'), ...by('Outerwear')];
    if (!dresses.length && !(tops.length && bottoms.length)) return null;
    let best = null, bestScore = -Infinity;
    for (let t = 0; t < 24; t++) {
      const combo = [];
      if (dresses.length && (!(tops.length && bottoms.length) || Math.random() < 0.3)) combo.push(pick(dresses));
      else { combo.push(pick(tops)); combo.push(pick(bottoms)); }
      if (shoes.length) combo.push(pick(shoes));
      if (extras.length && Math.random() < 0.6) combo.push(pick(extras));
      let score = 0;
      for (let i = 0; i < combo.length; i++)
        for (let j = i + 1; j < combo.length; j++)
          score += Color.harmony(combo[i].colorHex, combo[j].colorHex);
      combo.forEach((it) => {
        if (it.rating === 'love') score += 1;
        if (profile.season && it.colorHex) {
          const v = Color.paletteVerdict(it.colorHex, profile.season);
          if (v === 'great') score += 1.5;
          if (v === 'clash') score -= 1.5;
        }
      });
      if (score > bestScore) { bestScore = score; best = combo; }
    }
    return best;
  }

  function openSuggest() {
    const combo = suggestOutfit();
    if (!combo) {
      $('#suggestBody').innerHTML = '<p class="hint">I need at least a top and a bottom (or a dress) in your closet before I can suggest outfits. Head to the Add tab! 📷</p>';
      $('#suggestSave').classList.add('hidden');
      $('#suggestShuffle').classList.add('hidden');
      show('#suggestModal');
      return;
    }
    lastSuggest = combo;
    const note = profile.season
      ? '<p class="hint">Picked with your colour palette and favourites in mind 🎨</p>'
      : '<p class="hint">Tip: do your colour analysis in the You tab and my picks get smarter.</p>';
    $('#suggestBody').innerHTML = combo.map((it) => `
      <div class="sugitem"><img src="${it.image}" alt=""><span>${esc(it.name)} <span class="hint">· ${it.category}</span></span></div>`).join('') + note;
    $('#suggestSave').classList.remove('hidden');
    $('#suggestShuffle').classList.remove('hidden');
    show('#suggestModal');
  }

  $('#suggestBtn').addEventListener('click', openSuggest);
  $('#suggestShuffle').addEventListener('click', openSuggest);

  $('#suggestSave').addEventListener('click', async () => {
    if (!lastSuggest) return;
    const placed = lastSuggest.map((it) => {
      const [x, y, s] = AUTOPOS[it.category] || [0.5, 0.5, 0.4];
      return { itemId: it.id, x, y, s };
    });
    const o = {
      id: uid(), name: `Suggested outfit ${outfits.length + 1}`, placed,
      thumb: await composeThumb(placed), createdAt: Date.now(),
    };
    outfits.push(o);
    await DB.put('outfits', o);
    hide('#suggestModal');
    renderOutfits();
    showTab('outfits');
    toast('Saved to your outfits ✨');
  });

  // ---------- you: profile ----------
  function renderYou() {
    renderSummary();
    renderStyleChips();
    renderShape();
    renderSeason();
    renderShop();
  }

  function renderProfileBadge() {
    const bits = [];
    if (profile.season) bits.push(`${Color.SEASONS[profile.season].emoji} ${Color.SEASONS[profile.season].name}`);
    if (profile.shape) bits.push(profile.shape);
    $('#profileBadge').textContent = bits.join(' · ');
  }

  function renderSummary() {
    const done = [];
    const todo = [];
    (profile.styleWords || []).length ? done.push(`Style: ${(profile.styleWords || []).join(', ')}`) : todo.push('pick your style words');
    profile.shape ? done.push(`Shape: ${profile.shape}`) : todo.push('find your body shape');
    profile.season ? done.push(`Palette: ${Color.SEASONS[profile.season].name}`) : todo.push('do your colour analysis');
    $('#youSummary').innerHTML =
      (done.length ? done.map((d) => `<div>💚 ${esc(d)}</div>`).join('') : '<div>Let\'s build your style profile! 🌸</div>') +
      (todo.length ? `<div class="hint">Still to do: ${todo.join(' · ')}</div>` : '<div class="hint">Profile complete — my recommendations are now personal to you.</div>');
    renderProfileBadge();
  }

  function renderStyleChips() {
    const sel = profile.styleWords || [];
    $('#styleChips').innerHTML = STYLE_WORDS.map((w) =>
      `<button class="chip ${sel.includes(w) ? 'active' : ''}" data-sw="${w}">${w}</button>`).join('');
  }

  $('#styleChips').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-sw]');
    if (!b) return;
    const w = b.dataset.sw;
    profile.styleWords = profile.styleWords || [];
    profile.styleWords = profile.styleWords.includes(w)
      ? profile.styleWords.filter((x) => x !== w)
      : [...profile.styleWords, w];
    await saveProfile();
    renderStyleChips();
    renderSummary();
  });

  function computeShape(bust, waist, hips) {
    if (!bust || !waist || !hips) return null;
    const whr = waist / Math.max(bust, hips);
    if (hips > bust * 1.05) return 'Pear';
    if (bust > hips * 1.05) return whr > 0.85 ? 'Apple' : 'Inverted triangle';
    return whr < 0.78 ? 'Hourglass' : 'Rectangle';
  }

  function renderShape() {
    $('#shapePick').innerHTML = Object.keys(SHAPES).map((s) =>
      `<button class="chip ${profile.shape === s ? 'active' : ''}" data-shape="${s}">${s}</button>`).join('');
    $('#shapeTips').innerHTML = profile.shape
      ? `<b>${profile.shape}:</b> ${SHAPES[profile.shape]}`
      : '<span class="hint">Enter your measurements (any unit, as long as it\'s the same one) or just tap the shape you know you are.</span>';
  }

  $('#shapeCompute').addEventListener('click', async () => {
    const s = computeShape(+$('#bustIn').value, +$('#waistIn').value, +$('#hipsIn').value);
    if (!s) { toast('Fill in all three measurements first'); return; }
    profile.shape = s;
    profile.measurements = { bust: +$('#bustIn').value, waist: +$('#waistIn').value, hips: +$('#hipsIn').value };
    await saveProfile();
    renderShape();
    renderSummary();
    toast(`Your shape: ${s} 💃`);
  });

  $('#shapePick').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-shape]');
    if (!b) return;
    profile.shape = b.dataset.shape;
    await saveProfile();
    renderShape();
    renderSummary();
  });

  // ---------- you: colour analysis ----------
  $$('#fileSelfie, #fileSelfieCam').forEach((inp) => inp.addEventListener('change', async (e) => {
    const f = e.target.files[0];
    e.target.value = '';
    if (!f) return;
    try {
      const img = await loadImage(f);
      const c = $('#selfieCanvas');
      const scale = Math.min(1, 520 / (img.naturalWidth || 520));
      c.width = Math.round((img.naturalWidth || 520) * scale);
      c.height = Math.round((img.naturalHeight || 520) * scale);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      selfieSamples = {};
      sampleMode = 'skin';
      $$('.samplebtn').forEach((x) => x.classList.toggle('active', x.dataset.s === 'skin'));
      show('#selfieWrap');
      renderSwatches();
      $('#analyzeBtn').disabled = true;
      toast('Now tap your skin in the photo (cheek or jaw)');
    } catch (err) {
      console.error(err);
      toast('That photo could not be read');
    }
  }));

  $$('.samplebtn').forEach((b) => b.addEventListener('click', () => {
    sampleMode = b.dataset.s;
    $$('.samplebtn').forEach((x) => x.classList.toggle('active', x === b));
    toast(`Tap your ${sampleMode} in the photo`);
  }));

  function renderSwatches() {
    $('#swatchRow').innerHTML = ['skin', 'hair', 'eyes'].map((k) => {
      const s = selfieSamples[k];
      const bgc = s ? Color.rgbToHex(s) : '#eee';
      return `<span class="swatch"><span class="dot big" style="background:${bgc}"></span>${k}</span>`;
    }).join('');
  }

  $('#selfieCanvas').addEventListener('pointerdown', (e) => {
    if (!sampleMode) { toast('First tap one of the buttons: skin, hair or eyes'); return; }
    const c = e.currentTarget;
    const r = c.getBoundingClientRect();
    const x = Math.round((e.clientX - r.left) * c.width / r.width);
    const y = Math.round((e.clientY - r.top) * c.height / r.height);
    const ctx = c.getContext('2d');
    const d = ctx.getImageData(Math.max(0, x - 3), Math.max(0, y - 3), 7, 7).data;
    let rr = 0, gg = 0, bb = 0, n = 0;
    for (let i = 0; i < d.length; i += 4) { rr += d[i]; gg += d[i + 1]; bb += d[i + 2]; n++; }
    selfieSamples[sampleMode] = { r: rr / n, g: gg / n, b: bb / n };
    renderSwatches();
    const next = !selfieSamples.skin ? 'skin' : !selfieSamples.hair ? 'hair' : !selfieSamples.eyes ? 'eyes' : null;
    sampleMode = next;
    $$('.samplebtn').forEach((xB) => xB.classList.toggle('active', xB.dataset.s === next));
    if (next) toast(`Lovely. Now tap your ${next}`);
    else toast('All three sampled — hit Analyse! 🎨');
    $('#analyzeBtn').disabled = !(selfieSamples.skin && selfieSamples.hair && selfieSamples.eyes);
  });

  $('#analyzeBtn').addEventListener('click', async () => {
    if (!(selfieSamples.skin && selfieSamples.hair && selfieSamples.eyes)) return;
    const res = Color.analyzeSeason(selfieSamples.skin, selfieSamples.hair, selfieSamples.eyes);
    profile.season = res.season;
    profile.colorAnalysis = { ...res, swatches: selfieSamples };
    await saveProfile();
    renderSeason();
    renderSummary();
    renderShop();
    toast('Colour analysis done 🎨');
  });

  function swatchRowHtml(colors) {
    return colors.map((c) => `<span class="dot big" style="background:${c}" title="${c}"></span>`).join('');
  }

  function renderSeason() {
    if (!profile.season) { $('#seasonResult').innerHTML = ''; return; }
    const p = Color.SEASONS[profile.season];
    $('#seasonResult').innerHTML = `
      <div class="seasoncard">
        <h3>${p.emoji} You are a ${p.name}</h3>
        <p>${p.desc}</p>
        <div class="palrow"><b>Your best colours</b><div>${swatchRowHtml(p.best)}</div></div>
        <div class="palrow"><b>Your neutrals</b><div>${swatchRowHtml(p.neutrals)}</div></div>
        <div class="palrow"><b>Go easy on</b><div>${swatchRowHtml(p.avoid)}</div></div>
        <p class="hint">This is a friendly estimate from your photo, not a professional consultation — but it makes every recommendation in this app personal to you. Your closet now shows ✓ on items in your colours.</p>
      </div>`;
  }

  // ---------- you: shopping guide ----------
  function renderShop() {
    const act = items.filter((i) => i.status !== 'letgo');
    if (!act.length) {
      $('#shopGuide').innerHTML = '<p class="hint">Once your closet has some items in it, I\'ll show you what\'s missing and what\'s worth buying next.</p>';
      return;
    }
    const rows = Object.entries(CAPSULE).map(([c, target]) => {
      const n = act.filter((i) => i.category === c).length;
      return { c, target, n, gap: target - n };
    });
    const gaps = rows.filter((r) => r.gap > 0).sort((a, b) => b.gap - a.gap).slice(0, 3);
    const pal = profile.season ? Color.SEASONS[profile.season] : null;
    const clashes = pal ? act.filter((i) => Color.paletteVerdict(i.colorHex, profile.season) === 'clash').length : 0;

    let html = '<div class="countbar">' + rows.map((r) =>
      `<span class="chip">${r.c}: ${r.n}</span>`).join('') + '</div>';

    if (gaps.length) {
      html += '<h3>Worth adding next</h3>' + gaps.map((g) => {
        const colorTip = pal
          ? ` — look for them in your colours: ${swatchRowHtml(pal.best.slice(0, 4))}`
          : ' — do your colour analysis above and I\'ll tell you which colours to buy them in';
        return `<p>👜 <b>${g.gap} more ${g.c.toLowerCase()}</b>${colorTip}</p>`;
      }).join('');
    } else {
      html += '<p>💚 Your closet covers all the capsule basics — you don\'t <i>need</i> anything. Shop for love, in your best colours, not to fill gaps.</p>';
    }
    if (clashes) {
      html += `<p class="hint">⚠️ ${clashes} item${clashes === 1 ? ' is' : 's are'} in colours that fight your palette — run 🧹 Cleanse in the Closet tab before buying more.</p>`;
    }
    if (profile.shape) {
      html += `<p class="hint">For your ${profile.shape} shape: ${SHAPES[profile.shape].split('.').slice(1).join('.').trim()}</p>`;
    }
    $('#shopGuide').innerHTML = html;
  }

  // ---------- overlays: close buttons ----------
  $$('[data-close]').forEach((b) => b.addEventListener('click', () => {
    b.closest('.overlay').classList.add('hidden');
  }));

  // ---------- backup & move ----------
  function renderBackupInfo() {
    $('#backupInfo').textContent = profile.lastBackup
      ? `Last backup: ${new Date(profile.lastBackup).toLocaleDateString()}`
      : 'No backup saved yet.';
  }
  $('#exportBtn').addEventListener('click', async () => {
    profile.lastBackup = Date.now();
    await saveProfile();
    const data = {
      app: 'style-studio', version: 1, exported: new Date().toISOString(),
      items: await DB.all('items'), outfits: await DB.all('outfits'), profile,
    };
    const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
    const name = `style-studio-backup-${new Date().toISOString().slice(0, 10)}.json`;
    // On phones, the share sheet lets you send the backup to Drive, email or another device.
    const file = new File([blob], name, { type: 'application/json' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: 'Style Studio backup' });
        renderBackupInfo();
        return;
      } catch (err) {
        if (err.name === 'AbortError') return;
      }
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    renderBackupInfo();
    toast('Backup saved to your Downloads 💾');
  });

  $('#importFile').addEventListener('change', async (e) => {
    const f = e.target.files[0];
    e.target.value = '';
    if (!f) return;
    try {
      const data = JSON.parse(await f.text());
      if (data.app !== 'style-studio' || !Array.isArray(data.items)) throw new Error('not a Style Studio backup');
      for (const it of data.items) await DB.put('items', it);
      for (const o of data.outfits || []) await DB.put('outfits', o);
      // Keep anything already set on this device; fill in the rest from the backup.
      profile = Object.assign({}, data.profile || {}, profile);
      await saveProfile();
      items = await DB.all('items');
      outfits = await DB.all('outfits');
      renderProfileBadge();
      renderYou();
      renderBackupInfo();
      const ni = data.items.length, no = (data.outfits || []).length;
      toast(`Restored ${ni} item${ni === 1 ? '' : 's'} and ${no} outfit${no === 1 ? '' : 's'} 🎉`);
    } catch (err) {
      console.error(err);
      toast('That file is not a Style Studio backup');
    }
  });

  // ---------- phone niceties ----------
  // Ask the phone to keep our data safe (not auto-clear it when storage runs low).
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});

  // "Install" button, shown when the browser says the app can be installed.
  let installEvt = null;
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    installEvt = e;
    show('#installBtn');
  });
  $('#installBtn').addEventListener('click', async () => {
    if (!installEvt) return;
    installEvt.prompt();
    await installEvt.userChoice;
    installEvt = null;
    hide('#installBtn');
  });
  window.addEventListener('appinstalled', () => {
    hide('#installBtn');
    toast('Installed! Find Style Studio on your home screen ✨');
  });

  // Android back button closes an open sheet instead of leaving the app.
  const overlays = $$('.overlay');
  const anyOpen = () => overlays.some((o) => !o.classList.contains('hidden'));
  const sheetWatcher = new MutationObserver(() => {
    const open = anyOpen();
    const marked = history.state && history.state.sheet;
    if (open && !marked) history.pushState({ sheet: 1 }, '');
    else if (!open && marked) history.back();
  });
  overlays.forEach((o) => sheetWatcher.observe(o, { attributes: true, attributeFilter: ['class'] }));
  window.addEventListener('popstate', () => {
    if (anyOpen()) overlays.forEach((o) => o.classList.add('hidden'));
  });

  // ---------- boot ----------
  renderCloset();
  renderProfileBadge();
  renderBackupInfo();
  const startTab = new URLSearchParams(location.search).get('tab');
  showTab(['closet', 'outfits', 'add', 'you'].includes(startTab) ? startTab : 'closet');
})();

