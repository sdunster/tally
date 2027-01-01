//! The MCP tools. Each is a row in [`TOOLS`]: what a client is told about it, and the
//! GraphQL document it runs, whose variables are the tool's arguments by the same names.
//! The few that need more than that are handled in [`call`].

use chrono::TimeZone;
use serde_json::{Map, Value, json};

use super::{ToolCtx, ToolError};
use crate::app::{App, HasDb, HasMail, HasSesLoginAssertions, HasStorage};
use crate::base_url::web_app_origin;

/// Which hints a client is given about calling a tool without asking.
#[derive(Clone, Copy, PartialEq)]
enum Effect {
    Read,
    Create,
    Update,
    Delete,
}

pub(super) struct Tool {
    pub name: &'static str,
    title: &'static str,
    description: &'static str,
    effect: Effect,
    /// Its arguments, as JSON Schema properties, and those that are required.
    properties: fn() -> Value,
    required: &'static [&'static str],
    document: &'static str,
}

const CHECK_FIELDS: &str = "fragment Check on ReadinessCheck {
    id classId name description position version updatedAt
    steps {
        id title body reportProblem
        question { kind prompt required }
        media { id isVideo fileName imageUrl(variant: DISPLAY) videoUrl }
    }
}";

const TOOLS: &[Tool] = &[
    Tool {
        name: "whoami",
        title: "Who am I",
        description: "The signed-in person, whether they are a super user, and the instances \
            (organisations) they belong to, whose IDs the other tools take.",
        effect: Effect::Read,
        properties: || json!({}),
        required: &[],
        document: "{ tallyViewer { name userEmail isSuper instances { id name features } } }",
    },
    Tool {
        name: "list_readiness_classes",
        title: "List equipment types",
        description: "Every type of equipment in an instance's readiness library, with the name, \
            ID and version of each of its checks.",
        effect: Effect::Read,
        properties: || json!({ "instanceId": instance_id() }),
        required: &["instanceId"],
        document: "query($instanceId: ID!) { readinessClasses(instanceId: $instanceId) {
            id name description version
            checks { id name description position version stepCount updatedAt }
        } }",
    },
    Tool {
        name: "create_readiness_class",
        title: "Add an equipment type",
        description: "Add a type of equipment, e.g. \"HCV Gen 2\". Equipment that needs different \
            checks needs a type of its own.",
        effect: Effect::Create,
        properties: || {
            json!({
                "instanceId": instance_id(),
                "name": text("Up to 100 characters."),
                "description": text("Optional."),
            })
        },
        required: &["instanceId", "name"],
        document: "mutation($instanceId: ID!, $name: String!, $description: String) {
            createReadinessClass(
                instanceId: $instanceId, name: $name, description: $description
            ) { id name description version }
        }",
    },
    Tool {
        name: "update_readiness_class",
        title: "Change an equipment type",
        description: "Rename a type of equipment or change its description. Leave out what stays.",
        effect: Effect::Update,
        properties: || {
            json!({
                "id": text("The type's ID."),
                "expectedVersion": expected_version(),
                "name": text("Up to 100 characters."),
                "description": text("An empty text removes it."),
            })
        },
        required: &["id", "expectedVersion"],
        document: "mutation(
            $id: ID!, $expectedVersion: Int!, $name: String, $description: String
        ) {
            updateReadinessClass(
                id: $id, expectedVersion: $expectedVersion, name: $name, description: $description
            ) { id name description version }
        }",
    },
    Tool {
        name: "delete_readiness_class",
        title: "Delete an equipment type",
        description: "Delete a type of equipment. It must have no checks left. QR codes printed \
            for it stop working; submissions are kept.",
        effect: Effect::Delete,
        properties: || json!({ "id": text("The type's ID.") }),
        required: &["id"],
        document: "mutation($id: ID!) { deleteReadinessClass(id: $id) }",
    },
    Tool {
        name: "get_readiness_check",
        title: "Read a check",
        description: "A check with all its steps and their photos and videos. Links to those work \
            for about an hour.",
        effect: Effect::Read,
        properties: || json!({ "id": text("The check's ID.") }),
        required: &["id"],
        document: "query($id: ID!) { readinessCheck(id: $id) { ...Check } }",
    },
    Tool {
        name: "create_readiness_check",
        title: "Add a check",
        description: "Add a check to a type of equipment. It is live as soon as it is saved.",
        effect: Effect::Create,
        properties: || {
            json!({
                "classId": text("The type of equipment's ID."),
                "name": text("Up to 100 characters, e.g. \"Pre-deployment Check\"."),
                "description": text("When to do it, in a line or two. Optional."),
                "position": position(),
                "steps": steps(),
            })
        },
        required: &["classId", "name", "steps"],
        document: "mutation(
            $classId: ID!, $name: String!, $description: String, $position: Int,
            $steps: [ReadinessStepInput!]!
        ) {
            createReadinessCheck(
                classId: $classId, name: $name, description: $description, position: $position,
                steps: $steps
            ) { ...Check }
        }",
    },
    Tool {
        name: "update_readiness_check",
        title: "Change a check",
        description: "Save a new version of a check, live at once. Leave out what stays. `steps` \
            replaces every step, so send them all, each with its ID from `get_readiness_check` \
            unless it is new. To change a single step use `edit_readiness_step`.",
        effect: Effect::Update,
        properties: || {
            json!({
                "id": text("The check's ID."),
                "expectedVersion": expected_version(),
                "name": text("Up to 100 characters."),
                "description": text("An empty text removes it."),
                "position": position(),
                "steps": steps(),
            })
        },
        required: &["id", "expectedVersion"],
        document: "mutation(
            $id: ID!, $expectedVersion: Int!, $name: String, $description: String,
            $position: Int, $steps: [ReadinessStepInput!]
        ) {
            updateReadinessCheck(
                id: $id, expectedVersion: $expectedVersion, name: $name,
                description: $description, position: $position, steps: $steps
            ) { ...Check }
        }",
    },
    Tool {
        name: EDIT_STEP,
        title: "Change one step",
        description: "Change one step of a check, such as its text or its photos and videos, and \
            save that as a new version, live at once. Leave out what stays. `mediaIds` replaces \
            the step's list, so include those to keep.",
        effect: Effect::Update,
        properties: || {
            let mut properties = step_properties();
            properties["id"] = text("The check's ID.");
            properties["stepId"] = text("The step's ID.");
            properties["expectedVersion"] = expected_version();
            properties["question"] = json!({
                "anyOf": [properties["question"].clone(), { "type": "null" }],
                "description": "What the step asks for; null removes it.",
            });
            properties
        },
        required: &["id", "stepId", "expectedVersion"],
        document: "",
    },
    Tool {
        name: "delete_readiness_check",
        title: "Delete a check",
        description: "Delete a check, so nobody can start it. Submissions of it are kept and \
            still show its steps.",
        effect: Effect::Delete,
        properties: || json!({ "id": text("The check's ID.") }),
        required: &["id"],
        document: "mutation($id: ID!) { deleteReadinessCheck(id: $id) }",
    },
    Tool {
        name: "list_readiness_media",
        title: "List uploaded photos and videos",
        description: "Photos and videos uploaded for use in checks, newest first, with their IDs \
            for a step's `mediaIds`. Links work for about an hour.",
        effect: Effect::Read,
        properties: || {
            json!({
                "instanceId": instance_id(),
                "first": { "type": "integer", "description": "How many, 1 to 100. Default 50." },
            })
        },
        required: &["instanceId"],
        document: "query($instanceId: ID!, $first: Int) {
            readinessMedia(instanceId: $instanceId, first: $first) {
                id isVideo fileName byteSize createdAt imageUrl(variant: DISPLAY) videoUrl
            }
        }",
    },
    Tool {
        name: UPLOAD_PAGE,
        title: "Get the upload page",
        description: "A link to the page where a super user can upload photos and videos for \
            checks from their own computer or phone. Use it when you can't upload files yourself; \
            afterwards, find them with `list_readiness_media`.",
        effect: Effect::Read,
        properties: || json!({ "instanceId": instance_id() }),
        required: &["instanceId"],
        document: "",
    },
    Tool {
        name: CREATE_UPLOAD,
        title: "Upload a photo or video",
        description: "Start uploading a local file: JPEG or WebP up to 30 MB, or MP4 or QuickTime \
            video up to 100 MB (convert other types first; H.264 MP4 plays everywhere). Then POST \
            the file to `uploadUrl` as multipart/form-data: every entry of `fields` in order, \
            then a part named `file` last, e.g. `curl -F key=... -F ... -F file=@clip.mp4 URL`. \
            Then call `complete_readiness_upload`. The form works for 15 minutes.",
        effect: Effect::Create,
        properties: || {
            json!({
                "instanceId": instance_id(),
                "contentType": {
                    "type": "string",
                    "enum": ["image/jpeg", "image/webp", "video/mp4", "video/quicktime"],
                },
                "byteSize": { "type": "integer", "description": "The file's exact size." },
                "filename": text("The file's name, so it can be recognised later."),
            })
        },
        required: &["instanceId", "contentType", "byteSize", "filename"],
        document: "mutation(
            $instanceId: ID!, $contentType: String!, $byteSize: Int!, $filename: String
        ) {
            createReadinessUpload(input: {
                instanceId: $instanceId, library: true, contentType: $contentType,
                byteSize: $byteSize, filename: $filename
            }) { asset { id } uploadUrl fields { name value } expiresAt }
        }",
    },
    Tool {
        name: "complete_readiness_upload",
        title: "Finish an upload",
        description: "Call after posting the file. Its ID can then go in a step's `mediaIds`.",
        effect: Effect::Update,
        properties: || json!({ "id": text("The asset's ID from `create_readiness_upload`.") }),
        required: &["id"],
        document: "mutation($id: ID!) { completeAssetUpload(id: $id) { id kind ready } }",
    },
    Tool {
        name: "list_readiness_submissions",
        title: "List submitted checks",
        description: "Checks people have submitted, newest first, with who did each, the \
            equipment's call sign, what was wrong and whether it stays online. `nextCursor` is \
            null on the last page.",
        effect: Effect::Read,
        properties: || {
            json!({
                "instanceId": instance_id(),
                "classId": text("Only this type of equipment."),
                "equipmentIdentifier": text("Only this call sign, e.g. \"SES59S\"."),
                "withProblems": { "type": "boolean", "description": "Only those with problems." },
                "first": { "type": "integer", "description": "How many, 1 to 200. Default 50." },
                "after": text("The last page's `nextCursor`."),
            })
        },
        required: &["instanceId"],
        document: "query(
            $instanceId: ID!, $classId: ID, $equipmentIdentifier: String, $withProblems: Boolean,
            $first: Int, $after: String
        ) {
            readinessSubmissions(
                instanceId: $instanceId, classId: $classId,
                equipmentIdentifier: $equipmentIdentifier, withProblems: $withProblems,
                first: $first, after: $after
            ) {
                nextCursor
                submissions {
                    id className checkName equipmentIdentifier personName createdAt
                    problemCount staysOnline problems { stepId description }
                }
            }
        }",
    },
    Tool {
        name: "get_readiness_submission",
        title: "Read a submitted check",
        description: "One submitted check in full: the steps as the person saw them, their \
            answers, and each problem with its photos and videos. Links to those work for about \
            an hour.",
        effect: Effect::Read,
        properties: || json!({ "id": text("The submission's ID.") }),
        required: &["id"],
        document: "query($id: ID!) { readinessSubmission(id: $id) {
            id classId className checkId checkName checkVersion equipmentIdentifier personName
            personEmail createdAt staysOnline problemCount
            answers {
                stepId kind fuelLevel locationText position { latitude longitude accuracy }
                passengers yes
            }
            problems {
                stepId description media { id isVideo fileName imageUrl(variant: DISPLAY) videoUrl }
            }
            steps { id title body question { kind prompt required } }
        } }",
    },
];

