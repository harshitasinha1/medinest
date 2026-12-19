import type { DoctorLiveStatus, Encounter, EncounterStatus } from '@/types/models';

export const ALLOWED_TRANSITIONS: Record<EncounterStatus, EncounterStatus[]> = {
  booked: ['checked_in', 'waiting', 'cancelled', 'no_show'],
  checked_in: ['waiting', 'in_consultation', 'cancelled', 'no_show'],
  waiting: ['in_consultation', 'no_show', 'cancelled'],
  in_consultation: ['sent_to_pharmacy', 'ready_to_bill', 'completed'],
  sent_to_pharmacy: ['ready_to_bill', 'completed'],
  ready_to_bill: ['completed'],
  completed: [],
  no_show: ['checked_in', 'waiting'],
  cancelled: [],
};

export function canTransitionEncounter(from: EncounterStatus, to: EncounterStatus): boolean {
  return ALLOWED_TRANSITIONS[from].includes(to);
}

export function getDoctorDelayMinutes(status: DoctorLiveStatus): number {
  switch (status) {
    case 'delayed_15':
      return 15;
    case 'delayed_30':
      return 30;
    case 'paused':
      return 20;
    default:
      return 0;
  }
}

export const DOCTOR_STATUS_META: Record<
  DoctorLiveStatus,
  { label: string; shortLabel: string; tone: 'success' | 'warning' | 'danger' }
> = {
  on_time: { label: 'On Time', shortLabel: 'On Time', tone: 'success' },
  delayed_15: { label: 'Running +15 min behind', shortLabel: '+15 min', tone: 'warning' },
  delayed_30: { label: 'Running +30 min behind', shortLabel: '+30 min', tone: 'danger' },
  paused: { label: 'Paused / Short Break', shortLabel: 'Paused', tone: 'danger' },
};

export function sortQueueEncounters(encounters: Encounter[]): Encounter[] {
  return [...encounters].sort((a, b) => {
    if (a.status === 'in_consultation' && b.status !== 'in_consultation') return -1;
    if (b.status === 'in_consultation' && a.status !== 'in_consultation') return 1;
    if (a.priority && !b.priority) return -1;
    if (b.priority && !a.priority) return 1;
    return a.tokenNo - b.tokenNo;
  });
}

export function estimateWaitMinutes(
  encounter: Encounter,
  activeQueue: Encounter[],
  doctorStatus: DoctorLiveStatus,
  avgMinutesPerPatient = 12
): number {
  if (encounter.status === 'in_consultation') return 0;
  if (
    encounter.status === 'sent_to_pharmacy' ||
    encounter.status === 'ready_to_bill' ||
    encounter.status === 'completed' ||
    encounter.status === 'cancelled' ||
    encounter.status === 'no_show'
  ) {
    return 0;
  }

  const waitingSorted = sortQueueEncounters(
    activeQueue.filter((e) =>
      ['in_consultation', 'waiting', 'checked_in', 'booked'].includes(e.status)
    )
  );
  const idx = waitingSorted.findIndex((e) => e.id === encounter.id);
  const positionAhead = idx >= 0 ? idx : waitingSorted.length;
  return positionAhead * avgMinutesPerPatient + getDoctorDelayMinutes(doctorStatus);
}

export const ENCOUNTER_STATUS_META: Record<
  EncounterStatus,
  { label: string; tone: 'neutral' | 'info' | 'warning' | 'success' | 'danger' | 'warm' }
> = {
  booked: { label: 'Booked', tone: 'neutral' },
  checked_in: { label: 'Checked In', tone: 'info' },
  waiting: { label: 'Waiting', tone: 'warning' },
  in_consultation: { label: 'In Consultation', tone: 'info' },
  sent_to_pharmacy: { label: 'At Pharmacy', tone: 'warm' },
  ready_to_bill: { label: 'Ready to Bill', tone: 'warning' },
  completed: { label: 'Completed', tone: 'success' },
  no_show: { label: 'No Show', tone: 'danger' },
  cancelled: { label: 'Cancelled', tone: 'danger' },
};
