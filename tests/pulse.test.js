// Run: node --test tests/pulse.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const Pulse = require('../pulse.js');

test('geo helpers: haversineKm, bearingDeg, compassPoint, fmtDist', () => {
  const km = Pulse.haversineKm(40.7128, -74.006, 40.7128, -74.006);
  assert.equal(km, 0);

  const distEast = Pulse.haversineKm(0, 0, 0, 1);
  assert.ok(distEast > 110 && distEast < 112);

  assert.equal(Math.round(Pulse.bearingDeg(0, 0, 1, 0)), 0);
  assert.equal(Math.round(Pulse.bearingDeg(0, 0, 0, 1)), 90);
  assert.equal(Math.round(Pulse.bearingDeg(1, 0, 0, 0)), 180);

  assert.equal(Pulse.compassPoint(0), 'N');
  assert.equal(Pulse.compassPoint(90), 'E');
  assert.equal(Pulse.compassPoint(225), 'SW');

  assert.equal(Pulse.fmtDist(5, 'c'), '5.0 km');
  assert.equal(Pulse.fmtDist(12.4, 'c'), '12 km');
  assert.equal(Pulse.fmtDist(10, 'f'), '6.2 mi');
});

test('astroState returns valid angles, moon illumination, daylight delta, and season', () => {
  const a = Pulse.astroState(new Date('2026-12-02T17:00:00Z'), 41.88, -87.63);
  assert.ok(a.sunAz >= 0 && a.sunAz < 360);
  assert.ok(a.sunAlt >= -90 && a.sunAlt <= 90);
  assert.ok(a.moonAz >= 0 && a.moonAz < 360);
  assert.ok(a.moonIllum >= 0 && a.moonIllum <= 100);
  assert.ok(a.moonAge >= 0 && a.moonAge < 30);
  assert.ok(a.daylightMin > 400 && a.daylightMin < 700);
  assert.ok(a.daylightDeltaSec < 0); // early December in northern hemisphere loses daylight
  assert.equal(a.nextSeason.name, 'Winter Solstice');
  assert.ok(a.nextSeason.days >= 18 && a.nextSeason.days <= 20);
});

test('sunsetScore rewards high clouds + clear low horizon and penalizes thick low overcast', () => {
  const fiery = Pulse.sunsetScore(55, 25, 10, 8, 25000);
  const muted = Pulse.sunsetScore(10, 60, 85, 60, 3000);
  assert.ok(fiery.score >= 76);
  assert.equal(fiery.label, 'Fiery');
  assert.ok(muted.score < 36);
  assert.equal(muted.label, 'Muted');
});

test('skyNightScore evaluates stars and latitude-adjusted aurora threshold', () => {
  const clearDark = Pulse.skyNightScore(5, 10, -20, 7.2, 48);
  assert.ok(clearDark.starScore >= 85);
  assert.equal(clearDark.starLabel, 'Prime');
  assert.equal(clearDark.auroraActive, true);

  const cloudy = Pulse.skyNightScore(95, 90, 45, 2.0, 35);
  assert.ok(cloudy.starScore < 20);
  assert.equal(cloudy.auroraActive, false);
});

test('homeAdvisor computes open, wait, and close verdicts cleanly', () => {
  const mkWeather = (temp, dew, prob) => ({
    current: { time: '2026-12-02T10:00', temperature_2m: temp, dew_point_2m: dew, wind_speed_10m: 12, shortwave_radiation: 400 },
    hourly: {
      time: ['2026-12-02T10:00', '2026-12-02T11:00', '2026-12-02T12:00'],
      temperature_2m: [temp, 18, 19],
      dew_point_2m: [dew, 9, 10],
      precipitation_probability: [prob, 10, 10]
    }
  });

  const openRes = Pulse.homeAdvisor(mkWeather(20, 9, 5), { current: { us_aqi: 25, grass_pollen: 5 } }, 'c');
  assert.equal(openRes.verdict, 'open');
  assert.ok(openRes.dryingHours > 0);

  const waitRes = Pulse.homeAdvisor(mkWeather(8, 2, 5), { current: { us_aqi: 25, grass_pollen: 5 } }, 'c');
  assert.equal(waitRes.verdict, 'wait');
  assert.equal(waitRes.bestWindow, '11:00');

  const closeRes = Pulse.homeAdvisor({
    current: { time: '2026-12-02T10:00', temperature_2m: 20, dew_point_2m: 9, wind_speed_10m: 5, shortwave_radiation: 100 },
    hourly: { time: ['2026-12-02T10:00', '2026-12-02T11:00'], temperature_2m: [20, 20], dew_point_2m: [9, 9], precipitation_probability: [80, 80] }
  }, { current: { us_aqi: 140, grass_pollen: 5 } }, 'c');
  assert.equal(closeRes.verdict, 'close');
  assert.equal(closeRes.dryingHours, null);
});

