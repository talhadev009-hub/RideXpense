import AsyncStorage from '@react-native-async-storage/async-storage';
import { safeParseEntries } from './cloudSync';

export const DEV_ENTRY_PREFIX = 'dev_seed_';

function pad(n) {
  return String(n).padStart(2, '0');
}

function formatYmd(year, monthIndex, day) {
  return `${year}-${pad(monthIndex + 1)}-${pad(day)}`;
}

function daysInMonth(year, monthIndex) {
  return new Date(year, monthIndex + 1, 0).getDate();
}

const CAR_TEMPLATES = [
  { type: 'income',  category: 'Earnings',    base: 5800, note: 'Morning & afternoon InDriver shift' },
  { type: 'expense', category: 'Fuel',        base: 2400, note: 'PSO petrol tank refill' },
  { type: 'income',  category: 'Earnings',    base: 6400, note: 'Evening Yango & city rides' },
  { type: 'expense', category: 'Food',        base: 650,  note: 'Lunch and chai break' },
  { type: 'income',  category: 'Bonus',       base: 1800, note: 'Weekly ride target bonus' },
  { type: 'expense', category: 'Car Wash',    base: 700,  note: 'Full exterior & interior wash' },
  { type: 'income',  category: 'Earnings',    base: 7200, note: 'Weekend airport pickups' },
  { type: 'expense', category: 'Fuel',        base: 2600, note: 'Shell fuel refill' },
  { type: 'expense', category: 'Maintenance', base: 3200, note: 'Engine oil & filter change' },
  { type: 'income',  category: 'Other',       base: 1200, note: 'Private charter tip' },
  { type: 'expense', category: 'Other',       base: 450,  note: 'Toll & parking charges' },
  { type: 'income',  category: 'Earnings',    base: 6100, note: 'Peak hour surge rides' },
];

const BIKE_TEMPLATES = [
  { type: 'income',  category: 'Earnings',    base: 2600, note: 'Morning Bykea & InDriver rides' },
  { type: 'expense', category: 'Fuel',        base: 850,  note: 'Petrol refill' },
  { type: 'income',  category: 'Earnings',    base: 3100, note: 'Evening office rush rides' },
  { type: 'expense', category: 'Food',        base: 380,  note: 'Tea & snacks break' },
  { type: 'income',  category: 'Bonus',       base: 900,  note: 'Daily streak bonus' },
  { type: 'expense', category: 'Puncture',    base: 250,  note: 'Rear tire puncture repair' },
  { type: 'income',  category: 'Earnings',    base: 2950, note: 'Parcel & ride deliveries' },
  { type: 'expense', category: 'Fuel',        base: 900,  note: 'Shell petrol top-up' },
  { type: 'expense', category: 'Maintenance', base: 1400, note: 'Oil change & chain tuning' },
  { type: 'income',  category: 'Other',       base: 500,  note: 'Customer cash tip' },
  { type: 'expense', category: 'Other',       base: 200,  note: 'Parking & mobile data' },
  { type: 'income',  category: 'Earnings',    base: 3300, note: 'Weekend peak rides' },
];

// Slight month-by-month multipliers so Analytics charts show realistic variation
const MONTH_MULTIPLIERS = [1.05, 0.92, 1.12, 0.88, 1.0, 0.96];

function roundTo50(val) {
  return Math.max(50, Math.round(val / 50) * 50);
}

/**
 * Generates realistic dummy income & expense entries across the last `months` months
 * (including today and earlier days of the current month).
 * All entries strictly follow the RideXpense & Firestore entry schema.
 */
