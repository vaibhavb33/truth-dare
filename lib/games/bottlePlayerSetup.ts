import { Player } from '@/types';

export const BOTTLE_MIN_PLAYERS = 2;
export const BOTTLE_MAX_PLAYERS = 12;
export const BOTTLE_MAX_NAME_LENGTH = 24;

export const BOTTLE_SEAT_COLORS = [
  '#8B5CF6',
  '#06B6D4',
  '#FF5C77',
  '#10B981',
  '#F59E0B',
  '#EC4899',
  '#3B82F6',
  '#14B8A6',
] as const;

export interface BottleNameValidationResult {
  valid: boolean;
  cleanName: string;
  error?: string;
}

/**
 * Strips HTML angle tags and normalizes whitespace in a candidate player name.
 */
export function normalizeBottlePlayerName(rawName: string): string {
  return rawName
    .replace(/<[^>]*>?/gm, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Validates a player name against emptiness, length, and case-insensitive uniqueness.
 */
export function validateBottlePlayerName(
  rawName: string,
  existingPlayers: Array<{ id: string; name: string }>,
  editingPlayerId?: string
): BottleNameValidationResult {
  const cleanName = normalizeBottlePlayerName(rawName);

  if (!cleanName) {
    return {
      valid: false,
      cleanName: '',
      error: 'Please enter a valid player name.',
    };
  }

  if (cleanName.length > BOTTLE_MAX_NAME_LENGTH) {
    return {
      valid: false,
      cleanName,
      error: `Player name must be ${BOTTLE_MAX_NAME_LENGTH} characters or less.`,
    };
  }

  const isDuplicate = existingPlayers.some(
    (p) =>
      p.id !== editingPlayerId &&
      p.name.trim().toLowerCase() === cleanName.toLowerCase()
  );

  if (isDuplicate) {
    return {
      valid: false,
      cleanName,
      error: `"${cleanName}" is already in the player list.`,
    };
  }

  return { valid: true, cleanName };
}

/**
 * Adds a validated player to a Spin the Bottle roster (max 12 players).
 */
export function addBottlePlayer(
  rawName: string,
  existingPlayers: Player[],
  maxPlayers: number = BOTTLE_MAX_PLAYERS
): { success: boolean; players: Player[]; player?: Player; error?: string } {
  if (existingPlayers.length >= maxPlayers) {
    return {
      success: false,
      players: existingPlayers,
      error: `Maximum ${maxPlayers} players allowed around the bottle.`,
    };
  }

  const validation = validateBottlePlayerName(rawName, existingPlayers);
  if (!validation.valid) {
    return {
      success: false,
      players: existingPlayers,
      error: validation.error,
    };
  }

  const assignedColor =
    BOTTLE_SEAT_COLORS[existingPlayers.length % BOTTLE_SEAT_COLORS.length];

  const newPlayer: Player = {
    id: `bp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: validation.cleanName,
    score: 0,
    skips: 0,
    avatarColor: assignedColor,
  };

  return {
    success: true,
    players: [...existingPlayers, newPlayer],
    player: newPlayer,
  };
}

/**
 * Updates an existing player's name in place after validation.
 */
export function updateBottlePlayerName(
  playerId: string,
  rawName: string,
  existingPlayers: Player[]
): { success: boolean; players: Player[]; error?: string } {
  const target = existingPlayers.find((p) => p.id === playerId);
  if (!target) {
    return {
      success: false,
      players: existingPlayers,
      error: 'Player not found.',
    };
  }

  const validation = validateBottlePlayerName(rawName, existingPlayers, playerId);
  if (!validation.valid) {
    return {
      success: false,
      players: existingPlayers,
      error: validation.error,
    };
  }

  return {
    success: true,
    players: existingPlayers.map((p) =>
      p.id === playerId ? { ...p, name: validation.cleanName } : p
    ),
  };
}

/**
 * Removes a player by ID from the Spin the Bottle roster.
 */
export function removeBottlePlayer(
  playerId: string,
  existingPlayers: Player[]
): Player[] {
  return existingPlayers.filter((p) => p.id !== playerId);
}

/**
 * Checks whether the roster satisfies the minimum valid player threshold (>= 2).
 */
export function canStartBottleGame(
  players: Array<{ id: string; name: string }>,
  minPlayers: number = BOTTLE_MIN_PLAYERS,
  maxPlayers: number = BOTTLE_MAX_PLAYERS
): boolean {
  const validCount = players.filter(
    (p) => normalizeBottlePlayerName(p.name).length > 0
  ).length;
  return (
    players.length >= minPlayers &&
    validCount === players.length &&
    players.length <= maxPlayers
  );
}
