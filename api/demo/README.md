# Demo instance

Northvale Emergency Volunteers (instance `demo`): a made-up organisation with three
units around Kiama, for App Store review and for showing Tally to people. Nothing here is
real. Phone numbers are from ACMA's ranges for fiction (`0491 570 xxx`, `(02) 5550 xxxx`)
and member emails use the reserved `.example` domain, so nothing can reach anyone.

`demo.json` is everything; `notes/` holds the note texts and `photos/` the images it names.
Times are relative to when the seed runs (`today-3d+19h`, `monday+1w+5d`; see
`resolve_relative_time` in `src/local_dev.rs`).

```sh
aws sso login --profile tally
make seed-demo   # tally_prod and its asset bucket, as `make dev` uses
```

To try a change first, run it against DynamoDB Local with `--local-storage <dir>` and
`DB_PREFIX=tally_local` (tables from `local-tables`), then point `poem-local
--dev-auth-user appreview@tally.sdunster.com` at the same database and storage
(`MOCK_STORAGE_DIR`).

Each run makes the three units afresh and empties the ones the run before made (members,
join requests and invites removed), so the demo always starts clean and its dates stay
current. Users are kept and matched by email. Photos in a unit's stream show for 30 days,
so **rerun before each App Store submission**.

The review account is `appreview@tally.sdunster.com`, an Admin of all three units. It signs
in with the fixed code in `TALLY_REVIEW_SIGN_IN` (`tally_review_sign_in` in
`infra/terraform.tfvars`); the code is never emailed, and each sign-in is reported to
`TALLY_REVIEW_NOTIFY_TO`.

## Photo sources

All public domain (US Government works) or CC0, from Wikimedia Commons:

| File | Source |
|---|---|
| `boat-training.jpg` | [Ohio Task Force 1 conducts training at MUTC](https://commons.wikimedia.org/wiki/File:Ohio_Task_Force_1_conducts_training_at_MUTC_140803-A-PU919-021.jpg) (public domain) |
| `sandbagging.jpg` | [FEMA 35986, sandbags and volunteers](https://commons.wikimedia.org/wiki/File:FEMA_-_35986_-_Sandbags_and_volunteers_working_in_Missouri.jpg) (public domain) |
| `night-sandbagging.jpg` | [FEMA 36045, volunteers sandbagging at night](https://commons.wikimedia.org/wiki/File:FEMA_-_36045_-_Volunteers_working_at_night_sandbagging_in_Missouri.jpg) (public domain) |
| `sandbag-wall.jpg` | [FEMA, Waterloo sandbags](https://commons.wikimedia.org/wiki/File:WaterlooAISandbagsJune2008FEMABig.jpg) (public domain) |
| `tarp-roof.jpg` | [FEMA 38076, a blue tarp on a home](https://commons.wikimedia.org/wiki/File:FEMA_-_38076_-_A_Blue_Tarp_installed_on_a_home_in_Terrebone_Parrish,_LA.jpg) (public domain) |
| `blue-tarps.jpg` | [FEMA 38118, blue tarps](https://commons.wikimedia.org/wiki/File:FEMA_-_38118_-_Blue_tarps_installed_in_Louisiana.jpg) (public domain) |
| `tree-on-house.jpg` | [FEMA 40050, house damaged by a tree](https://commons.wikimedia.org/wiki/File:FEMA_-_40050_-_House_damaged_by_a_tree_in_Kentucky.jpg) (public domain) |
| `road-under-water.jpg` | [Road to Boyers Chute NWR under water](https://commons.wikimedia.org/wiki/File:Road_to_Boyers_Chute_NWR_under_water_6.19.2011.jpg) (CC0) |
| `generator.jpg` | [Engine-generator on wheels](https://commons.wikimedia.org/wiki/File:Engine-generator_(medium_size,_on_wheels).jpg) (CC0) |
| `chainsaw.jpg` | [Alpina A-90 chainsaw](https://commons.wikimedia.org/wiki/File:Alpina_A-90_chainsaw,_left.jpg) (CC0) |
