'use client';

import { motion } from 'framer-motion';
import { Zap, ShieldCheck, Crosshair, RefreshCw, ArrowRight, ArrowLeft, CheckCircle2 } from 'lucide-react';

interface ScanType {
  id: string;
  name: string;
  description: string;
  duration: string;
  intensity: string;
  threads: string;
  icon: any;
  color: string;
  badge: string;
}

const scanTypes: ScanType[] = [
  {
    id: 'quick',
    name: 'Quick Recon Scan',
    description: 'Fast perimeter reconnaissance. Checks security headers, TLS configuration, and top injection surfaces.',
    duration: '~2-5 mins',
    intensity: 'Standard',
    threads: '5 Concurrent',
    icon: Zap,
    color: 'from-cyan-500/20 to-blue-500/20 border-cyan-500/40 text-cyan-400',
    badge: 'Lightweight'
  },
  {
    id: 'deep',
    name: 'Full Enterprise DAST',
    description: 'Complete VAPT suite. JS-rendering crawler, OAST blind detection, statistical SQLi, stored XSS, SSRF, & CVE matching.',
    duration: '~15-30 mins',
    intensity: 'Aggressive',
    threads: '10 Concurrent',
    icon: ShieldCheck,
    color: 'from-blue-500/20 to-purple-500/20 border-blue-500/50 text-blue-400',
    badge: 'Recommended'
  },
  {
    id: 'zero-day',
    name: 'Zero-Day AI Hunter',
    description: 'Advanced behavioral heuristics. Tests second-order injection, deserialization, race conditions, & memory corruption patterns.',
    duration: '~45-60 mins',
    intensity: 'Maximum',
    threads: '15 Concurrent',
    icon: Crosshair,
    color: 'from-purple-500/20 to-pink-500/20 border-purple-500/50 text-purple-400',
    badge: 'Deep Audit'
  },
  {
    id: 'continuous',
    name: 'Continuous Sentinel',
    description: 'Scheduled autonomous monitoring. Tracks perimeter drift, TLS expirations, and newly disclosed CVE vulnerabilities.',
    duration: 'Recurring 24h',
    intensity: 'Passive / Active',
    threads: 'Background',
    icon: RefreshCw,
    color: 'from-emerald-500/20 to-teal-500/20 border-emerald-500/50 text-emerald-400',
    badge: 'Standing Job'
  }
];

interface ScanTypeSelectorProps {
  selectedType: string;
  onUpdate: (type: string) => void;
  onNext: () => void;
  onBack: () => void;
}

export default function ScanTypeSelector({ selectedType, onUpdate, onNext, onBack }: ScanTypeSelectorProps) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 15 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -15 }}
      transition={{ duration: 0.3 }}
      className="space-y-6"
    >
      {/* Console Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between border-b border-cyan-500/20 pb-4 gap-2">
        <div>
          <h2 className="text-2xl font-bold bg-gradient-to-r from-white via-cyan-100 to-cyan-300 bg-clip-text text-transparent tracking-wide">
            Tactical Scan Profile
          </h2>
          <p className="text-slate-400 text-xs mt-1">
            Select the probe depth, payload intensity, and assessment methodology
          </p>
        </div>

        <div className="text-[11px] font-mono text-cyan-300 bg-slate-950 px-3 py-1.5 rounded-full border border-cyan-500/30">
          PROFILE: {selectedType.toUpperCase() || 'DEFAULT'}
        </div>
      </div>

      {/* Grid of Profile Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {scanTypes.map((type) => {
          const isSelected = selectedType === type.id;
          const Icon = type.icon;

          return (
            <motion.div
              key={type.id}
              onClick={() => onUpdate(type.id)}
              whileHover={{ y: -3, scale: 1.01 }}
              whileTap={{ scale: 0.99 }}
              className={`relative rounded-xl p-5 border cursor-pointer transition-all overflow-hidden ${
                isSelected
                  ? 'bg-slate-900/90 border-cyan-400 shadow-xl shadow-cyan-500/20 ring-1 ring-cyan-400'
                  : 'bg-slate-950/60 border-slate-800 hover:border-slate-700 hover:bg-slate-900/50'
              }`}
            >
              {/* Corner accent glow for selected item */}
              {isSelected && (
                <div className="absolute top-0 right-0 w-24 h-24 bg-gradient-to-bl from-cyan-500/20 to-transparent rounded-bl-full pointer-events-none" />
              )}

              <div className="flex items-start gap-4">
                <div className={`p-3 rounded-xl bg-slate-900 border ${type.color} shrink-0`}>
                  <Icon className="w-6 h-6" />
                </div>

                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <h3 className="text-base font-bold text-white tracking-wide">{type.name}</h3>
                    <span className={`text-[10px] font-mono px-2 py-0.5 rounded-full border ${type.color}`}>
                      {type.badge}
                    </span>
                  </div>

                  <p className="text-slate-400 text-xs leading-relaxed mb-3">
                    {type.description}
                  </p>

                  {/* Micro Telemetry Tags */}
                  <div className="flex flex-wrap items-center gap-2 text-[10px] font-mono text-slate-400 pt-2 border-t border-slate-800/80">
                    <span className="bg-slate-900 px-2 py-0.5 rounded border border-slate-800 text-cyan-300">
                      ⏱ {type.duration}
                    </span>
                    <span className="bg-slate-900 px-2 py-0.5 rounded border border-slate-800 text-purple-300">
                      ⚡ {type.intensity}
                    </span>
                    <span className="bg-slate-900 px-2 py-0.5 rounded border border-slate-800 text-slate-300">
                      ⚙ {type.threads}
                    </span>
                  </div>
                </div>

                {isSelected && (
                  <div className="text-cyan-400 shrink-0">
                    <CheckCircle2 className="w-5 h-5" />
                  </div>
                )}
              </div>
            </motion.div>
          );
        })}
      </div>

      {/* Navigation Footer */}
      <div className="flex justify-between items-center pt-2">
        <motion.button
          onClick={onBack}
          className="px-6 py-3 rounded-xl font-mono text-xs font-semibold text-slate-300 bg-slate-900/80 hover:bg-slate-800 border border-slate-700 transition-all flex items-center gap-2"
          whileHover={{ scale: 1.02 }}
          whileTap={{ scale: 0.98 }}
        >
          <ArrowLeft className="w-4 h-4" />
          <span>BACK</span>
        </motion.button>

        <motion.button
          onClick={onNext}
          className="px-8 py-3.5 rounded-xl font-bold font-mono text-sm tracking-wide bg-gradient-to-r from-cyan-500 via-blue-600 to-cyan-500 bg-[length:200%_auto] text-white shadow-lg shadow-cyan-500/40 hover:shadow-cyan-500/70 flex items-center gap-2 transition-all cursor-pointer"
          whileHover={{ scale: 1.03 }}
          whileTap={{ scale: 0.97 }}
        >
          <span>CONFIGURE MODULES</span>
          <ArrowRight className="w-4 h-4" />
        </motion.button>
      </div>
    </motion.div>
  );
}
