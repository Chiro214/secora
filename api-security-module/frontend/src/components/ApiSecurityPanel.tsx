'use client';
import { useState, useEffect } from 'react';
import { Shield, Play, ChevronDown, ChevronUp, CheckCircle, AlertTriangle, XCircle, Info, Loader2 } from 'lucide-react';

export default function ApiSecurityPanel() {
  const [targetUrl, setTargetUrl] = useState('');
  
  // Test configs
  const [idorConfig, setIdorConfig] = useState({ enabled: true, attackerToken: '', victimResourceId: '', expectedVictimData: '' });
  const [workflowConfig, setWorkflowConfig] = useState({ enabled: true, finalEndpoint: '', method: 'POST', freshToken: '', safeToDoubleCall: false });
  const [tenantBleedConfig, setTenantBleedConfig] = useState({ enabled: true, tenantAToken: '', tenantBEndpoint: '', expectedTenantData: '' });
  
  // UI State
  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState<{ testResults: any[], findings: any[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  
  // Accordion state
  const [activeTab, setActiveTab] = useState<string>('idor');



  const handleScan = async () => {
    setLoading(true);
    setError(null);
    setResults(null);
    
    const payload = {
      targetUrl,
      testConfig: {
        ...(idorConfig.enabled ? { idorConfig } : {}),
        ...(workflowConfig.enabled ? { workflowConfig } : {}),
        ...(tenantBleedConfig.enabled ? { tenantBleedConfig } : {})
      }
    };

    try {
      const res = await fetch(process.env.NEXT_PUBLIC_API_URL + '/api/tests/scan', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': 'Bearer standalone-dev-token' // Dummy token to bypass standalone mock auth
        },
        body: JSON.stringify(payload)
      });
      
      if (!res.ok) {
        throw new Error(`Server returned ${res.status}: ${await res.text()}`);
      }
      
      const data = await res.json();
      setResults(data);
    } catch (err: any) {
      setError(err.message || 'An error occurred during the scan.');
    } finally {
      setLoading(false);
    }
  };

  const getStatusIcon = (status: string) => {
    switch(status) {
      case 'PASS': return <CheckCircle className="text-emerald-500 w-5 h-5" />;
      case 'FAIL': return <AlertTriangle className="text-rose-500 w-5 h-5" />;
      case 'PUBLIC_NO_AUTH': return <Info className="text-amber-500 w-5 h-5" />;
      default: return <XCircle className="text-slate-500 w-5 h-5" />;
    }
  };

  return (
    <div className="w-full max-w-5xl mx-auto p-6 text-slate-200">
      <div className="bg-slate-900 border border-slate-800 rounded-xl shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="bg-slate-950 p-6 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-indigo-500/20 rounded-lg">
              <Shield className="text-indigo-400 w-6 h-6" />
            </div>
            <div>
              <h2 className="text-xl font-semibold text-white tracking-tight">API Security Scanning Engine</h2>
              <p className="text-slate-400 text-sm">Authorized boundary & integration checks</p>
            </div>
          </div>
          <button 
            onClick={handleScan}
            disabled={loading || !targetUrl}
            className="flex items-center gap-2 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 disabled:cursor-not-allowed text-white px-5 py-2.5 rounded-lg font-medium transition-colors"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4 fill-current" />}
            {loading ? 'Running Scan...' : 'Run Scan'}
          </button>
        </div>

        <div className="p-6 grid grid-cols-1 lg:grid-cols-3 gap-8">
          {/* Config Sidebar */}
          <div className="lg:col-span-1 space-y-6">
            <div className="space-y-2">
              <label className="text-sm font-medium text-slate-300">Target Base URL</label>
              <input 
                type="text" 
                value={targetUrl}
                onChange={e => setTargetUrl(e.target.value)}
                placeholder="https://api.example.com"
                className="w-full bg-slate-950 border border-slate-800 rounded-lg px-4 py-2 text-white focus:ring-2 focus:ring-indigo-500 focus:border-transparent outline-none"
              />
            </div>

            <div className="space-y-2">
              <h3 className="text-sm font-semibold text-slate-400 uppercase tracking-wider mb-3">Test Modules</h3>
              
              {/* IDOR Accordion */}
              <div className="border border-slate-800 rounded-lg overflow-hidden bg-slate-900">
                <button 
                  onClick={() => setActiveTab(activeTab === 'idor' ? '' : 'idor')}
                  className="w-full flex items-center justify-between p-3 bg-slate-800/50 hover:bg-slate-800 transition-colors"
                >
                  <div className="flex items-center gap-2">
                    <input 
                      type="checkbox" 
                      checked={idorConfig.enabled} 
                      onChange={e => { e.stopPropagation(); setIdorConfig({...idorConfig, enabled: e.target.checked}) }}
                      className="rounded border-slate-600 text-indigo-500 focus:ring-indigo-500 bg-slate-950"
                    />
                    <span className="text-sm font-medium text-slate-200">IDOR Check</span>
                  </div>
                  {activeTab === 'idor' ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                </button>
                {activeTab === 'idor' && (
                  <div className="p-4 space-y-3 bg-slate-900 border-t border-slate-800">
                    <input type="text" placeholder="Attacker Token (Bearer)" value={idorConfig.attackerToken} onChange={e => setIdorConfig({...idorConfig, attackerToken: e.target.value})} className="w-full bg-slate-950 border border-slate-800 rounded px-3 py-1.5 text-sm outline-none focus:border-indigo-500 text-white" />
                    <input type="text" placeholder="Victim Resource ID" value={idorConfig.victimResourceId} onChange={e => setIdorConfig({...idorConfig, victimResourceId: e.target.value})} className="w-full bg-slate-950 border border-slate-800 rounded px-3 py-1.5 text-sm outline-none focus:border-indigo-500 text-white" />
                    <input type="text" placeholder="Expected Victim Data (Snippet)" value={idorConfig.expectedVictimData} onChange={e => setIdorConfig({...idorConfig, expectedVictimData: e.target.value})} className="w-full bg-slate-950 border border-slate-800 rounded px-3 py-1.5 text-sm outline-none focus:border-indigo-500 text-white" />
                  </div>
                )}
              </div>

              {/* Workflow Bypass Accordion */}
              <div className="border border-slate-800 rounded-lg overflow-hidden bg-slate-900">
                <button 
                  onClick={() => setActiveTab(activeTab === 'workflow' ? '' : 'workflow')}
                  className="w-full flex items-center justify-between p-3 bg-slate-800/50 hover:bg-slate-800 transition-colors"
                >
                  <div className="flex items-center gap-2">
                    <input 
                      type="checkbox" 
                      checked={workflowConfig.enabled} 
                      onChange={e => { e.stopPropagation(); setWorkflowConfig({...workflowConfig, enabled: e.target.checked}) }}
                      className="rounded border-slate-600 text-indigo-500 focus:ring-indigo-500 bg-slate-950"
                    />
                    <span className="text-sm font-medium text-slate-200">Workflow Bypass</span>
                  </div>
                  {activeTab === 'workflow' ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                </button>
                {activeTab === 'workflow' && (
                  <div className="p-4 space-y-3 bg-slate-900 border-t border-slate-800">
                    <input type="text" placeholder="Final Endpoint (e.g. /checkout)" value={workflowConfig.finalEndpoint} onChange={e => setWorkflowConfig({...workflowConfig, finalEndpoint: e.target.value})} className="w-full bg-slate-950 border border-slate-800 rounded px-3 py-1.5 text-sm outline-none focus:border-indigo-500 text-white" />
                    <select value={workflowConfig.method} onChange={e => setWorkflowConfig({...workflowConfig, method: e.target.value})} className="w-full bg-slate-950 border border-slate-800 rounded px-3 py-1.5 text-sm outline-none focus:border-indigo-500 text-white">
                      <option>POST</option><option>PUT</option><option>DELETE</option><option>GET</option>
                    </select>
                    <input type="text" placeholder="Fresh Token (Unauthenticated state)" value={workflowConfig.freshToken} onChange={e => setWorkflowConfig({...workflowConfig, freshToken: e.target.value})} className="w-full bg-slate-950 border border-slate-800 rounded px-3 py-1.5 text-sm outline-none focus:border-indigo-500 text-white" />
                    <label className="flex items-center gap-2 text-xs text-slate-400 mt-2">
                      <input type="checkbox" checked={workflowConfig.safeToDoubleCall} onChange={e => setWorkflowConfig({...workflowConfig, safeToDoubleCall: e.target.checked})} className="rounded bg-slate-950 border-slate-700" />
                      Allow double-call baseline for non-idempotent methods
                    </label>
                  </div>
                )}
              </div>

              {/* Tenant Bleed Accordion */}
              <div className="border border-slate-800 rounded-lg overflow-hidden bg-slate-900">
                <button 
                  onClick={() => setActiveTab(activeTab === 'tenant' ? '' : 'tenant')}
                  className="w-full flex items-center justify-between p-3 bg-slate-800/50 hover:bg-slate-800 transition-colors"
                >
                  <div className="flex items-center gap-2">
                    <input 
                      type="checkbox" 
                      checked={tenantBleedConfig.enabled} 
                      onChange={e => { e.stopPropagation(); setTenantBleedConfig({...tenantBleedConfig, enabled: e.target.checked}) }}
                      className="rounded border-slate-600 text-indigo-500 focus:ring-indigo-500 bg-slate-950"
                    />
                    <span className="text-sm font-medium text-slate-200">Tenant Bleed</span>
                  </div>
                  {activeTab === 'tenant' ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                </button>
                {activeTab === 'tenant' && (
                  <div className="p-4 space-y-3 bg-slate-900 border-t border-slate-800">
                    <input type="text" placeholder="Tenant A Token (Attacker)" value={tenantBleedConfig.tenantAToken} onChange={e => setTenantBleedConfig({...tenantBleedConfig, tenantAToken: e.target.value})} className="w-full bg-slate-950 border border-slate-800 rounded px-3 py-1.5 text-sm outline-none focus:border-indigo-500 text-white" />
                    <input type="text" placeholder="Tenant B Endpoint (Victim)" value={tenantBleedConfig.tenantBEndpoint} onChange={e => setTenantBleedConfig({...tenantBleedConfig, tenantBEndpoint: e.target.value})} className="w-full bg-slate-950 border border-slate-800 rounded px-3 py-1.5 text-sm outline-none focus:border-indigo-500 text-white" />
                    <input type="text" placeholder="Expected Tenant B Data" value={tenantBleedConfig.expectedTenantData} onChange={e => setTenantBleedConfig({...tenantBleedConfig, expectedTenantData: e.target.value})} className="w-full bg-slate-950 border border-slate-800 rounded px-3 py-1.5 text-sm outline-none focus:border-indigo-500 text-white" />
                  </div>
                )}
              </div>

            </div>
          </div>

          {/* Results Area */}
          <div className="lg:col-span-2">
            <div className="h-full min-h-[400px] bg-slate-950/50 rounded-xl border border-slate-800 p-6">
              {!results && !error && !loading && (
                <div className="h-full flex flex-col items-center justify-center text-slate-500">
                  <Shield className="w-12 h-12 mb-3 opacity-20" />
                  <p>Configure tests and run a scan to see results.</p>
                </div>
              )}
              
              {loading && (
                <div className="h-full flex flex-col items-center justify-center text-indigo-400">
                  <Loader2 className="w-10 h-10 animate-spin mb-4" />
                  <p className="animate-pulse">Analyzing authorization boundaries...</p>
                </div>
              )}

              {error && (
                <div className="p-4 bg-rose-500/10 border border-rose-500/20 rounded-lg text-rose-400">
                  <p className="font-medium flex items-center gap-2"><AlertTriangle className="w-5 h-5"/> Error executing scan</p>
                  <p className="text-sm mt-1">{error}</p>
                </div>
              )}

              {results && (
                <div className="space-y-6">
                  {/* Summary statuses */}
                  <div>
                    <h3 className="text-sm font-semibold text-slate-400 uppercase tracking-wider mb-3">Test Results</h3>
                    <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                      {results.testResults.map((tr, i) => (
                        <div key={i} className="flex items-center gap-3 p-3 bg-slate-900 border border-slate-800 rounded-lg">
                          {getStatusIcon(tr.status)}
                          <div>
                            <p className="text-sm font-medium text-white">{tr.test}</p>
                            <p className="text-xs text-slate-500">{tr.status}</p>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Findings */}
                  {results.findings.length > 0 && (
                    <div>
                      <h3 className="text-sm font-semibold text-slate-400 uppercase tracking-wider mb-3">Generated Findings ({results.findings.length})</h3>
                      <div className="space-y-4">
                        {results.findings.map((f, i) => (
                          <div key={i} className="bg-slate-900 border border-rose-500/30 rounded-lg p-4">
                            <div className="flex items-start justify-between mb-2">
                              <h4 className="text-lg font-semibold text-rose-400">{f.title}</h4>
                              <span className="px-2 py-1 bg-rose-500/10 text-rose-400 text-xs font-bold rounded">{f.severity}</span>
                            </div>
                            <p className="text-sm text-slate-300 mb-4">{f.description}</p>
                            
                            <div className="grid grid-cols-2 gap-4 text-xs mb-4 p-3 bg-slate-950 rounded border border-slate-800">
                              <div><span className="text-slate-500">Category:</span> <span className="text-slate-300">{f.category}</span></div>
                              <div><span className="text-slate-500">OWASP:</span> <span className="text-slate-300">{f.owasp}</span></div>
                              <div><span className="text-slate-500">CWE:</span> <span className="text-slate-300">{f.cwe}</span></div>
                              <div><span className="text-slate-500">CVSS:</span> <span className="text-slate-300">{f.cvss}</span></div>
                            </div>

                            {f.evidence && f.evidence.length > 0 && (
                              <div className="space-y-2">
                                <span className="text-xs font-semibold text-slate-400">Evidence:</span>
                                {f.evidence.map((ev: any, j: number) => (
                                  <div key={j} className="text-xs font-mono bg-black p-2 rounded text-slate-300 border border-slate-800 overflow-x-auto whitespace-pre-wrap">
                                    <span className="text-indigo-400 block mb-1">{ev.type} - {ev.title}</span>
                                    {ev.content}
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {results.testResults.length > 0 && results.findings.length === 0 && (
                    <div className="p-6 text-center border border-emerald-500/20 bg-emerald-500/5 rounded-lg">
                      <CheckCircle className="w-10 h-10 text-emerald-500 mx-auto mb-2" />
                      <p className="text-emerald-400 font-medium">No Vulnerabilities Detected</p>
                      <p className="text-sm text-emerald-500/70 mt-1">All integration tests passed cleanly.</p>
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
