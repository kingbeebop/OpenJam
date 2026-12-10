"use client";

import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { Round, Musician } from "@/lib/types";
import SlotPicker from "./SlotPicker";
import { properCase } from "@/lib/textCase";
import { instrumentLabel } from "@/lib/lineup";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";

const STATUS_CARD_STYLES: Record<Round["status"], string> = {
  current: "border-primary/70 bg-primary/15",
  upcoming: "",
  played: "opacity-70",
};

const STATUS_BADGE_VARIANT: Record<Round["status"], "default" | "secondary" | "outline"> = {
  current: "default",
  upcoming: "outline",
  played: "secondary",
};

function RoundRow({
  slug,
  ownerToken,
  round,
  musicians,
  editable,
  isNext,
  onUpdated,
}: {
  slug: string;
  ownerToken: string;
  round: Round;
  musicians: Musician[];
  editable: boolean;
  isNext: boolean;
  onUpdated: (round: Round) => void;
}) {
  return (
    <Card className={`${STATUS_CARD_STYLES[round.status]} ${isNext ? "ring-1 ring-primary" : ""}`}>
      <CardContent>
        <div className="flex items-center gap-2">
          <span className="font-semibold">Round {round.roundNumber}</span>
          <Badge variant={STATUS_BADGE_VARIANT[round.status]} className="capitalize">
            {round.status}
          </Badge>
          {isNext && <span className="text-xs font-semibold text-primary">Next up — editable</span>}
        </div>
        <div className="mt-3 space-y-1.5">
          {round.slots.map((slot) =>
            editable ? (
              <SlotPicker
                key={slot.id}
                slug={slug}
                ownerToken={ownerToken}
                roundId={round.id}
                slot={slot}
                musicians={musicians}
                onUpdated={onUpdated}
              />
            ) : (
              <div key={slot.id} className="flex items-center gap-2 text-sm">
                <span className="w-24 shrink-0 text-xs font-medium tracking-wide text-muted-foreground uppercase">
                  {instrumentLabel(slot.instrument)}
                </span>
                <span className="text-foreground/80">{slot.musicianName ? properCase(slot.musicianName) : "—"}</span>
              </div>
            )
          )}
        </div>
      </CardContent>
    </Card>
  );
}

// The whole generated/manual schedule as a list, in round order. Current
// and upcoming rounds are editable in place — including whichever one's
// "next," so the operator can fix a no-show before it goes live without
// any separate "announce" step. Played rounds collapse into history.
export default function LineupSchedule({
  slug,
  ownerToken,
  rounds,
  musicians,
  nextRoundId,
  onUpdated,
}: {
  slug: string;
  ownerToken: string;
  rounds: Round[];
  musicians: Musician[];
  nextRoundId: string | null;
  onUpdated: (round: Round) => void;
}) {
  const [historyOpen, setHistoryOpen] = useState(false);
  const current = rounds.filter((r) => r.status === "current");
  const upcoming = rounds.filter((r) => r.status === "upcoming").sort((a, b) => a.roundNumber - b.roundNumber);
  const played = rounds
    .filter((r) => r.status === "played")
    .slice()
    .reverse();

  return (
    <Card>
      <CardContent>
        <h2 className="text-lg font-semibold">Lineup schedule</h2>
        <div className="mt-4 space-y-3">
          {current.map((round) => (
            <RoundRow
              key={round.id}
              slug={slug}
              ownerToken={ownerToken}
              round={round}
              musicians={musicians}
              editable
              isNext={round.id === nextRoundId}
              onUpdated={onUpdated}
            />
          ))}
          {upcoming.map((round) => (
            <RoundRow
              key={round.id}
              slug={slug}
              ownerToken={ownerToken}
              round={round}
              musicians={musicians}
              editable
              isNext={round.id === nextRoundId}
              onUpdated={onUpdated}
            />
          ))}
          {current.length === 0 && upcoming.length === 0 && (
            <p className="text-sm text-muted-foreground">Every round has been played — the jam is done!</p>
          )}
        </div>

        {played.length > 0 && (
          <Collapsible open={historyOpen} onOpenChange={setHistoryOpen} className="mt-5">
            <CollapsibleTrigger className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
              <ChevronDown className={`size-4 transition-transform ${historyOpen ? "rotate-180" : ""}`} />
              History ({played.length} played)
            </CollapsibleTrigger>
            <CollapsibleContent className="mt-3 space-y-3">
              {played.map((round) => (
                <RoundRow
                  key={round.id}
                  slug={slug}
                  ownerToken={ownerToken}
                  round={round}
                  musicians={musicians}
                  editable={false}
                  isNext={false}
                  onUpdated={onUpdated}
                />
              ))}
            </CollapsibleContent>
          </Collapsible>
        )}
      </CardContent>
    </Card>
  );
}
