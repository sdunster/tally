# Tally infrastructure

Everything for `tally.sdunster.com` in AWS account 410729354048 (`tally` profile),
ap-southeast-2: DynamoDB tables, the asset and web buckets, the API and media
Lambdas, the CloudFront distributions, their ACM certificates and the Amazon SES identity that sends Tally's email.

"SES" in this directory always means Amazon Simple Email Service, not NSW SES.

State is in `s3://tally-terraform-state-410729354048` (created by hand, versioned).

```sh
aws sso login --profile tally
cp terraform.tfvars.example terraform.tfvars   # then fill in
terraform init
terraform apply
```

## Backups

Every DynamoDB table has point-in-time recovery (35 days) and deletion protection.
`backup.tf` adds an AWS Backup plan: a daily snapshot at about midnight Sydney of
every table except the short-lived sign-in and link ones it lists, copied to the
`tally-prod-melbourne` vault in ap-southeast-4 and kept 90 days (the Sydney copy is
kept 5). A restore, from either, makes a new table.

## Environments

`local.environments` in `main.tf` lists where the code runs:

| | Site | Deployed from | Lambdas |
|---|---|---|---|
| prod | `tally.sdunster.com` | `prod` branch | `tally-api`, `tally-media` |
| preprod | `preprod.tally.sdunster.com` | `preprod` branch | `tally-preprod-api`, `tally-preprod-media` |

Each has its own Lambdas, web bucket, CloudFront distribution, certificate and
GitHub deploy role, which only its own branch can assume. Everything else is
shared: preprod is a canary on prod's data, not a sandbox. It uses the prod
tables, asset bucket, secrets, SES identity and SESLogin assertion key, so what
it does is real. Its API gives its own origin as the OAuth issuer, but member-facing
links (invites, join codes) still open `tally.sdunster.com`, and passkeys work on
both because the WebAuthn RP ID is `tally.sdunster.com`. The app reaches it from
the developer **Environment** picker.

To ship to preprod, push to it (`git push origin main:preprod`, say); to prod, push
to `prod`. Prod's resources were moved under `["prod"]` keys without being
replaced (`moved.tf`).

## DNS

The `sdunster.com` zone is in the `sdunster` account, which this stack never
touches. Every record it needs is in an output; create them there by hand
(`--profile sdunster`):

```sh
terraform output -json dns_records_required
```

The web A/AAAA records are Route53 aliases to the CloudFront domain (zone
`Z2FDTNDATAQYW2`).

On a fresh stack the apply blocks on certificate validation, so it's two-phase:
`terraform apply -target=aws_acm_certificate.web`, create the validation record,
then `terraform apply`.

## Deploying code

Terraform creates the Lambdas from `placeholder.zip` and ignores their code. Pushes to
`prod` and `preprod` deploy it (`.github/workflows/deploy-*.yml`). By hand, for prod
(for preprod, use the `tally-preprod-*` functions and the `.preprod` outputs), from
`api/`:

```sh
cargo lambda build --release --bin lambda --bin media-lambda --bin push-lambda
cargo lambda deploy --profile tally --region ap-southeast-2 --binary-name lambda tally-api
cargo lambda deploy --profile tally --region ap-southeast-2 --binary-name media-lambda tally-media
cargo lambda deploy --profile tally --region ap-southeast-2 --binary-name push-lambda tally-push
```

`tally-push` sends push notifications. There is one for both environments, since they share the tables, and only the `prod` branch deploys it. For iPhones it needs the APNs key in `terraform.tfvars` (`apns_key`, `apns_key_id`, `apns_team_id`), and for Android phones a Firebase service account key (`fcm_service_account`). The example file shows both. Without one, it logs a warning and sends nothing to that platform. To check delivery to one person's phone without going through the stream, run `make cli ARGS="send-test-push you@example.com"` with `APNS_KEY`, `APNS_KEY_ID` and `APNS_TEAM_ID` (or `FCM_SERVICE_ACCOUNT`) set. `make cli ARGS="list-push-devices you@example.com"` shows what they have registered.

And the web app, from `web/`:

```sh
VITE_TURNSTILE_SITE_KEY=<site key> npm run build
aws s3 sync dist "s3://$(terraform -chdir=../infra output -json web_bucket | jq -r .prod)" --delete --profile tally
aws cloudfront create-invalidation --profile tally --paths '/*' \
  --distribution-id "$(terraform -chdir=../infra output -json cloudfront_distribution_id | jq -r .prod)"
```

## Universal links

A unit's join QR code is `https://tally.sdunster.com/join#<token>`. For the app to open it
instead of the browser, the site must serve `/.well-known/apple-app-site-association` and
`/.well-known/assetlinks.json`. The API serves both (`api/src/universal_links.rs`) and
the two exact paths have their own CloudFront behaviours next to `/.well-known/oauth-*`
in `web.tf`, because the SPA fallback would otherwise answer them with `index.html`, and
S3 would give the extensionless Apple file the wrong content type.

What goes in them is set on the API Lambda by two variables (empty serves a 404 and join
links just open the web page):

- `apple_app_ids` → `APPLE_APP_IDS`: `<Apple Team ID>.com.sdunster.tally`, comma-separated.
- `android_app_cert_sha256` → `ANDROID_APP_CERT_SHA256`: the SHA-256 fingerprint of the
  Android app's signing certificate (`AA:BB:...`; the Play App Signing one if Play signs
  it), comma-separated. The package is `com.sdunster.tally`.

The join tables, `location_join_code` and `location_join_request`, are in `dynamodb.tf`.
Deploy the API before the app, since the app queries fields only the new API has.

## Amazon SES

The identity was created by hand (Easy DKIM 2048-bit, MAIL FROM
`mail.tally.sdunster.com`) and adopted by the import blocks in `ses.tf`. Delivery
events go to the `/aws/events/tally-ses-events` log group.
