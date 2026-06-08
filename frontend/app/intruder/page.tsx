'use client';

import React, { useState, useEffect } from 'react';
import { Navbar } from '@/components/layout/Navbar';
import { NeonButton } from '@/components/ui/NeonButton';
import { io, Socket } from 'socket.io-client';

const API_BASE_URL = 'http://localhost:5000';

export default function IntruderPage() {
    const [url, setUrl] = useState('http://testphp.vulnweb.com/listproducts.php?cat=§1§');
    const [method, setMethod] = useState('GET');
    const [payloadsStr, setPayloadsStr] = useState('1\n2\n3\n4\nadmin\n\' OR 1=1--');
    const [attackType, setAttackType] = useState('Sniper');
    const [results, setResults] = useState<any[]>([]);
    const [isScanning, setIsScanning] = useState(false);
    const [socket, setSocket] = useState<Socket | null>(null);

    useEffect(() => {
        const newSocket = io(API_BASE_URL);
        setSocket(newSocket);

        newSocket.on('intruder:result', (data) => {
            setResults((prev) => [...prev, data.result]);
        });

        return () => {
            newSocket.disconnect();
        };
    }, []);

    const startAttack = async () => {
        setIsScanning(true);
        setResults([]);
        
        // Extract positions from URL
        const positions = [];
        const regex = /§(.*?)§/g;
        let match;
        while ((match = regex.exec(url)) !== null) {
            positions.push(match[1]);
        }

        const payloadArray = payloadsStr.split('\n').map(s => s.trim()).filter(s => s);
        // Single payload set for sniper
        const payloads = [payloadArray];

        await fetch(`${API_BASE_URL}/api/intruder/start`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                url,
                method,
                positions,
                payloads,
                attackType
            })
        });
        
        // Timeout just to reset button state for demo
        setTimeout(() => setIsScanning(false), 2000);
    };

    return (
        <div className="min-h-screen bg-background text-foreground">
            <Navbar />
            <div className="container mx-auto px-4 pt-24 pb-8 flex flex-col h-screen">
                <h1 className="text-3xl font-bold neon-text mb-6">Intruder</h1>

                <div className="grid grid-cols-3 gap-6 flex-1 min-h-0">
                    {/* Left Column: Configuration */}
                    <div className="col-span-1 bg-slate-900/50 rounded-xl border border-white/10 p-6 flex flex-col h-full">
                        <h2 className="text-lg font-semibold mb-4 text-cyan-400">Target</h2>
                        <input 
                            type="text" 
                            value={url} 
                            onChange={(e) => setUrl(e.target.value)}
                            className="w-full bg-black/50 border border-white/10 rounded p-2 text-sm text-white mb-4"
                            placeholder="http://example.com/?id=§payload§"
                        />
                        <p className="text-xs text-slate-500 mb-6">Enclose payload positions in §marks§</p>

                        <h2 className="text-lg font-semibold mb-4 text-cyan-400">Payloads</h2>
                        <textarea 
                            value={payloadsStr}
                            onChange={(e) => setPayloadsStr(e.target.value)}
                            className="flex-1 bg-black/50 border border-white/10 rounded p-2 text-sm text-white font-mono resize-none mb-4"
                            placeholder="payload1&#10;payload2"
                        />

                        <NeonButton onClick={startAttack} disabled={isScanning} className="w-full">
                            {isScanning ? 'Attack Started...' : 'Start Attack'}
                        </NeonButton>
                    </div>

                    {/* Right Column: Results */}
                    <div className="col-span-2 bg-slate-900/50 rounded-xl border border-white/10 p-0 flex flex-col h-full overflow-hidden">
                        <div className="overflow-x-auto">
                            <table className="w-full text-sm text-left text-slate-300">
                                <thead className="text-xs text-slate-400 uppercase bg-slate-800/50">
                                    <tr>
                                        <th className="px-6 py-3">ID</th>
                                        <th className="px-6 py-3">Payload</th>
                                        <th className="px-6 py-3">Status</th>
                                        <th className="px-6 py-3">Length</th>
                                        <th className="px-6 py-3">Duration (ms)</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {results.map((res, idx) => (
                                        <tr key={idx} className="border-b border-white/5 hover:bg-white/5 cursor-pointer">
                                            <td className="px-6 py-3">{res.id}</td>
                                            <td className="px-6 py-3 font-mono text-cyan-400">{res.payloads.join(', ')}</td>
                                            <td className={`px-6 py-3 font-bold ${res.status === 200 ? 'text-green-400' : 'text-red-400'}`}>{res.status}</td>
                                            <td className="px-6 py-3">{res.length}</td>
                                            <td className="px-6 py-3">{res.duration}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                            {results.length === 0 && (
                                <div className="text-center text-slate-500 p-8">No results yet. Configure and start the attack.</div>
                            )}
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
}
