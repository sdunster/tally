# ── GitHub Actions OIDC deploy role ───────────────────────────────────────────
# The deploy workflows (.github/workflows/deploy-*.yml) assume this role via
# GitHub OIDC, so there are no long-lived access keys. Only pushes to prod of
# this repo can assume it, and it can only do what a deploy needs: update the
# Lambdas' code, sync the web bucket and invalidate CloudFront. Infra changes
# are still applied by hand.

resource "aws_iam_openid_connect_provider" "github" {
  url             = "https://token.actions.githubusercontent.com"
  client_id_list  = ["sts.amazonaws.com"]
  thumbprint_list = ["6938fd4d98bab03faadb97b34396831e3780aea1"]
}

resource "aws_iam_role" "github_deploy" {
  name = "tally-github-deploy"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow"
      Principal = { Federated = aws_iam_openid_connect_provider.github.arn }
      Action    = "sts:AssumeRoleWithWebIdentity"
      Condition = {
        StringEquals = {
          "token.actions.githubusercontent.com:aud" = "sts.amazonaws.com"
          # The repo uses immutable subjects (`repo:<owner>@<owner id>/<repo>@<repo id>`,
          # see GET /repos/{repo}/actions/oidc/customization/sub), which survive a
          # rename; the name-based form is accepted too in case that's ever switched off.
          "token.actions.githubusercontent.com:sub" = [
            "repo:${var.github_repo}:ref:refs/heads/prod",
            "repo:${var.github_repo_immutable}:ref:refs/heads/prod",
          ]
        }
      }
    }]
  })
}

# Code only: no --role on `cargo lambda deploy`, so no iam:PassRole, and the
# environment stays Terraform's.
resource "aws_iam_role_policy" "github_lambda_deploy" {
  name = "lambda-deploy"
  role = aws_iam_role.github_deploy.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect = "Allow"
      Action = [
        "lambda:GetFunction",
        "lambda:GetFunctionConfiguration",
        "lambda:UpdateFunctionCode",
        "lambda:PublishVersion",
      ]
      Resource = [aws_lambda_function.api.arn, aws_lambda_function.media.arn]
    }]
  })
}

resource "aws_iam_role_policy" "github_web_deploy" {
  name = "web-deploy"
  role = aws_iam_role.github_deploy.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect   = "Allow"
        Action   = ["s3:ListBucket"]
        Resource = aws_s3_bucket.web.arn
      },
      {
        Effect   = "Allow"
        Action   = ["s3:PutObject", "s3:DeleteObject", "s3:GetObject"]
        Resource = "${aws_s3_bucket.web.arn}/*"
      },
      {
        Effect   = "Allow"
        Action   = ["cloudfront:CreateInvalidation"]
        Resource = aws_cloudfront_distribution.web.arn
      },
    ]
  })
}

output "github_deploy_role_arn" {
  description = "The role the deploy workflows assume (DEPLOY_ROLE_ARN in .github/workflows/deploy-*.yml)."
  value       = aws_iam_role.github_deploy.arn
}
