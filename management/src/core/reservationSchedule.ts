export interface ReservationScheduleState {
  startDate: string;
  endDate: string;
  startTime: string;
  endTime: string;
  endDateTouched?: boolean;
}

const pad2 = (n: number) => String(n).padStart(2, '0');

export function toLocalDateString(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

export function addDaysToDateStr(dateStr: string, days: number): string {
  if (!dateStr) return dateStr;
  const [y, m, d] = dateStr.split('-').map(Number);
  if (!y || !m || !d) return dateStr;
  const dt = new Date(y, m - 1, d + days);
  return toLocalDateString(dt);
}

export function addOneHourToTime(timeStr: string): { endTime: string; crossedMidnight: boolean } {
  if (!timeStr || !timeStr.includes(':')) {
    return { endTime: '21:00', crossedMidnight: false };
  }
  const [hh, mm] = timeStr.split(':').map((x) => Number(x) || 0);
  const totalMins = hh * 60 + mm + 60;
  const crossedMidnight = totalMins >= 24 * 60;
  const wrapped = totalMins % (24 * 60);
  const endHh = Math.floor(wrapped / 60);
  const endMm = wrapped % 60;
  return { endTime: `${pad2(endHh)}:${pad2(endMm)}`, crossedMidnight };
}

export function createDefaultReservationSchedule(): ReservationScheduleState {
  const now = new Date();
  const nextSlot = new Date(now.getTime() + 30 * 60 * 1000);
  const mins = nextSlot.getMinutes();
  if (mins > 0 && mins <= 30) {
    nextSlot.setMinutes(30, 0, 0);
  } else if (mins > 30) {
    nextSlot.setHours(nextSlot.getHours() + 1, 0, 0, 0);
  } else {
    nextSlot.setSeconds(0, 0);
  }
  const startDate = toLocalDateString(nextSlot);
  const startTime = `${pad2(nextSlot.getHours())}:${pad2(nextSlot.getMinutes())}`;
  const { endTime, crossedMidnight } = addOneHourToTime(startTime);
  const endDate = crossedMidnight ? addDaysToDateStr(startDate, 1) : startDate;
  return {
    startDate,
    endDate,
    startTime,
    endTime,
    endDateTouched: false,
  };
}

export function updateReservationStartDate(
  prev: ReservationScheduleState,
  nextStartDate: string
): ReservationScheduleState {
  if (!nextStartDate) {
    return { ...prev, startDate: nextStartDate };
  }
  const { crossedMidnight } = addOneHourToTime(prev.startTime);
  const defaultEndDate = crossedMidnight ? addDaysToDateStr(nextStartDate, 1) : nextStartDate;
  const keepCustomEnd = Boolean(prev.endDateTouched && prev.endDate && prev.endDate >= nextStartDate);
  return {
    ...prev,
    startDate: nextStartDate,
    endDate: keepCustomEnd ? prev.endDate : defaultEndDate,
  };
}

export function updateReservationStartTime(
  prev: ReservationScheduleState,
  nextStartTime: string
): ReservationScheduleState {
  const { endTime, crossedMidnight } = addOneHourToTime(nextStartTime);
  const nextEndDate = prev.endDateTouched
    ? prev.endDate
    : crossedMidnight
      ? addDaysToDateStr(prev.startDate, 1)
      : prev.startDate;
  return {
    ...prev,
    startTime: nextStartTime,
    endTime,
    endDate: nextEndDate,
  };
}

export function updateReservationEndDate(
  prev: ReservationScheduleState,
  nextEndDate: string
): ReservationScheduleState {
  return {
    ...prev,
    endDate: nextEndDate,
    endDateTouched: true,
  };
}

export function updateReservationEndTime(
  prev: ReservationScheduleState,
  nextEndTime: string
): ReservationScheduleState {
  return {
    ...prev,
    endTime: nextEndTime,
  };
}

export function validateReservationSchedule(s: ReservationScheduleState): string | null {
  if (!s.startDate || !s.endDate || !s.startTime || !s.endTime) {
    return 'Please select Start Date, Start Time, End Date, and End Time.';
  }
  const startDt = new Date(`${s.startDate}T${s.startTime}:00`);
  const endDt = new Date(`${s.endDate}T${s.endTime}:00`);
  if (Number.isNaN(startDt.getTime()) || Number.isNaN(endDt.getTime())) {
    return 'Please enter valid reservation dates and times.';
  }
  if (endDt.getTime() <= startDt.getTime()) {
    return 'End date and time must be later than Start date and time.';
  }
  if (startDt.getTime() < Date.now() - 2 * 60 * 1000) {
    return 'Start date and time cannot be in the past.';
  }
  return null;
}

export function formatReservationSlotPreview(s: ReservationScheduleState): string {
  if (!s.startDate || !s.endDate || !s.startTime || !s.endTime) return '';
  const fmtDate = (d: string) => {
    const dt = new Date(`${d}T00:00:00`);
    return Number.isNaN(dt.getTime())
      ? d
      : dt.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
  };
  if (s.startDate === s.endDate) {
    return `${fmtDate(s.startDate)} · ${s.startTime} – ${s.endTime}`;
  }
  return `${fmtDate(s.startDate)} ${s.startTime} → ${fmtDate(s.endDate)} ${s.endTime}`;
}
