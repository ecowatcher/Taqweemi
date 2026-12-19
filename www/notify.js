/* ===== تنبيهات الصلاة الأصلية (Capacitor Local Notifications) =====
   تُجدول الصلوات الخمس (ومعالجة الجمعة) لـ ١٤ يومًا قادمة وتنطلق والتطبيق مغلق، بصوت أذان.
   - الأوقات تُحسب بتوقيت المدينة المختارة (مدن المملكة = UTC+3) وتُحوَّل إلى لحظة مطلقة،
     فلا تتأثر بمنطقة الجوال الزمنية.
   - إيقاف «أوقات الصلاة» يلغي كل التنبيهات المجدولة فورًا. */
(function () {
  function ready(fn){ if (document.readyState !== 'loading') fn(); else document.addEventListener('DOMContentLoaded', fn); }
  ready(function () {
    var C = window.Capacitor;
    if (!C || !C.isNativePlatform || !C.isNativePlatform()) return;          // native only
    var LN = C.Plugins && C.Plugins.LocalNotifications;
    var APP = C.Plugins && C.Plugins.App;
    if (!LN) return;

    var DAYS = 14, MAX = 100;   // 14 days × 6 alerts (+ Friday extra) fits; Android allows far more pending alarms

    // absolute instant of a prayer: city calendar day (UTC date) + decimal hours in the city's time zone
    function instant(dtU, hoursDec, tz) {
      return new Date(dtU.getTime() + Math.round((hoursDec - tz) * 60) * 60000);
    }
    function buildList() {
      var out = [], now = Date.now(), off = (S.firstAdhanMin || 30) / 60, c = prayCoords();
      var cn = cityNow(), day0 = dayUTC(cn.getUTCFullYear(), cn.getUTCMonth(), cn.getUTCDate());
      for (var i = 0; i < DAYS; i++) {
        var dtU = new Date(day0.getTime() + i * 86400000);
        var y = dtU.getUTCFullYear(), m = dtU.getUTCMonth(), d = dtU.getUTCDate();
        var tz = tzFor(y, m, d);
        var h = gregToHijri(dtU), t = prayerTimesFor(h, dtU), fri = dtU.getUTCDay() === 5;
        var rows = [];
        rows.push([t.fajr, 'الفجر']);
        if (fri) { rows.push([t.dhuhr - off, 'الأذان الأول · الجمعة']); rows.push([t.dhuhr, 'الجمعة · الخطبة']); }
        else rows.push([t.dhuhr, 'الظهر']);
        rows.push([t.asr, 'العصر']); rows.push([t.maghrib, 'المغرب']); rows.push([t.isha, 'العشاء']);
        for (var r = 0; r < rows.length; r++) {
          var at = instant(dtU, rows[r][0], tz);
          if (at.getTime() > now + 60000) out.push({ at: at, name: rows[r][1], city: c.n });
        }
      }
      out.sort(function (a, b) { return a.at - b.at; });
      return out.slice(0, MAX).map(function (x, idx) {
        return {
          id: idx + 1,
          title: '🕌 ' + x.name,
          body: 'حان الآن وقت ' + x.name + ' — ' + x.city,
          schedule: { at: x.at, allowWhileIdle: true },
          channelId: 'prayer',
          sound: 'adhan.wav',
          smallIcon: 'ic_stat_name'   // white crescent vector, added to res/drawable by the build workflow
        };
      });
    }
    async function ensurePerm() {
      try {
        var p = await LN.checkPermissions();
        if (p.display !== 'granted') p = await LN.requestPermissions();
        return p.display === 'granted';
      } catch (e) { return false; }
    }
    async function cancelAll() {
      try {
        var pend = await LN.getPending();
        if (pend && pend.notifications && pend.notifications.length)
          await LN.cancel({ notifications: pend.notifications.map(function (n) { return { id: n.id }; }) });
      } catch (e) {}
    }
    var running = false, again = false;
    async function reschedule() {
      if (running) { again = true; return; }          // avoid overlapping cancel/schedule runs
      running = true;
      try {
        if (typeof S === 'undefined') return;
        await cancelAll();                             // always clear first, so turning prayers off really stops alerts
        if (!S.prOn) return;
        if (!(await ensurePerm())) return;
        if (LN.createChannel) {
          try { await LN.createChannel({ id: 'prayer', name: 'أوقات الصلاة', description: 'تنبيهات أوقات الصلاة', importance: 5, sound: 'adhan.wav', visibility: 1, vibration: true }); } catch (e) {}
        }
        var list = buildList();
        if (list.length) await LN.schedule({ notifications: list });
      } catch (e) {
      } finally {
        running = false;
        if (again) { again = false; reschedule(); }
      }
    }
    /* ---------- alarm readiness: notifications, exact alarms, battery ----------
       Android (Samsung/Xiaomi especially) can delay or drop alarms to save battery. On launch and on return
       from settings, check the three settings; if one is off, show a sheet with one button per fix.
       "لاحقًا" hides it for 3 days. */
    var Power = (C.registerPlugin ? C.registerPlugin('Power') : (C.Plugins && C.Plugins.Power)) || null;
    var SNOOZE_KEY = 'alarmSetupSnooze';
    async function readiness() {
      var r = { notif: true, exact: true, battery: true, maker: '' };
      try { var p = await LN.checkPermissions(); r.notif = p.display === 'granted'; } catch (e) {}
      try { if (LN.checkExactNotificationSetting) { var x = await LN.checkExactNotificationSetting(); r.exact = x.exact_alarm === 'granted'; } } catch (e) {}
      try { if (Power) { var st = await Power.status(); r.battery = !!st.ignoringBattery; r.exact = r.exact && st.exactAlarm !== false; r.maker = st.manufacturer || ''; } } catch (e) {}
      return r;
    }
    function el(tag, css, text) { var e = document.createElement(tag); if (css) e.style.cssText = css; if (text != null) e.textContent = text; return e; }
    var sheet = null;
    function closeSheet() { if (sheet) { sheet.remove(); sheet = null; } }
    function row(title, desc, ok, label, act) {
      var r = el('div', 'display:flex;align-items:center;gap:12px;padding:14px 0;border-top:1px solid var(--line);');
      var t = el('div', 'flex:1;');
      t.appendChild(el('div', 'font-size:16px;font-weight:700;color:var(--ink);', title));
      t.appendChild(el('div', 'font-size:14px;color:var(--ink2);margin-top:3px;line-height:1.5;', desc));
      r.appendChild(t);
      if (ok) r.appendChild(el('span', 'font-size:15px;font-weight:700;color:var(--fest);white-space:nowrap;', '✓ مفعّل'));
      else {
        var b = el('button', 'min-height:42px;padding:0 16px;border:0;border-radius:12px;background:var(--accent);color:#fff;font:inherit;font-size:15px;font-weight:700;white-space:nowrap;cursor:pointer;', label);
        b.addEventListener('click', act); r.appendChild(b);
      }
      return r;
    }
    async function showSetup(force) {
      if (typeof S === 'undefined' || !S.prOn) { closeSheet(); return; }
      var r = await readiness();
      var allOk = r.notif && r.exact && r.battery;
      if (allOk) { if (sheet) { closeSheet(); reschedule(); } return; }
      if (!force && !sheet && Date.now() < (Number(localStorage.getItem(SNOOZE_KEY)) || 0)) return;
      closeSheet();
      sheet = el('div', 'position:fixed;inset:0;z-index:10000;background:rgba(0,0,0,.45);display:flex;align-items:flex-end;justify-content:center;direction:rtl;');
      var card = el('div', 'width:100%;max-width:560px;background:var(--surface);color:var(--ink);border-radius:26px 26px 0 0;padding:22px 20px calc(18px + var(--safe-b,0px));box-shadow:var(--shadow);font-family:var(--ff);');
      card.appendChild(el('div', 'font-size:20px;font-weight:800;margin-bottom:6px;', '🕌 جهّز الأذان ليصل في وقته'));
      card.appendChild(el('div', 'font-size:15px;color:var(--ink2);line-height:1.6;margin-bottom:6px;', 'بدون هذي الإعدادات ممكن يتأخر الأذان أو ما ينطلق.'));
      card.appendChild(row('الإشعارات', 'عشان يظهر التنبيه ويشتغل صوت الأذان.', r.notif, 'سماح', async function () {
        try { await LN.requestPermissions(); } catch (e) {} showSetup(true);
      }));
      card.appendChild(row('التنبيه في الوقت بالضبط', 'عشان ما يأخّر أندرويد الأذان دقائق.', r.exact, 'سماح', async function () {
        try { if (LN.changeExactNotificationSetting) await LN.changeExactNotificationSetting(); } catch (e) {} showSetup(true);
      }));
      card.appendChild(row('توفير البطارية', 'استثنِ التطبيق عشان ما يوقف تنبيهاته.', r.battery, 'استثناء', function () {
        if (Power) Power.requestIgnoreBattery();          // result is read again on resume
      }));
      if (/samsung|xiaomi|redmi|poco|oppo|realme|vivo|huawei|honor/.test(r.maker)) {
        var tip = r.maker.indexOf('samsung') >= 0
          ? 'في سامسونج: الإعدادات ← البطارية ← حدود استخدام الخلفية ← أضف التطبيق إلى «التطبيقات التي لا تدخل في وضع السكون أبدًا».'
          : 'في جوالك: من إعدادات التطبيق خلّ البطارية «بدون قيود» وفعّل «التشغيل التلقائي».';
        var tipRow = el('div', 'padding:14px 0;border-top:1px solid var(--line);');
        tipRow.appendChild(el('div', 'font-size:14.5px;color:var(--ink);line-height:1.6;', tip));
        var ab = el('button', 'margin-top:10px;min-height:42px;padding:0 16px;border:1px solid var(--line);border-radius:12px;background:var(--surface2);color:var(--accent-ink);font:inherit;font-size:15px;font-weight:700;cursor:pointer;', 'فتح إعدادات التطبيق');
        ab.addEventListener('click', function () { if (Power) Power.openAppSettings(); });
        tipRow.appendChild(ab); card.appendChild(tipRow);
      }
      var later = el('button', 'width:100%;margin-top:8px;min-height:44px;border:0;background:none;color:var(--ink2);font:inherit;font-size:15px;font-weight:600;cursor:pointer;', 'لاحقًا');
      later.addEventListener('click', function () { localStorage.setItem(SNOOZE_KEY, String(Date.now() + 3 * 86400000)); closeSheet(); });
      card.appendChild(later);
      sheet.appendChild(card);
      sheet.addEventListener('click', function (e) { if (e.target === sheet) later.click(); });
      document.body.appendChild(sheet);
    }
    window.__alarmSetup = function () { showSetup(true); };   // can be wired to a settings row

    /* ---------- in-app APK update ----------
       Each push to main publishes a GitHub Release (tag v<version>.<build>, asset taqweemi.apk).
       On launch and on resume (at most every 6 h) compare the latest release's build number with this
       APK's build.json; if newer, show a bar; "تحديث الآن" downloads the APK and opens Android's installer. */
    var Updater = (C.registerPlugin ? C.registerPlugin('Updater') : (C.Plugins && C.Plugins.Updater)) || null;
    var RELEASES = 'https://api.github.com/repos/ecowatcher/Taqweemi/releases/latest';
    var lastUpdCheck = 0, updBar = null;
    function arDigits(s) { return String(s).replace(/[0-9]/g, function (d) { return '٠١٢٣٤٥٦٧٨٩'[d]; }); }
    async function myBuild() {
      try { var r = await fetch('build.json', { cache: 'no-store' }); if (r.ok) return await r.json(); } catch (e) {}
      return null;
    }
    async function checkApkUpdate(force) {
      if (!Updater || updBar || !navigator.onLine) return;
      if (!force && Date.now() - lastUpdCheck < 6 * 3600000) return;
      lastUpdCheck = Date.now();
      var me = await myBuild(); if (!me || !me.build) return;          // local/dev build: nothing to compare
      try {
        var r = await fetch(RELEASES, { headers: { Accept: 'application/vnd.github+json' }, cache: 'no-store' });
        if (!r.ok) return;
        var j = await r.json();
        var m = /^v[\d.]*?\.(\d+)$/.exec(j.tag_name || ''); if (!m) return;
        var build = parseInt(m[1], 10);
        var asset = (j.assets || []).filter(function (a) { return /\.apk$/i.test(a.name); })[0];
        if (build > me.build && asset) showApkBar(j.tag_name.slice(1), asset.browser_download_url);
      } catch (e) {}
    }
    function showApkBar(ver, url) {
      updBar = el('div'); updBar.className = 'upd-bar'; updBar.setAttribute('role', 'status');
      var t = el('div'); t.className = 'upd-t'; t.textContent = '🔔 تحديث جديد للتطبيق · الإصدار ' + arDigits(ver);
      var go = el('button'); go.className = 'upd-go'; go.textContent = 'تحديث الآن';
      var x = el('button'); x.className = 'upd-x'; x.setAttribute('aria-label', 'لاحقًا'); x.textContent = '✕';
      x.addEventListener('click', function () { updBar.remove(); updBar = null; });
      var state = 'idle';
      go.addEventListener('click', async function () {
        if (state === 'ready') { Updater.install(); return; }
        if (state !== 'idle') return;
        state = 'busy'; go.disabled = true; go.textContent = 'جاري التنزيل…';
        try {
          var d = await Updater.download({ url: url });
          var timer = setInterval(async function () {
            try {
              var p = await Updater.progress({ id: d.id });
              if (p.status === 'running' && p.total > 0) go.textContent = 'جاري التنزيل ' + arDigits(Math.round(p.done * 100 / p.total)) + '٪';
              else if (p.status === 'done') { clearInterval(timer); state = 'ready'; go.textContent = 'تثبيت'; go.disabled = false; Updater.install(); }
              else if (p.status === 'failed') { clearInterval(timer); state = 'idle'; go.textContent = 'تعذّر التنزيل، أعد المحاولة'; go.disabled = false; }
            } catch (e) { clearInterval(timer); state = 'idle'; go.disabled = false; go.textContent = 'أعد المحاولة'; }
          }, 700);
        } catch (e) { state = 'idle'; go.disabled = false; go.textContent = 'أعد المحاولة'; }
      });
      updBar.append(t, go, x); document.body.appendChild(updBar);
    }

    var doneBtn = document.getElementById('prayDone');
    if (doneBtn) doneBtn.addEventListener('click', function () { setTimeout(reschedule, 400); });
    var onSw = document.getElementById('prOn');
    if (onSw) onSw.addEventListener('change', function () { setTimeout(reschedule, 200); });
    // reschedule on launch and whenever app returns to foreground
    reschedule();
    setTimeout(function () { showSetup(false); checkApkUpdate(false); }, 1500);
    if (APP && APP.addListener) APP.addListener('resume', function () {
      reschedule();
      if (sheet) showSetup(true); else showSetup(false);   // refresh ticks after returning from Android settings
      checkApkUpdate(false);
    });
    window.__rescheduleAdhan = reschedule; // allow manual trigger after settings change
  });
})();
