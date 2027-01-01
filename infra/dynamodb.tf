# DynamoDB tables, `<db_prefix>_<name>`. Mirrors TABLES in
# api/src/bin/local-tables.rs (which builds the same tables in a local DynamoDB):
# change both together.
#
# All on-demand, with point-in-time recovery and deletion protection. Most are also
# backed up daily to Melbourne by AWS Backup (backup.tf).
#
# To delete a table, set `deletion_protection = false` on it and apply, then remove it
# and apply again.

locals {
  tables = {
    instance = { hash = "id", attrs = { id = "S" } }
    user = {
      hash  = "id"
      attrs = { id = "S", email_key = "S" }
      gsis  = [{ name = "email_key-index", hash = "email_key", keys_only = true }]
    }
    person = {
      hash  = "id"
      attrs = { id = "S", user_id = "S" }
      gsis  = [{ name = "user_id-index", hash = "user_id" }]
    }
    location = {
      hash  = "id"
      attrs = { id = "S", instance_id = "S" }
      gsis  = [{ name = "instance_id-index", hash = "instance_id" }]
    }
    location_member = {
      hash  = "location_id"
      range = "person_id"
      attrs = { location_id = "S", person_id = "S", user_id = "S" }
      gsis  = [{ name = "user_id-index", hash = "user_id", range = "location_id" }]
    }
    location_invite = {
      hash  = "id"
      attrs = { id = "S", location_id = "S", email_key = "S" }
      gsis = [
        { name = "location_id-index", hash = "location_id" },
        { name = "email_key-index", hash = "email_key" },
      ]
      ttl = "expires_at"
    }
    location_join_code = {
      hash  = "id"
      attrs = { id = "S", location_id = "S" }
      gsis  = [{ name = "location_id-index", hash = "location_id" }]
      ttl   = "expires_at"
    }
    location_join_request = {
      hash  = "location_id"
      range = "person_id"
      attrs = { location_id = "S", person_id = "S", user_id = "S" }
      gsis  = [{ name = "user_id-index", hash = "user_id", range = "location_id" }]
    }
    oauth_grant = {
      hash  = "id"
      attrs = { id = "S", user_id = "S" }
      gsis  = [{ name = "user_id-index", hash = "user_id" }]
      ttl   = "expires_at"
    }
    login_code = { hash = "email", attrs = { email = "S" }, ttl = "expires_at" }
    webauthn_credential = {
      hash  = "id"
      attrs = { id = "S", user_id = "S" }
      gsis  = [{ name = "user_id-index", hash = "user_id" }]
    }
    ephemeral_state = { hash = "id", attrs = { id = "S" }, ttl = "expires_at" }
    task = {
      hash  = "id"
      attrs = { id = "S", open_location_id = "S", show_date = "S", location_id = "S", created_at = "N" }
      gsis = [
        { name = "open_location_id-show_date-index", hash = "open_location_id", range = "show_date" },
        # Every task, completed ones too, newest first: for search.
        { name = "location_id-created_at-index", hash = "location_id", range = "created_at" },
      ]
    }
    task_list = {
      hash  = "id"
      attrs = { id = "S", location_id = "S" }
      gsis  = [{ name = "location_id-index", hash = "location_id" }]
    }
    checklist = {
      hash  = "id"
      attrs = { id = "S", location_id = "S" }
      gsis  = [{ name = "location_id-index", hash = "location_id" }]
    }
    checklist_run = {
      hash  = "id"
      attrs = { id = "S", location_id = "S", open_location_id = "S", created_at = "N" }
      gsis = [
        { name = "open_location_id-index", hash = "open_location_id" },
        { name = "location_id-created_at-index", hash = "location_id", range = "created_at" },
      ]
    }
    note = {
      hash  = "id"
      attrs = { id = "S", location_id = "S" }
      gsis  = [{ name = "location_id-index", hash = "location_id" }]
    }
    note_folder = {
      hash  = "id"
      attrs = { id = "S", location_id = "S" }
      gsis  = [{ name = "location_id-index", hash = "location_id" }]
    }
    map_pin = {
      hash  = "id"
      attrs = { id = "S", location_id = "S" }
      gsis  = [{ name = "location_id-index", hash = "location_id" }]
    }
    map_layer = {
      hash  = "id"
      attrs = { id = "S", location_id = "S" }
      gsis  = [{ name = "location_id-index", hash = "location_id" }]
    }
    calendar = {
      hash  = "id"
      attrs = { id = "S", location_id = "S" }
      gsis  = [{ name = "location_id-index", hash = "location_id" }]
    }
    calendar_event = {
      hash  = "id"
      attrs = { id = "S", location_id = "S", last_end = "N" }
      gsis  = [{ name = "location_id-last_end-index", hash = "location_id", range = "last_end" }]
    }
    meeting = {
      hash  = "id"
      attrs = { id = "S", location_id = "S", starts_at = "N" }
      gsis  = [{ name = "location_id-starts_at-index", hash = "location_id", range = "starts_at" }]
    }
    agenda_item = {
      hash  = "id"
      attrs = { id = "S", meeting_id = "S", location_id = "S", created_at = "N" }
      gsis = [
        { name = "meeting_id-index", hash = "meeting_id" },
        # A unit's topics, newest first, without a query per meeting: for search.
        { name = "location_id-created_at-index", hash = "location_id", range = "created_at" },
      ]
    }
    location_share = {
      hash  = "id"
      attrs = { id = "S", location_id = "S" }
      gsis  = [{ name = "location_id-index", hash = "location_id" }]
      ttl   = "expires_at"
    }
    asset     = { hash = "id", attrs = { id = "S" }, ttl = "expires_at" }
    asset_ref = { hash = "asset_id", range = "owner", attrs = { asset_id = "S", owner = "S" } }
    note_ref  = { hash = "note_id", range = "owner", attrs = { note_id = "S", owner = "S" } }
    photo = {
      hash  = "id"
      attrs = { id = "S", visible_location_id = "S", sort_key = "S", sweep = "S", expires_at = "N" }
      gsis = [
        { name = "visible_location_id-sort_key-index", hash = "visible_location_id", range = "sort_key" },
        { name = "sweep-expires_at-index", hash = "sweep", range = "expires_at" },
      ]
    }
    notification = {
      hash  = "person_id"
      range = "sk"
      attrs = { person_id = "S", sk = "S", unread_person_id = "S" }
      gsis  = [{ name = "unread-index", hash = "unread_person_id", range = "sk", keys_only = true }]
      ttl   = "expires_at"
      # New rows are pushed to phones by the push Lambda (lambda.tf).
      stream = true
    }
    push_device = {
      hash  = "id"
      attrs = { id = "S", user_id = "S" }
      gsis  = [{ name = "user_id-index", hash = "user_id" }]
      ttl   = "expires_at"
    }
    on_call_role = {
      hash  = "id"
      attrs = { id = "S", location_id = "S" }
      gsis  = [{ name = "location_id-index", hash = "location_id" }]
    }
    shared_contact = {
      hash  = "id"
      attrs = { id = "S", scope = "S" }
      gsis  = [{ name = "scope-index", hash = "scope" }]
    }
    equipment = {
      hash  = "id"
      attrs = { id = "S", location_id = "S" }
      gsis  = [{ name = "location_id-index", hash = "location_id" }]
    }
    # What's stowed on vehicles, and in which lockers.
    stowed_item = {
      hash  = "id"
      attrs = { id = "S", location_id = "S", vehicle_id = "S" }
      gsis = [
        { name = "location_id-index", hash = "location_id" },
        { name = "vehicle_id-index", hash = "vehicle_id" },
      ]
    }
    # Documents (beta): notes and PDFs, on a unit's list or (later) an instance's. See
    # SCHEMA.md's "Documents" section.
    document = {
      hash  = "id"
      attrs = { id = "S", scope = "S" }
      gsis  = [{ name = "scope-index", hash = "scope" }]
    }
    document_folder = {
      hash  = "id"
      attrs = { id = "S", scope = "S" }
      gsis  = [{ name = "scope-index", hash = "scope" }]
    }
    document_ref   = { hash = "document_id", range = "owner", attrs = { document_id = "S", owner = "S" } }
    document_usage = { hash = "scope", attrs = { scope = "S" } }
    # Readiness: an instance's equipment checks and their submissions. See SCHEMA.md.
    readiness_class = {
      hash  = "id"
      attrs = { id = "S", scope = "S" }
      gsis  = [{ name = "scope-index", hash = "scope" }]
    }
    readiness_check = {
      hash  = "id"
      attrs = { id = "S", class_id = "S" }
      gsis  = [{ name = "class_id-index", hash = "class_id" }]
    }
    readiness_check_version = { hash = "id", attrs = { id = "S" } }
    readiness_submission = {
      hash  = "id"
      attrs = { id = "S", scope = "S", created_at = "N" }
      gsis  = [{ name = "scope-created_at-index", hash = "scope", range = "created_at" }]
    }
    readiness_media = {
      hash  = "id"
      attrs = { id = "S", scope = "S", created_at = "N" }
      gsis  = [{ name = "scope-created_at-index", hash = "scope", range = "created_at" }]
    }
    # The change history; see SCHEMA.md. Kept forever.
    audit_event = {
      hash  = "id"
      attrs = { id = "S", location_id = "S", scope = "S", entity_id = "S", actor_id = "S", sk = "S" }
      gsis = [
        { name = "location_id-sk-index", hash = "location_id", range = "sk" },
        # Whose list the record is on: a location, or `instance#<id>`. See SCHEMA.md.
        { name = "scope-sk-index", hash = "scope", range = "sk" },
        { name = "entity_id-sk-index", hash = "entity_id", range = "sk" },
        { name = "actor_id-sk-index", hash = "actor_id", range = "sk" },
      ]
    }
    equipment_reservation = {
      hash  = "id"
      attrs = { id = "S", location_id = "S", end_time = "N" }
      gsis  = [{ name = "location_id-end_time-index", hash = "location_id", range = "end_time" }]
    }
  }

  dynamodb_actions = [
    "dynamodb:GetItem",
    "dynamodb:PutItem",
    "dynamodb:UpdateItem",
    "dynamodb:DeleteItem",
    "dynamodb:Query",
    "dynamodb:Scan",
    "dynamodb:BatchGetItem",
    "dynamodb:BatchWriteItem",
    "dynamodb:ConditionCheckItem",
    "dynamodb:DescribeTable",
  ]

  dynamodb_resources = [
    "arn:aws:dynamodb:${local.region}:${local.account_id}:table/${var.db_prefix}_*",
    "arn:aws:dynamodb:${local.region}:${local.account_id}:table/${var.db_prefix}_*/index/*",
  ]
}

