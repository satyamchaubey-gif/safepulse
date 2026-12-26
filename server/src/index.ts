import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';
import bcrypt from 'bcrypt';
import prisma from './lib/prisma';
import authRoutes from './routes/auth.routes';
import profileRoutes from './routes/profile.routes';
import deviceRoutes from './routes/device.routes';
import contactsRoutes from './routes/contacts.routes';
import guardianRoutes from './routes/guardian.routes';
import emergencyRoutes from './routes/emergency.routes';
import checkinRoutes from './routes/checkin.routes';
import hospitalRoutes from './routes/hospital.routes';
import adminRoutes from './routes/admin.routes';
import medicalRoutes from './routes/medical.routes';
import { isEmailConfigured } from './lib/mailer';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 3000;

app.set('trust proxy', 1);
app.use(cors());
app.use(express.json({ limit: '2mb' }));

// Serve Mobile Client Web App (allow dotfiles so /.well-known/assetlinks.json works for Android TWA APK)
app.use(express.static(path.join(__dirname, '../public'), { dotfiles: 'allow' }));
app.use(express.static(path.join(__dirname, '../../public'), { dotfiles: 'allow' }));
app.use(express.static(path.join(process.cwd(), 'public'), { dotfiles: 'allow' }));
app.use(express.static(path.join(process.cwd(), 'server', 'public'), { dotfiles: 'allow' }));

app.get('/', (req, res) => {
  const publicPath = path.join(process.cwd(), 'public', 'index.html');
  const serverPublicPath = path.join(process.cwd(), 'server', 'public', 'index.html');
  const relativePublicPath = path.join(__dirname, '../public', 'index.html');
  if (fs.existsSync(publicPath)) return res.sendFile(publicPath);
  if (fs.existsSync(serverPublicPath)) return res.sendFile(serverPublicPath);
  return res.sendFile(relativePublicPath);
});

