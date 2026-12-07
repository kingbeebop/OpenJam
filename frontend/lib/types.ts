export type JamStatus = "registration" | "active";

export interface Jam {
  id: string;
  name: string;
  slug: string;
  status: JamStatus;
  autoAssign: boolean;
  createdAt: string;
}

export interface Musician {
  id: string;
  jamId: string;
  name: string;
  instruments: string[];
  createdAt: string;
}

export interface Instrument {
  id: string;
  jamId: string;
  name: string;
  sortOrder: number;
}

export interface RoleRequirement {
  id: string;
  jamId: string;
  instrument: string;
  minCount: number;
  maxCount: number;
  sortOrder: number;
}

export type RoundStatus = "upcoming" | "announced" | "current" | "played";

export interface RoundSlot {
  id: string;
  roundId: string;
  instrument: string;
  slotIndex: number;
  musicianId: string | null;
  musicianName?: string | null;
}

export interface Round {
  id: string;
  jamId: string;
  roundNumber: number;
  status: RoundStatus;
  createdAt: string;
  startedAt: string | null;
  slots: RoundSlot[];
}

export interface JamDetail {
  jam: Jam;
  musicians: Musician[];
  requirements: RoleRequirement[];
  instruments: Instrument[];
  announcedRound: Round | null;
  currentRound: Round | null;
  nextRound: Round | null;
}

export interface CreateJamResponse {
  jam: Jam;
  ownerToken: string;
}

export type MusicianQueueStatus = "announced" | "current" | "upcoming" | "unscheduled";

export interface MusicianSelfInfo {
  musician: Musician;
  jamName: string;
  status: MusicianQueueStatus;
  roundsUntil: number | null;
  round: Round | null;
}
