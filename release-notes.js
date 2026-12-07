/* Release notes for the Wall Display, newest first.
   Every change that the user can see gets an entry here, in the same commit as the change.
   A change that the user cannot see needs no entry, because the "App updated" box covers it.

   Each entry:
     id     Unique, and never changed after release, because devices remember the newest id they
            showed. Use the date. For a second release on the same day, add -b, then -c.
     date   The release day, as YYYY-MM-DD.
     title  A short name for the release.
     items  { kind: 'added' | 'changed' | 'removed', text } — say in plain words what the user
            can do now, and where in the app. */
var RELEASE_NOTES = [
  {
    id: '2026-12-07',
    date: '2026-12-07',
    title: 'Lock panels in place',
    items: [
      { kind: 'added', text: 'Settings → Panels has a new switch: "Lock panels in place". When it is on, a stray touch cannot drag a panel or the floating wind rose. Folding with ▾ and Reset positions still work.' }
    ]
  },
  {
    id: '2026-12-03',
    date: '2026-12-03',
    title: 'Clock Sizing, Top-Down Rain Ripples & Mobile Auto-Location',
    items: [
      { kind: 'added', text: 'Settings → General adds a Clock Size selector (Small, Medium, Large, Extra Large) and optional mobile GPS auto-location tracking when driving or moving.' },
      { kind: 'changed', text: 'Settings now always opens above every panel and floating widget, and user preferences are deep-merged and mirrored to backup storage + IndexedDB across updates.' },
      { kind: 'changed', text: 'Background weather maps automatically adapt cleanly to portrait and landscape aspect ratios, Rain & Snow renders top-down concentric wave ripples inside active rain zones only, and Live Sky removes legacy horizontal wind streaks.' }
    ]
  },
  {
    id: '2026-12-02-c',
    date: '2026-12-02',
    title: 'Separated Wind Streamers & Custom Front-Page Panels',
    items: [
      { kind: 'changed', text: 'Separated Wind Streamers into its own card, with Humidity, UV index, Pressure, Feels like, Sunrise & Sunset in a dedicated Conditions card.' },
      { kind: 'added', text: 'New Settings → Panels tab lets you choose which panels appear on the front page, with a floating ⚙ Settings shortcut if you hide the App Dock.' }
    ]
  },
  {
    id: '2026-12-02-b',
    date: '2026-12-02',
    title: 'Real star sky, pressure gradient & map zoom',
    items: [
      { kind: 'changed', text: 'Live Sky now renders the real stars and major constellations above your exact location and time, while Wind animates airy particle streams.' },
      { kind: 'changed', text: 'Pressure Isobars adds a pressure-steepness heatmap, H/L pressure wavefront rings, and drift filaments accelerating from High to Low.' },
      { kind: 'added', text: 'Right-click (or long-press on touch) any empty part of the background to zoom from 10 to 500 miles with covered city/town labels, plus live rain ripples/snow and a corner view badge.' }
    ]
  },
  {
    id: '2026-12-02',
    date: '2026-12-02',
    title: 'Local Pulse, Live Weather Maps & TV Mode',
    items: [
      { kind: 'added', text: 'Local Pulse visual cards for 7 location-based feeds: ISS Radar Scope, full-frame uncropped Wildlife Photo Cards, Moon & Sunset Arc Gauges, Window & AQI Spectrum, Around This Spot (with River Wave), Climate Anomaly Scale, and Park Radar.' },
      { kind: 'added', text: 'Selectable background visualizations in Settings → General: Live Sky, Circulating Wind Arrows, Rain/Snow Contours, Temperature Map, Pressure Isobars, and Auto-Cycle.' },
      { kind: 'added', text: 'ZIP / postal code, neighborhood, and device GPS precision in Settings → General.' },
      { kind: 'added', text: 'Modules tab in Settings to pick one feed or randomly mix & match 2–3 feeds on a timer, plus Spotlight Mode (✦ or C key).' },
      { kind: 'added', text: 'TV Mode and a TV & Share tab in Settings with an offline QR code and link for Samsung TVs on the same Wi-Fi.' },
      { kind: 'changed', text: 'Panels and the folded floating wind rose can be dragged freely and snap cleanly to the grid or any of the 4 screen or neighbor edges.' }
    ]
  },
  {
    id: '2026-11-25-b',
    date: '2026-11-25',
    title: 'Easier to read, calmer wind',
    items: [
      { kind: 'changed', text: 'The clock and the temperature are larger and bold, so you can read them from across the room.' },
      { kind: 'changed', text: 'The wind streamers now match the wind. In light air they lift one at a time and settle down again. The stronger the wind, the longer they stay up. From about 25 mph they stay up.' }
    ]
  },
  {
    id: '2026-11-25',
    date: '2026-11-25',
    title: 'Updates when you want them',
    items: [
      { kind: 'added', text: 'When a new version is ready, a bar at the bottom of the screen tells you. Tap Update when it suits you. The page never reloads by itself.' },
      { kind: 'added', text: 'After an update, a "What’s new" box at the bottom shows once what changed.' }
    ]
  }
];

if (typeof module !== 'undefined') module.exports = { RELEASE_NOTES };
