# The key Tally signs SESLogin assertions with. The private half never leaves KMS: the
# API Lambda may only call kms:Sign (see lambda.tf), and SESLogin pins the public half
# (see the seslogin_assertion_* outputs). Rotating it means giving SESLogin the new
# key first, so there is no automatic rotation (and KMS can't rotate asymmetric keys).
resource "aws_kms_key" "seslogin_assertion" {
  description              = "Signs the short-lived ES256 assertions Tally gives the app to sign a member in to SESLogin. SESLogin pins the public key."
  key_usage                = "SIGN_VERIFY"
  customer_master_key_spec = "ECC_NIST_P256"
  deletion_window_in_days  = 30
}

resource "aws_kms_alias" "seslogin_assertion" {
  name          = "alias/tally-seslogin-assertion"
  target_key_id = aws_kms_key.seslogin_assertion.key_id
}

data "aws_kms_public_key" "seslogin_assertion" {
  key_id = aws_kms_key.seslogin_assertion.key_id
}
