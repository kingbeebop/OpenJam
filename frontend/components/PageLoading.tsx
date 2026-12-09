import { Spinner } from "@/components/ui/spinner";

// Used anywhere a page is waiting on its first fetch (owner-token
// resolution, jam detail, etc.) before it has anything real to show.
export default function PageLoading({ label = "Loading..." }: { label?: string }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-3 text-muted-foreground">
      <Spinner className="size-8 text-primary" />
      <p className="text-sm">{label}</p>
    </div>
  );
}
