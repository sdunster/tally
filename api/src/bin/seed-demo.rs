//! Rebuild the demo instance (`api/demo/`): a made-up organisation, its units, members and
//! a little of everything in each tool, for App Store review and showing Tally to people.
//!
//! ```sh
//! cargo run --bin seed-demo -- --db-prefix tally_prod demo/demo.json
//! ```
//!
//! Every run makes the units afresh and empties the ones the last run made: their members,
//! join requests and invites are removed, so nobody sees them again, and the instance-wide
//! contacts are deleted. Users and their people are kept and matched by email, so the
//! review account's passkeys and sign-ins survive a reseed. Times in the fixture are
//! relative to the run (`today-3d+19h`, see [`resolve_relative_time`]), so rerunning keeps
//! the demo current; a unit's photo stream only shows the last 30 days, so rerun before each
//! review. History is backdated with [`clock::set_override`].
//!
//! Images are uploaded straight to `originals/` in `ASSET_BUCKET`. Without it, storage is a
//! local directory (`--local-storage`), for trying the seed against DynamoDB Local.

use std::collections::{BTreeMap, HashMap};
use std::path::{Path, PathBuf};

use anyhow::{Context as _, Result, anyhow, bail};
use chrono::{NaiveDate, TimeZone};
use clap::Parser;
use serde::Deserialize;

use tally_api::app::HasDb;
use tally_api::calendar::{Recurrence, Repeat, Timing};
use tally_api::clock;
use tally_api::db::{
    self, AgendaStore, AssetStore, CalendarStore, EquipmentStore, InstanceStore, JoinStore,
    LocationStore, MapStore, NoteStore, OnCallStore, ReservationStore, SharedContactStore,
    TaskStore, UserStore,
};
use tally_api::local_dev::resolve_relative_time;
use tally_api::notifications::{Audience, NewNotification, notify};
use tally_api::storage::{self, Handler as _};
use tally_api::{dynamodb, mockstorage, s3};

#[derive(Parser)]
struct Cli {
    /// Table prefix, e.g. `tally_prod`.
    #[arg(long, env = "DB_PREFIX")]
    db_prefix: String,
    /// Store images in this directory instead of `ASSET_BUCKET`.
    #[arg(long)]
    local_storage: Option<PathBuf>,
    /// The fixture; images and note texts are found next to it.
    fixture: PathBuf,
}

