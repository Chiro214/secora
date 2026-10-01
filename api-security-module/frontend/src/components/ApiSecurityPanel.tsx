'use client';
import { useState, useEffect } from 'react';
import { Shield, Play, ChevronDown, ChevronUp, CheckCircle, AlertTriangle, XCircle, Info, Loader2, FileDown } from 'lucide-react';

export default function ApiSecurityPanel() {
  // Config state matches new backend /api/scan/start schema
  const [targetUrl, setTargetUrl] = useState('');
  const [spec, setSpec] = useState('');
  const [userAToken, setUserAToken] = useState('');
  const [userBToken, setUserBToken] = useState('');
  const [adminPaths, setAdminPaths] = useState('/admin,/internal');
  const [protectedEndpoint, setProtectedEndpoint] = useState('/api/me');
  const [logoutEndpoint, setLogoutEndpoint] = useState('/api/auth/logout');
  
  // UI State
  const [loading, setLoading] = useState(false);
  const [scanStatus, setScanStatus] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);
  
  // Accordion state
  const [activeTab, setActiveTab] = useState<string>('auth');

  // Polling logic
  useEffect(() => {
    let interval: NodeJS.Timeout;
    if (scanStatus?.status === 'queued' || (scanStatus?.status && scanStatus.status.startsWith('running'))) {
      interval = setInterval(async () => {
        try {
          const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:4500'}/api/scan/${scanStatus.id}/status`);
          if (res.ok) {
            const data = await res.json();
            setScanStatus(data);
            if (data.status === 'completed' || data.status === 'failed') {
              setLoading(false);
            }
          }
        } catch (err) {
          console.error('Polling error', err);
        }
      }, 2000);
    }
    return () => clearInterval(interval);
  }, [scanStatus]);

  const handleScan = async () => {
    setLoading(true);
    setError(null);
    setScanStatus(null);
    
    const payload = {
      targetUrl,
      spec: spec.trim() || undefined,
      auth: {
        userA: userAToken ? { token: userAToken } : undefined,
        userB: userBToken ? { token: userBToken } : undefined
      },
      adminPaths: adminPaths.split(',').map(p => p.trim()),
      protectedEndpoint: protectedEndpoint.trim() || undefined,
      logoutEndpoint: logoutEndpoint.trim() || undefined
    };

    try {
      const res = await fetch((process.env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:4500') + '/api/scan/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      
      if (!res.ok) throw new Error(`Server returned ${res.status}: ${await res.text()}`);
      const data = await res.json();
      setScanStatus({ id: data.scanId, status: data.status, progress: 0 });
    } catch (err: any) {
      setError(err.message || 'An error occurred during the scan.');
      setLoading(false);
    }
  };

  const downloadReport = (type: 'pdf' | 'docx' | 'html') => {
    if (!scanStatus?.id) return;
    window.open(`${process.env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:4500'}/api/scan/${scanStatus.id}/report/${type}`, '_blank');
  };

  const getStatusIcon = (severity: string) => {
    switch(severity) {
      case 'CRITICAL': return <AlertTriangle className="text-rose-600 w-5 h-5" />;
      case 'HIGH': return <AlertTriangle className="text-rose-500 w-5 h-5" />;
      case 'MEDIUM': return <AlertTriangle className="text-amber-500 w-5 h-5" />;
      case 'LOW': return <Info className="text-blue-500 w-5 h-5" />;
      default: return <Info className="text-slate-500 w-5 h-5" />;
    }
  };

  return (
    <div className="w-full max-w-6xl mx-auto p-6 text-slate-200">
      <div className="bg-slate-900 border border-slate-800 rounded-xl shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="bg-slate-950 p-6 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-indigo-500/20 rounded-lg">
              <Shield className="text-indigo-400 w-6 h-6" />
            </div>
            <div>
              <h2 className="text-xl font-semibold text-white tracking-tight">API Security Scanning Engine</h2>
              <p className="text-slate-400 text-sm">Automated OWASP API Top 10 Audit</p>
            </div>
          </div>
          <button 
            onClick={handleScan}
            disabled={loading || !targetUrl}
            className="flex items-center gap-2 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 disabled:cursor-not-allowed text-white px-5 py-2.5 rounded-lg font-medium transition-colors"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4 fill-current" />}
            {loading ? 'Running Scan...' : 'Start Full Audit'}
          </button>
        </div>

        <div className="p-6 grid grid-cols-1 lg:grid-cols-3 gap-8">
          {/* Config Sidebar */}
          <div className="lg:col-span-1 space-y-6">
            <div className="space-y-2">
              <label className="text-sm font-medium text-slate-300">Target Base URL *</label>
              <input 
                type="text" 
                value={targetUrl}
                onChange={e => setTargetUrl(e.target.value)}
                placeholder="https://api.example.com"
                className="w-full bg-slate-950 border border-slate-800 rounded-lg px-4 py-2 text-white focus:ring-2 focus:ring-indigo-500 focus:border-transparent outline-none"
              />
            </div>

            <div className="space-y-2">
              <h3 className="text-sm font-semibold text-slate-400 uppercase tracking-wider mb-3">Scan Configuration</h3>
              
              {/* OpenAPI Spec */}
              <div className="border border-slate-800 rounded-lg overflow-hidden bg-slate-900">
                <button 
                  onClick={() => setActiveTab(activeTab === 'spec' ? '' : 'spec')}
                  className="w-full flex items-center justify-between p-3 bg-slate-800/50 hover:bg-slate-800 transition-colors"
                >
                  <span className="text-sm font-medium text-slate-200">OpenAPI Spec (Optional)</span>
                  {activeTab === 'spec' ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                </button>
                {activeTab === 'spec' && (
                  <div className="p-4 bg-slate-900 border-t border-slate-800">
                    <textarea 
                      placeholder="Paste JSON or YAML OpenAPI spec here..." 
                      value={spec} 
                      onChange={e => setSpec(e.target.value)} 
                      className="w-full h-32 bg-slate-950 border border-slate-800 rounded px-3 py-2 text-sm outline-none focus:border-indigo-500 text-white font-mono"
                    />
                  </div>
                )}
              </div>

              {/* Authentication Setup */}
              <div className="border border-slate-800 rounded-lg overflow-hidden bg-slate-900">
                <button 
                  onClick={() => setActiveTab(activeTab === 'auth' ? '' : 'auth')}
                  className="w-full flex items-center justify-between p-3 bg-slate-800/50 hover:bg-slate-800 transition-colors"
                >
                  <span className="text-sm font-medium text-slate-200">Authentication (Required for BOLA/IDOR)</span>
                  {activeTab === 'auth' ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                </button>
                {activeTab === 'auth' && (
                  <div className="p-4 space-y-3 bg-slate-900 border-t border-slate-800">
                    <div>
                      <label className="text-xs text-slate-400 block mb-1">User A Token (Attacker)</label>
                      <input type="text" placeholder="Bearer eyJhbG..." value={userAToken} onChange={e => setUserAToken(e.target.value)} className="w-full bg-slate-950 border border-slate-800 rounded px-3 py-1.5 text-sm outline-none focus:border-indigo-500 text-white" />
                    </div>
                    <div>
                      <label className="text-xs text-slate-400 block mb-1">User B Token (Victim)</label>
                      <input type="text" placeholder="Bearer eyJhbG..." value={userBToken} onChange={e => setUserBToken(e.target.value)} className="w-full bg-slate-950 border border-slate-800 rounded px-3 py-1.5 text-sm outline-none focus:border-indigo-500 text-white" />
                    </div>
                  </div>
                )}
              </div>

              {/* Endpoint Context */}
              <div className="border border-slate-800 rounded-lg overflow-hidden bg-slate-900">
                <button 
                  onClick={() => setActiveTab(activeTab === 'endpoints' ? '' : 'endpoints')}
                  className="w-full flex items-center justify-between p-3 bg-slate-800/50 hover:bg-slate-800 transition-colors"
                >
                  <span className="text-sm font-medium text-slate-200">Endpoint Context</span>
                  {activeTab === 'endpoints' ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                </button>
                {activeTab === 'endpoints' && (
                  <div className="p-4 space-y-3 bg-slate-900 border-t border-slate-800">
                    <div>
                      <label className="text-xs text-slate-400 block mb-1">Protected Identity Endpoint</label>
                      <input type="text" value={protectedEndpoint} onChange={e => setProtectedEndpoint(e.target.value)} className="w-full bg-slate-950 border border-slate-800 rounded px-3 py-1.5 text-sm outline-none focus:border-indigo-500 text-white" />
                    </div>
                    <div>
                      <label className="text-xs text-slate-400 block mb-1">Logout Endpoint</label>
                      <input type="text" value={logoutEndpoint} onChange={e => setLogoutEndpoint(e.target.value)} className="w-full bg-slate-950 border border-slate-800 rounded px-3 py-1.5 text-sm outline-none focus:border-indigo-500 text-white" />
                    </div>
                    <div>
                      <label className="text-xs text-slate-400 block mb-1">Admin Paths (Comma separated)</label>
                      <input type="text" value={adminPaths} onChange={e => setAdminPaths(e.target.value)} className="w-full bg-slate-950 border border-slate-800 rounded px-3 py-1.5 text-sm outline-none focus:border-indigo-500 text-white" />
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Results Area */}
          <div className="lg:col-span-2">
            <div className="h-full min-h-[500px] bg-slate-950/50 rounded-xl border border-slate-800 p-6 flex flex-col">
              {!scanStatus && !error && !loading && (
                <div className="flex-1 flex flex-col items-center justify-center text-slate-500">
                  <Shield className="w-12 h-12 mb-3 opacity-20" />
                  <p>Configure tokens and click Start Full Audit.</p>
                </div>
              )}
              
              {loading && scanStatus && (
                <div className="flex flex-col items-center justify-center text-indigo-400 mb-8 mt-10">
                  <Loader2 className="w-10 h-10 animate-spin mb-4" />
                  <p className="animate-pulse mb-2 text-lg font-medium">Running Security Audit...</p>
                  <p className="text-slate-400 text-sm">{scanStatus.status.replace('running:', 'Testing: ').toUpperCase()}</p>
                  
                  <div className="w-full max-w-md mt-6 bg-slate-900 rounded-full h-3 border border-slate-800">
                    <div className="bg-indigo-500 h-2.5 rounded-full transition-all duration-500" style={{ width: `${scanStatus.progress}%` }}></div>
                  </div>
                  <p className="mt-2 text-xs text-slate-500">{scanStatus.progress}% Complete</p>
                </div>
              )}

              {error && (
                <div className="p-4 bg-rose-500/10 border border-rose-500/20 rounded-lg text-rose-400">
                  <p className="font-medium flex items-center gap-2"><AlertTriangle className="w-5 h-5"/> Error executing scan</p>
                  <p className="text-sm mt-1">{error}</p>
                </div>
              )}

              {scanStatus?.status === 'completed' && (
                <div className="space-y-6 flex-1">
                  {/* Summary Dashboard */}
                  <div className="p-6 bg-slate-900 border border-slate-800 rounded-xl">
                    <div className="flex justify-between items-start mb-6">
                      <div>
                        <h3 className="text-xl font-bold text-white mb-1">Scan Complete</h3>
                        <p className="text-sm text-slate-400">Found {scanStatus.totalFindings} vulnerabilities</p>
                      </div>
                      <div className="flex gap-2">
                        <button onClick={() => downloadReport('pdf')} className="flex items-center gap-2 px-3 py-1.5 bg-rose-600 hover:bg-rose-500 text-white text-sm rounded-lg transition-colors"><FileDown className="w-4 h-4"/> PDF Report</button>
                        <button onClick={() => downloadReport('docx')} className="flex items-center gap-2 px-3 py-1.5 bg-blue-600 hover:bg-blue-500 text-white text-sm rounded-lg transition-colors"><FileDown className="w-4 h-4"/> DOCX</button>
                      </div>
                    </div>

                    {scanStatus.metrics && (
                      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
                        <div className="p-4 bg-slate-950 rounded-lg border border-slate-800 text-center">
                          <p className="text-xs text-slate-500 uppercase">Critical</p>
                          <p className="text-2xl font-bold text-rose-600">{scanStatus.metrics.severity?.CRITICAL || 0}</p>
                        </div>
                        <div className="p-4 bg-slate-950 rounded-lg border border-slate-800 text-center">
                          <p className="text-xs text-slate-500 uppercase">High</p>
                          <p className="text-2xl font-bold text-rose-500">{scanStatus.metrics.severity?.HIGH || 0}</p>
                        </div>
                        <div className="p-4 bg-slate-950 rounded-lg border border-slate-800 text-center">
                          <p className="text-xs text-slate-500 uppercase">Medium</p>
                          <p className="text-2xl font-bold text-amber-500">{scanStatus.metrics.severity?.MEDIUM || 0}</p>
                        </div>
                        <div className="p-4 bg-slate-950 rounded-lg border border-slate-800 text-center">
                          <p className="text-xs text-slate-500 uppercase">Risk Rating</p>
                          <p className="text-xl font-bold" style={{color: scanStatus.metrics.riskColor}}>{scanStatus.metrics.riskRating}</p>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Findings Preview */}
                  {scanStatus.totalFindings > 0 ? (
                    <div>
                      <h3 className="text-sm font-semibold text-slate-400 uppercase tracking-wider mb-3">Vulnerability Preview</h3>
                      <div className="space-y-3">
                        <p className="text-xs text-slate-500 mb-2">Download the full PDF/DOCX report for detailed evidence and reproduction steps.</p>
                        <div className="p-4 bg-slate-900 border border-slate-800 rounded-lg flex items-center justify-between">
                          <span className="text-sm text-slate-300">Detailed findings are available in the generated enterprise report.</span>
                          <button onClick={() => downloadReport('html')} className="text-indigo-400 text-sm hover:underline">Open HTML Report</button>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="p-6 text-center border border-emerald-500/20 bg-emerald-500/5 rounded-lg">
                      <CheckCircle className="w-10 h-10 text-emerald-500 mx-auto mb-2" />
                      <p className="text-emerald-400 font-medium">No Vulnerabilities Detected</p>
                      <p className="text-sm text-emerald-500/70 mt-1">The automated scan did not find any policy violations.</p>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
