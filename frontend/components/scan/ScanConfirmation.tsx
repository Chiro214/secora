'use client';

import { motion } from 'framer-motion';
import { useState } from 'react';
import { AuthConfig } from './AuthSelector';
import { Rocket, ShieldAlert, ArrowLeft, Check, Terminal, Globe, Zap, Cpu, Lock } from 'lucide-react';

interface ScanConfirmationProps {
  scanData: {
    domain: string;
    scanType: string;
    modules: string[];
    auth?: AuthConfig;
  };
  onStart: () => void;
  onBack: () => void;
}

const scanTypeNames: Record<string, string> = {
  quick: 'Quick Recon Scan',
  deep: 'Full Enterprise DAST (3-Tier Engine)',
  'zero-day': 'Zero-Day AI Behavioral Hunter',
  continuous: 'Continuous Monitor (24h Sentinel)'
};

const moduleNames: Record<string, string> = {
  sqli: 'SQL Injection (3-Tier Differential)',
  xss: 'Cross-Site Scripting (HTML Enforced)',
  csrf: 'CSRF Protection (SameSite Checked)',
  auth: 'Authentication & Privilege Escalation',
  rce: 'Remote Code Execution / Command Injection',
  lfi: 'Path Traversal / Local File Inclusion',
  xxe: 'XML External Entity (OAST Callback)',
  ssrf: 'Server-Side Request Forgery (OAST Probed)',
  idor: 'Insecure Direct Object Reference (BOLA)',
  headers: 'Security Headers & CSP Mode Audit',
  ssl: 'SSL / TLS Forward Secrecy & Ciphers',
  api: 'API Schemas & Hidden Param Discovery'
};

