# One CloudFront distribution per environment (main.tf) serves everything at its
# domain: the web app from S3, and the API and media from their Function URLs, all
# same-origin so the browser needs no CORS preflight. The policies are shared.

resource "aws_acm_certificate" "web" {
  for_each = local.environments

  provider          = aws.us_east_1
  domain_name       = each.value.domain
  validation_method = "DNS"
  lifecycle { create_before_destroy = true }
}

# Blocks until the validation record from dns_records_required is live, so the
# first apply is two-phase: see infra/README.md.
resource "aws_acm_certificate_validation" "web" {
  for_each = local.environments

  provider        = aws.us_east_1
  certificate_arn = aws_acm_certificate.web[each.key].arn
}

resource "aws_cloudfront_origin_access_control" "web" {
  name                              = "tally-web"
  origin_access_control_origin_type = "s3"
  signing_behavior                  = "always"
  signing_protocol                  = "sigv4"
}

# Forwards the API's headers but not Host, which a Function URL rejects.
resource "aws_cloudfront_origin_request_policy" "api" {
  name = "tally-api"

  headers_config {
    header_behavior = "whitelist"
    headers {
      items = [
        "Content-Type",
        "User-Agent",
        "X-Client-Version",
        "X-Client-Info",
        "CloudFront-Viewer-Address",
      ]
    }
  }
  cookies_config {
    cookie_behavior = "none"
  }
  query_strings_config {
    query_string_behavior = "none"
  }
}

# For GETs to /api/* (the app's offline sync): the managed CachingDisabled policy
# can't forward Authorization or the query string, so this one keys on both with
# a zero TTL.
resource "aws_cloudfront_cache_policy" "api_get" {
  name        = "tally-api-get"
  min_ttl     = 0
  default_ttl = 0
  max_ttl     = 1

  parameters_in_cache_key_and_forwarded_to_origin {
    enable_accept_encoding_gzip = true
    headers_config {
      header_behavior = "whitelist"
      headers {
        items = ["Authorization"]
      }
    }
    query_strings_config {
      query_string_behavior = "all"
    }
    cookies_config {
      cookie_behavior = "none"
    }
  }
}

# Media paths are signed (api/src/media.rs), so the query string is in the key.
resource "aws_cloudfront_cache_policy" "media" {
  name        = "tally-media"
  min_ttl     = 0
  default_ttl = 86400
  max_ttl     = 31536000

  parameters_in_cache_key_and_forwarded_to_origin {
    enable_accept_encoding_gzip   = false
    enable_accept_encoding_brotli = false
    headers_config {
      header_behavior = "none"
    }
    query_strings_config {
      query_string_behavior = "all"
    }
    cookies_config {
      cookie_behavior = "none"
    }
  }
}

# CORS for the OAuth and sync endpoints, for the app's web build on another
# origin. Any origin: these endpoints are bearer-token/PKCE only and never read
# cookies. The viewer's Origin isn't forwarded, so the Function URL's CORS config
# never fires through CloudFront; origin_override makes this the one source. The
# handler itself answers OPTIONS with 204.
resource "aws_cloudfront_response_headers_policy" "api_cors" {
  name = "tally-api-cors"

  cors_config {
    access_control_allow_credentials = false
    access_control_allow_origins {
      items = ["*"]
    }
    access_control_allow_methods {
      items = ["GET", "POST", "OPTIONS"]
    }
    access_control_allow_headers {
      items = ["Authorization", "Content-Type", "X-Client-Version", "X-Client-Info", "Mcp-Protocol-Version"]
    }
    access_control_expose_headers {
      items = ["WWW-Authenticate"]
    }
    access_control_max_age_sec = 600
    origin_override            = true
  }
}

locals {
  # Managed policies.
  caching_disabled  = "4135ea2d-6df8-44a3-9df3-4b5a84be39ad"
  caching_optimized = "658327ea-f89d-4fab-a63d-7e88639e58f6"
}

