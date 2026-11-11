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

output "seslogin_assertion_key_id" {
  description = "The `kid` of the key that signs SESLogin assertions. For SESLogin's TALLY_ASSERTION_KEYS: [{\"kid\":\"<this>\",\"spki\":\"<seslogin_assertion_public_key>\"}]."
  value       = aws_kms_key.seslogin_assertion.key_id
}

output "seslogin_assertion_public_key" {
  description = "The key's public half, base64 DER SubjectPublicKeyInfo: the `spki` in SESLogin's TALLY_ASSERTION_KEYS: [{\"kid\":\"<seslogin_assertion_key_id>\",\"spki\":\"<this>\"}]."
  value       = data.aws_kms_public_key.seslogin_assertion.public_key
}
