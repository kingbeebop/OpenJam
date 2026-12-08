import type {
  CreateJamResponse,
  Instrument,
  Jam,
  JamDetail,
  Musician,
  MusicianSelfInfo,
  Round,
  RoleRequirement,
} from "./types";

export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8080";

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function request<T>(
  path: string,
  options: RequestInit & { ownerToken?: string } = {}
): Promise<T> {
  const { ownerToken, headers, ...rest } = options;

  const res = await fetch(`${API_URL}${path}`, {
    ...rest,
    headers: {
      "Content-Type": "application/json",
      ...(ownerToken ? { "X-Owner-Token": ownerToken } : {}),
      ...headers,
    },
    cache: "no-store",
  });

  if (res.status === 204) {
    return undefined as T;
  }

  const text = await res.text();
  const body = text ? JSON.parse(text) : null;

  if (!res.ok) {
    throw new ApiError(res.status, body?.error ?? `request failed (${res.status})`);
  }

  return body as T;
}

export function createJam(name: string) {
  return request<CreateJamResponse>("/api/jams", {
    method: "POST",
    body: JSON.stringify({ name }),
  });
}

export function getJam(slug: string) {
  return request<JamDetail>(`/api/jams/${slug}`);
}

export function listRounds(slug: string) {
  return request<Round[]>(`/api/jams/${slug}/rounds`);
}

export function addMusician(slug: string, name: string, instruments: string[]) {
  return request<Musician>(`/api/jams/${slug}/musicians`, {
    method: "POST",
    body: JSON.stringify({ name, instruments }),
  });
}

export function updateMusician(
  slug: string,
  musicianId: string,
  name: string,
  instruments: string[],
  ownerToken: string
) {
  return request<Musician>(`/api/jams/${slug}/musicians/${musicianId}`, {
    method: "PUT",
    body: JSON.stringify({ name, instruments }),
    ownerToken,
  });
}

export function deleteMusician(slug: string, musicianId: string, ownerToken: string) {
  return request<void>(`/api/jams/${slug}/musicians/${musicianId}`, {
    method: "DELETE",
    ownerToken,
  });
}

export function getRequirements(slug: string) {
  return request<RoleRequirement[]>(`/api/jams/${slug}/requirements`);
}

export function updateRequirements(
  slug: string,
  requirements: { instrument: string; minCount: number; maxCount: number }[],
  ownerToken: string
) {
  return request<RoleRequirement[]>(`/api/jams/${slug}/requirements`, {
    method: "PUT",
    body: JSON.stringify({ requirements }),
    ownerToken,
  });
}

// numRounds omitted/undefined lets the server pick a suggested count
// based on the roster and requirements.
export function generateSchedule(slug: string, numRounds: number | undefined, ownerToken: string) {
  return request<Round[]>(`/api/jams/${slug}/rounds/generate-schedule`, {
    method: "POST",
    body: JSON.stringify({ numRounds: numRounds ?? 0 }),
    ownerToken,
  });
}

export function createManualSchedule(slug: string, numRounds: number | undefined, ownerToken: string) {
  return request<Round[]>(`/api/jams/${slug}/rounds/create-manual-schedule`, {
    method: "POST",
    body: JSON.stringify({ numRounds: numRounds ?? 0 }),
    ownerToken,
  });
}

export function updateSlot(
  slug: string,
  roundId: string,
  slotId: string,
  musicianId: string | null,
  ownerToken: string
) {
  return request<Round>(`/api/jams/${slug}/rounds/${roundId}/slots/${slotId}`, {
    method: "PUT",
    body: JSON.stringify({ musicianId }),
    ownerToken,
  });
}

// Starts whichever upcoming round is next in line (lowest round
// number) — there's no per-round "start" anymore, just "start whatever
// comes next."
export function startRound(slug: string, ownerToken: string) {
  return request<Round>(`/api/jams/${slug}/rounds/start`, {
    method: "POST",
    ownerToken,
  });
}

// Ends whichever round is current.
export function endRound(slug: string, ownerToken: string) {
  return request<{ ended: boolean }>(`/api/jams/${slug}/rounds/end`, {
    method: "POST",
    ownerToken,
  });
}

export function updateRoundDuration(slug: string, seconds: number | null, ownerToken: string) {
  return request<Jam>(`/api/jams/${slug}/round-duration`, {
    method: "PUT",
    body: JSON.stringify({ seconds }),
    ownerToken,
  });
}

export interface RoundLimits {
  minMembers: number | null;
  maxMembers: number | null;
  maxRounds: number | null;
  endAt: string | null;
}

export function updateRoundLimits(slug: string, limits: RoundLimits, ownerToken: string) {
  return request<Jam>(`/api/jams/${slug}/round-limits`, {
    method: "PUT",
    body: JSON.stringify(limits),
    ownerToken,
  });
}

export function listInstruments(slug: string) {
  return request<Instrument[]>(`/api/jams/${slug}/instruments`);
}

// Public — adding a new instrument to the catalog doesn't require the
// owner token, same as signing up. Dedup'd server-side by normalized name.
export function addInstrument(slug: string, name: string) {
  return request<Instrument>(`/api/jams/${slug}/instruments`, {
    method: "POST",
    body: JSON.stringify({ name }),
  });
}

export function startJam(slug: string, autoAssign: boolean, ownerToken: string) {
  return request<Jam>(`/api/jams/${slug}/start`, {
    method: "POST",
    body: JSON.stringify({ autoAssign }),
    ownerToken,
  });
}

// --- musician self-service (capability = knowing your own musician id) ---

export function getMusicianSelf(slug: string, musicianId: string) {
  return request<MusicianSelfInfo>(`/api/jams/${slug}/musicians/${musicianId}/self`);
}

export function updateMusicianSelf(slug: string, musicianId: string, name: string, instruments: string[]) {
  return request<MusicianSelfInfo>(`/api/jams/${slug}/musicians/${musicianId}/self`, {
    method: "PUT",
    body: JSON.stringify({ name, instruments }),
  });
}

export function deleteMusicianSelf(slug: string, musicianId: string) {
  return request<void>(`/api/jams/${slug}/musicians/${musicianId}/self`, {
    method: "DELETE",
  });
}

// --- web push (optional — degrades gracefully if the server has no VAPID keys) ---

export function getVapidPublicKey() {
  return request<{ publicKey: string }>("/api/push/vapid-public-key");
}

export function subscribePush(slug: string, musicianId: string, subscription: PushSubscriptionJSON) {
  return request<{ subscribed: boolean }>(`/api/jams/${slug}/musicians/${musicianId}/self/push-subscription`, {
    method: "POST",
    body: JSON.stringify(subscription),
  });
}

export function unsubscribePush(slug: string, musicianId: string) {
  return request<void>(`/api/jams/${slug}/musicians/${musicianId}/self/push-subscription`, {
    method: "DELETE",
  });
}

// --- live updates ---

// Subscribes to a jam's SSE stream; calls onUpdate() every time the
// server says something changed (no payload — callers just refetch).
// Returns an unsubscribe function.
export function subscribeToJamEvents(slug: string, onUpdate: () => void): () => void {
  const source = new EventSource(`${API_URL}/api/jams/${slug}/events`);
  source.addEventListener("update", () => onUpdate());
  return () => source.close();
}
