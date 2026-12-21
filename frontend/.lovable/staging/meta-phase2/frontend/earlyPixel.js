/* REVIEW ONLY: replace the existing head snippet during an approved coordinated release. */
(function () {
  try {
    var pixel = '1111111111111111', host = location.hostname;
    if (location.protocol !== 'https:' || (host !== 'chinastorebdb.com' && host !== 'www.chinastorebdb.com') || /^\/admin(\/|$)/.test(location.pathname)) return;
    var started = Date.now();
    var choice = function () {
      if (navigator.globalPrivacyControl === true) return 'denied';
      try {
        if (localStorage.getItem('zb_meta_pixel_off') === '1') return 'denied';
        var c = JSON.parse(localStorage.getItem('cookie_consent_advertising') || 'null');
        if (c && (c.choice === 'denied' || (c.choice === 'granted' && Date.now() - c.at < 365 * 86400000))) return c.choice;
      } catch (_) {}
      return null;
    };
    if (choice() === 'denied') return;
    var id = crypto.randomUUID();
    var early = window.__zbMetaEarly = { pixel: pixel, pageViewId: id, path: location.pathname, fired: false };
    function fire() {
      if (early.fired || choice() === 'denied') return;
      // URL-observed click time, not checkout/send time. Cookie is optional.
      try {
        var click = new URLSearchParams(location.search).get('fbclid');
        if (click && /^[A-Za-z0-9_-]{1,500}$/.test(click)) {
          var saved = JSON.parse(localStorage.getItem('zb_fbclid') || 'null');
          if (!saved || saved.id !== click || saved.at > started || started - saved.at >= 90 * 86400000) saved = { id: click, at: started };
          localStorage.setItem('zb_fbclid', JSON.stringify(saved));
          document.cookie = '_fbc=fb.1.' + saved.at + '.' + saved.id + '; Max-Age=7776000; Path=/; Domain=chinastorebdb.com; SameSite=Lax; Secure';
        }
      } catch (_) {}
      if (!window.fbq) {
        var n = window.fbq = function () { n.callMethod ? n.callMethod.apply(n, arguments) : n.queue.push(Array.from(arguments)); };
        window._fbq = n; n.push = n; n.loaded = true; n.version = '2.0'; n.queue = [];
        n.disablePushState = true; n.allowDuplicatePageViews = false;
      }
      var matching = {};
      try {
        var permission = JSON.parse(localStorage.getItem('zabely_meta_consent_v2') || 'null');
        var e = permission && permission.evidence;
        if (choice() === 'granted' && e && e.advertising && e.matching && !e.withdrawn && !e.gpc && Date.parse(e.expires_at) > Date.now() && e.notice_version === 'zabely-meta-privacy-2026-11-v1') {
          var stored = JSON.parse(localStorage.getItem('zb_meta_match_v1') || 'null');
          if (stored && stored.at <= Date.now() && Date.now() - stored.at < 180 * 86400000) {
            ['ph','em','fn','ln','ct','st','zp','country','external_id'].forEach(function (key) { if (stored.v && /^[a-f0-9]{64}$/.test(stored.v[key])) matching[key] = stored.v[key]; });
          }
        }
      } catch (_) {}
      window.fbq('consent', 'grant'); window.fbq('set', 'autoConfig', false, pixel);
      window.fbq('init', pixel, matching, { agent: 'lovable' });
      window.fbq('track', 'PageView', {}, { eventID: id }); early.fired = true;
      if (!document.querySelector('[data-fb-pixel]')) {
        var script = document.createElement('script'); script.async = true;
        script.src = 'https://connect.facebook.net/en_US/fbevents.js'; script.dataset.fbPixel = 'true'; document.head.appendChild(script);
      }
    }
    if (choice() === 'granted') { fire(); return; }
    var controller = new AbortController(), timer = setTimeout(function () { controller.abort(); }, 2000);
    fetch('/cdn-cgi/trace', { signal: controller.signal }).then(function (r) { return r.ok ? r.text() : ''; }).then(function (text) {
      var h = (text.match(/^h=(.+)$/m) || [])[1], region = (text.match(/^loc=([A-Z0-9]{2})$/m) || [])[1];
      var gated = 'AT BE BG HR CY CZ DK EE FI FR DE GR HU IE IT LV LT LU MT NL PL PT RO SK SI ES SE IS LI NO GB CH RE GP MQ GF YT MF AX CA'.split(' ');
      if (h === host && region && region !== 'XX' && region !== 'T1' && gated.indexOf(region) < 0) fire();
    }).catch(function () {}).finally(function () { clearTimeout(timer); });
  } catch (_) {}
})();