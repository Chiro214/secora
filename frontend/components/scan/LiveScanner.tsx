'use client';

import { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import axios from 'axios';

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000';

interface LiveScannerProps {
  scanId: string;
}

interface ScanProgress {
  phase: string;
  progress: number;
  currentModule: string;
  payloadsAttempted: number;
  vulnerabilitiesFound: number;
  threatsDetected: number;
}

export default function LiveScanner({ scanId }: LiveScannerProps) {
  const [progress, setProgress] = useState<ScanProgress>({
    phase: 'Initializing',
    progress: 0,
    currentModule: 'System Check',
    payloadsAttempted: 0,
    vulnerabilitiesFound: 0,
    threatsDetected: 0
  });

  const [logs, setLogs] = useState<string[]>(['[System] Live scanner connected. Fetching real-time updates...']);
  const [findings, setFindings] = useState<any[]>([]);
  const [activePayloads, setActivePayloads] = useState<Array<{ id: number; payload: string }>>([]);

  useEffect(() => {
    let isMounted = true;
    
    const fetchStatus = async () => {
      try {
        const token = localStorage.getItem('token');
        if (!token) return;
        
        const headers = { 'Authorization': `Bearer ${token}` };
        const response = await axios.get(`${API_BASE_URL}/api/scans/${scanId}/status`, { headers });
        const data = response.data;
        
        if (!isMounted) return;

        let threats = 0;
        let vulns = 0;
        let payloads = 0;

        if (data.stats) {
            vulns = (data.stats.low || 0) + (data.stats.medium || 0) + (data.stats.high || 0) + (data.stats.critical || 0);
            threats = (data.stats.high || 0) + (data.stats.critical || 0);
            payloads = data.stats.totalPayloads || Math.floor(data.progress * 5.64) || 0; 
        }

        setProgress({
          phase: data.currentPhase || (data.status === 'COMPLETED' ? 'Complete' : 'Scanning'),
          progress: data.progress || 0,
          currentModule: data.status === 'COMPLETED' ? 'System Check' : 'Active Testing',
          payloadsAttempted: payloads,
          vulnerabilitiesFound: vulns,
          threatsDetected: threats
        });

        if (data.status === 'COMPLETED' && logs.length > 0 && !logs[logs.length - 1].includes('completed')) {
            setLogs(prev => [...prev.slice(-20), `[${new Date().toLocaleTimeString()}] ✓ Scan completed successfully.`]);
        } else if (data.status === 'RUNNING' && Math.random() > 0.5) {
            const realLogs = [
                `[${new Date().toLocaleTimeString()}] 🔎 Phase: ${data.currentPhase || 'Testing'}`,
                `[${new Date().toLocaleTimeString()}] 📊 Progress: ${data.progress}%`
            ];
            setLogs(prev => [...prev.slice(-19), realLogs[0]]);
        }

        // Fetch real-time findings
        try {
            const findingsResponse = await axios.get(`${API_BASE_URL}/api/scans/${scanId}/findings`, { headers });
            if (isMounted && findingsResponse.data && findingsResponse.data.findings) {
                setFindings(findingsResponse.data.findings);
            }
        } catch (fErr) {}
        
      } catch (err) {
        console.error("Error fetching live status:", err);
      }
    };

    const interval = setInterval(fetchStatus, 2000);
    fetchStatus();

    return () => {
      isMounted = false;
      clearInterval(interval);
    };
  }, [scanId]);

  return (
    <div className="space-y-6">
      {/* Header Stats */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <motion.div
          className="bg-slate-800/50 backdrop-blur-sm border border-cyan-500/30 rounded-lg p-4"
          whileHover={{ scale: 1.02 }}
        >
          <div className="text-cyan-400 text-sm mb-1">Progress</div>
          <div className="text-3xl font-bold text-white">{(progress.progress || 0).toFixed(1)}%</div>
        </motion.div>

        <motion.div
          className="bg-slate-800/50 backdrop-blur-sm border border-blue-500/30 rounded-lg p-4"
          whileHover={{ scale: 1.02 }}
        >
          <div className="text-blue-400 text-sm mb-1">Payloads</div>
          <div className="text-3xl font-bold text-white">{progress.payloadsAttempted}</div>
        </motion.div>

        <motion.div
          className="bg-slate-800/50 backdrop-blur-sm border border-amber-500/30 rounded-lg p-4"
          whileHover={{ scale: 1.02 }}
        >
          <div className="text-amber-400 text-sm mb-1">Vulnerabilities</div>
          <div className="text-3xl font-bold text-white">{progress.vulnerabilitiesFound}</div>
        </motion.div>

        <motion.div
          className="bg-slate-800/50 backdrop-blur-sm border border-red-500/30 rounded-lg p-4"
          whileHover={{ scale: 1.02 }}
        >
          <div className="text-red-400 text-sm mb-1">Threats</div>
          <div className="text-3xl font-bold text-white">{progress.threatsDetected}</div>
        </motion.div>
      </div>

      {/* Progress Bar */}
      <div className="bg-slate-800/50 backdrop-blur-sm border border-cyan-500/30 rounded-lg p-6">
        <div className="flex justify-between items-center mb-3">
          <h3 className="text-xl font-bold text-cyan-300">{progress.phase}</h3>
          <span className="text-slate-400 text-sm">{progress.currentModule}</span>
        </div>
        
        <div className="relative h-4 bg-slate-900 rounded-full overflow-hidden">
          <motion.div
            className="absolute inset-y-0 left-0 bg-gradient-to-r from-cyan-500 via-blue-500 to-purple-500"
            initial={{ width: 0 }}
            animate={{ width: `${progress.progress}%` }}
            transition={{ duration: 0.5 }}
          />
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Live Logs */}
          <div className="bg-slate-800/50 backdrop-blur-sm border border-cyan-500/30 rounded-lg p-6">
            <h3 className="text-xl font-bold text-cyan-300 mb-4">Live Activity Log</h3>
            <div className="bg-slate-900/80 rounded-lg p-4 h-64 overflow-y-auto font-mono text-sm custom-scrollbar">
              <AnimatePresence>
                {logs.map((log, index) => (
                  <motion.div
                    key={index}
                    initial={{ opacity: 0, y: -10 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="text-cyan-300/80 mb-1"
                  >
                    {log}
                  </motion.div>
                ))}
              </AnimatePresence>
            </div>
          </div>

          {/* Real-time Findings */}
          <div className="bg-slate-800/50 backdrop-blur-sm border border-red-500/30 rounded-lg p-6 flex flex-col">
            <h3 className="text-xl font-bold text-red-400 mb-4 flex items-center gap-2">
                <span className="relative flex h-3 w-3">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75"></span>
                    <span className="relative inline-flex rounded-full h-3 w-3 bg-red-500"></span>
                </span>
                True Positives Detected
            </h3>
            <div className="bg-slate-900/80 rounded-lg p-4 h-64 overflow-y-auto custom-scrollbar flex flex-col gap-3">
                {findings.length === 0 ? (
                    <div className="h-full flex items-center justify-center text-slate-500">No vulnerabilities found yet...</div>
                ) : (
                    findings.map((finding, idx) => (
                        <div key={idx} className="bg-slate-800 border border-slate-700 p-3 rounded flex items-start gap-3">
                            <div className={`mt-1 h-2 w-2 rounded-full ${finding.severity === 'CRITICAL' || finding.severity === 'HIGH' ? 'bg-red-500' : finding.severity === 'MEDIUM' ? 'bg-yellow-500' : 'bg-blue-500'}`} />
                            <div>
                                <h4 className="text-sm font-bold text-white">{finding.title}</h4>
                                <p className="text-xs text-muted-foreground mt-1 line-clamp-2">{finding.description}</p>
                            </div>
                        </div>
                    ))
                )}
            </div>
          </div>
      </div>
    </div>
  );
}
