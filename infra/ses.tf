# The sending identity for sign-in codes and invites (api/src/mail.rs).
#
# Created by hand before this stack existed (Easy DKIM, 2048-bit, MAIL FROM
# mail.<domain>) and adopted by the import blocks below, which can be deleted
# once applied. Its DNS records live in another account: see dns.tf.
# Destroying the identity stops all mail, hence prevent_destroy.

import {
  to = aws_sesv2_email_identity.main
  id = var.domain
}

resource "aws_sesv2_email_identity" "main" {
  email_identity         = var.domain
  configuration_set_name = aws_sesv2_configuration_set.default.configuration_set_name

  dkim_signing_attributes {
    next_signing_key_length = "RSA_2048_BIT"
  }

  lifecycle {
    prevent_destroy = true
  }
}

import {
  to = aws_sesv2_email_identity_mail_from_attributes.main
  id = var.domain
}

resource "aws_sesv2_email_identity_mail_from_attributes" "main" {
  email_identity         = aws_sesv2_email_identity.main.email_identity
  mail_from_domain       = "mail.${var.domain}"
  behavior_on_mx_failure = "USE_DEFAULT_VALUE"
}

# ── Delivery events ───────────────────────────────────────────────────────────
# One log line per event, so "I never got the email" can be answered: delivered
# (with the receiving server's SMTP response), bounced, rejected, delayed or
# complained about. Searchable by recipient, and by the `message_id` the API logs
# for each send ("SES accepted email").
#
# SES → default EventBridge bus → CloudWatch Logs. Not the CloudWatch metrics
# destination, which bills a custom metric per dimension combination.
# EventBridge doesn't charge for AWS service events, so the only cost is log
# ingestion and storage.

resource "aws_sesv2_configuration_set" "default" {
  configuration_set_name = "tally-default"
}

resource "aws_sesv2_configuration_set_event_destination" "eventbridge" {
  configuration_set_name = aws_sesv2_configuration_set.default.configuration_set_name
  event_destination_name = "eventbridge"

  event_destination {
    enabled = true
    # Never OPEN or CLICK: enabling those makes SES add a tracking pixel and
    # rewrite every link in every message. SEND is left out too: the API already
    # logs each accepted send with its message ID.
    matching_event_types = [
      "REJECT",
      "BOUNCE",
      "COMPLAINT",
      "DELIVERY",
      "DELIVERY_DELAY",
      "RENDERING_FAILURE",
    ]

    event_bridge_destination {
      event_bus_arn = "arn:aws:events:${local.region}:${local.account_id}:event-bus/default"
    }
  }
}

resource "aws_cloudwatch_log_group" "ses_events" {
  name = "/aws/events/tally-ses-events"
  # Long enough to look into a complaint about last month's email; the events
  # hold recipient addresses, so not forever.
  retention_in_days = 90
}

resource "aws_cloudwatch_event_rule" "ses_events" {
  name        = "tally-ses-events"
  description = "SES delivery events from the tally-default configuration set, to CloudWatch Logs"
  event_pattern = jsonencode({
    source = ["aws.ses"]
    detail = {
      mail = {
        tags = {
          "ses:configuration-set" = [aws_sesv2_configuration_set.default.configuration_set_name]
        }
      }
    }
  })
}

resource "aws_cloudwatch_event_target" "ses_events" {
  rule = aws_cloudwatch_event_rule.ses_events.name
  arn  = aws_cloudwatch_log_group.ses_events.arn
}

# EventBridge writes to a log group through the log group's resource policy, not
# an IAM role.
resource "aws_cloudwatch_log_resource_policy" "ses_events" {
  policy_name = "tally-ses-events"
  policy_document = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow"
      Principal = { Service = ["events.amazonaws.com", "delivery.logs.amazonaws.com"] }
      Action    = ["logs:CreateLogStream", "logs:PutLogEvents"]
      Resource  = "${aws_cloudwatch_log_group.ses_events.arn}:*"
      Condition = {
        ArnEquals = { "aws:SourceArn" = aws_cloudwatch_event_rule.ses_events.arn }
      }
    }]
  })
}