test('pickPulseModules handles single mode, mix 2/3, non-repeating picks, and empty pools', () => {
  assert.deepEqual(Pulse.pickPulseModules({ mode: 'single', singleId: 'wild' }), ['wild']);
  assert.deepEqual(Pulse.pickPulseModules({ mode: 'single', singleId: 'nope' }), ['oracle']);

  const mix2 = Pulse.pickPulseModules({ mode: 'mix', pool: ['sky', 'wild', 'oracle', 'home'], count: 2 }, ['sky', 'wild'], () => 0.1);
  assert.equal(mix2.length, 2);
  assert.ok(!mix2.includes('sky') && !mix2.includes('wild'));

  const mix3 = Pulse.pickPulseModules({ mode: 'mix', pool: ['sky', 'wild', 'oracle', 'home'], count: 3 }, [], () => 0.5);
  assert.equal(mix3.length, 3);
  assert.equal(new Set(mix3).size, 3);

  const fallback = Pulse.pickPulseModules({ mode: 'mix', pool: [], count: 2 }, []);
  assert.equal(fallback.length, 2);
});

test('encodeShareConfig / decodeShareConfig round-trips ASCII, Unicode, zip, bg mode, and omitted city safely', () => {
  const settings = {
    city: { name: 'Zürich — 测试', zip: '8001', lat: 47.3769, lon: 8.5417 },
    clock: '12',
    units: 'f',
    bg: 'precip',
    pulse: { mode: 'mix', singleId: 'nearby', pool: ['sky', 'oracle', 'climate'], count: 3, rotateMin: 15, feedAdv: false }
  };
  const hash = '#' + Pulse.encodeShareConfig(settings, true, true);
  const decoded = Pulse.decodeShareConfig(hash);
  assert.equal(decoded.city.name, 'Zürich — 测试');
  assert.equal(decoded.city.zip, '8001');
  assert.equal(decoded.city.lat, 47.3769);
  assert.equal(decoded.clock, '12');
  assert.equal(decoded.units, 'f');
  assert.equal(decoded.bg, 'precip');
  assert.equal(decoded.tv, true);
  assert.equal(decoded.pulse.mode, 'mix');
  assert.deepEqual(decoded.pulse.pool, ['sky', 'oracle', 'climate']);
  assert.equal(decoded.pulse.count, 3);
  assert.equal(decoded.pulse.rotateMin, 15);
  assert.equal(decoded.pulse.feedAdv, false);

  const noCity = Pulse.decodeShareConfig('#' + Pulse.encodeShareConfig(settings, true, false));
  assert.equal(noCity.city, undefined);
  assert.equal(noCity.bg, 'precip');
  assert.equal(noCity.tv, true);

  assert.equal(Pulse.decodeShareConfig(''), null);
  assert.equal(Pulse.decodeShareConfig('#wd=!!!invalid!!!'), null);
});

