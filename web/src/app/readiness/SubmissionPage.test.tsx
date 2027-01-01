import { act, render, screen } from "@testing-library/react";
import { Suspense } from "react";
import { RelayEnvironmentProvider } from "react-relay";
import { MemoryRouter, Route, Routes } from "react-router";
import { describe, expect, it, vi } from "vitest";

import { createMemberEnvironment } from "../../lib/environments";
import { fetchGraphQL } from "../../lib/graphql";
import CheckPage from "./CheckPage";
import SubmissionPage from "./SubmissionPage";

vi.mock("../../lib/graphql", () => ({ fetchGraphQL: vi.fn() }));
vi.mock("./useInstance", () => ({ useInstance: () => ({ search: "" }) }));

const step = (title: string) => ({
  __typename: "ReadinessStep",
  id: "tyres",
  title,
  body: "",
  reportProblem: true,
  question: null,
  media: [],
});

const answers: Record<string, unknown> = {
  CheckPageQuery: {
    readinessCheck: {
      __typename: "ReadinessCheck",
      id: "c",
      name: "Pre-start",
      description: "",
      version: 2,
      steps: [step("New words")],
    },
  },
  SubmissionPageQuery: {
    readinessSubmission: {
      __typename: "ReadinessSubmission",
      id: "s",
      instanceId: "i",
      className: "HCV Gen 2",
      checkName: "Pre-start",
      checkVersion: 1,
      equipmentIdentifier: "SES59S",
      personName: "Sam Lee",
      personEmail: "sam@example.com",
      createdAt: 1,
      staysOnline: false,
      answers: [],
      problems: [{ stepId: "tyres", description: "Flat", media: [] }],
      steps: [step("Old words")],
    },
  },
};

describe("SubmissionPage", () => {
  it("keeps the words people saw, whatever the check says now", async () => {
    vi.mocked(fetchGraphQL).mockImplementation((request) =>
      Promise.resolve({ data: answers[request.name] } as never),
    );
    const environment = createMemberEnvironment(() => {});
    await act(async () => {
      render(
        <RelayEnvironmentProvider environment={environment}>
          <MemoryRouter initialEntries={["/c/s"]}>
            <Suspense>
              <Routes>
                <Route
                  path="/:checkId/:submissionId"
                  element={
                    <>
                      <SubmissionPage />
                      <CheckPage />
                    </>
                  }
                />
              </Routes>
            </Suspense>
          </MemoryRouter>
        </RelayEnvironmentProvider>,
      );
    });
    expect(screen.getByText("1. New words")).toBeInTheDocument();
    expect(screen.getByText("1. Old words")).toBeInTheDocument();
    expect(screen.getByText("They said it can't stay online.")).toBeVisible();
  });
});