const EDIT_STEP: &str = "edit_readiness_step";
const UPLOAD_PAGE: &str = "get_readiness_upload_page";
const CREATE_UPLOAD: &str = "create_readiness_upload";

// ── Argument schemas ─────────────────────────────────────────────────────────

fn text(description: &str) -> Value {
    json!({ "type": "string", "description": description })
}

fn instance_id() -> Value {
    text("The instance's ID, from `whoami`.")
}

fn expected_version() -> Value {
    json!({
        "type": "integer",
        "description": "The version you read. The change is refused if it has moved on since.",
    })
}

fn position() -> Value {
    json!({
        "type": "integer",
        "description": "Orders a type's checks, lowest first. A new check goes last by default.",
    })
}

fn step_properties() -> Value {
    json!({
        "title": text("A short heading, up to 150 characters."),
        "body": text("What to look at or do. Plain text, with line breaks; no Markdown."),
        "mediaIds": {
            "type": "array",
            "items": { "type": "string" },
            "description": "Uploaded photos and videos to show, in order, at most 10.",
        },
        "question": {
            "type": "object",
            "description": "Something the step asks for. Leave out for a step that is only a check.",
            "properties": {
                "kind": {
                    "type": "string",
                    "enum": ["FUEL", "LOCATION", "PASSENGERS", "YES_NO"],
                    "description": "FUEL: the fuel gauge. LOCATION: where the equipment is, typed \
                        or from the phone. PASSENGERS: names of who is on board. YES_NO: needs a \
                        prompt.",
                },
                "prompt": text("The question, if the title doesn't already ask it."),
                "required": { "type": "boolean", "description": "Default true." },
            },
            "required": ["kind"],
        },
        "reportProblem": {
            "type": "boolean",
            "description": "Whether a problem can be reported at this step. Default true.",
        },
    })
}