test('makeQrSvg generates valid, deterministic SVG for realistic share URLs with zip', () => {
  const url = 'https://bishs.github.io/wall-display/#' + Pulse.encodeShareConfig({
    city: { name: 'Beverly Hills', zip: '90210', lat: 34.0901, lon: -118.4065 },
    clock: '12',
    units: 'f',
    pulse: Pulse.PULSE_DEF
  }, true, true);
  assert.ok(url.length < 160, `URL length ${url.length} should stay compact (<160)`);
  const svg1 = Pulse.makeQrSvg(url);
  const svg2 = Pulse.makeQrSvg(url);
  assert.ok(svg1 && svg1.startsWith('<svg '));
  assert.ok(svg1.includes('<path fill="#0b1026" d="M'));
  assert.equal(svg1, svg2);
  assert.equal(Pulse.makeQrSvg(''), null);
  assert.equal(Pulse.makeQrSvg('x'.repeat(300)), null);
});

test('SVG micro-visualization builders produce valid markup and handle edge inputs', () => {
  const moon = Pulse.svgMoonOrb(0.25, 50, 64);
  assert.ok(moon.startsWith('<svg ') && moon.includes('<polygon points="'));

  const arc0 = Pulse.svgSunsetArc(0);
  const arc90 = Pulse.svgSunsetArc(92);
  assert.ok(arc0.startsWith('<svg ') && arc90.includes('>92<'));

  const radar = Pulse.svgRadarScope([{ bearing: 45, radius: 0.5, label: 'ISS' }], 88, '#6fd8ff', true);
  assert.ok(radar.startsWith('<svg ') && radar.includes('>ISS<') && radar.includes('<path '));

  const wave1 = Pulse.svgRiverWave([12]);
  const wave6 = Pulse.svgRiverWave([10, 12, 14, 13, 15, 16]);
  assert.ok(wave1.startsWith('<svg ') && wave6.includes('<path '));

  for (const v of ['open', 'wait', 'close']) {
    const g = Pulse.svgWindowGlyph(v);
    assert.ok(g.startsWith('<svg ') && g.includes('<rect '));
  }
});

test('searchLocation returns empty array immediately for queries under 2 characters', async () => {
  assert.deepEqual(await Pulse.searchLocation(''), []);
  assert.deepEqual(await Pulse.searchLocation('9'), []);
});

test('regional grid math: sampleGrid, sampleWind vector wrap-around, contourSegments, demoRegionalGrid', () => {
  const arr = [0, 10, 20, 30];
  assert.equal(Pulse.sampleGrid(arr, 2, 2, 0, 0), 0);
  assert.equal(Pulse.sampleGrid(arr, 2, 2, 1, 1), 30);
  assert.equal(Pulse.sampleGrid(arr, 2, 2, 0.5, 0.5), 15);
  assert.equal(Pulse.sampleGrid(arr, 2, 2, -1, 5), 20);

  // Wind from 350° and 10° (both blowing South) must average to blowing South (vy > 0), never North!
  const wGrid = { nx: 2, ny: 1, windSpd: [20, 20], windDir: [350, 10] };
  const w = Pulse.sampleWind(wGrid, 0.5, 0);
  assert.ok(w.vy > 18, `Expected southward vy > 18, got ${w.vy}`);
  assert.ok(Math.abs(w.vx) < 0.01);

  const demo = Pulse.demoRegionalGrid('c');
  assert.equal(demo.temp.length, 15);
  assert.equal(demo.windDir.length, 15);
  const segs = Pulse.contourSegments(demo.temp, demo.nx, demo.ny, [15, 18, 20]);
  assert.ok(segs.length >= 2);
  assert.ok(segs[0].segs.length > 0);
});

