/**
 * A small one-of-several choice: a segmented control on wide screens, stacked cards on phones.
 * Used for the bubble above the chat button (Off · Simple bubble · Chat messages).
 */
export interface ChoiceOption<T extends string> {
  value: T;
  label: string;
  /** One plain line shown under the control while this option is chosen. */
  help: string;
}

export function ChoiceCards<T extends string>({ value, options, onChange, label, testId }: {
  value: T;
  options: ChoiceOption<T>[];
  onChange: (value: T) => void;
  label: string;
  testId?: string;
}) {
  const chosen = options.find((o) => o.value === value);
  return (
    <div className="space-y-2" data-testid={testId}>
      <div role="radiogroup" aria-label={label} className="grid gap-1 rounded-xl bg-gray-100 p-1 sm:grid-cols-3">
        {options.map((o) => {
          const active = o.value === value;
          return (
            <button
              key={o.value}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => onChange(o.value)}
              data-testid={testId ? `${testId}-${o.value}` : undefined}
              className={`rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                active ? "bg-white text-purple-700 shadow-sm ring-1 ring-black/[0.06]" : "text-gray-600 hover:text-gray-900"
              }`}
            >
              {o.label}
            </button>
          );
        })}
      </div>
      {chosen && <p className="text-[13px] text-gray-500">{chosen.help}</p>}
    </div>
  );
}