// Routes
app.use('/api/auth', authRoutes);
app.use('/api/profile', profileRoutes);
app.use('/api/devices', deviceRoutes);
app.use('/api/contacts', contactsRoutes);
app.use('/api/guardian', guardianRoutes);
app.use('/api/emergency', emergencyRoutes);
app.use('/api/checkins', checkinRoutes);
app.use('/api/hospital', hospitalRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/medical', medicalRoutes);

// CareBridge portals — clean URLs for the static dashboards in /public
const sendPublicPage = (fileName: string) => (req: express.Request, res: express.Response) => {
  const candidates = [
    path.join(process.cwd(), 'public', fileName),
    path.join(process.cwd(), 'server', 'public', fileName),
    path.join(__dirname, '../public', fileName),
  ];
  const found = candidates.find((p) => fs.existsSync(p));
  return found ? res.sendFile(found) : res.status(404).send('Page not found');
};
app.get('/hospital', sendPublicPage('hospital.html'));
app.get('/admin', sendPublicPage('admin.html'));
app.get('/care', sendPublicPage('care.html'));

// Health check
app.get('/health', (req, res) => {
  res.json({
    status: 'OK',
    service: 'SafePulse Guardian Server',
    email: isEmailConfigured() ? 'ready' : 'missing BREVO_API_KEY or BREVO_SENDER_EMAIL',
    timestamp: new Date().toISOString(),
  });
});

// Remote App Version Check for In-App Update Popup
app.get('/api/app-version', (req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  const defaultNotes = [
    'Connects to the new SafePulse server',
    'Send an SOS by pressing the power button 4 times (turn it on in Profile)',
    'Live location keeps going during an SOS when the screen is off',
  ].join('\n');

  res.json({
    latestVersion: (process.env.LATEST_APP_VERSION || '1.1.5').trim(),
    minSupportedVersion: (process.env.MIN_APP_VERSION || '1.0.0').trim(),
    forceUpdate: String(process.env.FORCE_APP_UPDATE || '').toLowerCase() === 'true',
    releaseTitle: (process.env.APP_UPDATE_TITLE || 'SafePulse Update Available').trim(),
    releaseNotes: (process.env.APP_UPDATE_NOTES || defaultNotes).trim(),
    downloadUrl: (
      process.env.APK_DOWNLOAD_URL ||
      'https://github.com/satyamchaubey-gif/safepulse/releases/download/latest/SafePulse-Standalone.apk'
    ).trim(),
  });
});

// Interactive Web Live Guardian Emergency Tracker
app.get('/track/:sessionId', (req, res) => {
  const sessionId = req.params.sessionId;
  res.send(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta name="color-scheme" content="light dark">
  <meta name="theme-color" content="#ECEEF1" media="(prefers-color-scheme: light)">
  <meta name="theme-color" content="#121418" media="(prefers-color-scheme: dark)">
  <title>SafePulse live location</title>
  <link rel="icon" type="image/svg+xml" href="/mark.svg">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Anek+Latin:wdth,wght@75..125,300..800&display=swap" rel="stylesheet">
  <link rel="stylesheet" href="/tokens.css">
  <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
  <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
  <style>
    @font-face {
      font-family: 'Roboto';
      font-style: normal;
      font-weight: 400 700;
      font-display: swap;
      src: url('/fonts/Roboto-Variable.woff2') format('woff2');
    }
    /* Colours, type, spacing and corners come from /tokens.css */
    * { box-sizing: border-box; margin: 0; padding: 0; -webkit-font-smoothing: antialiased; }
    html, body, button, a { font-family: var(--font); }
    body { background: var(--concrete); color: var(--tar); min-height: 100vh; font-size: var(--fs-base); line-height: 1.45; display: flex; flex-direction: column; }
    :focus-visible { outline: 2px solid var(--tar); outline-offset: 2px; border-radius: var(--r-xs); }

    /* Status band: white while sharing, solid siren red during an SOS */
    .band {
      background: var(--paper);
      border-bottom: 1px solid var(--line);
      padding: 14px 22px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px 20px;
      flex-wrap: wrap;
    }
    .band-brand { display: flex; align-items: center; gap: 8px; font-weight: 700; font-size: var(--fs-base); }
    .band-brand img { width: 26px; height: 26px; display: block; }
    .band-status { flex: 1 1 260px; }
    .band-status h1 { font-size: var(--fs-lg); line-height: 1.15; font-weight: 750; letter-spacing: -0.015em; }
    .band-status p { font-size: var(--fs-sm); color: var(--text-2); margin-top: 2px; font-variant-numeric: tabular-nums; }
    .band.is-sos { background: var(--siren); border-bottom-color: var(--siren-deep); color: #FFFFFF; }
    .band.is-sos .band-status p { color: rgba(255, 255, 255, 0.9); }
    .band.is-sos .band-brand img { box-shadow: 0 0 0 1.5px rgba(255, 255, 255, 0.6); border-radius: var(--r-xs); }
    .live-dot { display: inline-block; width: 9px; height: 9px; border-radius: 50%; background: var(--safe); margin-right: 8px; vertical-align: 2px; }
    .band.is-sos .live-dot { background: #FFFFFF; animation: blink 1.4s ease-in-out infinite; }
    @keyframes blink { 50% { opacity: 0.3; } }

    /* Layout: details column + map. On phones: person and calls, then map, then details */
    .layout {
      flex: 1;
      display: grid;
      grid-template-columns: 380px 1fr;
      grid-template-areas: "who map" "info map";
      grid-template-rows: auto 1fr;
      min-height: 0;
    }
    .who { grid-area: who; }
    .info { grid-area: info; overflow-y: auto; }
    .map-wrap { grid-area: map; position: relative; min-height: 420px; border-left: 1px solid var(--line); }
    .who, .info { background: var(--concrete); padding: 18px 20px 0 20px; }
    .info { padding-bottom: 28px; }
    /* Desktop: the page is the viewport; only the details column scrolls */
    @media (min-width: 861px) {
      html, body { height: 100%; }
      body { overflow: hidden; }
      .layout { overflow: hidden; }
    }
    @media (max-width: 860px) {
      .layout { grid-template-columns: 1fr; grid-template-areas: "who" "map" "info"; grid-template-rows: auto; }
      .map-wrap { height: 58vh; min-height: 320px; border-left: none; border-top: 1px solid var(--line); border-bottom: 1px solid var(--line); }
      .who { padding-bottom: 16px; }
      .info { padding-top: 16px; }
    }

    .person { display: flex; align-items: center; gap: 14px; }
    .avatar {
      width: 56px; height: 56px; border-radius: 50%;
      background: var(--paper); border: 1.5px solid var(--line-strong);
      display: flex; align-items: center; justify-content: center;
      font-size: var(--fs-lg); font-weight: 700; overflow: hidden; flex-shrink: 0;
    }
    .avatar img { width: 100%; height: 100%; object-fit: cover; display: block; }
    .person-name { font-size: var(--fs-lg); font-weight: 700; line-height: 1.2; }
    .person-sub { font-size: var(--fs-sm); color: var(--text-2); font-variant-numeric: tabular-nums; }

    .calls { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-top: 16px; }
    .btn {
      display: flex; align-items: center; justify-content: center; gap: 8px;
      min-height: 46px; padding: 11px 14px; border-radius: var(--r-control);
      font-size: var(--fs-base); font-weight: 600; text-decoration: none; cursor: pointer;
      border: 1px solid var(--line-strong); background: var(--paper); color: var(--tar);
      transition: background-color 0.15s ease;
    }
    .btn:hover { background: var(--paper-2); }
    .btn:active { transform: translateY(1px); }
    .btn-call { background: var(--inverse); border-color: var(--inverse); color: var(--on-inverse); }
    .btn-call:hover { background: var(--inverse-hover); }
    body.is-sos .btn-call { background: var(--siren); border-color: var(--siren-deep); box-shadow: 0 2px 0 var(--siren-deep); }
    body.is-sos .btn-call:hover { background: var(--siren-deep); }
    .btn-wa { background: var(--wa); border-color: var(--wa-hover); color: var(--wa-ink); }
    .btn-wa:hover { background: var(--wa-hover); }
    .btn-wide { grid-column: 1 / -1; }
    .btn svg { width: 17px; height: 17px; flex-shrink: 0; }

    .group { background: var(--paper); border: 1px solid var(--line); border-radius: var(--r-group); margin-bottom: 14px; overflow: hidden; }
    .group h2 { font-size: var(--fs-md); font-weight: 650; padding: 14px 16px 4px 16px; }
    .group-body { padding: 6px 16px 14px 16px; font-size: var(--fs-sm); color: var(--text-2); }

    dl.facts { padding: 4px 16px 6px 16px; }
    .fact { display: flex; justify-content: space-between; align-items: baseline; gap: 16px; padding: 9px 0; border-top: 1px solid var(--line); font-size: var(--fs-sm); }
    .fact:first-child { border-top: none; }
    .fact dt { color: var(--text-2); flex-shrink: 0; }
    .fact dd { font-weight: 600; text-align: right; font-variant-numeric: tabular-nums; min-width: 0; overflow-wrap: anywhere; }
    .fact dd.is-medical { color: var(--siren-deep); font-weight: 600; }

    .police-name { font-size: var(--fs-md); font-weight: 650; color: var(--tar); }
    .police-addr { font-size: var(--fs-sm); color: var(--text-2); margin-top: 2px; }
    .police-phone { margin-top: 10px; font-size: var(--fs-sm); color: var(--text-2); }
    .police-phone b { display: block; font-size: var(--fs-md); font-weight: 650; color: var(--tar); font-variant-numeric: tabular-nums; margin-top: 2px; }
    .police-actions { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-top: 12px; }
    .police-actions .btn { min-height: 40px; font-size: var(--fs-sm); }

    .log-item { padding: 10px 0; border-top: 1px solid var(--line); color: var(--tar); }
    .log-item:first-child { border-top: none; }
    .log-time { font-size: var(--fs-xs); color: var(--text-3); margin-top: 2px; font-variant-numeric: tabular-nums; }

    #map { position: absolute; inset: 0; background: var(--paper-2); }
    #map .leaflet-tile-pane { filter: var(--map-filter); }
    .leaflet-control-attribution { display: none !important; }
    .leaflet-bar a { color: var(--tar) !important; background: var(--paper) !important; border-color: var(--line) !important; }
    .follow-btn {
      position: absolute; right: 12px; bottom: 12px; z-index: 500;
      min-height: 38px; padding: 8px 12px; border-radius: var(--r-sm);
      background: var(--paper); border: 1px solid var(--line-strong); color: var(--tar);
      font-size: var(--fs-sm); font-weight: 600; cursor: pointer;
      box-shadow: 0 2px 6px rgba(27, 31, 39, 0.15);
    }
    .follow-btn[aria-pressed="true"] { background: var(--rickshaw); border-color: var(--rickshaw-edge); color: var(--on-rickshaw); }

    .pin { position: relative; width: 20px; height: 20px; border-radius: 50%; border: 3px solid var(--paper); box-shadow: 0 1px 4px rgba(27, 31, 39, 0.45); }
    .pin::after { content: ''; position: absolute; inset: -9px; border-radius: 50%; background: currentColor; opacity: 0.3; animation: ring 1.6s ease-out infinite; }
    @keyframes ring { from { transform: scale(0.5); opacity: 0.45; } to { transform: scale(1.6); opacity: 0; } }

    @media (prefers-reduced-motion: reduce) {
      *, *::before, *::after { animation: none !important; transition: none !important; }
    }
  </style>
</head>
<body>

  <header class="band" id="top-banner">
    <div class="band-brand"><img src="/mark.svg" alt="">SafePulse</div>
    <div class="band-status">
      <h1 id="status-headline">Loading location…</h1>
      <p><span class="live-dot" aria-hidden="true"></span><span id="last-update">Connecting…</span></p>
    </div>
  </header>

  <main class="layout">
    <section class="who" aria-label="Person">
      <div class="person">
        <div class="avatar" id="avatar">?</div>
        <div>
          <div class="person-name" id="user-name">Loading…</div>
          <div class="person-sub" id="user-phone"></div>
        </div>
      </div>
      <div class="calls">
        <a id="call-victim-btn" href="#" class="btn btn-call">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/></svg>
          <span id="call-victim-label">Call</span>
        </a>
        <a id="whatsapp-victim-btn" href="#" target="_blank" rel="noopener" class="btn btn-wa">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/></svg>
          WhatsApp
        </a>
        <a href="tel:112" class="btn">Call police, 112</a>
        <a id="gmaps-btn" href="#" target="_blank" rel="noopener" class="btn">Google Maps</a>
      </div>
    </section>

    <div class="map-wrap">
      <div id="map" role="region" aria-label="Map of live location"></div>
      <button type="button" id="follow-toggle-btn" class="follow-btn" aria-pressed="true" onclick="toggleAutoFollow()">Following</button>
    </div>

    <section class="info" aria-label="Details">
      <div class="group">
        <dl class="facts">
          <div class="fact"><dt>Status</dt><dd id="session-status">Connecting</dd></div>
          <div class="fact"><dt>Blood group</dt><dd id="blood-group">Not set</dd></div>
          <div class="fact"><dt>Medical notes</dt><dd id="victim-medical" class="is-medical">None</dd></div>
          <div class="fact"><dt>Battery</dt><dd id="battery-level">–</dd></div>
          <div class="fact"><dt>Accuracy</dt><dd id="gps-accuracy">–</dd></div>
          <div class="fact"><dt>Coordinates</dt><dd id="coords">–</dd></div>
          <div class="fact"><dt>Phone</dt><dd id="victim-phone">–</dd></div>
          <div class="fact"><dt>WhatsApp</dt><dd id="victim-whatsapp">–</dd></div>
          <div class="fact"><dt>Home or hostel</dt><dd id="victim-address">–</dd></div>
          <div class="fact"><dt>Points on the trail</dt><dd id="trail-count">0</dd></div>
        </dl>
      </div>

      <div class="group" id="police-station-card">
        <h2>Nearest police station <span id="police-dist-badge" style="float:right; font-size:14px; font-weight:600; color:var(--text-2);"></span></h2>
        <div class="group-body" id="police-station-body">Finding the closest station…</div>
      </div>

      <div class="group">
        <h2>Who has been alerted</h2>
        <div class="group-body" id="notifications-list">Loading…</div>
      </div>
    </section>
  </main>

  <script>
    const sessionId = "${sessionId}";
    let map = null;
    let marker = null;
    let circle = null;
    let polyline = null;
    let pathCoordinates = [];
    let autoFollow = true;
    let lastCoordKey = '';
    let isEmergencyVisual = false;
    let firstName = 'them';

    function esc(v) {
      return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
        return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
      });
    }

    function toggleAutoFollow() {
      autoFollow = !autoFollow;
      const btn = document.getElementById('follow-toggle-btn');
      btn.setAttribute('aria-pressed', autoFollow ? 'true' : 'false');
      btn.innerText = autoFollow ? 'Following ' + firstName : 'Re-centre on ' + firstName;
      if (autoFollow && marker && map) map.panTo(marker.getLatLng());
    }

    function pinColor(isSos) {
      const v = getComputedStyle(document.documentElement).getPropertyValue(isSos ? '--siren' : '--tar').trim();
      return v || (isSos ? '#D3241C' : '#1B1F27');
    }

    function createPinIcon(isSos) {
      const color = pinColor(isSos);
      return L.divIcon({
        className: '',
        html: '<div class="pin" style="background:' + color + ';color:' + color + ';"></div>',
        iconSize: [20, 20],
        iconAnchor: [10, 10]
      });
    }

    function initMap(lat, lng, initialPath, isSos) {
      map = L.map('map', { attributionControl: false }).setView([lat, lng], 17);
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19 }).addTo(map);
      map.on('dragstart', function () { if (autoFollow) toggleAutoFollow(); });
      window.addEventListener('resize', function () { map.invalidateSize(); });

      isEmergencyVisual = isSos;
      const color = pinColor(isSos);
      marker = L.marker([lat, lng], { icon: createPinIcon(isSos) }).addTo(map);
      circle = L.circle([lat, lng], { color: color, fillColor: color, fillOpacity: 0.1, weight: 1, radius: 25 }).addTo(map);
      polyline = L.polyline(initialPath || [[lat, lng]], { color: color, weight: 4, opacity: 0.85 }).addTo(map);
    }

    function timeOf(d) {
      return new Date(d).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', second: '2-digit' });
    }

    async function fetchEmergencyData() {
      try {
        const res = await fetch('/api/emergency/public/' + sessionId + '?_t=' + Date.now());
        if (!res.ok) throw new Error('Failed to load session');
        const data = await res.json();

        const session = data.session;
        const profile = data.profile;
        const user = data.user;
        const isSos = session.status === 'ACTIVE' || session.status === 'ACTIVATING';
        const isOver = session.status === 'RESOLVED' || session.status === 'CANCELLED';

        document.getElementById('top-banner').classList.toggle('is-sos', isSos);
        document.body.classList.toggle('is-sos', isSos);

        const name = profile?.fullName || user?.email || 'SafePulse user';
        const newFirst = name.split(' ')[0];
        if (newFirst !== firstName) {
          firstName = newFirst;
          document.getElementById('follow-toggle-btn').innerText = autoFollow ? 'Following ' + firstName : 'Re-centre on ' + firstName;
        }
        document.getElementById('user-name').innerText = name;
        document.getElementById('call-victim-label').innerText = 'Call ' + firstName;

        const started = session.activatedAt || session.createdAt;
        const headline = isSos
          ? firstName + ' sent an SOS' + (started ? ' at ' + new Date(started).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : '')
          : (isOver ? firstName + ' is marked safe' : firstName + ' is sharing their location with you');
        document.getElementById('status-headline').innerText = headline;
        document.title = headline + ' · SafePulse';

        const avatarEl = document.getElementById('avatar');
        if (profile?.profilePhoto) {
          if (!avatarEl.querySelector('img')) {
            const img = document.createElement('img');
            img.alt = '';
            img.src = profile.profilePhoto;
            img.onerror = function () { avatarEl.innerText = name.charAt(0).toUpperCase(); };
            avatarEl.innerHTML = '';
            avatarEl.appendChild(img);
          }
        } else {
          avatarEl.innerText = name.charAt(0).toUpperCase();
        }

        const waNum = profile?.whatsappNumber || user?.phone || '';
        document.getElementById('user-phone').innerText = user?.phone || '';
        document.getElementById('victim-phone').innerText = user?.phone || 'Not shared';
        document.getElementById('victim-whatsapp').innerText = waNum || 'Not linked';
        document.getElementById('victim-address').innerText = profile?.homeAddress || 'Not shared';
        document.getElementById('victim-medical').innerText = profile?.medicalNotes || 'None';
        document.getElementById('blood-group').innerText = profile?.emergencyBloodGroup || 'Not set';
        document.getElementById('battery-level').innerText = (session.batteryLevel || 85) + '%';
        document.getElementById('gps-accuracy').innerText = 'Within ' + Math.round(session.lastLocationAccuracy || 5) + ' m';

        const statusWords = { ACTIVE: 'SOS on', ACTIVATING: 'SOS starting', LIVE_RADAR: 'Sharing location', RESOLVED: 'Safe', CANCELLED: 'Ended' };
        const statusEl = document.getElementById('session-status');
        statusEl.innerText = statusWords[session.status] || session.status;
        statusEl.style.color = isSos ? 'var(--siren)' : (isOver ? 'var(--safe)' : 'var(--tar)');

        if (user?.phone) document.getElementById('call-victim-btn').href = 'tel:' + user.phone;
        if (waNum) {
          const cleanWa = waNum.replace(/[^0-9]/g, '');
          document.getElementById('whatsapp-victim-btn').href = 'https://wa.me/' + cleanWa + '?text=' + encodeURIComponent('Hi ' + firstName + ', I can see your location on SafePulse. Are you safe?');
        }

        const lat = Number(session.lastLatitude || 28.5450);
        const lng = Number(session.lastLongitude || 77.1926);
        document.getElementById('coords').innerText = lat.toFixed(5) + ', ' + lng.toFixed(5);
        document.getElementById('gmaps-btn').href = 'https://www.google.com/maps?q=' + lat + ',' + lng;

        const pingTime = session.lastLocationAt ? timeOf(session.lastLocationAt) : timeOf(Date.now());
        document.getElementById('last-update').innerText = 'Location updated ' + pingTime;

        const allUpdates = data.locationUpdates && data.locationUpdates.length > 0
          ? data.locationUpdates.map(u => [Number(u.latitude), Number(u.longitude)])
          : [[lat, lng]];
        const lastTrailPt = allUpdates[allUpdates.length - 1];
        if (!lastTrailPt || Math.abs(lastTrailPt[0] - lat) > 0.00001 || Math.abs(lastTrailPt[1] - lng) > 0.00001) {
          allUpdates.push([lat, lng]);
        }
        pathCoordinates = allUpdates;
        document.getElementById('trail-count').innerText = String(pathCoordinates.length);

        const coordKey = lat.toFixed(6) + ',' + lng.toFixed(6);
        if (!map) {
          initMap(lat, lng, pathCoordinates, isSos);
          lastCoordKey = coordKey;
        } else {
          if (isEmergencyVisual !== isSos) {
            isEmergencyVisual = isSos;
            const color = pinColor(isSos);
            marker.setIcon(createPinIcon(isSos));
            circle.setStyle({ color: color, fillColor: color });
            polyline.setStyle({ color: color });
          }
          marker.setLatLng([lat, lng]);
          circle.setLatLng([lat, lng]);
          circle.setRadius(Math.max(12, Number(session.lastLocationAccuracy || 15)));
          polyline.setLatLngs(pathCoordinates);
          if (autoFollow && coordKey !== lastCoordKey) map.panTo([lat, lng]);
          lastCoordKey = coordKey;
        }

        const channelWords = { WHATSAPP: 'WhatsApp', SMS: 'SMS', PUSH: 'app notification', EMAIL: 'email', CALL: 'call' };
        const notifsEl = document.getElementById('notifications-list');
        if (data.notifications && data.notifications.length > 0) {
          notifsEl.innerHTML = data.notifications.map(function (n) {
            const ch = channelWords[String(n.channel || '').toUpperCase()] || String(n.channel || '').toLowerCase();
            // the stored message is the full SMS; show its readable part, not the emoji or the link back to this page
            let text = String(n.message || '').replace(/https?:[^ ]+/g, '').replace(/\\p{Extended_Pictographic}/gu, '').replace(/[*_]/g, '').trim();
            text = text.replace(/^EMERGENCY ALERT from SafePulse!?\\s*/i, '').replace(/Live tracking:?\\s*$/i, '').trim();
            if (text.length > 110) text = text.slice(0, 107).trim() + '…';
            return '<div class="log-item"><div>' + esc(text || 'Alert sent') + '</div>' +
              '<div class="log-time">By ' + esc(ch) + ' at ' + esc(timeOf(n.createdAt)) + '</div></div>';
          }).join('');
        } else {
          notifsEl.innerText = isSos ? 'Alerts are going out now.' : 'Nobody has been alerted. Alerts go out only when ' + firstName + ' sends an SOS.';
        }

        const policeBodyEl = document.getElementById('police-station-body');
        const policeBadgeEl = document.getElementById('police-dist-badge');
        const pInfo = data.policeInfo;
        if (policeBodyEl && pInfo) {
          const st = pInfo.nearest;
          const phoneSt = (st && st.phone) ? st : pInfo.nearestWithPhone;
          if (st) {
            policeBadgeEl.innerText = st.distanceKm + ' km';
            const callHref = (phoneSt && phoneSt.dialPhone) ? ('tel:' + phoneSt.dialPhone) : 'tel:112';
            const phoneDisplay = ((phoneSt && phoneSt.phone) ? phoneSt.phone : '112 or 1091').split(',').map(function (x) { return x.trim(); }).filter(Boolean).join('<br>');
            const phoneNote = (!st.phone && phoneSt && phoneSt.name !== st.name)
              ? ('No direct number. Closest one is ' + phoneSt.name)
              : (st.phone ? 'Station phone' : 'No station phone listed');
            policeBodyEl.innerHTML =
              '<div class="police-name">' + esc(st.name) + '</div>' +
              '<div class="police-addr">' + esc(st.address || 'Address not listed') + '</div>' +
              '<div class="police-phone">' + esc(phoneNote) + '<b>' + phoneDisplay.split('<br>').map(esc).join('<br>') + '</b></div>' +
              '<div class="police-actions">' +
                '<a href="' + esc(callHref) + '" class="btn btn-call">Call station</a>' +
                '<a href="' + esc(st.mapsUrl) + '" target="_blank" rel="noopener" class="btn">Directions</a>' +
              '</div>';
          } else {
            policeBadgeEl.innerText = '';
            policeBodyEl.innerHTML = 'No station found for this area. Call <b>112</b> (police) or <b>1091</b> (women helpline).';
          }
        }
      } catch (err) {
        console.error('Tracking fetch error:', err);
        document.getElementById('last-update').innerText = 'Lost connection. Trying again…';
      }
    }

    fetchEmergencyData();
    setInterval(fetchEmergencyData, 2000);
  </script>
</body>
</html>`);
});

// Demo hospitals have a password that is in this public code, and a real medical SOS could be
// sent to one. They are only created when SEED_DEMO_HOSPITALS=true is set, for local testing.
async function ensureDemoPartnersSeeded() {
  if (process.env.SEED_DEMO_HOSPITALS !== 'true') return;
  try {
    const count = await prisma.hospital.count();
    if (count > 0) return;
    console.log('🌱 Seeding CareBridge demo partner hospitals...');
    const passwordHash = await bcrypt.hash('hospital123', 10);
    await prisma.hospital.createMany({
      data: [
        {
          name: 'Aarogya Multispeciality Hospital',
          email: 'aarogya@carebridge.org',
          phone: '+911123456780',
          passwordHash,
          providerType: 'HOSPITAL',
          contactPerson: 'Dr. Meera Nair',
          licenseNumber: 'DL-HOSP-10293',
          address: 'Ring Road, South Campus, New Delhi 110021',
          latitude: 28.5478,
          longitude: 77.1955,
          status: 'APPROVED',
          approvedAt: new Date(),
          isOnline: true,
          totalBeds: 120,
          availableBeds: 14,
          icuTotal: 20,
          icuAvailable: 3,
          emergencyBeds: 15,
          emergencyBedsAvailable: 5,
          hasAmbulance: true,
          ambulanceCount: 6,
          ambulancesAvailable: 2,
        },
        {
          name: 'LifeLine Emergency & Trauma Centre',
          email: 'lifeline@carebridge.org',
          phone: '+911126677880',
          passwordHash,
          providerType: 'HOSPITAL',
          contactPerson: 'Dr. Arjun Rao',
          licenseNumber: 'DL-HOSP-55821',
          address: 'Outer Ring Road, Hauz Khas, New Delhi 110016',
          latitude: 28.5494,
          longitude: 77.2001,
          status: 'APPROVED',
          approvedAt: new Date(),
          isOnline: true,
          totalBeds: 80,
          availableBeds: 6,
          icuTotal: 12,
          icuAvailable: 1,
          emergencyBeds: 10,
          emergencyBedsAvailable: 4,
          hasAmbulance: true,
          ambulanceCount: 4,
          ambulancesAvailable: 1,
        },
        {
          name: 'CityCare Clinic',
          email: 'citycare@carebridge.org',
          phone: '+911129988770',
          passwordHash,
          providerType: 'CLINIC',
          contactPerson: 'Dr. Sana Khan',
          address: 'Green Park Market, New Delhi 110016',
          latitude: 28.5585,
          longitude: 77.2066,
          status: 'APPROVED',
          approvedAt: new Date(),
          isOnline: true,
          totalBeds: 15,
          availableBeds: 4,
          emergencyBeds: 4,
          emergencyBedsAvailable: 2,
          hasAmbulance: false,
        },
        {
          name: 'RapidResponse Ambulance Network',
          email: 'rapid@carebridge.org',
          phone: '+911100112233',
          passwordHash,
          providerType: 'AMBULANCE',
          contactPerson: 'Vikram Singh',
          address: 'Dispatch Hub, Saket, New Delhi 110017',
          latitude: 28.5245,
          longitude: 77.2066,
          status: 'PENDING',
          isOnline: true,
          hasAmbulance: true,
          ambulanceCount: 10,
          ambulancesAvailable: 7,
        },
      ],
    });

    const aarogya = await prisma.hospital.findUnique({ where: { email: 'aarogya@carebridge.org' } });
    if (aarogya) {
      await prisma.doctor.createMany({
        data: [
          { hospitalId: aarogya.id, name: 'Dr. Meera Nair', specialty: 'Emergency Medicine', isAvailable: true, shiftStart: '08:00', shiftEnd: '20:00' },
          { hospitalId: aarogya.id, name: 'Dr. Rohit Verma', specialty: 'Cardiology', isAvailable: true, shiftStart: '09:00', shiftEnd: '17:00' },
          { hospitalId: aarogya.id, name: 'Dr. Kavya Iyer', specialty: 'Orthopaedics / Trauma', isAvailable: false, shiftStart: '20:00', shiftEnd: '08:00' },
        ],
      });
    }
    const lifeline = await prisma.hospital.findUnique({ where: { email: 'lifeline@carebridge.org' } });
    if (lifeline) {
      await prisma.doctor.createMany({
        data: [
          { hospitalId: lifeline.id, name: 'Dr. Arjun Rao', specialty: 'Trauma Surgery', isAvailable: true, shiftStart: '00:00', shiftEnd: '23:59' },
          { hospitalId: lifeline.id, name: 'Dr. Neha Gupta', specialty: 'Critical Care', isAvailable: true, shiftStart: '08:00', shiftEnd: '20:00' },
        ],
      });
    }
    console.log('✅ CareBridge partner seed complete! (login: aarogya@carebridge.org / hospital123)');
  } catch (err) {
    console.error('CareBridge partner seed failed (DB may still be initializing):', err);
  }
}

app.listen(PORT, () => {
  console.log(`🚀 SafePulse Guardian Backend running on http://localhost:${PORT}`);
  ensureDemoPartnersSeeded();
});
