import { randomInt } from "node:crypto";

/** How long we keep a table for one booking. */
const STAY_MINUTES = 120;
const MAX_GUESTS_ONLINE = 30;
const MAX_DAYS_AHEAD = 90;

const minutesOf = (slot: string) => {
  const m = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(slot);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};

/** True when two bookings of the same table would overlap. */
export function sameTableTime(a: string, b: string): boolean {
  const x = minutesOf(a);
  const y = minutesOf(b);
  return x === null || y === null ? a === b : Math.abs(x - y) < STAY_MINUTES;
}

/** The restaurant's calendar day of a moment, as YYYY-MM-DD. */
export const dateInPakistan = (when: Date) =>
  new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Karachi", dateStyle: "short" }).format(when);

/** Date and time at the restaurant, wherever the server runs. */
export function nowInPakistan() {
  const [date, time] = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Karachi",
    dateStyle: "short",
    timeStyle: "short",
  })
    .format(new Date())
    .split(" ");
  return { date, minutes: minutesOf(time) ?? 0 };
}

export function bookingProblem(b: {
  reservationDate: string;
  timeSlot: string;
  guestCount: number;
  customerPhone: string;
  isStaff: boolean;
}): string | null {
  const day = new Date(`${b.reservationDate}T00:00:00Z`);
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(b.reservationDate) ||
    Number.isNaN(day.getTime())
  )
    return "Please choose a valid date.";
  if (!Number.isInteger(b.guestCount) || b.guestCount < 1)
    return "Please choose how many guests are coming.";

  const now = nowInPakistan();
  if (b.reservationDate < now.date)
    return "This date has passed. Please choose another date.";
  if (b.isStaff) return null;

  const minutes = minutesOf(b.timeSlot);
  if (minutes === null) return "Please choose a time.";
  if (b.reservationDate === now.date && minutes <= now.minutes)
    return "This time has passed. Please choose a later time.";
  if (
    day.getTime() - Date.parse(`${now.date}T00:00:00Z`) >
    MAX_DAYS_AHEAD * 86_400_000
  )
    return `Please book within the next ${MAX_DAYS_AHEAD} days.`;
  if (b.guestCount > MAX_GUESTS_ONLINE)
    return `For more than ${MAX_GUESTS_ONLINE} guests, please call us.`;
  if (b.customerPhone.replace(/\D/g, "").length < 10)
    return "Please enter a valid phone number.";
  return null;
}

export function newBookingCode() {
  const alphabet = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
  return `MG-RES-${Array.from({ length: 5 }, () => alphabet[randomInt(alphabet.length)]).join("")}`;
}
