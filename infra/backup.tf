# AWS Backup for the DynamoDB tables. Ported from SESLogin's infra/backup.tf.
#
# The tables already have PITR (35-day continuous backups) and deletion protection
# (see dynamodb.tf). PITR is same-account/same-region only and caps at 35 days, so
# this adds independent, longer-retention snapshots stored in a separate vault and
# copied cross-region to Melbourne for region-failure resilience.
#
# AWS Backup always writes the primary recovery point to a vault in the same region
# as the source table (Sydney, ap-southeast-2). The Sydney vault is therefore
# required but kept at a short 5-day retention as a staging point; the Melbourne
# copy holds the real 90-day archive.

# ── Tables to back up ─────────────────────────────────────────────────────────
# Every table in dynamodb.tf except these, so a new table is backed up without
# anyone remembering to add it here. They hold only short-lived sign-in or link
# state that is worthless (or unwanted) once restored. They keep PITR regardless.

locals {
  backup_excluded_tables = toset([
    "login_code",         # emailed sign-in codes, minutes
    "ephemeral_state",    # OAuth/WebAuthn challenge state, minutes
    "location_join_code", # join QR codes, 30 minutes
    "location_share",     # live location shares, until they expire
    # Signed-in devices. Restoring them could bring back sessions that were signed
    # out or revoked since; after a restore people sign in again instead.
    "oauth_grant",
    # Push tokens, tied to those grants: restoring them would push to phones that
    # signed out. The app registers again at its next start.
    "push_device",
  ])

  backup_tables = [
    for name, table in aws_dynamodb_table.main : table
    if !contains(local.backup_excluded_tables, name)
  ]
}

# ── IAM role for AWS Backup ───────────────────────────────────────────────────

data "aws_iam_policy_document" "backup_assume_role" {
  statement {
    actions = ["sts:AssumeRole"]
    principals {
      type        = "Service"
      identifiers = ["backup.amazonaws.com"]
    }
  }
}

resource "aws_iam_role" "backup" {
  name               = "tally-backup-role"
  assume_role_policy = data.aws_iam_policy_document.backup_assume_role.json
}

resource "aws_iam_role_policy_attachment" "backup" {
  role       = aws_iam_role.backup.name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AWSBackupServiceRolePolicyForBackup"
}

resource "aws_iam_role_policy_attachment" "backup_restore" {
  role       = aws_iam_role.backup.name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AWSBackupServiceRolePolicyForRestores"
}

# ── Vaults ────────────────────────────────────────────────────────────────────

# Sydney (in-region) — short-lived staging vault for the primary recovery point.
resource "aws_backup_vault" "tally_prod" {
  name = "tally-prod"
}

# Melbourne — cross-region archive, holds the long-retention copy.
resource "aws_backup_vault" "tally_prod_melbourne" {
  provider = aws.melbourne
  name     = "tally-prod-melbourne"
}

# ── Backup plan ───────────────────────────────────────────────────────────────

resource "aws_backup_plan" "tally_prod" {
  name = "tally-prod"

  rule {
    rule_name         = "daily"
    target_vault_name = aws_backup_vault.tally_prod.name
    # 14:00 UTC ≈ midnight Sydney (quiet hour).
    schedule = "cron(0 14 * * ? *)"

    # Sydney primary kept only as a staging point for the cross-region copy.
    lifecycle {
      delete_after = 5
    }

    # The real archive: copy each recovery point to Melbourne, retained 90 days.
    # The copy persists independently after the Sydney primary expires.
    copy_action {
      destination_vault_arn = aws_backup_vault.tally_prod_melbourne.arn
      lifecycle {
        delete_after = 90
      }
    }
  }
}

# ── Selection ─────────────────────────────────────────────────────────────────

resource "aws_backup_selection" "tally_prod" {
  name         = "tally-prod-dynamodb"
  iam_role_arn = aws_iam_role.backup.arn
  plan_id      = aws_backup_plan.tally_prod.id
  resources    = local.backup_tables[*].arn
}
