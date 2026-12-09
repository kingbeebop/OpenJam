"use client";

import { useState } from "react";
import { Pencil, Trash2 } from "lucide-react";
import { deleteMusician, updateMusician, ApiError } from "@/lib/api";
import { useToast } from "@/components/ToastProvider";
import { Instrument, Musician } from "@/lib/types";
import InstrumentPicker from "@/components/InstrumentPicker";
import { properCase } from "@/lib/textCase";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

export default function RosterTable({
  slug,
  ownerToken,
  musicians,
  instruments,
  onChange,
  onInstrumentAdded,
}: {
  slug: string;
  ownerToken: string;
  musicians: Musician[];
  instruments: Instrument[];
  onChange: (musicians: Musician[]) => void;
  onInstrumentAdded: (instrument: Instrument) => void;
}) {
  const toast = useToast();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [selected, setSelected] = useState<string[]>([]);

  function startEdit(m: Musician) {
    setEditingId(m.id);
    setName(m.name);
    setSelected(m.instruments);
  }

  async function saveEdit(id: string) {
    try {
      const updated = await updateMusician(slug, id, name.trim(), selected, ownerToken);
      onChange(musicians.map((m) => (m.id === id ? updated : m)));
      setEditingId(null);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Failed to update");
    }
  }

  async function remove(id: string) {
    try {
      await deleteMusician(slug, id, ownerToken);
      onChange(musicians.filter((m) => m.id !== id));
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Failed to delete");
    }
  }

  return (
    <Card>
      <CardContent>
        <h2 className="text-lg font-semibold">
          Roster <span className="text-muted-foreground">({musicians.length})</span>
        </h2>

        <ul className="mt-4 divide-y divide-border">
          {musicians.length === 0 && (
            <li className="py-3 text-sm text-muted-foreground">
              No one signed up yet — share the public jam link.
            </li>
          )}
          {musicians.map((m) => (
            <li key={m.id} className="py-3">
              {editingId === m.id ? (
                <div className="space-y-2">
                  <div className="flex items-center gap-2">
                    <Input value={name} onChange={(e) => setName(e.target.value)} className="flex-1" />
                    <Button size="sm" onClick={() => saveEdit(m.id)}>
                      Save
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => setEditingId(null)}>
                      Cancel
                    </Button>
                  </div>
                  <InstrumentPicker
                    slug={slug}
                    instruments={instruments}
                    selected={selected}
                    onChange={setSelected}
                    onInstrumentAdded={onInstrumentAdded}
                    musicians={musicians}
                  />
                </div>
              ) : (
                <div className="flex items-center justify-between">
                  <div>
                    <span className="font-medium">{properCase(m.name)}</span>{" "}
                    <span className="text-sm text-muted-foreground capitalize">
                      — {m.instruments.join(", ") || "no instruments"}
                    </span>
                  </div>
                  <div className="flex gap-1">
                    <Button size="icon-sm" variant="ghost" onClick={() => startEdit(m)} aria-label="Edit">
                      <Pencil />
                    </Button>
                    <Button
                      size="icon-sm"
                      variant="ghost"
                      onClick={() => remove(m.id)}
                      aria-label="Remove"
                      className="text-destructive hover:text-destructive"
                    >
                      <Trash2 />
                    </Button>
                  </div>
                </div>
              )}
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
