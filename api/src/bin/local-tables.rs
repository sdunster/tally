//! Create the DynamoDB tables in a local DynamoDB (`docker compose -f local/docker-compose.yml up`).
//!
//! The schema here is the source of truth until the deployed tables exist in Terraform.
//! `--check` diffs a live local DynamoDB against this list so drift shows up as a failing
//! command rather than a confusing `ValidationException` mid-session.
//!
//! Refuses to run unless the DynamoDB endpoint points at localhost, so a stray
//! `DB_PREFIX` can never create tables in a real AWS account.

use anyhow::{Result, anyhow, bail};
use aws_sdk_dynamodb::Client;
use aws_sdk_dynamodb::types::{
    AttributeDefinition, BillingMode, GlobalSecondaryIndex, IndexStatus, KeySchemaElement, KeyType,
    Projection, ProjectionType, ScalarAttributeType, TimeToLiveSpecification,
};
use clap::Parser;

/// A key attribute and its DynamoDB scalar type.
#[derive(Clone, Copy)]
struct Attr(&'static str, ScalarKind);

#[derive(Clone, Copy, PartialEq)]
enum ScalarKind {
    S,
    N,
}

impl From<ScalarKind> for ScalarAttributeType {
    fn from(k: ScalarKind) -> Self {
        match k {
            ScalarKind::S => ScalarAttributeType::S,
            ScalarKind::N => ScalarAttributeType::N,
        }
    }
}

#[derive(Clone, Copy)]
struct Gsi {
    name: &'static str,
    hash: &'static str,
    range: Option<&'static str>,
    /// KEYS_ONLY when true, ALL when false. No table uses INCLUDE.
    keys_only: bool,
}

#[derive(Clone, Copy)]
struct Table {
    /// Suffix after `${DB_PREFIX}_`.
    name: &'static str,
    hash: &'static str,
    /// The table's range key, if it has one.
    range: Option<&'static str>,
    /// Every attribute used as a table or index key, with its type.
    attrs: &'static [Attr],
    gsis: &'static [Gsi],
    /// TTL attribute, if the table has TTL enabled.
    ttl: Option<&'static str>,
}

use ScalarKind::{N, S};

const fn all(name: &'static str, hash: &'static str, range: Option<&'static str>) -> Gsi {
    Gsi {
        name,
        hash,
        range,
        keys_only: false,
    }
}

const fn keys_only(name: &'static str, hash: &'static str) -> Gsi {
    Gsi {
        name,
        hash,
        range: None,
        keys_only: true,
    }
}

const fn keys_only_ranged(name: &'static str, hash: &'static str, range: &'static str) -> Gsi {
    Gsi {
        name,
        hash,
        range: Some(range),
        keys_only: true,
    }
}

const TABLES: &[Table] = &[
    Table {
        name: "instance",
        hash: "id",
        range: None,
        attrs: &[Attr("id", S)],
        gsis: &[],
        ttl: None,
    },
    Table {
        name: "user",
        hash: "id",
        range: None,
        attrs: &[Attr("id", S), Attr("email_key", S)],
        gsis: &[keys_only("email_key-index", "email_key")],
        ttl: None,
    },
    Table {
        name: "person",
        hash: "id",
        range: None,
        attrs: &[Attr("id", S), Attr("user_id", S)],
        gsis: &[all("user_id-index", "user_id", None)],
        ttl: None,
    },
    Table {
        name: "location",
        hash: "id",
        range: None,
        attrs: &[Attr("id", S), Attr("instance_id", S)],
        gsis: &[all("instance_id-index", "instance_id", None)],
        ttl: None,
    },
    Table {
        name: "location_member",
        hash: "location_id",
        range: Some("person_id"),
        attrs: &[
            Attr("location_id", S),
            Attr("person_id", S),
            Attr("user_id", S),
        ],
        gsis: &[all("user_id-index", "user_id", Some("location_id"))],
        ttl: None,
    },
    Table {
        name: "location_invite",
        hash: "id",
        range: None,
        attrs: &[Attr("id", S), Attr("location_id", S), Attr("email_key", S)],
        gsis: &[
            all("location_id-index", "location_id", None),
            all("email_key-index", "email_key", None),
        ],
        ttl: Some("expires_at"),
    },
    Table {
        name: "location_join_code",
        hash: "id",
        range: None,
        attrs: &[Attr("id", S), Attr("location_id", S)],
        gsis: &[all("location_id-index", "location_id", None)],
        ttl: Some("expires_at"),
    },
    Table {
        name: "location_join_request",
        hash: "location_id",
        range: Some("person_id"),
        attrs: &[
            Attr("location_id", S),
            Attr("person_id", S),
            Attr("user_id", S),
        ],
        gsis: &[all("user_id-index", "user_id", Some("location_id"))],
        ttl: None,
    },
    Table {
        name: "oauth_grant",
        hash: "id",
        range: None,
        attrs: &[Attr("id", S), Attr("user_id", S)],
        gsis: &[all("user_id-index", "user_id", None)],
        ttl: Some("expires_at"),
    },
    Table {
        name: "login_code",
        hash: "email",
        range: None,
        attrs: &[Attr("email", S)],
        gsis: &[],
        ttl: Some("expires_at"),
    },
    Table {
        name: "webauthn_credential",
        hash: "id",
        range: None,
        attrs: &[Attr("id", S), Attr("user_id", S)],
        gsis: &[all("user_id-index", "user_id", None)],
        ttl: None,
    },
    Table {
        name: "ephemeral_state",
        hash: "id",
        range: None,
        attrs: &[Attr("id", S)],
        gsis: &[],
        ttl: Some("expires_at"),
    },
    Table {
        name: "task",
        hash: "id",
        range: None,
        attrs: &[
            Attr("id", S),
            Attr("open_location_id", S),
            Attr("show_date", S),
            Attr("location_id", S),
            Attr("created_at", N),
        ],
        gsis: &[
            all(
                "open_location_id-show_date-index",
                "open_location_id",
                Some("show_date"),
            ),
            all(
                "location_id-created_at-index",
                "location_id",
                Some("created_at"),
            ),
        ],
        ttl: None,
    },
    Table {
        name: "task_list",
        hash: "id",
        range: None,
        attrs: &[Attr("id", S), Attr("location_id", S)],
        gsis: &[all("location_id-index", "location_id", None)],
        ttl: None,
    },
    Table {
        name: "checklist",
        hash: "id",
        range: None,
        attrs: &[Attr("id", S), Attr("location_id", S)],
        gsis: &[all("location_id-index", "location_id", None)],
        ttl: None,
    },
    Table {
        name: "checklist_run",
        hash: "id",
        range: None,
        attrs: &[
            Attr("id", S),
            Attr("location_id", S),
            Attr("open_location_id", S),
            Attr("created_at", N),
        ],
        gsis: &[
            all("open_location_id-index", "open_location_id", None),
            all(
                "location_id-created_at-index",
                "location_id",
                Some("created_at"),
            ),
        ],
        ttl: None,
    },
    Table {
        name: "note",
        hash: "id",
        range: None,
        attrs: &[Attr("id", S), Attr("location_id", S)],
        gsis: &[all("location_id-index", "location_id", None)],
        ttl: None,
    },
    Table {
        name: "note_folder",
        hash: "id",
        range: None,
        attrs: &[Attr("id", S), Attr("location_id", S)],
        gsis: &[all("location_id-index", "location_id", None)],
        ttl: None,
    },
    Table {
        name: "map_pin",
        hash: "id",
        range: None,
        attrs: &[Attr("id", S), Attr("location_id", S)],
        gsis: &[all("location_id-index", "location_id", None)],
        ttl: None,
    },
    Table {
        name: "map_layer",
        hash: "id",
        range: None,
        attrs: &[Attr("id", S), Attr("location_id", S)],
        gsis: &[all("location_id-index", "location_id", None)],
        ttl: None,
    },
    Table {
        name: "calendar",
        hash: "id",
        range: None,
        attrs: &[Attr("id", S), Attr("location_id", S)],
        gsis: &[all("location_id-index", "location_id", None)],
        ttl: None,
    },
    Table {
        name: "calendar_event",
        hash: "id",
        range: None,
        attrs: &[Attr("id", S), Attr("location_id", S), Attr("last_end", N)],
        gsis: &[all(
            "location_id-last_end-index",
            "location_id",
            Some("last_end"),
        )],
        ttl: None,
    },
    Table {
        name: "meeting",
        hash: "id",
        range: None,
        attrs: &[Attr("id", S), Attr("location_id", S), Attr("starts_at", N)],
        gsis: &[all(
            "location_id-starts_at-index",
            "location_id",
            Some("starts_at"),
        )],
        ttl: None,
    },
    Table {
        name: "agenda_item",
        hash: "id",
        range: None,
        attrs: &[
            Attr("id", S),
            Attr("meeting_id", S),
            Attr("location_id", S),
            Attr("created_at", N),
        ],
        gsis: &[
            all("meeting_id-index", "meeting_id", None),
            all(
                "location_id-created_at-index",
                "location_id",
                Some("created_at"),
            ),
        ],
        ttl: None,
    },
    Table {
        name: "location_share",
        hash: "id",
        range: None,
        attrs: &[Attr("id", S), Attr("location_id", S)],
        gsis: &[all("location_id-index", "location_id", None)],
        ttl: Some("expires_at"),
    },
    Table {
        name: "asset",
        hash: "id",
        range: None,
        attrs: &[Attr("id", S)],
        gsis: &[],
        ttl: Some("expires_at"),
    },
    Table {
        name: "asset_ref",
        hash: "asset_id",
        range: Some("owner"),
        attrs: &[Attr("asset_id", S), Attr("owner", S)],
        gsis: &[],
        ttl: None,
    },
    Table {
        name: "note_ref",
        hash: "note_id",
        range: Some("owner"),
        attrs: &[Attr("note_id", S), Attr("owner", S)],
        gsis: &[],
        ttl: None,
    },
    Table {
        name: "photo",
        hash: "id",
        range: None,
        attrs: &[
            Attr("id", S),
            Attr("visible_location_id", S),
            Attr("sort_key", S),
            Attr("sweep", S),
            Attr("expires_at", N),
        ],
        gsis: &[
            all(
                "visible_location_id-sort_key-index",
                "visible_location_id",
                Some("sort_key"),
            ),
            all("sweep-expires_at-index", "sweep", Some("expires_at")),
        ],
        ttl: None,
    },
    Table {
        name: "notification",
        hash: "person_id",
        range: Some("sk"),
        attrs: &[
            Attr("person_id", S),
            Attr("sk", S),
            Attr("unread_person_id", S),
        ],
        gsis: &[keys_only_ranged("unread-index", "unread_person_id", "sk")],
        ttl: Some("expires_at"),
    },
    Table {
        name: "push_device",
        hash: "id",
        range: None,
        attrs: &[Attr("id", S), Attr("user_id", S)],
        gsis: &[all("user_id-index", "user_id", None)],
        ttl: Some("expires_at"),
    },
    Table {
        name: "on_call_role",
        hash: "id",
        range: None,
        attrs: &[Attr("id", S), Attr("location_id", S)],
        gsis: &[all("location_id-index", "location_id", None)],
        ttl: None,
    },
    Table {
        name: "document",
        hash: "id",
        range: None,
        attrs: &[Attr("id", S), Attr("scope", S)],
        gsis: &[all("scope-index", "scope", None)],
        ttl: None,
    },
    Table {
        name: "document_folder",
        hash: "id",
        range: None,
        attrs: &[Attr("id", S), Attr("scope", S)],
        gsis: &[all("scope-index", "scope", None)],
        ttl: None,
    },
    Table {
        name: "document_ref",
        hash: "document_id",
        range: Some("owner"),
        attrs: &[Attr("document_id", S), Attr("owner", S)],
        gsis: &[],
        ttl: None,
    },
    Table {
        name: "document_usage",
        hash: "scope",
        range: None,
        attrs: &[Attr("scope", S)],
        gsis: &[],
        ttl: None,
    },
    Table {
        name: "shared_contact",
        hash: "id",
        range: None,
        attrs: &[Attr("id", S), Attr("scope", S)],
        gsis: &[all("scope-index", "scope", None)],
        ttl: None,
    },
    Table {
        name: "equipment",
        hash: "id",
        range: None,
        attrs: &[Attr("id", S), Attr("location_id", S)],
        gsis: &[all("location_id-index", "location_id", None)],
        ttl: None,
    },
    Table {
        name: "stowed_item",
        hash: "id",
        range: None,
        attrs: &[Attr("id", S), Attr("location_id", S), Attr("vehicle_id", S)],
        gsis: &[
            all("location_id-index", "location_id", None),
            all("vehicle_id-index", "vehicle_id", None),
        ],
        ttl: None,
    },
    Table {
        name: "readiness_class",
        hash: "id",
        range: None,
        attrs: &[Attr("id", S), Attr("scope", S)],
        gsis: &[all("scope-index", "scope", None)],
        ttl: None,
    },
    Table {
        name: "readiness_check",
        hash: "id",
        range: None,
        attrs: &[Attr("id", S), Attr("class_id", S)],
        gsis: &[all("class_id-index", "class_id", None)],
        ttl: None,
    },
    Table {
        name: "readiness_check_version",
        hash: "id",
        range: None,
        attrs: &[Attr("id", S)],
        gsis: &[],
        ttl: None,
    },
    Table {
        name: "readiness_submission",
        hash: "id",
        range: None,
        attrs: &[Attr("id", S), Attr("scope", S), Attr("created_at", N)],
        gsis: &[all("scope-created_at-index", "scope", Some("created_at"))],
        ttl: None,
    },
    Table {
        name: "readiness_media",
        hash: "id",
        range: None,
        attrs: &[Attr("id", S), Attr("scope", S), Attr("created_at", N)],
        gsis: &[all("scope-created_at-index", "scope", Some("created_at"))],
        ttl: None,
    },
    Table {
        name: "audit_event",
        hash: "id",
        range: None,
        attrs: &[
            Attr("id", S),
            Attr("location_id", S),
            Attr("scope", S),
            Attr("entity_id", S),
            Attr("actor_id", S),
            Attr("sk", S),
        ],
        gsis: &[
            all("location_id-sk-index", "location_id", Some("sk")),
            all("scope-sk-index", "scope", Some("sk")),
            all("entity_id-sk-index", "entity_id", Some("sk")),
            all("actor_id-sk-index", "actor_id", Some("sk")),
        ],
        ttl: None,
    },
    Table {
        name: "equipment_reservation",
        hash: "id",
        range: None,
        attrs: &[Attr("id", S), Attr("location_id", S), Attr("end_time", N)],
        gsis: &[all(
            "location_id-end_time-index",
            "location_id",
            Some("end_time"),
        )],
        ttl: None,
    },
];

#[derive(Parser)]
#[command(about = "Create the Tally tables in a local DynamoDB")]
struct Cli {
    /// Delete and recreate every table, discarding all local data.
    #[arg(long)]
    recreate: bool,

    /// Don't create anything; report which tables are missing and exit non-zero if any are.
    #[arg(long)]
    check: bool,
}

async fn create(client: &Client, prefix: &str, table: &Table) -> Result<()> {
    let full_name = format!("{prefix}_{}", table.name);
    let mut req = client
        .create_table()
        .table_name(&full_name)
        .billing_mode(BillingMode::PayPerRequest)
        .key_schema(
            KeySchemaElement::builder()
                .attribute_name(table.hash)
                .key_type(KeyType::Hash)
                .build()?,
        );
    if let Some(range) = table.range {
        req = req.key_schema(
            KeySchemaElement::builder()
                .attribute_name(range)
                .key_type(KeyType::Range)
                .build()?,
        );
    }
    for Attr(name, kind) in table.attrs {
        req = req.attribute_definitions(
            AttributeDefinition::builder()
                .attribute_name(*name)
                .attribute_type(ScalarAttributeType::from(*kind))
                .build()?,
        );
    }
    for gsi in table.gsis {
        req = req.global_secondary_indexes(gsi_definition(gsi)?);
    }
    req.send().await?;

    if let Some(ttl_attr) = table.ttl {
        client
            .update_time_to_live()
            .table_name(&full_name)
            .time_to_live_specification(
                TimeToLiveSpecification::builder()
                    .attribute_name(ttl_attr)
                    .enabled(true)
                    .build()?,
            )
            .send()
            .await?;
    }
    println!("created {full_name}");
    Ok(())
}

fn gsi_definition(gsi: &Gsi) -> Result<GlobalSecondaryIndex> {
    let mut index = GlobalSecondaryIndex::builder()
        .index_name(gsi.name)
        .key_schema(
            KeySchemaElement::builder()
                .attribute_name(gsi.hash)
                .key_type(KeyType::Hash)
                .build()?,
        )
        .projection(
            Projection::builder()
                .projection_type(if gsi.keys_only {
                    ProjectionType::KeysOnly
                } else {
                    ProjectionType::All
                })
                .build(),
        );
    if let Some(range) = gsi.range {
        index = index.key_schema(
            KeySchemaElement::builder()
                .attribute_name(range)
                .key_type(KeyType::Range)
                .build()?,
        );
    }
    Ok(index.build()?)
}

/// Rebuilds `full_name` when `table` has gained indexes since it was created, keeping its
/// items: DynamoDB Local leaves an index added to an existing table stuck "creating", and
/// writes to the table then fail. Local data is small, so copying it out and back is quick.
async fn add_missing_gsis(
    client: &Client,
    prefix: &str,
    full_name: &str,
    table: &Table,
) -> Result<()> {
    let described = client.describe_table().table_name(full_name).send().await?;
    let have: Vec<String> = described
        .table()
        .map(|t| t.global_secondary_indexes())
        .unwrap_or_default()
        .iter()
        .filter(|g| g.index_status() == Some(&IndexStatus::Active))
        .filter_map(|g| g.index_name().map(str::to_string))
        .collect();
    let missing: Vec<&str> = table
        .gsis
        .iter()
        .map(|g| g.name)
        .filter(|name| !have.iter().any(|h| h == name))
        .collect();
    if missing.is_empty() {
        return Ok(());
    }

    let mut items = Vec::new();
    let mut start = None;
    loop {
        let page = client
            .scan()
            .table_name(full_name)
            .set_exclusive_start_key(start)
            .send()
            .await?;
        items.extend(page.items.unwrap_or_default());
        start = page.last_evaluated_key;
        if start.is_none() {
            break;
        }
    }
    client.delete_table().table_name(full_name).send().await?;
    create(client, prefix, table).await?;
    for item in &items {
        client
            .put_item()
            .table_name(full_name)
            .set_item(Some(item.clone()))
            .send()
            .await?;
    }
    println!(
        "rebuilt {full_name} for {} ({} item(s) kept)",
        missing.join(", "),
        items.len()
    );
    Ok(())
}

#[tokio::main]
async fn main() -> Result<()> {
    tally_api::load_cli_env();
    tracing_subscriber::fmt::init();
    let cli = Cli::parse();

    let endpoint = tally_api::local_dev::require_local_dynamodb_endpoint()?;
    let prefix = std::env::var("DB_PREFIX").map_err(|_| anyhow!("DB_PREFIX must be set"))?;

    let client = tally_api::local_dev::dynamodb_client().await;

    let existing: Vec<String> = client
        .list_tables()
        .send()
        .await?
        .table_names
        .unwrap_or_default();
    println!(
        "{endpoint} has {} table(s), prefix {prefix}_",
        existing.len()
    );

    if cli.check {
        let missing: Vec<String> = TABLES
            .iter()
            .map(|t| format!("{prefix}_{}", t.name))
            .filter(|n| !existing.contains(n))
            .collect();
        if missing.is_empty() {
            println!("all {} tables present", TABLES.len());
            return Ok(());
        }
        bail!("missing {} table(s): {}", missing.len(), missing.join(", "));
    }

    for table in TABLES {
        let full_name = format!("{prefix}_{}", table.name);
        if existing.contains(&full_name) {
            if !cli.recreate {
                println!("exists  {full_name}");
                add_missing_gsis(&client, &prefix, &full_name, table).await?;
                continue;
            }
            client.delete_table().table_name(&full_name).send().await?;
            println!("dropped {full_name}");
        }
        create(&client, &prefix, table).await?;
    }
    Ok(())
}
