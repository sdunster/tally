# tally-exporter

Prometheus metrics for Tally: health, DynamoDB use, active users, and which features people use and whether they change things or only look. The design and its reasons are in [`plans/metrics.md`](../plans/metrics.md).

It runs beside Prometheus and only makes outgoing calls to AWS:

| From | How often | Cost |
|---|---|---|
| Lambda and email event logs | every minute | none per read |
| CloudWatch: throttles, push lag, CloudFront | hourly | about $0.04 a month |
| CloudWatch: use of each table, backups; table sizes | daily | about $0.03 a month |

## Running it

1. Apply `infra/exporter.tf`, then make its user a key: `aws iam create-access-key --user-name tally-exporter --profile tally`.
2. Put the key in `deploy/exporter.env` and start [`deploy/compose.yml`](deploy/compose.yml), or run the binary with the same variables. `--help` lists the settings.
3. Add [`deploy/prometheus.yml`](deploy/prometheus.yml) and [`deploy/tally-alerts.yml`](deploy/tally-alerts.yml) to Prometheus.

The first start reads 30 days of logs, which takes a minute or two. To try it with your own sign-in: `AWS_PROFILE=tally cargo run`.

## Good to know

- **The state file** holds the counters, the position in the logs, and user IDs. Lose it and the exporter counts the last 30 days again, which Prometheus sees as a counter reset.
- **After downtime** it catches up, so what happened in between shows as one jump when it returns.
- **With few users, use `increase()` over a day or week,** not `rate()`: `sum by (feature) (increase(tally_changes_total[7d]))`.
- **`view_only` is too low** for contacts, checklists, map, equipment, documents and on call, as the app shows those from its offline copy. SES attendance goes straight to SESLogin, so it isn't shown as a feature.
- **Features come from [`src/operations.txt`](src/operations.txt).** A test compares it with the app's and web app's source. Older app versions may send operations it no longer lists; those count as `other`.
- **CloudWatch counters** update hourly or daily, so their alerts can be that late.
