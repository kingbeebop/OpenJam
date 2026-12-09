import { JamStatus } from "@/lib/types";
import { Badge } from "@/components/ui/badge";

const COPY: Record<JamStatus, string> = {
  registration: "Registration open",
  active: "Jam in progress",
};

const DOT: Record<JamStatus, string> = {
  registration: "bg-sky-400",
  active: "bg-emerald-400",
};

// A small colored-dot pill instead of plain text — scans faster than a
// sentence buried under the jam's name, and the pulse on "active"
// reads as "live" without needing a whole separate animation system.
export default function StatusBadge({ status }: { status: JamStatus }) {
  return (
    <Badge variant="outline" className="gap-1.5 py-1 text-xs">
      <span className={`relative flex h-2 w-2 ${DOT[status]} rounded-full`}>
        {status === "active" && (
          <span className={`absolute inset-0 animate-ping rounded-full ${DOT[status]} opacity-75`} />
        )}
      </span>
      {COPY[status]}
    </Badge>
  );
}
