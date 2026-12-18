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
  res.json({ status: 'OK', service: 'SafePulse Guardian Server', timestamp: new Date().toISOString() });
});

// Remote App Version Check for In-App Update Popup
app.get('/api/app-version', (req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  const defaultNotes = [
    '6-Digit Email OTP Verification via Brevo',
    'Cleaner Login & Registration Flow',
    'Unified Emerald Header Action Buttons',
    'Local Plus Jakarta Sans Typography & Stability Fixes',
  ].join('\n');

  res.json({
    latestVersion: (process.env.LATEST_APP_VERSION || '1.1.0').trim(),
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
  <meta name="color-scheme" content="dark">
  <title>SafePulse Live Guardian Tracker</title>
  <link rel="icon" type="image/png" sizes="192x192" href="/icon-192.png">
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
    :root {
      color-scheme: dark;
      --bg-base: #0B0D0E;
      --bg-panel: #111417;
      --bg-card: #14171A;
      --border-green: rgba(255, 255, 255, 0.09);
      --accent-green: #22C55E;
      --accent-green-text: #4ADE80;
      --accent-danger: #EF4444;
      --text-primary: #F3F4F6;
      --text-secondary: #9CA3AF;
    }
    * { box-sizing: border-box; margin: 0; padding: 0; font-family: 'Roboto', system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif !important; -webkit-font-smoothing: antialiased; }
    body { background: var(--bg-base); color: var(--text-primary); min-height: 100vh; display: flex; flex-direction: column; }

    .emergency-banner {
      background: #14171A;
      border-bottom: 1px solid rgba(255, 255, 255, 0.08);
      padding: 14px 22px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      flex-wrap: wrap;
      gap: 10px;
      box-shadow: 0 4px 20px rgba(0, 0, 0, 0.55);
    }
    .emergency-banner.is-sos {
      background: linear-gradient(90deg, #DC2626, #991B1B);
      border-bottom-color: rgba(248, 113, 113, 0.5);
      animation: pulseAlert 2s infinite;
    }
    @keyframes pulseAlert {
      0% { opacity: 1; }
      50% { opacity: 0.9; }
      100% { opacity: 1; }
    }
    .emergency-title { font-size: 18px; font-weight: 800; letter-spacing: 0.4px; display: flex; align-items: center; gap: 10px; }
    .live-badge {
      background: rgba(34, 197, 94, 0.18); color: #4ADE80; border: 1px solid rgba(34, 197, 94, 0.45);
      font-size: 11px; font-weight: 800; padding: 4px 10px; border-radius: 9999px;
      text-transform: uppercase; letter-spacing: 0.8px;
    }
    .emergency-banner.is-sos .live-badge {
      background: #FFFFFF; color: #DC2626; border-color: #FFFFFF;
    }

    .main-container {
      display: grid;
      grid-template-columns: 380px 1fr;
      flex: 1;
      height: calc(100vh - 60px);
    }
    @media (max-width: 860px) {
      .main-container { grid-template-columns: 1fr; height: auto; }
      #map { height: 420px !important; }
    }

    .sidebar {
      background: var(--bg-panel);
      border-right: 1px solid var(--border-green);
      padding: 20px;
      overflow-y: auto;
      display: flex;
      flex-direction: column;
      gap: 16px;
    }

    .card {
      background: var(--bg-card);
      border: 1px solid var(--border-green);
      border-radius: 16px;
      padding: 16px;
    }

    .person-header {
      display: flex;
      align-items: center;
      gap: 14px;
      margin-bottom: 12px;
    }
    .avatar {
      width: 52px; height: 52px; border-radius: 50%;
      background: linear-gradient(135deg, #16A34A, #059669); display: flex; align-items: center; justify-content: center;
      font-size: 22px; font-weight: 800; color: #FFF; border: 2px solid #4ADE80;
    }
    .person-name { font-size: 19px; font-weight: 700; color: #FFF; }
    .person-role { font-size: 13px; color: #86EFAC; }

    .detail-row {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding: 8px 0;
      border-bottom: 1px solid rgba(34, 197, 94, 0.12);
      font-size: 13px;
    }
    .detail-row:last-child { border-bottom: none; }
    .detail-label { color: var(--text-secondary); }
    .detail-val { font-weight: 600; color: var(--text-primary); }

    .status-pill {
      display: inline-block;
      padding: 4px 11px;
      border-radius: 9999px;
      font-weight: 800;
      font-size: 11px;
    }
    .status-ACTIVE, .status-ACTIVATING { background: rgba(239, 68, 68, 0.2); color: #FCA5A5; border: 1px solid rgba(239, 68, 68, 0.45); }
    .status-LIVE_RADAR { background: rgba(34, 197, 94, 0.18); color: #4ADE80; border: 1px solid rgba(34, 197, 94, 0.45); }
    .status-RESOLVED { background: rgba(16, 185, 129, 0.18); color: #6EE7B7; border: 1px solid rgba(16, 185, 129, 0.4); }
    .status-CANCELLED { background: rgba(156, 163, 175, 0.15); color: #D1D5DB; }

    .actions { display: flex; flex-direction: column; gap: 9px; }
    .btn {
      display: flex; align-items: center; justify-content: center; gap: 8px;
      padding: 13px 16px; border-radius: 12px; text-decoration: none;
      font-weight: 700; font-size: 14px; cursor: pointer; border: none;
      transition: transform 0.15s, opacity 0.15s;
    }
    .btn:active { transform: scale(0.98); }
    .btn-call { background: #DC2626; color: #FFF; }
    .btn-police { background: #14532D; color: #DCFCE7; border: 1px solid rgba(34, 197, 94, 0.4); }
    .btn-maps { background: linear-gradient(135deg, #22C55E, #16A34A); color: #031208; }
    .btn-follow { background: #0D1912; color: #4ADE80; border: 1px solid rgba(34, 197, 94, 0.35); }

    .notif-item {
      font-size: 12px;
      background: #0A140E;
      border-left: 3px solid #22C55E;
      padding: 10px 12px;
      border-radius: 8px;
      margin-top: 8px;
      line-height: 1.4;
    }
    .notif-time { font-size: 11px; color: #86EFAC; margin-top: 4px; }

    #map {
      height: 100%;
      width: 100%;
      background: #050806;
    }
    #map .leaflet-tile-pane {
      filter: invert(95%) hue-rotate(180deg) brightness(92%) contrast(92%);
    }

    .leaflet-control-attribution { display: none !important; }
    @keyframes ripple {
      0% { transform: scale(0.6); opacity: 1; }
      100% { transform: scale(2.4); opacity: 0; }
    }
  </style>
</head>
<body>

  <div class="emergency-banner" id="top-banner">
    <div class="emergency-title">
      <img src="/shield-icon.png" alt="SafePulse" style="width:28px; height:28px; border-radius:8px; object-fit:cover;">
      <span>SAFEPULSE GUARDIAN TRACKER</span>
      <span class="live-badge" id="live-badge">LIVE RADAR</span>
    </div>
    <div style="display:flex; align-items:center; gap: 12px;">
      <span id="trail-count" style="font-size:12px; font-weight:700; color:#BBF7D0;">0 pts traced</span>
      <span id="last-update" style="font-size: 13px; font-weight: 600;">Connecting...</span>
    </div>
  </div>

  <div class="main-container">
    <div class="sidebar">
      
      <div class="card">
        <div class="person-header">
          <div class="avatar" id="avatar">P</div>
          <div>
            <div class="person-name" id="user-name">Loading Member Info...</div>
            <div class="person-role" id="user-phone">SafePulse Protected Member</div>
          </div>
        </div>

        <div class="detail-row">
          <span class="detail-label">Tracking Status</span>
          <span class="status-pill status-LIVE_RADAR" id="session-status">CONNECTING</span>
        </div>
        <div class="detail-row">
          <span class="detail-label">Blood Group</span>
          <span class="detail-val" id="blood-group">Unknown</span>
        </div>
        <div class="detail-row">
          <span class="detail-label">Phone Number</span>
          <span class="detail-val" id="victim-phone">--</span>
        </div>
        <div class="detail-row">
          <span class="detail-label">WhatsApp</span>
          <span class="detail-val" id="victim-whatsapp" style="color: #4ADE80; font-weight: 700;">--</span>
        </div>
        <div class="detail-row">
          <span class="detail-label">Home / Campus</span>
          <span class="detail-val" id="victim-address" style="font-size: 12px; max-width: 200px; text-align: right;">--</span>
        </div>
        <div class="detail-row">
          <span class="detail-label">Medical Notes</span>
          <span class="detail-val" id="victim-medical" style="font-size: 12px; color: #FBBF24; max-width: 200px; text-align: right;">--</span>
        </div>
        <div class="detail-row">
          <span class="detail-label">Battery Level</span>
          <span class="detail-val" id="battery-level">--%</span>
        </div>
        <div class="detail-row">
          <span class="detail-label">GPS Accuracy</span>
          <span class="detail-val" id="gps-accuracy" style="color: #4ADE80;">±--m</span>
        </div>
        <div class="detail-row">
          <span class="detail-label">Live Coordinates</span>
          <span class="detail-val" id="coords" style="font-family: monospace;">--</span>
        </div>
      </div>

      <div class="card" id="police-station-card">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom: 6px;">
          <span style="font-size: 12px; font-weight: 700; color: #E5E7EB;">Nearby Police Station</span>
          <span id="police-dist-badge" style="font-size: 11px; font-weight: 600; color: #4ADE80;">Locating...</span>
        </div>
        <div id="police-station-body" style="font-size: 13px; color: var(--text-secondary); line-height: 1.45;">
          Finding nearest police station for this location...
        </div>
      </div>

      <div class="actions">
        <button id="follow-toggle-btn" class="btn btn-follow" onclick="toggleAutoFollow()">
          Auto-Follow Pin: ON
        </button>
        <a id="call-victim-btn" href="#" class="btn btn-call">
          Call Member
        </a>
        <a id="whatsapp-victim-btn" href="#" target="_blank" class="btn" style="background:#25D366; color:#031208;">
          Message on WhatsApp
        </a>
        <a href="tel:112" class="btn btn-police">
          Call Police (112)
        </a>
        <a id="gmaps-btn" href="#" target="_blank" class="btn btn-maps">
          Open in Google Maps
        </a>
      </div>

      <div class="card">
        <div style="font-size: 13px; font-weight: 700; color: #E5E7EB; margin-bottom: 8px;">
          Alert Log
        </div>
        <div id="notifications-list">
          <div style="font-size: 13px; color: var(--text-secondary);">Fetching alert logs...</div>
        </div>
      </div>

    </div>

    <div id="map"></div>
  </div>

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

    function toggleAutoFollow() {
      autoFollow = !autoFollow;
      document.getElementById('follow-toggle-btn').innerText = autoFollow
        ? 'Auto-Follow Pin: ON'
        : 'Free Pan Mode (Tap to Re-Center)';
      if (autoFollow && marker && map) {
        map.panTo(marker.getLatLng());
      }
    }

    function createPinIcon(isSos) {
      const color = isSos ? '#EF4444' : '#22C55E';
      const glow = isSos ? 'rgba(239,68,68,0.45)' : 'rgba(34,197,94,0.45)';
      return L.divIcon({
        className: 'custom-icon',
        html: '<div style="background:' + color + ';width:20px;height:20px;border-radius:50%;border:3px solid white;box-shadow:0 0 18px ' + color + ';position:relative;"><div style="position:absolute;top:-8px;left:-8px;width:30px;height:30px;border-radius:50%;background:' + glow + ';animation:ripple 1.5s infinite;"></div></div>',
        iconSize: [20, 20],
        iconAnchor: [10, 10]
      });
    }

    function initMap(lat, lng, initialPath, isSos) {
      map = L.map('map', { attributionControl: false }).setView([lat, lng], 17);
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19
      }).addTo(map);

      isEmergencyVisual = isSos;
      marker = L.marker([lat, lng], { icon: createPinIcon(isSos) }).addTo(map);
      marker.bindPopup('<b>📍 Live Location</b><br>Streaming telemetry active').openPopup();

      const color = isSos ? '#EF4444' : '#22C55E';
      circle = L.circle([lat, lng], {
        color: color,
        fillColor: color,
        fillOpacity: 0.16,
        radius: 25
      }).addTo(map);

      polyline = L.polyline(initialPath || [[lat, lng]], {
        color: color,
        weight: 4,
        opacity: 0.9,
        dashArray: '6, 6'
      }).addTo(map);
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

        const banner = document.getElementById('top-banner');
        if (isSos) banner.classList.add('is-sos');
        else banner.classList.remove('is-sos');

        const name = profile?.fullName || user?.email || 'SafePulse User';
        document.getElementById('user-name').innerText = name;
        const avatarEl = document.getElementById('avatar');
        if (profile?.profilePhoto) {
          avatarEl.innerHTML = '<img src="' + profile.profilePhoto + '" alt="Profile" style="width:100%;height:100%;object-fit:cover;border-radius:50%;" onerror="this.parentElement.innerText=\\'' + name.charAt(0).toUpperCase() + '\\'" />';
        } else {
          avatarEl.innerText = name.charAt(0).toUpperCase();
        }
        document.getElementById('user-phone').innerText = user?.phone || 'Protected Member';
        document.getElementById('victim-phone').innerText = user?.phone || 'N/A';
        const waNum = profile?.whatsappNumber || user?.phone || '';
        document.getElementById('victim-whatsapp').innerText = waNum || 'Not linked';
        document.getElementById('victim-address').innerText = profile?.homeAddress || 'Campus Hostel / New Delhi';
        document.getElementById('victim-medical').innerText = profile?.medicalNotes || 'No known allergies';
        document.getElementById('blood-group').innerText = profile?.emergencyBloodGroup || 'Not specified';
        document.getElementById('battery-level').innerText = (session.batteryLevel || 85) + '%';
        document.getElementById('gps-accuracy').innerText = '±' + Math.round(session.lastLocationAccuracy || 5) + 'm';

        const statusEl = document.getElementById('session-status');
        statusEl.innerText = session.status;
        statusEl.className = 'status-pill status-' + session.status;

        document.getElementById('live-badge').innerText = isSos ? 'ACTIVE SOS' : (session.status === 'LIVE_RADAR' ? 'LIVE RADAR' : session.status);

        if (user?.phone) {
          document.getElementById('call-victim-btn').href = 'tel:' + user.phone;
        }
        if (waNum) {
          const cleanWa = waNum.replace(/[^0-9]/g, '');
          document.getElementById('whatsapp-victim-btn').href = 'https://wa.me/' + cleanWa + '?text=' + encodeURIComponent('Hi ' + name + ', I am tracking your live SafePulse location. Are you safe?');
        }

        const lat = Number(session.lastLatitude || 28.5450);
        const lng = Number(session.lastLongitude || 77.1926);

        document.getElementById('coords').innerText = lat.toFixed(5) + ', ' + lng.toFixed(5);
        document.getElementById('gmaps-btn').href = 'https://www.google.com/maps?q=' + lat + ',' + lng;

        const pingTime = session.lastLocationAt ? new Date(session.lastLocationAt).toLocaleTimeString() : new Date().toLocaleTimeString();
        document.getElementById('last-update').innerText = 'Ping: ' + pingTime;

        const allUpdates = data.locationUpdates && data.locationUpdates.length > 0
          ? data.locationUpdates.map(u => [Number(u.latitude), Number(u.longitude)])
          : [[lat, lng]];

        const lastTrailPt = allUpdates[allUpdates.length - 1];
        if (!lastTrailPt || Math.abs(lastTrailPt[0] - lat) > 0.00001 || Math.abs(lastTrailPt[1] - lng) > 0.00001) {
          allUpdates.push([lat, lng]);
        }

        pathCoordinates = allUpdates;
        document.getElementById('trail-count').innerText = pathCoordinates.length + ' pts traced';

        const coordKey = lat.toFixed(6) + ',' + lng.toFixed(6);

        if (!map) {
          initMap(lat, lng, pathCoordinates, isSos);
          lastCoordKey = coordKey;
        } else {
          if (isEmergencyVisual !== isSos) {
            isEmergencyVisual = isSos;
            marker.setIcon(createPinIcon(isSos));
            const color = isSos ? '#EF4444' : '#22C55E';
            circle.setStyle({ color, fillColor: color });
            polyline.setStyle({ color });
          }
          marker.setLatLng([lat, lng]);
          circle.setLatLng([lat, lng]);
          circle.setRadius(Math.max(12, Number(session.lastLocationAccuracy || 15)));
          polyline.setLatLngs(pathCoordinates);
          if (autoFollow && coordKey !== lastCoordKey) {
            map.panTo([lat, lng]);
          }
          lastCoordKey = coordKey;
        }

        const notifsEl = document.getElementById('notifications-list');
        if (data.notifications && data.notifications.length > 0) {
          notifsEl.innerHTML = data.notifications.map(n => \`
            <div class="notif-item">
              <div>\${n.message || 'Emergency broadcast dispatched'}</div>
              <div class="notif-time">Delivered via \${n.channel} • \${new Date(n.createdAt).toLocaleTimeString()}</div>
            </div>
          \`).join('');
        } else {
          notifsEl.innerHTML = '<div style="font-size:13px;color:var(--text-secondary);">Radar active. Emergency alerts dispatch on SOS trigger.</div>';
        }

        const policeBodyEl = document.getElementById('police-station-body');
        const policeBadgeEl = document.getElementById('police-dist-badge');
        const pInfo = data.policeInfo;
        if (policeBodyEl && pInfo) {
          const st = pInfo.nearest;
          const phoneSt = (st && st.phone) ? st : pInfo.nearestWithPhone;
          if (st) {
            policeBadgeEl.innerText = st.distanceKm + ' km away';
            const callHref = (phoneSt && phoneSt.dialPhone) ? ('tel:' + phoneSt.dialPhone) : 'tel:112';
            const phoneDisplay = (phoneSt && phoneSt.phone) ? phoneSt.phone : '112 / 1091 (ERSS)';
            const phoneNote = (!st.phone && phoneSt && phoneSt.name !== st.name)
              ? ('Regional Control (' + phoneSt.name + ')')
              : 'Direct Station Contact';
            policeBodyEl.innerHTML =
              '<div style="font-size:15px;font-weight:800;color:#FFF;margin-bottom:3px;">' + st.name + '</div>' +
              '<div style="font-size:11px;color:var(--text-secondary);margin-bottom:8px;">' + (st.address || 'Police Station in current region') + '</div>' +
              '<div style="background:rgba(255,255,255,0.04);border:1px solid rgba(255,255,255,0.08);border-radius:10px;padding:8px 10px;margin-bottom:9px;">' +
                '<div style="font-size:10px;color:#9CA3AF;font-weight:500;">' + phoneNote + '</div>' +
                '<div style="font-size:14px;font-weight:700;color:#4ADE80;margin-top:2px;">' + phoneDisplay + '</div>' +
              '</div>' +
              '<div style="display:flex;gap:8px;">' +
                '<a href="' + callHref + '" class="btn btn-police" style="flex:1;padding:9px 10px;font-size:12px;">Call Station</a>' +
                '<a href="' + st.mapsUrl + '" target="_blank" class="btn btn-follow" style="flex:1;padding:9px 10px;font-size:12px;">Station Map</a>' +
              '</div>';
          } else {
            policeBadgeEl.innerText = '112 ERSS';
            policeBodyEl.innerHTML = 'Regional police data unavailable. Dial <b>112</b> or <b>1091</b> for immediate dispatch.';
          }
        }

      } catch (err) {
        console.error('Tracking fetch error:', err);
        document.getElementById('last-update').innerText = 'Reconnecting...';
      }
    }

    fetchEmergencyData();
    setInterval(fetchEmergencyData, 2000);
  </script>
</body>
</html>`);
});

async function ensureDemoUsersSeeded() {
  try {
    const userCount = await prisma.user.count();
    if (userCount > 0) return;
    console.log('🌱 Empty database detected — auto-seeding SafePulse demo accounts...');
    const passwordHash = await bcrypt.hash('password123', 10);
    const priya = await prisma.user.create({
      data: {
        email: 'priya@safepulse.org',
        phone: '+919876543210',
        passwordHash,
        role: 'USER',
        isVerified: true,
        profile: {
          create: {
            fullName: 'Priya Sharma',
            emergencyBloodGroup: 'B+',
            whatsappNumber: '+919876543210',
            homeAddress: 'Room 304, Kaveri Hostel, North Campus, University of Delhi, Delhi 110007',
            medicalNotes: 'Asthmatic (carries Budecort inhaler in handbag), Penicillin allergy, Blood Group B+',
            emergencyPin: '4321',
            safetyCheckFrequency: '15m',
          },
        },
        contacts: {
          create: [
            { name: 'Mom (Sunita Sharma)', relationship: 'Mother', phone: '+919876511111', whatsappNumber: '+919876511111', priority: 1, notificationPreference: 'SMS', isVerified: true },
            { name: 'Dad (Rajesh Sharma)', relationship: 'Father', phone: '+919876522222', whatsappNumber: '+919876522222', priority: 1, notificationPreference: 'SMS', isVerified: true },
            { name: 'Campus Security / PCR', relationship: 'Emergency Response', phone: '112', whatsappNumber: '+919876599999', priority: 1, notificationPreference: 'PUSH', isVerified: true },
            { name: 'Ananya (Roommate / Sister)', relationship: 'Sister', phone: '+919876533333', whatsappNumber: '+919876533333', priority: 2, notificationPreference: 'PUSH', isVerified: true },
          ],
        },
      },
    });
    const rajesh = await prisma.user.create({
      data: {
        email: 'rajesh@family.org',
        phone: '+919876522222',
        passwordHash,
        role: 'GUARDIAN',
        isVerified: true,
        profile: { create: { fullName: 'Rajesh Sharma' } },
      },
    });
    await prisma.guardianChildRelationship.create({
      data: { guardianId: rajesh.id, childId: priya.id, status: 'ACTIVE' },
    });
    const liveSession = await prisma.emergencySession.create({
      data: {
        userId: priya.id,
        status: 'ACTIVE',
        emergencyType: 'RAPID_PANIC_SOS',
        activatedAt: new Date(),
        lastLatitude: 28.5456,
        lastLongitude: 77.1930,
        lastLocationAccuracy: 4,
        batteryLevel: 88,
      },
    });
    await prisma.locationUpdate.createMany({
      data: [
        { emergencySessionId: liveSession.id, latitude: 28.5450, longitude: 77.1926, accuracy: 4, batteryLevel: 88 },
        { emergencySessionId: liveSession.id, latitude: 28.5453, longitude: 77.1928, accuracy: 4, batteryLevel: 88 },
        { emergencySessionId: liveSession.id, latitude: 28.5456, longitude: 77.1930, accuracy: 4, batteryLevel: 88 },
      ],
    });
    console.log('✅ Auto-seed complete!');
  } catch (err) {
    console.error('Auto-seed check failed (DB may still be initializing):', err);
  }
}

async function ensureDemoPartnersSeeded() {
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
  ensureDemoUsersSeeded();
  ensureDemoPartnersSeeded();
});
