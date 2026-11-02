'use client';

import { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useRouter } from 'next/navigation';
import DomainInput from '@/components/scan/DomainInput';
import ScanTypeSelector from '@/components/scan/ScanTypeSelector';
import ModuleSelector from '@/components/scan/ModuleSelector';
import AuthSelector, { AuthConfig } from '@/components/scan/AuthSelector';
import ScanConfirmation from '@/components/scan/ScanConfirmation';
import { CyberGrid } from '@/components/3d/CyberGrid';
import { Navbar } from '@/components/layout/Navbar';
import { scanService } from '@/lib/api';
import { 
  Crosshair, 
  Zap, 
  Cpu, 
  ShieldCheck, 
  Check, 
  Lock, 
  AlertOctagon, 
  Radio, 
  Terminal, 
  Flame 
} from 'lucide-react';

const steps = [
  { id: 1, name: 'Target', code: '01.VECTOR', icon: Crosshair },
  { id: 2, name: 'Scan Profile', code: '02.TACTICAL', icon: Zap },
  { id: 3, name: 'Modules', code: '03.ENGINES', icon: Cpu },
  { id: 4, name: 'Auth & Roles', code: '04.CREDENTIALS', icon: ShieldCheck },
  { id: 5, name: 'Pre-Flight', code: '05.LAUNCH', icon: Flame }
];

