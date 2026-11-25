# The two Lambdas, both behind CloudFront (web.tf), once per environment (main.tf).
# Code is deployed separately with `cargo lambda deploy` (see infra/README.md), so
# Terraform creates each from placeholder.zip and then ignores the code. The
# environments share the roles: they reach the same tables, bucket and keys.

data "aws_iam_policy_document" "lambda_assume_role" {
  statement {
    actions = ["sts:AssumeRole"]
    principals {
      type        = "Service"
      identifiers = ["lambda.amazonaws.com"]
    }
  }
}

# ── API (bin/lambda) ──────────────────────────────────────────────────────────

resource "aws_iam_role" "api_lambda" {
  name               = "tally-api-lambda-role"
  assume_role_policy = data.aws_iam_policy_document.lambda_assume_role.json
}

resource "aws_iam_role_policy_attachment" "api_lambda_logs" {
  role       = aws_iam_role.api_lambda.name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole"
}

resource "aws_iam_role_policy" "api_lambda_dynamodb" {
  name = "dynamodb"
  role = aws_iam_role.api_lambda.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect   = "Allow"
      Action   = local.dynamodb_actions
      Resource = local.dynamodb_resources
    }]
  })
}

# Only as the one identity.
resource "aws_iam_role_policy" "api_lambda_ses" {
  name = "ses-send"
  role = aws_iam_role.api_lambda.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect   = "Allow"
      Action   = ["ses:SendEmail", "ses:SendRawEmail"]
      Resource = "*"
      Condition = {
        StringLike = { "ses:FromAddress" = "*@${var.domain}" }
      }
    }]
  })
}

# Signing only: the API can't read, create or administer the key.
resource "aws_iam_role_policy" "api_lambda_seslogin_assertion" {
  name = "seslogin-assertion-sign"
  role = aws_iam_role.api_lambda.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect   = "Allow"
      Action   = ["kms:Sign"]
      Resource = aws_kms_key.seslogin_assertion.arn
    }]
  })
}

# The API presigns uploads into pending/, then on completion reads the object back,
# copies it to originals/ (CopyObject needs GetObject on the source and PutObject on
# the destination) and deletes the pending one. Derived images are the media
# Lambda's business, not the API's.
resource "aws_iam_role_policy" "api_lambda_assets" {
  name = "assets-access"
  role = aws_iam_role.api_lambda.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect   = "Allow"
        Action   = ["s3:PutObject", "s3:GetObject", "s3:DeleteObject"]
        Resource = "${aws_s3_bucket.assets.arn}/pending/*"
      },
      {
        Effect   = "Allow"
        Action   = ["s3:PutObject", "s3:GetObject"]
        Resource = "${aws_s3_bucket.assets.arn}/originals/*"
      },
      {
        Effect   = "Allow"
        Action   = ["s3:ListBucket"]
        Resource = aws_s3_bucket.assets.arn
      },
    ]
  })
}

resource "aws_lambda_function" "api" {
  for_each = local.environments

  function_name = "${each.value.name}-api"
  role          = aws_iam_role.api_lambda.arn
  runtime       = "provided.al2023"
  handler       = "bootstrap"
  timeout       = 30
  memory_size   = 128
  filename      = "${path.module}/placeholder.zip"

  environment {
    variables = {
      JWT_SECRET             = var.jwt_secret
      DB_PREFIX              = var.db_prefix
      ASSET_BUCKET           = aws_s3_bucket.assets.bucket
      READ_ONLY              = "false"
      TURNSTILE_SECRET_KEY   = var.turnstile_secret_key
      TALLY_REVIEW_SIGN_IN   = var.tally_review_sign_in
      TALLY_REVIEW_NOTIFY_TO = var.tally_review_notify_to
      # Universal links: /.well-known/apple-app-site-association and assetlinks.json.
      APPLE_APP_IDS           = var.apple_app_ids
      ANDROID_APP_CERT_SHA256 = var.android_app_cert_sha256
      # Passkeys belong to the prod domain, which covers preprod's subdomain too, so
      # one passkey signs in to either.
      WEBAUTHN_RP_ID     = var.domain
      WEBAUTHN_RP_ORIGIN = "https://${each.value.domain}"
      # Member-facing links (invites, join codes) open the canonical prod site, even
      # from preprod: it shares prod's database and emails real members.
      WEB_BASE_URL = local.origin
      # OAuth issuer URL: this environment's own. Required behind CloudFront: Host
      # isn't forwarded, so the fallback would name the Function URL's host instead.
      API_BASE_URL = "https://${each.value.domain}"
      # SESLogin sign-in: the KMS key that signs assertions, and who they are for.
      # Blank either and the feature is off.
      SESLOGIN_ASSERTION_KEY_ID = aws_kms_key.seslogin_assertion.key_id
      SESLOGIN_BASE_URL         = var.seslogin_base_url
    }
  }

  logging_config {
    log_format = "JSON"
  }

  lifecycle {
    ignore_changes = [filename, source_code_hash]
  }
}

