/* Local Pulse: location-based open-data modules, astronomical helpers,
   share-link codec, and offline QR SVG generator for Wall Display.
   Plain script (no ES module syntax) so file:// in Fully Kiosk works too. */
(function (root) {
  'use strict';

  var PULSE_MODULES = [
    { id: 'sky', icon: '🛰️', name: 'Overhead Sky', desc: 'Live ISS pass distance, sunlight & cloud-filtered visibility' },
    { id: 'wild', icon: '🦉', name: 'Wildlife Nearby', desc: 'Recent iNaturalist sightings near you, weighted by weather' },
    { id: 'oracle', icon: '✨', name: 'Sky & Light Oracle', desc: 'Sunset fire score, real moon phase, stargazing & aurora Kp' },
    { id: 'home', icon: '🪟', name: 'Window & Air Advisor', desc: 'Open/close window verdict, US AQI, pollen & drying time' },
    { id: 'nearby', icon: '🧭', name: 'Around This Spot', desc: 'Nearby Wikipedia landmark, river flow & recent USGS tremors' },
    { id: 'climate', icon: '☀️', name: 'Climate & Daylight', desc: 'Temp vs 5-year normal, daylight delta & solstice countdown' },
    { id: 'walk', icon: '🥾', name: 'Out the Door', desc: 'Walkability verdict, nearby OSM parks & dry sunset window' }
  ];

  var PULSE_DEF = {
    mode: 'mix',
    singleId: 'oracle',
    pool: PULSE_MODULES.map(function (m) { return m.id; }),
    count: 2,
    rotateMin: 5,
    feedAdv: true
  };

  var BG_MODES = [
    { id: 'sky', icon: '☁️', name: 'Live Sky', desc: 'Clouds, real moon phase, rain, snow & aurora' },
    { id: 'wind', icon: '🌬️', name: 'Wind Particles', desc: 'Luminous particle streams swept by regional wind currents' },
    { id: 'precip', icon: '🌧️', name: 'Rain & Snow Contours', desc: 'Colorful regional precipitation & moisture contour map' },
    { id: 'temp', icon: '🌡️', name: 'Temperature Map', desc: 'Thermal heatmap with labeled regional isotherms' },
    { id: 'press', icon: '🌀', name: 'Pressure Isobars', desc: 'Barometric contour rings with H/L centers & flow' },
    { id: 'auto', icon: '🔄', name: 'Auto-Cycle', desc: 'Rotates smoothly between Sky, Wind, Rain & Temp' }
  ];

  var BG_RADII = [10, 25, 50, 100, 250, 500];

  var PANEL_DEFS = [
    { id: 'head', icon: '🕒', name: 'Clock & Now', desc: 'Time, date, greeting, and current temperature' },
    { id: 'adv', icon: '⚠️', name: 'Alerts & Advisories', desc: 'Weather warnings and Local Pulse highlights' },
    { id: 'hourly', icon: '📈', name: 'Hourly Forecast', desc: '12-hour temperature curve and rain chance' },
    { id: 'pulse', icon: '✨', name: 'Local Pulse', desc: 'Mix-and-match sky, wildlife, air, nearby & climate cards' },
    { id: 'wind', icon: '🌬️', name: 'Wind Streamers', desc: 'Live animated wind ribbons, compass & gusts' },
    { id: 'details', icon: '💧', name: 'Conditions', desc: 'Humidity, UV index, pressure, feels like, sunrise & sunset' },
    { id: 'fc', icon: '📅', name: '5-Day Forecast', desc: 'Multi-day highs, lows & precipitation chances' },
    { id: 'notes', icon: '📝', name: 'Notes', desc: 'Household checklist cleared each morning' },
    { id: 'dock', icon: '📱', name: 'App Dock', desc: 'Quick-launch app tiles and Settings shortcut' }
  ];

  function normalizeHiddenPanels(hideObj) {
    var out = {};
    if (!hideObj || typeof hideObj !== 'object') return out;
    for (var i = 0; i < PANEL_DEFS.length; i++) {
      var id = PANEL_DEFS[i].id;
      if (hideObj[id] === true) out[id] = true;
    }
    return out;
  }

  var RAD = Math.PI / 180;
  var DEG = 180 / Math.PI;
  var PTS16 = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];

  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function pad2(n) { return String(n).padStart(2, '0'); }

  function haversineKm(lat1, lon1, lat2, lon2) {
    var R = 6371;
    var dLat = (lat2 - lat1) * RAD;
    var dLon = (lon2 - lon1) * RAD;
    var a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(lat1 * RAD) * Math.cos(lat2 * RAD) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
    return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(Math.max(0, 1 - a)));
  }

  function bearingDeg(lat1, lon1, lat2, lon2) {
    var p1 = lat1 * RAD, p2 = lat2 * RAD, dl = (lon2 - lon1) * RAD;
    var y = Math.sin(dl) * Math.cos(p2);
    var x = Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl);
    return ((Math.atan2(y, x) * DEG) % 360 + 360) % 360;
  }

  function compassPoint(deg) {
    var d = ((deg % 360) + 360) % 360;
    return PTS16[Math.round(d / 22.5) % 16];
  }

  function fmtDist(km, units) {
    if (km == null || !isFinite(km)) return '—';
    if (units === 'f') {
      var mi = km * 0.621371;
      return mi < 10 ? mi.toFixed(1) + ' mi' : Math.round(mi) + ' mi';
    }
    return km < 10 ? km.toFixed(1) + ' km' : Math.round(km) + ' km';
  }

  /* ================= Astronomy (Meeus-lite pure JS) ================= */
  function toJulianDays(date) {
    return date.getTime() / 86400000 - 0.5 + 2440588 - 2451545;
  }

  function sunCoords(d) {
    var M = (357.5291 + 0.98560028 * d) * RAD;
    var C = (1.9148 * Math.sin(M) + 0.02 * Math.sin(2 * M) + 0.0003 * Math.sin(3 * M)) * RAD;
    var P = 102.9372 * RAD;
    var L = M + C + P + Math.PI;
    var e = 23.4397 * RAD;
    var dec = Math.asin(Math.sin(e) * Math.sin(L));
    var ra = Math.atan2(Math.sin(L) * Math.cos(e), Math.cos(L));
    return { dec: dec, ra: ra };
  }

  function moonCoords(d) {
    var L = (218.316 + 13.176396 * d) * RAD;
    var M = (134.963 + 13.064993 * d) * RAD;
    var F = (93.272 + 13.229350 * d) * RAD;
    var l = L + 6.289 * RAD * Math.sin(M);
    var b = 5.128 * RAD * Math.sin(F);
    var e = 23.4397 * RAD;
    var ra = Math.atan2(Math.sin(l) * Math.cos(e) - Math.tan(b) * Math.sin(e), Math.cos(l));
    var dec = Math.asin(Math.sin(b) * Math.cos(e) + Math.cos(b) * Math.sin(e) * Math.sin(l));
    return { dec: dec, ra: ra };
  }

  function altAz(ra, dec, d, lat, lon) {
    var lw = -lon * RAD;
    var phi = lat * RAD;
    var sid = (280.16 + 360.9856235 * d) * RAD - lw;
    var H = sid - ra;
    var alt = Math.asin(Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(H));
    var azFromSouth = Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(phi) - Math.tan(dec) * Math.cos(phi));
    var az = ((azFromSouth * DEG + 180) % 360 + 360) % 360;
    return { alt: alt * DEG, az: az };
  }

  function daylightMinutesForDate(date, lat) {
    var noon = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate(), 12, 0, 0));
    var d = toJulianDays(noon);
    var sc = sunCoords(d);
    var phi = lat * RAD;
    var cosH = (Math.sin(-0.833 * RAD) - Math.sin(phi) * Math.sin(sc.dec)) / (Math.cos(phi) * Math.cos(sc.dec));
    if (cosH <= -1) return 1440;
    if (cosH >= 1) return 0;
    return (2 * Math.acos(cosH) * DEG / 15) * 60;
  }

  function nextSolsticeEquinox(date) {
    var y = date.getUTCFullYear();
    var mk = function (yr) {
      return [
        { name: 'Spring Equinox', t: Date.UTC(yr, 2, 20, 12, 0, 0) },
        { name: 'Summer Solstice', t: Date.UTC(yr, 5, 21, 12, 0, 0) },
        { name: 'Autumn Equinox', t: Date.UTC(yr, 8, 22, 18, 0, 0) },
        { name: 'Winter Solstice', t: Date.UTC(yr, 11, 21, 12, 0, 0) }
      ];
    };
    var list = mk(y).concat(mk(y + 1));
    var now = date.getTime();
    for (var i = 0; i < list.length; i++) {
      if (list[i].t >= now - 43200000) {
        return { name: list[i].name, days: Math.max(0, Math.round((list[i].t - now) / 86400000)) };
      }
    }
    return { name: 'Winter Solstice', days: 0 };
  }

  var PHASE_NAMES = [
    'New Moon', 'Waxing Crescent', 'First Quarter', 'Waxing Gibbous',
    'Full Moon', 'Waning Gibbous', 'Last Quarter', 'Waning Crescent'
  ];

  function astroState(date, lat, lon) {
    var dt = date instanceof Date ? date : new Date(date);
    var d = toJulianDays(dt);
    var sc = sunCoords(d);
    var mc = moonCoords(d);
    var sPos = altAz(sc.ra, sc.dec, d, lat, lon);
    var mPos = altAz(mc.ra, mc.dec, d, lat, lon);

    var synodic = 29.53058867;
    var refNewMoon = Date.UTC(2000, 0, 6, 18, 14, 0);
    var age = (((dt.getTime() - refNewMoon) / 86400000) % synodic + synodic) % synodic;
    var phase = age / synodic;
    var illum = Math.round(((1 - Math.cos(phase * 2 * Math.PI)) / 2) * 100);
    var phaseIdx = Math.floor((phase * 8 + 0.5)) % 8;

    var dlToday = daylightMinutesForDate(dt, lat);
    var yest = new Date(dt.getTime() - 86400000);
    var dlYest = daylightMinutesForDate(yest, lat);
    var deltaSec = Math.round((dlToday - dlYest) * 60);

    return {
      sunAz: Math.round(sPos.az * 10) / 10,
      sunAlt: Math.round(sPos.alt * 10) / 10,
      moonAz: Math.round(mPos.az * 10) / 10,
      moonAlt: Math.round(mPos.alt * 10) / 10,
      moonPhase: phase,
      moonIllum: illum,
      moonAge: Math.round(age * 10) / 10,
      moonName: PHASE_NAMES[phaseIdx],
      daylightMin: Math.round(dlToday),
      daylightDeltaSec: deltaSec,
      nextSeason: nextSolsticeEquinox(dt)
    };
  }

  /* ================= Live Sky Star & Constellation Map (Offline J2000) ================= */
  var STAR_COLS = {
    b: '#cde4ff',
    w: '#f4f8ff',
    y: '#fff3d6',
    o: '#ffd7a3',
    r: '#ffbfa0'
  };

  // [id, raHours, decDeg, mag, colorKey, properName]
  var STAR_CAT = [
    ['dubhe', 11.062, 61.75, 1.8, 'o'], ['merak', 11.031, 56.38, 2.4, 'w'], ['phecda', 11.897, 53.69, 2.4, 'w'],
    ['megrez', 12.257, 57.03, 3.3, 'w'], ['alioth', 12.900, 55.96, 1.8, 'w'], ['mizar', 13.399, 54.93, 2.2, 'w'],
    ['alkaid', 13.792, 49.31, 1.9, 'b'],
    ['polaris', 2.530, 89.26, 2.0, 'y', 'Polaris'], ['yildun', 17.537, 86.59, 4.3, 'w'], ['epsumi', 16.766, 82.04, 4.2, 'y'],
    ['zetaumi', 15.734, 77.79, 4.3, 'w'], ['kochab', 14.845, 74.16, 2.1, 'o'], ['pherkad', 15.345, 71.83, 3.0, 'w'],
    ['caph', 0.153, 59.15, 2.3, 'y'], ['schedar', 0.675, 56.54, 2.2, 'o'], ['gamcas', 0.945, 60.72, 2.2, 'b'],
    ['ruchbah', 1.430, 60.24, 2.7, 'w'], ['segin', 1.906, 63.67, 3.4, 'b'],
    ['betelgeuse', 5.919, 7.41, 0.5, 'r', 'Betelgeuse'], ['bellatrix', 5.419, 6.35, 1.6, 'b'],
    ['mintaka', 5.533, -0.30, 2.2, 'b'], ['alnilam', 5.603, -1.20, 1.7, 'b'], ['alnitak', 5.679, -1.94, 1.8, 'b'],
    ['saiph', 5.796, -9.67, 2.1, 'b'], ['rigel', 5.242, -8.20, 0.1, 'b', 'Rigel'],
    ['sirius', 6.752, -16.72, -1.46, 'w', 'Sirius'], ['mirzam', 6.378, -17.96, 2.0, 'b'],
    ['wezen', 7.140, -26.39, 1.8, 'y'], ['adhara', 6.977, -28.97, 1.5, 'b'], ['aludra', 7.402, -29.30, 2.5, 'b'],
    ['procyon', 7.655, 5.22, 0.4, 'y', 'Procyon'], ['gomeisa', 7.452, 8.29, 2.9, 'b'],
    ['aldebaran', 4.599, 16.51, 0.9, 'o', 'Aldebaran'], ['elnath', 5.438, 28.61, 1.7, 'b'],
    ['zetatau', 5.627, 21.14, 3.0, 'b'], ['alcyone', 3.791, 24.11, 2.9, 'b', 'Pleiades'],
    ['castor', 7.577, 31.89, 1.6, 'w'], ['pollux', 7.755, 28.03, 1.1, 'o', 'Pollux'],
    ['alhena', 6.629, 16.40, 1.9, 'w'], ['tejat', 6.383, 22.51, 2.9, 'r'], ['mebsuta', 6.732, 25.13, 3.0, 'y'],
    ['capella', 5.278, 46.00, 0.1, 'y', 'Capella'], ['menkalinan', 5.992, 44.95, 1.9, 'w'],
    ['thetaaur', 5.995, 37.21, 2.6, 'w'], ['hassaleh', 4.950, 33.17, 2.7, 'o'],
    ['regulus', 10.139, 11.97, 1.4, 'b', 'Regulus'], ['algieba', 10.333, 19.84, 2.0, 'o'],
    ['zosma', 11.235, 20.52, 2.6, 'w'], ['denebola', 11.818, 14.57, 2.1, 'w'],
    ['chertan', 11.237, 15.43, 3.3, 'w'], ['rasalas', 9.879, 26.01, 3.9, 'o'],
    ['arcturus', 14.261, 19.18, -0.05, 'o', 'Arcturus'], ['izar', 14.750, 27.07, 2.4, 'o'],
    ['muphrid', 13.911, 18.40, 2.7, 'y'], ['seginus', 14.535, 38.31, 3.0, 'w'], ['nekkar', 15.032, 40.39, 3.5, 'y'],
    ['spica', 13.420, -11.16, 1.0, 'b', 'Spica'], ['porrima', 12.694, -1.45, 2.7, 'y'], ['vindemiatrix', 13.036, 10.96, 2.8, 'y'],
    ['vega', 18.616, 38.78, 0.03, 'w', 'Vega'], ['sheliak', 18.835, 33.36, 3.5, 'b'], ['sulafat', 18.982, 32.69, 3.3, 'b'],
    ['deneb', 20.690, 45.28, 1.25, 'w', 'Deneb'], ['sadr', 20.370, 40.26, 2.2, 'y'],
    ['gienahcyg', 20.770, 33.97, 2.5, 'o'], ['albireo', 19.512, 27.96, 3.1, 'o'], ['fawaris', 19.750, 45.13, 2.9, 'b'],
    ['altair', 19.846, 8.87, 0.77, 'w', 'Altair'], ['tarazed', 19.771, 10.61, 2.7, 'o'], ['alshain', 19.922, 6.41, 3.7, 'y'],
    ['markab', 23.079, 15.21, 2.5, 'b'], ['scheat', 23.063, 28.08, 2.4, 'r'], ['algenib', 0.220, 15.18, 2.8, 'b'],
    ['alpheratz', 0.140, 29.09, 2.1, 'b'], ['mirach', 1.162, 35.62, 2.1, 'r'], ['almach', 2.065, 42.33, 2.1, 'o'],
    ['mirfak', 3.405, 49.86, 1.8, 'y'], ['algol', 3.136, 40.96, 2.1, 'b'], ['epsper', 3.964, 40.01, 2.9, 'b'], ['zetaper', 3.902, 31.88, 2.9, 'b'],
    ['antares', 16.490, -26.43, 1.0, 'r', 'Antares'], ['dschubba', 16.006, -22.62, 2.3, 'b'],
    ['graffias', 16.091, -19.81, 2.6, 'b'], ['epssco', 16.836, -34.29, 2.3, 'o'],
    ['sargas', 17.622, -43.00, 1.9, 'y'], ['shaula', 17.560, -37.10, 1.6, 'b'],
    ['kausaus', 18.403, -34.38, 1.8, 'b'], ['nunki', 18.921, -26.30, 2.1, 'b'], ['ascella', 19.043, -29.88, 2.6, 'w'],
    ['kausmed', 18.350, -29.83, 2.7, 'o'], ['kausbor', 18.466, -25.42, 2.8, 'o'], ['alnasl', 18.097, -30.42, 3.0, 'o'],
    ['acrux', 12.443, -63.10, 0.8, 'b', 'Acrux'], ['mimosa', 12.795, -59.69, 1.3, 'b'],
    ['gacrux', 12.519, -57.11, 1.6, 'r'], ['delcru', 12.252, -58.75, 2.8, 'b'],
    ['alphacen', 14.660, -60.83, -0.01, 'y', 'Alpha Cen'], ['hadar', 14.064, -60.37, 0.6, 'b'],
    ['canopus', 6.399, -52.70, -0.72, 'w', 'Canopus'], ['achernar', 1.629, -57.24, 0.46, 'b', 'Achernar'],
    ['fomalhaut', 22.961, -29.62, 1.16, 'w', 'Fomalhaut'], ['peacock', 20.427, -56.74, 1.9, 'b'],
    ['avior', 8.375, -59.51, 1.9, 'o'], ['miaplacidus', 9.220, -69.72, 1.7, 'w']
  ];

  var CONSTELLATIONS = [
    { name: 'Ursa Major', pairs: [['dubhe', 'merak'], ['merak', 'phecda'], ['phecda', 'megrez'], ['megrez', 'dubhe'], ['megrez', 'alioth'], ['alioth', 'mizar'], ['mizar', 'alkaid']] },
    { name: 'Ursa Minor', pairs: [['polaris', 'yildun'], ['yildun', 'epsumi'], ['epsumi', 'zetaumi'], ['zetaumi', 'kochab'], ['kochab', 'pherkad'], ['pherkad', 'zetaumi']] },
    { name: 'Cassiopeia', pairs: [['caph', 'schedar'], ['schedar', 'gamcas'], ['gamcas', 'ruchbah'], ['ruchbah', 'segin']] },
    { name: 'Orion', pairs: [['betelgeuse', 'bellatrix'], ['betelgeuse', 'alnitak'], ['bellatrix', 'mintaka'], ['mintaka', 'alnilam'], ['alnilam', 'alnitak'], ['alnitak', 'saiph'], ['mintaka', 'rigel'], ['saiph', 'rigel']] },
    { name: 'Canis Major', pairs: [['sirius', 'mirzam'], ['sirius', 'wezen'], ['wezen', 'adhara'], ['wezen', 'aludra']] },
    { name: 'Taurus', pairs: [['aldebaran', 'elnath'], ['aldebaran', 'zetatau'], ['aldebaran', 'alcyone']] },
    { name: 'Gemini', pairs: [['castor', 'pollux'], ['castor', 'mebsuta'], ['mebsuta', 'tejat'], ['pollux', 'alhena']] },
    { name: 'Auriga', pairs: [['capella', 'menkalinan'], ['menkalinan', 'thetaaur'], ['thetaaur', 'hassaleh'], ['hassaleh', 'capella']] },
    { name: 'Leo', pairs: [['regulus', 'chertan'], ['chertan', 'denebola'], ['denebola', 'zosma'], ['zosma', 'algieba'], ['algieba', 'rasalas'], ['algieba', 'regulus']] },
    { name: 'Boötes', pairs: [['arcturus', 'muphrid'], ['arcturus', 'izar'], ['izar', 'nekkar'], ['nekkar', 'seginus'], ['seginus', 'arcturus']] },
    { name: 'Lyra', pairs: [['vega', 'sheliak'], ['sheliak', 'sulafat'], ['sulafat', 'vega']] },
    { name: 'Cygnus', pairs: [['deneb', 'sadr'], ['sadr', 'albireo'], ['fawaris', 'sadr'], ['sadr', 'gienahcyg']] },
    { name: 'Aquila', pairs: [['altair', 'tarazed'], ['altair', 'alshain']] },
    { name: 'Pegasus', pairs: [['markab', 'scheat'], ['scheat', 'alpheratz'], ['alpheratz', 'algenib'], ['algenib', 'markab']] },
    { name: 'Scorpius', pairs: [['graffias', 'dschubba'], ['dschubba', 'antares'], ['antares', 'epssco'], ['epssco', 'sargas'], ['sargas', 'shaula']] },
    { name: 'Sagittarius', pairs: [['kausaus', 'kausmed'], ['kausmed', 'kausbor'], ['kausmed', 'alnasl'], ['nunki', 'ascella'], ['ascella', 'kausaus']] },
    { name: 'Crux', pairs: [['acrux', 'gacrux'], ['mimosa', 'delcru']] }
  ];

  // Deterministic faint background celestial sphere (110 stars fixed in RA/Dec)
  var FIELD_STARS = (function () {
    var arr = [], s = 1337;
    var rnd = function () { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
    for (var i = 0; i < 110; i++) {
      var raH = rnd() * 24;
      var dec = Math.asin(rnd() * 2 - 1) * DEG;
      var mag = 3.6 + rnd() * 1.4;
      var col = i % 5 === 0 ? 'b' : i % 7 === 0 ? 'y' : 'w';
      arr.push(['f' + i, raH, dec, mag, col, null]);
    }
    return arr;
  })();

  function computeStarMap(date, lat, lon, width, height) {
    var dt = date instanceof Date ? date : new Date(date || Date.now());
    var w = Math.max(100, width || 1280), h = Math.max(100, height || 800);
    var d = toJulianDays(dt);
    var cx = w * 0.5, cy = h * 0.44, R = Math.max(w, h) * 0.52;
    var byId = {}, stars = [];
    var all = STAR_CAT.concat(FIELD_STARS);
    for (var i = 0; i < all.length; i++) {
      var st = all[i];
      var pos = altAz(st[1] * 15 * RAD, st[2] * RAD, d, lat, lon);
      if (pos.alt <= 2) continue;
      var frac = (90 - pos.alt) / 90;
      var azR = pos.az * RAD;
      var x = cx - Math.sin(azR) * frac * R;
      var y = cy - Math.cos(azR) * frac * R;
      if (x < -12 || x > w + 12 || y < -12 || y > h * 0.88) continue;
      var obj = {
        id: st[0],
        name: st[5] || null,
        x: x,
        y: y,
        alt: pos.alt,
        az: pos.az,
        mag: st[3],
        r: clamp(2.55 - st[3] * 0.42, 0.55, 3.0),
        col: STAR_COLS[st[4]] || STAR_COLS.w,
        ext: clamp((pos.alt - 2) / 14, 0.28, 1),
        ph: (i * 1.618) % 6.283
      };
      stars.push(obj);
      byId[st[0]] = obj;
    }

    var lines = [], labels = [];
    for (var c = 0; c < CONSTELLATIONS.length; c++) {
      var con = CONSTELLATIONS[c];
      var visPts = {}, sx = 0, sy = 0, cnt = 0;
      for (var p = 0; p < con.pairs.length; p++) {
        var a = byId[con.pairs[p][0]], b = byId[con.pairs[p][1]];
        if (a && b) {
          lines.push([a.x, a.y, b.x, b.y, Math.min(a.ext, b.ext)]);
          if (!visPts[a.id]) { visPts[a.id] = 1; sx += a.x; sy += a.y; cnt++; }
          if (!visPts[b.id]) { visPts[b.id] = 1; sx += b.x; sy += b.y; cnt++; }
        }
      }
      if (cnt >= 3) {
        var lx = sx / cnt, ly = sy / cnt;
        if (lx >= 60 && lx <= w - 60 && ly >= 26 && ly <= h * 0.80) {
          labels.push({ name: con.name, x: lx, y: ly + 12, kind: 'con' });
        }
      }
    }
    if (byId.polaris && byId.polaris.x >= 40 && byId.polaris.x <= w - 40 && byId.polaris.y >= 18) {
      labels.push({ name: 'Polaris', x: byId.polaris.x + 8, y: byId.polaris.y + 3, kind: 'star' });
    }
    return { stars: stars, lines: lines, labels: labels, lat: lat, lon: lon };
  }

  /* ================= Sky & Light Oracle ================= */
  function sunsetScore(cloudHigh, cloudMid, cloudLow, pm25, visibilityM) {
    var ch = cloudHigh == null ? 35 : cloudHigh;
    var cm = cloudMid == null ? 20 : cloudMid;
    var cl = cloudLow == null ? 20 : cloudLow;
    var pm = pm25 == null ? 8 : pm25;
    var vis = visibilityM == null ? 20000 : visibilityM;

    var s = 42;
    if (ch >= 25 && ch <= 85) s += 28;
    else if (ch > 10 && ch < 25) s += 14;
    else if (ch > 85) s += 8;

    if (cm >= 15 && cm <= 55) s += 10;
    else if (cm > 75) s -= 12;

    if (cl < 20) s += 16;
    else if (cl <= 45) s += 4;
    else s -= Math.min(38, (cl - 45) * 0.8);

    if (pm >= 4 && pm <= 22) s += 8;
    else if (pm > 50) s -= 18;

    if (vis >= 16000) s += 5;
    else if (vis < 5000) s -= 15;

    var score = Math.round(clamp(s, 5, 98));
    var label = score >= 76 ? 'Fiery' : score >= 56 ? 'Vibrant' : score >= 36 ? 'Soft' : 'Muted';
    var detail = cl > 55 ? 'thick low clouds blocking horizon'
      : ch >= 25 && cl < 30 ? 'high canvas clouds + clear horizon'
      : ch < 15 && cl < 25 ? 'clear sky — gentle clean pastel glow'
      : 'mixed mid-level cloud layers';
    return { score: score, label: label, detail: detail };
  }

  function skyNightScore(cloudCover, moonIllum, moonAlt, kp, lat) {
    var cc = cloudCover == null ? 30 : cloudCover;
    var mi = moonIllum == null ? 30 : moonIllum;
    var ma = moonAlt == null ? -10 : moonAlt;
    var k = kp == null ? 2 : kp;
    var abLat = Math.abs(lat == null ? 45 : lat);

    var moonPenalty = ma > 0 ? (mi / 100) * 28 : 0;
    var starScore = Math.round(clamp(100 - cc * 0.92 - moonPenalty, 0, 100));
    var starLabel = starScore >= 75 ? 'Prime' : starScore >= 55 ? 'Good' : starScore >= 30 ? 'Fair' : 'Poor';

    var kpNeed = Math.round(clamp(9 - (abLat - 38) * 0.22, 3, 9) * 10) / 10;
    var auroraChance = k >= kpNeed && cc < 55 ? 'High' : k >= kpNeed - 1 && cc < 65 ? 'Possible' : 'Low';
    var auroraActive = auroraChance === 'High' || (k >= kpNeed && cc < 75);

    return {
      starScore: starScore,
      starLabel: starLabel,
      kp: Math.round(k * 10) / 10,
      kpNeed: kpNeed,
      auroraChance: auroraChance,
      auroraActive: auroraActive
    };
  }

  /* ================= Home & Window Advisor ================= */
  function aqiLabelFor(aqi) {
    if (aqi == null) return 'Unknown';
    if (aqi <= 50) return 'Good';
    if (aqi <= 100) return 'Moderate';
    if (aqi <= 150) return 'Sensitive';
    return 'Unhealthy';
  }

  function homeAdvisor(weatherJson, aqJson, units) {
    var c = (weatherJson && weatherJson.current) || {};
    var hr = (weatherJson && weatherJson.hourly) || {};
    var aqc = (aqJson && aqJson.current) || {};
    var f = units === 'f';
    var toC = function (v) { return f && v != null ? (v - 32) / 1.8 : v; };
    var toKmh = function (v) { return f && v != null ? v * 1.60934 : v; };

    var tC = toC(c.temperature_2m != null ? c.temperature_2m : (f ? 68 : 20));
    var dpC = toC(c.dew_point_2m != null ? c.dew_point_2m : tC - 6);
    var windKmh = toKmh(c.wind_speed_10m != null ? c.wind_speed_10m : 10);
    var rad = c.shortwave_radiation != null ? c.shortwave_radiation : 250;
    var aqi = aqc.us_aqi != null ? Math.round(aqc.us_aqi) : 28;
    var aqiLabel = aqiLabelFor(aqi);

    var pollens = [
      ['Grass', aqc.grass_pollen || 0],
      ['Birch', aqc.birch_pollen || 0],
      ['Ragweed', aqc.ragweed_pollen || 0],
      ['Alder', aqc.alder_pollen || 0]
    ].sort(function (a, b) { return b[1] - a[1]; });
    var topPollen = pollens[0][1] >= 15 ? { name: pollens[0][0], val: Math.round(pollens[0][1]) } : null;

    var times = hr.time || [];
    var idx0 = Math.max(0, times.findIndex(function (t) { return c.time && t.slice(0, 13) === c.time.slice(0, 13); }));
    var nextIdx = [];
    for (var k = 0; k < 12 && idx0 + k < times.length; k++) nextIdx.push(idx0 + k);

    var isComfortable = function (tc, dpc, prob, aqiV, polV) {
      return tc >= 13 && tc <= 26 && dpc < 17 && prob < 40 && aqiV < 75 && polV < 60;
    };

    var curProb = (hr.precipitation_probability && hr.precipitation_probability[idx0]) || 0;
    var polMax = pollens[0][1];
    var nowGood = isComfortable(tC, dpC, curProb, aqi, polMax);

    var bestWindow = null;
    for (var j = 1; j < nextIdx.length; j++) {
      var ii = nextIdx[j];
      var ht = toC(hr.temperature_2m ? hr.temperature_2m[ii] : (f ? 68 : 20));
      var hdp = toC(hr.dew_point_2m ? hr.dew_point_2m[ii] : ht - 6);
      var hp = (hr.precipitation_probability && hr.precipitation_probability[ii]) || 0;
      if (isComfortable(ht, hdp, hp, aqi, polMax)) {
        bestWindow = times[ii].slice(11, 16);
        break;
      }
    }

    var reasons = [];
    if (tC < 13) reasons.push('chilly outside');
    if (tC > 26) reasons.push('warm outside');
    if (dpC >= 17) reasons.push('muggy air');
    if (curProb >= 40) reasons.push('rain likely');
    if (aqi >= 75) reasons.push('elevated AQI (' + aqi + ')');
    if (polMax >= 60) reasons.push('high ' + pollens[0][0].toLowerCase() + ' pollen');

    var verdict = nowGood ? 'open' : (bestWindow ? 'wait' : 'close');
    var title = verdict === 'open' ? 'Open windows now'
      : verdict === 'wait' ? 'Open windows around ' + bestWindow
      : 'Keep windows closed';
    var detail = verdict === 'open'
      ? 'Comfortable temp, low humidity & ' + aqiLabel.toLowerCase() + ' air (AQI ' + aqi + ')'
      : (reasons.length ? reasons.slice(0, 2).join(' · ') : 'Suboptimal outdoor air');

    var spread = Math.max(0, tC - dpC);
    var dryScore = spread * 1.1 + windKmh * 0.25 + rad / 140;
    var rainSoon = nextIdx.slice(0, 4).some(function (ii) { return ((hr.precipitation_probability && hr.precipitation_probability[ii]) || 0) >= 45; });
    var dryingHours = rainSoon ? null : Math.round(clamp(10 - dryScore * 0.45, 1.5, 9) * 10) / 10;
    var dryingLabel = rainSoon ? 'Skip line-drying (rain risk)'
      : dryingHours <= 3 ? 'Fast drying (~' + dryingHours + 'h)'
      : dryingHours <= 5.5 ? 'Moderate drying (~' + dryingHours + 'h)'
      : 'Slow drying (~' + dryingHours + 'h)';

    return {
      verdict: verdict,
      title: title,
      detail: detail,
      bestWindow: bestWindow,
      aqi: aqi,
      aqiLabel: aqiLabel,
      topPollen: topPollen,
      dryingHours: dryingHours,
      dryingLabel: dryingLabel
    };
  }

  /* ================= Mix & Match Selector ================= */
  function validIds() {
    return PULSE_MODULES.map(function (m) { return m.id; });
  }

  function pickPulseModules(cfg, prevIds, rng) {
    var rand = typeof rng === 'function' ? rng : Math.random;
    var all = validIds();
    var c = Object.assign({}, PULSE_DEF, cfg || {});
    if (c.mode === 'single') {
      var sid = all.indexOf(c.singleId) >= 0 ? c.singleId : 'oracle';
      return [sid];
    }
    var pool = Array.isArray(c.pool) ? c.pool.filter(function (id, i, a) { return all.indexOf(id) >= 0 && a.indexOf(id) === i; }) : [];
    if (!pool.length) pool = all.slice();

    var want = clamp(parseInt(c.count, 10) || 2, 2, 3);
    want = Math.min(want, pool.length);

    var prev = Array.isArray(prevIds) ? prevIds : [];
    var fresh = pool.filter(function (id) { return prev.indexOf(id) < 0; });
    var stale = pool.filter(function (id) { return prev.indexOf(id) >= 0; });

    var shuffle = function (arr) {
      var a = arr.slice();
      for (var i = a.length - 1; i > 0; i--) {
        var j = Math.floor(rand() * (i + 1));
        var tmp = a[i]; a[i] = a[j]; a[j] = tmp;
      }
      return a;
    };

    return shuffle(fresh).concat(shuffle(stale)).slice(0, want);
  }

  /* ================= Share Link Codec (Hash-only, private) ================= */
  function toBase64Url(str) {
    var bytes = typeof TextEncoder !== 'undefined'
      ? new TextEncoder().encode(str)
      : Buffer.from(str, 'utf8');
    var bin = '';
    for (var i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    var b64 = typeof btoa === 'function' ? btoa(bin) : Buffer.from(bytes).toString('base64');
    return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function fromBase64Url(b64u) {
    var b64 = b64u.replace(/-/g, '+').replace(/_/g, '/');
    while (b64.length % 4) b64 += '=';
    if (typeof atob === 'function') {
      var bin = atob(b64);
      var bytes = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return new TextDecoder().decode(bytes);
    }
    return Buffer.from(b64, 'base64').toString('utf8');
  }

  function encodeShareConfig(settings, tvMode, includeCity) {
    var s = settings || {};
    var p = Object.assign({}, PULSE_DEF, s.pulse || {});
    var mask = 0;
    var all = validIds();
    (p.pool || all).forEach(function (id) {
      var idx = all.indexOf(id);
      if (idx >= 0) mask |= (1 << idx);
    });
    if (!mask) mask = (1 << all.length) - 1;

    var bgIds = BG_MODES.map(function (b) { return b.id; });
    var bgIdx = Math.max(0, bgIds.indexOf(s.bg || 'sky'));
    var flags = (s.clock === '12' ? 1 : 0) | (s.units === 'f' ? 2 : 0) | (tvMode ? 4 : 0) | (p.feedAdv === false ? 0 : 8) | ((bgIdx & 7) << 4);
    var singleIdx = Math.max(0, all.indexOf(p.singleId));
    var arr = [
      flags,
      p.mode === 'single' ? 1 : 0,
      singleIdx,
      clamp(parseInt(p.count, 10) || 2, 2, 3),
      p.rotateMin == null ? 5 : Number(p.rotateMin),
      mask
    ];
    if (includeCity !== false && s.city && s.city.name && isFinite(s.city.lat) && isFinite(s.city.lon)) {
      arr.push(String(s.city.name).slice(0, 48));
      arr.push(Math.round(s.city.lat * 10000) / 10000);
      arr.push(Math.round(s.city.lon * 10000) / 10000);
      if (s.city.zip) arr.push(String(s.city.zip).slice(0, 12));
    }
    return 'wd=' + toBase64Url(JSON.stringify(arr));
  }

  function decodeShareConfig(hashStr) {
    if (!hashStr || typeof hashStr !== 'string') return null;
    var clean = hashStr.replace(/^#/, '');
    var m = clean.match(/(?:^|&)wd=([A-Za-z0-9\-_]+)/);
    if (!m) {
      if (/(?:^|&)tv=1(?:&|$)/.test(clean)) return { tv: true };
      return null;
    }
    try {
      var o = JSON.parse(fromBase64Url(m[1]));
      if (!o || typeof o !== 'object') return null;
      var all = validIds();
      var pool = [];
      var mask;
      var out;
      if (Array.isArray(o)) {
        var flags = Number(o[0]) || 0;
        mask = typeof o[5] === 'number' ? o[5] : ((1 << all.length) - 1);
        for (var i = 0; i < all.length; i++) if (mask & (1 << i)) pool.push(all[i]);
        if (!pool.length) pool = all.slice();
        var sIdx = clamp(parseInt(o[2], 10) || 0, 0, all.length - 1);
        var bgIdx = (flags >> 4) & 7;
        out = {
          clock: (flags & 1) ? '12' : '24',
          units: (flags & 2) ? 'f' : 'c',
          tv: !!(flags & 4),
          bg: (BG_MODES[bgIdx] && BG_MODES[bgIdx].id) || 'sky',
          pulse: {
            mode: o[1] ? 'single' : 'mix',
            singleId: all[sIdx] || 'oracle',
            pool: pool,
            count: clamp(parseInt(o[3], 10) || 2, 2, 3),
            rotateMin: [0, 2, 5, 15].indexOf(Number(o[4])) >= 0 ? Number(o[4]) : 5,
            feedAdv: !!(flags & 8)
          }
        };
        if (typeof o[6] === 'string' && isFinite(o[7]) && isFinite(o[8])) {
          out.city = { name: o[6], lat: Number(o[7]), lon: Number(o[8]) };
          if (typeof o[9] === 'string' && o[9]) out.city.zip = o[9];
        }
        return out;
      }
      mask = typeof o.pb === 'number' ? o.pb : ((1 << all.length) - 1);
      for (var j = 0; j < all.length; j++) {
        if (mask & (1 << j)) pool.push(all[j]);
      }
      if (!pool.length) pool = all.slice();

      out = {
        clock: o.cl === '12' ? '12' : '24',
        units: o.u === 'f' ? 'f' : 'c',
        tv: !!o.tv,
        pulse: {
          mode: o.pm === 'single' ? 'single' : 'mix',
          singleId: all.indexOf(o.ps) >= 0 ? o.ps : 'oracle',
          pool: pool,
          count: clamp(parseInt(o.pc, 10) || 2, 2, 3),
          rotateMin: [0, 2, 5, 15].indexOf(Number(o.pr)) >= 0 ? Number(o.pr) : 5,
          feedAdv: o.fa !== 0
        }
      };
      if (typeof o.n === 'string' && isFinite(o.la) && isFinite(o.lo)) {
        out.city = { name: o.n, lat: Number(o.la), lon: Number(o.lo) };
        if (typeof o.z === 'string' && o.z) out.city.zip = o.z;
      }
      return out;
    } catch (e) {
      return null;
    }
  }

  /* ================= Spec-Compliant QR Code SVG (Byte Mode, Level L, V1-V9) ================= */
  var QR_VERS = [
    null,
    { sz: 21, total: 26, ec: 7, blocks: 1, dpb: 19, align: [], ver: 0 },
    { sz: 25, total: 44, ec: 10, blocks: 1, dpb: 34, align: [6, 18], ver: 0 },
    { sz: 29, total: 70, ec: 15, blocks: 1, dpb: 55, align: [6, 22], ver: 0 },
    { sz: 33, total: 100, ec: 20, blocks: 1, dpb: 80, align: [6, 26], ver: 0 },
    { sz: 37, total: 134, ec: 26, blocks: 1, dpb: 108, align: [6, 30], ver: 0 },
    { sz: 41, total: 172, ec: 18, blocks: 2, dpb: 68, align: [6, 34], ver: 0 },
    { sz: 45, total: 196, ec: 20, blocks: 2, dpb: 78, align: [6, 22, 38], ver: 0x07C94 },
    { sz: 49, total: 242, ec: 24, blocks: 2, dpb: 97, align: [6, 24, 42], ver: 0x085BC },
    { sz: 53, total: 292, ec: 30, blocks: 2, dpb: 116, align: [6, 26, 46], ver: 0x09A99 }
  ];
  var QR_FMT_L = [0x77C4, 0x72F3, 0x7DAA, 0x789D, 0x662F, 0x6318, 0x6C41, 0x6976];

  var GF_EXP = new Uint8Array(512);
  var GF_LOG = new Uint8Array(256);
  (function () {
    var x = 1;
    for (var i = 0; i < 255; i++) {
      GF_EXP[i] = x;
      GF_LOG[x] = i;
      x <<= 1;
      if (x & 256) x ^= 0x11d;
    }
    for (var j = 255; j < 512; j++) GF_EXP[j] = GF_EXP[j - 255];
  })();

  function gfMul(a, b) {
    return (a === 0 || b === 0) ? 0 : GF_EXP[GF_LOG[a] + GF_LOG[b]];
  }

  function rsGen(ecLen) {
    var g = [1];
    for (var i = 0; i < ecLen; i++) {
      var next = new Array(g.length + 1).fill(0);
      var root = GF_EXP[i];
      for (var j = 0; j < g.length; j++) {
        next[j] ^= g[j];
        next[j + 1] ^= gfMul(g[j], root);
      }
      g = next;
    }
    return g;
  }

  function rsEncode(data, ecLen) {
    var gen = rsGen(ecLen);
    var res = new Array(ecLen).fill(0);
    for (var i = 0; i < data.length; i++) {
      var factor = data[i] ^ res[0];
      res.shift();
      res.push(0);
      if (factor !== 0) {
        for (var j = 0; j < ecLen; j++) res[j] ^= gfMul(gen[j + 1], factor);
      }
    }
    return res;
  }

  function qrMaskFn(mask, r, c) {
    switch (mask) {
      case 0: return (r + c) % 2 === 0;
      case 1: return r % 2 === 0;
      case 2: return c % 3 === 0;
      case 3: return (r + c) % 3 === 0;
      case 4: return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
      case 5: return ((r * c) % 2 + (r * c) % 3) === 0;
      case 6: return (((r * c) % 2 + (r * c) % 3) % 2) === 0;
      default: return (((r + c) % 2 + (r * c) % 3) % 2) === 0;
    }
  }

  function qrPenalty(mat, sz) {
    var pen = 0, r, c, run, prev, bit;
    for (r = 0; r < sz; r++) {
      run = 0; prev = -1;
      for (c = 0; c < sz; c++) {
        bit = mat[r][c];
        if (bit === prev) { run++; if (run === 5) pen += 3; else if (run > 5) pen++; }
        else { prev = bit; run = 1; }
      }
    }
    for (c = 0; c < sz; c++) {
      run = 0; prev = -1;
      for (r = 0; r < sz; r++) {
        bit = mat[r][c];
        if (bit === prev) { run++; if (run === 5) pen += 3; else if (run > 5) pen++; }
        else { prev = bit; run = 1; }
      }
    }
    for (r = 0; r < sz - 1; r++) {
      for (c = 0; c < sz - 1; c++) {
        var b = mat[r][c];
        if (b === mat[r][c + 1] && b === mat[r + 1][c] && b === mat[r + 1][c + 1]) pen += 3;
      }
    }
    return pen;
  }

  function makeQrSvg(text) {
    if (!text || typeof text !== 'string') return null;
    var bytes = typeof TextEncoder !== 'undefined'
      ? Array.from(new TextEncoder().encode(text))
      : Array.from(Buffer.from(text, 'utf8'));

    var verIdx = -1;
    for (var v = 1; v < QR_VERS.length; v++) {
      var capBytes = QR_VERS[v].blocks * QR_VERS[v].dpb - 2;
      if (bytes.length <= capBytes) { verIdx = v; break; }
    }
    if (verIdx < 0) return null;

    var spec = QR_VERS[verIdx];
    var totalDataBytes = spec.blocks * spec.dpb;
    var bits = [];
    var pushBits = function (val, len) {
      for (var i = len - 1; i >= 0; i--) bits.push((val >> i) & 1);
    };
    pushBits(4, 4);               // Byte mode
    pushBits(bytes.length, 8);    // 8-bit length for V1..V9
    for (var i = 0; i < bytes.length; i++) pushBits(bytes[i], 8);
    var maxBits = totalDataBytes * 8;
    var term = Math.min(4, maxBits - bits.length);
    for (var t = 0; t < term; t++) bits.push(0);
    while (bits.length % 8 !== 0) bits.push(0);
    var pads = [0xEC, 0x11], pi = 0;
    while (bits.length < maxBits) { pushBits(pads[pi & 1], 8); pi++; }

    var dataCW = [];
    for (var b = 0; b < bits.length; b += 8) {
      var val = 0;
      for (var k = 0; k < 8; k++) val = (val << 1) | bits[b + k];
      dataCW.push(val);
    }

    var dBlocks = [], ecBlocks = [];
    for (var blk = 0; blk < spec.blocks; blk++) {
      var slice = dataCW.slice(blk * spec.dpb, (blk + 1) * spec.dpb);
      dBlocks.push(slice);
      ecBlocks.push(rsEncode(slice, spec.ec));
    }

    var streamBits = [];
    for (var idx = 0; idx < spec.dpb; idx++) {
      for (var b1 = 0; b1 < spec.blocks; b1++) {
        for (var bit1 = 7; bit1 >= 0; bit1--) streamBits.push((dBlocks[b1][idx] >> bit1) & 1);
      }
    }
    for (var ecIdx = 0; ecIdx < spec.ec; ecIdx++) {
      for (var b2 = 0; b2 < spec.blocks; b2++) {
        for (var bit2 = 7; bit2 >= 0; bit2--) streamBits.push((ecBlocks[b2][ecIdx] >> bit2) & 1);
      }
    }

    var sz = spec.sz;
    var mat = [];
    var isFn = [];
    for (var r = 0; r < sz; r++) {
      mat.push(new Int8Array(sz));
      isFn.push(new Uint8Array(sz));
    }

    var setFn = function (rr, cc, val) {
      if (rr >= 0 && rr < sz && cc >= 0 && cc < sz) {
        mat[rr][cc] = val ? 1 : 0;
        isFn[rr][cc] = 1;
      }
    };

    var placeFinder = function (r0, c0) {
      for (var dr = -1; dr <= 7; dr++) {
        for (var dc = -1; dc <= 7; dc++) {
          var on = (dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6) &&
            (dr === 0 || dr === 6 || dc === 0 || dc === 6 || (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4));
          setFn(r0 + dr, c0 + dc, on ? 1 : 0);
        }
      }
    };
    placeFinder(0, 0);
    placeFinder(0, sz - 7);
    placeFinder(sz - 7, 0);

    for (var m = 8; m < sz - 8; m++) {
      setFn(6, m, m % 2 === 0 ? 1 : 0);
      setFn(m, 6, m % 2 === 0 ? 1 : 0);
    }

    // Alignment patterns
    var ap = spec.align;
    for (var ai = 0; ai < ap.length; ai++) {
      for (var aj = 0; aj < ap.length; aj++) {
        var ar = ap[ai], ac = ap[aj];
        if ((ar === 6 && (ac === 6 || ac === sz - 7)) || (ar === sz - 7 && ac === 6)) continue;
        for (var dr2 = -2; dr2 <= 2; dr2++) {
          for (var dc2 = -2; dc2 <= 2; dc2++) {
            var dmax = Math.max(Math.abs(dr2), Math.abs(dc2));
            setFn(ar + dr2, ac + dc2, dmax === 2 || dmax === 0 ? 1 : 0);
          }
        }
      }
    }

    // Dark module & reserve format info
    setFn(4 * verIdx + 9, 8, 1);
    for (var f = 0; f <= 8; f++) {
      if (f !== 6) { setFn(8, f, 0); setFn(f, 8, 0); }
    }
    for (var f2 = 0; f2 < 8; f2++) {
      setFn(8, sz - 1 - f2, 0);
      if (f2 < 7) setFn(sz - 1 - f2, 8, 0);
    }

    // Reserve & place version info for V7+
    if (verIdx >= 7) {
      for (var vi = 0; vi < 18; vi++) {
        var vr = Math.floor(vi / 3), vc = sz - 11 + (vi % 3);
        var vbit = (spec.ver >> vi) & 1;
        setFn(vr, vc, vbit);
        setFn(vc, vr, vbit);
      }
    }

    // Fill data bits in zigzag columns
    var bitPos = 0, up = true;
    for (var col = sz - 1; col >= 1; col -= 2) {
      if (col === 6) col--;
      for (var step = 0; step < sz; step++) {
        var rr = up ? sz - 1 - step : step;
        for (var dx = 0; dx < 2; dx++) {
          var cc = col - dx;
          if (!isFn[rr][cc]) {
            mat[rr][cc] = bitPos < streamBits.length ? streamBits[bitPos++] : 0;
          }
        }
      }
      up = !up;
    }

    // Pick best mask 0..7
    var bestMask = 0, bestPen = Infinity;
    for (var mk = 0; mk < 8; mk++) {
      var cand = mat.map(function (row, rr) {
        var out = new Int8Array(sz);
        for (var cc = 0; cc < sz; cc++) {
          out[cc] = isFn[rr][cc] ? row[cc] : (row[cc] ^ (qrMaskFn(mk, rr, cc) ? 1 : 0));
        }
        return out;
      });
      var pen = qrPenalty(cand, sz);
      if (pen < bestPen) { bestPen = pen; bestMask = mk; }
    }

    // Apply winning mask + format bits
    for (var rr2 = 0; rr2 < sz; rr2++) {
      for (var cc2 = 0; cc2 < sz; cc2++) {
        if (!isFn[rr2][cc2] && qrMaskFn(bestMask, rr2, cc2)) mat[rr2][cc2] ^= 1;
      }
    }
    var fmt = QR_FMT_L[bestMask];
    for (var fi = 0; fi < 15; fi++) {
      var fbit = (fmt >> fi) & 1;
      // Copy 1
      if (fi < 6) mat[fi][8] = fbit;
      else if (fi === 6) mat[7][8] = fbit;
      else if (fi === 7) mat[8][8] = fbit;
      else if (fi === 8) mat[8][7] = fbit;
      else mat[8][14 - fi] = fbit;
      // Copy 2
      if (fi < 8) mat[8][sz - 1 - fi] = fbit;
      else mat[sz - 15 + fi][8] = fbit;
    }
    mat[4 * verIdx + 9][8] = 1;

    var q = 4, full = sz + q * 2;
    var path = [];
    for (var pr = 0; pr < sz; pr++) {
      for (var pc = 0; pc < sz; pc++) {
        if (mat[pr][pc]) path.push('M' + (pc + q) + ',' + (pr + q) + 'h1v1h-1z');
      }
    }
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + full + ' ' + full + '" shape-rendering="crispEdges">' +
      '<rect width="' + full + '" height="' + full + '" fill="#fff"/>' +
      '<path fill="#0b1026" d="' + path.join('') + '"/></svg>';
  }

  /* ================= Live Data Fetchers & Cache ================= */
  var memCache = {};
  function getMem(k, ttlMs) {
    var e = memCache[k];
    return e && (Date.now() - e.t < ttlMs) ? e.v : null;
  }
  function setMem(k, v) { memCache[k] = { t: Date.now(), v: v }; return v; }

  function lsGet(k, ttlMs) {
    try {
      var raw = localStorage.getItem(k);
      if (!raw) return null;
      var o = JSON.parse(raw);
      if (ttlMs && Date.now() - o.t > ttlMs) return null;
      return o.v;
    } catch (e) { return null; }
  }
  function lsSet(k, v) {
    try { localStorage.setItem(k, JSON.stringify({ t: Date.now(), v: v })); } catch (e) {}
    return v;
  }

  function fetchJson(url, timeoutMs) {
    var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, timeoutMs || 8000) : null;
    return fetch(url, ctrl ? { signal: ctrl.signal } : undefined).then(function (r) {
      if (timer) clearTimeout(timer);
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    }, function (err) {
      if (timer) clearTimeout(timer);
      throw err;
    });
  }

  function cityKey(lat, lon) { return lat.toFixed(3) + ',' + lon.toFixed(3); }

  /* ================= ZIP / Postal / Neighborhood Geocoding ================= */
  function normPhoton(f) {
    var p = f && f.properties || {}, g = f && f.geometry && f.geometry.coordinates;
    if (!g || g.length < 2) return null;
    var lon = Number(g[0]), lat = Number(g[1]);
    if (!isFinite(lat) || !isFinite(lon)) return null;
    var zip = p.postcode ? String(p.postcode) : (p.osm_value === 'postcode' && p.name ? String(p.name) : '');
    var name = p.city || p.town || p.village || p.locality || (p.osm_value !== 'postcode' ? p.name : '') || zip || 'Location';
    var parts = [];
    if (p.name && p.name !== name && p.name !== zip) parts.push(p.name);
    parts.push(name);
    if (p.state) parts.push(p.state);
    if (zip) parts.push(zip);
    if (p.country && p.country !== 'United States') parts.push(p.country);
    return { name: String(name), zip: zip, label: parts.filter(Boolean).join(', '), lat: lat, lon: lon };
  }

  function dedupePlaces(list) {
    var out = [];
    list.forEach(function (item) {
      if (!item || !isFinite(item.lat) || !isFinite(item.lon)) return;
      var dup = out.findIndex(function (o) { return haversineKm(o.lat, o.lon, item.lat, item.lon) < 1.5; });
      if (dup >= 0) {
        if (!out[dup].zip && item.zip) out[dup] = item;
      } else {
        out.push(item);
      }
    });
    return out.slice(0, 6);
  }

  function searchLocation(query) {
    var q = String(query || '').trim();
    if (q.length < 2) return Promise.resolve([]);
    var isUsZip = /^\d{5}$/.test(q);
    var pPhoton = fetchJson('https://photon.komoot.io/api/?q=' + encodeURIComponent(q) + '&limit=6')
      .then(function (j) { return ((j && j.features) || []).map(normPhoton).filter(Boolean); })
      .catch(function () { return []; });

    if (isUsZip) {
      var pZip = fetchJson('https://api.zippopotam.us/us/' + q)
        .then(function (j) {
          return ((j && j.places) || []).map(function (pl) {
            var name = pl['place name'] || q;
            var st = pl['state abbreviation'] || pl.state || '';
            return {
              name: name,
              zip: q,
              label: [name, st ? st + ' ' + q : q].filter(Boolean).join(', '),
              lat: Number(pl.latitude),
              lon: Number(pl.longitude)
            };
          });
        }).catch(function () { return []; });
      return Promise.all([pZip, pPhoton]).then(function (res) {
        return dedupePlaces(res[0].concat(res[1]));
      });
    }

    var pMeteo = fetchJson('https://geocoding-api.open-meteo.com/v1/search?count=5&name=' + encodeURIComponent(q))
      .then(function (j) {
        return ((j && j.results) || []).map(function (c) {
          return {
            name: c.name,
            zip: '',
            label: [c.name, c.admin1, c.country].filter(Boolean).join(', '),
            lat: Number(c.latitude),
            lon: Number(c.longitude)
          };
        });
      }).catch(function () { return []; });

    return Promise.all([pPhoton, pMeteo]).then(function (res) {
      return dedupePlaces(res[0].concat(res[1]));
    });
  }

  function reverseLocation(lat, lon) {
    var bdcFallback = function () {
      var u = 'https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=' +
        lat.toFixed(4) + '&longitude=' + lon.toFixed(4) + '&localityLanguage=en';
      return fetchJson(u, 4500).then(function (j) {
        var name = j && (j.city || j.locality || j.principalSubdivision);
        if (!name) return null;
        var label = [name, j.principalSubdivision, j.countryCode].filter(function (v, i, a) { return v && a.indexOf(v) === i; }).join(', ');
        return { name: String(name), zip: (j.postcode && String(j.postcode)) || '', label: label || String(name), lat: lat, lon: lon };
      }).catch(function () { return null; });
    };
    return fetchJson('https://photon.komoot.io/reverse?lat=' + lat + '&lon=' + lon, 4500)
      .then(function (j) {
        var f = j && j.features && j.features[0];
        var res = f ? normPhoton(f) : null;
        return res || bdcFallback();
      })
      .catch(bdcFallback)
      .then(function (res) {
        return res || { name: 'My Location', zip: '', label: 'My Location', lat: lat, lon: lon };
      });
  }

  function mergeSettings(defaults, saved) {
    var base = defaults && typeof defaults === 'object' ? defaults : {};
    var src = saved && typeof saved === 'object' ? saved : {};
    var out = Object.assign({}, base, src);
    var deepKeys = ['pulse', 'fold', 'pos', 'z', 'areas', 'hide'];
    for (var i = 0; i < deepKeys.length; i++) {
      var k = deepKeys[i];
      var bVal = base[k], sVal = src[k];
      if (bVal && typeof bVal === 'object' && !Array.isArray(bVal)) {
        out[k] = Object.assign({}, bVal, sVal && typeof sVal === 'object' && !Array.isArray(sVal) ? sVal : {});
      }
    }
    if (out.pulse && typeof out.pulse === 'object' && Array.isArray(out.pulse.pool)) {
      out.pulse.pool = out.pulse.pool.slice();
    }
    if (Array.isArray(out.notes)) out.notes = out.notes.slice();
    if (Array.isArray(out.pulseActive)) out.pulseActive = out.pulseActive.slice();
    return out;
  }

  function isMobileDevice(ua, coarsePointer, maxTouch) {
    var hasNav = typeof navigator !== 'undefined';
    var s = ua !== undefined ? String(ua || '') : (hasNav ? String(navigator.userAgent || '') : '');
    var cp = coarsePointer !== undefined ? !!coarsePointer : (typeof matchMedia === 'function' && matchMedia('(pointer:coarse)').matches);
    var mt = maxTouch !== undefined ? maxTouch : (hasNav ? (navigator.maxTouchPoints || 0) : 0);
    return /Android|iPhone|iPad|iPod|Mobile|Tablet/i.test(s) || !!(cp && (mt == null || mt > 0));
  }

  function shouldAutoTrackLocation(cfg, isMobile) {
    return !!(cfg && cfg.autoLoc && (!cfg.autoLocMobileOnly || isMobile));
  }

  function shouldRefreshForMove(prevCity, lat, lon, minMiles) {
    if (!isFinite(lat) || !isFinite(lon)) return false;
    if (!prevCity || !isFinite(prevCity.lat) || !isFinite(prevCity.lon)) return true;
    var threshKm = Math.max(0.25, Number(minMiles) || 3) * 1.60934;
    return haversineKm(prevCity.lat, prevCity.lon, lat, lon) >= threshKm;
  }

  /* ================= Pure SVG Micro-Visualizations ================= */
  var _svgUid = 0;

  function svgMoonOrb(phase, illum, size) {
    var sz = size || 64;
    var uid = 'mo' + (++_svgUid);
    var p = phase == null ? 0.5 : (((phase % 1) + 1) % 1);
    var il = illum == null ? Math.round(((1 - Math.cos(p * 2 * Math.PI)) / 2) * 100) : illum;
    var cx = 32, cy = 32, r = 21;
    var k = Math.cos(p * 2 * Math.PI);
    var sgn = p <= 0.5 ? 1 : -1;
    var pts = [];
    for (var i = 0; i <= 24; i++) {
      var a = -Math.PI / 2 + (i / 24) * Math.PI;
      pts.push((cx + sgn * r * Math.cos(a)).toFixed(2) + ',' + (cy + r * Math.sin(a)).toFixed(2));
    }
    for (var j = 24; j >= 0; j--) {
      var a2 = -Math.PI / 2 + (j / 24) * Math.PI;
      pts.push((cx + sgn * k * r * Math.cos(a2)).toFixed(2) + ',' + (cy + r * Math.sin(a2)).toFixed(2));
    }
    var halo = (0.18 + (il / 100) * 0.36).toFixed(2);
    return '<svg width="' + sz + '" height="' + sz + '" viewBox="0 0 64 64" aria-hidden="true">' +
      '<defs><radialGradient id="' + uid + '"><stop offset="0%" stop-color="#e8f0ff" stop-opacity="' + halo + '"/><stop offset="100%" stop-color="#e8f0ff" stop-opacity="0"/></radialGradient></defs>' +
      '<circle cx="32" cy="32" r="31" fill="url(#' + uid + ')"/>' +
      '<circle cx="32" cy="32" r="21" fill="#161f38" stroke="rgba(255,255,255,.16)" stroke-width="1"/>' +
      '<polygon points="' + pts.join(' ') + '" fill="#f4ecd8"/>' +
      '<circle cx="25" cy="26" r="3.2" fill="rgba(160,150,130,.22)"/>' +
      '<circle cx="38" cy="37" r="4.5" fill="rgba(160,150,130,.18)"/>' +
      '<circle cx="36" cy="23" r="2.1" fill="rgba(160,150,130,.2)"/>' +
      '</svg>';
  }

  function svgSunsetArc(score, size) {
    var sc = clamp(Math.round(score == null ? 50 : score), 0, 100);
    var uid = 'sa' + (++_svgUid);
    var w = size || 104, h = Math.round(w * 0.62);
    var cx = 55, cy = 54, r = 40;
    var ang = Math.PI - (sc / 100) * Math.PI;
    var ex = cx + r * Math.cos(ang);
    var ey = cy - r * Math.sin(ang);
    var track = 'M' + (cx - r) + ',' + cy + ' A' + r + ',' + r + ' 0 0 1 ' + (cx + r) + ',' + cy;
    var prog = sc <= 1 ? '' : 'M' + (cx - r) + ',' + cy + ' A' + r + ',' + r + ' 0 0 1 ' + ex.toFixed(2) + ',' + ey.toFixed(2);
    return '<svg width="' + w + '" height="' + h + '" viewBox="0 0 110 68" aria-hidden="true">' +
      '<defs><linearGradient id="' + uid + '" x1="0%" y1="0%" x2="100%" y2="0%">' +
      '<stop offset="0%" stop-color="#5a4ba8"/><stop offset="45%" stop-color="#e05d7b"/><stop offset="80%" stop-color="#ff9b52"/><stop offset="100%" stop-color="#ffe085"/></linearGradient></defs>' +
      '<path d="' + track + '" fill="none" stroke="rgba(255,255,255,.12)" stroke-width="7" stroke-linecap="round"/>' +
      (prog ? '<path d="' + prog + '" fill="none" stroke="url(#' + uid + ')" stroke-width="7" stroke-linecap="round"/>' : '') +
      '<circle cx="' + ex.toFixed(2) + '" cy="' + ey.toFixed(2) + '" r="4.5" fill="#fff2cc" stroke="#ff9b52" stroke-width="2"/>' +
      '<text x="55" y="49" text-anchor="middle" fill="#fff" font-size="20" font-weight="600" font-family="system-ui,sans-serif">' + sc + '</text>' +
      '<text x="55" y="62" text-anchor="middle" fill="rgba(255,255,255,.65)" font-size="8.5" letter-spacing="1.2" font-family="system-ui,sans-serif">SUNSET</text>' +
      '</svg>';
  }

  function svgRadarScope(points, size, accent, orbitArc) {
    var sz = size || 88;
    var col = accent || '#6fd8ff';
    var cx = 50, cy = 50, R = 42;
    var blips = (points || []).map(function (pt, idx) {
      var brg = ((pt.bearing || 0) * Math.PI) / 180;
      var frac = clamp(pt.radius == null ? 0.55 : pt.radius, 0.16, 0.9);
      var bx = cx + Math.sin(brg) * R * frac;
      var by = cy - Math.cos(brg) * R * frac;
      var lbl = pt.label ? '<text x="' + bx.toFixed(1) + '" y="' + (by - 5.5).toFixed(1) + '" text-anchor="middle" fill="#fff" font-size="7.5" font-weight="600" font-family="system-ui,sans-serif">' + String(pt.label).replace(/[<>&"]/g, '') + '</text>' : '';
      return '<circle cx="' + bx.toFixed(1) + '" cy="' + by.toFixed(1) + '" r="' + (idx === 0 ? 5.5 : 3.8) + '" fill="' + col + '" fill-opacity=".26"/>' +
        '<circle cx="' + bx.toFixed(1) + '" cy="' + by.toFixed(1) + '" r="' + (idx === 0 ? 2.8 : 2.1) + '" fill="' + (pt.color || col) + '"/>' + lbl;
    }).join('');
    var orb = orbitArc
      ? '<path d="M12 68 Q48 18 88 32" fill="none" stroke="' + col + '" stroke-opacity=".42" stroke-width="1.3" stroke-dasharray="3 3"/>'
      : '';
    return '<svg width="' + sz + '" height="' + sz + '" viewBox="0 0 100 100" aria-hidden="true">' +
      '<circle cx="50" cy="50" r="42" fill="rgba(255,255,255,.03)" stroke="rgba(255,255,255,.16)" stroke-width="1"/>' +
      '<circle cx="50" cy="50" r="28" fill="none" stroke="rgba(255,255,255,.11)" stroke-width="1" stroke-dasharray="2 3"/>' +
      '<circle cx="50" cy="50" r="14" fill="none" stroke="rgba(255,255,255,.11)" stroke-width="1" stroke-dasharray="2 3"/>' +
      '<line x1="50" y1="8" x2="50" y2="92" stroke="rgba(255,255,255,.08)" stroke-width="1"/>' +
      '<line x1="8" y1="50" x2="92" y2="50" stroke="rgba(255,255,255,.08)" stroke-width="1"/>' +
      '<text x="50" y="15" text-anchor="middle" fill="rgba(255,255,255,.55)" font-size="7.5" font-family="system-ui,sans-serif">N</text>' +
      orb +
      '<circle cx="50" cy="50" r="2.2" fill="rgba(255,255,255,.7)"/>' +
      blips +
      '</svg>';
  }

  function svgRiverWave(series) {
    var vals = Array.isArray(series) ? series.filter(function (v) { return isFinite(v); }) : [];
    if (vals.length < 2) vals = [10, 10.2, 10.1, 10.3];
    var uid = 'rw' + (++_svgUid);
    var lo = Math.min.apply(null, vals), hi = Math.max.apply(null, vals);
    var span = Math.max(hi - lo, hi * 0.12, 0.5);
    var w = 116, h = 32, n = vals.length;
    var pts = vals.map(function (v, i) {
      var x = 4 + (i / (n - 1)) * (w - 8);
      var y = 26 - ((v - lo) / span) * 18;
      return [x, y];
    });
    var d = 'M' + pts[0][0].toFixed(1) + ',' + pts[0][1].toFixed(1);
    for (var i = 1; i < n; i++) {
      var mx = ((pts[i - 1][0] + pts[i][0]) / 2).toFixed(1);
      d += ' C' + mx + ',' + pts[i - 1][1].toFixed(1) + ' ' + mx + ',' + pts[i][1].toFixed(1) + ' ' + pts[i][0].toFixed(1) + ',' + pts[i][1].toFixed(1);
    }
    var area = d + ' L' + pts[n - 1][0].toFixed(1) + ',32 L' + pts[0][0].toFixed(1) + ',32 Z';
    var midIdx = Math.min(n - 1, Math.floor(n / 2));
    var ep = pts[midIdx];
    return '<svg width="116" height="32" viewBox="0 0 116 32" aria-hidden="true">' +
      '<defs><linearGradient id="' + uid + '" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#6fd8ff" stop-opacity=".42"/><stop offset="100%" stop-color="#6fd8ff" stop-opacity="0"/></linearGradient></defs>' +
      '<path d="' + area + '" fill="url(#' + uid + ')"/>' +
      '<path d="' + d + '" fill="none" stroke="#7ce0ff" stroke-width="2" stroke-linecap="round"/>' +
      '<circle cx="' + ep[0].toFixed(1) + '" cy="' + ep[1].toFixed(1) + '" r="2.8" fill="#fff" stroke="#6fd8ff" stroke-width="1.5"/>' +
      '</svg>';
  }

  function svgWindowGlyph(verdict) {
    var col = verdict === 'open' ? '#7ee2a8' : verdict === 'wait' ? '#ffd58a' : '#ff9b9b';
    var extra = verdict === 'open'
      ? '<path d="M24 14 Q30 11 35 14 M25 20 Q31 17 36 20 M24 26 Q30 23 35 26" fill="none" stroke="#7ee2a8" stroke-width="1.8" stroke-linecap="round"/>'
      : verdict === 'wait'
      ? '<circle cx="30" cy="20" r="6" fill="none" stroke="#ffd58a" stroke-width="1.8"/><path d="M30 17v3.5l2.5 1.5" fill="none" stroke="#ffd58a" stroke-width="1.6" stroke-linecap="round"/>'
      : '<line x1="12" y1="12" x2="28" y2="28" stroke="#ff9b9b" stroke-width="1.8" stroke-linecap="round"/>';
    return '<svg width="40" height="40" viewBox="0 0 40 40" aria-hidden="true">' +
      '<rect x="6" y="7" width="20" height="26" rx="3" fill="rgba(255,255,255,.06)" stroke="' + col + '" stroke-width="1.8"/>' +
      '<line x1="16" y1="7" x2="16" y2="33" stroke="' + col + '" stroke-opacity=".45" stroke-width="1.2"/>' +
      '<line x1="6" y1="20" x2="26" y2="20" stroke="' + col + '" stroke-opacity=".45" stroke-width="1.2"/>' +
      extra +
      '</svg>';
  }

  function fetchAirQuality(lat, lon) {
    var k = 'aq:' + cityKey(lat, lon);
    var c = getMem(k, 30 * 60000);
    if (c) return Promise.resolve(c);
    var u = 'https://air-quality-api.open-meteo.com/v1/air-quality?latitude=' + lat + '&longitude=' + lon +
      '&current=us_aqi,pm2_5,dust,alder_pollen,birch_pollen,grass_pollen,ragweed_pollen&hourly=us_aqi,pm2_5&forecast_days=1';
    return fetchJson(u).then(function (j) { return setMem(k, j); }).catch(function () { return null; });
  }

  function fetchKp() {
    var k = 'kp';
    var c = getMem(k, 30 * 60000);
    if (c != null) return Promise.resolve(c);
    return fetchJson('https://services.swpc.noaa.gov/products/noaa-planetary-k-index.json')
      .then(function (rows) {
        if (!Array.isArray(rows) || rows.length < 2) return null;
        var last = rows[rows.length - 1];
        var kp = parseFloat(last[1]);
        return isFinite(kp) ? setMem(k, kp) : null;
      }).catch(function () { return null; });
  }

  function fetchIss(lat, lon, cloudCover) {
    var k = 'iss:' + cityKey(lat, lon);
    var c = getMem(k, 2 * 60000);
    if (c) return Promise.resolve(c);
    var pIss = fetchJson('https://api.wheretheiss.at/v1/satellites/25544').catch(function () { return null; });
    var ck = 'iss:tle';
    var tleC = getMem(ck, 6 * 3600000);
    var pTle = tleC ? Promise.resolve(tleC) : fetchJson('https://celestrak.org/NORAD/elements/gp.php?CATNR=25544&FORMAT=json')
      .then(function (arr) { return Array.isArray(arr) && arr[0] ? setMem(ck, arr[0]) : null; })
      .catch(function () { return null; });

    return Promise.all([pIss, pTle]).then(function (res) {
      var iss = res[0], tle = res[1];
      if (!iss || !isFinite(iss.latitude)) return null;
      var distKm = haversineKm(lat, lon, iss.latitude, iss.longitude);
      var brg = bearingDeg(lat, lon, iss.latitude, iss.longitude);
      var sunlit = iss.visibility === 'daylight';
      var near = distKm <= 2200;
      var cc = cloudCover == null ? 40 : cloudCover;
      var visibleNote = near && sunlit && cc < 55
        ? 'Potentially visible in clear twilight'
        : near ? 'Overhead range (' + Math.round(cc) + '% cloud)'
        : 'Orbiting at ' + Math.round(iss.altitude) + ' km';
      var out = {
        distKm: distKm,
        bearing: brg,
        dir: compassPoint(brg),
        altKm: Math.round(iss.altitude),
        velKmh: Math.round(iss.velocity),
        sunlit: sunlit,
        near: near,
        visibleNote: visibleNote,
        inclination: tle && tle.INCLINATION ? Number(tle.INCLINATION).toFixed(1) + '°' : '51.6°',
        orbitsPerDay: tle && tle.MEAN_MOTION ? Number(tle.MEAN_MOTION).toFixed(1) : '15.5'
      };
      return setMem(k, out);
    });
  }

  function fetchWildlife(lat, lon, isWet) {
    var k = 'wild:' + cityKey(lat, lon);
    var cached = getMem(k, 3 * 3600000);
    var weight = function (items) {
      var wetGroups = { Fungi: 1, Amphibia: 1, Mollusca: 1 };
      var dryGroups = { Aves: 1, Insecta: 1, Mammalia: 1 };
      return items.slice().sort(function (a, b) {
        var wa = (isWet && wetGroups[a.group]) || (!isWet && dryGroups[a.group]) ? 1 : 0;
        var wb = (isWet && wetGroups[b.group]) || (!isWet && dryGroups[b.group]) ? 1 : 0;
        if (wb !== wa) return wb - wa;
        return a.distKm - b.distKm;
      });
    };
    if (cached) return Promise.resolve(weight(cached));

    var d = new Date(Date.now() - 21 * 86400000).toISOString().slice(0, 10);
    var queryRadius = function (radKm) {
      var u = 'https://api.inaturalist.org/v1/observations?lat=' + lat + '&lng=' + lon +
        '&radius=' + radKm + '&quality_grade=research&photos=true&per_page=18&order=desc&order_by=observed_on&d1=' + d;
      return fetchJson(u).then(function (j) {
        var seen = {}, items = [];
        (j.results || []).forEach(function (obs) {
          var tx = obs.taxon || {};
          if (!tx.id || seen[tx.id]) return;
          var ph = obs.photos && obs.photos[0] && obs.photos[0].url;
          if (!ph) return;
          seen[tx.id] = 1;
          var coords = obs.geojson && obs.geojson.coordinates;
          var oLon = coords ? coords[0] : lon;
          var oLat = coords ? coords[1] : lat;
          var distKm = haversineKm(lat, lon, oLat, oLon);
          var brg = bearingDeg(lat, lon, oLat, oLon);
          var obsMs = obs.observed_on ? Date.parse(obs.observed_on + 'T12:00:00Z') : Date.now();
          var daysAgo = Math.max(0, Math.round((Date.now() - obsMs) / 86400000));
          items.push({
            common: tx.preferred_common_name || tx.name || 'Local species',
            latin: tx.name || '',
            group: tx.iconic_taxon_name || 'Nature',
            photo: ph.replace('square', 'medium'),
            thumb: ph.replace('square', 'small'),
            distKm: distKm,
            dir: compassPoint(brg),
            date: obs.observed_on || '',
            daysAgo: daysAgo
          });
        });
        return items;
      });
    };

    return queryRadius(10).then(function (items) {
      if (items.length >= 2) return items;
      return queryRadius(22).then(function (wider) { return wider.length ? wider : items; });
    }).then(function (items) {
      setMem(k, items);
      return weight(items);
    }).catch(function () { return []; });
  }

  function fetchNearby(lat, lon) {
    var ck = 'nearby:' + cityKey(lat, lon);
    var c = getMem(ck, 2 * 3600000);
    if (c) return Promise.resolve(c);

    var wikiU = 'https://en.wikipedia.org/w/api.php?action=query&list=geosearch&gscoord=' + lat + '|' + lon +
      '&gsradius=10000&gslimit=10&format=json&origin=*';
    var floodU = 'https://flood-api.open-meteo.com/v1/flood?latitude=' + lat + '&longitude=' + lon +
      '&daily=river_discharge,river_discharge_mean&past_days=3&forecast_days=3';
    var quakeU = 'https://earthquake.usgs.gov/fdsnws/event/1/query?format=geojson&latitude=' + lat + '&longitude=' + lon +
      '&maxradiuskm=500&limit=3&orderby=time';

    var pWiki = fetchJson(wikiU).then(function (j) {
      var gs = (j && j.query && j.query.geosearch) || [];
      if (!gs.length) return [];
      var top = gs.slice(0, 4);
      return Promise.all(top.map(function (g) {
        return fetchJson('https://en.wikipedia.org/api/rest_v1/page/summary/' + encodeURIComponent(g.title))
          .then(function (s) {
            return {
              title: g.title,
              distKm: g.dist / 1000,
              dir: compassPoint(bearingDeg(lat, lon, g.lat, g.lon)),
              extract: (s && s.extract ? s.extract.split(/(?<=[.!?])\s+/).slice(0, 2).join(' ') : ''),
              photo: (s && s.thumbnail && s.thumbnail.source) || ''
            };
          }).catch(function () {
            return { title: g.title, distKm: g.dist / 1000, dir: compassPoint(bearingDeg(lat, lon, g.lat, g.lon)), extract: '', photo: '' };
          });
      }));
    }).catch(function () { return []; });

    var pFlood = fetchJson(floodU).then(function (j) {
      var d = j && j.daily;
      if (!d || !d.river_discharge) return null;
      var series = d.river_discharge.filter(function (v) { return v != null && isFinite(v); });
      var q = d.river_discharge[3] != null ? d.river_discharge[3] : d.river_discharge[0];
      var qPrev = d.river_discharge[2] != null ? d.river_discharge[2] : q;
      var qMean = d.river_discharge_mean ? d.river_discharge_mean[3] : null;
      if (q == null) return null;
      var trend = q > qPrev * 1.08 ? 'Rising' : q < qPrev * 0.92 ? 'Falling' : 'Steady';
      var ratio = qMean && qMean > 0 ? q / qMean : 1;
      return {
        discharge: Math.round(q * 10) / 10,
        trend: trend,
        ratio: Math.round(ratio * 100) / 100,
        series: series,
        mean: qMean != null ? Math.round(qMean * 10) / 10 : null
      };
    }).catch(function () { return null; });

    var pQuake = fetchJson(quakeU).then(function (j) {
      var f = j && j.features && j.features[0];
      if (!f) return null;
      var p = f.properties || {};
      var coords = f.geometry && f.geometry.coordinates;
      var dKm = coords ? haversineKm(lat, lon, coords[1], coords[0]) : null;
      return {
        mag: p.mag != null ? Number(p.mag).toFixed(1) : '?',
        place: p.place || 'Region',
        distKm: dKm,
        time: p.time || 0
      };
    }).catch(function () { return null; });

    return Promise.all([pWiki, pFlood, pQuake]).then(function (res) {
      return setMem(ck, { landmarks: res[0], river: res[1], quake: res[2] });
    });
  }

  function fetchClimateNormal(lat, lon, todayHighC, units) {
    var now = new Date();
    var dayStr = now.toISOString().slice(0, 10);
    var mmdd = dayStr.slice(5);
    var lsKey = 'homeWallDisplay.clim.' + cityKey(lat, lon) + '.' + dayStr;
    var saved = lsGet(lsKey, 24 * 3600000);
    var computeFrom = function (data) {
      if (!data || data.avgHi == null) return null;
      var hiDisp = units === 'f' ? data.avgHi * 1.8 + 32 : data.avgHi;
      var loDisp = units === 'f' ? data.avgLo * 1.8 + 32 : data.avgLo;
      var todayDisp = todayHighC != null ? (units === 'f' ? todayHighC * 1.8 + 32 : todayHighC) : null;
      var diff = todayDisp != null ? Math.round(todayDisp - hiDisp) : null;
      return {
        avgHi: Math.round(hiDisp),
        avgLo: Math.round(loDisp),
        todayHi: todayDisp != null ? Math.round(todayDisp) : null,
        diff: diff,
        years: data.years
      };
    };
    if (saved) return Promise.resolve(computeFrom(saved));

    var yEnd = now.getUTCFullYear() - 1;
    var yStart = yEnd - 4;
    var u = 'https://archive-api.open-meteo.com/v1/archive?latitude=' + lat + '&longitude=' + lon +
      '&start_date=' + yStart + '-01-01&end_date=' + yEnd + '-12-31&daily=temperature_2m_max,temperature_2m_min&timezone=auto';
    return fetchJson(u).then(function (j) {
      var dl = j && j.daily;
      if (!dl || !dl.time) return null;
      var his = [], los = [];
      for (var i = 0; i < dl.time.length; i++) {
        if (dl.time[i].slice(5) === mmdd && dl.temperature_2m_max[i] != null) {
          his.push(dl.temperature_2m_max[i]);
          los.push(dl.temperature_2m_min[i]);
        }
      }
      if (!his.length) return null;
      var avg = function (a) { return a.reduce(function (s, v) { return s + v; }, 0) / a.length; };
      var raw = lsSet(lsKey, { avgHi: avg(his), avgLo: avg(los), years: his.length });
      return computeFrom(raw);
    }).catch(function () { return null; });
  }

  function fetchParks(lat, lon) {
    var lsKey = 'homeWallDisplay.parks.' + cityKey(lat, lon);
    var saved = lsGet(lsKey, 7 * 24 * 3600000);
    if (saved) return Promise.resolve(saved);
    var u = 'https://photon.komoot.io/api/?q=park&lat=' + lat + '&lon=' + lon + '&limit=12';
    return fetchJson(u).then(function (j) {
      var seen = {}, list = [];
      ((j && j.features) || []).forEach(function (f) {
        var p = f.properties || {}, coords = f.geometry && f.geometry.coordinates;
        if (!p.name || !coords || seen[p.name]) return;
        var dKm = haversineKm(lat, lon, coords[1], coords[0]);
        if (dKm > 18) return;
        seen[p.name] = 1;
        var brg = bearingDeg(lat, lon, coords[1], coords[0]);
        list.push({
          name: p.name,
          kind: p.osm_value || 'park',
          distKm: dKm,
          bearing: brg,
          dir: compassPoint(brg)
        });
      });
      list.sort(function (a, b) { return a.distKm - b.distKm; });
      return lsSet(lsKey, list.slice(0, 4));
    }).catch(function () { return []; });
  }

  function demoPulseData(units, now) {
    var dt = now || new Date();
    var astro = astroState(dt, 41.88, -87.63);
    var sun = sunsetScore(45, 20, 15, 9, 24000);
    var skyN = skyNightScore(22, astro.moonIllum, astro.moonAlt, 3.3, 41.88);
    return {
      astro: astro,
      sky: {
        distKm: 840, bearing: 295, dir: 'WNW', altKm: 418, velKmh: 27580,
        sunlit: true, near: true, visibleNote: 'Demo overhead sweep · sunlit pass',
        inclination: '51.6°', orbitsPerDay: '15.5'
      },
      wild: [
        { common: 'Great Horned Owl', latin: 'Bubo virginianus', group: 'Aves', photo: '', thumb: '', distKm: 2.4, dir: 'NNE', date: dt.toISOString().slice(0, 10), daysAgo: 2 },
        { common: 'Monarch Butterfly', latin: 'Danaus plexippus', group: 'Insecta', photo: '', thumb: '', distKm: 1.1, dir: 'SW', date: dt.toISOString().slice(0, 10), daysAgo: 4 }
      ],
      oracle: { sunset: sun, night: skyN, kp: 3.3 },
      home: {
        verdict: 'open', title: 'Open windows now',
        detail: 'Comfortable temp, low humidity & good air (AQI 28)',
        bestWindow: null, aqi: 28, aqiLabel: 'Good', topPollen: null,
        dryingHours: 2.5, dryingLabel: 'Fast drying (~2.5h)'
      },
      nearby: {
        landmarks: [
          { title: 'Old Water Tower', distKm: 1.9, dir: 'WNW', extract: 'Historic limestone landmark built in 1869 that survived the city fire and anchors the lakeside district.', photo: '' },
          { title: 'Riverwalk Lockhouse', distKm: 3.1, dir: 'ESE', extract: '1930s engineering station regulating flow between the river basin and harbor.', photo: '' }
        ],
        river: { discharge: 42.6, trend: 'Steady', ratio: 1.12, series: [36.2, 38.4, 41.0, 42.6, 44.1, 43.0], mean: 38.0 },
        quake: { mag: '2.8', place: '190 km SSW · Demo Ridge', distKm: 190, time: dt.getTime() - 7200000 }
      },
      climate: { avgHi: units === 'f' ? 54 : 12, avgLo: units === 'f' ? 39 : 4, todayHi: units === 'f' ? 65 : 18, diff: units === 'f' ? 11 : 6, years: 5 },
      walk: [
        { name: 'Lakeside Grove Park', kind: 'park', distKm: 0.9, bearing: 88, dir: 'E' },
        { name: 'Botanic Conservatory', kind: 'garden', distKm: 2.2, bearing: 336, dir: 'NNW' },
        { name: 'Riverfront Trail', kind: 'trail', distKm: 3.0, bearing: 182, dir: 'S' }
      ]
    };
  }

  /* ================= Regional Bounds, City Labels & Precip Effects ================= */
  function regionalBounds(lat, lon, radiusMi, aspect) {
    var r = clamp(Number(radiusMi) || 100, 5, 1000);
    var a = clamp(Number(aspect) || 1.6, 0.35, 3.0);
    var halfXMi = a >= 1 ? r : r * a;
    var halfYMi = a >= 1 ? r / a : r;
    var cosLat = Math.max(0.25, Math.cos(lat * RAD));
    var halfLonDeg = (halfXMi / 69.05) / cosLat;
    var halfLatDeg = halfYMi / 69.05;
    return {
      radiusMi: r,
      aspect: a,
      halfXMi: halfXMi,
      halfYMi: halfYMi,
      halfLatDeg: halfLatDeg,
      halfLonDeg: halfLonDeg,
      north: clamp(lat + halfLatDeg, -85, 85),
      south: clamp(lat - halfLatDeg, -85, 85),
      west: lon - halfLonDeg,
      east: lon + halfLonDeg
    };
  }

  function projectToMap(lat, lon, centerLat, centerLon, radiusMi, aspect) {
    var b = regionalBounds(centerLat, centerLon, radiusMi, aspect);
    var dLon = ((lon - centerLon + 540) % 360) - 180;
    var u = 0.5 + dLon / (2 * b.halfLonDeg);
    var v = 0.5 - (lat - centerLat) / (2 * b.halfLatDeg);
    return {
      u: u,
      v: v,
      inBounds: u >= 0.04 && u <= 0.96 && v >= 0.06 && v <= 0.94
    };
  }

  function declutterMapPlaces(places, centerLat, centerLon, radiusMi, maxCount, excludeName, aspect) {
    if (!Array.isArray(places) || !places.length) return [];
    var cap = maxCount || 18;
    var a = clamp(Number(aspect) || 1.6, 0.35, 3.0);
    var minDu = a < 1 ? 0.14 : 0.095;
    var minDv = a < 1 ? 0.045 : 0.055;
    var ex = excludeName ? String(excludeName).trim().toLowerCase() : '';
    var tierW = { city: 4, town: 3, suburb: 2, village: 2, neighbourhood: 1, hamlet: 1 };
    var cand = [];
    for (var i = 0; i < places.length; i++) {
      var p = places[i];
      if (!p || !p.name || !isFinite(p.lat) || !isFinite(p.lon)) continue;
      var nm = String(p.name).trim();
      if (ex && nm.toLowerCase() === ex) continue;
      var pt = projectToMap(p.lat, p.lon, centerLat, centerLon, radiusMi, a);
      if (!pt.inBounds || Math.hypot((pt.u - 0.5) * Math.min(1, a), (pt.v - 0.5) * Math.min(1, 1 / a)) < 0.055) continue;
      cand.push({
        name: nm,
        lat: Number(p.lat),
        lon: Number(p.lon),
        u: pt.u,
        v: pt.v,
        tier: p.tier || 'town',
        pop: Number(p.pop) || 0,
        _w: tierW[p.tier] || 1
      });
    }
    cand.sort(function (a2, b2) {
      if (b2._w !== a2._w) return b2._w - a2._w;
      return b2.pop - a2.pop;
    });
    var kept = [], seen = {};
    for (var j = 0; j < cand.length && kept.length < cap; j++) {
      var c = cand[j];
      var key = c.name.toLowerCase();
      if (seen[key]) continue;
      var clash = false;
      for (var k = 0; k < kept.length; k++) {
        if (Math.abs(c.u - kept[k].u) < minDu && Math.abs(c.v - kept[k].v) < minDv) {
          clash = true;
          break;
        }
      }
      if (!clash) {
        seen[key] = 1;
        kept.push({ name: c.name, lat: c.lat, lon: c.lon, u: c.u, v: c.v, tier: c.tier, pop: c.pop });
      }
    }
    return kept;
  }

  // Deterministic synthetic regional map (names + offsets in miles from (40, -90))
  // so zooming from 10 to 500 mi reveals outer cities and shifts inner places radially.
  var DEMO_WORLD_PLACES = [
    ['Millbrook', -4.2, 2.8, 'suburb', 12000], ['Eastgate', 5.4, 2.1, 'suburb', 14000],
    ['Brookside', -5.8, -2.5, 'suburb', 11000], ['Hillcrest', 3.9, -3.4, 'suburb', 15000],
    ['Parkside', 0.8, 4.1, 'suburb', 13000], ['Fairview', -7.6, 1.1, 'suburb', 10000],
    ['Southgate', -1.8, -4.4, 'suburb', 9500], ['Meadowbrook', 7.8, -1.6, 'suburb', 8800],
    ['Greenwood', -8.2, 4.3, 'suburb', 9200], ['Riverside', 6.4, 4.6, 'suburb', 11500],
    ['Oakwood', -6.8, -4.8, 'suburb', 8500], ['Sunnyside', 8.4, 0.8, 'suburb', 8100],
    ['Maple Grove', -3.1, 4.9, 'suburb', 9900], ['Westend', -8.8, -1.2, 'suburb', 7800],
    ['Westbrook', -18, 9, 'town', 32000], ['Cedar Ridge', 16, 11, 'town', 28000],
    ['Oak Valley', -14, -10, 'town', 35000], ['Harbor Point', 19, -8, 'town', 41000],
    ['Summit', 4, 13, 'town', 25000], ['Pinehurst', -21, -2, 'town', 22000],
    ['Northfield', -10, 22, 'town', 54000], ['Lakeview', 34, 19, 'town', 62000],
    ['Riverbend', -38, -16, 'town', 48000], ['Clearwater', 29, -24, 'town', 58000],
    ['Stonebridge', -42, 24, 'town', 51000], ['Ashford', 43, 4, 'town', 46000],
    ['Crestview', 5, -26, 'town', 43000], ['Bayshore', -26, 26, 'town', 39000],
    ['Highland', -72, 34, 'city', 135000], ['Redwood', 76, 28, 'city', 148000],
    ['Silverton', -66, -38, 'city', 162000], ['Fairhaven', 68, -32, 'city', 129000],
    ['Kingsbridge', 12, 46, 'city', 118000], ['Suncrest', -22, -48, 'city', 112000],
    ['Port Meridian', -185, 92, 'city', 640000], ['Grand Falls', 175, 108, 'city', 520000],
    ['Canyon Vista', -195, -75, 'city', 480000], ['Lakeport', 165, -96, 'city', 590000],
    ['Northport', -45, 125, 'city', 390000], ['Riverdale', 52, -130, 'city', 430000],
    ['Bay City', -360, 140, 'city', 1450000], ['Heartland', 340, 165, 'city', 1180000],
    ['Ridgemont', -320, -185, 'city', 980000], ['Westport', 385, -155, 'city', 1310000],
    ['Clearview', -145, 225, 'city', 820000], ['Highpoint', 135, -210, 'city', 790000]
  ];

  function demoMapPlaces(radiusMi, aspect) {
    var r = Number(radiusMi) || 100;
    var a = clamp(Number(aspect) || 1.6, 0.35, 3.0);
    var cos40 = Math.cos(40 * RAD);
    var list = DEMO_WORLD_PLACES.map(function (p) {
      return {
        name: p[0],
        lat: 40 + p[2] / 69.05,
        lon: -90 + p[1] / (69.05 * cos40),
        tier: p[3],
        pop: p[4]
      };
    });
    return declutterMapPlaces(list, 40, -90, r, 18, '', a);
  }

  function bigDataCloudFallbackPlaces(lat, lon, b) {
    var rings = [
      [0, 0.65], [0.58, 0.58], [0.75, 0], [0.58, -0.58],
      [0, -0.65], [-0.58, -0.58], [-0.75, 0], [-0.58, 0.58]
    ];
    return Promise.all(rings.map(function (pt) {
      var pLat = clamp(lat + pt[1] * b.halfLatDeg, -85, 85);
      var pLon = ((lon + pt[0] * b.halfLonDeg + 540) % 360) - 180;
      var u = 'https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=' +
        pLat.toFixed(4) + '&longitude=' + pLon.toFixed(4) + '&localityLanguage=en';
      return fetchJson(u, 4500).then(function (j) {
        if (!j) return null;
        var nm = j.city || j.locality;
        if (!nm) return null;
        return {
          name: String(nm),
          lat: pLat,
          lon: pLon,
          tier: j.city ? 'town' : 'suburb',
          pop: 0
        };
      }).catch(function () { return null; });
    })).then(function (arr) {
      return arr.filter(Boolean);
    });
  }

  function fetchMapPlaces(lat, lon, radiusMi, excludeName, aspect) {
    var b = regionalBounds(lat, lon, radiusMi, aspect);
    var ex = excludeName ? String(excludeName).trim().toLowerCase() : '';
    var aTag = Math.round(b.aspect * 10);
    var key = 'homeWallDisplay.places2.' + lat.toFixed(2) + ',' + lon.toFixed(2) + ':' + b.radiusMi + ':a' + aTag + (ex ? ':' + ex : '');
    var mem = getMem(key, 6 * 3600000);
    if (mem && mem.length) return Promise.resolve(mem);
    var saved = lsGet(key, 14 * 86400000);
    if (saved && saved.length) return Promise.resolve(setMem(key, saved));

    var s = b.south.toFixed(3), n = b.north.toFixed(3);
    var w = clamp(b.west, -180, 180).toFixed(3), e = clamp(b.east, -180, 180).toFixed(3);
    var odsUrl = 'https://public.opendatasoft.com/api/explore/v2.1/catalog/datasets/geonames-all-cities-with-a-population-1000/records' +
      '?select=name,population,coordinates&limit=80&order_by=population%20desc&where=' +
      encodeURIComponent('in_bbox(coordinates,' + s + ',' + w + ',' + n + ',' + e + ')');

    var finalize = function (rawList) {
      var clean = declutterMapPlaces(rawList, lat, lon, b.radiusMi, 18, excludeName, b.aspect);
      if (clean.length) {
        lsSet(key, clean);
        setMem(key, clean);
      }
      return clean;
    };

    return fetchJson(odsUrl, 7000)
      .then(function (j) {
        return ((j && j.results) || []).map(function (r) {
          if (!r || !r.coordinates || !isFinite(r.coordinates.lat) || !isFinite(r.coordinates.lon)) return null;
          var pop = Number(r.population) || 0;
          return {
            name: r.name,
            lat: Number(r.coordinates.lat),
            lon: Number(r.coordinates.lon),
            pop: pop,
            tier: pop >= 50000 ? 'city' : 'town'
          };
        }).filter(Boolean);
      }, function () { return []; })
      .then(function (list) {
        if (list.length >= 3) return finalize(list);
        return bigDataCloudFallbackPlaces(lat, lon, b).then(function (fb) {
          return finalize(list.concat(fb));
        });
      })
      .catch(function () { return []; });
  }

  function precipEffectParams(opts) {
    var o = opts || {};
    var snowAmt = clamp(Math.max(o.snow || 0, o.snowCm ? Math.min(1, o.snowCm / 2.5) : 0), 0, 1);
    var rainAmt = clamp(Math.max(o.rain || 0, (o.drizzle || 0) * 0.55, o.precipMm ? Math.min(1, o.precipMm / 6) : 0), 0, 1);
    if (o.tempC != null && o.tempC <= 0 && rainAmt > 0 && snowAmt === 0) {
      snowAmt = rainAmt;
      rainAmt = 0;
    }
    if (rainAmt === 0 && snowAmt === 0 && o.isDemo && !o.isDryDemo) {
      if ((o.gridSnow || 0) > 0.05 && (o.gridSnow || 0) >= (o.gridPrecip || 0) * 0.4) {
        snowAmt = clamp((o.gridSnow || 0) / 3, 0, 0.45);
      } else if ((o.gridPrecip || 0) > 0.05) {
        rainAmt = clamp((o.gridPrecip || 0) / 6, 0, 0.45);
      }
    }
    var nScale = o.night ? 0.5 : 1;
    if (snowAmt >= rainAmt && snowAmt > 0.02) {
      return {
        kind: 'snow',
        intensity: snowAmt,
        count: Math.round((28 + snowAmt * 210) * nScale),
        sizeMin: 0.9,
        sizeMax: +(1.5 + snowAmt * 1.6).toFixed(2),
        alpha: +(0.32 + snowAmt * 0.46).toFixed(2),
        fallSpeed: Math.round(22 + snowAmt * 34),
        rippleMaxCount: 0
      };
    }
    if (rainAmt > 0.02) {
      return {
        kind: 'rain',
        intensity: rainAmt,
        count: Math.round((24 + rainAmt * 220) * nScale),
        dropLen: +(4.5 + rainAmt * 13).toFixed(1),
        dropWidth: +(0.65 + rainAmt * 0.65).toFixed(2),
        dropAlpha: +(0.18 + rainAmt * 0.44).toFixed(2),
        dropSpeed: Math.round(240 + rainAmt * 520),
        rippleMaxCount: Math.round((14 + rainAmt * 56) * (o.night ? 0.55 : 1)),
        rippleMaxR: +(7 + rainAmt * 28).toFixed(1),
        rippleAlpha: +(0.14 + rainAmt * 0.44).toFixed(2),
        rippleLineW: +(0.65 + rainAmt * 0.75).toFixed(2),
        rippleSpeed: +(16 + rainAmt * 38).toFixed(1),
        rippleRings: rainAmt >= 0.65 ? 2 : 1
      };
    }
    return { kind: 'none', intensity: 0, count: 0, rippleMaxCount: 0 };
  }

  function samplePrecipAt(grid, u, v) {
    if (!grid || !grid.precip) return { rain: 0, snow: 0, precip: 0, intensity: 0, active: false };
    var nx = grid.nx || 5, ny = grid.ny || 3;
    var pr = sampleGrid(grid.precip, nx, ny, u, v);
    var rn = sampleGrid(grid.rain || grid.precip, nx, ny, u, v);
    var sn = sampleGrid(grid.snow, nx, ny, u, v);
    var val = Math.max(pr, rn, sn);
    return {
      rain: rn,
      snow: sn,
      precip: pr,
      intensity: clamp(val / 4, 0, 1),
      active: val > 0.08
    };
  }

  /* ================= Regional 5x3 / 3x5 Weather Grid & Contours ================= */
  function sampleGrid(arr, nx, ny, u, v) {
    if (!arr || !arr.length) return 0;
    var x = clamp(u, 0, 1) * (nx - 1);
    var y = clamp(v, 0, 1) * (ny - 1);
    var x0 = Math.floor(x), y0 = Math.floor(y);
    var x1 = Math.min(nx - 1, x0 + 1), y1 = Math.min(ny - 1, y0 + 1);
    var fx = x - x0, fy = y - y0;
    var v00 = arr[y0 * nx + x0] || 0, v10 = arr[y0 * nx + x1] || 0;
    var v01 = arr[y1 * nx + x0] || 0, v11 = arr[y1 * nx + x1] || 0;
    return (v00 * (1 - fx) + v10 * fx) * (1 - fy) + (v01 * (1 - fx) + v11 * fx) * fy;
  }

  function sampleWind(grid, u, v) {
    if (!grid || !grid.windSpd || !grid.windDir) return { vx: 1, vy: 0, spd: 12 };
    var nx = grid.nx, ny = grid.ny;
    var x = clamp(u, 0, 1) * (nx - 1);
    var y = clamp(v, 0, 1) * (ny - 1);
    var x0 = Math.floor(x), y0 = Math.floor(y);
    var x1 = Math.min(nx - 1, x0 + 1), y1 = Math.min(ny - 1, y0 + 1);
    var fx = x - x0, fy = y - y0;
    var vecAt = function (ix, iy) {
      var idx = iy * nx + ix;
      var s = grid.windSpd[idx] || 0;
      var to = ((grid.windDir[idx] || 0) + 180) * RAD;
      return [Math.sin(to) * s, -Math.cos(to) * s];
    };
    var a = vecAt(x0, y0), b = vecAt(x1, y0), c = vecAt(x0, y1), d = vecAt(x1, y1);
    var vx = (a[0] * (1 - fx) + b[0] * fx) * (1 - fy) + (c[0] * (1 - fx) + d[0] * fx) * fy;
    var vy = (a[1] * (1 - fx) + b[1] * fx) * (1 - fy) + (c[1] * (1 - fx) + d[1] * fx) * fy;
    return { vx: vx, vy: vy, spd: Math.hypot(vx, vy) };
  }

  function contourSegments(arr, nx, ny, levels) {
    if (!arr || !arr.length || !Array.isArray(levels)) return [];
    var sw = 24, sh = 15;
    var field = [];
    for (var j = 0; j < sh; j++) {
      var row = [];
      for (var i = 0; i < sw; i++) row.push(sampleGrid(arr, nx, ny, i / (sw - 1), j / (sh - 1)));
      field.push(row);
    }
    var interp = function (p1, p2, v1, v2, lv) {
      var t = Math.abs(v2 - v1) < 1e-6 ? 0.5 : clamp((lv - v1) / (v2 - v1), 0, 1);
      return [p1[0] + (p2[0] - p1[0]) * t, p1[1] + (p2[1] - p1[1]) * t];
    };
    return levels.map(function (lv) {
      var segs = [];
      for (var r = 0; r < sh - 1; r++) {
        for (var c = 0; c < sw - 1; c++) {
          var v0 = field[r][c], v1 = field[r][c + 1], v2 = field[r + 1][c + 1], v3 = field[r + 1][c];
          var mask = (v0 >= lv ? 8 : 0) | (v1 >= lv ? 4 : 0) | (v2 >= lv ? 2 : 0) | (v3 >= lv ? 1 : 0);
          if (mask === 0 || mask === 15) continue;
          var xL = c / (sw - 1), xR = (c + 1) / (sw - 1), yT = r / (sh - 1), yB = (r + 1) / (sh - 1);
          var top = interp([xL, yT], [xR, yT], v0, v1, lv);
          var right = interp([xR, yT], [xR, yB], v1, v2, lv);
          var bot = interp([xL, yB], [xR, yB], v3, v2, lv);
          var left = interp([xL, yT], [xL, yB], v0, v3, lv);
          var edges = [];
          switch (mask) {
            case 1: case 14: edges.push([left, bot]); break;
            case 2: case 13: edges.push([bot, right]); break;
            case 3: case 12: edges.push([left, right]); break;
            case 4: case 11: edges.push([top, right]); break;
            case 5: edges.push([left, top], [bot, right]); break;
            case 6: case 9: edges.push([top, bot]); break;
            case 7: case 8: edges.push([left, top]); break;
            case 10: edges.push([left, bot], [top, right]); break;
          }
          for (var e = 0; e < edges.length; e++) {
            segs.push([edges[e][0][0], edges[e][0][1], edges[e][1][0], edges[e][1][1]]);
          }
        }
      }
      return { level: lv, segs: segs };
    }).filter(function (g) { return g.segs.length > 0; });
  }

  function demoRegionalGrid(units, radiusMi, aspect) {
    var rMi = clamp(Number(radiusMi) || 100, 5, 1000);
    var a = clamp(Number(aspect) || 1.6, 0.35, 3.0);
    var isPort = a < 1;
    var nx = isPort ? 3 : 5, ny = isPort ? 5 : 3;
    var halfXMi = isPort ? rMi * a : rMi;
    var halfYMi = isPort ? rMi : rMi / a;
    var refMi = Math.max(halfXMi, halfYMi);
    var sf = clamp(Math.pow(rMi / 100, 0.45), 0.35, 2.2), f = units === 'f';
    var temp = [], precip = [], rain = [], snow = [], cloud = [], windSpd = [], windDir = [], press = [];
    for (var r = 0; r < ny; r++) {
      for (var c = 0; c < nx; c++) {
        var u = (c / (nx - 1) - 0.5) * (halfXMi / refMi);
        var v = (r / (ny - 1) - 0.5) * (halfYMi / refMi);
        var tC = 17.5 + (u * 5.2 + v * 6.5 + Math.sin(u * 3 * sf) * 1.4) * sf;
        temp.push(f ? tC * 1.8 + 32 : tC);
        var band = Math.max(0, 1 - Math.abs((u * 0.8 - v * 0.9) * (2.6 * Math.max(0.65, sf))));
        var pr = band < 0.08 ? 0 : Math.round(band * 2.8 * 10) / 10;
        precip.push(pr); rain.push(pr); snow.push(0);
        cloud.push(clamp(25 + band * 68, 10, 98));
        var ang = (Math.atan2(v + 0.15, u - 0.1) * DEG + 115 + 360) % 360;
        windDir.push(ang);
        windSpd.push((12 + Math.hypot(u, v) * 26 * sf) * (f ? 0.621 : 1));
        press.push(1015 + ((u * 5.5 - v * 4.5) + Math.cos(u * 2.5 * sf) * 2.5) * sf);
      }
    }
    return { nx: nx, ny: ny, temp: temp, precip: precip, rain: rain, snow: snow, cloud: cloud, windSpd: windSpd, windDir: windDir, press: press, units: units, radiusMi: rMi, aspect: a, halfXMi: halfXMi, halfYMi: halfYMi };
  }

  function fetchRegionalGrid(lat, lon, units, radiusMi, aspect) {
    var b = regionalBounds(lat, lon, radiusMi, aspect);
    var isPort = b.aspect < 1;
    var nx = isPort ? 3 : 5, ny = isPort ? 5 : 3;
    var k = 'grid:' + cityKey(lat, lon) + ':' + units + ':' + b.radiusMi + ':' + nx + 'x' + ny;
    var cached = getMem(k, 20 * 60000);
    if (cached) return Promise.resolve(cached);
    var stepLat = (2 * b.halfLatDeg) / (ny - 1);
    var stepLon = (2 * b.halfLonDeg) / (nx - 1);
    var lats = [], lons = [];
    for (var r = 0; r < ny; r++) {
      var la = clamp(lat + b.halfLatDeg - r * stepLat, -85, 85); // row 0 = North, bottom = South
      for (var c = 0; c < nx; c++) {
        var lo = ((lon - b.halfLonDeg + c * stepLon + 540) % 360) - 180;
        lats.push(la.toFixed(3));
        lons.push(lo.toFixed(3));
      }
    }
    var u = 'https://api.open-meteo.com/v1/forecast?latitude=' + lats.join(',') + '&longitude=' + lons.join(',') +
      '&current=temperature_2m,precipitation,rain,snowfall,cloud_cover,wind_speed_10m,wind_direction_10m,pressure_msl' +
      (units === 'f' ? '&temperature_unit=fahrenheit&wind_speed_unit=mph' : '');
    return fetchJson(u, 8000).then(function (arr) {
      if (!Array.isArray(arr) || arr.length < nx * ny) return null;
      var g = { nx: nx, ny: ny, temp: [], precip: [], rain: [], snow: [], cloud: [], windSpd: [], windDir: [], press: [], units: units, radiusMi: b.radiusMi, aspect: b.aspect, halfXMi: b.halfXMi, halfYMi: b.halfYMi };
      for (var i = 0; i < nx * ny; i++) {
        var cur = (arr[i] && arr[i].current) || {};
        g.temp.push(cur.temperature_2m != null ? cur.temperature_2m : (units === 'f' ? 60 : 15));
        g.precip.push(cur.precipitation || 0);
        g.rain.push(cur.rain || 0);
        g.snow.push(cur.snowfall || 0);
        g.cloud.push(cur.cloud_cover || 0);
        g.windSpd.push(cur.wind_speed_10m != null ? cur.wind_speed_10m : 10);
        g.windDir.push(cur.wind_direction_10m != null ? cur.wind_direction_10m : 250);
        g.press.push(cur.pressure_msl != null ? cur.pressure_msl : 1015);
      }
      return setMem(k, g);
    }).catch(function () { return null; });
  }

  function snapAxis(pos, size, span, neighbors, pad, gap, grid, thresh) {
    var targets = [
      [pad, pad],
      [span - pad - size, span - pad],
      [span / 2 - size / 2, span / 2]
    ];
    for (var i = 0; i < neighbors.length; i++) {
      var nb = neighbors[i];
      targets.push([nb[0], nb[0]]);
      targets.push([nb[1] - size, nb[1]]);
      targets.push([nb[1] + gap, nb[1] + gap]);
      targets.push([nb[0] - gap - size, nb[0] - gap]);
    }
    var bestCand = pos, bestDist = thresh + 1e-6, bestGuide = null;
    for (var j = 0; j < targets.length; j++) {
      var d = Math.abs(targets[j][0] - pos);
      if (d < bestDist) {
        bestDist = d;
        bestCand = targets[j][0];
        bestGuide = targets[j][1];
      }
    }
    if (bestGuide !== null) {
      return { pos: Math.round(bestCand), snapped: true, guide: Math.round(bestGuide) };
    }
    if (grid > 0) {
      var gStart = pad + Math.round((pos - pad) / grid) * grid;
      var gEnd = (span - pad) - Math.round(((span - pad) - (pos + size)) / grid) * grid;
      var candEnd = gEnd - size;
      var snappedPos = Math.abs(gStart - pos) <= Math.abs(candEnd - pos) ? gStart : candEnd;
      return { pos: Math.round(snappedPos), snapped: true, guide: null };
    }
    return { pos: Math.round(pos), snapped: false, guide: null };
  }

  function snapDragRect(rect, others, opts) {
    var o = opts || {};
    var pad = o.pad != null ? o.pad : 14;
    var gap = o.gap != null ? o.gap : 14;
    var grid = o.grid != null ? o.grid : 16;
    var thresh = o.thresh != null ? o.thresh : 14;
    var W = o.W || 1280, H = o.H || 800;
    var list = Array.isArray(others) ? others : [];
    var xN = list.map(function (r) { return [r.left, r.right]; });
    var yN = list.map(function (r) { return [r.top, r.bottom]; });
    var sx = snapAxis(rect.left, rect.width, W, xN, pad, gap, grid, thresh);
    var sy = snapAxis(rect.top, rect.height, H, yN, pad, gap, grid, thresh);
    return {
      left: sx.pos,
      top: sy.pos,
      snappedX: sx.snapped,
      snappedY: sy.snapped,
      guideX: sx.guide,
      guideY: sy.guide
    };
  }

  function buildWindField(grid, fw, fh) {
    var w = Math.max(4, fw || 48);
    var h = Math.max(4, fh || 28);
    var n = w * h;
    var vx = new Float32Array(n);
    var vy = new Float32Array(n);
    var spd = new Float32Array(n);
    var scale = grid && grid.units === 'f' ? 1.60934 : 1;
    var maxSpd = 0;
    for (var j = 0; j < h; j++) {
      var v = j / (h - 1);
      for (var i = 0; i < w; i++) {
        var u = i / (w - 1);
        var s = sampleWind(grid, u, v);
        var x = s.vx * scale;
        var y = s.vy * scale;
        var sp = s.spd * scale;
        if (sp < 3) {
          var k = sp > 0.01 ? 3 / sp : 0;
          if (k > 0) { x *= k; y *= k; }
          else { x = 3; y = 0; }
          sp = 3;
        }
        var idx = j * w + i;
        vx[idx] = x;
        vy[idx] = y;
        spd[idx] = sp;
        if (sp > maxSpd) maxSpd = sp;
      }
    }
    return { fw: w, fh: h, vx: vx, vy: vy, spd: spd, maxSpd: maxSpd };
  }

  function buildPressureField(grid, fw, fh) {
    var w = Math.max(4, fw || 40);
    var h = Math.max(4, fh || 24);
    var rMi = clamp(Number(grid && grid.radiusMi) || 100, 5, 1000);
    var arr = (grid && grid.press) || [];
    var nx = (grid && grid.nx) || 5, ny = (grid && grid.ny) || 3;
    var n = w * h;
    var p = new Float32Array(n);
    var gx = new Float32Array(n);
    var gy = new Float32Array(n);
    var mag = new Float32Array(n);
    var pMin = Infinity, pMax = -Infinity, hiU = 0.5, hiV = 0.5, loU = 0.5, loV = 0.5;
    for (var j = 0; j < h; j++) {
      var v = j / (h - 1);
      for (var i = 0; i < w; i++) {
        var u = i / (w - 1);
        var val = sampleGrid(arr, nx, ny, u, v);
        var idx = j * w + i;
        p[idx] = val;
        if (val > pMax) { pMax = val; hiU = u; hiV = v; }
        if (val < pMin) { pMin = val; loU = u; loV = v; }
      }
    }
    var spanXMi = 2 * ((grid && grid.halfXMi) || rMi);
    var spanYMi = 2 * ((grid && grid.halfYMi) || (rMi * 0.6));
    var dxMi = spanXMi / (w - 1);
    var dyMi = spanYMi / (h - 1);
    var maxMag = 0, peakIdx = 0;
    for (var j2 = 0; j2 < h; j2++) {
      var jU = Math.max(0, j2 - 1), jD = Math.min(h - 1, j2 + 1);
      var spanY = (jD - jU) * dyMi;
      for (var i2 = 0; i2 < w; i2++) {
        var iL = Math.max(0, i2 - 1), iR = Math.min(w - 1, i2 + 1);
        var spanX = (iR - iL) * dxMi;
        var idx2 = j2 * w + i2;
        // High -> Low pressure gradient force in hPa / 100 mi
        var ddx = -((p[j2 * w + iR] - p[j2 * w + iL]) / spanX) * 100;
        var ddy = -((p[jD * w + i2] - p[jU * w + i2]) / spanY) * 100;
        var m = Math.hypot(ddx, ddy);
        gx[idx2] = ddx;
        gy[idx2] = ddy;
        mag[idx2] = m;
        if (m > maxMag) { maxMag = m; peakIdx = idx2; }
      }
    }
    var peakU = (peakIdx % w) / (w - 1);
    var peakV = Math.floor(peakIdx / w) / (h - 1);
    var gradDirDeg = maxMag > 1e-4 ? ((Math.atan2(gx[peakIdx], -gy[peakIdx]) * DEG) % 360 + 360) % 360 : 0;
    return {
      fw: w, fh: h, p: p, gx: gx, gy: gy, mag: mag,
      pMin: pMin, pMax: pMax, maxMag: maxMag,
      peakU: peakU, peakV: peakV, hiU: hiU, hiV: hiV, loU: loU, loV: loV,
      gradDirDeg: gradDirDeg, radiusMi: rMi
    };
  }

  var api = {
    PULSE_MODULES: PULSE_MODULES,
    PULSE_DEF: PULSE_DEF,
    BG_MODES: BG_MODES,
    BG_RADII: BG_RADII,
    PANEL_DEFS: PANEL_DEFS,
    normalizeHiddenPanels: normalizeHiddenPanels,
    STAR_CAT: STAR_CAT,
    CONSTELLATIONS: CONSTELLATIONS,
    regionalBounds: regionalBounds,
    projectToMap: projectToMap,
    declutterMapPlaces: declutterMapPlaces,
    demoMapPlaces: demoMapPlaces,
    fetchMapPlaces: fetchMapPlaces,
    precipEffectParams: precipEffectParams,
    haversineKm: haversineKm,
    bearingDeg: bearingDeg,
    compassPoint: compassPoint,
    fmtDist: fmtDist,
    astroState: astroState,
    computeStarMap: computeStarMap,
    sunsetScore: sunsetScore,
    skyNightScore: skyNightScore,
    homeAdvisor: homeAdvisor,
    pickPulseModules: pickPulseModules,
    encodeShareConfig: encodeShareConfig,
    decodeShareConfig: decodeShareConfig,
    makeQrSvg: makeQrSvg,
    searchLocation: searchLocation,
    reverseLocation: reverseLocation,
    mergeSettings: mergeSettings,
    isMobileDevice: isMobileDevice,
    shouldAutoTrackLocation: shouldAutoTrackLocation,
    shouldRefreshForMove: shouldRefreshForMove,
    samplePrecipAt: samplePrecipAt,
    svgMoonOrb: svgMoonOrb,
    svgSunsetArc: svgSunsetArc,
    svgRadarScope: svgRadarScope,
    svgRiverWave: svgRiverWave,
    svgWindowGlyph: svgWindowGlyph,
    sampleGrid: sampleGrid,
    sampleWind: sampleWind,
    buildWindField: buildWindField,
    buildPressureField: buildPressureField,
    contourSegments: contourSegments,
    demoRegionalGrid: demoRegionalGrid,
    fetchRegionalGrid: fetchRegionalGrid,
    snapDragRect: snapDragRect,
    fetchAirQuality: fetchAirQuality,
    fetchKp: fetchKp,
    fetchIss: fetchIss,
    fetchWildlife: fetchWildlife,
    fetchNearby: fetchNearby,
    fetchClimateNormal: fetchClimateNormal,
    fetchParks: fetchParks,
    demoPulseData: demoPulseData
  };

  root.Pulse = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
