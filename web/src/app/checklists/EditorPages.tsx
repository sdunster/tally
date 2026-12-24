import type { ReactNode } from "react";
import { graphql } from "react-relay";
import { Link, useParams } from "react-router";

import { useRetryableLazyLoadQuery } from "../../components/useRetryableLazyLoadQuery";
import UnitPage from "../documents/UnitPage";
import type { EditorPagesChecklistQuery } from "./__generated__/EditorPagesChecklistQuery.graphql";
import Editor from "./Editor";
import Gone from "./Gone";

export function NewChecklistPage() {
  return (
    <UnitPage>
      {(unit) => (
        <Page unitId={unit.id} title="New checklist">
          <Editor unitId={unit.id} checklist={null} />
        </Page>
      )}
    </UnitPage>
  );
}

export function EditChecklistPage() {
  const { checklistId = "" } = useParams();
  return (
    <UnitPage>
      {(unit) => (
        <EditChecklist key={checklistId} id={checklistId} unitId={unit.id} />
      )}
    </UnitPage>
  );
}

function EditChecklist({ id, unitId }: { id: string; unitId: string }) {
  const { checklist } = useRetryableLazyLoadQuery<EditorPagesChecklistQuery>(
    graphql`
      query EditorPagesChecklistQuery($id: ID!) @throwOnFieldError {
        checklist(id: $id) {
          locationId
          name
          description
          items
          version
        }
      }
    `,
    { id },
    // An edit made to an old version would clash with the newer one.
    { fetchPolicy: "network-only" },
  );
  if (checklist?.locationId !== unitId)
    return <Gone unitId={unitId} what="checklist" />;
  const { name, description, items, version } = checklist;
  return (
    <Page unitId={unitId} title="Edit checklist">
      <Editor
        unitId={unitId}
        checklist={{
          id,
          saved: { name, description: description ?? "", items, version },
        }}
      />
    </Page>
  );
}

function Page({
  unitId,
  title,
  children,
}: {
  unitId: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <div className="mx-auto max-w-3xl">
      <nav className="mb-2 text-sm">
        <Link
          to={`/app/u/${unitId}/checklists`}
          className="text-ink-muted no-underline hover:underline"
        >
          Checklists
        </Link>
      </nav>
      <h1 className="m-0 mb-4 font-title text-3xl text-navy">{title}</h1>
      {children}
    </div>
  );
}
