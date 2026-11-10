output "cloudfront_distribution_id" {
  description = "For invalidating after a web deploy."
  value       = aws_cloudfront_distribution.web.id
}

output "web_bucket" {
  description = "Where web/dist is synced."
  value       = aws_s3_bucket.web.bucket
}

output "api_function_url" {
  description = "The API Function URL, behind CloudFront at https://<domain>/graphql."
  value       = aws_lambda_function_url.api.function_url
}
