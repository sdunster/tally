import { usePalette } from '@/theme/useTheme';

type Props = { value: string; onChange: (day: string) => void; label: string };

// The web preview has no native picker, so use the browser's date input.
export function DateField({ value, onChange, label }: Props) {
  const c = usePalette();
  return (
    <input
      type="date"
      aria-label={label}
      value={value}
      onChange={(e) => e.target.value && onChange(e.target.value)}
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
