import QRCode from "qrcode";
import { useState } from "react";
import { graphql } from "react-relay";
import { useSearchParams } from "react-router";

import { Button } from "../../components/ui/Button";
import { Muted } from "../../components/ui/Muted";
import TextInput from "../../components/ui/TextInput";
import { useRetryableLazyLoadQuery } from "../../components/useRetryableLazyLoadQuery";
import type { QrCodesPageQuery } from "./__generated__/QrCodesPageQuery.graphql";
import QrCode from "./QrCode";
import { selectClass } from "./styles";
import { useInstanceId } from "./useInstance";
import { checkLink } from "./words";

/** A label to stick on a vehicle: scanning it opens that vehicle's checks in the app. */
export default function QrCodesPage() {
  const instanceId = useInstanceId();
  const [params, setParams] = useSearchParams();
  const [identifier, setIdentifier] = useState("");
  const { readinessClasses } = useRetryableLazyLoadQuery<QrCodesPageQuery>(
    graphql`
      query QrCodesPageQuery($instanceId: ID!) @throwOnFieldError {
        readinessClasses(instanceId: $instanceId) {
          id
          name
        }
      }
    `,
    { instanceId },
  );
  const chosen =
    readinessClasses.find((c) => c.id === params.get("class")) ??
    readinessClasses.at(0);
  if (!chosen) return <p>Add a type of equipment first.</p>;

  const callSign = identifier.trim();
  const link = checkLink(chosen.id, callSign);

  async function download() {
    const url = await QRCode.toDataURL(link, {
      errorCorrectionLevel: "M",
      margin: 4,
      width: 1200,
    });
    const a = document.createElement("a");
    a.href = url;
    a.download = `${callSign || chosen?.name || "readiness"} QR code.png`;
    a.click();
  }

  return (
    <div className="flex flex-wrap items-start gap-8">
      <div className="flex max-w-sm flex-1 basis-72 flex-col gap-4 print:hidden">
        <label className="flex flex-col gap-1">
          Type of equipment
          <select
            className={selectClass}
            value={chosen.id}
            onChange={(e) => {
              const next = new URLSearchParams(params);
              next.set("class", e.target.value);
              setParams(next, { replace: true });
            }}
          >
            {readinessClasses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1">
          Call sign
          <TextInput
            value={identifier}
            maxLength={50}
            placeholder="SES59S"
            onChange={(e) => setIdentifier(e.target.value)}
          />
        </label>
        {!callSign && (
          <Muted className="m-0 text-sm">
            Without a call sign, people have to type it each time.
          </Muted>
        )}
        <div className="flex flex-wrap gap-3">
          <Button onClick={() => window.print()}>Print</Button>
          <Button variant="secondary" onClick={() => void download()}>
            Download image
          </Button>
        </div>
        <Muted className="m-0 text-sm break-all">{link}</Muted>
      </div>
      <div className="w-80 rounded-2xl border-2 border-black bg-white p-4 text-center text-black print:w-[9cm]">
        <p className="m-0 font-title text-3xl font-bold">
          {callSign || chosen.name}
        </p>
        {callSign && <p className="m-0 text-lg">{chosen.name}</p>}
        <QrCode value={link} className="my-2 w-full" />
        <p className="m-0 text-lg font-semibold">
          Scan to do a readiness check
        </p>
        <p className="m-0 text-sm">Needs the Tally app</p>
      </div>
    </div>
  );
}
