# ── Metrics exporter (exporter/) ──────────────────────────────────────────────
# tally-exporter runs beside Prometheus on a private network and reads these from
# there, so it needs a user with a key, not a role. Read only. The log groups hold
# email addresses and user IDs, so look after the key. Terraform doesn't make it, as
# it would then be in the state:
#
#   aws iam create-access-key --user-name tally-exporter --profile tally

resource "aws_iam_user" "exporter" {
  name = "tally-exporter"
}

resource "aws_iam_user_policy" "exporter" {
  name = "read-metrics"
  user = aws_iam_user.exporter.name

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect = "Allow"
        Action = ["logs:FilterLogEvents"]
        Resource = [
          for group in concat(
            [for f in aws_lambda_function.api : "/aws/lambda/${f.function_name}"],
            [for f in aws_lambda_function.media : "/aws/lambda/${f.function_name}"],
            ["/aws/lambda/${aws_lambda_function.push.function_name}", aws_cloudwatch_log_group.ses_events.name],
          ) : "arn:aws:logs:${local.region}:${local.account_id}:log-group:${group}:*"
        ]
      },
      {
        Effect   = "Allow"
        Action   = ["dynamodb:DescribeTable"]
        Resource = "arn:aws:dynamodb:${local.region}:${local.account_id}:table/${var.db_prefix}_*"
      },
      {
        # Neither can be limited to a resource.
        Effect   = "Allow"
        Action   = ["cloudwatch:GetMetricData", "dynamodb:ListTables"]
        Resource = "*"
      },
    ]
  })
}
