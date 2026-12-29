# Pharmacy Stock API

A small backend for tracking medicine batches with expiry dates. It dispenses the earliest-expiring stock first (FEFO), never dispenses expired stock, and does not oversell when requests arrive at the same time.

**Stack:** Node.js, Express, MySQL, JWT, bcrypt

## Features

- JWT login with hashed passwords
- Products and batches with expiry dates
- FEFO dispensing across multiple batches
- Alerts for expired and soon-to-expire stock
- A record of every stock movement in the database
- A test that sends 50 simultaneous requests for 10 units

## Project structure

```
db/schema.sql     Tables and constraints
src/routes/       Input validation and HTTP responses
src/services/     Stock logic and transactions
src/middleware/   JWT check
tests/            Concurrency test
```

## Run it

Requires Node.js 20+ and MySQL 8 or later.

1. `npm install`
2. Run `db/schema.sql` in MySQL Workbench (it creates the `pharma_stock` database).
3. Copy `.env.example` to `.env` and fill in the values.
4. `npm run dev`
5. `npm test` runs the concurrency test (uses the database in `.env` and removes its test data).

## Endpoints

All except register and login need the header `Authorization: Bearer <token>`.

| Method and path | Sample body | Purpose |
|---|---|---|
| `POST /auth/register` | `{"name":"Test User","email":"user@example.com","password":"test12345"}` | Create a user |
| `POST /auth/login` | `{"email":"user@example.com","password":"test12345"}` | Get a token |
| `POST /products` | `{"name":"Paracetamol 500mg"}` | Add a product |
| `GET /products` | | List products with usable stock |
| `POST /products/1/batches` | `{"batchNumber":"B1","quantity":10,"expiryDate":"2027-06-30"}` | Add a batch |
| `POST /products/1/dispense` | `{"quantity":5}` | Dispense, earliest expiry first |
| `GET /alerts/expiring?days=30` | | Expired or soon-to-expire stock |

## Sample requests

These run in Git Bash, macOS or Linux terminals, or can be imported into Postman (**Import**, then paste). Start the server first. The product ID `1` assumes a fresh database; otherwise use the `id` returned in step 2.

### 1. Register and log in

```bash
curl -X POST http://localhost:3000/auth/register \
  -H "Content-Type: application/json" \
  -d '{"name":"Test User","email":"user@example.com","password":"test12345"}'

curl -X POST http://localhost:3000/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"user@example.com","password":"test12345"}'
```

Copy the token from the login response:

```bash
TOKEN="paste-token-here"
```

### 2. Add a product and two batches

```bash
curl -X POST http://localhost:3000/products \
  -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"name":"Paracetamol 500mg"}'

curl -X POST http://localhost:3000/products/1/batches \
  -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"batchNumber":"B2","quantity":6,"expiryDate":"2027-06-01"}'

curl -X POST http://localhost:3000/products/1/batches \
  -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"batchNumber":"B1","quantity":4,"expiryDate":"2027-01-15"}'
```

### 3. Dispense (earliest expiry first)

```bash
curl -X POST http://localhost:3000/products/1/dispense \
  -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"quantity":5}'
```

`B1` is used first although it was added after `B2`:

```json
{"dispensed":5,"batches":[{"batchNumber":"B1","expiryDate":"2027-01-15","taken":4},{"batchNumber":"B2","expiryDate":"2027-06-01","taken":1}]}
```

Asking for more than is left returns `409` and changes nothing:

```bash
curl -i -X POST http://localhost:3000/products/1/dispense \
  -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"quantity":50}'
```

```json
{"error":"Insufficient stock: 5 available"}
```

## How overselling is prevented

Each dispense runs in one transaction that first locks the product row (`SELECT ... FOR UPDATE`). Other requests for the same product wait until it finishes, then see the updated quantities. If stock is insufficient, the transaction rolls back and returns `409`.

## Design decisions

- **Stock is stored per batch**, because each delivery has its own expiry date.
- **Dispensing is all or nothing.** A partial dispense could go unnoticed, so a short request is rejected.
- **The product row is locked**, not the whole table, so different products can be dispensed at the same time.
- **Movements are recorded in the same transaction** as the stock change, so the two cannot disagree.
- **Small scope on purpose:** a few features that work and are tested, rather than a large unfinished system.

## Error responses

Errors are returned as `{ "error": "message" }`.

| Status | Meaning |
|---|---|
| 400 | Invalid input |
| 401 | Missing, invalid or expired token, or wrong login |
| 404 | Product or route not found |
| 409 | Duplicate record or insufficient stock |

## What I would improve with more time

- Roles, so that only some users can add stock (any registered user can right now)
- An endpoint for movement history (movements are already recorded)
- Pagination, rate limiting on login and API documentation with Swagger
- More tests, using a separate test database

## AI tools used

I used Claude during development to speed up scaffolding and documentation, while owning the problem framing, local setup, integration, and verification.

- **Used Claude for:** initial drafts of the Express/MySQL code, schema, concurrency test script, setup debugging suggestions, and README structure.
- **Did myself:** chose the pharmacy FEFO scope, configured MySQL and environment variables, wired the files together, tested the endpoints (Postman), and ran the concurrency test.