export default function ScanConfirmation({ scanData, onStart, onBack }: ScanConfirmationProps) {
  const [isStarting, setIsStarting] = useState(false);

  const handleStart = async () => {
    setIsStarting(true);
    await new Promise(resolve => setTimeout(resolve, 1000));
    onStart();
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
          <h2 className="text-2xl font-bold bg-gradient-to-r from-white via-cyan-100 to-cyan-300 bg-clip-text text-transparent tracking-wide">
            Pre-Flight Assessment Telemetry
          </h2>
          <p className="text-slate-400 text-xs mt-1">
            Review your dynamic security audit configuration before dispatching vulnerability probes
          </p>
        </div>

        <div className="text-[11px] font-mono text-emerald-400 bg-emerald-950/40 px-3 py-1.5 rounded-full border border-emerald-500/40 flex items-center gap-1.5">
          <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
          <span>ENGINES ARMED // READY FOR DISPATCH</span>
        </div>
      </div>

      {/* Telemetry Panels */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Target & Protocol */}
        <div className="bg-slate-950/80 border border-cyan-500/30 rounded-xl p-4 space-y-2">
          <div className="flex items-center gap-2 text-cyan-400 text-xs font-mono">
            <Globe className="w-4 h-4" />
            <span className="font-bold uppercase">TARGET ACQUISITION VECTOR</span>
          </div>
          <p className="text-white font-mono text-sm break-all bg-slate-900/80 p-2.5 rounded border border-slate-800">
            {scanData.domain}
          </p>
        </div>

        {/* Tactical Profile */}
        <div className="bg-slate-950/80 border border-blue-500/30 rounded-xl p-4 space-y-2">
          <div className="flex items-center gap-2 text-blue-400 text-xs font-mono">
            <Zap className="w-4 h-4" />
            <span className="font-bold uppercase">TACTICAL PROFILE</span>
          </div>
          <p className="text-white font-mono text-sm bg-slate-900/80 p-2.5 rounded border border-slate-800">
            {scanTypeNames[scanData.scanType] || scanData.scanType}
          </p>
        </div>

        {/* Authentication Matrix */}
        <div className="bg-slate-950/80 border border-purple-500/30 rounded-xl p-4 space-y-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-purple-400 text-xs font-mono">
              <Lock className="w-4 h-4" />
              <span className="font-bold uppercase">AUTHENTICATION HIERARCHY</span>
            </div>
            <span className="text-[9px] font-mono px-2 py-0.5 rounded border border-purple-500/40 text-purple-300">
              {scanData.auth?.mode === 'cookie' ? 'COOKIE SESSION INJECTED'
                : scanData.auth?.mode === 'form' ? 'HEADLESS CHROMIUM LOGIN'
                : scanData.auth?.mode === 'dual_role' ? 'DUAL-ROLE BOLA ACTIVE'
                : 'UNAUTHENTICATED'}
            </span>
          </div>
          <div className="text-xs font-mono text-slate-300 bg-slate-900/80 p-2.5 rounded border border-slate-800">
            {scanData.auth?.mode === 'cookie' && (
              <div className="space-y-1">
                {scanData.auth.bearerToken && (
                  <span className="text-emerald-300 truncate block">
                    Bearer Token: {scanData.auth.bearerToken.substring(0, 35)}...
                  </span>
                )}
                {scanData.auth.cookieHeader && (
                  <span className="text-cyan-300 truncate block">
                    Cookie: {scanData.auth.cookieHeader.substring(0, 45)}...
                  </span>
                )}
                {!scanData.auth.bearerToken && !scanData.auth.cookieHeader && (
                  <span className="text-slate-500">No session token or cookie supplied</span>
                )}
              </div>
            )}
            {scanData.auth?.mode === 'form' && (
              <span className="text-cyan-300 block">
                User: <span className="text-white font-bold">{scanData.auth.formUsername || 'Default'}</span>
              </span>
            )}
            {scanData.auth?.mode === 'dual_role' && (
              <span className="text-purple-300 block">
                Admin: {scanData.auth.adminUsername || 'admin'} vs User: {scanData.auth.userUsername || 'user'}
              </span>
            )}
            {(!scanData.auth?.mode || scanData.auth.mode === 'none') && (
              <span className="text-slate-400">
                Perimeter audit mode. Public routes and unauthenticated boundaries only.
              </span>
            )}
          </div>
        </div>

        {/* Tactical Modules */}
        <div className="bg-slate-950/80 border border-emerald-500/30 rounded-xl p-4 space-y-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-emerald-400 text-xs font-mono">
              <Cpu className="w-4 h-4" />
              <span className="font-bold uppercase">ARMED EXPLOIT MODULES</span>
            </div>
            <span className="text-[9px] font-mono text-emerald-400">
              {scanData.modules.length} OF 12 MODULES
            </span>
          </div>
          <div className="max-h-24 overflow-y-auto space-y-1 bg-slate-900/80 p-2 rounded border border-slate-800 text-[11px] font-mono">
            {scanData.modules.map(modId => (
              <div key={modId} className="flex items-center gap-1.5 text-slate-300">
                <Check className="w-3 h-3 text-cyan-400 shrink-0" />
                <span className="truncate">{moduleNames[modId] || modId}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Legal & Audit Notice */}
      <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 text-slate-400 text-xs font-mono flex items-start gap-2.5">
        <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
        <p className="text-[11px] leading-relaxed">
          <strong className="text-amber-300 uppercase">Enterprise Authorization Notice:</strong> By executing this assessment, you verify ownership or explicit pentesting authorization for the target. All injection tests, differential timing probes, and OAST interactions are signed and recorded to enterprise audit logs.
        </p>
      </div>

      {/* Launching Overlay Animation */}
      {isStarting && (
        <motion.div
          initial={{ opacity: 0, scale: 0.95 }}
          animate={{ opacity: 1, scale: 1 }}
          className="p-6 rounded-xl bg-cyan-950/50 border border-cyan-400 text-center space-y-3 shadow-2xl shadow-cyan-500/30"
        >
          <div className="flex justify-center">
            <Rocket className="w-10 h-10 text-cyan-400 animate-bounce" />
          </div>
          <h3 className="text-lg font-bold font-mono text-cyan-300 uppercase tracking-widest">
            Dispatching Attack Workers...
          </h3>
          <p className="text-slate-400 text-xs font-mono">
            Initializing Chromium Crawler • Arming OAST Listener • Spawning Concurrency Pool
          </p>
        </motion.div>
      )}

      {/* Navigation Footer */}
      {!isStarting && (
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
            onClick={handleStart}
            className="px-10 py-4 rounded-xl font-bold font-mono text-sm tracking-wider uppercase bg-gradient-to-r from-emerald-500 via-teal-500 to-emerald-500 bg-[length:200%_auto] text-white shadow-xl shadow-emerald-500/40 hover:shadow-emerald-500/70 flex items-center gap-2.5 transition-all cursor-pointer animate-gradient"
            whileHover={{ scale: 1.03 }}
            whileTap={{ scale: 0.97 }}
          >
            <Rocket className="w-5 h-5" />
            <span>DISPATCH SECURITY SCAN</span>
          </motion.button>
        </div>
      )}
    </motion.div>
  );
}
