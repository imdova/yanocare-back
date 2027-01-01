# Yano Care API

The API of Yano Care (يانو كير). NestJS, TypeScript and MongoDB.

## Run it

Needs Node 22 or later and MongoDB running as a replica set, because bookings will use transactions.

```bash
npm install
cp .env.example .env            # then fill AUTH_SECRET and FILES_ENCRYPTION_KEY
npm run build && npm run db:sync   # indexes, Cairo areas and the 12 services
npm run start:dev
```

With `SMS_PROVIDER=console`, sign-in codes are printed in the API log. Production needs a real provider.

- API: http://localhost:4000/api/v1
- Documentation, outside production: http://localhost:4000/api/docs
- Health check: http://localhost:4000/api/health

| Command | What it does |
| --- | --- |
| `npm run db:sync` | Creates indexes and reference data. Run it on every deploy after the build. It never changes states set by staff |
| `npm run typecheck`, `lint`, `test`, `format:check` | Checks |
| `npm run test:e2e` | Full tests against a real MongoDB. Set `TEST_MONGODB_URI` if it is not on localhost |

## Endpoints

| Route | Purpose |
| --- | --- |
| `GET /areas` | Areas a patient can choose |
| `GET /services?area=` | Services patients may see, and whether each can be booked |
| `GET /services/:slug?area=` | One service |
| `POST /service-interests` | "Tell me when this opens in my area" |
| `GET /catalogue/search?q=` | Tests and scans by Arabic or English name |
| `GET /catalogue/items/:slug` | One test or scan |
| `POST /auth/code`, `POST /auth/verify` | Sign in with a code sent to the mobile |
| `GET /auth/me`, `POST /auth/sign-out` | The signed-in person |
| `POST /requests` | Send a test and scan request, with up to 5 prescription files |
| `GET /requests`, `GET /requests/:reference` | The patient's own requests |

Every error has the same shape: `{ error: { code, message: { ar, en }, fields } }`.

## How the code is organised

```
src/
  areas/               One folder per business area, holding its module,
  care-services/       controller, service, repository, schema and tests
  service-interests/
  catalogue/           Tests and scans, and their search
  auth/                Sign-in codes, sessions and roles
  lab-scan-requests/   Patient requests, consents and prescriptions
  sms/                 The text-message sender
  shared/              Small rules used by several areas
  infrastructure/      Database, private files, rate limits and the error format
  config/              Environment variables, checked at startup
  seed/                Reference data
```

## Rules

- Controllers handle HTTP only. Rules live in services, and queries in repositories.
- A hidden or internal service answers exactly like one that does not exist.
- New cities, areas and service states are data, not code.
- Prescriptions are encrypted before they are saved. Losing `FILES_ENCRYPTION_KEY` loses them.
- Never log names, mobile numbers or health data.
- Deployed behind Nginx, set `TRUST_PROXY_HOPS=1`, or every visitor shares one rate limit.
