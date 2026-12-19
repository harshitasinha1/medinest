import React from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Mail, MapPin, Phone } from 'lucide-react';
import { CLINIC_CONFIG } from '@/config/clinic';
import { contactSchema, type ContactFormValues } from '@/types/schemas';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { FormField, Input, Textarea } from '@/components/ui/FormControls';
import { useToast } from '@/components/ui/Toast';

export const ContactPage: React.FC = () => {
  const toast = useToast();
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<ContactFormValues>({ resolver: zodResolver(contactSchema) });

  const onSubmit = async () => {
    await new Promise((r) => setTimeout(r, 300));
    toast.success('Message sent', 'Our clinic desk will reach out shortly.');
    reset();
  };

  return (
    <div className="mx-auto max-w-content px-4 py-12 sm:px-6">
      <div className="mb-8">
        <Badge tone="primary">Contact</Badge>
        <h1 className="mt-2 font-serif text-4xl font-semibold text-ink">Reach our clinic desk</h1>
      </div>
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="lg:col-span-5 space-y-4">
          <Card>
            <div className="flex items-start gap-3">
              <MapPin className="mt-0.5 h-5 w-5 text-primary" />
              <div>
                <h2 className="text-sm font-semibold text-ink">Address</h2>
                <p className="mt-1 text-sm text-ink-secondary">
                  {CLINIC_CONFIG.contact.addressLine1}<br />
                  {CLINIC_CONFIG.contact.addressLine2}
                </p>
                <p className="mt-2 text-xs text-ink-muted">{CLINIC_CONFIG.contact.mapNote}</p>
              </div>
            </div>
          </Card>
          <Card>
            <div className="flex items-start gap-3">
              <Phone className="mt-0.5 h-5 w-5 text-primary" />
              <div>
                <h2 className="text-sm font-semibold text-ink">Phone</h2>
                <p className="mt-1 text-sm text-ink-secondary tabular-nums">{CLINIC_CONFIG.contact.phone}</p>
                <p className="text-xs text-warm tabular-nums">Urgent: {CLINIC_CONFIG.contact.emergencyPhone}</p>
              </div>
            </div>
          </Card>
          <Card>
            <div className="flex items-start gap-3">
              <Mail className="mt-0.5 h-5 w-5 text-primary" />
              <div>
                <h2 className="text-sm font-semibold text-ink">Email</h2>
                <p className="mt-1 text-sm text-ink-secondary">{CLINIC_CONFIG.contact.email}</p>
              </div>
            </div>
          </Card>
        </div>

        <Card className="lg:col-span-7">
          <h2 className="font-display text-lg font-semibold text-ink mb-4">Send a quick inquiry</h2>
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField label="Full Name" required error={errors.name?.message}>
                <Input {...register('name')} placeholder="Your name" />
              </FormField>
              <FormField label="Phone Number" required error={errors.phone?.message}>
                <Input {...register('phone')} placeholder="+91 98XXX XXXXX" />
              </FormField>
            </div>
            <FormField label="Email (optional)" error={errors.email?.message}>
              <Input {...register('email')} type="email" placeholder="you@example.com" />
            </FormField>
            <FormField label="Message" required error={errors.message?.message}>
              <Textarea {...register('message')} rows={4} placeholder="How can we help you?" />
            </FormField>
            <Button type="submit" loading={isSubmitting}>Send Message</Button>
          </form>
        </Card>
      </div>
    </div>
  );
};
