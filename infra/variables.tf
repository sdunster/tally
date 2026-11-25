variable "aws_profile" {
  description = "AWS CLI/SSO profile Terraform uses for all providers"
  type        = string
  default     = "tally"
}

variable "domain" {
  description = "The host serving the web app, the API (/graphql, /api/*, /oauth/*) and media (/media/*). Also the SES sending domain and the WebAuthn RP ID. Its zone is in another account: see dns.tf."
  type        = string
  default     = "tally.sdunster.com"
}

variable "github_repo" {
  description = "`owner/name` of the repo whose prod-branch pushes may deploy (github.tf)."
  type        = string
  default     = "sdunster/tally"
}

variable "github_repo_immutable" {
  description = "The same repo in GitHub's immutable OIDC subject form, `owner@<owner id>/name@<repo id>` (the `sub_claim_prefix` from GET /repos/{repo}/actions/oidc/customization/sub, without `repo:`)."
  type        = string
  default     = "sdunster@964295/tally@1429108617"
}

variable "db_prefix" {
  description = "DynamoDB table name prefix (tables are `<prefix>_<name>`). `tally_prod` is what the API treats as production (api/src/environment.rs)."
  type        = string
  default     = "tally_prod"
}

variable "jwt_secret" {
  description = "Server secret: signs tokens and media URLs and derives the OAuth client id key (api/src/server_secret.rs). Changing it signs everyone out and breaks every media URL in circulation."
  type        = string
  sensitive   = true
}

variable "turnstile_secret_key" {
  description = "Cloudflare Turnstile secret key for the widget that allows this domain. Sign-in code requests fail without it."
  type        = string
  sensitive   = true
}

variable "tally_review_sign_in" {
  description = "The App Store review account's fixed sign-in code, as `<email>:<6 digits>`. Set only in the git-ignored terraform.tfvars. Empty means every code is random."
  type        = string
  sensitive   = true
  default     = ""
}

variable "tally_review_notify_to" {
  description = "Emailed on each sign-in as the review account, so a leaked code is noticed. Empty sends nothing."
  type        = string
  default     = ""
}

variable "apple_app_ids" {
  description = "The iOS app's ID, `<Apple Team ID>.com.sdunster.tally`, comma-separated if there are several. Served in /.well-known/apple-app-site-association so join links open the app. Empty serves nothing (404)."
  type        = string
  default     = ""
}

variable "android_app_cert_sha256" {
  description = "SHA-256 fingerprint(s) of the Android app's signing certificate, comma-separated, as `AA:BB:...`. Served in /.well-known/assetlinks.json so join links open the app. Empty serves nothing (404)."
  type        = string
  default     = ""
}

variable "seslogin_base_url" {
  description = "SESLogin's base URL, the audience of the assertions Tally signs for it. Empty turns SESLogin sign-in off."
  type        = string
  default     = "https://seslogin.com"
}

variable "apns_key" {
  description = "The APNs auth key: the PEM contents of the .p8 from the Apple developer account (Keys, with Apple Push Notifications service enabled). Only the push Lambda gets it. Empty turns pushes to iPhones off."
  type        = string
  sensitive   = true
  default     = ""
}

variable "apns_key_id" {
  description = "The APNs auth key's 10-character Key ID."
  type        = string
  default     = ""
}

variable "apns_team_id" {
  description = "The Apple developer Team ID that owns the app and the APNs key."
  type        = string
  default     = ""
}

variable "fcm_service_account" {
  description = "The JSON key file of a Google service account that may send FCM messages for the app's Firebase project (Firebase console: Project settings, Service accounts, Generate new private key). Only the push Lambda gets it. Empty turns pushes to Android phones off."
  type        = string
  sensitive   = true
  default     = ""
}
