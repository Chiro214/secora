'use client';

import React, { useState, useEffect, useRef } from 'react';
import { Navbar } from '@/components/layout/Navbar';
import { CyberGrid } from '@/components/3d/CyberGrid';
import {
  Shield,
  Upload,
  FileCode2,
  Smartphone,
  Monitor,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Download,
  Trash2,
  Cpu,
  Lock,
  FileJson,
  Loader2,
  ChevronDown,
  ChevronUp,
  History,
  Sparkles,
  ShieldCheck,
  Award,
  Layers,
} from 'lucide-react';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000';

interface EvidenceItem {
  id: string;
  type: string;
  title: string;
  content: string;
}

interface BinaryFinding {
  id: string;
  title: string;
  description: string;
  category: string;
  severity: 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW' | 'INFO';
  cvss?: number;
  cvssVector?: string;
  cveId?: string;
  cwe?: string;
  owasp?: string;
  remediation: string;
  businessImpact?: string;
  complianceMappings?: Record<string, Array<{ id: string; desc: string }>>;
  evidence: EvidenceItem[];
}

interface BinaryScanRecord {
  id: string;
  status: string;
  progress: number;
  currentPhase?: string;
  duration?: number;
  error?: string;
  createdAt: string;
  config?: {
    fileType?: 'APK' | 'EXE';
    fileName?: string;
    fileSize?: number;
    auditProfile?: string;
  };
  stats?: {
    fileType?: 'APK' | 'EXE';
    fileName?: string;
    fileSize?: number;
    hashes?: { md5: string; sha1: string; sha256: string };
    sbomComponents?: Array<{ name: string; version?: string | null; source: string }>;
    binaryMetadata?: any;
    certInScorecard?: Array<{ control: string; title: string; status: 'PASS' | 'FAIL' | 'WARN'; detail: string }>;
    executiveSummary?: any;
    complianceSummary?: any;
    findingsCount?: number;
    criticalCount?: number;
    highCount?: number;
    mediumCount?: number;
    lowCount?: number;
    infoCount?: number;
  };
  findings?: BinaryFinding[];
}

const SEVERITY_STYLES: Record<string, string> = {
  CRITICAL: 'bg-red-500/20 text-red-300 border-red-500/40',
  HIGH: 'bg-orange-500/20 text-orange-300 border-orange-500/40',
  MEDIUM: 'bg-yellow-500/20 text-yellow-300 border-yellow-500/40',
  LOW: 'bg-blue-500/20 text-blue-300 border-blue-500/40',
  INFO: 'bg-slate-500/20 text-slate-300 border-slate-500/40',
};

