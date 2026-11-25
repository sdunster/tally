# Prod's resources from before there was more than one environment (main.tf), kept
# where they are rather than replaced. Safe to delete once every state has moved.

moved {
  from = aws_lambda_function.api
  to   = aws_lambda_function.api["prod"]
}

moved {
  from = aws_lambda_function_url.api
  to   = aws_lambda_function_url.api["prod"]
}

moved {
  from = aws_lambda_function.media
  to   = aws_lambda_function.media["prod"]
}

moved {
  from = aws_lambda_function_url.media
  to   = aws_lambda_function_url.media["prod"]
}

moved {
  from = aws_lambda_permission.api_url
  to   = aws_lambda_permission.api_url["prod"]
}

moved {
  from = aws_lambda_permission.api_url_invoke
  to   = aws_lambda_permission.api_url_invoke["prod"]
}

moved {
  from = aws_lambda_permission.media_url
  to   = aws_lambda_permission.media_url["prod"]
}

moved {
  from = aws_lambda_permission.media_url_invoke
  to   = aws_lambda_permission.media_url_invoke["prod"]
}

moved {
  from = aws_s3_bucket.web
  to   = aws_s3_bucket.web["prod"]
}

moved {
  from = aws_s3_bucket_public_access_block.web
  to   = aws_s3_bucket_public_access_block.web["prod"]
}

moved {
  from = aws_s3_bucket_policy.web
  to   = aws_s3_bucket_policy.web["prod"]
}

moved {
  from = aws_acm_certificate.web
  to   = aws_acm_certificate.web["prod"]
}

moved {
  from = aws_acm_certificate_validation.web
  to   = aws_acm_certificate_validation.web["prod"]
}

moved {
  from = aws_cloudfront_distribution.web
  to   = aws_cloudfront_distribution.web["prod"]
}

moved {
  from = aws_iam_role.github_deploy
  to   = aws_iam_role.github_deploy["prod"]
}

moved {
  from = aws_iam_role_policy.github_lambda_deploy
  to   = aws_iam_role_policy.github_lambda_deploy["prod"]
}

moved {
  from = aws_iam_role_policy.github_web_deploy
  to   = aws_iam_role_policy.github_web_deploy["prod"]
}
