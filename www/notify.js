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
    var doneBtn = document.getElementById('prayDone');
    if (doneBtn) doneBtn.addEventListener('click', function () { setTimeout(reschedule, 400); });
    var onSw = document.getElementById('prOn');
    if (onSw) onSw.addEventListener('change', function () { setTimeout(reschedule, 200); });
    // reschedule on launch and whenever app returns to foreground
    reschedule();
    if (APP && APP.addListener) APP.addListener('resume', reschedule);
    window.__rescheduleAdhan = reschedule; // allow manual trigger after settings change
  });
})();
