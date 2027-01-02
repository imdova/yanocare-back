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

Make the first administrator. It prints a private link that sets the password. They then add labs and staff at `/staff/places`:

```bash
npm run admin:add -- name@example.com
```

- API: http://localhost:4000/api/v1
- Documentation, outside production: http://localhost:4000/api/docs
- Health check: http://localhost:4000/api/health

| Command                                             | What it does                                                                                                     |
| --------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `npm run db:sync`                                   | Creates indexes and reference data. Run it on every deploy after the build. It never changes states set by staff |
| `npm run typecheck`, `lint`, `test`, `format:check` | Checks                                                                                                           |
| `npm run test:e2e`                                  | Full tests against a real MongoDB. Set `TEST_MONGODB_URI` if it is not on localhost                              |

## Endpoints

| Route                                                                                   | Purpose                                                                                                               |
| --------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `GET /areas`                                                                            | Areas a patient can choose                                                                                            |
| `GET /services?area=`                                                                   | Services patients may see, and whether each can be booked                                                             |
| `GET /services/:slug?area=`                                                             | One service                                                                                                           |
| `POST /service-interests`                                                               | "Tell me when this opens in my area"                                                                                  |
| `GET /catalogue/search?q=`                                                              | Tests and scans by Arabic or English name                                                                             |
| `GET /catalogue/items?kind=`                                                            | Every test or every scan                                                                                              |
| `GET /catalogue/items/:slug`                                                            | One test or scan                                                                                                      |
| `GET /places`, `GET /places/:id`                                                        | Places with a checked licence, without their phone                                                                    |
| `GET /insurers`                                                                         | Insurance companies some doctor or place accepts, each once                                                           |
| `POST /enquiries`                                                                       | A message, or a place that wants to join. Staff answer at `/ops/enquiries`                                            |
| `POST /auth/code`, `POST /auth/verify`                                                  | Sign in with a code sent to the mobile                                                                                |
| `POST /auth/staff/sign-in`                                                              | The team and places sign in with an email and a password, and an emailed code on a new device                         |
| `POST /auth/staff/forgot`                                                               | Emails a link for a new password                                                                                      |
| `POST /auth/staff/invite`, `/code`, `/accept`                                           | The private link that sets a password, and the code that confirms a place's number                                    |
| `GET /auth/me`, `POST /auth/sign-out`                                                   | The signed-in person                                                                                                  |
| `POST /requests`                                                                        | Send a test and scan request, with up to 5 prescription files                                                         |
| `GET /requests`, `GET /requests/:reference`                                             | The patient's own requests                                                                                            |
| `POST /requests/:reference/answer`                                                      | Answer a question about the prescription                                                                              |
| `GET /requests/:reference/offers`                                                       | Up to three offers                                                                                                    |
| `POST /requests/:reference/offers/:offerId/accept`                                      | Choose an offer                                                                                                       |
| `POST /requests/:reference/offers/refresh`                                              | Ask for new prices                                                                                                    |
| `GET /requests/:reference/bookings`                                                     | The booked visits                                                                                                     |
| `POST /requests/:reference/cancel`                                                      | Cancel the request and its open visits                                                                                |
| `POST /bookings/:code/reschedule`, `/feedback`                                          | Another day, and what happened at the visit                                                                           |
| `GET /staff/home`, `/tasks`, `POST /staff/search`                                       | What waits for each role, today and the last week, and finding work by number or mobile                               |
| `/ops/reviews/...`                                                                      | Ratings of completed visits, and the calls about weak ones. Nobody can change a rating                                |
| `/admin/safety-questions/...`                                                           | The questions before an MRI, a CT or contrast. Patients see only a version that a radiologist approved                |
| `GET /articles`, `/articles/:slug`, `/admin/articles/...`                               | The medical library. Patients read only a text that a verified doctor approved, and the team writes a draft beside it |
| `/ops/patients/...`                                                                     | Finds one patient, and opens their file for 30 minutes after a reason                                                 |
| `GET /ops/visits?view=`, `/ops/visits/:code`                                            | Every visit to labs, scan centres and doctors, by whose turn it is                                                    |
| `/ops/service-interests/...`                                                            | Who waits for a closed service, the demand by area, and the calls made                                                |
| `/ops/...`                                                                              | The operations team: the queue, owners, deadlines, notes, items and offers                                            |
| `/ops/price-lists/...`                                                                  | Hours, prices and price changes of each branch, typed or from an Excel file                                           |
| `/ops/priced-items`, `/ops/priced-items/:slug`                                          | One item across places, with its lowest, middle and highest price. Never for a place                                  |
| `GET /catalogue/items/:slug/prices`                                                     | The lowest and highest price today                                                                                    |
| `/staff/bookings/...`                                                                   | A lab or scan centre answers for its own branches. Operations can answer for any                                      |
| `GET /doctors`, `GET /doctors/:slug`, `GET /doctors/practices/:id/slots`                | Doctors with a free time, one doctor, and the free times                                                              |
| `/appointments/...`                                                                     | The patient's bookings with doctors                                                                                   |
| `/place/...`                                                                            | A manager keeps the prices, hours and people of their own branches                                                    |
| `/clinic/...`                                                                           | A clinic answers its appointments and keeps its schedule                                                              |
| `GET /packages`                                                                         | Check-up packages with their tests and prices                                                                         |
| `/medicine-orders/...`, `/pharmacy/orders/...`                                          | Medicine orders, and the pharmacy that prices and delivers them                                                       |
| `/ops/medicine-orders/...`                                                              | Every order by whose turn it is, its history, the choice of pharmacy, and cancelling                                  |
| `/quote-requests/...`, `/ops/quote-requests/...`                                        | Written quotes for surgery and care at home                                                                           |
| `GET /doctor-answers`, `/doctor-questions`, `/ops/doctor-questions`                     | Public answers, a patient's questions, and the team that publishes them                                               |
| `/account/...`                                                                          | The people on an account, everything held about it, withdrawing consent and deleting it                               |
| `/finance/...`                                                                          | Commission rates, monthly statements and disputes                                                                     |
| `GET /reports?days=`                                                                    | Coverage, speed, completion and price accuracy by area, place and service, with the period before                     |
| `GET, POST /campaigns`, `GET, PUT /campaigns/:id`, `PUT …/spent`, `POST …/stop, resume` | Adverts with their link, what was spent and what they brought                                                         |
| `/admin/service-states`, `/admin/areas`, `/admin/catalogue`, `/admin/audit`             | What is open, the tests and scans, and who changed what                                                               |
| `/admin/doctor-files/...`                                                               | The file of each doctor: what is missing, the licence, clinics and last changes                                       |
| `/admin/places/...`                                                                     | The file of each place: licence, tax, contact, contract, branches and papers                                          |
| `/admin/...`                                                                            | Labs, scan centres, licence checks and staff access                                                                   |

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
  prices/              Price lists, their history, and offers made from them
  doctors/             Doctors, specialties, and their hours and prices at each clinic
  appointments/        Booking a doctor, and the clinic's side of it
  medicine-orders/     From the prescription to delivery and returns
  written-quotes/      Quotes for surgery and care at home
  doctor-questions/    Questions to doctors and their public answers
  articles/            The medical library: drafts, and what a doctor approved
  reminders/           A message the evening before a confirmed visit
  personal-data/       Where each area says what it holds about a patient
  enquiries/           Messages, and places that want to join
  finance/             Contracts, commission and disputes
  places/              The public list of places, with ratings
  reports/             Numbers for the team
  campaigns/           Adverts, their links, cost and requests
  account/             What patients may see, take away and delete
  operations/          Routes for the operations team
  notifications/       Messages to patients
  place-files/         What each place gave us, and what is missing
  visit-board/         Every visit in one place for the team
  staff-home/          What waits for each member of the team
  administration/      Places and staff access, and the first administrator
  audit/               Who opened a prescription or changed access
  sms/                 The text-message sender
  email/               The email sender and its one design
  shared/              Small rules used by several areas
  infrastructure/      Database, private files, rate limits and the error format
  config/              Environment variables, checked at startup
  seed/                Reference data
