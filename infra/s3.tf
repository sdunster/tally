# ── Uploaded assets ───────────────────────────────────────────────────────────
# Private: nothing is served from this bucket directly. Clients upload with a
# presigned POST to pending/<id>, the API copies the object to originals/<id>, and
# derived (resized) images are written under derived/<id>/ by the media Lambda.
# See api/SCHEMA.md ("asset"). No versioning.

resource "aws_s3_bucket" "assets" {
  bucket = "tally-assets-${local.account_id}"
}

resource "aws_s3_bucket_public_access_block" "assets" {
  bucket                  = aws_s3_bucket.assets.id
  block_public_acls       = true
  ignore_public_acls      = true
  block_public_policy     = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_server_side_encryption_configuration" "assets" {
  bucket = aws_s3_bucket.assets.id
  rule {
    apply_server_side_encryption_by_default {
      sse_algorithm = "AES256"
    }
  }
}

resource "aws_s3_bucket_ownership_controls" "assets" {
  bucket = aws_s3_bucket.assets.id
  rule {
    object_ownership = "BucketOwnerEnforced"
  }
}

# The web app posts uploads straight to the bucket from the browser (the phone app
# needs no CORS). The presigned form is the credential, so this only names the sites.
resource "aws_s3_bucket_cors_configuration" "assets" {
  bucket = aws_s3_bucket.assets.id

  cors_rule {
    allowed_methods = ["POST"]
    allowed_origins = [for env in local.environments : "https://${env.domain}"]
    allowed_headers = ["*"]
    max_age_seconds = 3600
  }
}

# Uploads that were never completed are removed after a day (the asset row's TTL
# does the same for its record), as are abandoned multipart uploads.
resource "aws_s3_bucket_lifecycle_configuration" "assets" {
  bucket = aws_s3_bucket.assets.id

  rule {
    id     = "expire-pending"
    status = "Enabled"
    filter {
      prefix = "pending/"
    }
    expiration {
      days = 1
    }
  }

  rule {
    id     = "abort-incomplete-multipart"
    status = "Enabled"
    filter {}
    abort_incomplete_multipart_upload {
      days_after_initiation = 1
    }
  }
}

# ── Web app (web/dist) ────────────────────────────────────────────────────────

resource "aws_s3_bucket" "web" {
  for_each = local.environments

  bucket = "${each.value.name}-web-${local.account_id}"
}

resource "aws_s3_bucket_public_access_block" "web" {
  for_each = local.environments

  bucket                  = aws_s3_bucket.web[each.key].id
  block_public_acls       = true
  ignore_public_acls      = true
  block_public_policy     = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_policy" "web" {
  for_each = local.environments

  bucket = aws_s3_bucket.web[each.key].id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Sid       = "AllowCloudFrontOAC"
      Effect    = "Allow"
      Principal = { Service = "cloudfront.amazonaws.com" }
      Action    = "s3:GetObject"
      Resource  = "${aws_s3_bucket.web[each.key].arn}/*"
      Condition = { StringEquals = {
        "AWS:SourceArn" = aws_cloudfront_distribution.web[each.key].arn
      } }
    }]
  })
}
