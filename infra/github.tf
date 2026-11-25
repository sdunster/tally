# ── GitHub Actions OIDC deploy role ───────────────────────────────────────────
# The deploy workflows (.github/workflows/deploy-*.yml) assume one of these roles
# via GitHub OIDC, so there are no long-lived access keys. There is one per
# environment (main.tf): only pushes to that environment's branch of this repo can
# assume it, and it can only do what a deploy there needs: update its Lambdas'
# code, sync its web bucket and invalidate its CloudFront distribution. So a
# preprod push can't touch prod. Infra changes are still applied by hand.

resource "aws_iam_openid_connect_provider" "github" {
  url             = "https://token.actions.githubusercontent.com"
  client_id_list  = ["sts.amazonaws.com"]
  thumbprint_list = ["6938fd4d98bab03faadb97b34396831e3780aea1"]
}

resource "aws_iam_role" "github_deploy" {
  for_each = local.environments

  name = each.value.deploy_role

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
            "repo:${var.github_repo}:ref:refs/heads/${each.value.branch}",
            "repo:${var.github_repo_immutable}:ref:refs/heads/${each.value.branch}",
          ]
        }
      }
    }]
  })
}

# Code only: no --role on `cargo lambda deploy`, so no iam:PassRole, and the
# environment stays Terraform's.
resource "aws_iam_role_policy" "github_lambda_deploy" {
  for_each = local.environments

  name = "lambda-deploy"
  role = aws_iam_role.github_deploy[each.key].id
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
      # The push Lambda is one for both environments (lambda.tf), so only prod deploys it.
      Resource = concat(
        [aws_lambda_function.api[each.key].arn, aws_lambda_function.media[each.key].arn],
        each.key == "prod" ? [aws_lambda_function.push.arn] : [],
      )
    }]
  })
}

resource "aws_iam_role_policy" "github_web_deploy" {
  for_each = local.environments

  name = "web-deploy"
  role = aws_iam_role.github_deploy[each.key].id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect   = "Allow"
        Action   = ["s3:ListBucket"]
        Resource = aws_s3_bucket.web[each.key].arn
      },
      {
        Effect   = "Allow"
        Action   = ["s3:PutObject", "s3:DeleteObject", "s3:GetObject"]
        Resource = "${aws_s3_bucket.web[each.key].arn}/*"
      },
      {
        Effect   = "Allow"
        Action   = ["cloudfront:CreateInvalidation"]
        Resource = aws_cloudfront_distribution.web[each.key].arn
      },
    ]
  })
}

output "github_deploy_role_arn" {
  description = "The role each environment's deploys assume, by environment (DEPLOY_ROLE_ARN in .github/workflows/deploy-*.yml)."
  value       = { for env, role in aws_iam_role.github_deploy : env => role.arn }
}