test('snapDragRect snaps to all 4 viewport edges, neighbor edges/gutters, and 16px grid fallback', () => {
  const opts = { W: 1280, H: 800, pad: 14, gap: 14, grid: 16, thresh: 14 };
  // 1. Viewport 4 edges (left=14, right=1266, top=14, bottom=786)
  const tl = Pulse.snapDragRect({ left: 22, top: 8, width: 200, height: 120 }, [], opts);
  assert.equal(tl.left, 14);
  assert.equal(tl.top, 14);
  assert.equal(tl.guideX, 14);
  assert.equal(tl.guideY, 14);

  const br = Pulse.snapDragRect({ left: 1058, top: 672, width: 200, height: 120 }, [], opts);
  assert.equal(br.left + 200, 1266); // right edge snapped to W - 14
  assert.equal(br.top + 120, 786);  // bottom edge snapped to H - 14
  assert.equal(br.guideX, 1266);
  assert.equal(br.guideY, 786);

  // 2. Neighbor panel flush & 14px gutter on all sides
  const other = { left: 400, top: 200, right: 700, bottom: 420 };
  const flush = Pulse.snapDragRect({ left: 394, top: 428, width: 150, height: 100 }, [other], opts);
  assert.equal(flush.left, 400);      // flush left with neighbor left
  assert.equal(flush.top, 434);       // 14px gutter below neighbor bottom (420 + 14)

  const rightGutter = Pulse.snapDragRect({ left: 230, top: 325, width: 150, height: 100 }, [other], opts);
  assert.equal(rightGutter.left + 150, 386); // 14px gutter left of neighbor (400 - 14)
  assert.equal(rightGutter.top + 100, 420);  // flush bottom with neighbor bottom

  // 3. Grid fallback away from viewport & neighbors
  const gr = Pulse.snapDragRect({ left: 105, top: 105, width: 200, height: 120 }, [], opts);
  assert.equal(gr.guideX, null);
  assert.equal(gr.guideY, null);
  // Either left edge aligns to 14 + 16k or right edge aligns to 1266 - 16k
  const leftOnGrid = (gr.left - 14) % 16 === 0;
  const rightOnGrid = (1266 - (gr.left + 200)) % 16 === 0;
  assert.ok(leftOnGrid || rightOnGrid);
});

test('buildWindField builds normalized Float32Arrays with unit conversion and calm flow floor', () => {
  const fGrid = { nx: 2, ny: 2, units: 'f', windSpd: [10, 10, 10, 10], windDir: [270, 270, 270, 270] };
  const field = Pulse.buildWindField(fGrid, 12, 8);
  assert.equal(field.fw, 12);
  assert.equal(field.fh, 8);
  assert.equal(field.vx.length, 96);
  assert.ok(field.vx instanceof Float32Array);
  assert.ok(field.spd[0] > 15 && field.spd[0] < 17); // 10 mph -> ~16.09 km/h
  assert.ok(field.vx[0] > 15); // from West (270) -> blowing East (+vx)

  const calm = { nx: 2, ny: 2, units: 'c', windSpd: [0, 0, 0, 0], windDir: [0, 0, 0, 0] };
  const calmField = Pulse.buildWindField(calm, 6, 4);
  assert.ok(calmField.spd[0] >= 3);
});

