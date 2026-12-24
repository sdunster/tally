# Metrics in Prometheus

Status (25 December 2026): step 1 is running on `mediapc`, beside Prometheus, set up by the `tally_exporter`, `blackbox_exporter` and `prometheus` roles in the `sdunster-infra` repo. To deploy a new version, build it and run the first role, which has the command.

## Goal

See, in a Prometheus on a private network that can reach the internet but not be reached from it:

- whether the API and site are healthy
- what's being used, DynamoDB especially
- how many people use Tally
- which features they use, and whether they change things or only look

## Design

Everything is pulled from the private network. AWS can't reach it, and Lambdas don't live long enough to scrape.

```
 Prometheus ─┬─ tally-exporter ────► Lambda and email logs, CloudWatch, DescribeTable
             └─ blackbox_exporter ─► tally.sdunster.com
```

- **The logs are the main source.** The API already logs every request's operation, user, status, latency and DynamoDB units, and reading logs has no per-call charge.
- **CloudWatch only fills gaps,** as it charges about $0.01 per 1,000 metrics fetched: throttles, push lag and CloudFront hourly; use by table and backups daily. That is about 100 metrics, so YACE, the usual exporter, isn't needed.
- **Count people, not requests.** In 30 days of prod, 21 people made about 5,000 requests, a median of 3 people a day, and the busiest operation was two people's meeting polling.
- **User IDs are never labels,** and operation names, which clients choose, only become labels if they're in the exporter's list.
- **Cost:** about $0.12 a month, probes included.

## Limits

- The server can't see what's viewed from the app's offline copy, so `view_only` is too low for those features. Step 3 fixes that.
- DynamoDB use by table is a day behind. By operation it's a minute or so behind, but covers only the API and not `offline:sync`.
- Alerts on push lag, throttles and CloudFront can be an hour late, and on backups a day.
- Nothing notices if Prometheus itself is down. That needs an outside dead man's switch.

## Steps

1. **Exporter, IAM user, probes and alerts.** Done. The dashboard is `grafana/files/dashboards/tally.json` in `sdunster-infra`. Nothing sends the alerts yet, as there's no Alertmanager: they show in Prometheus and Grafana.
2. **API logging:** add each mutation's field name, the client (`tally-app`, `tally-web`, `mcp`) and the app version. Fill in the user and DynamoDB units for `offline:sync`. The app has to send `X-Client-Version`.
3. **App usage reports:** a `reportUsage` mutation with screen opens by feature, batched, working offline, and only logged. **Undecided,** as the privacy policy says "no analytics or tracking tools": it has to change first, and the App Store and Play privacy answers need checking.

## Also found

- **Cold starts:** 21% of prod's requests hit one, at a median of 1.5 s against 0.08 s warm. The API Lambda has 128 MB, which limits its CPU too. Try 512 MB.
- **Lambda logs are kept forever.** 90 days would be enough.
- **The API's own CloudWatch metrics** (`Seslogin/API`) mix prod with preprod, and miss GraphQL errors, which return HTTP 200. The exporter replaces them.
