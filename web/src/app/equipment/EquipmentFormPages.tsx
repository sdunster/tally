import { useState } from "react";
import { graphql, useRelayEnvironment } from "react-relay";
import { Link, useNavigate, useParams } from "react-router";

import { useRetryableLazyLoadQuery } from "../../components/useRetryableLazyLoadQuery";
import { mutate } from "../../lib/mutate";
import { errorText } from "../../lib/relayErrors";
import Problem from "../documents/Problem";
import UnitPage from "../documents/UnitPage";
import DeleteButton from "../tasks/DeleteButton";
import type { EquipmentFormPagesDeleteMutation } from "./__generated__/EquipmentFormPagesDeleteMutation.graphql";
import type { EquipmentFormPagesQuery } from "./__generated__/EquipmentFormPagesQuery.graphql";
import EquipmentForm from "./EquipmentForm";
import { needsFixing } from "./kinds";
import { unlistEquipment } from "./listing";
import NotHere from "./NotHere";

export function NewEquipmentPage() {
  const navigate = useNavigate();
  return (
    <UnitPage>
      {(unit) => {
        const base = `/app/u/${unit.id}/equipment`;
        return (
          <div className="mx-auto max-w-3xl">
            <nav className="mb-2 text-sm">
              <Link
                to={base}
                className="text-ink-muted no-underline hover:underline"
              >
                Equipment
              </Link>
            </nav>
            <h1 className="m-0 mb-6 font-title text-3xl text-navy">
              Add equipment
            </h1>
            <EquipmentForm
              key={unit.id}
              equipment={null}
              unitId={unit.id}
              cancelTo={base}
              onSaved={(id, entry) =>
                void navigate(`${base}/${id}`, {
                  replace: true,
                  // Its page then offers a task to fix it.
                  state:
                    entry && needsFixing(entry.status)
                      ? { fault: entry }
                      : null,
                })
              }
            />
          </div>
        );
      }}
    </UnitPage>
  );
}

export function EditEquipmentPage() {
  const { equipmentId = "" } = useParams();
  return (
    <UnitPage>
      {(unit) => <Edit key={equipmentId} id={equipmentId} unitId={unit.id} />}
    </UnitPage>
  );
}

function Edit({ id, unitId }: { id: string; unitId: string }) {
  const environment = useRelayEnvironment();
  const navigate = useNavigate();
  const [reads, setReads] = useState(0);
  const [problem, setProblem] = useState<string | null>(null);
  const { equipment } = useRetryableLazyLoadQuery<EquipmentFormPagesQuery>(
    graphql`
      query EquipmentFormPagesQuery($id: ID!) @throwOnFieldError {
        equipment(id: $id) {
          name
          locationId
          ...EquipmentForm_equipment
        }
      }
    `,
    { id },
    { fetchPolicy: "network-only", fetchKey: reads },
  );
  if (equipment?.locationId !== unitId) return <NotHere unitId={unitId} />;
  const base = `/app/u/${unitId}/equipment`;

  const remove = async () => {
    setProblem(null);
    try {
      await mutate<EquipmentFormPagesDeleteMutation>(
        environment,
        graphql`
          mutation EquipmentFormPagesDeleteMutation($id: ID!) {
            deleteEquipment(id: $id)
          }
        `,
        { id },
        { updater: (store) => unlistEquipment(store, unitId, id) },
      );
      void navigate(base, { replace: true });
    } catch (error) {
      setProblem(errorText(error));
    }
  };

  return (
    <div className="mx-auto max-w-3xl">
      <nav className="mb-2 text-sm text-ink-muted">
        <Link to={base} className="text-ink-muted no-underline hover:underline">
          Equipment
        </Link>
        {" / "}
        <Link
          to={`${base}/${id}`}
          className="text-ink-muted no-underline hover:underline"
        >
          {equipment.name}
        </Link>
      </nav>
      <h1 className="m-0 mb-6 font-title text-3xl text-navy">Edit equipment</h1>
      <EquipmentForm
        key={reads}
        equipment={equipment}
        unitId={unitId}
        cancelTo={`${base}/${id}`}
        onReload={() => setReads((n) => n + 1)}
        onSaved={() => void navigate(`${base}/${id}`, { replace: true })}
      />
      <footer className="mt-8 border-t border-line-faint pt-3">
        <DeleteButton
          name={equipment.name}
          question="It goes for everyone at the unit, along with its log."
          onDelete={remove}
        />
        <Problem text={problem} />
      </footer>
    </div>
  );
}
