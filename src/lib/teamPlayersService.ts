import { collection, getDocs, limit, query } from 'firebase/firestore';
import { db } from './firebase';
import type { TeamPlayer, TeamPlayerPosition } from './teamData';
import { POSITION_LABELS_AR, POSITION_ORDER } from './sportscoreNormalize';
import { ITTIHAD_PLAYERS } from '../data/ittihadPlayers';

export const TEAM_PLAYERS_COLLECTION = 'team_players';
const TEAM_PLAYERS_CACHE_KEY = 'ittihad-team-players-cache-v1';
const TEAM_PLAYERS_CACHE_TTL_MS = 5 * 60 * 1000;

export function sortTeamPlayers(players: TeamPlayer[]): TeamPlayer[] {
  const posRank = new Map<TeamPlayerPosition, number>(
    POSITION_ORDER.map((pos, idx) => [pos, idx]),
  );
  return [...players].sort((a, b) => {
    const posDiff = (posRank.get(a.position) ?? 99) - (posRank.get(b.position) ?? 99);
    if (posDiff !== 0) return posDiff;
    const orderA = typeof a.order === 'number' ? a.order : 9999;
    const orderB = typeof b.order === 'number' ? b.order : 9999;
    if (orderA !== orderB) return orderA - orderB;
    const numA = typeof a.jerseyNumber === 'number' ? a.jerseyNumber : 9999;
    const numB = typeof b.jerseyNumber === 'number' ? b.jerseyNumber : 9999;
    if (numA !== numB) return numA - numB;
    return a.name.localeCompare(b.name, 'ar');
  });
}

export function slugifyPlayerName(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\u0600-\u06FF\s-]+/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '') || `player-${Date.now()}`;
}

export function isValidImageUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return true;
  if (trimmed.startsWith('/')) return !trimmed.startsWith('//');
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function buildTeamPlayerPayload(input: {
  name: string;
  englishName?: string;
  jerseyNumber?: string | number;
  position: TeamPlayerPosition;
  photoUrl?: string;
  profileUrl?: string;
  country?: string;
  age?: string | number;
  heightCm?: string | number;
  order?: number;
  existingCreatedAt?: string;
}): { error?: string; payload?: Omit<TeamPlayer, 'id'> } {
  const name = input.name.trim();
  if (!name) return { error: 'يرجى إدخال اسم اللاعب بالعربي' };
  if (name.length > 120) return { error: 'اسم اللاعب طويل جداً (الحد الأقصى 120 حرف)' };

  const englishName = (input.englishName ?? '').trim();
  if (englishName.length > 120) return { error: 'الاسم الإنجليزي طويل جداً' };

  const photoUrl = (input.photoUrl ?? '').trim();
  if (photoUrl && !isValidImageUrl(photoUrl)) {
    return { error: 'رابط الصورة غير صالح — يجب أن يبدأ بـ https:// أو http://' };
  }
  if (photoUrl.length > 5000) return { error: 'رابط الصورة طويل جداً' };

  const profileUrl = (input.profileUrl ?? '').trim();
  if (profileUrl && !isValidImageUrl(profileUrl)) {
    return { error: 'رابط الملف الشخصي غير صالح' };
  }
  if (profileUrl.length > 500) return { error: 'رابط الملف الشخصي طويل جداً' };

  const country = (input.country ?? '').trim();
  if (country.length > 80) return { error: 'اسم الجنسية طويل جداً' };

  const parseOptionalInt = (
    raw: string | number | undefined,
    min: number,
    max: number,
    label: string,
  ): { value?: number; error?: string } => {
    if (raw === undefined || raw === null || String(raw).trim() === '') return {};
    const num = Number(raw);
    if (!Number.isInteger(num) || num < min || num > max) {
      return { error: `${label} يجب أن يكون رقماً صحيحاً بين ${min} و ${max}` };
    }
    return { value: num };
  };

  const jersey = parseOptionalInt(input.jerseyNumber, 0, 999, 'رقم القميص');
  if (jersey.error) return { error: jersey.error };

  const age = parseOptionalInt(input.age, 10, 65, 'العمر');
  if (age.error) return { error: age.error };

  const heightCm = parseOptionalInt(input.heightCm, 120, 240, 'الطول');
  if (heightCm.error) return { error: heightCm.error };

  const position: TeamPlayerPosition = POSITION_ORDER.includes(input.position)
    ? input.position
    : 'other';

  const nowIso = new Date().toISOString();
  const payload: Omit<TeamPlayer, 'id'> = {
    slug: slugifyPlayerName(englishName || name),
    name,
    position,
    positionLabelAr: POSITION_LABELS_AR[position] || 'غير محدد',
    createdAt: input.existingCreatedAt || nowIso,
    updatedAt: nowIso,
  };

  if (englishName) payload.englishName = englishName;
  if (jersey.value !== undefined) payload.jerseyNumber = jersey.value;
  if (photoUrl) payload.photoUrl = photoUrl;
  if (profileUrl) payload.profileUrl = profileUrl;
  if (country) payload.country = country;
  if (age.value !== undefined) payload.age = age.value;
  if (heightCm.value !== undefined) payload.heightCm = heightCm.value;
  if (typeof input.order === 'number' && Number.isFinite(input.order)) {
    payload.order = Math.trunc(input.order);
  }

  return { payload };
}

export function clearTeamPlayersCache(): void {
  try {
    localStorage.removeItem(TEAM_PLAYERS_CACHE_KEY);
  } catch {
    // Ignore storage errors
  }
}

function readTeamPlayersCache(): TeamPlayer[] | null {
  try {
    const raw = localStorage.getItem(TEAM_PLAYERS_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { savedAt?: number; players?: TeamPlayer[] };
    if (!parsed?.savedAt || !Array.isArray(parsed.players) || parsed.players.length === 0) {
      return null;
    }
    if (Date.now() - parsed.savedAt > TEAM_PLAYERS_CACHE_TTL_MS) return null;
    return parsed.players;
  } catch {
    return null;
  }
}

function writeTeamPlayersCache(players: TeamPlayer[]): void {
  try {
    localStorage.setItem(
      TEAM_PLAYERS_CACHE_KEY,
      JSON.stringify({ savedAt: Date.now(), players }),
    );
  } catch {
    // Ignore storage quota errors
  }
}

export async function fetchManagedTeamPlayers(options?: {
  bypassCache?: boolean;
}): Promise<{ players: TeamPlayer[]; source: 'firestore' | 'cache' | 'default' }> {
  if (!options?.bypassCache) {
    const cached = readTeamPlayersCache();
    if (cached && cached.length > 0) {
      return { players: sortTeamPlayers(cached), source: 'cache' };
    }
  }

  try {
    const snap = await getDocs(query(collection(db, TEAM_PLAYERS_COLLECTION), limit(150)));
    if (!snap.empty) {
      const players = sortTeamPlayers(
        snap.docs.map((docSnap) => ({
          ...(docSnap.data() as Omit<TeamPlayer, 'id'>),
          id: docSnap.id,
        })),
      );
      writeTeamPlayersCache(players);
      return { players, source: 'firestore' };
    }
  } catch {
    // Fallback cleanly to bundled squad if offline or before rules deploy
  }

  return { players: sortTeamPlayers(ITTIHAD_PLAYERS), source: 'default' };
}
