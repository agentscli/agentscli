import './choice-row.css';

export default function ChoiceRow<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: { id: T; label: string }[];
  value: T;
  onChange: (id: T) => void;
}) {
  return (
    <div className="ac-row" role="group" aria-label={label}>
      <span className="ac-row-label">{label}</span>
      <div className="ac-row-options">
        {options.map((o) => (
          <button
            key={o.id}
            type="button"
            className="ac-choice"
            aria-pressed={value === o.id}
            onClick={() => onChange(o.id)}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}
