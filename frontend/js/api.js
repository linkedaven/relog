/* Talks to the Go server. Every call returns the decoded JSON or throws an Error with a message for the user. */
window.Api = (() => {
  'use strict';

  const offlineListeners = [];
  let offline = false;
  let onUnauthorized = () => {};

  function setOffline(v) {
    if (v !== offline) { offline = v; offlineListeners.forEach(fn => fn(v)); }
  }

  async function call(method, path, body, raw) {
    const headers = { 'X-Requested-With': 'watchlog' };
    const init = { method: method, headers: headers, credentials: 'same-origin' };
    if (body !== undefined) {
      if (typeof body === 'string') { init.body = body; headers['Content-Type'] = 'text/plain'; }
      else { init.body = JSON.stringify(body); headers['Content-Type'] = 'application/json'; }
    }
    let res;
    try {
      res = await fetch(path, init);
    } catch (e) {
      setOffline(true);
      const err = new Error(method === 'GET' ? 'The server cannot be reached. Check that Watchlog is running and that you are online.' : 'You are offline, so this change was not saved.');
      err.offline = true;
      throw err;
    }
    setOffline(res.headers.get('X-Offline-Cache') === '1');
    if (raw) return res;
    let data = null;
    try { data = await res.json(); } catch (e) { /* not JSON */ }
    if (!res.ok) {
      const err = new Error((data && data.error) || 'Something went wrong (' + res.status + ').');
      err.status = res.status;
      err.data = data;
      if (res.status === 401 && path.indexOf('/api/auth/') !== 0) onUnauthorized();
      throw err;
    }
    return data;
  }

  const q = obj => {
    const p = new URLSearchParams();
    Object.keys(obj).forEach(k => { if (obj[k] !== undefined && obj[k] !== null && obj[k] !== '') p.set(k, obj[k]); });
    const s = p.toString();
    return s ? '?' + s : '';
  };

  return {
    get: (path, params) => call('GET', path + (params ? q(params) : '')),
    post: (path, body) => call('POST', path, body === undefined ? {} : body),
    patch: (path, body) => call('PATCH', path, body),
    del: (path, body) => call('DELETE', path, body),
    text: (path, body) => call('POST', path, body),
    onOffline: fn => offlineListeners.push(fn),
    isOffline: () => offline,
    setUnauthorized: fn => { onUnauthorized = fn; },
  };
})();