```

See `deploy/README.md` for the server.

## Rules

- Controllers handle HTTP only. Rules live in services, and queries in repositories.
- A hidden or internal service answers exactly like one that does not exist.
- New cities, areas and service states are data, not code.
- Every change to a request goes through `RequestWorkflow.change`, which runs changes one at a time and records them.
- A request is confirmed only when every place has agreed to its items, price and time.
- Money is stored as whole piastres.
- A place learns the patient's name, and the address of a home visit, only after it confirms.
- Patients sign in with a mobile code. The team and places sign in with an email and a password, which lasts 12 hours per device. Five wrong tries lock it for 15 minutes.
- A work account and a patient account are never the same account, even for one person.
- Every view of a prescription is written in the audit log first.
- Commission is owed on completed visits only, at the rate on the day the patient accepted. A dispute pauses it.
- A branch opens only when its place has a licence number, a photo of the licence and an end date that has not passed.
- Only verified branches can be offered, and only doctors whose licence was checked are shown.
- The database itself refuses to give one appointment time to two patients.
- A new area that stores anything about patients registers with `PersonalData`, so export and deletion cover it.
- A published question is rewritten by the team and has no link to the patient.
- A price change adds a row and never edits one. Prices not checked for 30 days are not shown.
- Price lists answer only requests chosen by name. A person reads every prescription.
- Prescriptions are encrypted before they are saved. Losing `FILES_ENCRYPTION_KEY` loses them.
- Never log names, mobile numbers or health data.
- Deployed behind Nginx, set `TRUST_PROXY_HOPS=1`, or every visitor shares one rate limit.
