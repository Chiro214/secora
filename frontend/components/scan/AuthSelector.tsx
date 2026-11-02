'use client';

import { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { KeyRound, ShieldAlert, Cookie, Users, ArrowRight, ArrowLeft, Eye, EyeOff, ShieldCheck, Sparkles } from 'lucide-react';

export interface AuthConfig {
  mode: 'none' | 'form' | 'cookie' | 'dual_role';
  formLoginUrl?: string;
  formUsername?: string;
  formPassword?: string;
  cookieHeader?: string;
  bearerToken?: string;
  adminUsername?: string;
  adminPassword?: string;
  adminCookie?: string;
  userUsername?: string;
  userPassword?: string;
  userCookie?: string;
}

interface AuthSelectorProps {
  targetDomain: string;
  authConfig: AuthConfig;
  onUpdate: (config: AuthConfig) => void;
  onNext: () => void;
  onBack: () => void;
}

export default function AuthSelector({
  targetDomain,
  authConfig,
  onUpdate,
  onNext,
  onBack,
}: AuthSelectorProps) {
  const [showPassword, setShowPassword] = useState(false);
  const [showDualPassword, setShowDualPassword] = useState(false);

  const currentMode = authConfig.mode || 'none';

  const setMode = (mode: AuthConfig['mode']) => {
    onUpdate({
      ...authConfig,
      mode,
      formLoginUrl: authConfig.formLoginUrl || (targetDomain.startsWith('http') ? targetDomain : `https://${targetDomain}`),
    });
  };

  const updateField = (field: keyof AuthConfig, value: string) => {
    onUpdate({
      ...authConfig,
      [field]: value,
    });
  };

  const handleSkip = () => {
    onUpdate({ mode: 'none' });
    onNext();
  };

  const modes = [
    {
      id: 'none',
      name: 'Unauthenticated Perimeter',
      badge: 'Zero Credentials',
      badgeColor: 'border-cyan-500/40 text-cyan-400 bg-cyan-500/10',
      icon: ShieldCheck,
      description: 'Standard black-box perimeter test. Probes public routes, forms, headers, and injection boundaries.',
    },
    {
      id: 'cookie',
      name: 'Session Cookie Injection',
      badge: 'Bypasses CAPTCHA / 2FA',
      badgeColor: 'border-emerald-500/40 text-emerald-400 bg-emerald-500/10',
      icon: Cookie,
      description: 'Directly inject active session cookies (e.g. ASP.NET_SessionId) or Bearer tokens into crawler & probes.',
    },
    {
      id: 'form',
      name: 'Automated Headless Login',
      badge: 'Chromium Worker',
      badgeColor: 'border-blue-500/40 text-blue-400 bg-blue-500/10',
      icon: KeyRound,
      description: 'Puppeteer enters credentials into the login page, submits, extracts cookies, and crawls internal screens.',
    },
    {
      id: 'dual_role',
      name: 'Multi-Role IDOR / BOLA',
      badge: 'Privilege Boundary Audit',
      badgeColor: 'border-purple-500/40 text-purple-400 bg-purple-500/10',
      icon: Users,
      description: 'Provide both Admin and User credentials to discover horizontal and vertical authorization bypasses.',
    },
  ];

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
            <h2 className="text-2xl font-bold bg-gradient-to-r from-white via-cyan-100 to-cyan-300 bg-clip-text text-transparent tracking-wide">
              Authentication & Role Hierarchy
            </h2>
            <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-cyan-950/60 border border-cyan-500/40 text-cyan-300">
              OPTIONAL
            </span>
          </div>
          <p className="text-slate-400 text-xs mt-1">
            Configure target credentials for authenticated crawling or leave unauthenticated for perimeter testing
          </p>
        </div>

        <button
          onClick={handleSkip}
          className="self-start md:self-auto text-xs font-mono text-cyan-400 hover:text-cyan-300 underline flex items-center gap-1 transition-all"
        >
          <span>SKIP AUTHENTICATION →</span>
        </button>
      </div>

      {/* Mode Selection Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
        {modes.map((m) => {
          const isSelected = currentMode === m.id;
          const Icon = m.icon;
          return (
            <motion.div
              key={m.id}
              onClick={() => setMode(m.id as AuthConfig['mode'])}
              className={`p-4 rounded-xl border cursor-pointer transition-all relative overflow-hidden select-none ${
                isSelected
                  ? 'bg-slate-900/95 border-cyan-400 shadow-xl shadow-cyan-500/15 ring-1 ring-cyan-400'
                  : 'bg-slate-950/60 border-slate-800/80 hover:border-slate-700 hover:bg-slate-900/40'
              }`}
              whileHover={{ y: -2, scale: 1.01 }}
              whileTap={{ scale: 0.99 }}
            >
              <div className="flex items-start gap-3.5">
                <div className={`p-2.5 rounded-lg bg-slate-900 border ${m.badgeColor} shrink-0`}>
                  <Icon className="w-5 h-5" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between mb-1 gap-2">
                    <h3 className="text-white font-bold text-sm tracking-wide">{m.name}</h3>
                    <span className={`text-[9px] font-mono px-2 py-0.5 rounded-full border ${m.badgeColor}`}>
                      {m.badge}
                    </span>
                  </div>
                  <p className="text-slate-400 text-xs leading-relaxed">{m.description}</p>
                </div>
              </div>
            </motion.div>
          );
        })}
      </div>

      {/* Mode Specific Inputs */}
      <AnimatePresence mode="wait">
        {currentMode === 'none' && (
          <motion.div
            key="none"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            className="p-4 rounded-xl bg-slate-900/60 border border-slate-800 text-slate-300 text-xs flex items-center gap-3 font-mono"
          >
            <ShieldCheck className="w-5 h-5 text-cyan-400 shrink-0" />
            <div>
              <p className="font-semibold text-white">Unauthenticated Perimeter Scanning Engaged</p>
              <p className="text-slate-400 text-[11px] mt-0.5">
                Secora will evaluate public endpoints, attack surface discoverability, TLS, and pre-auth injection without logging in.
              </p>
            </div>
          </motion.div>
        )}

        {currentMode === 'cookie' && (
          <motion.div
            key="cookie"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            className="p-5 rounded-xl bg-slate-900/90 border border-cyan-500/40 space-y-4 shadow-xl"
          >
            <div className="border-b border-slate-800 pb-2.5 flex items-center justify-between">
              <div>
                <h4 className="text-cyan-300 font-bold text-xs uppercase tracking-wider flex items-center gap-2">
                  <Cookie className="w-4 h-4 text-cyan-400" />
                  Session Header & Token Injection Console
                </h4>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Inject active session tokens or cookies from your browser session to bypass CAPTCHA, 2FA, or SSO.
                </p>
              </div>
            </div>

            <div className="space-y-4">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-[11px] font-mono uppercase text-slate-300">
                    Bearer Token / JWT (Recommended for APIs & Modern SPAs)
                  </label>
                  <span className="text-[9px] font-mono text-cyan-400 bg-cyan-950/60 px-2 py-0.5 rounded border border-cyan-500/30">
                    Authorization: Bearer &lt;token&gt;
                  </span>
                </div>
                <textarea
                  value={authConfig.bearerToken || ''}
                  onChange={(e) => updateField('bearerToken', e.target.value.replace(/^Bearer\s+/i, ''))}
                  placeholder="eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJFbnRpdHlJRCI..."
                  rows={2}
                  className="w-full px-4 py-2.5 bg-slate-950 border border-slate-700/80 rounded-lg text-cyan-200 text-xs font-mono focus:outline-none focus:border-cyan-400 placeholder:text-slate-600 resize-none"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-[11px] font-mono uppercase text-slate-300">
                    Active Cookie String (For Traditional Web Apps)
                  </label>
                  <span className="text-[9px] font-mono text-slate-400 bg-slate-950 px-2 py-0.5 rounded border border-slate-800">
                    Cookie: name=value
                  </span>
                </div>
                <textarea
                  value={authConfig.cookieHeader || ''}
                  onChange={(e) => updateField('cookieHeader', e.target.value)}
                  placeholder="ASP.NET_SessionId=j2st3x54sr5kbo2jzxqyzpva; .ASPXAUTH=..."
                  rows={2}
                  className="w-full px-4 py-2.5 bg-slate-950 border border-slate-700/80 rounded-lg text-cyan-200 text-xs font-mono focus:outline-none focus:border-cyan-400 placeholder:text-slate-600 resize-none"
                />
              </div>
            </div>
          </motion.div>
        )}

        {currentMode === 'form' && (
          <motion.div
            key="form"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            className="p-5 rounded-xl bg-slate-900/90 border border-cyan-500/40 space-y-4 shadow-xl"
          >
            <div className="border-b border-slate-800 pb-2.5">
              <h4 className="text-cyan-300 font-bold text-xs uppercase tracking-wider flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-cyan-400" />
                Headless Chromium Login Credentials
              </h4>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Headless browser opens the login URL, fills credentials, clicks submit, and captures session cookies.
              </p>
            </div>

            <div>
              <label className="block text-[11px] font-mono uppercase text-slate-300 mb-1">
                Login Page URL
              </label>
              <input
                type="text"
                value={authConfig.formLoginUrl || ''}
                onChange={(e) => updateField('formLoginUrl', e.target.value)}
                placeholder="https://erc.apems.in/AmbulanceWeb/Ambulance/Login"
                className="w-full px-4 py-2.5 bg-slate-950 border border-slate-700/80 rounded-lg text-cyan-200 text-xs font-mono focus:outline-none focus:border-cyan-400 placeholder:text-slate-600"
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-[11px] font-mono uppercase text-slate-300 mb-1">
                  Username / Login ID
                </label>
                <input
                  type="text"
                  value={authConfig.formUsername || ''}
                  onChange={(e) => updateField('formUsername', e.target.value)}
                  placeholder="ADMIN_STATE"
                  className="w-full px-4 py-2.5 bg-slate-950 border border-slate-700/80 rounded-lg text-white text-xs focus:outline-none focus:border-cyan-400 font-mono"
                />
              </div>

              <div>
                <div className="flex justify-between items-center mb-1">
                  <label className="block text-[11px] font-mono uppercase text-slate-300">
                    Password
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="text-[10px] font-mono text-cyan-400 hover:text-cyan-300 flex items-center gap-1"
                  >
                    {showPassword ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                    <span>{showPassword ? 'HIDE' : 'SHOW'}</span>
                  </button>
                </div>
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={authConfig.formPassword || ''}
                  onChange={(e) => updateField('formPassword', e.target.value)}
                  placeholder="••••••••"
                  className="w-full px-4 py-2.5 bg-slate-950 border border-slate-700/80 rounded-lg text-white text-xs focus:outline-none focus:border-cyan-400 font-mono"
                />
              </div>
            </div>
          </motion.div>
        )}

        {currentMode === 'dual_role' && (
          <motion.div
            key="dual_role"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            className="p-5 rounded-xl bg-slate-900/90 border border-purple-500/40 space-y-4 shadow-xl"
          >
            <div className="border-b border-slate-800 pb-2.5">
              <h4 className="text-purple-300 font-bold text-xs uppercase tracking-wider flex items-center gap-2">
                <Users className="w-4 h-4 text-purple-400" />
                Multi-Role Privilege Escalation (Admin vs User)
              </h4>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Tests OWASP API1 (BOLA/IDOR) and OWASP API5 (Broken Function Level Authorization) by comparing responses between both roles.
              </p>
            </div>

            {/* Role 1: Admin */}
            <div className="p-3.5 rounded-lg bg-slate-950 border border-cyan-500/30 space-y-2.5">
              <span className="text-[10px] font-mono font-bold text-cyan-400 uppercase tracking-wider block">
                🛡️ ROLE 01 // ADMINISTRATIVE ACCOUNT (PRIMARY)
              </span>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <input
                  type="text"
                  value={authConfig.adminUsername || ''}
                  onChange={(e) => updateField('adminUsername', e.target.value)}
                  placeholder="Username: ADMIN_STATE"
                  className="px-3.5 py-2 bg-slate-900 border border-slate-700 rounded text-xs font-mono text-white focus:border-cyan-400 focus:outline-none"
                />
                <input
                  type={showDualPassword ? 'text' : 'password'}
                  value={authConfig.adminPassword || ''}
                  onChange={(e) => updateField('adminPassword', e.target.value)}
                  placeholder="Password: ADMIN$$123"
                  className="px-3.5 py-2 bg-slate-900 border border-slate-700 rounded text-xs font-mono text-white focus:border-cyan-400 focus:outline-none"
                />
              </div>
              <input
                type="text"
                value={authConfig.adminCookie || ''}
                onChange={(e) => updateField('adminCookie', e.target.value)}
                placeholder="Optional Admin Cookie (e.g. ASP.NET_SessionId=admin_session)"
                className="w-full px-3.5 py-2 bg-slate-900 border border-slate-700 rounded text-xs font-mono text-cyan-300 focus:border-cyan-400 focus:outline-none"
              />
            </div>

            {/* Role 2: User */}
            <div className="p-3.5 rounded-lg bg-slate-950 border border-purple-500/30 space-y-2.5">
              <span className="text-[10px] font-mono font-bold text-purple-400 uppercase tracking-wider block">
                👤 ROLE 02 // STANDARD USER ACCOUNT (SECONDARY)
              </span>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <input
                  type="text"
                  value={authConfig.userUsername || ''}
                  onChange={(e) => updateField('userUsername', e.target.value)}
                  placeholder="Username: KRI123"
                  className="px-3.5 py-2 bg-slate-900 border border-slate-700 rounded text-xs font-mono text-white focus:border-purple-400 focus:outline-none"
                />
                <input
                  type={showDualPassword ? 'text' : 'password'}
                  value={authConfig.userPassword || ''}
                  onChange={(e) => updateField('userPassword', e.target.value)}
                  placeholder="Password: KRI$987"
                  className="px-3.5 py-2 bg-slate-900 border border-slate-700 rounded text-xs font-mono text-white focus:border-purple-400 focus:outline-none"
                />
              </div>
              <input
                type="text"
                value={authConfig.userCookie || ''}
                onChange={(e) => updateField('userCookie', e.target.value)}
                placeholder="Optional User Cookie (e.g. ASP.NET_SessionId=user_session)"
                className="w-full px-3.5 py-2 bg-slate-900 border border-slate-700 rounded text-xs font-mono text-purple-300 focus:border-purple-400 focus:outline-none"
              />
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setShowDualPassword(!showDualPassword)}
                className="text-[11px] font-mono text-slate-400 hover:text-white"
              >
                {showDualPassword ? 'HIDE PASSWORDS' : 'SHOW PASSWORDS'}
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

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
          <span>{currentMode === 'none' ? 'PROCEED TO CONFIRMATION' : 'SAVE AUTH & REVIEW'}</span>
          <ArrowRight className="w-4 h-4" />
        </motion.button>
      </div>
    </motion.div>
  );
}