test('regionalBounds, projectToMap, declutterMapPlaces, and demoMapPlaces handle zoom scales accurately', () => {
  const b50 = Pulse.regionalBounds(40, -90, 50);
  const b200 = Pulse.regionalBounds(40, -90, 200);
  assert.equal(Math.round(b200.halfLatDeg / b50.halfLatDeg), 4);
  assert.equal(Math.round(b200.halfLonDeg / b50.halfLonDeg), 4);

  const center = Pulse.projectToMap(40, -90, 40, -90, 100);
  assert.ok(Math.abs(center.u - 0.5) < 1e-9 && Math.abs(center.v - 0.5) < 1e-9);

  const ne = Pulse.projectToMap(40 + b50.halfLatDeg * 0.5, -90 + b50.halfLonDeg * 0.5, 40, -90, 50);
  assert.ok(Math.abs(ne.u - 0.75) < 1e-6 && Math.abs(ne.v - 0.25) < 1e-6 && ne.inBounds);

  const places = [
    { name: 'CenterTown', lat: 40, lon: -90, tier: 'city', pop: 500000 },
    { name: 'SmallVille', lat: 40 + b50.halfLatDeg * 0.5, lon: -90 + b50.halfLonDeg * 0.5, tier: 'town', pop: 2000 },
    { name: 'BigCity', lat: 40 + b50.halfLatDeg * 0.52, lon: -90 + b50.halfLonDeg * 0.52, tier: 'city', pop: 180000 },
    { name: 'SouthPort', lat: 40 - b50.halfLatDeg * 0.5, lon: -90 - b50.halfLonDeg * 0.5, tier: 'town', pop: 12000 }
  ];
  const kept = Pulse.declutterMapPlaces(places, 40, -90, 50, 8, 'southport');
  assert.equal(kept.some(p => p.name === 'CenterTown'), false);
  assert.equal(kept.some(p => p.name === 'BigCity'), true);
  assert.equal(kept.some(p => p.name === 'SmallVille'), false); // decluttered behind BigCity
  assert.equal(kept.some(p => p.name === 'SouthPort'), false); // excluded via excludeName

  const p10 = Pulse.demoMapPlaces(10);
  const p50 = Pulse.demoMapPlaces(50);
  const p100 = Pulse.demoMapPlaces(100);
  const p250 = Pulse.demoMapPlaces(250);
  const p500 = Pulse.demoMapPlaces(500);
  assert.ok(p10.length >= 6);
  assert.ok(p50.length >= 8);
  assert.ok(p100.length >= 10);
  assert.ok(p250.length >= 10);
  assert.ok(p500.length >= 10);
  assert.equal(p500[0].tier, 'city');
  assert.notEqual(p10[0].name, p100[0].name);
  assert.notEqual(p100[0].name, p500[0].name);
  const wb25 = Pulse.demoMapPlaces(25).find(p => p.name === 'Westbrook');
  const wb100 = p100.find(p => p.name === 'Westbrook');
  if (wb25 && wb100) {
    assert.ok(Math.hypot(wb100.u - 0.5, wb100.v - 0.5) < Math.hypot(wb25.u - 0.5, wb25.v - 0.5));
  }

  const manyPlaces = Array.from({ length: 24 }, (_, idx) => ({
    name: 'Place' + idx,
    lat: 40 + (Math.floor(idx / 6) - 1.5) * 0.16,
    lon: -90 + ((idx % 6) - 2.5) * 0.22,
    tier: idx < 5 ? 'city' : 'town',
    pop: 100000 - idx * 1000
  }));
  const keptMany = Pulse.declutterMapPlaces(manyPlaces, 40, -90, 50, 18);
  assert.ok(keptMany.length >= 10 && keptMany.length <= 18);
  assert.equal(keptMany[0].tier, 'city');

  const g500 = Pulse.demoRegionalGrid('c', 500);
  assert.equal(g500.radiusMi, 500);
});

test('precipEffectParams scales raindrops, ripples, and snowflakes to live weather intensity', () => {
  const dry = Pulse.precipEffectParams({ rain: 0, drizzle: 0, snow: 0, isDemo: true, isDryDemo: true });
  assert.equal(dry.kind, 'none');
  assert.equal(dry.count, 0);

  const light = Pulse.precipEffectParams({ rain: 0, drizzle: 0.3, snow: 0 });
  const heavy = Pulse.precipEffectParams({ rain: 0.9, drizzle: 0, snow: 0 });
  assert.equal(light.kind, 'rain');
  assert.equal(heavy.kind, 'rain');
  assert.ok(heavy.count > light.count * 2);
  assert.ok(heavy.rippleMaxR > light.rippleMaxR * 1.8);
  assert.ok(heavy.rippleAlpha > light.rippleAlpha);
  assert.equal(light.rippleRings, 1);
  assert.equal(heavy.rippleRings, 2);

  const nightHeavy = Pulse.precipEffectParams({ rain: 0.9, night: true });
  assert.ok(nightHeavy.count < heavy.count);

  const snowy = Pulse.precipEffectParams({ snow: 0.65, rain: 0 });
  assert.equal(snowy.kind, 'snow');
  assert.ok(snowy.count > 100);

  const freezingRain = Pulse.precipEffectParams({ rain: 0.5, snow: 0, tempC: -2 });
  assert.equal(freezingRain.kind, 'snow');
});

