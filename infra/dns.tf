# DNS is deliberately NOT managed here.
#
# The sdunster.com zone lives in the sdunster AWS account, not this one, so this
# file computes every record that has to exist and exposes them as an output to
# be created by hand there (`terraform output -json dns_records_required`).
#
# aws_acm_certificate_validation in web.tf blocks until the certificate's
# validation record is live, so the first apply is two-phase: see README.md.

locals {
  # CloudFront's fixed, global hosted-zone id for Route53 alias records.
  cloudfront_alias_zone_id = "Z2FDTNDATAQYW2"

  # The other sdunster.com subdomains that send mail use the same policy.
  dmarc_record = "v=DMARC1; p=reject"

  # All mail goes out through SES, so -all excludes nothing legitimate.
  spf_record = "v=spf1 include:amazonses.com -all"

  mail_from_domain = aws_sesv2_email_identity_mail_from_attributes.main.mail_from_domain

  dns_records_required = concat(
    [
      {
        name    = var.domain
        type    = "TXT"
        value   = local.spf_record
        purpose = "SPF for the sending domain."
      },
      {
        name    = "_dmarc.${var.domain}"
        type    = "TXT"
        value   = local.dmarc_record
        purpose = "DMARC: reject mail that fails both SPF and DKIM alignment."
      },
      {
        name    = local.mail_from_domain
        type    = "MX"
        value   = "10 feedback-smtp.${local.region}.amazonses.com"
        purpose = "Custom MAIL FROM: bounce and complaint feedback."
      },
      {
        name    = local.mail_from_domain
        type    = "TXT"
        value   = local.spf_record
        purpose = "SPF for the custom MAIL FROM subdomain."
      },
    ],
    [
      for token in aws_sesv2_email_identity.main.dkim_signing_attributes[0].tokens : {
        name    = "${token}._domainkey.${var.domain}"
        type    = "CNAME"
        value   = "${token}.dkim.amazonses.com"
        purpose = "SES Easy DKIM."
      }
    ],
    [
      for env, d in aws_cloudfront_distribution.web : {
        name    = local.environments[env].domain
        type    = "A / AAAA (alias)"
        value   = d.domain_name
        purpose = "Serves ${env}'s web app, API and media. Route53 alias records (zone ${local.cloudfront_alias_zone_id}), both A and AAAA."
      }
    ],
    [
      for opt in flatten([for cert in aws_acm_certificate.web : tolist(cert.domain_validation_options)]) : {
        name    = trimsuffix(opt.resource_record_name, ".")
        type    = opt.resource_record_type
        value   = trimsuffix(opt.resource_record_value, ".")
        purpose = "ACM certificate validation. The first apply BLOCKS on this: create it, then re-apply."
      }
    ],
  )
}

output "dns_records_required" {
  description = "Every DNS record to create by hand in the sdunster.com zone (sdunster account). Create the ACM validation record first: the initial apply blocks until the certificate issues."
  value       = local.dns_records_required
}
