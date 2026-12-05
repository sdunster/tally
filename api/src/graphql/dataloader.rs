use anyhow::anyhow;
use async_graphql::dataloader::Loader;
use std::collections::HashMap;
use std::iter::zip;
use std::sync::Arc;

use crate::app::App;
use crate::app::HasDb;
use crate::db::{
    self, AgendaStore, AssetStore, CalendarStore, DocumentStore, LocationStore, MapStore,
    NoteStore, TaskStore, UserStore,
};

use super::query::{Location, Person};
use super::{
    AgendaItemId, AssetId, CalendarId, DocumentFolderId, DocumentId, LocationId, MapLayerId,
    MeetingId, NoteFolderId, NoteId, PersonId, TaskListId,
};

pub struct DatabaseLoader<A: App + HasDb + Send + Sync> {
    app: Arc<A>,
}

impl<A: App + HasDb + Send + Sync> DatabaseLoader<A> {
    pub fn new(app: Arc<A>) -> Self {
        DatabaseLoader { app }
    }
}

impl<A: App + HasDb + Send + Sync + 'static> Loader<PersonId> for DatabaseLoader<A> {
    type Value = Option<Person<A>>;
    type Error = Arc<anyhow::Error>;

    async fn load(
        &self,
        keys: &[PersonId],
    ) -> std::result::Result<HashMap<PersonId, Option<Person<A>>>, Arc<anyhow::Error>> {
        let str_keys = keys.iter().map(|k| &k.0.0).collect::<Vec<&String>>();
        let recs = self
            .app
            .db()
            .get_persons(&str_keys)
            .await
            .map_err(|e| Arc::new(anyhow!("DB error: {:?}", e)))?;
        let map: HashMap<_, _> = zip(keys.iter().cloned(), recs)
            .map(|(key, rec)| (key, rec.map(Person::new)))
            .collect();
        Ok(map)
    }
}

impl<A: App + HasDb + Send + Sync + 'static> Loader<LocationId> for DatabaseLoader<A> {
    type Value = Option<Location<A>>;
    type Error = Arc<anyhow::Error>;

    async fn load(
        &self,
        keys: &[LocationId],
    ) -> std::result::Result<HashMap<LocationId, Option<Location<A>>>, Arc<anyhow::Error>> {
        let str_keys = keys.iter().map(|k| &k.0.0).collect::<Vec<&String>>();
        let recs = self
            .app
            .db()
            .get_locations(&str_keys)
            .await
            .map_err(|e| Arc::new(anyhow!("DB error: {:?}", e)))?;
        let map: HashMap<_, _> = zip(keys.iter().cloned(), recs)
            .map(|(key, rec)| (key, rec.map(Location::new)))
            .collect();
        Ok(map)
    }
}

impl<A: App + HasDb + Send + Sync + 'static> Loader<TaskListId> for DatabaseLoader<A> {
    type Value = db::TaskList;
    type Error = Arc<anyhow::Error>;

    async fn load(
        &self,
        keys: &[TaskListId],
    ) -> std::result::Result<HashMap<TaskListId, db::TaskList>, Arc<anyhow::Error>> {
        let ids = keys.iter().map(|k| k.0.as_str()).collect::<Vec<&str>>();
        let recs = self
            .app
            .db()
            .get_task_lists(&ids)
            .await
            .map_err(|e| Arc::new(anyhow!("DB error: {:?}", e)))?;
        Ok(zip(keys.iter().cloned(), recs)
            .filter_map(|(key, rec)| rec.map(|r| (key, r)))
            .collect())
    }
}

impl<A: App + HasDb + Send + Sync + 'static> Loader<NoteFolderId> for DatabaseLoader<A> {
    type Value = db::NoteFolder;
    type Error = Arc<anyhow::Error>;

    async fn load(
        &self,
        keys: &[NoteFolderId],
    ) -> std::result::Result<HashMap<NoteFolderId, db::NoteFolder>, Arc<anyhow::Error>> {
        let ids = keys.iter().map(|k| k.0.as_str()).collect::<Vec<&str>>();
        let recs = self
            .app
            .db()
            .get_note_folders(&ids)
            .await
            .map_err(|e| Arc::new(anyhow!("DB error: {:?}", e)))?;
        Ok(zip(keys.iter().cloned(), recs)
            .filter_map(|(key, rec)| rec.map(|r| (key, r)))
            .collect())
    }
}

impl<A: App + HasDb + Send + Sync + 'static> Loader<DocumentId> for DatabaseLoader<A> {
    type Value = db::Document;
    type Error = Arc<anyhow::Error>;

    async fn load(
        &self,
        keys: &[DocumentId],
    ) -> std::result::Result<HashMap<DocumentId, db::Document>, Arc<anyhow::Error>> {
        let ids = keys.iter().map(|k| k.0.as_str()).collect::<Vec<&str>>();
        let recs = self
            .app
            .db()
            .get_documents(&ids)
            .await
            .map_err(|e| Arc::new(anyhow!("DB error: {:?}", e)))?;
        Ok(zip(keys.iter().cloned(), recs)
            .filter_map(|(key, rec)| rec.map(|r| (key, r)))
            .collect())
    }
}

