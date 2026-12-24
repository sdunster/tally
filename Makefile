# ── Local stack against the real database ─────────────────────────────────────
# `make dev` runs the API (the `poem` binary) on :8000 and the web app on :5173,
# against tally_prod in the tally AWS account (`aws sso login --profile tally`).
# Real data and real email: sign-in codes and invites go out through Amazon SES. Set
# MAIL_OVERRIDE_TO in api/.env to send every email to yourself instead.

# Exported, so they win over api/.env (dotenvy never overrides a set variable);
# override any of them on the command line, e.g. `make dev DB_PREFIX=tally_test`.
export AWS_PROFILE ?= tally
export DB_PREFIX ?= tally_prod
export ASSET_BUCKET ?= tally-assets-410729354048
# Signs media URLs and derives OAuth client IDs for this server only. Tokens and
# grants are stored hashed in the database, so sessions work with any value here.
export JWT_SECRET ?= local-dev-not-a-secret
# SESLogin sign-in needs a KMS key to sign with (`terraform output seslogin_assertion_key_id`)
# and a SESLogin to sign for; with either unset the feature is off. Your profile needs
# kms:Sign on the key. Uncomment to try it against the test SESLogin:
# export SESLOGIN_ASSERTION_KEY_ID ?= <key id>
# export SESLOGIN_BASE_URL ?= https://test.seslogin.com
# Turnstile can't work against localhost; the web app is built to match.
export TURNSTILE_DISABLED ?= 1

# Vite serves in about a second, but `cargo run` has to compile the API first, so
# starting both at once means the browser can reach the web app minutes before
# :8000 answers — every GraphQL call in that window fails. Build the API up front,
# then hold vite until it is actually listening. Relay's compiler watches web/src,
# so a changed query is recompiled while vite runs.
#
# $(1) is the server binary to run; $(2) is a shell prelude, used by dev-local to
# export local/local.env first.
define run_dev
	@set -e; \
	$(2) \
	trap 'kill 0' INT TERM EXIT; \
	(cd web && npm run relay -- --watch) & \
	echo "==> Building API (first build may take a few minutes)..."; \
	(cd api && cargo build --bin $(1)); \
	(cd api && RUST_LOG=info exec cargo run --bin $(1) -- --enable-mutations) & \
	api_pid=$$!; \
	printf '==> Waiting for API on :8000'; \
	ready=; \
	for _ in $$(seq 1 120); do \
		if curl -sf -o /dev/null http://localhost:8000/; then ready=1; break; fi; \
		if ! kill -0 $$api_pid 2>/dev/null; then \
			echo; echo "==> API exited before it became ready — see its output above."; \
			exit 1; \
		fi; \
		printf '.'; sleep 0.5; \
	done; \
	if [ -z "$$ready" ]; then \
		echo; echo "==> Timed out after 60s waiting for the API on :8000."; \
		exit 1; \
	fi; \
	echo " ready"; \
	(cd web && VITE_TURNSTILE_DISABLED=1 npm run dev)
endef

dev:
	$(call run_dev,poem,)

# ── AWS-free local stack ──────────────────────────────────────────────────────
# As in seslogin and toolbox: the `poem-local` binary (DynamoDB, with SES and S3
# mocked) against DynamoDB Local, run by Java or Docker depending on what the machine
# has, with a database of its own (tally_local). Needs no AWS credentials and
# touches no AWS account. Sign-in codes and invites land in local/mail-out/ (and the
# API's log) instead of anyone's inbox. See local/README.md.
#
#   make local-fetch     once: download DynamoDB Local (checksum-verified)
#   make dev-local       DynamoDB Local + tables + API + web
#   make local-seed      NSW SES, a unit, and EMAIL (default dev@example.com) as its Admin
#   make local-down      stop DynamoDB Local (its data stays, in local/.dynamodb-data)

# Exported vars beat api/.env — dotenvy never overrides an already-set variable.
LOCAL_ENV = set -a; . ./local/local.env; set +a;
# Runs DynamoDB Local via Java or Docker, whichever this machine has. Force one
# with LOCAL_DDB=java / LOCAL_DDB=docker.
LOCAL_DDB_SH = ./local/dynamodb.sh