fn steps() -> Value {
    let mut properties = step_properties();
    properties["id"] =
        text("The step's ID if it is already in the check. Leave out for a new one.");
    json!({
        "type": "array",
        "description": "Every step, in order. People go on to the next when nothing is wrong, so \
            each should be one thing to look at.",
        "items": { "type": "object", "properties": properties, "required": ["title"] },
    })
}

/// The `tools/list` entries.
pub(super) fn catalogue() -> Vec<Value> {
    TOOLS
        .iter()
        .map(|t| {
            json!({
                "name": t.name,
                "title": t.title,
                "description": t.description,
                "inputSchema": {
                    "type": "object",
                    "properties": (t.properties)(),
                    "required": t.required,
                },
                "annotations": {
                    "title": t.title,
                    "readOnlyHint": t.effect == Effect::Read,
                    "destructiveHint": t.effect == Effect::Delete,
                    "idempotentHint": matches!(t.effect, Effect::Read | Effect::Delete),
                    "openWorldHint": false,
                },
            })
        })
        .collect()
}

pub(super) fn find(name: &str) -> Option<&'static Tool> {
    TOOLS.iter().find(|t| t.name == name)
}

// ── Running a tool ───────────────────────────────────────────────────────────

/// The arguments the tool takes, for use as variables. One that is null is left out, which
/// is how the API tells "leave it" from a value.
fn variables(tool: &Tool, args: &Value) -> Result<Map<String, Value>, ToolError> {
    let known = (tool.properties)();
    let given = args.as_object().cloned().unwrap_or_default();
    if let Some(unknown) = given.keys().find(|k| known.get(k.as_str()).is_none()) {
        return Err(vec![format!("Unknown argument \"{unknown}\"")]);
    }
    let given: Map<String, Value> = given.into_iter().filter(|(_, v)| !v.is_null()).collect();
    match tool.required.iter().find(|r| !given.contains_key(**r)) {
        Some(missing) => Err(vec![format!("Missing argument \"{missing}\"")]),
        None => Ok(given),
    }
}

