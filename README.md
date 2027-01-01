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
| `POST /requests/:reference/answer` | Answer a question about the prescription |
| `GET /requests/:reference/offers` | Up to three offers |
| `POST /requests/:reference/offers/:offerId/accept` | Choose an offer |
| `POST /requests/:reference/offers/refresh` | Ask for new prices |
| `GET /requests/:reference/bookings` | The booked visits |
| `POST /requests/:reference/cancel` | Cancel the request and its open visits |
| `POST /bookings/:code/reschedule`, `/feedback` | Another day, and what happened at the visit |
| `/ops/...` | The operations team: items, questions, offers, and the answers of labs and scan centres |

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
  providers/           Labs, scan centres and their branches
  offers/              Offers, their comparison and the patient's choice
  bookings/            Visits, from waiting to completed
  visits/              The visit that an offer and a booking share
  operations/          Routes for the operations team
  notifications/       Messages to patients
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
- Every change to a request goes through `RequestWorkflow.change`, which runs changes one at a time and records them.
- A request is confirmed only when every place has agreed to its items, price and time.
- Money is stored as whole piastres.
- Only verified branches can be offered.
- Prescriptions are encrypted before they are saved. Losing `FILES_ENCRYPTION_KEY` loses them.
- Never log names, mobile numbers or health data.
- Deployed behind Nginx, set `TRUST_PROXY_HOPS=1`, or every visitor shares one rate limit.
