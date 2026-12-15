//! Operator commands for what has no UI yet: instances, the first super user, and the
//! photo sweep the deployed scheduler runs.

use anyhow::{Result, anyhow};
use clap::{Parser, Subcommand};

use tally_api::db::{self, InstanceStore, LocationStore, PushDeviceStore, UserStore};
use tally_api::dynamodb;
use tally_api::seslogin_assertion::NSW_SES_INSTANCE_ID;

#[derive(Parser)]
struct Cli {
    /// Table prefix, e.g. `tally_test`.
    #[arg(long, env = "DB_PREFIX")]
    db_prefix: String,
    #[command(subcommand)]
    command: Command,
}

#[derive(Subcommand)]
enum Command {
    /// Create the NSW SES instance, if it doesn't exist.
    SeedNswSes,
    /// Create an instance with a generated ID.
    CreateInstance { name: String },
    /// Replace an instance's features (SIGN_IN, WIFI, CONTACT_SYNC); none turns them all
    /// off.
    SetInstanceFeatures {
        instance_id: String,
        features: Vec<String>,
    },
    /// Set the email domains whose owners may sign up to an instance without an invite
    /// (e.g. ses.nsw.gov.au). With none, turns sign-up off.
    SetInstanceSignupDomains {
        instance_id: String,
        domains: Vec<String>,
    },
    /// Set what the web join page tells someone who scans a unit's join code without the
    /// app. An empty text clears it.
    SetInstanceJoinInstructions { instance_id: String, text: String },
    /// Create a location. Its first Admin is invited through GraphQL (`createLocation`)
    /// or added by `add-member`.
    CreateLocation { instance_id: String, name: String },
    /// Create a user and mark them a super user, or promote an existing one.
    MakeSuper { email: String },
    /// Mark an existing user a developer (`is_dev`), offering them the app's developer
    /// options.
    MakeDev { email: String },
    /// Add a user to a location as an Admin, without an invite, naming them if new to the
    /// instance.
    AddMember {
        email: String,
        location_id: String,
        name: String,
    },
    /// Soft-delete photos past their lifetime.
    SweepPhotos {
        #[arg(long)]
        dry_run: bool,
    },
    /// Push a test notification to every device a user has registered, straight away
    /// (not through the stream). Needs APNS_KEY, APNS_KEY_ID and APNS_TEAM_ID for
    /// iPhones, FCM_SERVICE_ACCOUNT for Android phones.
    SendTestPush {
        email: String,
        #[arg(long, default_value = "Test notification")]
        title: String,
        #[arg(long)]
        body: Option<String>,
    },
    /// List the devices a user has registered for push.
    ListPushDevices { email: String },
    /// Copy the old equipment_log table into the change history (audit_event), which the
    /// equipment log is now read from. Safe to run more than once.
    ImportEquipmentLog,
    /// Give change records written before scopes their `scope` (their unit, or a statewide
    /// contact's instance), so they show in scope-based feeds. Safe to run more than once.
    BackfillAuditScope,
}

