'use client';

import { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Globe, Shield, Sparkles, CheckCircle2, AlertTriangle, ArrowRight, Server, Radio } from 'lucide-react';

interface DomainInputProps {
  domain: string;
  onUpdate: (domain: string) => void;
  onNext: () => void;
}

export default function DomainInput({ domain, onUpdate, onNext }: DomainInputProps) {
  const [isValid, setIsValid] = useState(false);
  const [error, setError] = useState('');
  const [protocol, setProtocol] = useState<'https' | 'http' | 'auto'>('auto');
  const [parsedHost, setParsedHost] = useState('');

  const validateTarget = (value: string) => {
    const trimmed = value.trim();
    if (!trimmed) {
      setError('');
      setIsValid(false);
      setParsedHost('');
      return false;
    }

    try {
      if (/^https?:\/\//i.test(trimmed)) {
        const parsed = new URL(trimmed);
        setProtocol(parsed.protocol.replace(':', '') as 'https' | 'http');
        setParsedHost(parsed.hostname);
        setError('');
        setIsValid(true);
        return true;
      }

      const domainRegex = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9][a-z0-9-]{0,61}[a-z0-9]$/i;
      const ipRegex = /^(?:\d{1,3}\.){3}\d{1,3}(?::\d+)?$/;
      const localhostRegex = /^localhost(?::\d+)?$/i;

      if (domainRegex.test(trimmed) || ipRegex.test(trimmed) || localhostRegex.test(trimmed)) {
        setProtocol('https');
        setParsedHost(trimmed);
        setError('');
        setIsValid(true);
        return true;
      }
    } catch {
      // Invalid format
    }

    setError('Target must be a valid domain, IP address, or complete URL');
    setIsValid(false);
    setParsedHost('');
    return false;
  };

  useEffect(() => {
    if (domain) validateTarget(domain);
  }, []);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    onUpdate(val);
    validateTarget(val);
  };

  const handleQuickSelect = (url: string) => {
    onUpdate(url);
    validateTarget(url);
  };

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
          <div className="flex items-center gap-2">
            <span className="p-1.5 rounded-lg bg-cyan-500/10 border border-cyan-500/30 text-cyan-400">
              <Globe className="w-5 h-5 animate-pulse" />
            </span>
            <h2 className="text-2xl font-bold bg-gradient-to-r from-white via-cyan-100 to-cyan-300 bg-clip-text text-transparent tracking-wide">
              Target Vector Acquisition
            </h2>
          </div>
          <p className="text-slate-400 text-xs mt-1">
            Specify the web application endpoint, portal URL, or domain to inject security assessment probes
          </p>
        </div>

        {/* Live HUD telemetry pill */}
        <div className="flex items-center gap-2 self-start md:self-auto bg-slate-950/80 px-3 py-1.5 rounded-full border border-cyan-500/30 text-[11px] font-mono text-cyan-300">
          <span className="w-2 h-2 rounded-full bg-cyan-400 animate-ping" />
          <span>RADAR: SCANNING SENSOR READY</span>
        </div>
      </div>

      {/* Main Input Display with HUD Corner Brackets */}
      <div className="relative group">
        {/* Ambient Glow */}
        <motion.div
          className="absolute -inset-1 bg-gradient-to-r from-cyan-500/30 via-blue-500/20 to-purple-500/30 rounded-xl blur-lg opacity-70 group-hover:opacity-100 transition-opacity"
          animate={{
            opacity: [0.5, 0.8, 0.5],
          }}
          transition={{ duration: 3, repeat: Infinity }}
        />

        {/* HUD Frame */}
        <div className="relative bg-slate-950/90 backdrop-blur-2xl border-2 border-cyan-500/40 rounded-xl p-5 shadow-2xl overflow-hidden">
          {/* Laser Scanline Beam */}
          <motion.div
            className="absolute top-0 bottom-0 w-32 bg-gradient-to-r from-transparent via-cyan-400/15 to-transparent pointer-events-none"
            animate={{ left: ['-10%', '110%'] }}
            transition={{ duration: 3, repeat: Infinity, ease: 'linear' }}
          />

          {/* Corner HUD Reticles */}
          <span className="absolute top-1.5 left-2 text-cyan-500/60 font-mono text-[10px] select-none">┌ TARGET_INPUT</span>
          <span className="absolute top-1.5 right-2 text-cyan-500/60 font-mono text-[10px] select-none">PORT: AUTO ┐</span>
          <span className="absolute bottom-1.5 left-2 text-cyan-500/60 font-mono text-[10px] select-none">└ DAST_PROBE</span>
          <span className="absolute bottom-1.5 right-2 text-cyan-500/60 font-mono text-[10px] select-none">SECORA_v2.4 ┘</span>

          <div className="flex items-center gap-3 pt-3 pb-2">
            <div className="relative flex-1">
              <input
                type="text"
                value={domain}
                onChange={handleChange}
                placeholder="https://erc.apems.in/AmbulanceWeb/Ambulance/Login or example.com"
                className="w-full bg-slate-900/90 border border-slate-700/80 rounded-lg px-4 py-3.5 text-cyan-200 text-sm md:text-base font-mono focus:outline-none focus:border-cyan-400 focus:ring-2 focus:ring-cyan-500/30 placeholder:text-slate-600 transition-all shadow-inner"
                autoFocus
              />
            </div>

            {isValid && (
              <motion.div
                initial={{ scale: 0, rotate: -90 }}
                animate={{ scale: 1, rotate: 0 }}
                className="flex items-center gap-1.5 px-3 py-2 bg-emerald-500/10 border border-emerald-500/40 rounded-lg text-emerald-400 text-xs font-mono shrink-0 shadow-lg shadow-emerald-500/10"
              >
                <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                <span className="hidden sm:inline">VERIFIED</span>
              </motion.div>
            )}
          </div>

          {/* Error Message */}
          <AnimatePresence>
            {error && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                className="flex items-center gap-2 text-red-400 text-xs mt-2 pt-2 border-t border-red-500/20 font-mono"
              >
                <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
                <span>{error}</span>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Live Telemetry Bar */}
          {isValid && parsedHost && (
            <motion.div
              initial={{ opacity: 0, y: 5 }}
              animate={{ opacity: 1, y: 0 }}
              className="mt-3 pt-3 border-t border-slate-800/80 grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] font-mono"
            >
              <div className="bg-slate-900/80 p-2 rounded border border-slate-800">
                <span className="text-slate-500 block text-[9px] uppercase">Protocol</span>
                <span className="text-cyan-400 font-bold flex items-center gap-1">
                  <Shield className="w-3 h-3 text-cyan-400" />
                  {protocol.toUpperCase()}
                </span>
              </div>
              <div className="bg-slate-900/80 p-2 rounded border border-slate-800">
                <span className="text-slate-500 block text-[9px] uppercase">Resolved Host</span>
                <span className="text-white font-semibold truncate block" title={parsedHost}>
                  {parsedHost}
                </span>
              </div>
              <div className="bg-slate-900/80 p-2 rounded border border-slate-800">
                <span className="text-slate-500 block text-[9px] uppercase">Default Ports</span>
                <span className="text-purple-300 font-semibold">443 / 80 / 8080</span>
              </div>
              <div className="bg-slate-900/80 p-2 rounded border border-slate-800">
                <span className="text-slate-500 block text-[9px] uppercase">Status</span>
                <span className="text-emerald-400 font-semibold flex items-center gap-1">
                  <Radio className="w-3 h-3 text-emerald-400 animate-pulse" />
                  READY
                </span>
              </div>
            </motion.div>
          )}
        </div>
      </div>

      {/* Quick Target Presets */}
      <div className="bg-slate-900/50 backdrop-blur-md border border-slate-800 rounded-xl p-4">
        <div className="flex items-center gap-1.5 text-xs text-slate-400 mb-2.5 font-mono">
          <Sparkles className="w-3.5 h-3.5 text-cyan-400" />
          <span>QUICK SEED PRESETS // CLICK TO LOAD:</span>
        </div>
        <div className="flex flex-wrap gap-2">
          {[
            { label: 'APEMS Ambulance Portal', url: 'https://erc.apems.in/AmbulanceWeb/Ambulance/Login' },
            { label: 'Production Root', url: 'https://erc.apems.in' },
            { label: 'Localhost Web', url: 'http://localhost:3000' }
          ].map((preset) => (
            <motion.button
              key={preset.url}
              onClick={() => handleQuickSelect(preset.url)}
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.98 }}
              className="px-3 py-1.5 bg-slate-950/80 hover:bg-cyan-950/40 border border-slate-700/80 hover:border-cyan-400/60 rounded-lg text-left text-xs font-mono transition-all group"
            >
              <span className="text-cyan-300 group-hover:text-cyan-200 block text-[11px] font-semibold">
                {preset.label}
              </span>
              <span className="text-slate-500 group-hover:text-slate-400 text-[10px] truncate max-w-[240px] block">
                {preset.url}
              </span>
            </motion.button>
          ))}
        </div>
      </div>

      {/* Action Footer */}
      <div className="flex justify-between items-center pt-2">
        <div className="text-xs text-slate-500 font-mono hidden sm:block">
          STEP 01 OF 05 // TARGET SPECIFICATION
        </div>

        <motion.button
          onClick={onNext}
          disabled={!isValid}
          className={`px-8 py-3.5 rounded-xl font-bold font-mono text-sm tracking-wide flex items-center gap-2 transition-all ${
            isValid
              ? 'bg-gradient-to-r from-cyan-500 via-blue-600 to-cyan-500 bg-[length:200%_auto] text-white shadow-lg shadow-cyan-500/40 hover:shadow-cyan-500/70 cursor-pointer animate-gradient'
              : 'bg-slate-800/80 border border-slate-700 text-slate-500 cursor-not-allowed'
          }`}
          whileHover={isValid ? { scale: 1.03 } : {}}
          whileTap={isValid ? { scale: 0.97 } : {}}
        >
          <span>PROCEED TO SCAN PROFILE</span>
          <ArrowRight className="w-4 h-4" />
        </motion.button>
      </div>
    </motion.div>
  );
}