// ── Fixture ──────────────────────────────────────────────────────────────────

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Fixture {
    instance: InstanceFx,
    people: Vec<PersonFx>,
    #[serde(default)]
    contacts: Vec<ContactFx>,
    units: Vec<UnitFx>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct InstanceFx {
    id: String,
    name: String,
    join_instructions: String,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct PersonFx {
    key: String,
    name: String,
    email: String,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct ContactFx {
    name: String,
    #[serde(default)]
    description: String,
    phone: Option<String>,
    #[serde(default)]
    sms: bool,
    email: Option<String>,
    by: String,
    at: String,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct UnitFx {
    name: String,
    /// When the unit and its memberships were made.
    since: String,
    admins: Vec<String>,
    members: Vec<String>,
    #[serde(default)]
    join_requests: Vec<JoinRequestFx>,
    #[serde(default)]
    invites: Vec<InviteFx>,
    #[serde(default)]
    photos: Vec<PhotoFx>,
    #[serde(default)]
    note_folders: Vec<String>,
    #[serde(default)]
    notes: Vec<NoteFx>,
    /// SOP place (`EQUIPMENT`, …) to note key.
    #[serde(default)]
    sop: BTreeMap<String, String>,
    #[serde(default)]
    task_lists: Vec<String>,
    #[serde(default)]
    tasks: Vec<TaskFx>,
    #[serde(default)]
    equipment: Vec<EquipmentFx>,
    #[serde(default)]
    reservations: Vec<ReservationFx>,
    #[serde(default)]
    map_layers: Vec<String>,
    #[serde(default)]
    pins: Vec<PinFx>,
    #[serde(default)]
    calendars: Vec<CalendarFx>,
    #[serde(default)]
    events: Vec<EventFx>,
    #[serde(default)]
    on_call: Vec<OnCallFx>,
    #[serde(default)]
    meetings: Vec<MeetingFx>,
    #[serde(default)]
    contacts: Vec<ContactFx>,
    #[serde(default)]
    notifications: Vec<NotificationFx>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct JoinRequestFx {
    person: String,
    at: String,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct InviteFx {
    email: String,
    by: String,
    at: String,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct PhotoFx {
    file: String,
    by: String,
    taken: String,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct NoteFx {
    key: String,
    folder: Option<String>,
    title: String,
    /// Markdown, in `notes/` next to the fixture.
    file: String,
    by: String,
    at: String,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct TaskFx {
    key: String,
    list: Option<String>,
    title: String,
    #[serde(default)]
    description: String,
    /// A time expression; its Sydney date.
    due: Option<String>,
    /// Comes back this many `unit`s after it is completed.
    every: Option<u32>,
    unit: Option<String>,
    #[serde(default)]
    assignees: Vec<String>,
    #[serde(default)]
    photos: Vec<String>,
    #[serde(default)]
    notes: Vec<String>,
    by: String,
    at: String,
    /// Completed (or, for a recurring task, last completed, its due date moving on to `due`).
    done: Option<ByAt>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct ByAt {
    by: String,
    at: String,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct EquipmentFx {
    key: String,
    #[serde(rename = "type")]
    equipment_type: String,
    name: String,
    #[serde(default)]
    description: String,
    status: String,
    #[serde(default)]
    comment: String,
    #[serde(default)]
    photos: Vec<String>,
    #[serde(default)]
    notes: Vec<String>,
    by: String,
    at: String,
    /// Later entries, oldest first: a `status` changes it, otherwise it is a check.
    #[serde(default)]
    log: Vec<LogFx>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct LogFx {
    status: Option<String>,
    #[serde(default)]
    comment: String,
    by: String,
    at: String,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct ReservationFx {
    key: String,
    equipment: Vec<String>,
    start: String,
    end: String,
    #[serde(default)]
    for_people: Vec<String>,
    for_text: Option<String>,
    #[serde(default)]
    description: String,
    by: String,
    at: String,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct PinFx {
    layer: Option<String>,
    #[serde(rename = "type")]
    pin_type: Option<String>,
    title: String,
    lat: f64,
    lng: f64,
    #[serde(default)]
    address: String,
    #[serde(default)]
    note: String,
    #[serde(default)]
    photos: Vec<String>,
    #[serde(default)]
    notes: Vec<String>,
    by: String,
    at: String,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct CalendarFx {
    name: String,
    color: String,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct EventFx {
    calendar: Option<String>,
    title: String,
    #[serde(default)]
    description: String,
    start: String,
    end: String,
    /// `start` and `end` name the first and last days.
    #[serde(default)]
    all_day: bool,
    /// `daily` or `weekly`.
    repeat: Option<String>,
    until: Option<String>,
    #[serde(default)]
    notes: Vec<String>,
    by: String,
    at: String,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct OnCallFx {
    key: String,
    name: String,
    #[serde(default)]
    description: String,
    phone: Option<String>,
    primary: Option<String>,
    #[serde(default)]
    secondary: Vec<String>,
    #[serde(default)]
    notes: Vec<String>,
    by: String,
    at: String,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct MeetingFx {
    title: String,
    #[serde(default)]
    description: String,
    starts: String,
    started: Option<String>,
    finished: Option<String>,
    by: String,
    at: String,
    items: Vec<AgendaItemFx>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct AgendaItemFx {
    presenter: String,
    #[serde(default)]
    text: String,
    #[serde(default)]
    tasks: Vec<String>,
    #[serde(default)]
    equipment: Vec<String>,
    #[serde(default)]
    on_call: Vec<String>,
    #[serde(default)]
    photos: Vec<String>,
    #[serde(default)]
    notes: Vec<String>,
}

/// An inbox entry, about `about`: `task:<key>`, `equipment:<key>`, `reservation:<key>`,
/// `on_call:<key>`, `join_request:<person>` or `agenda:<meeting title>`.
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct NotificationFx {
    to: String,
    about: String,
    at: String,
}

// ── Seeding ──────────────────────────────────────────────────────────────────

struct Seed<S> {
    db: dynamodb::Handler,
    storage: S,
    dir: PathBuf,
    now: chrono::DateTime<chrono::Utc>,
    instance_id: String,
    /// Person key to person.
    people: HashMap<String, db::Person>,
}

impl<S> HasDb for Seed<S> {
    fn db(&self) -> &impl db::Handler {
        &self.db
    }
}

/// What one unit's seeding made, by fixture key.
#[derive(Default)]
struct Made {
    location: Option<db::Location>,
    assets: HashMap<String, String>,
    notes: HashMap<String, String>,
    tasks: HashMap<String, db::Task>,
    equipment: HashMap<String, db::Equipment>,
    reservations: HashMap<String, db::EquipmentReservation>,
    on_call: HashMap<String, db::OnCallRole>,
    /// Meeting title to its items.
    agenda_items: HashMap<String, Vec<(db::Meeting, db::AgendaItem)>>,
}

impl Made {
    fn location(&self) -> &db::Location {
        self.location.as_ref().expect("the location is made first")
    }
}

fn lookup<'a, V>(map: &'a HashMap<String, V>, what: &str, key: &str) -> Result<&'a V> {
    map.get(key)
        .ok_or_else(|| anyhow!("no {what} {key:?} in the fixture"))
}

fn lookup_all<V: Clone>(map: &HashMap<String, V>, what: &str, keys: &[String]) -> Result<Vec<V>> {
    keys.iter().map(|k| lookup(map, what, k).cloned()).collect()
}

impl<S: storage::Handler> Seed<S> {
    /// A fixture time, as Unix seconds.
    fn time(&self, expr: &str) -> Result<u64> {
        Ok(resolve_relative_time(expr, self.now)?.max(0) as u64)
    }

    /// A fixture time's Sydney date.
    fn date(&self, expr: &str) -> Result<NaiveDate> {
        let t = chrono::Utc
            .timestamp_opt(self.time(expr)? as i64, 0)
            .single()
            .ok_or_else(|| anyhow!("{expr:?} is out of range"))?;
        Ok(t.with_timezone(&chrono_tz::Australia::Sydney).date_naive())
    }

    /// Run the next writes as if at `expr`. Each call lands a microsecond further into
    /// that second than the last, so writes at the same fixture time keep their order.
    fn at(&self, expr: &str) -> Result<()> {
        static CALLS: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);
        let n = CALLS.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
        clock::set_override(Some(self.time(expr)? * 1_000_000 + n % 999_999 + 1));
        Ok(())
    }

    fn person(&self, key: &str) -> Result<&db::Person> {
        lookup(&self.people, "person", key)
    }

    fn person_id(&self, key: &str) -> Result<String> {
        Ok(self.person(key)?.id.clone())
    }

    fn person_ids(&self, keys: &[String]) -> Result<Vec<String>> {
        keys.iter().map(|k| self.person_id(k)).collect()
    }

    async fn run(&mut self, fx: &Fixture) -> Result<()> {
        self.ensure_instance(&fx.instance).await?;
        self.retire_old_units().await?;
        self.ensure_people(&fx.people).await?;
        for contact in &fx.contacts {
            self.contact(
                contact,
                db::SharedContactScope::Instance(&self.instance_id.clone()),
            )
            .await?;
        }
        for unit in &fx.units {
            self.unit(unit)
                .await
                .with_context(|| format!("seeding {}", unit.name))?;
        }
        clock::set_override(None);
        Ok(())
    }

    async fn ensure_instance(&self, fx: &InstanceFx) -> Result<()> {
        let existing = self.db.get_instances(std::slice::from_ref(&fx.id)).await?;
        if existing.into_iter().flatten().next().is_none() {
            self.db.create_instance(Some(&fx.id), &fx.name).await?;
            println!("created instance {}", fx.id);
        }
        self.db
            .set_instance_join_instructions(&fx.id, Some(&fx.join_instructions))
            .await?;
        Ok(())
    }

    /// Empty the units an earlier run made, and delete the instance-wide contacts.
    async fn retire_old_units(&self) -> Result<()> {
        for location in self
            .db
            .list_locations_for_instance(&self.instance_id)
            .await?
        {
            for m in self.db.list_location_members(&location.id).await? {
                self.db
                    .delete_location_member(&location.id, &m.person_id)
                    .await?;
            }
            for r in self.db.list_location_join_requests(&location.id).await? {
                self.db
                    .delete_location_join_request(&location.id, &r.person_id)
                    .await?;
            }
            for i in self.db.list_location_invites(&location.id).await? {
                self.db.delete_location_invite(&i.id).await?;
            }
            println!("emptied old unit {} ({})", location.name, location.id);
        }
        let scope = db::SharedContactScope::Instance(&self.instance_id);
        for c in self.db.list_shared_contacts(scope).await? {
            self.db
                .update_shared_contact(&c.id, db::SharedContactUpdateShape::Delete { by: None })
                .await?;
        }
        Ok(())
    }

    async fn ensure_people(&mut self, people: &[PersonFx]) -> Result<()> {
        clock::set_override(None);
        for p in people {
            let user_id = match self.db.get_user_id_by_email(&p.email).await? {
                Some(id) => id,
                None => self.db.create_user(&p.email, false).await?.id,
            };
            let person = match self
                .db
                .get_person_for_user_in_instance(&user_id, &self.instance_id)
                .await?
            {
                Some(person) => {
                    if person.name != p.name {
                        self.db
                            .update_person(
                                &person.id,
                                db::PersonUpdate {
                                    name: Some(&p.name),
                                    ..Default::default()
                                },
                            )
                            .await?;
                    }
                    db::Person {
                        name: p.name.clone(),
                        ..person
                    }
                }
                None => {
                    self.db
                        .create_person(&user_id, &self.instance_id, &p.name)
                        .await?
                }
            };
            self.people.insert(p.key.clone(), person);
        }
        println!("{} people ready", people.len());
        Ok(())
    }

    async fn contact(&self, c: &ContactFx, scope: db::SharedContactScope<'_>) -> Result<()> {
        self.at(&c.at)?;
        let by = self.person_id(&c.by)?;
        self.db
            .create_shared_contact(db::NewSharedContact {
                scope,
                instance_id: &self.instance_id,
                name: &c.name,
                description: &c.description,
                phone: c.phone.as_deref(),
                phone_can_sms: c.sms && c.phone.is_some(),
                email: c.email.as_deref(),
                created_by: Some(&by),
            })
            .await?;
        Ok(())
    }

    async fn unit(&self, u: &UnitFx) -> Result<()> {
        validate(u)?;
        let mut made = Made::default();
        self.at(&u.since)?;
        let location = self
            .db
            .create_location(&self.instance_id, &u.name, None)
            .await?;
        let lid = location.id.clone();
        made.location = Some(location);

        for (keys, role) in [
            (&u.admins, db::LocationRole::Admin),
            (&u.members, db::LocationRole::Member),
        ] {
            for key in keys {
                let p = self.person(key)?;
                let now = clock::now_sec();
                self.db
                    .add_location_member(
                        &db::LocationMember {
                            location_id: lid.clone(),
                            person_id: p.id.clone(),
                            user_id: p.user_id.clone(),
                            instance_id: self.instance_id.clone(),
                            role,
                            created_at: now,
                            updated_at: now,
                        },
                        None,
                    )
                    .await?;
            }
        }
        for r in &u.join_requests {
            let p = self.person(&r.person)?;
            self.db
                .put_location_join_request(&db::LocationJoinRequest {
                    location_id: lid.clone(),
                    person_id: p.id.clone(),
                    user_id: p.user_id.clone(),
                    instance_id: self.instance_id.clone(),
                    created_at: self.time(&r.at)?,
                })
                .await?;
        }
        for i in &u.invites {
            // An invite's ID is the hash of the token in its link. This one is random, so no
            // token matches it: the invite shows as pending, as one whose email never
            // arrived would, and can't be accepted.
            let created_at = self.time(&i.at)?;
            self.db
                .put_location_invite(&db::LocationInvite {
                    id: tally_api::nonce::generate_nonce(32),
                    location_id: lid.clone(),
                    instance_id: self.instance_id.clone(),
                    email: i.email.clone(),
                    email_key: db::email_key(&i.email),
                    role: db::LocationRole::Member,
                    invited_by_person_id: Some(self.person_id(&i.by)?),
                    created_at,
                    expires_at: created_at + 14 * 24 * 60 * 60,
                })
                .await?;
        }

        self.upload_images(u, &mut made).await?;
        self.notes(u, &mut made).await?;
        self.tasks(u, &mut made).await?;
        self.equipment(u, &mut made).await?;
        self.reservations(u, &mut made).await?;
        self.map(u, &made).await?;
        self.calendar(u, &made).await?;
        self.on_call(u, &mut made).await?;
        self.meetings(u, &mut made).await?;
        for c in &u.contacts {
            self.contact(c, db::SharedContactScope::Location(&lid))
                .await?;
        }
        self.photo_stream(u, &made).await?;
        self.notifications(u, &made).await?;
        println!(
            "seeded {} ({lid}): {} members, {} tasks, {} equipment, {} photos",
            u.name,
            u.admins.len() + u.members.len(),
            u.tasks.len(),
            u.equipment.len(),
            u.photos.len()
        );
        Ok(())
    }

    /// Upload every image the unit uses once, as a ready asset at the unit. Assets are
    /// made at the real time: a backdated pending asset would be past its TTL.
    async fn upload_images(&self, u: &UnitFx, made: &mut Made) -> Result<()> {
        // Each file with who uploaded it: whoever first uses it.
        let mut uses: Vec<(&str, &str)> = Vec::new();
        uses.extend(u.photos.iter().map(|p| (p.file.as_str(), p.by.as_str())));
        for t in &u.tasks {
            uses.extend(t.photos.iter().map(|f| (f.as_str(), t.by.as_str())));
        }
        for e in &u.equipment {
            uses.extend(e.photos.iter().map(|f| (f.as_str(), e.by.as_str())));
        }
        for p in &u.pins {
            uses.extend(p.photos.iter().map(|f| (f.as_str(), p.by.as_str())));
        }
        for i in u.meetings.iter().flat_map(|m| &m.items) {
            uses.extend(i.photos.iter().map(|f| (f.as_str(), i.presenter.as_str())));
        }
        let mut files: Vec<(&str, &str)> = Vec::new();
        for (file, by) in uses {
            if !files.iter().any(|(f, _)| *f == file) {
                files.push((file, by));
            }
        }

        clock::set_override(None);
        let lid = made.location().id.clone();
        for (file, by) in files {
            let path = self.dir.join("photos").join(file);
            let bytes = std::fs::read(&path).with_context(|| format!("reading {path:?}"))?;
            let content_type = tally_api::assets::sniff(&bytes)
                .ok_or_else(|| anyhow!("{file} is not a JPEG or WebP"))?;
            let (width, height) = image::ImageReader::new(std::io::Cursor::new(&bytes))
                .with_guessed_format()?
                .into_dimensions()
                .with_context(|| format!("reading the size of {file}"))?;
            let asset = self
                .db
                .create_asset(db::NewAsset {
                    location_id: &lid,
                    kind: db::AssetKind::Image,
                    content_type,
                    byte_size: bytes.len() as u64,
                    original_filename: Some(file),
                    width: Some(width),
                    height: Some(height),
                    taken_at: None,
                    camera_make: None,
                    camera_model: None,
                    created_by: &self.person_id(by)?,
                })
                .await?;
            self.storage
                .put(&storage::original_key(&asset.id), bytes, content_type)
                .await
                .map_err(|e| anyhow!("uploading {file}: {e:?}"))?;
            self.db.complete_asset(&asset.id, content_type).await?;
            made.assets.insert(file.to_string(), asset.id);
        }
        Ok(())
    }

    /// Asset IDs for `files`, with each one's reference to its owner written first.
    async fn attach(
        &self,
        made: &Made,
        files: &[String],
        owner_type: &str,
        owner_id: &str,
    ) -> Result<Vec<String>> {
        let ids = lookup_all(&made.assets, "photo", files)?;
        let owner = db::asset_owner(owner_type, owner_id);
        for id in &ids {
            self.db
                .put_asset_ref(id, &owner, &made.location().id, db::AssetKind::Image)
                .await?;
        }
        Ok(ids)
    }

    /// Note IDs for `keys`, with each one's reference to its owner written first.
    async fn link(
        &self,
        made: &Made,
        keys: &[String],
        owner_type: &str,
        owner_id: &str,
    ) -> Result<Vec<String>> {
        let ids = lookup_all(&made.notes, "note", keys)?;
        let owner = db::note_owner(owner_type, owner_id);
        for id in &ids {
            self.db
                .put_note_ref(id, &owner, &made.location().id)
                .await?;
        }
        Ok(ids)
    }

    async fn notes(&self, u: &UnitFx, made: &mut Made) -> Result<()> {
        let lid = made.location().id.clone();
        let mut folders = HashMap::new();
        self.at(&u.since)?;
        for name in &u.note_folders {
            let f = self.db.create_note_folder(&lid, name, None).await?;
            folders.insert(name.clone(), f.id);
        }
        for n in &u.notes {
            let path = self.dir.join("notes").join(&n.file);
            let content =
                std::fs::read_to_string(&path).with_context(|| format!("reading {path:?}"))?;
            let folder = n
                .folder
                .as_deref()
                .map(|f| lookup(&folders, "note folder", f))
                .transpose()?;
            self.at(&n.at)?;
            let note = self
                .db
                .create_note(db::NewNote {
                    location_id: &lid,
                    folder_id: folder.map(String::as_str),
                    title: &n.title,
                    content: content.trim(),
                    created_by: Some(&self.person_id(&n.by)?),
                })
                .await?;
            made.notes.insert(n.key.clone(), note.id);
        }
        for (place, key) in &u.sop {
            let place = db::SopPlace::ALL
                .into_iter()
                .find(|p| p.as_str() == place)
                .ok_or_else(|| anyhow!("no SOP place {place}"))?;
            let note_id = lookup(&made.notes, "note", key)?;
            let owner_id = format!("{lid}:{}", place.as_str());
            self.db
                .put_note_ref(note_id, &db::note_owner("location_sop", &owner_id), &lid)
                .await?;
            self.db
                .update_location(
                    &lid,
                    db::LocationUpdateShape::SopNote {
                        place,
                        note_id: Some(note_id),
                    },
                )
                .await?;
        }
        Ok(())
    }

    async fn tasks(&self, u: &UnitFx, made: &mut Made) -> Result<()> {
        let lid = made.location().id.clone();
        let mut lists = HashMap::new();
        self.at(&u.since)?;
        for name in &u.task_lists {
            let l = self.db.create_task_list(&lid, name, None).await?;
            lists.insert(name.clone(), l.id);
        }
        for t in &u.tasks {
            let recurrence = match (t.every, t.unit.as_deref()) {
                (None, None) => None,
                (Some(every), Some(unit)) => Some(db::TaskRecurrence {
                    every,
                    unit: db::TaskRecurrenceUnit::parse(unit)
                        .ok_or_else(|| anyhow!("{}: unit is days or weeks", t.title))?,
                }),
                _ => bail!("{}: every and unit go together", t.title),
            };
            let due = t.due.as_deref().map(|d| self.date(d)).transpose()?;
            // A recurring task done before was due when it was done; completing that
            // occurrence below moves it on to `due`.
            let first_due = match (&t.done, recurrence) {
                (Some(done), Some(_)) => Some(self.date(&done.at)?),
                _ => due,
            };
            let id = db::new_id();
            let photos = self.attach(made, &t.photos, "task", &id).await?;
            let notes = self.link(made, &t.notes, "task", &id).await?;
            let assignees = self.person_ids(&t.assignees)?;
            let by = self.person_id(&t.by)?;
            self.at(&t.at)?;
            let mut task = self
                .db
                .create_task(db::NewTask {
                    id: &id,
                    location_id: &lid,
                    list_id: t
                        .list
                        .as_deref()
                        .map(|l| lookup(&lists, "task list", l))
                        .transpose()?
                        .map(String::as_str),
                    title: &t.title,
                    description: Some(t.description.as_str()).filter(|d| !d.is_empty()),
                    due_date: first_due,
                    show_date: first_due.unwrap_or(self.date(&t.at)?),
                    recurrence,
                    assignee_ids: &assignees,
                    assignee_others: &db::Others::default(),
                    photo_asset_ids: &photos,
                    note_ids: &notes,
                    document_ids: &[],
                    created_by: Some(&by),
                })
                .await?;
            if let Some(done) = &t.done {
                self.at(&done.at)?;
                let by = self.person_id(&done.by)?;
                let change = match (recurrence, due) {
                    (Some(_), Some(next_date)) => db::TaskUpdateShape::CompleteOccurrence {
                        next_date,
                        by: Some(&by),
                        expected_version: task.version,
                    },
                    (Some(_), None) => bail!("{}: a recurring task done needs a due", t.title),
                    (None, _) => db::TaskUpdateShape::Complete {
                        by: Some(&by),
                        expected_version: task.version,
                    },
                };
                task = self.db.update_task(&id, change).await?;
            }
            made.tasks.insert(t.key.clone(), task);
        }
        Ok(())
    }

    async fn equipment(&self, u: &UnitFx, made: &mut Made) -> Result<()> {
        let lid = made.location().id.clone();
        for e in &u.equipment {
            let id = db::new_id();
            let photos = self.attach(made, &e.photos, "equipment", &id).await?;
            let notes = self.link(made, &e.notes, "equipment", &id).await?;
            self.at(&e.at)?;
            let (mut rec, _) = self
                .db
                .create_equipment(db::NewEquipment {
                    id: &id,
                    location_id: &lid,
                    equipment_type: &e.equipment_type,
                    name: &e.name,
                    description: &e.description,
                    status: &e.status,
                    comment: &e.comment,
                    photo_asset_ids: &photos,
                    note_ids: &notes,
                    document_ids: &[],
                    created_by: Some(&self.person_id(&e.by)?),
                })
                .await?;
            for entry in &e.log {
                self.at(&entry.at)?;
                let current = rec.status.clone();
                let change = match &entry.status {
                    Some(to) => db::EquipmentLogChange::Status { from: &current, to },
                    None => db::EquipmentLogChange::Check { status: &current },
                };
                (rec, _) = self
                    .db
                    .add_equipment_log_entry(db::NewEquipmentLogEntry {
                        equipment_id: &id,
                        location_id: &lid,
                        change,
                        comment: &entry.comment,
                        by: Some(&self.person_id(&entry.by)?),
                    })
                    .await?;
            }
            made.equipment.insert(e.key.clone(), rec);
        }
        Ok(())
    }

    async fn reservations(&self, u: &UnitFx, made: &mut Made) -> Result<()> {
        let lid = made.location().id.clone();
        for r in &u.reservations {
            let equipment: Vec<String> = lookup_all(&made.equipment, "equipment", &r.equipment)?
                .into_iter()
                .map(|e| e.id)
                .collect();
            let for_people = self.person_ids(&r.for_people)?;
            self.at(&r.at)?;
            let rec = self
                .db
                .create_equipment_reservation(db::NewEquipmentReservation {
                    location_id: &lid,
                    equipment_ids: &equipment,
                    start_time: self.time(&r.start)?,
                    end_time: self.time(&r.end)?,
                    reserved_for_person_ids: &for_people,
                    reserved_for_others: &db::Others {
                        contact_ids: vec![],
                        texts: r.for_text.iter().cloned().collect(),
                    },
                    description: &r.description,
                    created_by: Some(&self.person_id(&r.by)?),
                })
                .await?;
            made.reservations.insert(r.key.clone(), rec);
        }
        Ok(())
    }

    async fn map(&self, u: &UnitFx, made: &Made) -> Result<()> {
        let lid = made.location().id.clone();
        let mut layers = HashMap::new();
        self.at(&u.since)?;
        for name in &u.map_layers {
            let l = self.db.create_map_layer(&lid, name, None).await?;
            layers.insert(name.clone(), l.id);
        }
        for p in &u.pins {
            let id = db::new_id();
            let photos = self.attach(made, &p.photos, "map_pin", &id).await?;
            let notes = self.link(made, &p.notes, "map_pin", &id).await?;
            self.at(&p.at)?;
            self.db
                .create_map_pin(db::NewMapPin {
                    id: &id,
                    location_id: &lid,
                    layer_id: p
                        .layer
                        .as_deref()
                        .map(|l| lookup(&layers, "map layer", l))
                        .transpose()?
                        .map(String::as_str),
                    pin_type: p.pin_type.as_deref(),
                    title: &p.title,
                    latitude: p.lat,
                    longitude: p.lng,
                    address: &p.address,
                    note: &p.note,
                    photo_asset_ids: &photos,
                    note_ids: &notes,
                    document_ids: &[],
                    created_by: Some(&self.person_id(&p.by)?),
                })
                .await?;
        }
        Ok(())
    }

    async fn calendar(&self, u: &UnitFx, made: &Made) -> Result<()> {
        let lid = made.location().id.clone();
        let mut calendars = HashMap::new();
        self.at(&u.since)?;
        for c in &u.calendars {
            let cal = self
                .db
                .create_calendar(&lid, &c.name, &c.color, None)
                .await?;
            calendars.insert(c.name.clone(), cal.id);
        }
        for e in &u.events {
            let timing = if e.all_day {
                Timing::AllDay {
                    start: self.date(&e.start)?,
                    end: self.date(&e.end)?,
                }
            } else {
                Timing::Timed {
                    start: self.time(&e.start)?,
                    end: self.time(&e.end)?,
                }
            };
            let recurrence = e
                .repeat
                .as_deref()
                .map(|r| -> Result<Recurrence> {
                    Ok(Recurrence {
                        repeat: Repeat::ALL
                            .into_iter()
                            .find(|x| x.as_str() == r)
                            .ok_or_else(|| anyhow!("{}: repeat is daily or weekly", e.title))?,
                        until: e.until.as_deref().map(|d| self.date(d)).transpose()?,
                    })
                })
                .transpose()?;
            let id = db::new_id();
            let notes = self.link(made, &e.notes, "calendar_event", &id).await?;
            self.at(&e.at)?;
            self.db
                .create_calendar_event(db::NewCalendarEvent {
                    id: &id,
                    location_id: &lid,
                    calendar_id: e
                        .calendar
                        .as_deref()
                        .map(|c| lookup(&calendars, "calendar", c))
                        .transpose()?
                        .map(String::as_str),
                    title: &e.title,
                    description: &e.description,
                    timing,
                    recurrence,
                    note_ids: &notes,
                    document_ids: &[],
                    created_by: Some(&self.person_id(&e.by)?),
                })
                .await?;
        }
        Ok(())
    }

    async fn on_call(&self, u: &UnitFx, made: &mut Made) -> Result<()> {
        let lid = made.location().id.clone();
        for r in &u.on_call {
            let id = db::new_id();
            let notes = self.link(made, &r.notes, "on_call_role", &id).await?;
            let primary = r
                .primary
                .as_deref()
                .map(|p| self.person_id(p))
                .transpose()?;
            let secondary = self.person_ids(&r.secondary)?;
            self.at(&r.at)?;
            let rec = self
                .db
                .create_on_call_role(db::NewOnCallRole {
                    id: &id,
                    location_id: &lid,
                    name: &r.name,
                    description: &r.description,
                    phone: r.phone.as_deref(),
                    primary: primary.map(db::Party::Person).as_ref(),
                    secondary_person_ids: &secondary,
                    secondary_others: &db::Others::default(),
                    note_ids: &notes,
                    document_ids: &[],
                    created_by: Some(&self.person_id(&r.by)?),
                })
                .await?;
            made.on_call.insert(r.key.clone(), rec);
        }
        Ok(())
    }

    async fn meetings(&self, u: &UnitFx, made: &mut Made) -> Result<()> {
        let lid = made.location().id.clone();
        for m in &u.meetings {
            let by = self.person_id(&m.by)?;
            self.at(&m.at)?;
            let mut meeting = self
                .db
                .create_meeting(db::NewMeeting {
                    location_id: &lid,
                    title: &m.title,
                    description: &m.description,
                    starts_at: self.time(&m.starts)?,
                    created_by: Some(&by),
                })
                .await?;
            for (position, item) in m.items.iter().enumerate() {
                let id = db::new_id();
                let photos = self.attach(made, &item.photos, "agenda_item", &id).await?;
                let notes = self.link(made, &item.notes, "agenda_item", &id).await?;
                let tasks = lookup_all(&made.tasks, "task", &item.tasks)?
                    .into_iter()
                    .map(|t| t.id)
                    .collect::<Vec<_>>();
                let equipment = lookup_all(&made.equipment, "equipment", &item.equipment)?
                    .into_iter()
                    .map(|e| e.id)
                    .collect::<Vec<_>>();
                let on_call = lookup_all(&made.on_call, "on-call role", &item.on_call)?
                    .into_iter()
                    .map(|r| r.id)
                    .collect::<Vec<_>>();
                let rec = self
                    .db
                    .create_agenda_item(db::NewAgendaItem {
                        id: &id,
                        meeting_id: &meeting.id,
                        location_id: &lid,
                        text: &item.text,
                        presenter: Some(&db::Party::Person(self.person_id(&item.presenter)?)),
                        position: position as u64 + 1,
                        task_ids: &tasks,
                        equipment_ids: &equipment,
                        on_call_role_ids: &on_call,
                        calendar_event_ids: &[],
                        reservation_ids: &[],
                        photo_asset_ids: &photos,
                        note_ids: &notes,
                        document_ids: &[],
                        created_by: Some(&by),
                    })
                    .await?;
                made.agenda_items
                    .entry(m.title.clone())
                    .or_default()
                    .push((meeting.clone(), rec));
            }
            if let Some(started) = &m.started {
                self.at(started)?;
                meeting = self
                    .db
                    .update_meeting(
                        &meeting.id,
                        db::MeetingUpdateShape::Start {
                            at: self.time(started)?,
                            by: Some(&by),
                            expected_version: meeting.version,
                        },
                    )
                    .await?;
            }
            if let Some(finished) = &m.finished {
                self.at(finished)?;
                self.db
                    .update_meeting(
                        &meeting.id,
                        db::MeetingUpdateShape::Finish {
                            at: self.time(finished)?,
                            by: Some(&by),
                            expected_version: meeting.version,
                        },
                    )
                    .await?;
            }
        }
        Ok(())
    }

    /// The unit's photo stream. Photos are added at the real time, so each shows for the
    /// full 30 days; `taken` is what orders and dates them.
    async fn photo_stream(&self, u: &UnitFx, made: &Made) -> Result<()> {
        clock::set_override(None);
        for p in &u.photos {
            let asset_id = lookup(&made.assets, "photo", &p.file)?;
            self.db
                .create_photo(db::NewPhoto {
                    location_id: &made.location().id,
                    asset_id,
                    created_by: &self.person_id(&p.by)?,
                    taken_at: Some(self.time(&p.taken)?),
                })
                .await?;
        }
        Ok(())
    }

    /// Inbox entries, in the words the API uses when the thing happens for real.
    async fn notifications(&self, u: &UnitFx, made: &Made) -> Result<()> {
        let lid = &made.location().id;
        for n in &u.notifications {
            let to = Audience::Members(vec![self.person_id(&n.to)?]);
            let (kind, key) = n
                .about
                .split_once(':')
                .ok_or_else(|| anyhow!("{:?} is not <kind>:<key>", n.about))?;
            self.at(&n.at)?;
            let notification = match kind {
                "task" => {
                    let task = lookup(&made.tasks, "task", key)?;
                    let body = match task.due_date {
                        Some(due) => format!("{} · Due {}", task.title, due.format("%a %-d %b")),
                        None => task.title.clone(),
                    };
                    NewNotification::new("tasks", "task.assigned", "Task assigned to you")
                        .body(&body)
                        .target("task", &task.id)
                }
                "equipment" => {
                    let e = lookup(&made.equipment, "equipment", key)?;
                    let title = tally_api::equipment::EquipmentStatus::parse(&e.status)
                        .and_then(|s| s.attention_title(&e.name))
                        .ok_or_else(|| anyhow!("{} doesn't need attention", e.name))?;
                    NewNotification::new("equipment", "equipment.status", &title)
                        .target("equipment", &e.id)
                }
                "reservation" => {
                    let r = lookup(&made.reservations, "reservation", key)?;
                    let names: Vec<&str> = made
                        .equipment
                        .values()
                        .filter(|e| r.equipment_ids.contains(&e.id))
                        .map(|e| e.name.as_str())
                        .collect();
                    let body = format!(
                        "{} · {}",
                        names.join(", "),
                        tally_api::reservations::describe_times(r.start_time, r.end_time)
                    );
                    NewNotification::new(
                        "reservations",
                        "reservation.for_you",
                        "Equipment reserved for you",
                    )
                    .body(&body)
                    .target("reservation", &r.id)
                }
                "on_call" => {
                    let r = lookup(&made.on_call, "on-call role", key)?;
                    NewNotification::new(
                        "oncall",
                        "oncall.assigned",
                        &format!("You're now primary for {}", r.name),
                    )
                    .target("on_call_role", &r.id)
                }
                "join_request" => {
                    let p = self.person(key)?;
                    NewNotification::new(
                        "members",
                        "join_request.new",
                        &format!("{} asked to join {}", p.name, made.location().name),
                    )
                    .target("location_members", lid)
                }
                "agenda" => {
                    let to_id = self.person_id(&n.to)?;
                    let (meeting, item) = lookup(&made.agenda_items, "meeting", key)?
                        .iter()
                        .find(|(_, item)| {
                            item.presenter.as_ref().and_then(|p| p.person_id())
                                == Some(to_id.as_str())
                        })
                        .ok_or_else(|| anyhow!("{} presents nothing at {key}", n.to))?;
                    let topic = tally_api::agenda_text::preview(&item.text).unwrap_or_default();
                    NewNotification::new(
                        "agendas",
                        "agenda.presenter_assigned",
                        &format!("You're presenting at {}", meeting.title),
                    )
                    .body(&topic)
                    .target("agenda_item", &item.id)
                }
                other => bail!("no notification kind {other}"),
            };
            notify(self, notification.location(lid), to).await;
        }
        Ok(())
    }
}

/// The values the API would refuse, which writing to the database directly would not.
/// Checked before the unit is made, so a typo doesn't leave half a unit behind.
fn validate(u: &UnitFx) -> Result<()> {
    use tally_api::calendar::CalendarColor;
    use tally_api::equipment::{EquipmentStatus, EquipmentType};
    use tally_api::map::MapPinType;
    for c in &u.calendars {
        CalendarColor::parse(&c.color).ok_or_else(|| anyhow!("no calendar colour {}", c.color))?;
    }
    for e in &u.equipment {
        EquipmentType::parse(&e.equipment_type)
            .ok_or_else(|| anyhow!("{}: no equipment type {}", e.name, e.equipment_type))?;
        for status in
            std::iter::once(&e.status).chain(e.log.iter().filter_map(|l| l.status.as_ref()))
        {
            EquipmentStatus::parse(status)
                .ok_or_else(|| anyhow!("{}: no equipment status {status}", e.name))?;
        }
    }
    for p in &u.pins {
        if let Some(t) = &p.pin_type {
            MapPinType::parse(t).ok_or_else(|| anyhow!("{}: no pin type {t}", p.title))?;
        }
    }
    Ok(())
}

#[tokio::main]
async fn main() -> Result<()> {
    tally_api::load_cli_env();
    tracing_subscriber::fmt::init();
    let cli = Cli::parse();
    let fixture: Fixture = serde_json::from_str(
        &std::fs::read_to_string(&cli.fixture)
            .with_context(|| format!("reading {:?}", cli.fixture))?,
    )
    .with_context(|| format!("parsing {:?}", cli.fixture))?;
    let dir = cli
        .fixture
        .parent()
        .map(Path::to_path_buf)
        .unwrap_or_default();
    let db = dynamodb::Handler::new(&cli.db_prefix, false).await;
    let instance_id = fixture.instance.id.clone();
    let now = chrono::Utc::now();
    match cli.local_storage {
        Some(path) => {
            let mut seed = Seed {
                db,
                storage: mockstorage::Handler::in_dir(path),
                dir,
                now,
                instance_id,
                people: HashMap::new(),
            };
            seed.run(&fixture).await
        }
        None => {
            let storage = s3::Handler::from_env().await;
            if !storage.is_enabled() {
                bail!("ASSET_BUCKET is not set; give --local-storage to keep images locally");
            }
            let mut seed = Seed {
                db,
                storage,
                dir,
                now,
                instance_id,
                people: HashMap::new(),
            };
            seed.run(&fixture).await
        }
    }
}