function formatBytes(bytes?: number) {
  if (!bytes) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${(bytes / Math.pow(k, i)).toFixed(2)} ${sizes[i]}`;
}

export default function BinaryScanPage() {
  const [authReady, setAuthReady] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [auditProfile, setAuditProfile] = useState<'CERTIN_ENTERPRISE' | 'DEEP_STATIC_ENTROPY'>('CERTIN_ENTERPRISE');
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const [history, setHistory] = useState<BinaryScanRecord[]>([]);
  const [activeScan, setActiveScan] = useState<BinaryScanRecord | null>(null);
  const [severityFilter, setSeverityFilter] = useState<string>('ALL');
  const [expandedFinding, setExpandedFinding] = useState<string | null>(null);
  const [downloadingPdf, setDownloadingPdf] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const getAuthHeaders = (): Record<string, string> => {
    const token = typeof window !== 'undefined' ? localStorage.getItem('token') : null;
    if (!token) return {};
    return { Authorization: `Bearer ${token}` };
  };

  const fetchHistory = async () => {
    try {
      const res = await fetch(`${API_URL}/api/binary-scans`, { headers: getAuthHeaders() });
      if (res.ok) setHistory(await res.json());
    } catch {
      /* ignore */
    }
  };

  const fetchScanDetail = async (scanId: string) => {
    try {
      const res = await fetch(`${API_URL}/api/binary-scans/${scanId}`, { headers: getAuthHeaders() });
      if (res.ok) {
        const data = await res.json();
        setActiveScan(data);
        return data;
      }
    } catch {
      /* ignore */
    }
    return null;
  };

  useEffect(() => {
    const token = localStorage.getItem('token');
    if (!token) {
      window.location.href = '/login?redirect=/binary-scan';
      return;
    }
    setAuthReady(true);
    fetchHistory();
  }, []);

  useEffect(() => {
    if (!activeScan || activeScan.status !== 'RUNNING') return;
    const interval = setInterval(async () => {
      const updated = await fetchScanDetail(activeScan.id);
      if (updated && updated.status !== 'RUNNING') fetchHistory();
    }, 1500);
    return () => clearInterval(interval);
  }, [activeScan?.id, activeScan?.status]);

  const handleFileSelect = (file: File | null) => {
    setUploadError(null);
    if (!file) return;
    const ext = file.name.split('.').pop()?.toLowerCase();
    if (ext !== 'apk' && ext !== 'exe') {
      setUploadError('Unsupported file type. Please select an Android (.apk) or Windows (.exe) binary.');
      return;
    }
    if (file.size > 15 * 1024 * 1024 * 1024) {
      setUploadError('File exceeds the 15 GB enterprise binary limit.');
      return;
    }
    setSelectedFile(file);
  };

  const handleStartScan = async () => {
    if (!selectedFile) return;
    setUploading(true);
    setUploadError(null);

    try {
      const formData = new FormData();
      formData.append('binary', selectedFile);
      formData.append('auditProfile', auditProfile);

      const res = await fetch(`${API_URL}/api/binary-scans/upload`, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: formData,
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to upload binary for scanning');

      setSelectedFile(null);
      await fetchHistory();
      await fetchScanDetail(data.scanId);
    } catch (err: any) {
      setUploadError(err.message || 'Upload failed');
    } finally {
      setUploading(false);
    }
  };

  const handleDeleteScan = async (scanId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      const res = await fetch(`${API_URL}/api/binary-scans/${scanId}`, { method: 'DELETE', headers: getAuthHeaders() });
      if (res.ok) {
        if (activeScan?.id === scanId) setActiveScan(null);
        fetchHistory();
      }
    } catch {
      /* ignore */
    }
  };

  const handleDownloadJson = () => {
    if (!activeScan) return;
    const blob = new Blob([JSON.stringify(activeScan, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `secora-binary-audit-${activeScan.stats?.fileName || activeScan.id}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadSarif = async () => {
    if (!activeScan) return;
    const res = await fetch(`${API_URL}/api/binary-scans/${activeScan.id}/sarif`, { headers: getAuthHeaders() });
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `secora-binary-${activeScan.id}.sarif`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadPdf = async () => {
    if (!activeScan) return;
    setDownloadingPdf(true);
    try {
      const genRes = await fetch(`${API_URL}/api/reports/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
        body: JSON.stringify({ scanId: activeScan.id, format: 'PDF' }),
      });
      if (!genRes.ok) throw new Error('PDF generation failed');
      const report = await genRes.json();

      let dlRes = await fetch(`${API_URL}/api/reports/${report.id}/download`, { headers: getAuthHeaders() });
      if (!dlRes.ok) {
        await new Promise((r) => setTimeout(r, 2000));
        dlRes = await fetch(`${API_URL}/api/reports/${report.id}/download`, { headers: getAuthHeaders() });
      }
      if (!dlRes.ok) throw new Error('Report download not ready yet');

      const blob = await dlRes.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `secora-certin-binary-report-${activeScan.id}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err: any) {
      alert(err.message || 'Could not generate PDF report');
    } finally {
      setDownloadingPdf(false);
    }
  };

  if (!authReady) return null;

  const meta = activeScan?.stats?.binaryMetadata;
  const fileType = activeScan?.stats?.fileType || activeScan?.config?.fileType;
  const execSummary = activeScan?.stats?.executiveSummary;
  const scorecard = activeScan?.stats?.certInScorecard || [];
  const sbom = activeScan?.stats?.sbomComponents || [];
  const signingCert = fileType === 'APK' ? meta?.signing?.certificate : meta?.authenticodeCert;
  const filteredFindings = (activeScan?.findings || []).filter(
    (f) => severityFilter === 'ALL' || f.severity === severityFilter
  );

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 relative overflow-hidden">
      <CyberGrid />
      <Navbar />

      <div className="container mx-auto px-4 pt-24 pb-20 relative z-10 max-w-7xl">
        <div className="mb-8 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-cyan-500/10 border border-cyan-500/30 text-cyan-300 text-xs font-mono mb-3">
              <ShieldCheck className="w-3.5 h-3.5" />
              CERT-IN &amp; OWASP MASVS ENTERPRISE BINARY AUDITOR
            </div>
            <h1 className="text-3xl md:text-4xl font-bold bg-gradient-to-r from-cyan-300 via-blue-400 to-purple-400 bg-clip-text text-transparent">
              APK &amp; EXE Security Analyzer
            </h1>
            <p className="text-slate-400 text-sm mt-1">
              Dedicated static binary analysis for Android (.apk) and Windows PE (.exe) artifacts — isolated from web scanning.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left Column */}
          <div className="lg:col-span-4 space-y-6">
            <div className="rounded-xl bg-slate-900/80 border border-cyan-500/30 p-5 backdrop-blur-xl shadow-xl">
              <h2 className="text-sm font-bold uppercase tracking-wider text-cyan-300 flex items-center gap-2 mb-4">
                <Upload className="w-4 h-4" />
                Upload Binary Artifact
              </h2>

              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDragging(false);
                  handleFileSelect(e.dataTransfer.files?.[0] || null);
                }}
                onClick={() => fileInputRef.current?.click()}
                className={`border-2 border-dashed rounded-xl p-6 text-center cursor-pointer transition-all ${
                  isDragging
                    ? 'border-cyan-400 bg-cyan-500/10'
                    : 'border-slate-700 hover:border-cyan-500/60 bg-slate-950/60'
                }`}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".apk,.exe"
                  className="hidden"
                  onChange={(e) => handleFileSelect(e.target.files?.[0] || null)}
                />
                <div className="flex justify-center gap-3 mb-3">
                  <Smartphone className="w-8 h-8 text-emerald-400" />
                  <Monitor className="w-8 h-8 text-blue-400" />
                </div>
                {selectedFile ? (
                  <div>
                    <p className="text-sm font-semibold text-cyan-200 truncate">{selectedFile.name}</p>
                    <p className="text-xs text-slate-400 mt-1">{formatBytes(selectedFile.size)} • Ready to audit</p>
                  </div>
                ) : (
                  <div>
                    <p className="text-sm font-medium text-slate-200">Drop .APK or .EXE file here</p>
                    <p className="text-xs text-slate-500 mt-1">Streaming engine • Supports up to 15 GB</p>
                  </div>
                )}
              </div>

              <div className="mt-4 space-y-2">
                <label className="block text-[11px] font-mono uppercase text-slate-400">Audit Standard</label>
                <div className="grid grid-cols-1 gap-2">
                  <button
                    type="button"
                    onClick={() => setAuditProfile('CERTIN_ENTERPRISE')}
                    className={`text-left p-3 rounded-lg border text-xs transition-all ${
                      auditProfile === 'CERTIN_ENTERPRISE'
                        ? 'border-cyan-400 bg-cyan-500/10 text-cyan-200'
                        : 'border-slate-800 bg-slate-950/60 text-slate-400 hover:border-slate-700'
                    }`}
                  >
                    <div className="font-bold">CERT-In &amp; OWASP MASVS Compliance</div>
                    <div className="text-[11px] opacity-75 mt-0.5">
                      X.509/Authenticode certs, mitigations, secrets, SBOM CVE matching &amp; scorecard.
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setAuditProfile('DEEP_STATIC_ENTROPY')}
                    className={`text-left p-3 rounded-lg border text-xs transition-all ${
                      auditProfile === 'DEEP_STATIC_ENTROPY'
                        ? 'border-purple-400 bg-purple-500/10 text-purple-200'
                        : 'border-slate-800 bg-slate-950/60 text-slate-400 hover:border-slate-700'
                    }`}
                  >
                    <div className="font-bold">Deep Binary, ELF &amp; Entropy Audit</div>
                    <div className="text-[11px] opacity-75 mt-0.5">
                      Includes native .so ELF hardening, PE /GS &amp; IAT audit, .NET CLR &amp; Shannon entropy.
                    </div>
                  </button>
                </div>
              </div>

              {uploadError && (
                <div className="mt-3 p-2.5 rounded-lg bg-red-500/10 border border-red-500/30 text-red-300 text-xs">
                  {uploadError}
                </div>
              )}

              <button
                onClick={handleStartScan}
                disabled={!selectedFile || uploading}
                className="mt-4 w-full py-3 rounded-lg font-semibold text-sm bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 disabled:opacity-40 disabled:cursor-not-allowed text-white shadow-lg shadow-cyan-500/20 flex items-center justify-center gap-2 transition-all"
              >
                {uploading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" /> Uploading &amp; Initializing...
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4" /> Launch Enterprise Binary Audit
                  </>
                )}
              </button>
            </div>

            <div className="rounded-xl bg-slate-900/80 border border-slate-800 p-5 backdrop-blur-xl">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-300 flex items-center gap-2 mb-3">
                <History className="w-4 h-4 text-cyan-400" />
                Recent Binary Audits ({history.length})
              </h3>
              {history.length === 0 ? (
                <p className="text-xs text-slate-500 py-4 text-center">No APK or EXE audits yet.</p>
              ) : (
                <div className="space-y-2 max-h-[380px] overflow-y-auto pr-1">
                  {history.map((item) => {
                    const ft = item.stats?.fileType || item.config?.fileType || 'BIN';
                    const fn = item.stats?.fileName || item.config?.fileName || 'Binary';
                    const isSelected = activeScan?.id === item.id;
                    return (
                      <div
                        key={item.id}
                        onClick={() => fetchScanDetail(item.id)}
                        className={`p-3 rounded-lg border cursor-pointer transition-all flex items-center justify-between gap-2 ${
                          isSelected
                            ? 'border-cyan-400 bg-cyan-500/10'
                            : 'border-slate-800 bg-slate-950/60 hover:border-slate-700'
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span
                              className={`text-[10px] font-mono px-1.5 py-0.5 rounded border ${
                                ft === 'APK'
                                  ? 'border-emerald-500/40 text-emerald-300 bg-emerald-500/10'
                                  : 'border-blue-500/40 text-blue-300 bg-blue-500/10'
                              }`}
                            >
                              {ft}
                            </span>
                            <span className="text-xs font-semibold text-slate-200 truncate">{fn}</span>
                          </div>
                          <div className="text-[11px] text-slate-500 mt-1 flex items-center gap-2">
                            <span>{item.status}</span>
                            {typeof item.stats?.findingsCount === 'number' && (
                              <span>• {item.stats.findingsCount} findings</span>
                            )}
                          </div>
                        </div>
                        <button
                          onClick={(e) => handleDeleteScan(item.id, e)}
                          className="p-1.5 text-slate-500 hover:text-red-400 transition-colors"
                          title="Delete audit"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Right Column */}
          <div className="lg:col-span-8 space-y-6">
            {!activeScan ? (
              <div className="rounded-xl bg-slate-900/60 border border-slate-800 p-12 text-center backdrop-blur-xl">
                <Cpu className="w-12 h-12 text-cyan-400/60 mx-auto mb-4" />
                <h3 className="text-lg font-semibold text-slate-200">Select or Upload a Binary to Audit</h3>
                <p className="text-sm text-slate-400 max-w-md mx-auto mt-2">
                  Secora audits Android APKs (AXML Manifest, X.509 Signing Certs, Network Security Config, Native .so ELF, DEX &amp; SBOM CVEs)
                  and Windows EXEs (ASLR, DEP/NX, CFG, /GS Cookies, SafeSEH, Authenticode, .NET CLR &amp; Shannon Entropy).
                </p>
              </div>
            ) : activeScan.status === 'RUNNING' ? (
              <div className="rounded-xl bg-slate-900/80 border border-cyan-500/40 p-8 backdrop-blur-xl">
                <div className="flex items-center justify-between mb-4">
                  <div className="flex items-center gap-3">
                    <Loader2 className="w-6 h-6 text-cyan-400 animate-spin" />
                    <div>
                      <h3 className="text-lg font-bold text-white">
                        Auditing {activeScan.config?.fileName || 'Binary'}...
                      </h3>
                      <p className="text-xs text-cyan-300 font-mono">{activeScan.currentPhase || 'Analyzing...'}</p>
                    </div>
                  </div>
                  <span className="text-2xl font-mono font-bold text-cyan-300">{activeScan.progress}%</span>
                </div>
                <div className="w-full h-3 rounded-full bg-slate-950 border border-slate-800 overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-cyan-500 to-blue-500 transition-all duration-500"
                    style={{ width: `${activeScan.progress}%` }}
                  />
                </div>
              </div>
            ) : activeScan.status === 'FAILED' ? (
              <div className="rounded-xl bg-red-950/30 border border-red-500/40 p-6">
                <h3 className="text-lg font-bold text-red-300 flex items-center gap-2">
                  <AlertTriangle className="w-5 h-5" /> Binary Audit Failed
                </h3>
                <p className="text-sm text-red-200/80 mt-2">{activeScan.error || 'Unknown parsing error'}</p>
              </div>
            ) : (
              <>
                {/* Report Header & Exports */}
                <div className="rounded-xl bg-slate-900/80 border border-slate-800 p-6 backdrop-blur-xl">
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-800">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="px-2 py-0.5 rounded text-xs font-mono bg-cyan-500/20 text-cyan-300 border border-cyan-500/30">
                          {fileType}
                        </span>
                        <h2 className="text-xl font-bold text-white">{activeScan.stats?.fileName}</h2>
                      </div>
                      <p className="text-xs text-slate-400 mt-1">
                        Size: {formatBytes(activeScan.stats?.fileSize)} • Duration: {activeScan.duration || 1}s • Risk Rating:{' '}
                        <span className="font-bold text-cyan-300">{execSummary?.overallRisk?.rating || 'ASSESSED'}</span>
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        onClick={handleDownloadPdf}
                        disabled={downloadingPdf}
                        className="px-3 py-2 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-500/40 text-cyan-200 text-xs font-semibold flex items-center gap-1.5"
                      >
                        <Download className="w-3.5 h-3.5" />
                        {downloadingPdf ? 'Generating...' : 'PDF Report'}
                      </button>
                      <button
                        onClick={handleDownloadSarif}
                        className="px-3 py-2 rounded-lg bg-purple-500/20 hover:bg-purple-500/30 border border-purple-500/40 text-purple-200 text-xs font-semibold flex items-center gap-1.5"
                      >
                        <FileCode2 className="w-3.5 h-3.5" />
                        SARIF 2.1
                      </button>
                      <button
                        onClick={handleDownloadJson}
                        className="px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-semibold flex items-center gap-1.5"
                      >
                        <FileJson className="w-3.5 h-3.5" />
                        JSON
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 mt-4">
                    {[
                      { label: 'Critical', val: activeScan.stats?.criticalCount || 0, cls: 'text-red-400 border-red-500/30 bg-red-500/10' },
                      { label: 'High', val: activeScan.stats?.highCount || 0, cls: 'text-orange-400 border-orange-500/30 bg-orange-500/10' },
                      { label: 'Medium', val: activeScan.stats?.mediumCount || 0, cls: 'text-yellow-400 border-yellow-500/30 bg-yellow-500/10' },
                      { label: 'Low', val: activeScan.stats?.lowCount || 0, cls: 'text-blue-400 border-blue-500/30 bg-blue-500/10' },
                      { label: 'Info', val: activeScan.stats?.infoCount || 0, cls: 'text-slate-300 border-slate-700 bg-slate-800/50' },
                    ].map((s) => (
                      <div key={s.label} className={`p-3 rounded-lg border text-center ${s.cls}`}>
                        <div className="text-2xl font-bold font-mono">{s.val}</div>
                        <div className="text-[11px] uppercase tracking-wider">{s.label}</div>
                      </div>
                    ))}
                  </div>

                  {activeScan.stats?.hashes && (
                    <div className="mt-4 p-3 rounded-lg bg-slate-950/80 border border-slate-800 font-mono text-[11px] text-slate-400 space-y-1">
                      <div><span className="text-slate-500">SHA-256:</span> <span className="text-cyan-300 break-all">{activeScan.stats.hashes.sha256}</span></div>
                      <div><span className="text-slate-500">SHA-1:  </span> <span className="break-all">{activeScan.stats.hashes.sha1}</span></div>
                      <div><span className="text-slate-500">MD5:    </span> <span className="break-all">{activeScan.stats.hashes.md5}</span></div>
                    </div>
                  )}
                </div>

                {/* CERT-In Compliance Scorecard */}
                {scorecard.length > 0 && (
                  <div className="rounded-xl bg-slate-900/80 border border-slate-800 p-6 backdrop-blur-xl">
                    <h3 className="text-sm font-bold uppercase tracking-wider text-cyan-300 flex items-center gap-2 mb-4">
                      <Award className="w-4 h-4" />
                      CERT-In Compliance Audit Scorecard
                    </h3>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                      {scorecard.map((item, idx) => (
                        <div key={idx} className="p-3 rounded-lg bg-slate-950 border border-slate-800 flex items-center justify-between gap-3">
                          <div className="min-w-0">
                            <div className="font-mono text-[10px] text-slate-500">{item.control}</div>
                            <div className="font-semibold text-slate-200 truncate">{item.title}</div>
                            <div className="text-[11px] text-slate-400 truncate">{item.detail}</div>
                          </div>
                          <span
                            className={`px-2 py-0.5 rounded font-mono text-[10px] border shrink-0 ${
                              item.status === 'PASS'
                                ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                                : item.status === 'WARN'
                                ? 'bg-yellow-500/20 text-yellow-300 border-yellow-500/40'
                                : 'bg-red-500/20 text-red-300 border-red-500/40'
                            }`}
                          >
                            {item.status}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Security Posture Matrix */}
                {meta?.posture && (
                  <div className="rounded-xl bg-slate-900/80 border border-slate-800 p-6 backdrop-blur-xl">
                    <h3 className="text-sm font-bold uppercase tracking-wider text-cyan-300 flex items-center gap-2 mb-4">
                      <Lock className="w-4 h-4" />
                      {fileType === 'APK' ? 'Android Security Posture & Signing Certificate' : 'Windows PE Mitigations & Authenticode'}
                    </h3>
                    {fileType === 'APK' ? (
                      <div className="space-y-4">
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
                          <div className="p-3 rounded-lg bg-slate-950 border border-slate-800">
                            <div className="text-slate-500">Package</div>
                            <div className="font-mono text-slate-200 truncate mt-0.5">{meta.packageName}</div>
                          </div>
                          <div className="p-3 rounded-lg bg-slate-950 border border-slate-800">
                            <div className="text-slate-500">Version / Target SDK</div>
                            <div className="font-mono text-slate-200 mt-0.5">{meta.versionName} (API {meta.targetSdkVersion || '?'})</div>
                          </div>
                          <div className="p-3 rounded-lg bg-slate-950 border border-slate-800">
                            <div className="text-slate-500">Signing (v1 / v2+)</div>
                            <div className="font-mono text-slate-200 mt-0.5">
                              v1: {meta.posture.v1Signed ? 'Yes' : 'No'} | v2+: {meta.posture.v2OrV3Signed ? 'Yes' : 'No'}
                            </div>
                          </div>
                          {[
                            { label: 'Debuggable Disabled', ok: !meta.posture.debuggable },
                            { label: 'AllowBackup Disabled', ok: !meta.posture.allowBackup },
                            { label: 'Cleartext HTTP Blocked', ok: !meta.posture.usesCleartextTraffic },
                            { label: 'No User CA Trust', ok: !meta.posture.networkConfigUserCaTrusted },
                            { label: 'Certificate Pinning', ok: Boolean(meta.posture.networkConfigHasPinning) },
                            { label: 'No StrandHogg Risk', ok: (meta.exportedComponentsCount || 0) >= 0 && !(meta.strandHoggRisks?.length) },
                          ].map((chk) => (
                            <div key={chk.label} className="p-3 rounded-lg bg-slate-950 border border-slate-800 flex items-center justify-between">
                              <span className="text-slate-300">{chk.label}</span>
                              {chk.ok ? <CheckCircle2 className="w-4 h-4 text-emerald-400" /> : <XCircle className="w-4 h-4 text-red-400" />}
                            </div>
                          ))}
                        </div>
                      </div>
                    ) : (
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
                        <div className="p-3 rounded-lg bg-slate-950 border border-slate-800 col-span-2">
                          <div className="text-slate-500">Format &amp; Architecture</div>
                          <div className="font-mono text-slate-200 mt-0.5">
                            {meta.peFormat} • {meta.architecture} • {meta.subsystem} {meta.isDotNet ? '• .NET CLR' : ''}
                          </div>
                        </div>
                        <div className="p-3 rounded-lg bg-slate-950 border border-slate-800">
                          <div className="text-slate-500">Overlay &amp; Imports</div>
                          <div className="font-mono text-slate-200 mt-0.5">
                            {meta.importedDllsCount} DLLs • Overlay: {formatBytes(meta.overlayBytes)}
                          </div>
                        </div>
                        {[
                          { label: 'Authenticode Signed', ok: meta.posture.authenticodeSigned },
                          { label: 'ASLR (DYNAMIC_BASE)', ok: meta.posture.aslr },
                          { label: 'DEP / NX (NX_COMPAT)', ok: meta.posture.depNx },
                          { label: 'Control Flow Guard', ok: meta.posture.cfg },
                          { label: '/GS Stack Cookie', ok: meta.posture.gsCookie },
                          { label: 'SafeSEH Protected', ok: meta.posture.safeSeh },
                        ].map((chk) => (
                          <div key={chk.label} className="p-3 rounded-lg bg-slate-950 border border-slate-800 flex items-center justify-between">
                            <span className="text-slate-300">{chk.label}</span>
                            {chk.ok ? <CheckCircle2 className="w-4 h-4 text-emerald-400" /> : <XCircle className="w-4 h-4 text-red-400" />}
                          </div>
                        ))}
                      </div>
                    )}

                    {/* X.509 / Authenticode Certificate Info */}
                    {signingCert && (
                      <div className="mt-4 p-3 rounded-lg bg-slate-950 border border-slate-800 text-xs font-mono space-y-1 text-slate-300">
                        <div className="text-cyan-300 font-sans font-bold text-[11px] uppercase mb-1">X.509 Signing Certificate</div>
                        <div className="truncate"><span className="text-slate-500">Subject:</span> {signingCert.subject}</div>
                        <div className="truncate"><span className="text-slate-500">Issuer: </span> {signingCert.issuer}</div>
                        <div><span className="text-slate-500">Validity:</span> {signingCert.validFrom} → {signingCert.validTo} {signingCert.expired ? '(EXPIRED)' : ''}</div>
                      </div>
                    )}

                    {/* PE VersionInfo */}
                    {meta.versionInfo && (
                      <div className="mt-3 p-3 rounded-lg bg-slate-950 border border-slate-800 text-xs font-mono text-slate-300 grid grid-cols-2 gap-2">
                        {Object.entries(meta.versionInfo).map(([k, v]) => (
                          <div key={k} className="truncate">
                            <span className="text-slate-500">{k}:</span> {String(v)}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* SBOM / Detected Libraries */}
                {sbom.length > 0 && (
                  <div className="rounded-xl bg-slate-900/80 border border-slate-800 p-6 backdrop-blur-xl">
                    <h3 className="text-sm font-bold uppercase tracking-wider text-cyan-300 flex items-center gap-2 mb-3">
                      <Layers className="w-4 h-4" />
                      SBOM &amp; Embedded Dependencies ({sbom.length})
                    </h3>
                    <div className="flex flex-wrap gap-2">
                      {sbom.slice(0, 24).map((comp, idx) => (
                        <span key={idx} className="px-2.5 py-1 rounded bg-slate-950 border border-slate-800 text-xs font-mono text-slate-300">
                          {comp.name}{comp.version ? `@${comp.version}` : ''}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {/* Executive Summary */}
                {execSummary && (
                  <div className="rounded-xl bg-slate-900/80 border border-slate-800 p-6 backdrop-blur-xl">
                    <h3 className="text-sm font-bold uppercase tracking-wider text-cyan-300 mb-2">
                      Executive Assessment Summary
                    </h3>
                    <p className="text-sm text-slate-300">{execSummary.overallRisk?.justification}</p>
                    <p className="text-xs text-slate-400 mt-2">{execSummary.conclusion}</p>
                  </div>
                )}

                {/* Findings List */}
                <div className="rounded-xl bg-slate-900/80 border border-slate-800 p-6 backdrop-blur-xl">
                  <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                    <h3 className="text-sm font-bold uppercase tracking-wider text-white flex items-center gap-2">
                      <FileCode2 className="w-4 h-4 text-cyan-400" />
                      Audit Findings ({filteredFindings.length})
                    </h3>
                    <div className="flex flex-wrap gap-1.5">
                      {['ALL', 'CRITICAL', 'HIGH', 'MEDIUM', 'LOW', 'INFO'].map((sev) => (
                        <button
                          key={sev}
                          onClick={() => setSeverityFilter(sev)}
                          className={`px-2.5 py-1 rounded text-[11px] font-mono border transition-all ${
                            severityFilter === sev
                              ? 'bg-cyan-500/20 border-cyan-400 text-cyan-200'
                              : 'bg-slate-950 border-slate-800 text-slate-400 hover:border-slate-700'
                          }`}
                        >
                          {sev}
                        </button>
                      ))}
                    </div>
                  </div>

                  {filteredFindings.length === 0 ? (
                    <div className="p-8 text-center text-sm text-slate-400">
                      <Shield className="w-8 h-8 text-emerald-400 mx-auto mb-2" />
                      No findings matching the selected filter.
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {filteredFindings.map((f) => {
                        const isOpen = expandedFinding === f.id;
                        return (
                          <div key={f.id} className="rounded-lg border border-slate-800 bg-slate-950/70 overflow-hidden">
                            <div
                              onClick={() => setExpandedFinding(isOpen ? null : f.id)}
                              className="p-4 cursor-pointer flex items-start justify-between gap-3 hover:bg-slate-900/60 transition-colors"
                            >
                              <div className="space-y-1">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className={`px-2 py-0.5 rounded text-[10px] font-mono border ${SEVERITY_STYLES[f.severity] || SEVERITY_STYLES.INFO}`}>
                                    {f.severity}
                                  </span>
                                  {typeof f.cvss === 'number' && (
                                    <span className="text-[11px] font-mono text-slate-400">CVSS {f.cvss.toFixed(1)}</span>
                                  )}
                                  {f.cveId && <span className="text-[11px] font-mono text-red-300">{f.cveId}</span>}
                                  {f.cwe && <span className="text-[11px] font-mono text-cyan-400">{f.cwe}</span>}
                                  {f.owasp && <span className="text-[11px] text-purple-300">{f.owasp}</span>}
                                </div>
                                <h4 className="text-sm font-semibold text-white">{f.title}</h4>
                              </div>
                              {isOpen ? <ChevronUp className="w-4 h-4 text-slate-400 shrink-0" /> : <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />}
                            </div>

                            {isOpen && (
                              <div className="px-4 pb-4 pt-2 border-t border-slate-800/80 space-y-3 text-xs">
                                <div>
                                  <div className="text-slate-500 uppercase font-mono text-[10px] mb-1">Technical Description</div>
                                  <p className="text-slate-300 leading-relaxed">{f.description}</p>
                                </div>
                                {f.businessImpact && (
                                  <div>
                                    <div className="text-slate-500 uppercase font-mono text-[10px] mb-1">Business &amp; Compliance Impact</div>
                                    <p className="text-amber-200/90 leading-relaxed">{f.businessImpact}</p>
                                  </div>
                                )}
                                {f.cvssVector && (
                                  <div className="font-mono text-[11px] text-slate-400">
                                    Vector: <span className="text-cyan-300">{f.cvssVector}</span>
                                  </div>
                                )}
                                {f.evidence && f.evidence.length > 0 && (
                                  <div className="space-y-2">
                                    <div className="text-slate-500 uppercase font-mono text-[10px]">Artifact Evidence</div>
                                    {f.evidence.map((ev) => (
                                      <div key={ev.id} className="p-2.5 rounded bg-slate-900 border border-slate-800">
                                        <div className="text-[11px] font-semibold text-cyan-300 mb-1">{ev.title}</div>
                                        <pre className="text-[11px] font-mono text-slate-300 whitespace-pre-wrap break-all">{ev.content}</pre>
                                      </div>
                                    ))}
                                  </div>
                                )}
                                {f.complianceMappings && (
                                  <div>
                                    <div className="text-slate-500 uppercase font-mono text-[10px] mb-1">Compliance Controls</div>
                                    <div className="flex flex-wrap gap-1.5">
                                      {Object.entries(f.complianceMappings).map(([fw, controls]) =>
                                        controls.map((c) => (
                                          <span key={`${fw}-${c.id}`} className="px-2 py-0.5 rounded bg-slate-900 border border-slate-700 text-[10px] text-slate-300">
                                            {fw}: {c.id}
                                          </span>
                                        ))
                                      )}
                                    </div>
                                  </div>
                                )}
                                <div className="p-3 rounded bg-emerald-950/30 border border-emerald-500/30">
                                  <div className="text-emerald-300 uppercase font-mono text-[10px] mb-1">Recommended Remediation</div>
                                  <p className="text-emerald-100/90 leading-relaxed">{f.remediation}</p>
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
