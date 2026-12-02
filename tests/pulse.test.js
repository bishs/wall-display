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