#[tokio::main]
async fn main() -> Result<()> {
    tally_api::load_cli_env();
    tracing_subscriber::fmt::init();
    let cli = Cli::parse();
    let db = dynamodb::Handler::new(&cli.db_prefix, false).await;
    match cli.command {
        Command::SeedNswSes => {
            let existing = db.get_instances(&[NSW_SES_INSTANCE_ID]).await?;
            if existing.into_iter().flatten().next().is_some() {
                println!("{NSW_SES_INSTANCE_ID} already exists");
            } else {
                let instance = db
                    .create_instance(Some(NSW_SES_INSTANCE_ID), "NSW SES")
                    .await?;
                println!("created {}", instance.id);
            }
        }
        Command::CreateInstance { name } => {
            println!("{}", db.create_instance(None, &name).await?.id);
        }
        Command::SetInstanceFeatures {
            instance_id,
            features,
        } => {
            let features = features
                .iter()
                .map(|f| {
                    db::InstanceFeature::parse(&f.to_uppercase())
                        .ok_or_else(|| anyhow!("Unknown feature {f}"))
                })
                .collect::<Result<_>>()?;
            db.set_instance_features(&instance_id, &features).await?;
            println!("{instance_id}: {features:?}");
        }
        Command::SetInstanceSignupDomains {
            instance_id,
            domains,
        } => {
            let domains = domains
                .iter()
                .map(|d| d.trim().to_lowercase())
                .filter(|d| !d.is_empty())
                .collect::<std::collections::BTreeSet<_>>();
            if let Some(bad) = domains.iter().find(|d| d.contains('@') || d.contains(' ')) {
                return Err(anyhow!("{bad} is not a domain; give it without the @"));
            }
            db.set_instance_signup_domains(&instance_id, &domains)
                .await?;
            println!("{instance_id}: {domains:?}");
        }
        Command::SetInstanceJoinInstructions { instance_id, text } => {
            let text = text.trim();
            db.set_instance_join_instructions(&instance_id, Some(text).filter(|t| !t.is_empty()))
                .await?;
            println!(
                "{instance_id}: {}",
                if text.is_empty() { "cleared" } else { text }
            );
        }
        Command::CreateLocation { instance_id, name } => {
            db.get_instances(std::slice::from_ref(&instance_id))
                .await?
                .into_iter()
                .flatten()
                .next()
                .ok_or_else(|| anyhow!("No instance {instance_id}"))?;
            println!(
                "{}",
                db.create_location(&instance_id, &name, None).await?.id
            );
        }
        Command::MakeSuper { email } => {
            let id = match db.get_user_id_by_email(&email).await? {
                Some(id) => id,
                None => db.create_user(&email, true).await?.id,
            };
            db.update_user(
                &id,
                db::UserUpdate {
                    is_super: Some(true),
                    ..Default::default()
                },
            )
            .await?;
            println!("{id} is a super user");
        }
        Command::MakeDev { email } => {
            let id = db
                .get_user_id_by_email(&email)
                .await?
                .ok_or_else(|| anyhow!("no user with the email {email}"))?;
            db.update_user(
                &id,
                db::UserUpdate {
                    is_dev: Some(true),
                    ..Default::default()
                },
            )
            .await?;
            println!("{id} is a developer");
        }
        Command::AddMember {
            email,
            location_id,
            name,
        } => {
            let location = db
                .get_locations(std::slice::from_ref(&location_id))
                .await?
                .into_iter()
                .flatten()
                .next()
                .ok_or_else(|| anyhow!("No location {location_id}"))?;
            let user_id = match db.get_user_id_by_email(&email).await? {
                Some(id) => id,
                None => db.create_user(&email, false).await?.id,
            };
            let existing = db
                .get_person_for_user_in_instance(&user_id, &location.instance_id)
                .await?;
            let person = match existing {
                Some(person) => person,
                None => {
                    db.create_person(&user_id, &location.instance_id, &name)
                        .await?
                }
            };
            let now = tally_api::clock::now_sec();
            db.add_location_member(
                &db::LocationMember {
                    location_id: location.id,
                    person_id: person.id.clone(),
                    user_id,
                    instance_id: location.instance_id,
                    role: db::LocationRole::Admin,
                    created_at: now,
                    updated_at: now,
                },
                None,
            )
            .await?;
            println!("added person {}", person.id);
        }
        Command::SweepPhotos { dry_run } => {
            let report =
                tally_api::photos::sweep(&db, tally_api::clock::now_sec(), dry_run).await?;
            println!("{report:?}");
        }
        Command::SendTestPush { email, title, body } => {
            let user_id = db
                .get_user_id_by_email(&email)
                .await?
                .ok_or_else(|| anyhow!("no user with the email {email}"))?;
            let senders = tally_api::push::Senders::from_env()?;
            if senders.apns.is_none() && senders.fcm.is_none() {
                return Err(anyhow!("neither APNS_KEY nor FCM_SERVICE_ACCOUNT is set"));
            }
            let message = tally_api::push::PushMessage {
                title,
                body,
                thread_id: None,
                collapse_id: None,
                data: serde_json::Map::new(),
            };
            let now = tally_api::clock::now_sec();
            let results =
                tally_api::push::send_to_user(&db, &senders, &user_id, &message, now).await?;
            if results.is_empty() {
                println!("{email} has no devices registered");
            }
            for (device, outcome) in results {
                println!(
                    "{} {} {:?}: {outcome:?}",
                    device.platform.as_str(),
                    device.id,
                    device.apns_environment.map(|e| e.as_str())
                );
            }
        }
        Command::BackfillAuditScope => {
            let (read, written) = db.backfill_audit_scope().await?;
            println!("read {read} change records without a scope, gave {written} one");
        }
        Command::ImportEquipmentLog => {
            let (read, written) = db.import_equipment_log().await?;
            println!("read {read} equipment log entries, wrote {written} new events");
        }
        Command::ListPushDevices { email } => {
            let user_id = db
                .get_user_id_by_email(&email)
                .await?
                .ok_or_else(|| anyhow!("no user with the email {email}"))?;
            for d in db.list_push_devices_by_user(&user_id).await? {
                println!(
                    "{} {} env={} app={} grant={} updated_at={} expires_at={}",
                    d.platform.as_str(),
                    d.id,
                    d.apns_environment.map_or("-", |e| e.as_str()),
                    d.app_version.as_deref().unwrap_or("-"),
                    d.grant_id,
                    d.updated_at,
                    d.expires_at,
                );
            }
        }
    }
    Ok(())
}