resource "aws_dynamodb_table" "main" {
  for_each = local.tables

  name                        = "${var.db_prefix}_${each.key}"
  billing_mode                = "PAY_PER_REQUEST"
  hash_key                    = each.value.hash
  range_key                   = try(each.value.range, null)
  deletion_protection_enabled = try(each.value.deletion_protection, true)

  point_in_time_recovery {
    enabled                 = true
    recovery_period_in_days = 35
  }

  dynamic "attribute" {
    for_each = each.value.attrs
    content {
      name = attribute.key
      type = attribute.value
    }
  }

  dynamic "global_secondary_index" {
    for_each = try(each.value.gsis, [])
    content {
      name = global_secondary_index.value.name
      key_schema {
        attribute_name = global_secondary_index.value.hash
        key_type       = "HASH"
      }
      dynamic "key_schema" {
        for_each = try(global_secondary_index.value.range, null) == null ? [] : [global_secondary_index.value.range]
        content {
          attribute_name = key_schema.value
          key_type       = "RANGE"
        }
      }
      projection_type = try(global_secondary_index.value.keys_only, false) ? "KEYS_ONLY" : "ALL"
    }
  }

  dynamic "ttl" {
    for_each = try(each.value.ttl, null) == null ? [] : [each.value.ttl]
    content {
      attribute_name = ttl.value
      enabled        = true
    }
  }

  stream_enabled   = try(each.value.stream, false)
  stream_view_type = try(each.value.stream, false) ? "NEW_IMAGE" : null
}
