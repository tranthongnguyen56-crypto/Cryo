/* Cyro — marketing site behaviour (index.html) */
(function () {
  // ── Account state in the nav and footer ──
  var user = window.CyroAuth && CyroAuth.currentUser();
  var nav = document.getElementById('nav-auth');
  if (user && nav) {
    nav.textContent = '';
    var who = document.createElement('a');
    who.className = 'nav-user';
    who.href = 'cyro-app.html';
    who.title = 'Signed in as ' + user.email;
    var avatar = document.createElement('span');
    avatar.className = 'nav-avatar';
    avatar.textContent = CyroAuth.initials(user);
    var name = document.createElement('span');
    name.textContent = user.name.split(' ')[0];
    who.append(avatar, name);
    var out = document.createElement('a');
    out.href = 'signout.html';
    out.textContent = 'Sign out';
    nav.append(who, out);

    var foot = document.getElementById('footer-auth');
    if (foot) { foot.href = 'signout.html'; foot.textContent = 'Sign out'; }
  }

  // ── FAQ accordion (one open at a time) ──
  document.querySelectorAll('.faq-q').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var item = btn.closest('.faq-item');
      var wasOpen = item.classList.contains('open');
      document.querySelectorAll('.faq-item.open').forEach(function (i) {
        i.classList.remove('open');
        i.querySelector('.faq-q').setAttribute('aria-expanded', 'false');
      });
      if (!wasOpen) {
        item.classList.add('open');
        btn.setAttribute('aria-expanded', 'true');
      }
    });
  });

  // ── Game: load the iframe only when someone taps play ──
  var poster = document.getElementById('game-poster');
  if (poster) {
    poster.addEventListener('click', function () {
      var f = document.createElement('iframe');
      f.src = 'cyro-game.html';
      f.title = 'Seal It, a Cyro game';
      f.allow = 'autoplay';
      poster.parentNode.appendChild(f);
      poster.remove();
      f.focus();
    });
  }

  var year = document.getElementById('year');
  if (year) year.textContent = new Date().getFullYear();
})();
