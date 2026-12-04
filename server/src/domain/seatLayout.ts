/**
 * Seat layouts per travel class. Seat numbers are plain "1".."N"; the POSITION
 * (window, aisle, lower berth…) is derived from the number, so no extra columns are needed.
 * client/src/lib/seatLayout.ts mirrors this file to draw the seat map.
 */
import type { TravelClass } from './index';

export const SEATS_PER_CLASS: Record<TravelClass, number> = {
  seater: 40, // bus 2+2, 10 rows
  ac_seater: 40,
  sleeper: 30, // bus 2+1 berths: 1–15 lower deck, 16–30 upper deck
  ac_sleeper: 30,
  chair_car: 40, // train 3+2, 8 rows
  sleeper_train: 48, // 6 bays × 8 berths (LB MB UB LB MB UB SL SU)
  '3ac': 48,
  '2ac': 36, // 6 bays × 6 berths (LB UB LB UB SL SU)
};

const BUS_SEATER = ['window', 'aisle', 'aisle', 'window'];
const CHAIR_CAR = ['window', 'middle', 'aisle', 'aisle', 'window'];
const BAY_8 = ['lower', 'middle', 'upper', 'lower', 'middle', 'upper', 'side_lower', 'side_upper'];
const BAY_6 = ['lower', 'upper', 'lower', 'upper', 'side_lower', 'side_upper'];

/** e.g. seatPosition('ac_seater', 4) -> "window"; seatPosition('3ac', 7) -> "side_lower". */
export function seatPosition(travelClass: TravelClass, seatNo: number): string {
  const i = seatNo - 1;
  switch (travelClass) {
    case 'seater':
    case 'ac_seater':
      return BUS_SEATER[i % 4];
    case 'sleeper':
    case 'ac_sleeper':
      return seatNo <= 15 ? 'lower' : 'upper';
    case 'chair_car':
      return CHAIR_CAR[i % 5];
    case 'sleeper_train':
    case '3ac':
      return BAY_8[i % 8];
    case '2ac':
      return BAY_6[i % 6];
  }
}
