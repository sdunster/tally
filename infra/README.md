# Tally infrastructure

Everything for `tally.sdunster.com` in AWS account 410729354048 (`tally` profile),
ap-southeast-2: DynamoDB tables, the asset and web buckets, the API and media
Lambdas, one CloudFront distribution, its ACM certificate and the Amazon SES identity that sends Tally's email.

"SES" in this directory always means Amazon Simple Email Service, not NSW SES.

State is in `s3://tally-terraform-state-410729354048` (created by hand, versioned).

```sh
aws sso login --profile tally
cp terraform.tfvars.example terraform.tfvars   # then fill in
terraform init
terraform apply
```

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

Terraform creates the Lambdas from `placeholder.zip` and ignores their code. From
`api/`:

```sh
cargo lambda build --release --bin lambda --bin media-lambda
cargo lambda deploy --profile tally --region ap-southeast-2 --binary-name lambda tally-api
cargo lambda deploy --profile tally --region ap-southeast-2 --binary-name media-lambda tally-media
```

And the web app, from `web/`:

```sh
VITE_TURNSTILE_SITE_KEY=<site key> npm run build
aws s3 sync dist "s3://$(terraform -chdir=../infra output -raw web_bucket)" --delete --profile tally
aws cloudfront create-invalidation --profile tally --paths '/*' \
  --distribution-id "$(terraform -chdir=../infra output -raw cloudfront_distribution_id)"
```

## Amazon SES

The identity was created by hand (Easy DKIM 2048-bit, MAIL FROM
`mail.tally.sdunster.com`) and adopted by the import blocks in `ses.tf`. Delivery
events go to the `/aws/events/tally-ses-events` log group.
