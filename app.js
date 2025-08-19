
/* DVD-Filme – PWA v1.6
   - Favoriten (★)
   - Farbiges Theme
   - Duplikat-Erkennung (Titel+Jahr oder gleiche Archive-Nr.)
   - Trailer-Unterstützung (YouTube/Vimeo-URL ODER kurzes lokales Video)
*/
if ('serviceWorker' in navigator) { navigator.serviceWorker.register('./sw.js'); }

// Hint for iOS standalone install
(function(){
  const hint = document.getElementById('installHint');
  const isStandalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone;
  if (!isStandalone) hint.hidden = false;
})();

// ---- IndexedDB helper ----
const DB_NAME = 'dvd-filme-db';
const DB_VERSION = 2;
const STORE = 'dvds';

function openDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) {
        const s = db.createObjectStore(STORE, { keyPath: 'id', autoIncrement: true });
        s.createIndex('title', 'title', { unique: false });
        s.createIndex('genre', 'genre', { unique: false });
        s.createIndex('year', 'year', { unique: false });
        s.createIndex('archiveNo', 'archiveNo', { unique: false });
      } else {
        // Nothing to migrate for now (we keep flexible schema)
      }
    };
    req.onsuccess = ()=> resolve(req.result);
    req.onerror = ()=> reject(req.error);
  });
  // sorting: favorites first is handled in render(), here we just return list
  return arr;

}
async function tx(mode, fn) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const t = db.transaction(STORE, mode);
    const store = t.objectStore(STORE);
    const result = fn(store);
    t.oncomplete = ()=> resolve(result);
    t.onerror = ()=> reject(t.error);
  });
  // sorting: favorites first is handled in render(), here we just return list
  return arr;

}
const DB = {
  add: (obj)=> tx('readwrite', s => s.add(obj)),
  put: (obj)=> tx('readwrite', s => s.put(obj)),
  delete: (id)=> tx('readwrite', s => s.delete(id)),
  getAll: ()=> tx('readonly', s => new Promise(res => {
    const arr = []; s.openCursor().onsuccess = e => {
      const cur = e.target.result; if (cur) { arr.push(cur.value); cur.continue(); } else res(arr);
    };
  })),
  clear: ()=> tx('readwrite', s => s.clear())
};

// ---- Utilities ----
function fileToDataURL(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
  // sorting: favorites first is handled in render(), here we just return list
  return arr;

}
function el(tag, attrs={}, children=[]) {
  const e = document.createElement(tag);
  Object.entries(attrs).forEach(([k,v])=>{
    if (k === 'class') e.className = v;
    else if (k.startsWith('on') && typeof v === 'function') e.addEventListener(k.slice(2), v);
    else if (v !== undefined && v !== null) e.setAttribute(k, v);
  });
  // sorting: favorites first is handled in render(), here we just return list
  return arr;

  children.forEach(c => e.appendChild(typeof c === 'string' ? document.createTextNode(c) : c));
  return e;
}
function normalize(str){ return (str||'').trim().toLowerCase(); }

// ---- Render List ----
const listEl = document.getElementById('list');
const emptyState = document.getElementById('emptyState');
const yearFilter = document.getElementById('yearFilter');
const genreFilter = document.getElementById('genreFilter');
const qInput = document.getElementById('q');
const favOnly = document.getElementById('favOnly');
const sortBy = document.getElementById('sortBy');

let cache = []; // in-memory cache of all dvds

function updateFiltersOptions(items){
  // Year options

  const years = [...new Set(items.map(x=> x.year).filter(Boolean))].sort((a,b)=>a-b);
  const genres = [...new Set(items.map(x=> (x.genre||'').trim()).filter(Boolean))].sort((a,b)=> a.localeCompare(b));
  yearFilter.innerHTML = '<option value="">Alle Jahre</option>' + years.map(y=> `<option>${y}</option>`).join('');
  // Multiselect for genres
  genreFilter.innerHTML = genres.map(g=> `<option value="${g}">${g}</option>`).join('');
}

