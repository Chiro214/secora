'use client';

import { motion } from 'framer-motion';
import { Shield, ArrowRight, ArrowLeft, Check, CheckCheck, RotateCcw } from 'lucide-react';

interface AttackModule {
  id: string;
  name: string;
  description: string;
  category: string;
  severity: 'critical' | 'high' | 'medium';
  recommended: boolean;
}

const modules: AttackModule[] = [
  {
    id: 'sqli',
    name: 'SQL Injection',
    description: '3-Tier statistical timing, error-based, & union extraction',
    category: 'Injection',
    severity: 'critical',
    recommended: true
  },
  {
    id: 'xss',
    name: 'Cross-Site Scripting (XSS)',
    description: 'Reflected, stored, & DOM XSS with HTML context escape checks',
    category: 'Injection',
    severity: 'high',
    recommended: true
  },
  {
    id: 'ssrf',
    name: 'Server-Side Request Forgery',
    description: 'OAST callback triggers & cloud metadata endpoint probes',
    category: 'Server Flaws',
    severity: 'critical',
    recommended: true
  },
  {
    id: 'idor',
    name: 'Insecure Direct Object Reference (BOLA)',
    description: 'Multi-role object isolation & API versioning bypass checks',
    category: 'Access Control',
    severity: 'high',
    recommended: true
  },
  {
    id: 'auth',
    name: 'Authentication Bypass',
    description: 'Session fixation, brute force, & privilege escalation',
    category: 'Access Control',
    severity: 'critical',
    recommended: true
  },
  {
    id: 'csrf',
    name: 'Cross-Site Request Forgery (CSRF)',
    description: 'Cookie SameSite validation & anti-forgery token verification',
    category: 'Client Flaws',
    severity: 'medium',
    recommended: true
  },
  {
    id: 'headers',
    name: 'Security Headers & CSP',
    description: 'CSP report-only/enforced, HSTS, frame-ancestors, & nosniff',
    category: 'Configuration',
    severity: 'medium',
    recommended: true
  },
  {
    id: 'ssl',
    name: 'TLS / SSL Configuration',
    description: 'Cipher suite strength, certificate validity, & forward secrecy',
    category: 'Cryptographic',
    severity: 'medium',
    recommended: true
  },
  {
    id: 'rce',
    name: 'Command Injection / RCE',
    description: 'OS command injection probes & shell escape sequences',
    category: 'Execution',
    severity: 'critical',
    recommended: true
  },
  {
    id: 'lfi',
    name: 'Path Traversal / LFI',
    description: 'Local file inclusion & path directory traversal checks',
    category: 'Server Flaws',
    severity: 'high',
    recommended: true
  },
  {
    id: 'xxe',
    name: 'XML External Entity (XXE)',
    description: 'OAST entity resolution & XML payload parsing tests',
    category: 'Parser Flaws',
    severity: 'high',
    recommended: true
  },
  {
    id: 'api',
    name: 'API Security & Schema Discovery',
    description: 'OpenAPI/Swagger parsing, hidden parameter fuzzing',
    category: 'API Engine',
    severity: 'medium',
    recommended: false
  }
];

interface ModuleSelectorProps {
  selectedModules: string[];
  onUpdate: (modules: string[]) => void;
  onNext: () => void;
  onBack: () => void;
}

