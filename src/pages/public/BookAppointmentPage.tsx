import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { format } from 'date-fns';
import { CheckCircle2, Clock } from 'lucide-react';
import { CLINIC_CONFIG, formatMoney } from '@/config/clinic';
import { CLINIC_SLOTS, formatSlotTime } from '@/domain/slots';
import { services } from '@/services';
import { bookingSchema, type BookingFormValues } from '@/types/schemas';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { FormField, Input, Select, Textarea } from '@/components/ui/FormControls';
import { useToast } from '@/components/ui/Toast';
import { useAuth } from '@/context/AuthContext';
import { notifyDataChanged, useAsyncData } from '@/hooks/useClinicData';
import type { Encounter } from '@/types/models';

export const BookAppointmentPage: React.FC = () => {
  const { user, actor } = useAuth();
  const toast = useToast();
  const [bookedSlots, setBookedSlots] = useState<string[]>([]);
  const [confirmed, setConfirmed] = useState<Encounter | null>(null);
  const [loadingSlots, setLoadingSlots] = useState(false);

  const isStaff = user?.role === 'doctor' || user?.role === 'admin' || user?.role === 'pharmacy';
  const { data: patientsRes } = useAsyncData(
    () => services.patients.list({ limit: 100 }),
    [user?.id],
    { enabled: isStaff }
  );
  const patients = patientsRes?.data ?? [];
  const defaultPatientId = user?.linkedPatientId ?? '';

  const {
    register,
    watch,
    setValue,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<BookingFormValues>({
    resolver: zodResolver(bookingSchema),
    defaultValues: {
      patientMode: user?.linkedPatientId ? 'existing' : 'new',
      patientId: defaultPatientId,
      visitType: 'new',
      scheduledDate: format(new Date(), 'yyyy-MM-dd'),
      slotTime: '',
      gender: 'female',
      reason: '',
    },
  });

  const selectedDate = watch('scheduledDate');
  const selectedSlot = watch('slotTime');
  const patientMode = watch('patientMode');
  const visitType = watch('visitType');

  useEffect(() => {
    let active = true;
    setLoadingSlots(true);
    services.encounters
      .getBookedSlots(selectedDate)
      .then((slots) => {
        if (active) setBookedSlots(slots);
      })
      .finally(() => {
        if (active) setLoadingSlots(false);
      });
    return () => {
      active = false;
    };
  }, [selectedDate]);

  const onSubmit = async (values: BookingFormValues) => {
    try {
      const res = await services.encounters.book(values, actor ?? undefined);
      notifyDataChanged();
      setConfirmed(res.data);
      toast.success('Appointment booked!', `Your queue token is #${res.data.tokenNo}`);
    } catch (err) {
      toast.error('Booking failed', err instanceof Error ? err.message : 'Please try another slot.');
    }
  };

  if (confirmed) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 sm:px-6">
        <Card className="text-center p-8 space-y-4">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-status-success-bg text-status-success">
            <CheckCircle2 className="h-8 w-8" />
          </div>
          <h1 className="font-serif text-3xl font-semibold text-ink">Appointment Confirmed</h1>
          <p className="text-sm text-ink-secondary">
            Token <strong className="text-ink tabular-nums">#{confirmed.tokenNo}</strong> is booked for{' '}
            <strong className="text-ink tabular-nums">{confirmed.scheduledDate}</strong> at{' '}
            <strong className="text-ink tabular-nums">{formatSlotTime(confirmed.slotTime)}</strong>.
          </p>
          <p className="text-xs text-ink-muted">
            Your visit is now visible in the Doctor&apos;s queue in real time.
          </p>
          <div className="flex flex-wrap justify-center gap-2 pt-3">
            <Link to="/queue-display">
              <Button variant="outline">View Live Queue</Button>
            </Link>
            <Button onClick={() => setConfirmed(null)}>Book Another</Button>
          </div>
        </Card>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-content px-4 py-12 sm:px-6">
      <div className="mb-8 max-w-2xl">
        <Badge tone="primary">Online Booking</Badge>
        <h1 className="mt-2 font-serif text-4xl font-semibold text-ink">Book an appointment</h1>
        <p className="mt-2 text-sm text-ink-secondary">
          Live slot availability synced with today&apos;s clinic queue. Walk-ins are also welcome during clinic hours.
        </p>
      </div>

      <form onSubmit={handleSubmit(onSubmit)} className="grid gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-8 space-y-5">
          {/* New vs Returning (Staff or logged-in Patient only) */}
          {(isStaff || Boolean(user?.linkedPatientId)) && (
            <div className="flex flex-wrap gap-2">
              {(['new', 'existing'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setValue('patientMode', mode)}
                  className={`rounded-control border px-4 py-2 text-sm font-medium transition-colors ${
                    patientMode === mode
                      ? 'border-primary bg-primary-soft text-primary'
                      : 'border-line bg-surface text-ink-secondary hover:bg-subtle'
                  }`}
                >
                  {mode === 'new' ? 'New Patient' : 'Returning Patient'}
                </button>
              ))}
            </div>
          )}

          {patientMode === 'existing' && isStaff ? (
            <FormField label="Select Patient Record" required>
              <Select
                {...register('patientId')}
                placeholder="Select patient..."
                options={patients.map((p) => ({ value: p.id, label: `${p.name} (${p.uhid})` }))}
              />
            </FormField>
          ) : patientMode === 'existing' && user?.linkedPatientId ? (
            <div className="rounded-control border border-line bg-canvas px-4 py-3 text-sm text-ink">
              Booking for your account: <strong>{user.name}</strong>
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField label="Full Name" required error={errors.patientName?.message}>
                <Input {...register('patientName')} placeholder="e.g. Rohan Mehta" />
              </FormField>
              <FormField label="Phone Number" required error={errors.phone?.message}>
                <Input {...register('phone')} placeholder="+91 98XXX XXXXX" />
              </FormField>
              <FormField label="Gender">
                <Select
                  {...register('gender')}
                  options={[
                    { value: 'female', label: 'Female' },
                    { value: 'male', label: 'Male' },
                    { value: 'other', label: 'Other' },
                  ]}
                />
              </FormField>
              <FormField label="Date of Birth">
                <Input {...register('dob')} type="date" />
              </FormField>
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label="Appointment Date" required error={errors.scheduledDate?.message}>
              <Input {...register('scheduledDate')} type="date" min={format(new Date(), 'yyyy-MM-dd')} />
            </FormField>
            <FormField label="Visit Type" required>
              <Select
                {...register('visitType')}
                options={[
                  { value: 'new', label: `New Consultation (${formatMoney(CLINIC_CONFIG.fees.newConsultation)})` },
                  { value: 'follow_up', label: `Follow-up (${formatMoney(CLINIC_CONFIG.fees.followUp)})` },
                  { value: 'priority', label: `Priority / Urgent (${formatMoney(CLINIC_CONFIG.fees.priorityConsultation)})` },
                ]}
              />
            </FormField>
          </div>

          <FormField label="Select Time Slot" required error={errors.slotTime?.message}>
            {loadingSlots ? (
              <p className="text-xs text-ink-muted">Checking slot availability...</p>
            ) : (
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
                {CLINIC_SLOTS.map((slot) => {
                  const taken = bookedSlots.includes(slot);
                  const active = selectedSlot === slot;
                  return (
                    <button
                      key={slot}
                      type="button"
                      disabled={taken}
                      onClick={() => setValue('slotTime', slot, { shouldValidate: true })}
                      className={`rounded-control border px-2 py-2 text-xs font-medium tabular-nums transition-colors ${
                        taken
                          ? 'cursor-not-allowed border-line bg-subtle text-ink-muted line-through'
                          : active
                            ? 'border-primary bg-primary text-white'
                            : 'border-line bg-surface text-ink hover:border-primary hover:bg-primary-soft/50'
                      }`}
                    >
                      {formatSlotTime(slot)}
                    </button>
                  );
                })}
              </div>
            )}
          </FormField>

          <FormField label="Reason for Visit" required error={errors.reason?.message}>
            <Textarea {...register('reason')} rows={3} placeholder="Briefly describe symptoms or follow-up need" />
          </FormField>

          <p className="text-[11px] text-ink-muted leading-relaxed">
            By confirming, you consent to {CLINIC_CONFIG.brand.name} storing your contact and visit details solely for appointment scheduling and clinical care.
          </p>
          <Button type="submit" size="lg" loading={isSubmitting} className="w-full sm:w-auto">
            Confirm Appointment
          </Button>
        </Card>

        <div className="lg:col-span-4 space-y-4">
          <Card className="bg-subtle/50">
            <h2 className="font-display text-base font-semibold text-ink">Booking Summary</h2>
            <div className="mt-3 space-y-2 text-sm tabular-nums">
              <div className="flex justify-between"><span className="text-ink-secondary">Doctor</span><span className="font-medium text-ink">{CLINIC_CONFIG.doctor.name}</span></div>
              <div className="flex justify-between"><span className="text-ink-secondary">Date</span><span className="font-medium text-ink">{selectedDate}</span></div>
              <div className="flex justify-between"><span className="text-ink-secondary">Slot</span><span className="font-medium text-ink">{selectedSlot ? formatSlotTime(selectedSlot) : 'Not selected'}</span></div>
              <div className="flex justify-between border-t border-line pt-2">
                <span className="text-ink-secondary">Estimated Fee</span>
                <span className="font-bold text-primary">
                  {formatMoney(
                    visitType === 'follow_up'
                      ? CLINIC_CONFIG.fees.followUp
                      : visitType === 'priority'
                        ? CLINIC_CONFIG.fees.priorityConsultation
                        : CLINIC_CONFIG.fees.newConsultation
                  )}
                </span>
              </div>
            </div>
          </Card>
          <Card>
            <div className="flex items-start gap-2.5 text-xs text-ink-secondary">
              <Clock className="mt-0.5 h-4 w-4 shrink-0 text-warm" />
              <p>
                Strikethrough slots are already booked in the live queue store. Please arrive 10 minutes before your token time.
              </p>
            </div>
          </Card>
        </div>
      </form>
    </div>
  );
};