function matches(item, q){
  const target = [
    item.title, item.genre, item.actors, item.musicBy, item.location, item.archiveNo, String(item.year||'')
  ].filter(Boolean).join(' ').toLowerCase();
  return target.includes(q.toLowerCase());
}
function currentFiltered(){
  const q = qInput.value.trim();
  const yf = yearFilter.value;
  const gf = selectedGenres();
  let arr = cache.filter(it => {
    if (q && !matches(it, q)) return false;
    if (yf && String(it.year) !== String(yf)) return false;
    if (gf && gf.length && !gf.includes((it.genre||''))) return false;
    if (favOnly.checked && !it.favorite) return false;
    return true;
  });
  // sorting: favorites first is handled in render(), here we just return list
  return arr;

}

// Compute duplicates map for quick lookup
function computeDuplicates(items){
  const mapTitleYear = new Map();
  const mapArchive = new Map();
  items.forEach(it=>{
    const key1 = normalize(it.title) + '|' + (it.year||'');
    if (!mapTitleYear.has(key1)) mapTitleYear.set(key1, []);
    mapTitleYear.get(key1).push(it.id);
    const key2 = normalize(it.archiveNo);
    if (key2) {
      if (!mapArchive.has(key2)) mapArchive.set(key2, []);
      mapArchive.get(key2).push(it.id);
    }
  });
  // sorting: favorites first is handled in render(), here we just return list
  return arr;

  const duplicateIds = new Set();
  mapTitleYear.forEach(ids=> { if (ids.length>1) ids.forEach(id=> duplicateIds.add(id)); });
  mapArchive.forEach(ids=> { if (ids.length>1) ids.forEach(id=> duplicateIds.add(id)); });
  return duplicateIds;
}

function toEmbedURL(url){
  if (!url) return null;
  try {
    const u = new URL(url);
    if (u.hostname.includes('youtu.be')) {
      const id = u.pathname.slice(1);
      return `https://www.youtube.com/embed/${id}`;
    }
    if (u.hostname.includes('youtube.com')) {
      const v = u.searchParams.get('v');
      if (v) return `https://www.youtube.com/embed/${v}`;
      // share links like /shorts/ID or /embed/ID
      const parts = u.pathname.split('/').filter(Boolean);
      if (parts[0] === 'shorts' && parts[1]) return `https://www.youtube.com/embed/${parts[1]}`;
      if (parts[0] === 'embed' && parts[1]) return `https://www.youtube.com/embed/${parts[1]}`;
    }
    if (u.hostname.includes('vimeo.com')) {
      const id = u.pathname.split('/').filter(Boolean)[0];
      if (id) return `https://player.vimeo.com/video/${id}`;
    }
    return url;
  } catch { return url; }
}

