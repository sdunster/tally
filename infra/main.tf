terraform {
  required_providers {
    aws = {
      source = "hashicorp/aws"
      # 6.37+ for GSI `key_schema` (6.29) without its perpetual-diff (6.32.1) and
      # GSI-removal (6.37.0) bugs.
      version = ">= 6.37, < 7.0"
    }
  }
  required_version = ">= 1.5"

  backend "s3" {
    bucket  = "tally-terraform-state-410729354048"
    key     = "tally/terraform.tfstate"
    region  = "ap-southeast-2"
    encrypt = true
    profile = "tally"
  }
}

provider "aws" {
  region  = local.region
  profile = var.aws_profile

  # Refuse to touch any other account, whatever the profile resolves to.
  allowed_account_ids = [local.account_id]
}

# CloudFront certificates must live in us-east-1.
provider "aws" {
  alias               = "us_east_1"
  region              = "us-east-1"
  profile             = var.aws_profile
  allowed_account_ids = [local.account_id]
}

# Melbourne — cross-region copy target for DynamoDB backups (see backup.tf).
provider "aws" {
  alias               = "melbourne"
  region              = "ap-southeast-4"
  profile             = var.aws_profile
  allowed_account_ids = [local.account_id]
}

locals {
  account_id = "410729354048"
  region     = "ap-southeast-2"
  origin     = "https://${var.domain}"
}