impl<A: App + HasDb + Send + Sync + 'static> Loader<DocumentFolderId> for DatabaseLoader<A> {
    type Value = db::DocumentFolder;
    type Error = Arc<anyhow::Error>;

    async fn load(
        &self,
        keys: &[DocumentFolderId],
    ) -> std::result::Result<HashMap<DocumentFolderId, db::DocumentFolder>, Arc<anyhow::Error>>
    {
        let ids = keys.iter().map(|k| k.0.as_str()).collect::<Vec<&str>>();
        let recs = self
            .app
            .db()
            .get_document_folders(&ids)
            .await
            .map_err(|e| Arc::new(anyhow!("DB error: {:?}", e)))?;
        Ok(zip(keys.iter().cloned(), recs)
            .filter_map(|(key, rec)| rec.map(|r| (key, r)))
            .collect())
    }
}

impl<A: App + HasDb + Send + Sync + 'static> Loader<NoteId> for DatabaseLoader<A> {
    type Value = db::Note;
    type Error = Arc<anyhow::Error>;

    async fn load(
        &self,
        keys: &[NoteId],
    ) -> std::result::Result<HashMap<NoteId, db::Note>, Arc<anyhow::Error>> {
        let ids = keys.iter().map(|k| k.0.as_str()).collect::<Vec<&str>>();
        let recs = self
            .app
            .db()
            .get_notes(&ids)
            .await
            .map_err(|e| Arc::new(anyhow!("DB error: {:?}", e)))?;
        Ok(zip(keys.iter().cloned(), recs)
            .filter_map(|(key, rec)| rec.map(|r| (key, r)))
            .collect())
    }
}

impl<A: App + HasDb + Send + Sync + 'static> Loader<AssetId> for DatabaseLoader<A> {
    type Value = db::Asset;
    type Error = Arc<anyhow::Error>;

    async fn load(
        &self,
        keys: &[AssetId],
    ) -> std::result::Result<HashMap<AssetId, db::Asset>, Arc<anyhow::Error>> {
        let ids = keys.iter().map(|k| k.0.as_str()).collect::<Vec<&str>>();
        let recs = self
            .app
            .db()
            .get_assets(&ids)
            .await
            .map_err(|e| Arc::new(anyhow!("DB error: {:?}", e)))?;
        Ok(zip(keys.iter().cloned(), recs)
            .filter_map(|(key, rec)| rec.map(|r| (key, r)))
            .collect())
    }
}

impl<A: App + HasDb + Send + Sync + 'static> Loader<CalendarId> for DatabaseLoader<A> {
    type Value = db::Calendar;
    type Error = Arc<anyhow::Error>;

    async fn load(
        &self,
        keys: &[CalendarId],
    ) -> std::result::Result<HashMap<CalendarId, db::Calendar>, Arc<anyhow::Error>> {
        let ids = keys.iter().map(|k| k.0.as_str()).collect::<Vec<&str>>();
        let recs = self
            .app
            .db()
            .get_calendars(&ids)
            .await
            .map_err(|e| Arc::new(anyhow!("DB error: {:?}", e)))?;
        Ok(zip(keys.iter().cloned(), recs)
            .filter_map(|(key, rec)| rec.map(|r| (key, r)))
            .collect())
    }
}

impl<A: App + HasDb + Send + Sync + 'static> Loader<MeetingId> for DatabaseLoader<A> {
    type Value = db::Meeting;
    type Error = Arc<anyhow::Error>;

    async fn load(
        &self,
        keys: &[MeetingId],
    ) -> std::result::Result<HashMap<MeetingId, db::Meeting>, Arc<anyhow::Error>> {
        let ids = keys.iter().map(|k| k.0.as_str()).collect::<Vec<&str>>();
        let recs = self
            .app
            .db()
            .get_meetings(&ids)
            .await
            .map_err(|e| Arc::new(anyhow!("DB error: {:?}", e)))?;
        Ok(zip(keys.iter().cloned(), recs)
            .filter_map(|(key, rec)| rec.map(|r| (key, r)))
            .collect())
    }
}

impl<A: App + HasDb + Send + Sync + 'static> Loader<AgendaItemId> for DatabaseLoader<A> {
    type Value = db::AgendaItem;
    type Error = Arc<anyhow::Error>;

    async fn load(
        &self,
        keys: &[AgendaItemId],
    ) -> std::result::Result<HashMap<AgendaItemId, db::AgendaItem>, Arc<anyhow::Error>> {
        let ids = keys.iter().map(|k| k.0.as_str()).collect::<Vec<&str>>();
        let recs = self
            .app
            .db()
            .get_agenda_items(&ids)
            .await
            .map_err(|e| Arc::new(anyhow!("DB error: {:?}", e)))?;
        Ok(zip(keys.iter().cloned(), recs)
            .filter_map(|(key, rec)| rec.map(|r| (key, r)))
            .collect())
    }
}

impl<A: App + HasDb + Send + Sync + 'static> Loader<MapLayerId> for DatabaseLoader<A> {
    type Value = db::MapLayer;
    type Error = Arc<anyhow::Error>;

    async fn load(
        &self,
        keys: &[MapLayerId],
    ) -> std::result::Result<HashMap<MapLayerId, db::MapLayer>, Arc<anyhow::Error>> {
        let ids = keys.iter().map(|k| k.0.as_str()).collect::<Vec<&str>>();
        let recs = self
            .app
            .db()
            .get_map_layers(&ids)
            .await
            .map_err(|e| Arc::new(anyhow!("DB error: {:?}", e)))?;
        Ok(zip(keys.iter().cloned(), recs)
            .filter_map(|(key, rec)| rec.map(|r| (key, r)))
            .collect())
    }
}