export default function ModuleSelector({
  selectedModules,
  onUpdate,
  onNext,
  onBack
}: ModuleSelectorProps) {
  const toggleModule = (id: string) => {
    if (selectedModules.includes(id)) {
      onUpdate(selectedModules.filter(m => m !== id));
    } else {
      onUpdate([...selectedModules, id]);
    }
  };

  const selectAll = () => onUpdate(modules.map(m => m.id));
  const selectRecommended = () => onUpdate(modules.filter(m => m.recommended).map(m => m.id));
  const deselectAll = () => onUpdate([]);

  const severityBadge = (sev: string) => {
    if (sev === 'critical') return 'border-red-500/40 text-red-400 bg-red-500/10';
    if (sev === 'high') return 'border-amber-500/40 text-amber-400 bg-amber-500/10';
    return 'border-cyan-500/40 text-cyan-400 bg-cyan-500/10';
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
      <div className="flex flex-col md:flex-row md:items-center justify-between border-b border-cyan-500/20 pb-4 gap-3">
        <div>
          <h2 className="text-2xl font-bold bg-gradient-to-r from-white via-cyan-100 to-cyan-300 bg-clip-text text-transparent tracking-wide">
            Tactical Vulnerability Modules
          </h2>
          <p className="text-slate-400 text-xs mt-1">
            Arm or disarm specific assessment engines for targeted or full-spectrum auditing
          </p>
        </div>

        {/* Quick Batch Selectors */}
        <div className="flex items-center gap-2 self-start md:self-auto text-xs font-mono">
          <button
            onClick={selectAll}
            className="px-2.5 py-1 bg-slate-900 hover:bg-slate-800 border border-slate-700 text-cyan-300 rounded flex items-center gap-1 transition-all"
          >
            <CheckCheck className="w-3.5 h-3.5" />
            <span>ALL ({modules.length})</span>
          </button>
          <button
            onClick={selectRecommended}
            className="px-2.5 py-1 bg-slate-900 hover:bg-slate-800 border border-slate-700 text-emerald-300 rounded flex items-center gap-1 transition-all"
          >
            <Shield className="w-3.5 h-3.5" />
            <span>RECOMMENDED</span>
          </button>
          <button
            onClick={deselectAll}
            className="px-2.5 py-1 bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-400 rounded flex items-center gap-1 transition-all"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>CLEAR</span>
          </button>
        </div>
      </div>

      {/* Grid of Interactive Modules */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
        {modules.map((mod) => {
          const isSelected = selectedModules.includes(mod.id);

          return (
            <motion.div
              key={mod.id}
              onClick={() => toggleModule(mod.id)}
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.98 }}
              className={`p-3.5 rounded-xl border cursor-pointer transition-all relative overflow-hidden select-none ${
                isSelected
                  ? 'bg-slate-900/90 border-cyan-400 shadow-md shadow-cyan-500/10'
                  : 'bg-slate-950/60 border-slate-800/80 hover:border-slate-700 opacity-60 hover:opacity-90'
              }`}
            >
              <div className="flex items-start justify-between gap-2 mb-1.5">
                <span className="text-white text-xs font-bold tracking-wide truncate">
                  {mod.name}
                </span>

                <span className={`text-[9px] font-mono uppercase px-2 py-0.5 rounded border ${severityBadge(mod.severity)}`}>
                  {mod.severity}
                </span>
              </div>

              <p className="text-slate-400 text-[11px] leading-relaxed line-clamp-2">
                {mod.description}
              </p>

              <div className="mt-2.5 pt-2 border-t border-slate-800/80 flex items-center justify-between text-[10px] font-mono">
                <span className="text-slate-500 uppercase">{mod.category}</span>
                <span className={isSelected ? 'text-cyan-400 font-bold flex items-center gap-1' : 'text-slate-600'}>
                  {isSelected ? (
                    <>
                      <Check className="w-3 h-3 text-cyan-400" />
                      ARMED
                    </>
                  ) : 'DISABLED'}
                </span>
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

        <div className="text-xs font-mono text-cyan-400 hidden sm:block">
          {selectedModules.length} OF {modules.length} MODULES ENGAGED
        </div>

        <motion.button
          onClick={onNext}
          disabled={selectedModules.length === 0}
          className={`px-8 py-3.5 rounded-xl font-bold font-mono text-sm tracking-wide flex items-center gap-2 transition-all ${
            selectedModules.length > 0
              ? 'bg-gradient-to-r from-cyan-500 via-blue-600 to-cyan-500 bg-[length:200%_auto] text-white shadow-lg shadow-cyan-500/40 hover:shadow-cyan-500/70 cursor-pointer'
              : 'bg-slate-800/80 border border-slate-700 text-slate-500 cursor-not-allowed'
          }`}
          whileHover={selectedModules.length > 0 ? { scale: 1.03 } : {}}
          whileTap={selectedModules.length > 0 ? { scale: 0.97 } : {}}
        >
          <span>PROCEED TO AUTHENTICATION</span>
          <ArrowRight className="w-4 h-4" />
        </motion.button>
      </div>
    </motion.div>
  );
}
