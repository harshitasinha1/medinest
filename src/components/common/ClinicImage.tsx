import React, { useState } from 'react';
import { HeartPulse, Stethoscope, Pill } from 'lucide-react';

export const ClinicImage: React.FC<{
  src: string;
  alt: string;
  fallbackKind?: 'hero' | 'doctor' | 'pharmacy';
  className?: string;
}> = ({ src, alt, fallbackKind = 'hero', className = '' }) => {
  const [failed, setFailed] = useState(false);

  if (!failed) {
    return (
      <img
        src={src}
        alt={alt}
        onError={() => setFailed(true)}
        className={`object-cover ${className}`}
      />
    );
  }

  return (
    <div
      className={`relative flex flex-col items-center justify-center overflow-hidden bg-gradient-to-br from-sidebar via-accent to-primary p-8 text-center text-ink-inverse ${className}`}
      role="img"
      aria-label={alt}
    >
      <div className="absolute -right-12 -top-12 h-48 w-48 rounded-full bg-white/10" />
      <div className="absolute -bottom-16 -left-10 h-56 w-56 rounded-full bg-warm/25" />
      <div className="relative z-10 flex flex-col items-center gap-3">
        <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-white/15 backdrop-blur-sm">
          {fallbackKind === 'doctor' ? (
            <Stethoscope className="h-8 w-8" />
          ) : fallbackKind === 'pharmacy' ? (
            <Pill className="h-8 w-8" />
          ) : (
            <HeartPulse className="h-8 w-8" />
          )}
        </div>
        <p className="font-serif text-xl font-medium">{alt}</p>
        <p className="max-w-xs text-xs text-ink-inverse/75">
          Add a local photo at <code className="rounded bg-black/20 px-1.5 py-0.5">{src}</code> to display here.
        </p>
      </div>
    </div>
  );
};