resource "aws_cloudfront_distribution" "web" {
  for_each = local.environments

  aliases             = [each.value.domain]
  enabled             = true
  http_version        = "http2"
  is_ipv6_enabled     = true
  price_class         = "PriceClass_All"
  default_root_object = "index.html"

  origin {
    origin_id                = "web-s3"
    domain_name              = aws_s3_bucket.web[each.key].bucket_regional_domain_name
    origin_access_control_id = aws_cloudfront_origin_access_control.web.id
  }

  origin {
    origin_id   = "api-lambda"
    domain_name = trimsuffix(trimprefix(aws_lambda_function_url.api[each.key].function_url, "https://"), "/")
    custom_origin_config {
      http_port              = 80
      https_port             = 443
      origin_protocol_policy = "https-only"
      origin_ssl_protocols   = ["TLSv1.2"]
    }
  }

  origin {
    origin_id   = "media-lambda"
    domain_name = trimsuffix(trimprefix(aws_lambda_function_url.media[each.key].function_url, "https://"), "/")
    custom_origin_config {
      http_port              = 80
      https_port             = 443
      origin_protocol_policy = "https-only"
      origin_ssl_protocols   = ["TLSv1.2"]
    }
  }

  default_cache_behavior {
    target_origin_id       = "web-s3"
    viewer_protocol_policy = "redirect-to-https"
    allowed_methods        = ["GET", "HEAD"]
    cached_methods         = ["GET", "HEAD"]
    compress               = true
    min_ttl                = 0
    default_ttl            = 300
    max_ttl                = 300
    forwarded_values {
      query_string = false
      cookies { forward = "none" }
    }
  }

  # Vite's hashed bundles.
  ordered_cache_behavior {
    path_pattern           = "/assets/*"
    target_origin_id       = "web-s3"
    viewer_protocol_policy = "redirect-to-https"
    allowed_methods        = ["GET", "HEAD"]
    cached_methods         = ["GET", "HEAD"]
    compress               = true
    cache_policy_id        = local.caching_optimized
  }

  # Never cached. The custom_error_response blocks below are distribution-wide,
  # so an API 403/404 would be swapped for index.html: the handler never returns
  # either (errors are 400/401/500/503), and a Function URL 403 means the origin
  # is misconfigured anyway.
  ordered_cache_behavior {
    path_pattern             = "/graphql"
    target_origin_id         = "api-lambda"
    viewer_protocol_policy   = "https-only"
    allowed_methods          = ["DELETE", "GET", "HEAD", "OPTIONS", "PATCH", "POST", "PUT"]
    cached_methods           = ["GET", "HEAD"]
    compress                 = true
    cache_policy_id          = local.caching_disabled
    origin_request_policy_id = aws_cloudfront_origin_request_policy.api.id
  }

  # The OAuth authorization server, and the MCP server (/mcp) AI assistants sign in to
  # with it. API_BASE_URL on the Lambda must name this
  # host, since CloudFront doesn't forward Host. The app's universal-link files are here
  # too: the API builds them (APPLE_APP_IDS, ANDROID_APP_CERT_SHA256), and they must
  # not reach the SPA fallback or S3, which would serve the extensionless one with the
  # wrong content type.
  dynamic "ordered_cache_behavior" {
    for_each = ["/oauth/*", "/.well-known/oauth-*", "/mcp", "/.well-known/apple-app-site-association", "/.well-known/assetlinks.json"]
    content {
      path_pattern               = ordered_cache_behavior.value
      target_origin_id           = "api-lambda"
      viewer_protocol_policy     = "https-only"
      allowed_methods            = ["DELETE", "GET", "HEAD", "OPTIONS", "PATCH", "POST", "PUT"]
      cached_methods             = ["GET", "HEAD"]
      compress                   = true
      cache_policy_id            = local.caching_disabled
      origin_request_policy_id   = aws_cloudfront_origin_request_policy.api.id
      response_headers_policy_id = aws_cloudfront_response_headers_policy.api_cors.id
    }
  }

  # REST for the app (offline sync, /api/v1/sync). GETs, so api_get gets
  # Authorization and the query string to the Lambda.
  ordered_cache_behavior {
    path_pattern               = "/api/*"
    target_origin_id           = "api-lambda"
    viewer_protocol_policy     = "https-only"
    allowed_methods            = ["DELETE", "GET", "HEAD", "OPTIONS", "PATCH", "POST", "PUT"]
    cached_methods             = ["GET", "HEAD"]
    compress                   = true
    cache_policy_id            = aws_cloudfront_cache_policy.api_get.id
    origin_request_policy_id   = aws_cloudfront_origin_request_policy.api.id
    response_headers_policy_id = aws_cloudfront_response_headers_policy.api_cors.id
  }

  # Derived images. The media code never returns 403/404 (see above).
  ordered_cache_behavior {
    path_pattern             = "/media/*"
    target_origin_id         = "media-lambda"
    viewer_protocol_policy   = "https-only"
    allowed_methods          = ["GET", "HEAD"]
    cached_methods           = ["GET", "HEAD"]
    compress                 = false
    cache_policy_id          = aws_cloudfront_cache_policy.media.id
    origin_request_policy_id = aws_cloudfront_origin_request_policy.api.id
  }

  # OAC returns 403 (not 404) for missing S3 keys: catch both for SPA routing.
  custom_error_response {
    error_code            = 403
    response_code         = 200
    response_page_path    = "/index.html"
    error_caching_min_ttl = 10
  }
  custom_error_response {
    error_code            = 404
    response_code         = 200
    response_page_path    = "/index.html"
    error_caching_min_ttl = 10
  }

  restrictions {
    geo_restriction { restriction_type = "none" }
  }

  viewer_certificate {
    acm_certificate_arn      = aws_acm_certificate_validation.web[each.key].certificate_arn
    ssl_support_method       = "sni-only"
    minimum_protocol_version = "TLSv1.2_2021"
  }
}
