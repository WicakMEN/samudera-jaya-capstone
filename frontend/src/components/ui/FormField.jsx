import { useId } from "react";

const BASE =
  "w-full min-h-[42px] px-3.5 py-2.5 text-sm rounded-xl border bg-white text-[#171717] shadow-fd-sm placeholder:text-[#737373] focus:outline-none disabled:bg-[#FAFAFA] disabled:opacity-60";
const OK = "border-[#E5E5E5] hover:border-[#A3A3A3] focus:border-[#DC2626] focus:shadow-fd-focus";
const BAD = "border-[#EF4444] bg-[#FEF2F2] shadow-none";

export default function FormField({
  label,
  error,
  helper,
  as = "input",
  suffix,
  className = "",
  children,
  ...props
}) {
  const id = useId();
  const describedBy = error ? `${id}-err` : helper ? `${id}-help` : undefined;
  const cls = `${BASE} ${error ? BAD : OK} ${suffix ? "pr-14" : ""}`;

  let control;
  if (as === "textarea") {
    control = <textarea id={id} aria-invalid={Boolean(error)} aria-describedby={describedBy} className={cls} {...props} />;
  } else if (as === "select") {
    control = (
      <select id={id} aria-invalid={Boolean(error)} aria-describedby={describedBy} className={cls} {...props}>
        {children}
      </select>
    );
  } else {
    control = <input id={id} aria-invalid={Boolean(error)} aria-describedby={describedBy} className={cls} {...props} />;
  }

  return (
    <div className={className}>
      {label && (
        <label htmlFor={id} className="block text-sm font-medium text-[#171717] mb-1">
          {label}
        </label>
      )}
      <div className="relative">
        {control}
        {suffix && (
          <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-xs text-[#525252] pointer-events-none">
            {suffix}
          </span>
        )}
      </div>
      {error ? (
        <p id={`${id}-err`} role="alert" className="mt-1 text-xs text-[#B91C1C]">
          {error}
        </p>
      ) : helper ? (
        <p id={`${id}-help`} className="mt-1 text-xs text-[#525252]">
          {helper}
        </p>
      ) : null}
    </div>
  );
}