pub(super) async fn call<A>(
    ctx: &ToolCtx<'_, A>,
    tool: &Tool,
    args: &Value,
) -> Result<Value, ToolError>
where
    A: App + HasDb + HasMail + HasStorage + HasSesLoginAssertions + Send + Sync + 'static,
{
    let vars = variables(tool, args)?;
    let mut data = match tool.name {
        EDIT_STEP => edit_step(ctx, vars, args).await?,
        UPLOAD_PAGE => json!({
            "url": format!(
                "{}/app/readiness/media?instance={}",
                web_app_origin(),
                encode(vars["instanceId"].as_str().unwrap_or_default()),
            ),
        }),
        _ => run(ctx, tool.document, Value::Object(vars)).await?,
    };
    finish(&mut data, ctx.api_base);
    add_submission_links(&mut data);
    Ok(data)
}

async fn run<A>(ctx: &ToolCtx<'_, A>, document: &str, vars: Value) -> Result<Value, ToolError>
where
    A: App + HasDb + HasMail + HasStorage + HasSesLoginAssertions + Send + Sync + 'static,
{
    if document.contains("...Check") {
        ctx.graphql(&format!("{document}\n{CHECK_FIELDS}"), vars)
            .await
    } else {
        ctx.graphql(document, vars).await
    }
}

fn encode(part: &str) -> String {
    url::form_urlencoded::byte_serialize(part.as_bytes()).collect()
}

/// A step as it was read, as input to save it again.
fn step_input(step: &Value) -> Value {
    let media: Vec<&Value> = step["media"]
        .as_array()
        .map(|media| media.iter().map(|m| &m["id"]).collect())
        .unwrap_or_default();
    json!({
        "id": step["id"],
        "title": step["title"],
        "body": step["body"],
        "mediaIds": media,
        "question": step["question"],
        "reportProblem": step["reportProblem"],
    })
}

/// Read the check, change the one step and save it, refused if the check has moved on.
async fn edit_step<A>(
    ctx: &ToolCtx<'_, A>,
    mut vars: Map<String, Value>,
    args: &Value,
) -> Result<Value, ToolError>
where
    A: App + HasDb + HasMail + HasStorage + HasSesLoginAssertions + Send + Sync + 'static,
{
    let (id, step_id, version) = (
        vars.remove("id"),
        vars.remove("stepId"),
        vars.remove("expectedVersion"),
    );
    // Null takes the question away, where leaving it out keeps it.
    if args.get("question").is_some_and(Value::is_null) {
        vars.insert("question".to_string(), Value::Null);
    }
    if vars.is_empty() {
        return Err(vec!["Nothing to change".to_string()]);
    }
    let read = "query($id: ID!) { readinessCheck(id: $id) { ...Check } }";
    let current = run(ctx, read, json!({ "id": id })).await?;
    let mut steps: Vec<Value> = current["readinessCheck"]["steps"]
        .as_array()
        .ok_or_else(|| vec!["There is no such check".to_string()])?
        .iter()
        .map(step_input)
        .collect();
    let step = steps
        .iter_mut()
        .find(|s| Some(&s["id"]) == step_id.as_ref())
        .ok_or_else(|| vec!["There is no such step in this check".to_string()])?;
    for (name, value) in vars {
        step[name.as_str()] = value;
    }
    let save = find("update_readiness_check").expect("in TOOLS").document;
    run(
        ctx,
        save,
        json!({ "id": id, "expectedVersion": version, "steps": steps }),
    )
    .await
}

/// Make a result easier to use: whole links instead of the API's relative ones, and a
/// Sydney time beside each time in Unix seconds, which models read badly.
fn finish(value: &mut Value, api_base: &str) {
    match value {
        Value::Array(items) => items.iter_mut().for_each(|v| finish(v, api_base)),
        Value::Object(map) => {
            for name in ["imageUrl", "videoUrl", "uploadUrl"] {
                if let Some(Value::String(link)) = map.get_mut(name)
                    && link.starts_with('/')
                {
                    link.insert_str(0, api_base);
                }
            }
            for name in ["createdAt", "updatedAt", "expiresAt"] {
                let time = map.get(name).and_then(Value::as_i64);
                let local =
                    time.and_then(|t| chrono_tz::Australia::Sydney.timestamp_opt(t, 0).single());
                if let Some(local) = local {
                    map.insert(format!("{name}Sydney"), json!(local.to_rfc3339()));
                }
            }
            map.values_mut().for_each(|v| finish(v, api_base));
        }
        _ => {}
    }
}

/// Give each submission its page on the website.
fn add_submission_links(data: &mut Value) {
    let link = |submission: &mut Value| {
        if let Some(id) = submission.get("id").and_then(Value::as_str) {
            let url = format!("{}/app/readiness/submissions/{id}", web_app_origin());
            submission["url"] = json!(url);
        }
    };
    // `get_mut`, as indexing would add the key to other tools' results.
    if let Some(submission) = data.get_mut("readinessSubmission") {
        link(submission);
    }
    if let Some(Value::Array(list)) = data.pointer_mut("/readinessSubmissions/submissions") {
        list.iter_mut().for_each(link);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn every_tool_is_named_once_and_requires_only_what_it_takes() {
        let mut names: Vec<_> = TOOLS.iter().map(|t| t.name).collect();
        names.sort_unstable();
        names.dedup();
        assert_eq!(names.len(), TOOLS.len());
        for tool in TOOLS {
            let properties = (tool.properties)();
            for required in tool.required {
                assert!(
                    properties.get(required).is_some(),
                    "{}: {required}",
                    tool.name
                );
            }
        }
    }

    /// Every document is valid against the schema, and uses each argument it is given.
    #[tokio::test]
    async fn documents_match_the_schema_and_the_arguments() {
        let app = std::sync::Arc::new(crate::app::new(
            crate::dynamodb::Handler::new("schema_test", true).await,
            crate::server_secret::ServerSecret::new("test-secret"),
            0,
            crate::mockmail::Handler::new(),
            crate::mockstorage::Handler::in_memory(),
            None,
        ));
        let webauthn = std::sync::Arc::new(crate::app::build_webauthn().unwrap());
        let schema = crate::graphql::build_schema(app, webauthn);
        for tool in TOOLS.iter().filter(|t| !t.document.is_empty()) {
            for name in (tool.properties)().as_object().unwrap().keys() {
                assert!(
                    tool.document.contains(&format!("${name}:")),
                    "{} doesn't use {name}",
                    tool.name
                );
            }
            let fragment = if tool.document.contains("...Check") {
                CHECK_FIELDS
            } else {
                ""
            };
            let samples: Map<String, Value> = (tool.properties)()
                .as_object()
                .unwrap()
                .iter()
                .map(|(name, schema)| (name.clone(), sample(schema)))
                .collect();
            let request = async_graphql::Request::new(format!("{}\n{fragment}", tool.document))
                .variables(async_graphql::Variables::from_json(Value::Object(samples)));
            // Validated before anything runs, and then refused, as nobody is signed in.
            for error in schema.execute(request).await.errors {
                assert!(
                    ["Only available in Tally", "Must sign in"]
                        .iter()
                        .any(|refusal| error.message.contains(refusal)),
                    "{}: {}",
                    tool.name,
                    error.message
                );
            }
        }
    }

    /// A value that fits a JSON Schema as the tools use it.
    fn sample(schema: &Value) -> Value {
        if let Some(options) = schema["enum"].as_array() {
            return options[0].clone();
        }
        match schema["type"].as_str().unwrap() {
            "integer" => json!(1),
            "boolean" => json!(true),
            "array" => json!([sample(&schema["items"])]),
            "object" => schema["properties"]
                .as_object()
                .unwrap()
                .iter()
                .map(|(name, schema)| (name.clone(), sample(schema)))
                .collect(),
            _ => json!("x"),
        }
    }

    #[test]
    fn arguments_are_checked_by_name() {
        let tool = find("update_readiness_class").unwrap();
        let ok = variables(
            tool,
            &json!({ "id": "a", "expectedVersion": 2, "name": null }),
        );
        assert_eq!(ok.unwrap().len(), 2);
        assert!(variables(tool, &json!({ "id": "a" })).is_err());
        assert!(
            variables(
                tool,
                &json!({ "id": "a", "expectedVersion": 2, "nmae": "x" })
            )
            .is_err()
        );
    }

    #[test]
    fn results_get_whole_links_and_local_times() {
        let mut data = json!({ "a": [{ "imageUrl": "/media/x", "createdAt": 1_798_761_600 }] });
        finish(&mut data, "https://t.example");
        assert_eq!(data["a"][0]["imageUrl"], "https://t.example/media/x");
        assert_eq!(data["a"][0]["createdAtSydney"], "2027-01-01T11:00:00+11:00");
    }

    #[test]
    fn only_submissions_get_a_page_link() {
        let mut other = json!({ "readinessClasses": [] });
        add_submission_links(&mut other);
        assert_eq!(other, json!({ "readinessClasses": [] }));
        let mut missing = json!({ "readinessSubmission": null });
        add_submission_links(&mut missing);
        assert_eq!(missing, json!({ "readinessSubmission": null }));
        let mut one = json!({ "readinessSubmissions": { "submissions": [{ "id": "s1" }] } });
        add_submission_links(&mut one);
        let url = one["readinessSubmissions"]["submissions"][0]["url"].as_str();
        assert!(url.unwrap().ends_with("/app/readiness/submissions/s1"));
    }

    #[test]
    fn a_step_reads_back_as_input() {
        let step = json!({
            "id": "a", "title": "T", "body": "", "reportProblem": true, "question": null,
            "media": [{ "id": "m1", "isVideo": true }],
        });
        assert_eq!(
            step_input(&step),
            json!({
                "id": "a", "title": "T", "body": "", "reportProblem": true, "question": null,
                "mediaIds": ["m1"],
            })
        );
    }
}
