import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../server.js';

let server;
let base;
const vins = ['W1KCG2DB1PA001001', 'W1KMM2EB4PA002002', 'W1K5J4HB7SA003003', 'W1N4652001X004004'];
before(async () => {
  server = createApp();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => new Promise((resolve) => server.close(resolve)));
async function request(path, method = 'GET', body) {
  const response = await fetch(`${base}${path}`, { method, ...(body !== undefined ? { body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } } : {}) });
  return { status: response.status, data: await response.json() };
}

test('health identifies healthy mock service', async () => {
  assert.deepEqual(await request('/api/health'), { status: 200, data: { status: 'ok', service: 'EQ Remote Services', mode: 'mock' } });
});
test('fleet has exactly the requested four vehicles and telemetry', async () => {
  const { status, data } = await request('/api/vehicles');
  assert.equal(status, 200);
  assert.deepEqual(data.map(({ model, vin, soc, range, locked, cabin, charging }) => [model, vin, soc, range, locked, cabin, charging]), [
    ['EQS 450+', vins[0], 82, 540, true, 21, 'idle'],
    ['EQE 350 SUV', vins[1], 47, 265, true, 19, 'charging'],
    ['CLA Electric', vins[2], 15, 78, false, 24, 'idle'],
    ['G 580 EQ', vins[3], 91, 410, true, 18, 'idle'],
  ]);
});
test('lock toggles and accepts explicit state; fleet persists changes', async () => {
  const path = `/api/vehicles/${vins[0]}/lock`;
  assert.equal((await request(path, 'POST')).data.vehicle.locked, false);
  assert.equal((await request(path, 'POST', { locked: true })).data.vehicle.locked, true);
  assert.equal((await request(path, 'POST', { locked: true })).data.vehicle.locked, true);
  assert.equal((await request('/api/vehicles')).data[0].locked, true);
});
test('charging starts, stops, and accepts explicit state', async () => {
  const path = `/api/vehicles/${vins[0]}/charging`;
  assert.equal((await request(path, 'POST', {})).data.vehicle.charging, 'charging');
  assert.equal((await request(path, 'POST', {})).data.vehicle.charging, 'idle');
  assert.equal((await request(path, 'POST', { charging: 'charging' })).data.vehicle.charging, 'charging');
  assert.equal((await request(path, 'POST', { charging: 'idle' })).data.vehicle.charging, 'idle');
});
test('audit log is per vehicle, newest first, with confirmed timestamped commands', async () => {
  const { data } = await request(`/api/vehicles/${vins[0]}/events`);
  assert.equal(data.length, 7);
  assert.equal(data[0].message, 'Charging stopped');
  assert.equal(data[0].status, 'success');
  assert.ok(Number.isFinite(Date.parse(data[0].timestamp)));
  assert.ok(data[0].id > data[1].id);
  assert.deepEqual((await request(`/api/vehicles/${vins[1]}/events`)).data, []);
});
test('invalid command values are rejected without mutation or audit entries', async () => {
  const before = (await request(`/api/vehicles/${vins[0]}/events`)).data;
  for (const locked of ['false', null, 0]) assert.equal((await request(`/api/vehicles/${vins[0]}/lock`, 'POST', { locked })).status, 400);
  for (const charging of [true, 'start', null]) assert.equal((await request(`/api/vehicles/${vins[0]}/charging`, 'POST', { charging })).status, 400);
  assert.deepEqual((await request(`/api/vehicles/${vins[0]}/events`)).data, before);
});
test('malformed, non-object and oversized request bodies are rejected', async () => {
  for (const body of ['{bad', '[]', 'null', 'true']) {
    const response = await fetch(`${base}/api/vehicles/${vins[0]}/lock`, { method: 'POST', body });
    assert.equal(response.status, 400);
  }
  const response = await fetch(`${base}/api/vehicles/${vins[0]}/lock`, { method: 'POST', body: JSON.stringify({ padding: 'x'.repeat(5000) }) });
  assert.equal(response.status, 413);
});
test('unknown VINs, endpoints and unsupported methods have correct errors', async () => {
  assert.equal((await request('/api/vehicles/unknown/lock', 'POST')).status, 404);
  assert.equal((await request('/api/missing')).status, 404);
  assert.equal((await request(`/api/vehicles/${vins[0]}/lock`)).status, 405);
  assert.equal((await request(`/api/vehicles/${vins[0]}/events`, 'POST')).status, 405);
  assert.equal((await request('/server.js')).status, 404);
});
test('audit log retains only the 50 most recent commands', async () => {
  for (let i = 0; i < 55; i++) await request(`/api/vehicles/${vins[3]}/lock`, 'POST');
  const { data } = await request(`/api/vehicles/${vins[3]}/events`);
  assert.equal(data.length, 50);
  assert.equal(new Set(data.map((event) => event.id)).size, 50);
});
test('new app instances reset their in-memory state', async () => {
  const fresh = createApp();
  await new Promise((resolve) => fresh.listen(0, '127.0.0.1', resolve));
  try {
    const response = await fetch(`http://127.0.0.1:${fresh.address().port}/api/vehicles`);
    assert.equal((await response.json())[3].locked, true);
  } finally { await new Promise((resolve) => fresh.close(resolve)); }
});
test('web UI and local assets are served from the same port', async () => {
  for (const [path, type] of [['/', 'text/html'], ['/style.css', 'text/css'], ['/app.js', 'text/javascript'], ['/vehicle.svg', 'image/svg+xml']]) {
    const response = await fetch(`${base}${path}`);
    assert.equal(response.status, 200);
    assert.ok(response.headers.get('content-type').startsWith(type));
    assert.ok((await response.text()).length > 0);
  }
});