export function generateDummyEntries({ vehicle = 'car', multiVehicle = false, months = 6 } = {}) {
  const now = new Date();
  const entries = [];
  let seq = 1;

  for (let mOffset = 0; mOffset < months; mOffset++) {
    const target = new Date(now.getFullYear(), now.getMonth() - mOffset, 1);
    const year = target.getFullYear();
    const monthIndex = target.getMonth();
    const maxDay = mOffset === 0 ? now.getDate() : daysInMonth(year, monthIndex);
    const mult = MONTH_MULTIPLIERS[mOffset % MONTH_MULTIPLIERS.length];

    // If multiVehicle: recent 3 months = car, older 3 months = bike
    const monthVehicle = multiVehicle ? (mOffset < 3 ? 'car' : 'bike') : (vehicle === 'bike' ? 'bike' : 'car');
    const templates = monthVehicle === 'bike' ? BIKE_TEMPLATES : CAR_TEMPLATES;

    if (mOffset === 0) {
      // Guarantee entries for TODAY so Today's Summary & Dashboard look populated immediately
      const todayStr = formatYmd(year, monthIndex, maxDay);
      const todayInc = monthVehicle === 'bike' ? 2850 : 6450;
      const todayFuel = monthVehicle === 'bike' ? 850 : 2300;
      const todayFood = monthVehicle === 'bike' ? 350 : 550;

      entries.push(
        {
          id: `${DEV_ENTRY_PREFIX}${year}${pad(monthIndex + 1)}_${seq++}`,
          type: 'income',
          amount: todayInc,
          category: 'Earnings',
          date: todayStr,
          note: 'Today shift earnings',
          vehicle: monthVehicle,
        },
        {
          id: `${DEV_ENTRY_PREFIX}${year}${pad(monthIndex + 1)}_${seq++}`,
          type: 'expense',
          amount: todayFuel,
          category: 'Fuel',
          date: todayStr,
          note: 'Petrol refill before shift',
          vehicle: monthVehicle,
        },
        {
          id: `${DEV_ENTRY_PREFIX}${year}${pad(monthIndex + 1)}_${seq++}`,
          type: 'expense',
          amount: todayFood,
          category: 'Food',
          date: todayStr,
          note: 'Lunch break',
          vehicle: monthVehicle,
        }
      );

      // Spread remaining templates across earlier days of the current month (1 .. maxDay)
      for (let i = 0; i < templates.length; i++) {
        const tpl = templates[i];
        const day = maxDay <= 1 ? 1 : Math.max(1, Math.min(maxDay, Math.round(((i + 1) / templates.length) * (maxDay - 1))));
        const variance = 0.9 + ((i * 7) % 5) * 0.05;
        entries.push({
          id: `${DEV_ENTRY_PREFIX}${year}${pad(monthIndex + 1)}_${seq++}`,
          type: tpl.type,
          amount: roundTo50(tpl.base * mult * variance),
          category: tpl.category,
          date: formatYmd(year, monthIndex, day),
          note: tpl.note,
          vehicle: monthVehicle,
        });
      }
    } else {
      // Previous months: spread across days 2..28
      for (let i = 0; i < templates.length; i++) {
        const tpl = templates[i];
        const day = Math.min(maxDay, Math.max(1, Math.round(((i + 1) / templates.length) * (maxDay - 1))));
        const variance = 0.85 + (((i + mOffset) * 11) % 7) * 0.05;
        entries.push({
          id: `${DEV_ENTRY_PREFIX}${year}${pad(monthIndex + 1)}_${seq++}`,
          type: tpl.type,
          amount: roundTo50(tpl.base * mult * variance),
          category: tpl.category,
          date: formatYmd(year, monthIndex, day),
          note: tpl.note,
          vehicle: monthVehicle,
        });
      }
    }
  }

  return entries;
}

/**
 * Seeds dummy entries into AsyncStorage (`rt_entries`).
 * Replaces any previous `dev_seed_` entries while preserving real user entries.
 */
export async function seedDummyData({ vehicle = 'car', multiVehicle = false, months = 6 } = {}) {
  const raw = await AsyncStorage.getItem('rt_entries');
  const existing = safeParseEntries(raw);
  const realEntries = existing.filter((e) => !String(e?.id || '').startsWith(DEV_ENTRY_PREFIX));
  const dummyEntries = generateDummyEntries({ vehicle, multiVehicle, months });
  const merged = [...realEntries, ...dummyEntries];

  await AsyncStorage.setItem('rt_entries', JSON.stringify(merged));
  if (multiVehicle) {
    await AsyncStorage.setItem('rt_vehicle_changed', 'true');
  }

  return {
    addedCount: dummyEntries.length,
    totalCount: merged.length,
    months,
    entries: merged,
  };
}

/**
 * Removes only `dev_seed_` entries from AsyncStorage (`rt_entries`), keeping real entries intact.
 */
export async function clearDummyData() {
  const raw = await AsyncStorage.getItem('rt_entries');
  const existing = safeParseEntries(raw);
  const remaining = existing.filter((e) => !String(e?.id || '').startsWith(DEV_ENTRY_PREFIX));
  const removedCount = existing.length - remaining.length;

  await AsyncStorage.setItem('rt_entries', JSON.stringify(remaining));
  return {
    removedCount,
    totalCount: remaining.length,
    entries: remaining,
  };
}
