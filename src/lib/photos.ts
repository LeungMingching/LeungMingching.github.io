import type { Bilingual, PhotoEntry } from '../types';

export interface PhotoGroup {
  trip: Bilingual | null;
  photos: PhotoEntry[];
}

/**
 * Group photos by their `trip` caption field, preserving input order.
 * Entries without a trip are collected into a single trailing group.
 */
export function groupPhotosByTrip(entries: PhotoEntry[]): PhotoGroup[] {
  const groups: PhotoGroup[] = [];
  let misc: PhotoEntry[] | null = null;

  const sameTrip = (a: Bilingual | null, b: Bilingual | null) => a?.en === b?.en && a?.zh === b?.zh;

  for (const entry of entries) {
    const trip = entry.trip && (entry.trip.en || entry.trip.zh) ? entry.trip : null;
    if (!trip) {
      (misc ??= []).push(entry);
      continue;
    }
    const last = groups[groups.length - 1];
    if (last && sameTrip(last.trip, trip)) {
      last.photos.push(entry);
    } else {
      groups.push({ trip, photos: [entry] });
    }
  }

  if (misc) groups.push({ trip: null, photos: misc });
  return groups;
}
