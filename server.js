import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const initialFleet = [
  { model: 'EQS 450+', vin: 'W1KCG2DB1PA001001', soc: 82, range: 540, locked: true, cabin: 21, charging: 'idle', category: 'Luxury sedan' },
  { model: 'EQE 350 SUV', vin: 'W1KMM2EB4PA002002', soc: 47, range: 265, locked: true, cabin: 19, charging: 'charging', category: 'Electric SUV' },
  { model: 'CLA Electric', vin: 'W1K5J4HB7SA003003', soc: 15, range: 78, locked: false, cabin: 24, charging: 'idle', category: 'Electric coupé' },
  { model: 'G 580 EQ', vin: 'W1N4652001X004004', soc: 91, range: 410, locked: true, cabin: 18, charging: 'idle', category: 'Electric off-roader' },
];

function json(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(data));
}

async function body(req) {
  let text = '';
  for await (const chunk of req) {
    text += chunk;
    if (Buffer.byteLength(text) > 4096) throw Object.assign(new Error('Request body too large'), { status: 413 });
  }
  if (!text.trim()) return {};
  try {
    const value = JSON.parse(text);
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error();
    return value;
  } catch {
    throw Object.assign(new Error('Expected a JSON object'), { status: 400 });
  }
}

export function createApp() {
  const vehicles = structuredClone(initialFleet);
  const events = new Map(vehicles.map(({ vin }) => [vin, []]));
  let sequence = 0;

  return http.createServer(async (req, res) => {
    try {
      const { pathname } = new URL(req.url, 'http://localhost');
      if (pathname === '/api/health' && req.method === 'GET') return json(res, 200, { status: 'ok', service: 'EQ Remote Services', mode: 'mock' });
      if (pathname === '/api/vehicles' && req.method === 'GET') return json(res, 200, vehicles);

      const match = pathname.match(/^\/api\/vehicles\/([^/]+)\/(lock|charging|events)$/);
      if (match) {
        const [, vin, command] = match;
        const vehicle = vehicles.find((item) => item.vin === vin);
        if (!vehicle) return json(res, 404, { error: 'Vehicle not found' });
        const expectedMethod = command === 'events' ? 'GET' : 'POST';
        if (req.method !== expectedMethod) {
          res.setHeader('Allow', expectedMethod);
          return json(res, 405, { error: 'Method not allowed' });
        }
        if (command === 'events') return json(res, 200, events.get(vin));
        const input = await body(req);
        let message;
        if (command === 'lock') {
          if ('locked' in input && typeof input.locked !== 'boolean') return json(res, 400, { error: 'locked must be a boolean' });
          vehicle.locked = input.locked ?? !vehicle.locked;
          message = vehicle.locked ? 'Vehicle locked' : 'Vehicle unlocked';
        } else {
          if ('charging' in input && !['charging', 'idle'].includes(input.charging)) return json(res, 400, { error: 'charging must be "charging" or "idle"' });
          vehicle.charging = input.charging ?? (vehicle.charging === 'charging' ? 'idle' : 'charging');
          message = vehicle.charging === 'charging' ? 'Charging started' : 'Charging stopped';
        }
        const event = { id: ++sequence, vin, command, message, timestamp: new Date().toISOString(), status: 'success' };
        events.get(vin).unshift(event);
        events.get(vin).splice(50);
        return json(res, 200, { vehicle, event });
      }
      if (pathname.startsWith('/api/')) return json(res, 404, { error: 'Endpoint not found' });

      const assets = { '/': ['index.html', 'text/html'], '/app.js': ['app.js', 'text/javascript'], '/style.css': ['style.css', 'text/css'], '/vehicle.svg': ['vehicle.svg', 'image/svg+xml'] };
      if (!assets[pathname]) return json(res, 404, { error: 'Not found' });
      if (!['GET', 'HEAD'].includes(req.method)) return json(res, 405, { error: 'Method not allowed' });
      const [name, type] = assets[pathname];
      const data = await readFile(new URL(`./public/${name}`, import.meta.url));
      res.writeHead(200, { 'Content-Type': `${type}; charset=utf-8`, 'X-Content-Type-Options': 'nosniff' });
      res.end(req.method === 'HEAD' ? undefined : data);
    } catch (error) {
      json(res, error.status ?? 500, { error: error.status ? error.message : 'Internal server error' });
    }
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const server = createApp();
  server.listen(3000, '0.0.0.0', () => console.log('EQ Remote Services running at http://localhost:3000 (mock mode)'));
  for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => server.close(() => process.exit(0)));
}
