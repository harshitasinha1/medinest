import React, { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Pill, ShieldCheck, Stethoscope, User } from 'lucide-react';
import { CLINIC_CONFIG } from '@/config/clinic';
import { ENV } from '@/config/env';
import { ROLE_HOME_ROUTE, type UserRole } from '@/config/permissions';
import { loginSchema, type LoginFormValues } from '@/types/schemas';
import { BrandLogo } from '@/components/common/BrandLogo';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { FormField, Input, Select } from '@/components/ui/FormControls';
import { useToast } from '@/components/ui/Toast';
import { useAuth } from '@/context/AuthContext';

const DEMO_ROLES: Array<{ role: UserRole; label: string; email: string; icon: React.ReactNode }> = [
  { role: 'doctor', label: 'Doctor', email: 'doctor@medinest.in', icon: <Stethoscope className="h-4 w-4" /> },
  { role: 'pharmacy', label: 'Pharmacy', email: 'pharmacy@medinest.in', icon: <Pill className="h-4 w-4" /> },
  { role: 'admin', label: 'Admin', email: 'admin@medinest.in', icon: <ShieldCheck className="h-4 w-4" /> },
  { role: 'patient', label: 'Patient', email: 'patient@medinest.in', icon: <User className="h-4 w-4" /> },
];

