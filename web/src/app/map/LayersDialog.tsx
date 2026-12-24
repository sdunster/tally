import { graphql, useRelayEnvironment } from "react-relay";

import { mutate } from "../../lib/mutate";
import NamesDialog, { type Named } from "../NamesDialog";
import type { LayersDialogCreateMutation } from "./__generated__/LayersDialogCreateMutation.graphql";
import type { LayersDialogDeleteMutation } from "./__generated__/LayersDialogDeleteMutation.graphql";
import type { LayersDialogRenameMutation } from "./__generated__/LayersDialogRenameMutation.graphql";
import { listOnMap, unlistFromMap } from "./listing";

/** Add, rename and delete the unit's map layers. */
export default function LayersDialog({
  unitId,
  layers,
  onChanged,
  onClose,
}: {
  unitId: string;
  layers: readonly Named[];
  onChanged: () => void;
  onClose: () => void;
}) {
  const environment = useRelayEnvironment();

  const add = (name: string) =>
    mutate<LayersDialogCreateMutation>(
      environment,
      graphql`
        mutation LayersDialogCreateMutation($unitId: ID!, $name: String!) {
          createMapLayer(locationId: $unitId, name: $name) {
            # Read by the page, once it is in the unit's layers.
            # eslint-disable-next-line relay/unused-fields
            id
            # eslint-disable-next-line relay/unused-fields
            name
          }
        }
      `,
      { unitId, name },
      {
        updater: (store) =>
          listOnMap(
            store,
            unitId,
            "mapLayers",
            store.getRootField("createMapLayer"),
          ),
      },
    );

  const rename = (id: string, name: string) =>
    mutate<LayersDialogRenameMutation>(
      environment,
      graphql`
        mutation LayersDialogRenameMutation($id: ID!, $name: String!) {
          renameMapLayer(id: $id, name: $name) {
            # As above.
            # eslint-disable-next-line relay/unused-fields
            name
          }
        }
      `,
      { id, name },
    );

  const remove = (id: string) =>
    mutate<LayersDialogDeleteMutation>(
      environment,
      graphql`
        mutation LayersDialogDeleteMutation($id: ID!) {
          deleteMapLayer(id: $id)
        }
      `,
      { id },
      { updater: (store) => unlistFromMap(store, unitId, "mapLayers", id) },
    );

  return (
    <NamesDialog
      title="Map layers"
      noun="layer"
      hint="Layers group the unit’s pins, for example hazards or resources. Every pin also shows under All pins."
      placeholder="New layer, e.g. Hazards"
      question="Its pins stay on the unit’s map."
      items={layers}
      onAdd={add}
      onRename={rename}
      onDelete={remove}
      onChanged={onChanged}
      onClose={onClose}
    />
  );
}
