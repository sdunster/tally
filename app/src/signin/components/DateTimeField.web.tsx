import { usePalette } from '@/theme/useTheme';

type Props = { value: Date; onChange: (value: Date) => void; label: string };

function pad(n: number) {
  return String(n).padStart(2, '0');
}

// `YYYY-MM-DDTHH:mm`, the local time the browser's datetime-local input uses.
function toInput(d: Date) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

// The web preview has no native picker, so use the browser's date and time input.
export function DateTimeField({ value, onChange, label }: Props) {
  const c = usePalette();
  return (
    <input
      type="datetime-local"
      aria-label={label}
      value={toInput(value)}
      onChange={(e) => {
        const picked = new Date(e.target.value);
        if (e.target.value && !Number.isNaN(picked.getTime())) onChange(picked);
      }}
      style={{
        font: 'inherit',
        fontSize: 16,
        color: c.text,
        background: c.surfaceAlt,
        border: 'none',
        borderRadius: 8,
        padding: '6px 10px',
        colorScheme: 'light dark',
      }}
    />
  );
}
