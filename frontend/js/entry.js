/* The details dialog: everything the sites say about a title, and your own record of it. */
window.Detail = (() => {
  'use strict';
  const { h, clear, KIND, STATUS, STATUS_ORDER } = U;

  function open(opts) {
    let title = opts.title;
    let entry = opts.entry || null;
    let stale = false;
    const root = h('div');
    let changed = false;
    UI.openModal(root, () => { if (changed && opts.onChange) opts.onChange(); });

    async function start() {
      if (!title.detailed && title.key.indexOf('manual:') !== 0) {
        clear(root).appendChild(h('div', null, UI.closeButton(), UI.spinner()));
        try {
          const r = await Api.get('/api/title', { key: title.key });
          title = r.title; entry = r.entry; stale = r.stale;
        } catch (e) { UI.closeModal(); UI.fail(e); return; }
      }
      paint();
    }

    function paint() {
      const t = title;
      const f = entry ? {
        status: entry.status, rating: entry.rating, startedOn: entry.startedOn || '', finishedOn: entry.finishedOn || '',
        progress: entry.progress, season: entry.season, rewatches: entry.rewatches, favourite: entry.favourite,
        tags: entry.tags.slice(), notes: entry.notes || '',
      } : { status: 'completed', rating: 0, startedOn: '', finishedOn: U.today(), progress: 0, season: 0, rewatches: 0, favourite: false, tags: [], notes: '' };

      // ---- hero
      const hero = h('div', { class: 'hero' });
      if (t.backdrop) { const b = h('div', { class: 'backdrop' }); b.style.backgroundImage = 'url("' + t.backdrop.replace(/"/g, '%22') + '")'; hero.appendChild(b); }
      const sourceName = t.source === 'anilist' ? 'AniList' : t.source === 'tmdb' ? 'TMDB' : '';
      const chips = h('div', { class: 'chips' },
        h('span', { class: 'chip', text: KIND[t.kind] + (t.format && t.format !== 'TV' ? ' · ' + t.format : '') }),
        t.year ? h('span', { class: 'chip', text: String(t.year) }) : null,
        t.runtime ? h('span', { class: 'chip', text: U.fmtRuntime(t.runtime) + (t.kind !== 'movie' ? ' per episode' : '') }) : null,
        t.kind !== 'movie' && t.episodes ? h('span', { class: 'chip', text: U.plural(t.episodes, 'episode') }) : null,
        t.seasons ? h('span', { class: 'chip', text: U.plural(t.seasons, 'season') }) : null,
        t.status ? h('span', { class: 'chip', text: t.status }) : null,
        t.rating ? h('span', { class: 'chip', title: 'Rating on ' + sourceName, text: '★ ' + t.rating + ' ' + sourceName }) : null);
      hero.appendChild(h('div', { class: 'hero-inner' },
        UI.poster(t),
        h('div', null, h('h2', { text: t.title }), t.original ? h('div', { class: 'orig', text: t.original }) : null, chips,
          t.tagline ? h('p', { class: 'tagline', text: t.tagline }) : null,
          t.genres && t.genres.length ? h('div', { class: 'chips' }, t.genres.map(g => h('span', { class: 'chip', text: g }))) : null)));

      // ---- left column: official information
      const facts = [];
      const fact = (k, v) => { if (v) facts.push(h('dt', { text: k }), h('dd', { text: v })); };
      fact('Released', U.fmtDate(t.released) || t.released);
      fact(t.kind === 'movie' ? 'Studio' : t.source === 'anilist' ? '' : 'Network', t.source === 'anilist' ? '' : t.network);
      fact(t.makersLabel || 'Made by', (t.makers || []).join(', '));
      fact(t.castLabel || 'Cast', (t.cast || []).join(', '));
      if (t.franchiseName) fact('Collection', t.franchiseName);
      const links = [];
      if (t.homepage) links.push(h('a', { href: t.homepage, target: '_blank', rel: 'noopener noreferrer', text: 'Official website' }));
      if (t.sourceUrl) links.push(h('a', { href: t.sourceUrl, target: '_blank', rel: 'noopener noreferrer', text: 'View on ' + sourceName }));
      const watchBox = h('div', { class: 'muted small', text: 'Looking up where to watch…' });
      const similarBox = h('div');
      const left = h('div', null,
        stale ? UI.note('warn', 'The site could not be reached, so this is the copy saved earlier.') : null,
        h('section', null, h('h3', { text: 'Synopsis' }), h('p', { text: t.synopsis || 'No synopsis is available.' })),
        facts.length ? h('section', null, h('h3', { text: 'Details' }), h('dl', { class: 'facts' }, facts)) : null,
        links.length ? h('section', null, h('h3', { text: 'Links' }), h('div', { class: 'chips' }, links.map(a => h('span', null, a)))) : null,
        t.source !== 'manual' ? h('section', null, h('h3', { text: 'Where to watch' }), watchBox) : null,
        t.source !== 'manual' ? h('section', null, h('h3', { text: 'Similar titles' }), similarBox,
          h('button', { type: 'button', class: 'btn small', text: 'Show similar titles', onclick: ev => loadSimilar(ev.currentTarget, similarBox) })) : null);

      // ---- right column: your record
      const statusSel = h('select', { id: 'd-status', 'aria-label': 'List' }, STATUS_ORDER.map(s => h('option', { value: s, selected: s === f.status, text: STATUS[s] })));
      const started = h('input', { type: 'date', id: 'd-start', value: f.startedOn, max: U.today() });
      const finished = h('input', { type: 'date', id: 'd-fin', value: f.finishedOn, max: U.today() });
      statusSel.addEventListener('change', () => {
        f.status = statusSel.value;
        if (f.status === 'completed' && !finished.value) { finished.value = U.today(); }
        if (f.status === 'watching' && !started.value) { started.value = U.today(); }
        syncProgress();
      });
      const rating = UI.ratingPicker(f.rating, v => { f.rating = v; });
      const maxEp = t.episodes > 0 ? t.episodes : null;
      const prog = UI.stepper(f.progress, 0, maxEp, v => { f.progress = v; }, 'episode');
      const season = h('input', { type: 'number', id: 'd-season', min: 0, max: 500, value: f.season || '', style: null, 'aria-label': 'Season you are on' });
      season.addEventListener('input', () => { f.season = Number(season.value) || 0; });
      const rew = UI.stepper(f.rewatches, 0, 999, v => { f.rewatches = v; }, 'rewatch');
      function syncProgress() {
        if (f.status === 'completed' && maxEp) { f.progress = maxEp; prog.set(maxEp); }
        progressRow.hidden = t.kind === 'movie';
        finishedRow.hidden = f.status === 'planned';
      }
      const fav = h('input', { type: 'checkbox', id: 'd-fav', checked: f.favourite });
      fav.addEventListener('change', () => { f.favourite = fav.checked; });

      const tagInput = h('input', { type: 'text', id: 'd-tags', placeholder: 'Add a tag and press Enter', maxlength: 30, 'aria-label': 'Add a tag' });
      const tagList = h('div', { class: 'tagbox' });
      function paintTags() {
        clear(tagList);
        f.tags.forEach((tg, i) => tagList.appendChild(h('span', { class: 'chip' }, tg,
          h('button', { type: 'button', 'aria-label': 'Remove tag ' + tg, onclick: () => { f.tags.splice(i, 1); paintTags(); }, text: '×' }))));
        tagList.appendChild(tagInput);
      }
      function addTag() {
        const v = tagInput.value.replace(/,/g, '').trim().toLowerCase();
        if (v && f.tags.indexOf(v) < 0 && f.tags.length < 20) f.tags.push(v);
        tagInput.value = '';
        paintTags();
      }
      tagInput.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); addTag(); } });
      tagInput.addEventListener('blur', () => { if (tagInput.value.trim()) addTag(); });
      paintTags();

      const notes = h('textarea', { id: 'd-notes', maxlength: 5000, placeholder: 'Your thoughts, where you stopped, who recommended it…', value: f.notes });
      notes.addEventListener('input', () => { f.notes = notes.value; });

      const progressRow = h('div', { class: 'line' },
        h('div', null, h('div', { class: 'small muted', text: 'Episodes watched' + (maxEp ? ' (of ' + maxEp + ')' : '') }), prog),
        t.kind === 'series' ? h('label', { class: 'field', for: 'd-season' }, 'Season', season) : null);
      const finishedRow = h('div', { class: 'line' }, h('label', { class: 'field', for: 'd-fin' }, 'Finished on', finished));

      const saveBtn = h('button', { type: 'button', class: 'btn primary', text: entry ? 'Save changes' : 'Add to library' });
      saveBtn.addEventListener('click', async () => {
        if (tagInput.value.trim()) addTag();
        const body = {
          status: statusSel.value, rating: f.rating, startedOn: started.value, finishedOn: statusSel.value === 'planned' ? '' : finished.value,
          notes: f.notes, tags: f.tags, favourite: f.favourite, rewatches: f.rewatches, progress: f.progress, season: f.season,
        };
        saveBtn.disabled = true;
        try {
          if (entry) {
            const r = await Api.patch('/api/library/' + entry.id, body);
            entry = r.entry;
            UI.toast('Saved.');
          } else {
            if (t.source === 'manual') body.manual = { kind: t.kind, title: t.title }; else body.key = t.key;
            const r = await Api.post('/api/library', body);
            entry = r.entry;
            UI.toast('Added to your library.');
          }
          changed = true;
          paint();
        } catch (e) {
          if (e.status === 409 && e.data && e.data.existing) { entry = e.data.existing; changed = true; UI.toast(e.message, 'warn'); paint(); }
          else { UI.fail(e); saveBtn.disabled = false; }
        }
      });
      const buttons = h('div', { class: 'actions' }, saveBtn);
      if (entry) {
        if (entry.key.indexOf('manual:') !== 0) {
          buttons.appendChild(h('button', { type: 'button', class: 'btn', text: 'Refresh info', title: 'Fetch the details from the site again',
            onclick: async ev => {
              ev.currentTarget.disabled = true;
              try { const r = await Api.post('/api/library/' + entry.id + '/refresh'); entry = r.entry; title = r.entry.title; changed = true; UI.toast('Details updated.'); paint(); }
              catch (e) { UI.fail(e); ev.currentTarget.disabled = false; }
            } }));
        }
        buttons.appendChild(h('span', { class: 'spacer' }));
        buttons.appendChild(h('button', { type: 'button', class: 'btn danger', text: 'Remove',
          onclick: async () => {
            if (!await UI.confirmBox('Remove from your library?', '"' + t.title + '" and your rating and notes will be deleted.', 'Remove', true)) return;
            try { await Api.del('/api/library/' + entry.id); changed = true; UI.closeModal(); UI.toast('Removed.'); } catch (e) { UI.fail(e); }
          } }));
      }

      const mine = h('div', { class: 'mine' },
        h('h3', { text: entry ? 'In your library' : 'Add to your library' }),
        h('div', { class: 'line' }, h('label', { class: 'field', for: 'd-status' }, 'List', statusSel),
          h('label', { class: 'check' }, fav, '♥ Favourite')),
        h('div', { class: 'line' }, h('div', null, h('div', { class: 'small muted', text: 'Your rating' }), rating)),
        h('div', { class: 'line' }, h('label', { class: 'field', for: 'd-start' }, 'Started on', started)),
        finishedRow, progressRow,
        h('div', { class: 'line' }, h('div', null, h('div', { class: 'small muted', text: 'Times watched again' }), rew)),
        h('div', { class: 'line' }, h('div', { style: null }, h('div', { class: 'small muted', text: 'Tags' }), tagList)),
        h('label', { class: 'field', for: 'd-notes' }, 'Notes', notes),
        buttons);
      syncProgress();

      clear(root).appendChild(h('div', null, UI.closeButton(), hero, h('div', { class: 'body' }, left, mine)));
      if (t.source !== 'manual') loadWatch(watchBox);
    }

    async function loadWatch(box) {
      try {
        const w = await Api.get('/api/title/watch', { key: title.key });
        clear(box);
        box.className = '';
        const group = (label, list) => list.length ? h('div', { class: 'watch-group' }, h('b', { text: label }),
          list.map(o => o.url ? h('a', { class: 'chip btnlike', href: o.url, target: '_blank', rel: 'noopener noreferrer', text: o.name }) : h('span', { class: 'chip', text: o.name })).reduce((acc, x) => acc.concat([x, ' ']), [])) : null;
        const any = w.stream.length + w.rent.length + w.buy.length;
        if (!any) box.appendChild(h('p', { class: 'muted small', text: title.source === 'tmdb' ? 'Not listed for ' + w.country + '. Change your country in Settings.' : 'No streaming links are listed.' }));
        else [group('Stream', w.stream), group('Rent', w.rent), group('Buy', w.buy)].forEach(g => { if (g) box.appendChild(g); });
        if (any && title.source === 'tmdb') box.appendChild(h('p', { class: 'muted small', text: w.credit + ' (' + w.country + ')' }));
        if (w.link) box.appendChild(h('a', { class: 'small', href: w.link, target: '_blank', rel: 'noopener noreferrer', text: 'More options' }));
      } catch (e) { box.textContent = 'Where to watch could not be loaded: ' + e.message; }
    }

    async function loadSimilar(btn, box) {
      btn.disabled = true;
      box.appendChild(UI.spinner());
      try {
        const r = await Api.get('/api/title/similar', { key: title.key });
        clear(box);
        btn.remove();
        if (!r.results.length) { box.appendChild(h('p', { class: 'muted small', text: 'No similar titles were found.' })); return; }
        box.appendChild(h('div', { class: 'similar' }, r.results.map(s => UI.titleTile(s, { inLibrary: !!r.library[s.key], onOpen: st => open({ title: st, entry: null, onChange: opts.onChange }) }))));
      } catch (e) { clear(box); btn.disabled = false; UI.fail(e); }
    }

    start();
  }

  return { open };
})();
