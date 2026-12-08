// A small animated spinner instead of bare "Loading..." text — used
// anywhere a page is waiting on its first fetch (owner-token resolution,
// jam detail, etc.) before it has anything real to show.
export default function PageLoading({ label = "Loading..." }: { label?: string }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-3 text-zinc-500">
      <div className="h-8 w-8 animate-spin rounded-full border-2 border-zinc-700 border-t-amber-500" />
      <p className="text-sm">{label}</p>
    </div>
  );
}