test('buildPressureField computes H->L gradient vectors in hPa/100mi scaling inversely with radius', () => {
  const eastHigh = { nx: 2, ny: 2, radiusMi: 100, press: [1010, 1020, 1010, 1020] };
  const pfW = Pulse.buildPressureField(eastHigh, 10, 6);
  assert.equal(Math.round(pfW.pMin), 1010);
  assert.equal(Math.round(pfW.pMax), 1020);
  assert.ok(pfW.gx[15] < -4, `Expected westward gx < -4, got ${pfW.gx[15]}`); // 10 hPa over 200 mi = 5 hPa/100mi West (-5)

  const westHigh = { nx: 2, ny: 2, radiusMi: 100, press: [1020, 1010, 1020, 1010] };
  const pfE = Pulse.buildPressureField(westHigh, 10, 6);
  assert.ok(pfE.gx[15] > 4, `Expected eastward gx > 4, got ${pfE.gx[15]}`);

  const pf50 = Pulse.buildPressureField({ nx: 2, ny: 2, radiusMi: 50, press: [1010, 1020, 1010, 1020] }, 10, 6);
  const pf200 = Pulse.buildPressureField({ nx: 2, ny: 2, radiusMi: 200, press: [1010, 1020, 1010, 1020] }, 10, 6);
  assert.ok(Math.abs(pf50.maxMag / pf200.maxMag - 4) < 0.05);
});

test('computeStarMap projects hemisphere-accurate stars and constellation lines', () => {
  const dt = new Date('2026-12-03T04:00:00Z');
  const north = Pulse.computeStarMap(dt, 42, -88, 1280, 800);
  assert.ok(north.stars.length >= 40);
  assert.ok(north.lines.length >= 10);
  const polaris = north.stars.find(s => s.id === 'polaris');
  assert.ok(polaris, 'Polaris should be visible at 42N');
  assert.ok(Math.abs(polaris.alt - 42) < 3, `Expected Polaris alt ~42, got ${polaris.alt}`);
  assert.ok(polaris.az < 15 || polaris.az > 345, `Expected Polaris near North, got az=${polaris.az}`);
  assert.equal(north.stars.find(s => s.id === 'acrux'), undefined);

  const south = Pulse.computeStarMap(dt, -34, 151, 1280, 800);
  assert.ok(south.stars.length >= 35);
  assert.equal(south.stars.find(s => s.id === 'polaris'), undefined);
  assert.ok(south.stars.some(s => s.id === 'acrux' || s.id === 'alphacen' || s.id === 'canopus'));
});

test('PANEL_DEFS and normalizeHiddenPanels cover all 9 selectable front-page panels safely', () => {
  const ids = Pulse.PANEL_DEFS.map(p => p.id);
  assert.equal(ids.length, 9);
  for (const req of ['head', 'adv', 'hourly', 'pulse', 'wind', 'details', 'fc', 'notes', 'dock']) {
    assert.ok(ids.includes(req), `Missing panel definition: ${req}`);
  }
  assert.deepEqual(Pulse.normalizeHiddenPanels(null), {});
  assert.deepEqual(
    Pulse.normalizeHiddenPanels({ wind: true, details: false, bogus: true, dock: true }),
    { wind: true, dock: true }
  );
});

test('mergeSettings deep-merges new defaults without overwriting user settings or sharing references', () => {
  const defaults = {
    clock: '24',
    clockSize: 'm',
    units: 'c',
    newOpt: true,
    hide: {},
    notes: [],
    pulseActive: [],
    pulse: { mode: 'mix', mixCount: 2, pool: ['sky', 'wild', 'oracle'] }
  };
  const saved = {
    clock: '12',
    units: 'f',
    hide: { dock: true },
    pulse: { mode: 'single', singleId: 'wild' }
  };
  const merged = Pulse.mergeSettings(defaults, saved);
  assert.equal(merged.clock, '12');
  assert.equal(merged.clockSize, 'm');
  assert.equal(merged.units, 'f');
  assert.equal(merged.newOpt, true);
  assert.deepEqual(merged.hide, { dock: true });
  assert.equal(merged.pulse.mode, 'single');
  assert.equal(merged.pulse.singleId, 'wild');
  assert.deepEqual(merged.pulse.pool, ['sky', 'wild', 'oracle']);

  merged.pulse.pool.push('walk');
  merged.hide.wind = true;
  assert.deepEqual(defaults.pulse.pool, ['sky', 'wild', 'oracle']);
  assert.deepEqual(defaults.hide, {});
});