resource "aws_lambda_function_url" "api" {
  for_each = local.environments

  function_name      = aws_lambda_function.api[each.key].function_name
  authorization_type = "NONE"

  cors {
    allow_credentials = true
    allow_headers     = ["authorization", "content-type", "x-client-version", "x-client-info"]
    allow_methods     = ["GET", "POST"]
    allow_origins     = ["https://${each.value.domain}"]
    max_age           = 600
  }
}

# ── Media (bin/media-lambda) ──────────────────────────────────────────────────
# Serves GET /media/{asset_id}/{variant} behind CloudFront's /media/*. Needs only
# the bucket and the server secret that signs media URLs: no DynamoDB.

resource "aws_iam_role" "media_lambda" {
  name               = "tally-media-lambda-role"
  assume_role_policy = data.aws_iam_policy_document.lambda_assume_role.json
}

resource "aws_iam_role_policy_attachment" "media_lambda_logs" {
  role       = aws_iam_role.media_lambda.name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole"
}

# Originals are read, never written; derived images are read and written. ListBucket
# turns a missing key into a 404 for the SDK instead of a 403.
resource "aws_iam_role_policy" "media_lambda_assets" {
  name = "assets-access"
  role = aws_iam_role.media_lambda.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect   = "Allow"
        Action   = ["s3:GetObject"]
        Resource = ["${aws_s3_bucket.assets.arn}/originals/*", "${aws_s3_bucket.assets.arn}/derived/*"]
      },
      {
        Effect   = "Allow"
        Action   = ["s3:PutObject"]
        Resource = "${aws_s3_bucket.assets.arn}/derived/*"
      },
      {
        Effect   = "Allow"
        Action   = ["s3:ListBucket"]
        Resource = aws_s3_bucket.assets.arn
      },
    ]
  })
}

resource "aws_lambda_function" "media" {
  for_each = local.environments

  function_name = "${each.value.name}-media"
  role          = aws_iam_role.media_lambda.arn
  runtime       = "provided.al2023"
  handler       = "bootstrap"
  timeout       = 30
  # Decoding a large photo needs room: the 100-megapixel limit allows ~768 MiB of buffers.
  memory_size = 2048
  filename    = "${path.module}/placeholder.zip"

  environment {
    variables = {
      JWT_SECRET   = var.jwt_secret
      ASSET_BUCKET = aws_s3_bucket.assets.bucket
    }
  }

  logging_config {
    log_format = "JSON"
  }

  lifecycle {
    ignore_changes = [filename, source_code_hash]
  }
}

resource "aws_lambda_function_url" "media" {
  for_each = local.environments

  function_name      = aws_lambda_function.media[each.key].function_name
  authorization_type = "NONE"
}

# ── Public Function URL permissions ───────────────────────────────────────────
# AuthType=NONE URLs need the resource policy to grant both
# lambda:InvokeFunctionUrl and lambda:InvokeFunction to all principals.
# Creating a URL can add the InvokeFunctionUrl statement itself (it did for prod's
# media, which was imported); if a new environment's apply fails with the statement
# already existing, import it the same way.

resource "aws_lambda_permission" "api_url" {
  for_each = local.environments

  statement_id           = "FunctionURLAllowPublicAccess"
  action                 = "lambda:InvokeFunctionUrl"
  function_name          = aws_lambda_function.api[each.key].function_name
  principal              = "*"
  function_url_auth_type = "NONE"
}

resource "aws_lambda_permission" "api_url_invoke" {
  for_each = local.environments

  statement_id  = "FunctionURLAllowInvokeAction"
  action        = "lambda:InvokeFunction"
  function_name = aws_lambda_function.api[each.key].function_name
  principal     = "*"
}

