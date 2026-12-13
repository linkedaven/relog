/* Friends, profiles and comparing taste. */
window.Views = window.Views || {};

(() => {
  'use strict';
  const { h, clear } = U;

  function personRow(p, actions) {
    return h('div', { class: 'person' }, h('span', { class: 'avatar', 'aria-hidden': 'true', text: U.initial(p.display) }),
      h('div', { class: 'grow' }, h('a', { href: '#/u/' + p.username, text: p.display }), h('div', { class: 'small muted', text: '@' + p.username })), actions);
  }

  Views.friends = async function (ctx) {
    const root = ctx.root;
    const body = h('div', null, UI.spinner());
    const box = h('input', { type: 'search', placeholder: 'Find people by username', 'aria-label': 'Find people by username', autocomplete: 'off' });
    const found = h('div', { class: 'people' });
    root.append(h('div', { class: 'page-head' }, h('div', null, h('h1', { text: 'Friends' }), h('div', { class: 'sub small', text: 'Compare your taste with people you know.' }))), body);

    async function act(fn) { try { await fn(); await load(); } catch (e) { UI.fail(e); } }
    const request = u => act(async () => { const r = await Api.post('/api/friends/request', { username: u }); UI.toast(r.relation === 'friends' ? 'You are friends now.' : 'Request sent.'); found.textContent = ''; box.value = ''; });

    box.addEventListener('input', U.debounce(async () => {
      clear(found);
      if (box.value.trim().length < 2) return;
      try {
        const r = await Api.get('/api/users', { q: box.value.trim() });
        if (!r.users.length) { found.appendChild(h('p', { class: 'muted small', text: 'No one found.' })); return; }
        r.users.forEach(p => found.appendChild(personRow(p, h('button', { type: 'button', class: 'btn small primary', text: 'Add friend', onclick: () => request(p.username) }))));
      } catch (e) { UI.fail(e); }
    }, 250));

    async function load() {
      let r;
      try { r = await Api.get('/api/friends'); } catch (e) { clear(body).appendChild(UI.note('error', e.message)); return; }
      if (!ctx.current()) return;
      clear(body);
      body.appendChild(h('div', { class: 'card' }, h('h2', { text: 'Add a friend' }), box, found));
      if (r.incoming.length || r.outgoing.length) {
        body.appendChild(h('div', { class: 'card' }, h('h2', { text: 'Requests' }),
          h('div', { class: 'people' },
            r.incoming.map(p => personRow(p, h('span', { class: 'chips' },
              h('button', { type: 'button', class: 'btn small primary', text: 'Accept', onclick: () => act(() => Api.post('/api/friends/accept', { username: p.username })) }),
              h('button', { type: 'button', class: 'btn small', text: 'Decline', onclick: () => act(() => Api.del('/api/friends/' + p.username)) })))),
            r.outgoing.map(p => personRow(p, h('span', { class: 'chips' }, h('span', { class: 'small muted', text: 'Waiting' }),
              h('button', { type: 'button', class: 'btn small', text: 'Cancel', onclick: () => act(() => Api.del('/api/friends/' + p.username)) })))))));
      }
      body.appendChild(h('div', { class: 'card' }, h('h2', { text: 'Your friends (' + r.friends.length + ')' }),
        r.friends.length ? h('div', { class: 'people' }, r.friends.map(p => personRow(p, h('span', { class: 'chips' },
          h('a', { class: 'btn small primary', href: '#/compare/' + p.username, text: 'Compare taste' }),
          h('button', { type: 'button', class: 'btn small danger', text: 'Remove', onclick: async () => {
            if (await UI.confirmBox('Remove ' + p.display + '?', 'You will stop seeing each other’s libraries unless they are public.', 'Remove', true)) act(() => Api.del('/api/friends/' + p.username));
          } })))))
          : h('p', { class: 'muted', text: 'No friends yet. Search for a username above. Your friends can see your library when your visibility is set to friends or public.' })));
    }
    await load();
  };

  Views.profile = async function (ctx) {
    const name = ctx.params[0];
    const out = h('div', null, UI.spinner());
    ctx.root.appendChild(out);
    let r;
    try { r = await Api.get('/api/users/' + encodeURIComponent(name)); } catch (e) { clear(out).appendChild(UI.note('error', e.message)); return; }
    if (!ctx.current()) return;
    clear(out);
    const u = r.user;
    async function act(fn) { try { await fn(); Views.refresh(); } catch (e) { UI.fail(e); } }
    const buttons = h('div', { class: 'chips' });
    if (!App.user) buttons.appendChild(h('a', { class: 'btn primary', href: '#/login', text: 'Sign in' }));
    else if (r.relation === 'self') buttons.appendChild(h('a', { class: 'btn', href: '#/settings', text: 'Edit profile' }));
    else if (r.relation === 'none') buttons.appendChild(h('button', { type: 'button', class: 'btn primary', text: 'Add friend', onclick: () => act(() => Api.post('/api/friends/request', { username: u.username })) }));
    else if (r.relation === 'outgoing') buttons.appendChild(h('button', { type: 'button', class: 'btn', text: 'Cancel request', onclick: () => act(() => Api.del('/api/friends/' + u.username)) }));
    else if (r.relation === 'incoming') buttons.appendChild(h('button', { type: 'button', class: 'btn primary', text: 'Accept request', onclick: () => act(() => Api.post('/api/friends/accept', { username: u.username })) }));
    if (App.user && r.relation !== 'self' && r.visible) buttons.appendChild(h('a', { class: 'btn primary', href: '#/compare/' + u.username, text: 'Compare taste' }));
    if (r.relation === 'friends') buttons.appendChild(h('button', { type: 'button', class: 'btn danger', text: 'Remove friend', onclick: () => act(() => Api.del('/api/friends/' + u.username)) }));

    out.appendChild(h('div', { class: 'page-head' }, h('div', { class: 'person', style: null },
      h('span', { class: 'avatar', 'aria-hidden': 'true', text: U.initial(u.display) }),
      h('div', null, h('h1', { text: u.display }), h('div', { class: 'small muted', text: '@' + u.username + ' · joined ' + U.fmtDate(u.created) + ' · ' + U.plural(r.friends, 'friend') }))), buttons));
    if (u.bio) out.appendChild(h('p', { text: u.bio }));
    if (!r.visible) {
      out.appendChild(UI.empty('This library is ' + (u.visibility === 'private' ? 'private' : 'only for friends'), u.visibility === 'private' ? 'They have chosen not to share it.' : 'Become friends to see what they have watched.'));
      return;
    }
    const sm = r.summary;
    const tile = (v, l) => h('div', { class: 'stat' }, h('div', { class: 'v', text: String(v) }), h('div', { class: 'l', text: l }));
    out.appendChild(h('div', { class: 'tiles' }, tile(sm.titles, 'Titles finished'), tile(U.fmtHours(sm.hours), 'Time watched'), tile(sm.avgRating ? sm.avgRating + ' / 10' : '–', 'Average rating'), tile(sm.total, 'In library')));
    if (sm.genres.length) out.appendChild(h('div', { class: 'chips' }, sm.genres.map(g => h('span', { class: 'chip', text: g.name + ' · ' + g.count }))));
    const row = (title, list) => list.length ? h('section', { class: 'month' }, h('h2', { text: title }), h('div', { class: 'strip' }, list.map(m => UI.miniTile(m, Views.openMini)))) : null;
    out.appendChild(h('div', { style: null }, row('Favourites', r.favourites), row('Recently finished', r.recent)));
    if (!r.favourites.length && !r.recent.length) out.appendChild(UI.empty('Nothing to show yet', 'No finished titles or favourites.'));
  };

  function ring(score) {
    const C = 2 * Math.PI * 60;
    return U.svg('svg', { viewBox: '0 0 150 150', class: 'score-ring', role: 'img', 'aria-label': 'Taste match ' + score + ' percent' },
      U.svg('circle', { cx: 75, cy: 75, r: 60, fill: 'none', stroke: 'var(--panel-2)', 'stroke-width': 12 }),
      U.svg('circle', { cx: 75, cy: 75, r: 60, fill: 'none', stroke: 'var(--green)', 'stroke-width': 12, 'stroke-linecap': 'round', 'stroke-dasharray': (C * score / 100).toFixed(1) + ' ' + C.toFixed(1), transform: 'rotate(-90 75 75)' }),
      U.svg('text', { x: 75, y: 82, 'text-anchor': 'middle' }, score + '%'),
      U.svg('text', { class: 'sub', x: 75, y: 102, 'text-anchor': 'middle' }, 'taste match'));
  }

  Views.compare = async function (ctx) {
    const name = ctx.params[0];
    const out = h('div', null, UI.spinner());
    ctx.root.appendChild(out);
    let r;
    try { r = await Api.get('/api/compare/' + encodeURIComponent(name)); } catch (e) { clear(out).appendChild(UI.note('error', e.message)); out.appendChild(h('a', { class: 'btn', href: '#/friends', text: 'Back to friends' })); return; }
    if (!ctx.current()) return;
    clear(out);
    const o = r.other;
    out.appendChild(h('div', { class: 'page-head' }, h('div', null, h('h1', { text: 'You and ' + o.display }), h('div', { class: 'sub small' }, h('a', { href: '#/u/' + o.username, text: 'View profile' })))));
    out.appendChild(h('div', { class: 'card' }, ring(r.score),
      h('div', { class: 'tiles' }, h('div', { class: 'stat' }, h('div', { class: 'v', text: r.genreMatch + '%' }), h('div', { class: 'l', text: 'Genre overlap' })),
        h('div', { class: 'stat' }, h('div', { class: 'v', text: r.ratingMatch === null ? '–' : r.ratingMatch + '%' }), h('div', { class: 'l', text: r.ratingMatch === null ? 'Rated none in common' : 'Agreement on ' + U.plural(r.ratedBoth, 'shared rating') })),
        h('div', { class: 'stat' }, h('div', { class: 'v', text: String(r.shared.length) }), h('div', { class: 'l', text: 'Titles in common' }))),
      r.commonGenres.length ? h('div', { class: 'chips' }, h('span', { class: 'small muted', text: 'You both like:' }), r.commonGenres.map(g => h('span', { class: 'chip', text: g }))) : null,
      h('p', { class: 'muted small', text: 'The score averages genre overlap and how closely your ratings agree. With fewer than three shared ratings only genres count.' })));
    if (r.shared.length) out.appendChild(h('div', { class: 'card' }, h('h2', { text: 'Titles you both have' }), h('div', { style: null }, h('table', { class: 'cmp-table' },
      h('thead', null, h('tr', null, h('th', { text: 'Title' }), h('th', { class: 'num', text: 'You' }), h('th', { class: 'num', text: o.display.slice(0, 12) }))),
      h('tbody', null, r.shared.map(t => h('tr', null, h('td', { text: t.title + (t.year ? ' (' + t.year + ')' : '') }),
        h('td', { class: 'num', text: t.mine || '–' }), h('td', { class: 'num' + (t.mine && t.theirs && Math.abs(t.mine - t.theirs) >= 3 ? ' gap' : ''), text: t.theirs || '–' }))))))));
    const side = (title, data) => data.count ? h('section', { class: 'month' }, h('h2', null, title, h('span', { class: 'muted small', text: String(data.count) })), h('div', { class: 'strip' }, data.sample.map(m => UI.miniTile(m, Views.openMini)))) : null;
    out.appendChild(h('div', { style: null }, side('Only you have seen', r.onlyMine), side('Only ' + o.display + ' has seen (try these)', r.onlyTheirs)));
  };
})();
