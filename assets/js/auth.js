/*
 * Cyro — accounts, sign in and sign out.
 *
 * Cyro has no server yet, so accounts live in this browser (localStorage), the same
 * place capsules already live. Passwords are never stored: only a random salt and a
 * PBKDF2-SHA256 hash (Web Crypto). Each account gets its own capsule storage.
 *
 * This keeps people's capsules separate on a shared device. It is NOT protection against
 * someone with access to the browser's dev tools. When a backend exists, keep this
 * public API (signUp / signIn / signOut / currentUser) and swap the storage underneath.
 *
 * Exposes window.CyroAuth.
 */
(function () {
  'use strict';

  var USERS_KEY = 'cyro_users';
  var SESSION_KEY = 'cyro_session';
  var ITERATIONS = 150000;
  var MIN_PASSWORD = 8;
  var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  // ── storage helpers ──
  function read(store, key, fallback) {
    try { var v = store.getItem(key); return v ? JSON.parse(v) : fallback; }
    catch (e) { return fallback; }
  }
  function write(store, key, value) {
    try { store.setItem(key, JSON.stringify(value)); }
    catch (e) { throw authError('storage', 'This browser is blocking storage, so we can\'t keep you signed in. Check that cookies and site data are allowed.'); }
  }
  function remove(key) {
    try { localStorage.removeItem(key); } catch (e) {}
    try { sessionStorage.removeItem(key); } catch (e) {}
  }

  function authError(code, message, field) {
    var e = new Error(message);
    e.code = code;
    e.field = field || null;
    return e;
  }

  // ── hashing ──
  function toHex(buf) {
    return Array.prototype.map.call(new Uint8Array(buf), function (b) {
      return ('0' + b.toString(16)).slice(-2);
    }).join('');
  }
  function fromHex(hex) {
    var out = new Uint8Array(hex.length / 2);
    for (var i = 0; i < out.length; i++) out[i] = parseInt(hex.substr(i * 2, 2), 16);
    return out;
  }
  function randomHex(bytes) {
    return toHex(crypto.getRandomValues(new Uint8Array(bytes)));
  }
  function hashPassword(password, saltHex) {
    if (!(window.crypto && crypto.subtle)) {
      return Promise.reject(authError('insecure', 'Sign-in needs a secure connection. Open Cyro over https (or localhost).'));
    }
    return crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits'])
      .then(function (key) {
        return crypto.subtle.deriveBits(
          { name: 'PBKDF2', salt: fromHex(saltHex), iterations: ITERATIONS, hash: 'SHA-256' },
          key, 256);
      })
      .then(toHex);
  }
  // Compare without stopping at the first difference.
  function sameHash(a, b) {
    if (a.length !== b.length) return false;
    var diff = 0;
    for (var i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
    return diff === 0;
  }

  // ── users and sessions ──
  function users() { return read(localStorage, USERS_KEY, []); }
  function normaliseEmail(email) { return String(email || '').trim().toLowerCase(); }
  function publicUser(u) {
    return u ? { id: u.id, name: u.name, email: u.email, createdAt: u.createdAt } : null;
  }
  function session() {
    return read(sessionStorage, SESSION_KEY, null) || read(localStorage, SESSION_KEY, null);
  }
  // remember = true keeps you signed in after the browser closes; false lasts for this tab session.
  function startSession(user, remember) {
    remove(SESSION_KEY);
    write(remember ? localStorage : sessionStorage, SESSION_KEY, {
      userId: user.id,
      signedInAt: new Date().toISOString()
    });
  }

  // ── public API ──
  function signUp(opts) {
    var name = String(opts.name || '').trim().replace(/\s+/g, ' ');
    var email = normaliseEmail(opts.email);
    var password = String(opts.password || '');
    if (!name) return Promise.reject(authError('name', 'Tell us what to call you.', 'name'));
    if (!EMAIL_RE.test(email)) return Promise.reject(authError('email', 'Enter a valid email address.', 'email'));
    if (password.length < MIN_PASSWORD) return Promise.reject(authError('password', 'Use at least ' + MIN_PASSWORD + ' characters.', 'password'));
    if (users().some(function (u) { return u.email === email; })) {
      return Promise.reject(authError('exists', 'There\'s already an account with this email on this device. Sign in instead.', 'email'));
    }
    var salt = randomHex(16);
    return hashPassword(password, salt).then(function (hash) {
      var list = users(); // re-read in case another tab added someone meanwhile
      if (list.some(function (u) { return u.email === email; })) {
        throw authError('exists', 'There\'s already an account with this email on this device. Sign in instead.', 'email');
      }
      var user = {
        id: 'u_' + Date.now().toString(36) + randomHex(4),
        name: name.slice(0, 60),
        email: email,
        salt: salt,
        hash: hash,
        createdAt: new Date().toISOString()
      };
      list.push(user);
      write(localStorage, USERS_KEY, list);
      startSession(user, opts.remember !== false);
      return publicUser(user);
    });
  }

  function signIn(opts) {
    var email = normaliseEmail(opts.email);
    var password = String(opts.password || '');
    if (!EMAIL_RE.test(email)) return Promise.reject(authError('email', 'Enter a valid email address.', 'email'));
    if (!password) return Promise.reject(authError('password', 'Enter your password.', 'password'));
    var user = users().find(function (u) { return u.email === email; });
    // Hash even when there's no such account, so both failures look and take the same.
    return hashPassword(password, user ? user.salt : '00000000000000000000000000000000').then(function (hash) {
      if (!user || !sameHash(hash, user.hash)) {
        throw authError('invalid', 'That email and password don\'t match.', 'password');
      }
      startSession(user, opts.remember !== false);
      return publicUser(user);
    });
  }

  function signOut() { remove(SESSION_KEY); }

  function currentUser() {
    var s = session();
    if (!s) return null;
    var user = users().find(function (u) { return u.id === s.userId; });
    if (!user) { signOut(); return null; }
    return publicUser(user);
  }

  // Storage key scoped to the signed-in account, e.g. key('capsules') -> "cyro_capsules:u_ab12".
  function key(name) {
    var user = currentUser();
    return 'cyro_' + name + (user ? ':' + user.id : '');
  }

  function initials(user) {
    var parts = String((user && user.name) || '?').trim().split(/\s+/);
    return ((parts[0] || '?')[0] + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
  }

  // Only allow redirects to a page on this site (e.g. "cyro-app.html"), never to another origin.
  function safeNext(next, fallback) {
    return next && /^[\w-]+\.html(#[\w-]*)?$/.test(next) ? next : (fallback || 'cyro-app.html');
  }

  // Use at the top of a page that needs an account. Returns false (and redirects) when signed out.
  function requireAuth() {
    if (currentUser()) return true;
    var here = location.pathname.split('/').pop() || 'cyro-app.html';
    location.replace('signin.html?next=' + encodeURIComponent(safeNext(here)));
    return false;
  }

  // Call fn when this browser signs out (or switches account) in another tab.
  function onSessionChange(fn) {
    var startId = (currentUser() || {}).id || null;
    window.addEventListener('storage', function (e) {
      if (e.key !== SESSION_KEY && e.key !== USERS_KEY && e.key !== null) return;
      var now = (currentUser() || {}).id || null;
      if (now !== startId) fn(now);
    });
  }

  window.CyroAuth = {
    signUp: signUp,
    signIn: signIn,
    signOut: signOut,
    currentUser: currentUser,
    hasAccounts: function () { return users().length > 0; },
    key: key,
    initials: initials,
    safeNext: safeNext,
    requireAuth: requireAuth,
    onSessionChange: onSessionChange,
    MIN_PASSWORD: MIN_PASSWORD
  };
})();