resource "aws_lambda_permission" "media_url" {
  for_each = local.environments

  statement_id           = "FunctionURLAllowPublicAccess"
  action                 = "lambda:InvokeFunctionUrl"
  function_name          = aws_lambda_function.media[each.key].function_name
  principal              = "*"
  function_url_auth_type = "NONE"
}

resource "aws_lambda_permission" "media_url_invoke" {
  for_each = local.environments

  statement_id  = "FunctionURLAllowInvokeAction"
  action        = "lambda:InvokeFunction"
  function_name = aws_lambda_function.media[each.key].function_name
  principal     = "*"
}

# ── Push (bin/push-lambda) ────────────────────────────────────────────────────
# Sends each new in-app notification to its recipient's phones, triggered by the
# notification table's stream (dynamodb.tf). One for both environments, not one
# each: prod and preprod share the tables, so a push Lambda per environment would
# send every notification twice. Deployed from the prod branch.

resource "aws_iam_role" "push_lambda" {
  name               = "tally-push-lambda-role"
  assume_role_policy = data.aws_iam_policy_document.lambda_assume_role.json
}

resource "aws_iam_role_policy_attachment" "push_lambda_logs" {
  role       = aws_iam_role.push_lambda.name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole"
}

# Reads the stream, looks up each recipient's user (person) and devices
# (push_device), and deletes a device whose token APNs says is dead.
resource "aws_iam_role_policy" "push_lambda_dynamodb" {
  name = "dynamodb"
  role = aws_iam_role.push_lambda.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect = "Allow"
        Action = [
          "dynamodb:DescribeStream",
          "dynamodb:GetRecords",
          "dynamodb:GetShardIterator",
          "dynamodb:ListStreams",
        ]
        Resource = aws_dynamodb_table.main["notification"].stream_arn
      },
      {
        Effect   = "Allow"
        Action   = ["dynamodb:BatchGetItem"]
        Resource = aws_dynamodb_table.main["person"].arn
      },
      {
        Effect   = "Allow"
        Action   = ["dynamodb:Query"]
        Resource = "${aws_dynamodb_table.main["push_device"].arn}/index/user_id-index"
      },
      {
        Effect   = "Allow"
        Action   = ["dynamodb:DeleteItem"]
        Resource = aws_dynamodb_table.main["push_device"].arn
      },
    ]
  })
}

resource "aws_lambda_function" "push" {
  function_name = "tally-push"
  role          = aws_iam_role.push_lambda.arn
  runtime       = "provided.al2023"
  handler       = "bootstrap"
  timeout       = 60
  memory_size   = 128
  filename      = "${path.module}/placeholder.zip"

  environment {
    variables = {
      DB_PREFIX    = var.db_prefix
      APNS_KEY     = var.apns_key
      APNS_KEY_ID  = var.apns_key_id
      APNS_TEAM_ID = var.apns_team_id
      APNS_TOPIC   = "com.sdunster.tally"
      # The service account's JSON key file. Lambda allows 4KB of environment in
      # all; a key file is about 2.4KB.
      FCM_SERVICE_ACCOUNT = var.fcm_service_account
    }
  }

  logging_config {
    log_format = "JSON"
  }

  lifecycle {
    ignore_changes = [filename, source_code_hash]
  }
}

resource "aws_lambda_event_source_mapping" "push" {
  event_source_arn  = aws_dynamodb_table.main["notification"].stream_arn
  function_name     = aws_lambda_function.push.arn
  starting_position = "LATEST"

  # A unit-wide notification arrives as one row per member; a second's wait lets
  # them arrive as one batch.
  batch_size                         = 50
  maximum_batching_window_in_seconds = 1

  # The Lambda names the records worth retrying, and Lambda retries from the first.
  # A push more than an hour late is dropped (api/src/push/mod.rs MAX_AGE_SECS): it
  # is still in the app's inbox.
  function_response_types        = ["ReportBatchItemFailures"]
  bisect_batch_on_function_error = true
  maximum_retry_attempts         = 5
  maximum_record_age_in_seconds  = 3600

  # Only new rows; marking one read is a MODIFY.
  filter_criteria {
    filter {
      pattern = jsonencode({ eventName = ["INSERT"] })
    }
  }
}