export const LoginPage: React.FC = () => {
  const { login, register: registerAccount, switchDemoRole } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const toast = useToast();
  const from = (location.state as { from?: string } | null)?.from;

  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [regForm, setRegForm] = useState({
    name: '',
    email: '',
    phone: '',
    password: '',
    gender: 'female' as 'female' | 'male' | 'other',
    dob: '1994-01-01',
  });
  const [regLoading, setRegLoading] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: ENV.useMocks ? 'doctor@medinest.in' : '', password: '' },
  });

  const onSubmit = async (values: LoginFormValues) => {
    try {
      const user = await login(values.email, values.password);
      toast.success(`Welcome back, ${user.name}`);
      navigate(from || ROLE_HOME_ROUTE[user.role], { replace: true });
    } catch (err) {
      toast.error('Sign in failed', err instanceof Error ? err.message : 'Check credentials.');
    }
  };

  const onSignUp = async (e: React.FormEvent) => {
    e.preventDefault();
    setRegLoading(true);
    try {
      const user = await registerAccount(regForm);
      toast.success('Account created!', `Welcome to ${CLINIC_CONFIG.brand.name}, ${user.name}`);
      navigate('/patient', { replace: true });
    } catch (err) {
      toast.error('Sign up failed', err instanceof Error ? err.message : 'Check your details.');
    } finally {
      setRegLoading(false);
    }
  };

  const quickLogin = async (role: UserRole) => {
    try {
      const user = await switchDemoRole(role);
      toast.success(`Signed in as ${user.name}`, `Portal: ${role}`);
      navigate(ROLE_HOME_ROUTE[role], { replace: true });
    } catch (err) {
      toast.error('Unable to switch role', err instanceof Error ? err.message : undefined);
    }
  };

  return (
    <div className="grid min-h-screen lg:grid-cols-12">
      <div className="hidden lg:flex lg:col-span-5 flex-col justify-between bg-sidebar p-12 text-ink-inverse relative overflow-hidden">
        <div className="pointer-events-none absolute -bottom-24 -left-16 h-72 w-72 rounded-full bg-warm/20 blur-3xl" />
        <Link to="/" className="relative z-10"><BrandLogo inverted /></Link>
        <div className="relative z-10 space-y-5">
          <p className="font-serif text-4xl font-semibold leading-tight">
            One calm workspace for doctor, pharmacy, and family.
          </p>
          <p className="text-sm leading-relaxed text-ink-inverse/70">
            Protected with JWT access tokens, rotating httpOnly refresh cookies, and strict server-side role permissions.
          </p>
        </div>
        <p className="relative z-10 text-xs text-ink-inverse/55">
          {CLINIC_CONFIG.contact.addressLine1}, {CLINIC_CONFIG.contact.addressLine2}
        </p>
      </div>

      <div className="lg:col-span-7 flex flex-col items-center justify-center px-5 py-12 sm:px-10">
        <div className="mb-6 lg:hidden"><Link to="/"><BrandLogo /></Link></div>
        <div className="w-full max-w-md space-y-6">
          <div>
            <h1 className="font-serif text-3xl font-semibold text-ink">
              {mode === 'signin' ? `Sign in to ${CLINIC_CONFIG.brand.name}` : 'Create Patient Account'}
            </h1>
            <p className="mt-1.5 text-sm text-ink-secondary">
              {mode === 'signin'
                ? 'Access your clinic workspace or personal health records.'
                : 'Register once to book visits, view prescriptions, and track live waits.'}
            </p>
          </div>

          <div className="inline-flex rounded-full border border-line bg-surface p-1 shadow-card">
            <button
              type="button"
              onClick={() => setMode('signin')}
              className={`rounded-full px-4 py-1.5 text-xs font-semibold transition-all ${
                mode === 'signin' ? 'bg-primary text-ink-inverse' : 'text-ink-secondary hover:text-ink'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => setMode('signup')}
              className={`rounded-full px-4 py-1.5 text-xs font-semibold transition-all ${
                mode === 'signup' ? 'bg-primary text-ink-inverse' : 'text-ink-secondary hover:text-ink'
              }`}
            >
              Patient Sign Up
            </button>
          </div>

          {mode === 'signin' ? (
            <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
              <FormField label="Email" required error={errors.email?.message}>
                <Input {...register('email')} type="email" autoComplete="email" placeholder="you@clinic.in" />
              </FormField>
              <FormField label="Password" required error={errors.password?.message}>
                <Input {...register('password')} type="password" autoComplete="current-password" placeholder="••••••••" />
              </FormField>
              <Button type="submit" size="lg" loading={isSubmitting} className="w-full">Sign In</Button>
            </form>
          ) : (
            <form onSubmit={onSignUp} className="space-y-3.5">
              <FormField label="Full Name" required>
                <Input required value={regForm.name} onChange={(e) => setRegForm((f) => ({ ...f, name: e.target.value }))} placeholder="Your full name" />
              </FormField>
              <div className="grid gap-3 sm:grid-cols-2">
                <FormField label="Email" required>
                  <Input required type="email" value={regForm.email} onChange={(e) => setRegForm((f) => ({ ...f, email: e.target.value }))} placeholder="you@example.com" />
                </FormField>
                <FormField label="Phone" required>
                  <Input required value={regForm.phone} onChange={(e) => setRegForm((f) => ({ ...f, phone: e.target.value }))} placeholder="+91 98XXX XXXXX" />
                </FormField>
                <FormField label="Gender" required>
                  <Select
                    value={regForm.gender}
                    onChange={(e) => setRegForm((f) => ({ ...f, gender: e.target.value as 'female' | 'male' | 'other' }))}
                    options={[
                      { value: 'female', label: 'Female' },
                      { value: 'male', label: 'Male' },
                      { value: 'other', label: 'Other' },
                    ]}
                  />
                </FormField>
                <FormField label="Date of Birth" required>
                  <Input required type="date" value={regForm.dob} onChange={(e) => setRegForm((f) => ({ ...f, dob: e.target.value }))} />
                </FormField>
              </div>
              <FormField label="Password" required hint="Minimum 8 characters.">
                <Input required minLength={8} type="password" value={regForm.password} onChange={(e) => setRegForm((f) => ({ ...f, password: e.target.value }))} placeholder="Choose a strong password" />
              </FormField>
              <Button type="submit" size="lg" loading={regLoading} className="w-full">Create Account</Button>
            </form>
          )}

          {ENV.enableDemoRoleSwitch && mode === 'signin' && (
            <div className="rounded-[22px] border border-line bg-surface p-5 shadow-card">
              <div className="mb-3 flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-muted">
                  Quick Role Switch (Demo Only)
                </span>
                <Badge tone="warm">{ENV.useMocks ? 'Mock Mode' : 'Dev API'}</Badge>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                {DEMO_ROLES.map((item) => (
                  <button
                    key={item.role}
                    type="button"
                    onClick={() => quickLogin(item.role)}
                    className="flex items-center gap-2.5 rounded-2xl border border-line bg-canvas px-3.5 py-2.5 text-left text-xs hover:border-primary hover:bg-primary-soft/60 transition-colors"
                  >
                    <span className="text-primary">{item.icon}</span>
                    <div className="min-w-0">
                      <div className="font-semibold text-ink">{item.label}</div>
                      <div className="truncate text-[10px] text-ink-muted">{item.email}</div>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          <Link to="/" className="inline-block text-xs font-medium text-ink-secondary hover:text-ink">
            ← Back to clinic home
          </Link>
        </div>
      </div>
    </div>
  );
};
