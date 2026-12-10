# EQ Remote Services

A dependency-free Node.js mock connected-vehicle cloud with a responsive dark automotive dashboard. Requires Node.js 20 or newer.

```sh
npm test
npm run dev
```

Open **http://localhost:3000** in Preview. Both the UI and API are served on port 3000; no install or build step is needed.

### API

| Method | Endpoint | Behavior |
| --- | --- | --- |
| GET | `/api/health` | Service health and mock mode |
| GET | `/api/vehicles` | All four vehicles with current telemetry |
| POST | `/api/vehicles/:vin/lock` | Toggle locking with an empty body, or set with `{"locked":true}` / `{"locked":false}` |
| POST | `/api/vehicles/:vin/charging` | Toggle charging, or set with `{"charging":"charging"}` / `{"charging":"idle"}` |
| GET | `/api/vehicles/:vin/events` | Up to 50 command events, newest first |

Commands return `{ vehicle, event }`. Invalid input returns 400, unknown resources 404, unsupported command methods 405, oversized bodies 413.

### Dashboard

- Fleet selection, state of charge, estimated range, cabin temperature, lock and charging controls.
- Status pills prioritize **Low Battery** (below 20%), then **Charging**, then **Online**.
- Confirmed commands appear immediately; fleet and command activity refresh every five seconds.
- Responsive layout, keyboard-accessible controls, loading/error states, and command feedback.
- The local illustration is a generic electric vehicle silhouette, not a model-specific photograph.

All vehicles are mocked as connected. Charging only changes the charging state; battery/range do not simulate physical charging. Data and audit logs are in memory and reset on restart. This demo has no authentication and must not be used to control real vehicles or deployed as a production service.
