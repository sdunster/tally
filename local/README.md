# local/

The AWS-free local stack, set up as in seslogin and toolbox. It needs no credentials and touches no
AWS account: the `poem-local` binary mocks SES and S3, and DynamoDB is Amazon's DynamoDB Local.

```sh
make local-fetch   # once: download DynamoDB Local into local/dynamodb-local (checksum-verified)
make dev-local     # start DynamoDB Local, create the tables, run the API (:8000) and web (:5173)
make local-seed    # in another terminal: NSW SES, a unit, and dev@example.com as its Admin
```

Then open <http://localhost:5173/app> and sign in as `dev@example.com`. The sign-in code is written to
`local/mail-out/` (and the API's log) instead of being emailed. `make local-seed EMAIL=… NAME=…` seeds
someone else, and `make local-cli ARGS="…"` runs any other operator command against the local tables.

## What's here

- **`dynamodb.sh`** (`start|stop|reset|fetch|status`), the same script as seslogin's and toolbox's.
  Prefers a plain Java process (needs a JRE 17+), and falls back to `docker-compose.yml` with
  `LOCAL_DDB=docker` or when no Java distribution is available. Listens on **8120**, so it runs beside
  seslogin's and toolbox's (8100). Data persists under `.dynamodb-data/`; `make local-reset` deletes it.
- **`docker-compose.yml`**: the Docker route, plus `dynamodb-admin` (a browser UI for the tables) on
  :8121.
- **`local.env`**: the committed, fake environment `make dev-local` exports first: `DB_PREFIX=tally_local`,
  dummy AWS credentials, the DynamoDB endpoint, WebAuthn and Turnstile settings, and where mocked mail and
  uploads go. Exported variables beat `api/.env`, so this file decides where a local run points.

`api/src/bin/local-tables.rs` creates the tables, and refuses to run against anything but a localhost
endpoint. `make local-tables-check` fails if a table is missing. Everything generated here (the
DynamoDB Local download, its data, `mail-out/`, `storage/`) is gitignored.
