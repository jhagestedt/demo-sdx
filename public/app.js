const $ = (id) => document.getElementById(id);
let vehicles = [];
let selectedVin;
let pending = false;
let toastTimer;
const icons = {
  lock: '<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/><path d="M12 14v3"/>',
  unlock: '<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 7.5-2"/><path d="M12 14v3"/>',
  bolt: '<path d="m13 2-8 12h6l-1 8 9-13h-6l1-7Z"/>',
  temp: '<path d="M9 14.5V5a3 3 0 0 1 6 0v9.5a5 5 0 1 1-6 0Z"/><path d="M12 8v10"/>',
  range: '<path d="M4 18a9 9 0 1 1 16 0"/><path d="m12 13 5-5"/><circle cx="12" cy="13" r="1"/>',
};
const icon = (name) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name]}</svg>`;
function status(vehicle) {
  return vehicle.soc < 20 ? ['low', 'Low Battery'] : vehicle.charging === 'charging' ? ['charging', 'Charging'] : ['online', 'Online'];
}
function pill(vehicle) {
  const [type, label] = status(vehicle);
  return `<span class="status-pill ${type}"><i></i>${label}</span>`;
}
async function api(path, options) {
  const response = await fetch(path, options);
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Service unavailable');
  return data;
}
function toast(message) {
  $('toast').textContent = message;
  $('toast').classList.add('visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $('toast').classList.remove('visible'), 4000);
}
function renderFleet() {
  $('fleet').innerHTML = vehicles.map((v, index) => `<button class="vehicle-card ${v.vin === selectedVin ? 'selected' : ''}" data-vin="${v.vin}" aria-pressed="${v.vin === selectedVin}"><div class="card-top"><span class="vehicle-number">0${index + 1}</span>${pill(v)}</div><div class="card-model">${v.model}<span class="card-arrow">↗</span></div><div class="card-category">${v.category}</div><div class="card-bottom"><span>${icon('bolt')} <strong>${v.soc}%</strong></span><span>${v.range} <small>km range</small></span></div><div class="mini-progress ${v.soc < 20 ? 'low' : ''}"><span style="width:${v.soc}%"></span></div></button>`).join('');
  document.querySelectorAll('[data-vin]').forEach((button) => button.addEventListener('click', () => {
    selectedVin = button.dataset.vin;
    renderFleet();
    renderDetail();
    refreshEvents().catch((error) => toast(error.message));
  }));
}
function renderDetail() {
  const v = vehicles.find((vehicle) => vehicle.vin === selectedVin);
  if (!v) return;
  $('detail').innerHTML = `<div class="vehicle-hero"><div class="hero-heading"><div><div class="eyebrow">MERCEDES-BENZ · ${v.category.toUpperCase()}</div><h2>${v.model}</h2><div class="vin">VIN <span>${v.vin}</span></div></div>${pill(v)}</div><div class="vehicle-art"><span class="art-word">EQ</span><img src="/vehicle.svg" alt="Stylized silver electric vehicle illustration"><span class="art-caption">ALL-ELECTRIC. ALL CONNECTED.</span></div><div class="hero-bottom"><span><i class="tiny-dot"></i> Vehicle connected</span><span>Illustrative vehicle silhouette</span></div></div>
    <div class="telemetry"><div class="battery-metric"><div class="metric-label">${icon('bolt')} State of charge</div><div class="metric-value">${v.soc}<span>%</span>${v.charging === 'charging' ? '<span class="charging-label">↗ Charging</span>' : ''}</div><div class="battery-progress ${v.soc < 20 ? 'low' : ''}" role="progressbar" aria-label="State of charge" aria-valuenow="${v.soc}" aria-valuemin="0" aria-valuemax="100"><span style="width:${v.soc}%"></span></div><div class="metric-note">${v.soc < 20 ? 'Low battery · Charge before your next journey' : 'Battery level · Ready for your next journey'}</div></div><div class="range-metric"><div class="metric-label">${icon('range')} Estimated range</div><div class="metric-value">${v.range}<span>km</span></div><div class="metric-note">Based on current charge</div></div><div class="cabin-metric"><div class="metric-label">${icon('temp')} Cabin temperature</div><div class="metric-value">${v.cabin}<span>°C</span></div><div class="metric-note">Interior climate</div></div></div>
    <div class="commands"><div class="section-heading"><h3>Remote controls</h3><span class="section-subtitle">A little closer, from anywhere</span></div><div class="control-grid"><button id="lock-command" class="control-button" ${pending ? 'disabled' : ''}><span class="control-icon">${icon(v.locked ? 'lock' : 'unlock')}</span><span><strong>${v.locked ? 'Unlock vehicle' : 'Lock vehicle'}</strong><small>Currently ${v.locked ? 'locked' : 'unlocked'}</small></span><span class="control-arrow">→</span></button><button id="charging-command" class="control-button" ${pending ? 'disabled' : ''}><span class="control-icon ${v.charging === 'charging' ? 'active' : ''}">${icon('bolt')}</span><span><strong>${v.charging === 'charging' ? 'Stop charging' : 'Start charging'}</strong><small>${v.charging === 'charging' ? 'Charging in progress' : 'Charging is idle'}</small></span><span class="control-arrow">→</span></button></div><div class="mock-note">Remote commands are simulated. No physical vehicle is controlled.</div></div>
    <div class="activity"><div class="section-heading"><h3>Command activity</h3><span class="live-label"><i></i> LIVE</span></div><div id="events" aria-live="polite"><p class="events-empty">Loading command activity…</p></div></div>`;
  $('lock-command').addEventListener('click', () => sendCommand('lock'));
  $('charging-command').addEventListener('click', () => sendCommand('charging'));
}
async function refreshEvents() {
  const vin = selectedVin;
  const events = await api(`/api/vehicles/${vin}/events`);
  if (vin !== selectedVin) return;
  $('events').innerHTML = '';
  if (!events.length) {
    $('events').innerHTML = '<div class="events-empty"><span class="empty-icon">↗</span><span>No commands yet<small>Your remote activity will appear here.</small></span></div>';
    return;
  }
  for (const event of events.slice(0, 8)) {
    const row = document.createElement('div');
    row.className = 'event-row';
    row.innerHTML = `<span class="event-icon">${icon(event.command === 'lock' ? 'lock' : 'bolt')}</span><span class="event-description"></span><span class="event-success">Confirmed</span><time></time>`;
    row.querySelector('.event-description').textContent = event.message;
    row.querySelector('time').textContent = new Date(event.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    row.querySelector('time').dateTime = event.timestamp;
    $('events').append(row);
  }
}
async function sendCommand(command) {
  if (pending) return;
  pending = true;
  const vin = selectedVin;
  document.querySelectorAll('.control-button').forEach((button) => button.disabled = true);
  try {
    const result = await api(`/api/vehicles/${vin}/${command}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    vehicles = vehicles.map((v) => v.vin === vin ? result.vehicle : v);
    toast(result.event.message);
  } catch (error) {
    toast(`Command failed: ${error.message}`);
  } finally {
    pending = false;
    renderFleet();
    renderDetail();
    refreshEvents().catch((error) => toast(error.message));
  }
}
async function refresh() {
  if (pending) return;
  try {
    const fresh = await api('/api/vehicles');
    const changed = JSON.stringify(fresh) !== JSON.stringify(vehicles);
    vehicles = fresh;
    selectedVin ??= vehicles[0].vin;
    if (changed) { renderFleet(); renderDetail(); }
    await refreshEvents();
    $('connection').innerHTML = '<i></i> Cloud connected';
    $('connection').classList.remove('offline');
    $('last-sync').textContent = `Synced ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
  } catch {
    $('connection').innerHTML = '<i></i> Connection unavailable';
    $('connection').classList.add('offline');
    $('last-sync').textContent = 'Reconnecting automatically…';
    if (!vehicles.length) $('fleet').innerHTML = '<p class="loading">Unable to connect. Retrying shortly…</p>';
  }
}
await refresh();
setInterval(refresh, 5000);
