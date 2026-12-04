/**
 * Turns a travel class into a drawable seat layout (rows of seats and aisles).
 * Mirrors server/src/domain/seatLayout.ts, which defines seat numbering and positions.
 */
import type { TravelClass } from './types';

export type SeatCell = { kind: 'seat'; seatNo: string } | { kind: 'aisle' } | { kind: 'gap' };

export interface SeatGroup {
  title: string;
  rows: SeatCell[][];
  berth: boolean; // berths are drawn as long rectangles
}

export interface VehicleLayout {
  vehicle: 'bus' | 'train';
  groups: SeatGroup[];
}

const seat = (n: number): SeatCell => ({ kind: 'seat', seatNo: String(n) });
const AISLE: SeatCell = { kind: 'aisle' };
const GAP: SeatCell = { kind: 'gap' };

export function buildLayout(travelClass: TravelClass, totalSeats: number): VehicleLayout {
  switch (travelClass) {
    case 'seater':
    case 'ac_seater': {
      // 2 + aisle + 2
      const rows: SeatCell[][] = [];
      for (let n = 1; n <= totalSeats; n += 4) rows.push([seat(n), seat(n + 1), AISLE, seat(n + 2), seat(n + 3)]);
      return { vehicle: 'bus', groups: [{ title: 'Seats', rows, berth: false }] };
    }
    case 'sleeper':
    case 'ac_sleeper': {
      // Two decks; each row = 1 single berth + aisle + 2 berths
      const deck = (start: number, title: string): SeatGroup => {
        const rows: SeatCell[][] = [];
        for (let n = start; n < start + 15; n += 3) rows.push([seat(n), AISLE, seat(n + 1), seat(n + 2)]);
        return { title, rows, berth: true };
      };
      return { vehicle: 'bus', groups: [deck(1, 'Lower deck'), deck(16, 'Upper deck')] };
    }
    case 'chair_car': {
      // 3 + aisle + 2
      const rows: SeatCell[][] = [];
      for (let n = 1; n <= totalSeats; n += 5) rows.push([seat(n), seat(n + 1), seat(n + 2), AISLE, seat(n + 3), seat(n + 4)]);
      return { vehicle: 'train', groups: [{ title: 'Coach', rows, berth: false }] };
    }
    case 'sleeper_train':
    case '3ac': {
      // Bays of 8: LB MB UB facing LB MB UB, then side lower / side upper
      const groups: SeatGroup[] = [];
      for (let b = 0; b * 8 < totalSeats; b++) {
        const n = b * 8;
        groups.push({
          title: `Bay ${b + 1}`,
          berth: true,
          rows: [
            [seat(n + 1), seat(n + 4), AISLE, seat(n + 7)],
            [seat(n + 2), seat(n + 5), AISLE, GAP],
            [seat(n + 3), seat(n + 6), AISLE, seat(n + 8)],
          ],
        });
      }
      return { vehicle: 'train', groups };
    }
    case '2ac': {
      // Bays of 6: LB UB facing LB UB, then side lower / side upper
      const groups: SeatGroup[] = [];
      for (let b = 0; b * 6 < totalSeats; b++) {
        const n = b * 6;
        groups.push({
          title: `Bay ${b + 1}`,
          berth: true,
          rows: [
            [seat(n + 1), seat(n + 3), AISLE, seat(n + 5)],
            [seat(n + 2), seat(n + 4), AISLE, seat(n + 6)],
          ],
        });
      }
      return { vehicle: 'train', groups };
    }
  }
}

export const POSITION_SHORT: Record<string, string> = {
  window: 'W',
  aisle: 'A',
  middle: 'M',
  lower: 'LB',
  upper: 'UB',
  side_lower: 'SL',
  side_upper: 'SU',
};
