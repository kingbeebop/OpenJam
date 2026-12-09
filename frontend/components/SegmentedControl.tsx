"use client";

export interface SegmentedOption<T extends string> {
  value: T;
  label: React.ReactNode;
}

// An iOS-style segmented control: a sliding pill behind equal-width
// options, animated with a transform instead of swapping each option's
// own background instantly. Used in place of a stacked RadioGroup
// wherever the choice itself is the whole point (auto-assign vs.
// manual, how a jam should stop) rather than one of many form fields.
export default function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  className = "",
}: {
  options: SegmentedOption<T>[];
  value: T;
  onChange: (value: T) => void;
  className?: string;
}) {
  const index = Math.max(0, options.findIndex((o) => o.value === value));
  const n = options.length;

  return (
    <div className={`rounded-lg bg-muted p-1 ${className}`}>
      <div className="relative flex">
        <div
          aria-hidden="true"
          className="absolute inset-y-0 rounded-md bg-background shadow-sm transition-transform duration-300 ease-out"
          style={{ width: `${100 / n}%`, transform: `translateX(${index * 100}%)` }}
        />
        {options.map((opt) => (
          <button
            key={opt.value}
            type="button"
            onClick={() => onChange(opt.value)}
            aria-pressed={value === opt.value}
            className={`relative z-10 flex-1 rounded-md px-3 py-1.5 text-center text-sm font-medium transition-colors ${
              value === opt.value ? "text-foreground" : "text-muted-foreground hover:text-foreground"
            }`}
          >
            {opt.label}
          </button>
        ))}
      </div>
    </div>
  );
}