export default function NewScanPage() {
  const router = useRouter();
  const [currentStep, setCurrentStep] = useState(1);
  const [authChecked, setAuthChecked] = useState(false);
  const [hasValidToken, setHasValidToken] = useState(false);

  const [scanData, setScanData] = useState({
    domain: '',
    scanType: 'deep',
    modules: ['sqli', 'xss', 'csrf', 'auth', 'rce', 'lfi', 'xxe', 'ssrf', 'idor', 'headers', 'ssl'] as string[],
    auth: {
      mode: 'none' as const,
      formLoginUrl: '',
      formUsername: '',
      formPassword: '',
      cookieHeader: '',
      bearerToken: '',
      adminUsername: '',
      adminPassword: '',
      adminCookie: '',
      userUsername: '',
      userPassword: '',
      userCookie: '',
    } as AuthConfig,
  });

  // STRICT AUTHENTICATION GUARD: Ensure user is logged in
  useEffect(() => {
    const token = localStorage.getItem('token');
    if (!token) {
      setHasValidToken(false);
      setAuthChecked(true);
      router.push('/login?redirect=/scan/new');
      return;
    }

    // Keep cookie in sync for edge middleware
    document.cookie = `secora_token=${token}; path=/; max-age=604800; SameSite=Lax`;
    setHasValidToken(true);
    setAuthChecked(true);
  }, [router]);

  const updateScanData = (key: string, value: any) => {
    setScanData(prev => ({ ...prev, [key]: value }));
  };

  const nextStep = () => {
    if (currentStep < 5) setCurrentStep(currentStep + 1);
  };

  const prevStep = () => {
    if (currentStep > 1) setCurrentStep(currentStep - 1);
  };

  const startScan = async () => {
    try {
      const rawTarget = scanData.domain.trim();
      const targetUrl = /^https?:\/\//i.test(rawTarget) ? rawTarget : `https://${rawTarget}`;

      const profileMap: Record<string, string> = {
        quick: 'QUICK_RECON',
        deep: 'FULL_VAPT',
        'zero-day': 'FULL_VAPT',
        continuous: 'FULL_VAPT'
      };
      const profile = profileMap[scanData.scanType] || 'FULL_VAPT';

      const config: any = {
        testTypes: scanData.modules && scanData.modules.length > 0 ? scanData.modules : ['all'],
      };

      const parseCookies = (cookieStr?: string) => {
        if (!cookieStr) return [];
        return cookieStr.split(';').map(pair => {
          const [rawKey, ...rawVal] = pair.trim().split('=');
          return {
            name: rawKey.trim(),
            value: rawVal.join('=').trim()
          };
        }).filter(c => c.name && c.value);
      };

      if (scanData.auth.mode === 'form') {
        config.auth = {
          type: 'cookie',
          credentials: {
            loginUrl: scanData.auth.formLoginUrl || targetUrl,
            username: scanData.auth.formUsername,
            password: scanData.auth.formPassword
          }
        };
        config.accounts = {
          primary: {
            username: scanData.auth.formUsername,
            headers: {}
          }
        };
      } else if (scanData.auth.mode === 'cookie') {
        let cookieStr = scanData.auth.cookieHeader?.trim() || '';
        let bearerToken = scanData.auth.bearerToken?.trim() || '';

        // Intelligent auto-detection: if user pasted a JWT Bearer token into the cookie box
        if (!bearerToken && (cookieStr.startsWith('eyJ') || cookieStr.toLowerCase().startsWith('bearer '))) {
          bearerToken = cookieStr.replace(/^bearer\s+/i, '');
          cookieStr = '';
        }

        const cookies = cookieStr ? parseCookies(cookieStr) : [];
        const authHeaders: Record<string, string> = {};
        if (cookieStr) authHeaders['Cookie'] = cookieStr;
        if (bearerToken) authHeaders['Authorization'] = `Bearer ${bearerToken}`;

        config.auth = {
          type: bearerToken ? 'jwt' : 'cookie',
          credentials: {
            cookies,
            token: bearerToken
          }
        };
        config.authHeaders = authHeaders;
        config.accounts = {
          primary: {
            headers: authHeaders
          }
        };
      } else if (scanData.auth.mode === 'dual_role') {
        config.accounts = {
          primary: {
            username: scanData.auth.adminUsername || 'admin',
            headers: {
              ...(scanData.auth.adminCookie ? { 'Cookie': scanData.auth.adminCookie } : {})
            }
          },
          secondary: {
            username: scanData.auth.userUsername || 'user',
            headers: {
              ...(scanData.auth.userCookie ? { 'Cookie': scanData.auth.userCookie } : {})
            }
          }
        };
        if (scanData.auth.adminCookie) {
          config.authHeaders = { 'Cookie': scanData.auth.adminCookie };
        }
      }

      const result = await scanService.startScan(targetUrl, {
        profile,
        config
      });

      if (result && result.scanId) {
        router.push(`/scan/${result.scanId}`);
      }
    } catch (error: any) {
      console.error('Failed to start scan:', error);
      alert(error.message || 'Failed to start scan. Please check your credentials or target validity.');
    }
  };

  // AUTHENTICATION LOCKDOWN VIEW (Shown if unauthorized user arrives)
  if (!authChecked || !hasValidToken) {
    return (
      <div className="min-h-screen bg-black text-white relative flex flex-col items-center justify-center p-6 overflow-hidden">
        <CyberGrid />
        <Navbar />
        <motion.div
          initial={{ opacity: 0, scale: 0.9 }}
          animate={{ opacity: 1, scale: 1 }}
          className="relative z-10 max-w-md w-full bg-slate-950/90 border border-red-500/40 rounded-2xl p-8 text-center backdrop-blur-2xl shadow-2xl shadow-red-500/20"
        >
          <div className="w-16 h-16 rounded-2xl bg-red-500/10 border border-red-500/30 flex items-center justify-center mx-auto mb-4 text-red-400">
            <Lock className="w-8 h-8 animate-pulse" />
          </div>
          <h2 className="text-xl font-bold font-mono tracking-wider text-red-400 uppercase mb-2">
            Access Restricted // Auth Required
          </h2>
          <p className="text-slate-400 text-xs font-mono leading-relaxed mb-6">
            Secora's dynamic vulnerability assessment engine requires enterprise authentication. Redirecting to security gateway...
          </p>
          <button
            onClick={() => router.push('/login?redirect=/scan/new')}
            className="w-full py-3 bg-red-500/20 hover:bg-red-500/30 border border-red-500/40 text-red-300 rounded-xl font-mono text-xs font-bold uppercase tracking-wider transition-all"
          >
            Authenticate with Credentials →
          </button>
        </motion.div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-black text-white relative overflow-hidden flex flex-col selection:bg-cyan-500/30">
      {/* 1. Living Particle & Matrix Background */}
      <CyberGrid />

      {/* 2. Ambient Lighting Glow Orbs */}
      <div className="fixed top-1/4 -left-48 w-96 h-96 bg-cyan-500/15 rounded-full blur-3xl pointer-events-none animate-pulse" />
      <div className="fixed bottom-10 -right-48 w-96 h-96 bg-purple-500/15 rounded-full blur-3xl pointer-events-none animate-pulse" />

      {/* 3. Global Header Navigation */}
      <Navbar />

      {/* 4. Main Console Workspace */}
      <main className="relative z-10 flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 pt-24 pb-16 flex flex-col justify-center">
        {/* Top HUD Telemetry Status Ribbon */}
        <div className="flex flex-wrap items-center justify-between gap-3 text-[11px] font-mono text-slate-400 bg-slate-950/70 backdrop-blur-md border border-cyan-500/20 rounded-xl px-4 py-2.5 mb-8 shadow-lg">
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
            <span className="text-emerald-400 font-bold">SECORA_DEFENSE_GRID: ONLINE</span>
          </div>
          <div className="hidden sm:flex items-center gap-4 text-slate-400">
            <span>ENGINES: <strong className="text-cyan-400 font-bold">40 ARMED</strong></span>
            <span>CVE INTEL: <strong className="text-purple-400 font-bold">3,644 LOADED</strong></span>
            <span>SANDBOX: <strong className="text-blue-400 font-bold">ISOLATED</strong></span>
          </div>
          <div className="flex items-center gap-1.5 text-cyan-300">
            <Terminal className="w-3.5 h-3.5 text-cyan-400" />
            <span>DISPATCH_DAST_v2.4</span>
          </div>
        </div>

        {/* Title Header */}
        <motion.div
          initial={{ opacity: 0, y: -15 }}
          animate={{ opacity: 1, y: 0 }}
          className="text-center mb-10"
        >
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-cyan-500/10 border border-cyan-500/30 text-cyan-400 text-xs font-mono uppercase tracking-widest mb-3">
            <Radio className="w-3.5 h-3.5 animate-pulse" />
            <span>Interactive Vulnerability Audit Console</span>
          </div>
          <h1 className="text-4xl md:text-5xl font-extrabold tracking-tight bg-gradient-to-r from-white via-cyan-100 to-blue-400 bg-clip-text text-transparent">
            Initialize Security Assessment
          </h1>
          <p className="text-slate-400 text-sm md:text-base mt-2 max-w-xl mx-auto">
            Configure target acquisition vectors, probe intensity, and authentication credentials
          </p>
        </motion.div>

        {/* 5. Hyperdynamic Cyber-HUD Step Progress Array */}
        <div className="mb-10 relative">
          {/* Animated Connecting Laser Beam */}
          <div className="absolute top-1/2 left-8 right-8 h-0.5 bg-slate-800 -translate-y-1/2 hidden md:block">
            <motion.div
              className="h-full bg-gradient-to-r from-cyan-500 via-blue-500 to-purple-500 shadow-[0_0_12px_rgba(6,182,212,0.8)]"
              initial={{ width: '0%' }}
              animate={{ width: `${((currentStep - 1) / (steps.length - 1)) * 100}%` }}
              transition={{ duration: 0.4 }}
            />
          </div>

          <div className="flex justify-between items-center relative z-10 overflow-x-auto pb-2 md:pb-0 gap-2">
            {steps.map((step, index) => {
              const isCurrent = currentStep === step.id;
              const isPassed = currentStep > step.id;
              const StepIcon = step.icon;

              return (
                <div
                  key={step.id}
                  onClick={() => {
                    if (isPassed) setCurrentStep(step.id);
                  }}
                  className={`flex flex-col items-center group ${isPassed ? 'cursor-pointer' : ''}`}
                >
                  <motion.div
                    whileHover={isPassed ? { scale: 1.1 } : {}}
                    className={`relative w-12 h-12 md:w-14 md:h-14 rounded-2xl flex items-center justify-center transition-all duration-300 ${
                      isCurrent
                        ? 'bg-gradient-to-br from-cyan-500 to-blue-600 text-white shadow-xl shadow-cyan-500/50 scale-110 border border-cyan-300'
                        : isPassed
                        ? 'bg-emerald-950/80 border border-emerald-500/50 text-emerald-400 shadow-md shadow-emerald-500/20'
                        : 'bg-slate-950/90 border border-slate-800 text-slate-600'
                    }`}
                  >
                    {/* Active Step Concentric Radar Rings */}
                    {isCurrent && (
                      <motion.div
                        className="absolute -inset-2 rounded-2xl border border-cyan-400/50 pointer-events-none"
                        animate={{ scale: [1, 1.25, 1], opacity: [0.8, 0, 0.8] }}
                        transition={{ duration: 2, repeat: Infinity }}
                      />
                    )}

                    {isPassed ? (
                      <Check className="w-5 h-5 text-emerald-400 font-bold" />
                    ) : (
                      <StepIcon className="w-5 h-5" />
                    )}
                  </motion.div>

                  <span className={`text-[10px] font-mono tracking-wider mt-2.5 hidden sm:block ${
                    isCurrent ? 'text-cyan-400 font-bold' : isPassed ? 'text-emerald-400 font-semibold' : 'text-slate-600'
                  }`}>
                    {step.code}
                  </span>
                  <span className={`text-xs font-semibold tracking-wide ${
                    isCurrent ? 'text-white' : isPassed ? 'text-slate-300' : 'text-slate-500'
                  }`}>
                    {step.name}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* 6. Dynamic Main Holo-Deck Container */}
        <motion.div
          className="relative bg-slate-950/90 backdrop-blur-2xl border border-cyan-500/30 rounded-2xl p-6 sm:p-8 shadow-2xl shadow-cyan-500/10 overflow-hidden"
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4 }}
        >
          {/* Top Edge Laser Trim */}
          <div className="absolute top-0 left-0 right-0 h-[2px] bg-gradient-to-r from-transparent via-cyan-400 to-transparent shadow-[0_0_8px_rgba(6,182,212,0.9)]" />

          {/* Corner Cyber HUD Accents */}
          <span className="absolute top-2 left-3 text-cyan-500/30 font-mono text-[9px] select-none">┌ SYS_SECORA // CONSOLE_ACTIVE</span>
          <span className="absolute top-2 right-3 text-cyan-500/30 font-mono text-[9px] select-none">NODE: DISPATCH ┐</span>
          <span className="absolute bottom-2 left-3 text-cyan-500/30 font-mono text-[9px] select-none">└ STATUS: ARMED</span>
          <span className="absolute bottom-2 right-3 text-cyan-500/30 font-mono text-[9px] select-none">SEC_VAPT_v2.4 ┘</span>

          <div className="py-2">
            <AnimatePresence mode="wait">
              {currentStep === 1 && (
                <DomainInput
                  key="step1"
                  domain={scanData.domain}
                  onUpdate={(domain) => updateScanData('domain', domain)}
                  onNext={nextStep}
                />
              )}
              {currentStep === 2 && (
                <ScanTypeSelector
                  key="step2"
                  selectedType={scanData.scanType}
                  onUpdate={(type) => updateScanData('scanType', type)}
                  onNext={nextStep}
                  onBack={prevStep}
                />
              )}
              {currentStep === 3 && (
                <ModuleSelector
                  key="step3"
                  selectedModules={scanData.modules}
                  onUpdate={(modules) => updateScanData('modules', modules)}
                  onNext={nextStep}
                  onBack={prevStep}
                />
              )}
              {currentStep === 4 && (
                <AuthSelector
                  key="step4"
                  targetDomain={scanData.domain}
                  authConfig={scanData.auth}
                  onUpdate={(auth) => updateScanData('auth', auth)}
                  onNext={nextStep}
                  onBack={prevStep}
                />
              )}
              {currentStep === 5 && (
                <ScanConfirmation
                  key="step5"
                  scanData={scanData}
                  onStart={startScan}
                  onBack={prevStep}
                />
              )}
            </AnimatePresence>
          </div>
        </motion.div>
      </main>
    </div>
  );
}
