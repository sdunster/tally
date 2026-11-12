# The screens captured for the marketing website (web/src/landing/), shared by
# app-store-screenshots.sh and play-store-screenshots.sh so both platforms capture the
# same set with --website. Sourced, not run.
#
# name|route. Apps in the mock member's tab bar (Contacts, Map, Equipment and Tasks) open in
# their own tab, so it's the one highlighted; the rest, Sign in among them, open on top of
# More. The names are the files web/scripts/import-screenshots.sh looks for.
# shellcheck disable=SC2034
WEBSITE_SCREENS=(
  "tasks|/(tabs)/(tasks)/tasks"
  "equipment|/(tabs)/(equipment)/equipment"
  "reservations|/(tabs)/(more)/reservations"
  "calendar|/(tabs)/(more)/calendar"
  "agendas|/(tabs)/(more)/agendas"
  "oncall|/(tabs)/(more)/oncall"
  "map|/(tabs)/(map)/map"
  "locate|/(tabs)/(more)/locate"
  "notes|/(tabs)/(more)/notes"
  "photos|/(tabs)/(more)/photos"
  "contacts|/(tabs)/(contacts)/contacts"
  "more|/(tabs)/(more)/more"
  "signin|/(tabs)/(more)/signin"
  "units|/(tabs)/(more)/units"
  "wifi|/(tabs)/(more)/wifi"
)
