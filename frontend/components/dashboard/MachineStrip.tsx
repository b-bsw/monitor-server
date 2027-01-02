import type { ReactNode } from "react";

export function MachineStrip({
  children,
  fields,
}: {
  children: ReactNode;
  fields?: { label: string; value: string; truncate?: boolean }[];
}) {
  return (
    <div className="h-full flex flex-col justify-between compact:@min-[58rem]:grid compact:@min-[58rem]:grid-cols-[minmax(0,auto)_minmax(0,1fr)] compact:@min-[58rem]:gap-6 compact:@min-[58rem]:items-center">
      <div className="min-w-0 max-w-full compact:@min-[58rem]:max-w-52">
        {children}
      </div>
      {!!fields?.length && (
        <div className="mt-3 space-y-1.5 border-t border-white/[0.06] pt-3 compact:@min-[58rem]:grid compact:@min-[58rem]:grid-cols-[1fr_1fr_1.4fr_1.75fr_1.2fr] compact:@min-[58rem]:gap-4 compact:@min-[58rem]:mt-0 compact:@min-[58rem]:space-y-0 compact:@min-[58rem]:border-0 compact:@min-[58rem]:pt-0">
          {fields.map((field) => (
            <Row key={field.label} {...field} />
          ))}
        </div>
      )}
    </div>
  );
}

function Row({
  label,
  value,
  truncate,
}: {
  label: string;
  value: string;
  truncate?: boolean;
}) {
  return (
    <div className="flex items-baseline justify-between gap-2 compact:@min-[58rem]:grid compact:@min-[58rem]:min-w-0 compact:@min-[58rem]:grid-cols-1 compact:@min-[58rem]:gap-1 compact:@min-[58rem]:border-l compact:@min-[58rem]:pl-4">
      <span className="text-xs text-zinc-400 shrink-0">{label}</span>
      <span
        dir="auto"
        title={value}
        className={`text-xs text-foreground text-right compact:@min-[58rem]:text-left compact:@min-[58rem]:text-sm compact:@min-[58rem]:text-foreground min-w-0 wrap-anywhere ${truncate ? "truncate" : ""}`}
      >
        {value || "—"}
      </span>
    </div>
  );
}