dev-local: local-up local-tables
	$(call run_dev,poem-local,$(LOCAL_ENV))

local-up:
	@$(LOCAL_DDB_SH) start

local-down:
	@$(LOCAL_DDB_SH) stop

local-status:
	@$(LOCAL_DDB_SH) status

# Download Amazon's DynamoDB Local into local/, for the Java route without the
# `dynamodb-local` brew cask. Checksum-verified against Amazon's published sum.
local-fetch:
	@$(LOCAL_DDB_SH) fetch

# Also discards the stored data — every local table and row goes with it.
local-reset:
	@$(LOCAL_DDB_SH) reset

local-tables:
	@$(LOCAL_ENV) cd api && cargo run --quiet --bin local-tables

# Fails if the local database is missing any table this codebase expects.
local-tables-check:
	@$(LOCAL_ENV) cd api && cargo run --quiet --bin local-tables -- --check

# The API tests that need real DynamoDB transactions (the change history), against
# DynamoDB Local. Needs `make local-up` and `make local-tables`.
test-local-db:
	@$(LOCAL_ENV) cd api && TALLY_LOCAL_DDB=1 cargo test --lib local

# Something to sign in to: the NSW SES instance and one unit, with EMAIL as its
# Admin. Rerunning adds another unit.
EMAIL ?= dev@example.com
NAME ?= Local Developer
local-seed:
	@set -e; $(LOCAL_ENV) cd api; \
	cargo run --quiet --bin cli -- seed-nsw-ses; \
	unit=$$(cargo run --quiet --bin cli -- create-location nsw-ses "Local Test Unit"); \
	cargo run --quiet --bin cli -- add-member "$(EMAIL)" "$$unit" "$(NAME)"; \
	echo "==> $(EMAIL) is an Admin of Local Test Unit ($$unit)"

# The operator CLI against the local database.
local-cli:
	@$(LOCAL_ENV) cd api && cargo run --quiet --bin cli -- $(ARGS)

# Run the operator CLI against the same database. Everything after ARGS= is passed
# straight through:
#   make cli ARGS="set-instance-features nsw-ses WIFI"
cli:
	@cd api && cargo run --quiet --bin cli -- $(ARGS)

# Rebuild the demo instance (`demo`) and its review account from api/demo/demo.json.
# Rerun before each App Store submission; see api/demo/README.md.
seed-demo:
	@cd api && cargo run --quiet --bin seed-demo -- demo/demo.json

# ── Checks ────────────────────────────────────────────────────────────────────
# What the deploy workflows check, plus the app and infra.

check:
	@echo "Running API checks..."
	@cd api && cargo fmt --check
	@cd api && cargo run --quiet --locked --bin export-schema > /tmp/tally-schema.graphql
	@cd api && diff -u schema.graphql /tmp/tally-schema.graphql
	@cd api && cargo clippy --locked --all-targets -- -D warnings
	@cd api && cargo test --locked --lib
	@echo "Running exporter checks..."
	@cd exporter && cargo fmt --check
	@cd exporter && cargo clippy --locked --all-targets -- -D warnings
	@cd exporter && cargo test --locked
	@echo "Running web checks..."
	@cd web && npx prettier --check .
	@cd web && npm run lint
	@cd web && npm test
	@cd web && npm run build
	@echo "Running app checks..."
	@cd app && npm run format:check
	@cd app && npm run lint -- --max-warnings 0
	@cd app && npm run typecheck
	@echo "Running infra checks..."
	@cd infra && terraform fmt -recursive -check -diff

format:
	@cd api && cargo fmt
	@cd exporter && cargo fmt
	@cd web && npx prettier --write .
	@cd app && npx prettier --write .
	@cd infra && terraform fmt -recursive

.PHONY: dev cli seed-demo check format dev-local local-up local-down local-status local-fetch local-reset local-tables local-tables-check test-local-db local-seed local-cli