function render(){
  const items = currentFiltered();
  listEl.innerHTML = '';
  emptyState.hidden = items.length > 0;

  // Sort: favorites first, then according to selector
  const key = sortBy ? sortBy.value : 'title';
  items.sort((a,b)=>{
    const favDiff = (b.favorite?1:0) - (a.favorite?1:0);
    if (favDiff !== 0) return favDiff;
    if (key === 'title') return (a.title||'').localeCompare(b.title||'');
    if (key === 'yearDesc') return (b.year||0) - (a.year||0);
    if (key === 'yearAsc') return (a.year||0) - (b.year||0);
    if (key === 'lenDesc') return (b.length||0) - (a.length||0);
    if (key === 'lenAsc') return (a.length||0) - (b.length||0);
    return (a.title||'').localeCompare(b.title||'');
  });

  const dupes = computeDuplicates(cache);
  const tpl = document.getElementById('cardTemplate');
  items.forEach(item => {
    const node = tpl.content.cloneNode(true);
    node.querySelector('.title').textContent = item.title || '—';
    const rows = node.querySelector('.rows');
    const makeRow = (label, val) => {
      if (!val && val !== 0) return;
      rows.appendChild(el('div', {}, [el('span', {class: 'muted'}, [label+': ']), document.createTextNode(String(val))]));
    };
    makeRow('Genre', item.genre);
    makeRow('Jahr', item.year);
    makeRow('Hauptdarsteller', item.actors);
    makeRow('Musik', item.musicBy);
    makeRow('Länge (Min)', item.length);
    makeRow('Drehort', item.location);
    makeRow('Archive-Nr.', item.archiveNo);

    const chips = node.querySelector('.chip-row');
    if (item.genre) chips.appendChild(el('span', {class:'chip'}, [item.genre]));
    if (item.year) chips.appendChild(el('span', {class:'chip year'}, [String(item.year)]));
    if (item.archiveNo) chips.appendChild(el('span', {class:'chip archive'}, ['#'+item.archiveNo]));

    // Favorite button
    const favBtn = node.querySelector('.fav-btn');
    if (item.favorite) favBtn.classList.add('active');
    favBtn.addEventListener('click', async ()=>{
      item.favorite = !item.favorite;
      await DB.put(item);
      await loadAll();
    });
  // sorting: favorites first is handled in render(), here we just return list
  return arr;


    // Trailer
    const trailerWrap = node.querySelector('.trailer');
    if (item.trailerDataURL) {
      const vid = el('video', {controls: true});
      vid.src = item.trailerDataURL;
      trailerWrap.appendChild(vid);
    } else if (item.trailerUrl) {
      const embed = toEmbedURL(item.trailerUrl);
      const iframe = el('iframe', {src: embed, frameborder: '0', allow: 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share', allowfullscreen: true});
      trailerWrap.appendChild(iframe);
    } else {
      // Quick search button
      const btn = el('button', {class:'ghost', onclick: ()=>{
        const q = encodeURIComponent((item.title||'') + ' Trailer');
        window.open('https://www.youtube.com/results?search_query=' + q, '_blank');
      }}, ['Trailer suchen']);
      trailerWrap.appendChild(btn);
    }

    // Actions
    const detailsBtn = node.querySelector('.details');
    detailsBtn.addEventListener('click', ()=> openDetailDialog(item));
    const editBtn = node.querySelector('.edit');
    editBtn.addEventListener('click', ()=> openEditDialog(item));
    const delBtn = node.querySelector('.delete');
    delBtn.addEventListener('click', async ()=>{
      if (confirm(`Eintrag „${item.title}“ löschen?`)) {
        await DB.delete(item.id);
        await loadAll();
      }
    });
  // sorting: favorites first is handled in render(), here we just return list
  return arr;


    // Duplicate badge
    const dupeBadge = node.querySelector('.dupe-badge');
    if (dupes.has(item.id)) dupeBadge.hidden = false;

    listEl.appendChild(node);
  });
  // sorting: favorites first is handled in render(), here we just return list
  return arr;

}

// ---- Form handling ----
const form = document.getElementById('dvdForm');
form.addEventListener('submit', async (e)=>{
  e.preventDefault();
  const fd = new FormData(form);

  const item = {
    title: (fd.get('title')||'').trim(),
    genre: (fd.get('genre')||'').trim(),
    year: parseInt(fd.get('year')||'') || null,
    actors: (fd.get('actors')||'').trim(),
    musicBy: (fd.get('musicBy')||'').trim(),
    length: parseInt(fd.get('length')||'') || null,
    location: (fd.get('location')||'').trim(),
    archiveNo: (fd.get('archiveNo')||'').trim(),
    coverDataURL: null,
    trailerUrl: (fd.get('trailerUrl')||'').trim(),
    trailerDataURL: null,
    favorite: false,
    createdAt: Date.now()
  };

  // Load cover
  const coverFile = fd.get('cover');
  if (coverFile && coverFile.size) {
    item.coverDataURL = await downscaleToDataURL(coverFile, 900, 1200);
  } else if (document.getElementById('dvdForm').dataset.omdbCover){
    item.coverDataURL = document.getElementById('dvdForm').dataset.omdbCover;
    delete document.getElementById('dvdForm').dataset.omdbCover;
  }
  // Load trailer video (size check)
  const trailerFile = fd.get('trailerFile');
  if (trailerFile && trailerFile.size) {
    const max = 30 * 1024 * 1024; // 30MB
    if (trailerFile.size > max) {
      alert('Trailer-Video ist zu groß (max. ~30 MB). Bitte kürzen/komprimieren.');
      return;
    }
    item.trailerDataURL = await fileToDataURL(trailerFile);
  }

  // Duplicate detection
  const all = await DB.getAll();
  const duplicates = findDuplicatesForItem(item, all);
  if (duplicates.length) {
    const msg = 'Mögliche Duplikate gefunden (Titel+Jahr oder Archive-Nr.):\n' +
      duplicates.map(d=> `• ${d.title||'—'} (${d.year||'?'}) [#${d.archiveNo||'-'}]`).join('\n') +
      '\n\nTrotzdem speichern?';
    if (!confirm(msg)) return;
  }

  await DB.add(item);
  form.reset();
  await loadAll();
});

// Downscale image using canvas to keep JSON export light
async function downscaleToDataURL(file, maxW, maxH){
  const dataURL = await fileToDataURL(file);
  const img = new Image();
  const loaded = new Promise(res => img.onload = res);
  img.src = dataURL; await loaded;
  let {width, height} = img;
  const ratio = Math.min(1, maxW/width, maxH/height);
  if (ratio < 1){
    width = Math.round(width*ratio); height = Math.round(height*ratio);
  }
  const canvas = document.createElement('canvas');
  canvas.width = width; canvas.height = height;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(img, 0, 0, width, height);
  return canvas.toDataURL('image/jpeg', 0.82);
}

// ---- Edit dialog ----
const editDialog = document.getElementById('editDialog');
const editForm = document.getElementById('editForm');
let editingId = null;

function openEditDialog(item){
  editingId = item.id;
  editForm.title.value = item.title || '';
  editForm.genre.value = item.genre || '';
  editForm.year.value = item.year || '';
  editForm.actors.value = item.actors || '';
  editForm.musicBy.value = item.musicBy || '';
  editForm.length.value = item.length || '';
  editForm.location.value = item.location || '';
  editForm.archiveNo.value = item.archiveNo || '';
  editForm.trailerUrl.value = item.trailerUrl || '';
  editForm.cover.value = ''; // reset file
  editForm.trailerFile.value = '';
  editForm.favorite.checked = !!item.favorite;
  editDialog.showModal();
}
editForm.addEventListener('close', async ()=>{
  if (editForm.returnValue !== 'save') return;
  const fd = new FormData(editForm);
  const existing = cache.find(x=> x.id === editingId);
  if (!existing) return;
  existing.title = (fd.get('title')||'').trim();
  existing.genre = (fd.get('genre')||'').trim();
  existing.year = parseInt(fd.get('year')||'') || null;
  existing.actors = (fd.get('actors')||'').trim();
  existing.musicBy = (fd.get('musicBy')||'').trim();
  existing.length = parseInt(fd.get('length')||'') || null;
  existing.location = (fd.get('location')||'').trim();
  existing.archiveNo = (fd.get('archiveNo')||'').trim();
  existing.trailerUrl = (fd.get('trailerUrl')||'').trim();
  existing.favorite = !!fd.get('favorite');
  const coverFile = fd.get('cover');
  if (coverFile && coverFile.size){
    existing.coverDataURL = await downscaleToDataURL(coverFile, 900, 1200);
  }
  const trailerFile = fd.get('trailerFile');
  if (trailerFile && trailerFile.size){
    const max = 30 * 1024 * 1024; // 30MB
    if (trailerFile.size > max) {
      alert('Trailer-Video ist zu groß (max. ~30 MB). Bitte kürzen/komprimieren.');
      return;
    }
    existing.trailerDataURL = await fileToDataURL(trailerFile);
  }
  await DB.put(existing);
  await loadAll();
});

// ---- Export / Import / Clear ----
document.getElementById('btnExport').addEventListener('click', async ()=>{
  const items = await DB.getAll();
  const payload = {
    meta: { app: 'DVD-Filme', version: 2, exportedAt: new Date().toISOString() },
    items
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'dvd-filme-export.json';
  a.click();
  URL.revokeObjectURL(url);
});

document.getElementById('importFile').addEventListener('change', async (e)=>{
  const file = e.target.files[0];
  if (!file) return;
  const text = await file.text();
  try {
    const data = JSON.parse(text);
    if (!data.items || !Array.isArray(data.items)) throw new Error('Ungültiges JSON');
    const ok = confirm('Import überschreibt bestehende Einträge mit gleichen IDs. Fortfahren?');
    if (!ok) return;
    for (const it of data.items) {
      await DB.put(it);
    }
    await loadAll();
    alert('Import abgeschlossen.');
  } catch (err) {
    alert('Import fehlgeschlagen: ' + err.message);
  } finally {
    e.target.value = '';
  }
});

document.getElementById('btnClear').addEventListener('click', async ()=>{
  const ok = confirm('Wirklich ALLE Einträge lokal löschen?');
  if (ok) { await DB.clear(); await loadAll(); }
});

// ---- Search & filter ----
['input','change'].forEach(ev=>{
  qInput.addEventListener(ev, render);
  yearFilter.addEventListener(ev, render);
  genreFilter.addEventListener(ev, render);
  favOnly.addEventListener(ev, render);
  sortBy.addEventListener(ev, render);
});
document.getElementById('btnResetFilters').addEventListener('click', ()=>{
  qInput.value = ''; yearFilter.value = ''; favOnly.checked = false; sortBy.value = 'title';
  Array.from(genreFilter.options).forEach(o=> o.selected = false);
  render();
});

// ---- Load all & bootstrap ----
async function loadAll(){
  cache = await DB.getAll();
  updateFiltersOptions(cache);
  render();
}
loadAll();

// ---- Duplicate helpers ----
function findDuplicatesForItem(newItem, all){
  const out = [];
  const k1 = normalize(newItem.title) + '|' + (newItem.year||'');
  const k2 = normalize(newItem.archiveNo);
  for (const it of all){
    const kk1 = normalize(it.title) + '|' + (it.year||'');
    const kk2 = normalize(it.archiveNo);
    if (kk1 === k1 || (k2 && kk2 && kk2 === k2)){
      out.push(it);
    }
  }
  return out;
}


// Get selected options from multiselect
function selectedGenres(){
  return Array.from(genreFilter.selectedOptions).map(o=> o.value);
}


// ---- OMDb Autovervollständigung ----
const omdbKeyInput = document.getElementById('omdbKey');
const omdbQuery = document.getElementById('omdbQuery');
const btnOmdbSearch = document.getElementById('btnOmdbSearch');
const omdbResults = document.getElementById('omdbResults');
const titleInput = document.getElementById('titleInput');

async function omdbSearch(){
  const key = (omdbKeyInput?.value||'').trim();
  const qRaw = (omdbQuery?.value||titleInput?.value||'').trim();
  const q = qRaw.replace(/^"+|"+$/g,''); // trim quotes
  const yearVal = (document.querySelector('[name=year]')?.value||'').trim();
  const y = /^\d{4}$/.test(yearVal) ? yearVal : '';
  if (!q){
    omdbResults.innerHTML = '<span class="muted">Bitte einen Filmtitel eingeben und „OMDb suchen“ tippen.</span>';
    return;
  }
  if (!key){
    omdbResults.innerHTML = '<span class="muted">Kein OMDb API‑Key eingetragen. Key hier anfordern: <a href="https://www.omdbapi.com/apikey.aspx" target="_blank">omdbapi.com/apikey.aspx</a></span>';
    return;
  }
  omdbResults.innerHTML = '<span class="muted">Suche…</span>';
  try{
    // 1) Exact title lookup
    const urlExact = `https://www.omdbapi.com/?apikey=${encodeURIComponent(key)}&type=movie&t=${encodeURIComponent(q)}${y?`&y=${encodeURIComponent(y)}`:''}&plot=short`;
    const rExact = await fetch(urlExact); const dExact = await rExact.json();
    if (dExact && dExact.Response === 'True'){
      await autofillFromOmdb(dExact);
      omdbResults.innerHTML = '<span class="muted">Exakte Übereinstimmung übernommen.</span>';
      return;
    }
    // 2) Fallback: search list
    const urlSearch = `https://www.omdbapi.com/?apikey=${encodeURIComponent(key)}&type=movie&s=${encodeURIComponent(q)}${y?`&y=${encodeURIComponent(y)}`:''}`;
    const r = await fetch(urlSearch); const data = await r.json();
    if (data.Response === 'False'){
      const msg = data.Error || 'Keine Treffer.';
      omdbResults.innerHTML = '<span class="muted">OMDb: ' + msg + '</span>';
      if (/Invalid API key/i.test(msg)){
        omdbResults.innerHTML += '<br><small class="muted">Tipp: Key prüfen/erneuern: <a href="https://www.omdbapi.com/apikey.aspx" target="_blank">omdbapi.com/apikey.aspx</a></small>';
      }
      return;
    }
    const list = (data.Search||[]).slice(0, 8);
    if (list.length === 1){
      const r2 = await fetch(`https://www.omdbapi.com/?apikey=${encodeURIComponent(key)}&i=${encodeURIComponent(list[0].imdbID)}&plot=short`);
      const d = await r2.json();
      await autofillFromOmdb(d);
      omdbResults.innerHTML = '<span class="muted">1 Treffer automatisch übernommen.</span>';
      return;
    }
    omdbResults.innerHTML = '';
    for (const item of list){
      const r2 = await fetch(`https://www.omdbapi.com/?apikey=${encodeURIComponent(key)}&i=${encodeURIComponent(item.imdbID)}&plot=short`);
      const d = await r2.json();
      const row = document.createElement('div');
      row.className = 'omdb-item no-thumb';
      const info = document.createElement('div');
      info.innerHTML = `<strong>${d.Title||item.Title||'?'}</strong><br><span class="muted">${d.Year||''} · ${d.Genre||''}</span>`;
      const btn = document.createElement('button'); btn.type = 'button';
      btn.textContent = 'Auto-Ausfüllen';
      btn.addEventListener('click', (e)=>{ e.preventDefault(); e.stopPropagation(); autofillFromOmdb(d); });
      row.appendChild(info); row.appendChild(btn);
      omdbResults.appendChild(row);
    }
  }catch(err){
    omdbResults.innerHTML = '<span class="muted">Netzwerk-/CORS-Fehler bei OMDb. Bitte Internetverbindung prüfen und die App über HTTPS laden.</span>';
  }
}
  omdbResults.innerHTML = '<span class="muted">Suche…</span>';
  try{
    const resp = await fetch(`https://www.omdbapi.com/?apikey=${encodeURIComponent(key)}&type=movie&s=${encodeURIComponent(q)}`);
    const data = await resp.json();
    if (data.Response === 'False'){ omdbResults.innerHTML = '<span class="muted">Keine Treffer.</span>'; return; }
    const list = data.Search.slice(0, 8);
    omdbResults.innerHTML = '';
    for (const item of list){
      // Fetch details for runtime, actors, genre, poster
      const r2 = await fetch(`https://www.omdbapi.com/?apikey=${encodeURIComponent(key)}&i=${encodeURIComponent(item.imdbID)}&plot=short`);
      const d = await r2.json();
      const poster = (d.Poster && d.Poster !== 'N/A') ? d.Poster : '';
      const row = document.createElement('div');
      row.className = 'omdb-item';
      const img = document.createElement('img');
      img.src = poster || '';
      const info = document.createElement('div');
      info.innerHTML = `<strong>${d.Title||item.Title||'?'}</strong><br><span class="muted">${d.Year||''} · ${d.Genre||''}</span>`;
      const btn = document.createElement('button');
      btn.textContent = 'Auto-Ausfüllen';
      btn.addEventListener('click', ()=> autofillFromOmdb(d));
      row.appendChild(img); row.appendChild(info); row.appendChild(btn);
      omdbResults.appendChild(row);
    }
  }catch(err){
    omdbResults.innerHTML = '<span class="muted">Fehler bei der Suche.</span>';
  }
}

async function fetchPosterAsDataURL(url){
  try{
    const resp = await fetch(url);
    const blob = await resp.blob();
    return await new Promise(res=>{
      const r = new FileReader(); r.onload = ()=> res(r.result); r.readAsDataURL(blob);
    });
  }catch{ return null; }
}

async function autofillFromOmdb(d){
  const overwrite = true;
  const setVal = (el, val)=> { if (!el) return; if (overwrite || !el.value) el.value = val||''; };
  setVal(document.querySelector('[name=title]'), d.Title);
  setVal(document.querySelector('[name=genre]'), d.Genre ? d.Genre.split(',')[0].trim() : '');
  setVal(document.querySelector('[name=year]'), (d.Year||'').slice(0,4));
  setVal(document.querySelector('[name=actors]'), d.Actors||'');
  if (d.Runtime && /\d+/.test(d.Runtime)){
    const mins = parseInt(d.Runtime,10); if (!isNaN(mins)) setVal(document.querySelector('[name=length]'), mins);
  }
  // Poster to cover (as DataURL)
  if (d.Poster && d.Poster !== 'N/A'){
    try{
      const resp = await fetch(d.Poster); const blob = await resp.blob();
      await new Promise(res=>{ const r = new FileReader(); r.onload=()=>{ document.getElementById('dvdForm').dataset.omdbCover = r.result; res(); }; r.readAsDataURL(blob); });
    }catch{ /* ignore */ }
  }
  window.scrollTo({top: 0, behavior: 'smooth'});
}
  // Attempt to import poster as cover
  if (d.Poster && d.Poster !== 'N/A'){
    const dataURL = await fetchPosterAsDataURL(d.Poster);
    if (dataURL){
      // store temporarily for submit: attach to form as dataset
      document.getElementById('dvdForm').dataset.omdbCover = dataURL;
    }
  }
  // Scroll to form top
  window.scrollTo({top: 0, behavior: 'smooth'});
}

btnOmdbSearch?.addEventListener('click', omdbSearch);


// ---- Optionen (Backup/Restore/Print/Clear) ----
const optionsDialog = document.getElementById('optionsDialog');
document.getElementById('btnOptions')?.addEventListener('click', ()=> optionsDialog.showModal());

// Backup (JSON)
document.getElementById('optBackup')?.addEventListener('click', async (e)=>{
  e.preventDefault();
  const items = await DB.getAll();
  const payload = { meta: { app: 'DVD-Filme', version: 3, exportedAt: new Date().toISOString() }, items };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = 'dvd-filme-backup.json'; a.click();
  URL.revokeObjectURL(url);
});

// Restore (JSON)
document.getElementById('optRestoreFile')?.addEventListener('change', async (e)=>{
  const file = e.target.files?.[0]; if (!file) return;
  try{
    const text = await file.text();
    const data = JSON.parse(text);
    if (!data.items || !Array.isArray(data.items)) throw new Error('Ungültiges Backup-Format');
    const ok = confirm('Backup wiederherstellen? Einträge mit gleicher ID werden überschrieben.');
    if (!ok) return;
    for (const it of data.items){ await DB.put(it); }
    await loadAll();
    alert('Wiederherstellung abgeschlossen.');
  }catch(err){
    alert('Fehler beim Restore: ' + err.message);
  } finally {
    e.target.value = '';
  }
});

// Clear all (in Optionen)
document.getElementById('optClear')?.addEventListener('click', async (e)=>{
  e.preventDefault();
  const ok = confirm('Wirklich ALLE Einträge löschen? Dieser Schritt kann nicht rückgängig gemacht werden.');
  if (ok){ await DB.clear(); await loadAll(); optionsDialog.close(); }
});

// Drucklisten
function buildPrintHTML(items, title='DVD-Liste'){
  const rows = items.map(it => `
    <tr>
      <td>${it.title||''}</td>
      <td>${it.genre||''}</td>
      <td>${it.year||''}</td>
      <td>${it.length||''}</td>
      <td>${it.archiveNo||''}</td>
    </tr>`).join('');
  return `<!doctype html><html lang="de"><head>
    <meta charset="utf-8"><title>${title}</title>
    <style>
      body{font-family: system-ui,-apple-system,Segoe UI,Roboto,Ubuntu,sans-serif;padding:16px}
      .print-title{font-weight:800;font-size:18px;margin-bottom:8px}
      table{width:100%;border-collapse:collapse;font-size:12px}
      th,td{border:1px solid #ccc;padding:6px 8px;text-align:left}
      thead{background:#f0f0f0}
    </style>
  </head><body>
    <div class="print-title">${title} – erstellt am ${new Date().toLocaleString()}</div>
    <table class="print-table">
      <thead><tr><th>Titel</th><th>Genre</th><th>Jahr</th><th>Länge (Min)</th><th>Archive-Nr.</th></tr></thead>
      <tbody>${rows}</tbody>
    </table>
    <script>window.onload = ()=> window.print()</script>
  </body></html>`;
}
function openPrint(items, title){
  const frame = document.getElementById('printFrame');
  const doc = frame.contentWindow.document;
  doc.open(); doc.write(buildPrintHTML(items, title)); doc.close();
}

// Print buttons
document.getElementById('optPrintAll')?.addEventListener('click', async (e)=>{
  e.preventDefault();
  const items = await DB.getAll();
  openPrint(items, 'DVD-Liste (alle)');
});
document.getElementById('optPrintFav')?.addEventListener('click', async (e)=>{
  e.preventDefault();
  const items = (await DB.getAll()).filter(x=> x.favorite);
  openPrint(items, 'DVD-Liste (Favoriten)');
});


// ---- Persist OMDb API Key in localStorage ----
if (typeof localStorage !== 'undefined'){
  const savedKey = localStorage.getItem('omdbApiKey');
  if (savedKey && typeof omdbKeyInput !== 'undefined' && omdbKeyInput){ omdbKeyInput.value = savedKey; }
  omdbKeyInput?.addEventListener('change', ()=>{
    const k = omdbKeyInput.value.trim();
    if (k){ localStorage.setItem('omdbApiKey', k); }
  });
}
document.getElementById('optResetKey')?.addEventListener('click', (e)=>{
  e.preventDefault();
  if (confirm('Gespeicherten OMDb API-Key wirklich löschen?')){
    localStorage.removeItem('omdbApiKey');
    if (typeof omdbKeyInput !== 'undefined' && omdbKeyInput) omdbKeyInput.value = '';
    alert('API-Key zurückgesetzt.');
  }
});


// Test OMDb API key with a known title
document.getElementById('optTestOmdb')?.addEventListener('click', async (e)=>{
  e.preventDefault();
  const key = (omdbKeyInput?.value||'').trim();
  if (!key){ alert('Kein OMDb API‑Key eingetragen.'); return; }
  try{
    const r = await fetch(`https://www.omdbapi.com/?apikey=${encodeURIComponent(key)}&t=${encodeURIComponent('Goldfinger')}&plot=short&type=movie`);
    const d = await r.json();
    if (d && d.Response === 'True'){
      alert('OMDb OK: „' + d.Title + '“ gefunden.');
    }else{
      alert('OMDb-Fehler: ' + (d?.Error || 'unbekannt'));
    }
  }catch(err){
    alert('Netzwerk-/CORS-Fehler: ' + err.message);
  }
});
