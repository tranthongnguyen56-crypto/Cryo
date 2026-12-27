/*
 * Cyro payments — catalog, what each account owns, and a TEST-MODE checkout.
 * Needs assets/js/auth.js. Exposes window.CyroPay.
 *
 * Two test modes (choose in PAY_CONFIG below):
 *   'demo'          Built-in checkout dialog. Accepts only Stripe's published test card numbers,
 *                   never stores or sends card details. Works with no account anywhere.
 *   'stripe-links'  Sends people to Stripe Payment Links you create in Stripe *test mode*.
 *                   Set each link's "after payment" redirect to
 *                   pricing.html?checkout=success&product=<product id>
 *
 * Purchases are recorded in this browser, per account. That is fine for testing but NOT for
 * real money: anyone can edit local storage, and the success redirect can be faked. Going live
 * needs a server that confirms each payment with a Stripe webhook and stores entitlements.
 *
 * Promise to customers, enforced here: what someone already sealed never depends on paying.
 * Ending Plus only limits sealing new Plus capsules.
 */
(function () {
  'use strict';

  var PAY_CONFIG = {
    mode: 'demo',          // 'demo' | 'stripe-links'
    currency: 'USD',
    stripeLinks: {
      // plus_monthly: 'https://buy.stripe.com/test_XXXX',
    }
  };

  var PLUS_DISCOUNT = 0.25; // Plus members: 25% off animations and themes
  var FREE_ACTIVE_CAPSULES = 3;
  var FREE_PHOTOS = 1;

  // Prices in cents.
  var CATALOG = {
    plus_monthly:   { name: 'Cyro Plus — monthly', kind: 'plus', price: 299, interval: 'month' },
    plus_yearly:    { name: 'Cyro Plus — yearly', kind: 'plus', price: 2499, interval: 'year' },
    capsule_single: { name: 'Single capsule', kind: 'credit', price: 499,
                      blurb: 'Plus features for one capsule. Pay once, no subscription.' },
    anim_bloom:     { name: 'Bloom', kind: 'animation', price: 199, icon: '🌸',
                      blurb: 'The capsule bursts into petals, flowers unfold across the screen and light pours through. Made for weddings and anniversaries.' },
    anim_aurora:    { name: 'Aurora', kind: 'animation', price: 299, icon: '🌌',
                      blurb: 'A starry night over the mountains. The capsule\'s light rises into rippling northern lights, with shooting stars.' },
    anim_fireworks: { name: 'Fireworks', kind: 'animation', price: 299, icon: '🎆',
                      blurb: 'Rockets launch from the capsule into bursts, rings, golden willows, crackling glitter and a heart, ending in a finale.' },
    anim_bundle:    { name: 'All opening animations', kind: 'bundle', price: 599, icon: '✨',
                      grants: ['anim_bloom', 'anim_aurora', 'anim_fireworks'],
                      blurb: 'Bloom, Aurora and Fireworks. Save $1.98.' },
    theme_dawn:     { name: 'Dawn', kind: 'theme', price: 99, icon: '🌅',
                      blurb: 'A warm, peachy morning look for the app.' },
    theme_midnight: { name: 'Midnight', kind: 'theme', price: 199, icon: '🌙',
                      blurb: 'A deep night-sky look, easy on the eyes.' }
  };
  // Free items everyone owns.
  var FREE_ITEMS = ['anim_frost', 'theme_frost'];

  // Stripe's documented test cards. Anything else is refused in demo mode.
  var TEST_CARDS = {
    '4242424242424242': 'ok',  '5555555555554444': 'ok', '378282246310005': 'ok',
    '4000000000000002': 'declined',
    '4000000000009995': 'insufficient_funds',
    '4000000000000069': 'expired_card',
    '4000000000000127': 'incorrect_cvc'
  };
  var DECLINE_MESSAGES = {
    declined: 'Your card was declined.',
    insufficient_funds: 'Your card has insufficient funds.',
    expired_card: 'Your card has expired.',
    incorrect_cvc: 'Your card\'s security code is incorrect.'
  };

  // ── state per account ──
  function user() { return window.CyroAuth && CyroAuth.currentUser(); }
  function storeKey() { return CyroAuth.key('purchases'); }
  function blank() { return { plus: null, credits: 0, owned: [], history: [] }; }
  function state() {
    if (!user()) return blank();
    try { return Object.assign(blank(), JSON.parse(localStorage.getItem(storeKey()) || '{}')); }
    catch (e) { return blank(); }
  }
  function save(s) { localStorage.setItem(storeKey(), JSON.stringify(s)); notify(); }
  function notify() { try { window.dispatchEvent(new CustomEvent('cyro-purchases')); } catch (e) {} }

  function isPlus() {
    var p = state().plus;
    return !!(p && new Date(p.currentPeriodEnd) > new Date());
  }
  function owns(id) { return FREE_ITEMS.indexOf(id) > -1 || state().owned.indexOf(id) > -1; }

  function priceFor(id) {
    var item = CATALOG[id]; if (!item) return 0;
    var cosmetic = item.kind === 'animation' || item.kind === 'theme' || item.kind === 'bundle';
    return cosmetic && isPlus() ? Math.round(item.price * (1 - PLUS_DISCOUNT)) : item.price;
  }
  function format(cents) {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency: PAY_CONFIG.currency }).format(cents / 100);
  }
  function addPeriod(date, interval) {
    var d = new Date(date);
    if (interval === 'year') d.setFullYear(d.getFullYear() + 1); else d.setMonth(d.getMonth() + 1);
    return d.toISOString();
  }

  // Record a completed (test) payment and grant what it buys.
  function grant(id, receipt) {
    var item = CATALOG[id]; if (!item) throw new Error('Unknown product ' + id);
    var s = state();
    var now = new Date().toISOString();
    if (item.kind === 'plus') {
      s.plus = { plan: id, interval: item.interval, startedAt: now, currentPeriodEnd: addPeriod(now, item.interval), cancelAtPeriodEnd: false };
    } else if (item.kind === 'credit') {
      s.credits = (s.credits || 0) + 1;
    } else {
      (item.grants || [id]).forEach(function (g) { if (s.owned.indexOf(g) < 0) s.owned.push(g); });
    }
    // Buying a look switches to it: a theme becomes the app theme, an animation the default opening.
    try {
      if (item.kind === 'theme') localStorage.setItem(CyroAuth.key('theme'), id.replace(/^theme_/, ''));
      if (item.kind === 'animation') localStorage.setItem(CyroAuth.key('animation'), id.replace(/^anim_/, ''));
    } catch (e) {}
    s.history.unshift(Object.assign({ product: id, name: item.name, at: now, test: true }, receipt));
    save(s);
    return s;
  }

  function useCredit() {
    var s = state();
    if (!(s.credits > 0)) return false;
    s.credits -= 1; save(s); return true;
  }
  function cancelPlus() { var s = state(); if (s.plus) { s.plus.cancelAtPeriodEnd = true; save(s); } }
  function resumePlus() { var s = state(); if (s.plus) { s.plus.cancelAtPeriodEnd = false; save(s); } }
  // Test helper: pretend the paid period has run out.
  function endPlusNow() { var s = state(); if (s.plus) { s.plus.currentPeriodEnd = new Date(Date.now() - 1000).toISOString(); s.plus.cancelAtPeriodEnd = true; save(s); } }
  function resetTestPurchases() { if (user()) { localStorage.removeItem(storeKey()); notify(); } }

  // ── checkout ──
  function checkout(id) {
    var item = CATALOG[id];
    if (!item) return Promise.reject(new Error('Unknown product'));
    if (!user()) {
      location.href = 'signin.html?next=' + encodeURIComponent(CyroAuth.safeNext(location.pathname.split('/').pop(), 'pricing.html'));
      return Promise.reject(Object.assign(new Error('Sign in first'), { code: 'signed-out' }));
    }
    if (item.kind === 'plus' && isPlus()) return Promise.reject(Object.assign(new Error('You already have Plus.'), { code: 'owned' }));
    if (item.kind === 'bundle' && item.grants.some(owns)) {
      return Promise.reject(Object.assign(new Error('You already own part of this bundle. Buy the rest one by one.'), { code: 'owned' }));
    }
    if (item.kind !== 'plus' && item.kind !== 'credit' && (item.grants || [id]).every(owns)) {
      return Promise.reject(Object.assign(new Error('You already own this.'), { code: 'owned' }));
    }
    if (PAY_CONFIG.mode === 'stripe-links' && PAY_CONFIG.stripeLinks[id]) {
      var url = new URL(PAY_CONFIG.stripeLinks[id]);
      url.searchParams.set('prefilled_email', user().email);
      url.searchParams.set('client_reference_id', user().id);
      location.href = url.toString();
      return new Promise(function () {}); // leaving the page
    }
    return openDemoCheckout(id);
  }

  // Stripe Payment Link came back to pricing.html?checkout=success&product=…
  function handleReturn() {
    var p = new URLSearchParams(location.search);
    if (p.get('checkout') !== 'success' || !CATALOG[p.get('product')] || !user()) return null;
    var id = p.get('product');
    grant(id, { id: 'stripe_test_' + (p.get('session_id') || Date.now()), amount: priceFor(id), provider: 'stripe-test' });
    history.replaceState(null, '', location.pathname);
    return id;
  }

  // ── demo checkout dialog (test cards only) ──
  function luhn(num) {
    var sum = 0, dbl = false;
    for (var i = num.length - 1; i >= 0; i--) {
      var d = +num[i]; if (dbl) { d *= 2; if (d > 9) d -= 9; } sum += d; dbl = !dbl;
    }
    return sum % 10 === 0;
  }
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }

  function openDemoCheckout(id) {
    return new Promise(function (resolve, reject) {
      var item = CATALOG[id], amount = priceFor(id);
      var label = format(amount) + (item.interval ? ' / ' + item.interval : '');
      var prev = document.activeElement;

      var back = el('div', 'co-backdrop');
      var box = el('div', 'co-dialog');
      box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-labelledby', 'co-title');
      box.innerHTML =
        '<div class="co-test">TEST MODE · no real money moves</div>' +
        '<button type="button" class="co-x" aria-label="Close">✕</button>' +
        '<div class="co-head"><div class="co-brand"><span class="co-dot"></span>Cyro</div>' +
        '<h2 id="co-title"></h2><div class="co-price"></div><div class="co-sub"></div></div>' +
        '<form class="co-form" novalidate>' +
          '<label>Email<input name="email" type="email" autocomplete="off" readonly></label>' +
          '<label>Card number<input name="card" inputmode="numeric" autocomplete="off" placeholder="4242 4242 4242 4242"></label>' +
          '<div class="co-row"><label>Expiry<input name="exp" inputmode="numeric" autocomplete="off" placeholder="MM / YY"></label>' +
          '<label>CVC<input name="cvc" inputmode="numeric" autocomplete="off" placeholder="123"></label></div>' +
          '<div class="co-err" role="alert"></div>' +
          '<button type="submit" class="co-pay"></button>' +
          '<p class="co-help">Use test card <b>4242 4242 4242 4242</b>, any future date and any CVC. ' +
          '<b>4000 0000 0000 0002</b> tests a decline. Real cards are refused.</p>' +
        '</form>' +
        '<div class="co-done" hidden><div class="co-check">✓</div><h3>Payment complete</h3><p class="co-done-sub"></p>' +
        '<button type="button" class="co-pay co-close">Done</button></div>';
      back.appendChild(box);
      document.body.appendChild(back);
      document.body.style.overflow = 'hidden';

      box.querySelector('#co-title').textContent = item.name;
      box.querySelector('.co-price').textContent = label;
      var sub = item.kind === 'plus' ? 'Renews every ' + item.interval + ' until you cancel. Your sealed capsules always open, whether you stay or not.'
        : item.blurb || '';
      if (amount !== item.price) sub = 'Plus member price (was ' + format(item.price) + '). ' + sub;
      box.querySelector('.co-sub').textContent = sub;
      var form = box.querySelector('form');
      form.email.value = user().email;
      box.querySelector('.co-pay').textContent = item.kind === 'plus' ? 'Subscribe · ' + label : 'Pay ' + format(amount);
      setTimeout(function () { form.card.focus(); }, 30);

      var done = false, result = null;
      function close() {
        back.remove(); document.body.style.overflow = '';
        document.removeEventListener('keydown', onKey);
        if (prev && prev.focus) prev.focus();
        if (result) resolve(result); else reject(Object.assign(new Error('Checkout closed'), { code: 'cancelled' }));
      }
      function onKey(e) {
        if (e.key === 'Escape' && !done) close();
        if (e.key === 'Tab') { // keep focus inside the dialog
          var f = box.querySelectorAll('button:not([hidden]),input:not([readonly])'), list = Array.prototype.filter.call(f, function (x) { return x.offsetParent; });
          if (!list.length) return;
          if (e.shiftKey && document.activeElement === list[0]) { e.preventDefault(); list[list.length - 1].focus(); }
          else if (!e.shiftKey && document.activeElement === list[list.length - 1]) { e.preventDefault(); list[0].focus(); }
        }
      }
      document.addEventListener('keydown', onKey);
      box.querySelector('.co-x').addEventListener('click', close);
      back.addEventListener('click', function (e) { if (e.target === back && !done) close(); });
      box.querySelector('.co-close').addEventListener('click', close);

      form.card.addEventListener('input', function () {
        var d = this.value.replace(/\D/g, '').slice(0, 16);
        this.value = d.replace(/(.{4})/g, '$1 ').trim();
      });
      form.exp.addEventListener('input', function () {
        var d = this.value.replace(/\D/g, '').slice(0, 4);
        this.value = d.length > 2 ? d.slice(0, 2) + ' / ' + d.slice(2) : d;
      });
      form.cvc.addEventListener('input', function () { this.value = this.value.replace(/\D/g, '').slice(0, 4); });

      var err = box.querySelector('.co-err'), pay = box.querySelector('.co-pay');
      form.addEventListener('submit', function (e) {
        e.preventDefault(); if (done) return;
        err.textContent = '';
        var card = form.card.value.replace(/\D/g, '');
        var exp = form.exp.value.replace(/\D/g, '');
        var mm = +exp.slice(0, 2), yy = +exp.slice(2, 4);
        if (card.length < 15 || !luhn(card)) { err.textContent = 'Your card number is incomplete.'; form.card.focus(); return; }
        if (!TEST_CARDS[card]) {
          err.textContent = 'Test mode only accepts Stripe test cards. Try 4242 4242 4242 4242.';
          form.card.value = ''; form.card.focus(); return;
        }
        var now = new Date(), expEnd = new Date(2000 + yy, mm, 1);
        if (exp.length !== 4 || mm < 1 || mm > 12 || expEnd <= now) { err.textContent = 'Your card\'s expiration date is invalid.'; form.exp.focus(); return; }
        if (form.cvc.value.length < 3) { err.textContent = 'Your card\'s security code is incomplete.'; form.cvc.focus(); return; }
        var outcome = TEST_CARDS[card];
        pay.disabled = true; pay.textContent = 'Processing…';
        setTimeout(function () {
          // Card details are discarded either way; only the outcome is kept.
          form.card.value = ''; form.exp.value = ''; form.cvc.value = '';
          if (outcome !== 'ok') {
            pay.disabled = false; pay.textContent = item.kind === 'plus' ? 'Subscribe · ' + label : 'Pay ' + format(amount);
            err.textContent = DECLINE_MESSAGES[outcome] + ' (test decline)';
            form.card.focus(); return;
          }
          var receipt = { id: 'test_' + Date.now().toString(36), amount: amount, provider: 'demo', card: '•••• ' + card.slice(-4) };
          grant(id, receipt);
          result = { product: id, receipt: receipt };
          done = true;
          form.hidden = true;
          box.querySelector('.co-done').hidden = false;
          box.querySelector('.co-done-sub').textContent = item.name + ' · ' + format(amount) + ' (test). ' +
            (item.kind === 'plus' ? 'Plus is active.' : item.kind === 'credit' ? 'You have a capsule credit ready.' : 'It\'s yours.');
          box.querySelector('.co-close').focus();
        }, 900);
      });
    });
  }

  window.CyroPay = {
    CATALOG: CATALOG, FREE_ACTIVE_CAPSULES: FREE_ACTIVE_CAPSULES, FREE_PHOTOS: FREE_PHOTOS, PLUS_DISCOUNT: PLUS_DISCOUNT,
    mode: PAY_CONFIG.mode,
    state: state, isPlus: isPlus, owns: owns, credits: function () { return state().credits || 0; },
    priceFor: priceFor, format: format, checkout: checkout, handleReturn: handleReturn,
    useCredit: useCredit, cancelPlus: cancelPlus, resumePlus: resumePlus, endPlusNow: endPlusNow,
    resetTestPurchases: resetTestPurchases
  };
})();