test('orientation-responsive regionalBounds, demoRegionalGrid, and demoMapPlaces stay isotropic across portrait and landscape', () => {
  const bPort = Pulse.regionalBounds(40, -90, 100, 0.625);
  const bLand = Pulse.regionalBounds(40, -90, 100, 1.6);
  assert.ok(Math.abs(bPort.halfXMi / bPort.halfYMi - 0.625) < 0.01);
  assert.ok(Math.abs(bLand.halfXMi / bLand.halfYMi - 1.6) < 0.01);

  const gPort = Pulse.demoRegionalGrid('c', 100, 0.625);
  const gLand = Pulse.demoRegionalGrid('c', 100, 1.6);
  assert.equal(gPort.nx, 3);
  assert.equal(gPort.ny, 5);
  assert.equal(gLand.nx, 5);
  assert.equal(gLand.ny, 3);

  const pPort = Pulse.demoMapPlaces(100, 0.625);
  assert.ok(pPort.length >= 6);
  for (const pl of pPort) {
    assert.ok(pl.u >= 0.06 && pl.u <= 0.94 && pl.v >= 0.06 && pl.v <= 0.94);
  }
});

test('mobile auto-location helpers detect devices, gate tracking, and check movement threshold', () => {
  assert.equal(Pulse.isMobileDevice('Mozilla/5.0 (Linux; Android 14)', true, 5), true);
  assert.equal(Pulse.isMobileDevice('Mozilla/5.0 (Windows NT 10.0; Win64; x64)', false, 0), false);
  assert.equal(Pulse.isMobileDevice('Mozilla/5.0 (X11; Linux x86_64)', true, 5), true);

  assert.equal(Pulse.shouldAutoTrackLocation({ autoLoc: false, autoLocMobileOnly: false }, true), false);
  assert.equal(Pulse.shouldAutoTrackLocation({ autoLoc: true, autoLocMobileOnly: true }, false), false);
  assert.equal(Pulse.shouldAutoTrackLocation({ autoLoc: true, autoLocMobileOnly: true }, true), true);
  assert.equal(Pulse.shouldAutoTrackLocation({ autoLoc: true, autoLocMobileOnly: false }, false), true);

  const chicago = { lat: 41.8781, lon: -87.6298 };
  assert.equal(Pulse.shouldRefreshForMove(null, 41.88, -87.63, 3), true);
  assert.equal(Pulse.shouldRefreshForMove(chicago, 41.885, -87.635, 3), false); // ~0.55 mi < 3 mi
  assert.equal(Pulse.shouldRefreshForMove(chicago, 41.98, -87.63, 3), true); // ~7 mi >= 3 mi
});

test('samplePrecipAt masks active diagonal rain band and excludes dry corners', () => {
  const gr = Pulse.demoRegionalGrid('c', 250, 1.6);
  const center = Pulse.samplePrecipAt(gr, 0.5, 0.5);
  const dryNW = Pulse.samplePrecipAt(gr, 0.05, 0.05);
  const drySE = Pulse.samplePrecipAt(gr, 0.95, 0.95);
  const drySW = Pulse.samplePrecipAt(gr, 0.05, 0.95);
  assert.equal(center.active, true);
  assert.ok(center.intensity > 0);
  // In diagonal band u*0.8 - v*0.9 ~ 0 when u=0.5,v=0.5 (shifted around center), whereas opposite corners (0.05,0.95) & (0.95,0.05) are dry
  assert.equal(drySW.active, false);
  const dryNE = Pulse.samplePrecipAt(gr, 0.95, 0.05);
  assert.equal(dryNE.active, false);
});
