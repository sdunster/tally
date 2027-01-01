import QRCode from "qrcode";

/** The quiet zone scanners need around the code, in modules. */
const MARGIN = 4;

/** Always dark on white, so it scans in dark mode too. */
export default function QrCode({
  value,
  className,
}: {
  value: string;
  className?: string;
}) {
  const { modules } = QRCode.create(value, { errorCorrectionLevel: "M" });
  let path = "";
  for (let row = 0; row < modules.size; row++)
    for (let col = 0; col < modules.size; col++)
      if (modules.get(row, col))
        path += `M${col + MARGIN} ${row + MARGIN}h1v1h-1z`;
  const count = modules.size + MARGIN * 2;
  return (
    <svg
      viewBox={`0 0 ${count} ${count}`}
      shapeRendering="crispEdges"
      role="img"
      aria-label="QR code"
      className={className}
    >
      <rect width={count} height={count} fill="#fff" />
      <path d={path} fill="#000" />
    </svg>
  );
}
