import React from 'react';
import { Link } from 'react-router-dom';
import { Award, Calendar, Languages, ShieldCheck } from 'lucide-react';
import { CLINIC_CONFIG } from '@/config/clinic';
import { ClinicImage } from '@/components/common/ClinicImage';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';

export const AboutPage: React.FC = () => (
  <div className="mx-auto max-w-content px-4 py-12 sm:px-6">
    <div className="grid gap-10 lg:grid-cols-12 lg:items-start">
      <div className="lg:col-span-4">
        <div className="overflow-hidden rounded-2xl border border-line shadow-card">
          <ClinicImage
            src={CLINIC_CONFIG.images.doctorPortrait}
            alt={CLINIC_CONFIG.doctor.name}
            fallbackKind="doctor"
            className="aspect-[4/5] w-full"
          />
        </div>
      </div>
      <div className="lg:col-span-8 space-y-6">
        <div>
          <Badge tone="primary">About the Doctor</Badge>
          <h1 className="mt-2 font-serif text-4xl font-semibold text-ink">{CLINIC_CONFIG.doctor.name}</h1>
          <p className="mt-1 text-sm font-medium text-primary">{CLINIC_CONFIG.doctor.credentials}</p>
        </div>
        <p className="text-base leading-relaxed text-ink-secondary">{CLINIC_CONFIG.doctor.bio}</p>
        <div className="grid gap-4 sm:grid-cols-3">
          <Card padding="sm">
            <Award className="h-5 w-5 text-primary" />
            <div className="mt-2 font-display text-lg font-bold text-ink tabular-nums">{CLINIC_CONFIG.doctor.experienceYears}+ yrs</div>
            <div className="text-xs text-ink-muted">Clinical experience</div>
          </Card>
          <Card padding="sm">
            <ShieldCheck className="h-5 w-5 text-primary" />
            <div className="mt-2 font-display text-sm font-bold text-ink tabular-nums">{CLINIC_CONFIG.doctor.registrationNo}</div>
            <div className="text-xs text-ink-muted">Medical Council Reg.</div>
          </Card>
          <Card padding="sm">
            <Languages className="h-5 w-5 text-primary" />
            <div className="mt-2 font-display text-sm font-bold text-ink">{CLINIC_CONFIG.doctor.languages.join(', ')}</div>
            <div className="text-xs text-ink-muted">Spoken languages</div>
          </Card>
        </div>
        <Card className="bg-subtle/50">
          <h2 className="font-display text-base font-semibold text-ink">Care Philosophy</h2>
          <ul className="mt-3 space-y-2 text-sm text-ink-secondary">
            <li>• Evidence-based medicine with minimal unnecessary prescriptions.</li>
            <li>• Clear written instructions and printed A4 prescriptions after every visit.</li>
            <li>• Safety-first allergy screening and expiry-verified FEFO pharmacy dispensing.</li>
          </ul>
        </Card>
        <Link to="/book">
          <Button size="lg" leftIcon={<Calendar className="h-4 w-4" />}>
            Schedule a Consultation
          </Button>
        </Link>
      </div>
    </div>
  </div>
);

export const ServicesPage: React.FC = () => (
  <div className="mx-auto max-w-content px-4 py-12 sm:px-6">
    <div className="mb-10 max-w-2xl">
      <Badge tone="primary">Services & Care</Badge>
      <h1 className="mt-2 font-serif text-4xl font-semibold text-ink">Comprehensive neighborhood healthcare</h1>
      <p className="mt-2 text-sm text-ink-secondary sm:text-base">
        Transparent consultation durations and fees with direct integration into our in-house pharmacy.
      </p>
    </div>
    <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
      {CLINIC_CONFIG.services.map((svc) => (
        <Card key={svc.id} className="flex flex-col justify-between gap-4">
          <div>
            <h2 className="font-display text-lg font-semibold text-ink">{svc.title}</h2>
            <p className="mt-2 text-sm leading-relaxed text-ink-secondary">{svc.description}</p>
          </div>
          <div className="flex items-center justify-between border-t border-line pt-3 text-xs tabular-nums">
            <span className="text-ink-muted">Typical visit: {svc.duration}</span>
            <span className="font-semibold text-primary">
              {svc.fee > 0 ? formatMoneySafe(svc.fee) : 'MRP basis'}
            </span>
          </div>
        </Card>
      ))}
    </div>
  </div>
);

function formatMoneySafe(val: number): string {
  return new Intl.NumberFormat(CLINIC_CONFIG.locale.code, {
    style: 'currency',
    currency: CLINIC_CONFIG.locale.currency,
    maximumFractionDigits: 0,
  }).format(val);
}

export const TimingsPage: React.FC = () => (
  <div className="mx-auto max-w-content px-4 py-12 sm:px-6">
    <div className="mb-8">
      <Badge tone="primary">Timings & Fees</Badge>
      <h1 className="mt-2 font-serif text-4xl font-semibold text-ink">Clinic hours & consultation fees</h1>
    </div>
    <div className="grid gap-6 lg:grid-cols-2">
      <Card>
        <h2 className="font-display text-lg font-semibold text-ink mb-4">Weekly Consultation Hours</h2>
        <div className="divide-y divide-line">
          {CLINIC_CONFIG.timings.schedule.map((row) => (
            <div key={row.day} className="flex flex-col justify-between gap-1 py-3 sm:flex-row sm:items-center">
              <span className="font-medium text-ink">{row.day}</span>
              <div className="text-sm text-ink-secondary tabular-nums sm:text-right">
                <div>{row.morning}</div>
                {row.evening !== 'Closed' && <div className="text-xs text-ink-muted">{row.evening}</div>}
              </div>
            </div>
          ))}
        </div>
      </Card>
      <Card>
        <h2 className="font-display text-lg font-semibold text-ink mb-4">Standard Consultation Fees</h2>
        <div className="divide-y divide-line tabular-nums">
          <div className="flex justify-between py-3 text-sm">
            <span className="text-ink-secondary">New Consultation</span>
            <span className="font-semibold text-ink">{formatMoneySafe(CLINIC_CONFIG.fees.newConsultation)}</span>
          </div>
          <div className="flex justify-between py-3 text-sm">
            <span className="text-ink-secondary">Follow-up (within {CLINIC_CONFIG.fees.followUpWindowDays} days)</span>
            <span className="font-semibold text-ink">{formatMoneySafe(CLINIC_CONFIG.fees.followUp)}</span>
          </div>
          <div className="flex justify-between py-3 text-sm">
            <span className="text-ink-secondary">Priority / Urgent Squeeze-in</span>
            <span className="font-semibold text-ink">{formatMoneySafe(CLINIC_CONFIG.fees.priorityConsultation)}</span>
          </div>
        </div>
        <p className="mt-4 text-xs text-ink-muted">
          Healthcare consultations are {CLINIC_CONFIG.locale.taxLabel}-exempt. Pharmacy items carry standard {CLINIC_CONFIG.locale.taxLabel} ({Math.round(CLINIC_CONFIG.locale.pharmacyTaxRate * 100)}%).
        </p>
      </Card>
    </div>
  </div>
);
