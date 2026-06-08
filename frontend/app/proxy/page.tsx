'use client';

import React, { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import { Navbar } from '@/components/layout/Navbar';
import { NeonButton } from '@/components/ui/NeonButton';
import { Play, Square, FastForward, Trash2 } from 'lucide-react';
import { io, Socket } from 'socket.io-client';

const API_BASE_URL = 'http://localhost:5000';

export default function ProxyPage() {
    const [isIntercepting, setIsIntercepting] = useState(false);
    const [interceptedReqs, setInterceptedReqs] = useState<any[]>([]);
    const [currentReq, setCurrentReq] = useState<any | null>(null);
    const [history, setHistory] = useState<any[]>([]);
    const [socket, setSocket] = useState<Socket | null>(null);
    const [editedHeaders, setEditedHeaders] = useState('');
    const [editedBody, setEditedBody] = useState('');

    useEffect(() => {
        const newSocket = io(API_BASE_URL);
        setSocket(newSocket);

        newSocket.on('proxy:history', (reqData) => {
            setHistory((prev) => [reqData, ...prev].slice(0, 100)); // Keep last 100
        });

        newSocket.on('proxy:intercepted', (reqData) => {
            setInterceptedReqs((prev) => [...prev, reqData]);
        });

        return () => {
            newSocket.disconnect();
        };
    }, []);

    // When a new request comes in and we have none selected, select it
    useEffect(() => {
        if (!currentReq && interceptedReqs.length > 0) {
            const req = interceptedReqs[0];
            setCurrentReq(req);
            setEditedHeaders(JSON.stringify(req.headers, null, 2));
            setEditedBody(req.body || '');
        } else if (interceptedReqs.length === 0) {
            setCurrentReq(null);
            setEditedHeaders('');
            setEditedBody('');
        }
    }, [interceptedReqs, currentReq]);

    const toggleInterception = async () => {
        const newState = !isIntercepting;
        await fetch(`${API_BASE_URL}/api/proxy/interception`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ enabled: newState })
        });
        setIsIntercepting(newState);
    };

    const forwardRequest = async () => {
        if (!currentReq) return;
        
        let parsedHeaders = currentReq.headers;
        try {
            parsedHeaders = JSON.parse(editedHeaders);
        } catch (e) {
            alert('Invalid JSON in headers');
            return;
        }

        await fetch(`${API_BASE_URL}/api/proxy/forward`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                reqId: currentReq.id,
                modifiedData: {
                    headers: parsedHeaders,
                    body: editedBody
                }
            })
        });

        setInterceptedReqs((prev) => prev.filter(r => r.id !== currentReq.id));
        setCurrentReq(null);
    };

    const dropRequest = async () => {
        if (!currentReq) return;

        await fetch(`${API_BASE_URL}/api/proxy/drop`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ reqId: currentReq.id })
        });

        setInterceptedReqs((prev) => prev.filter(r => r.id !== currentReq.id));
        setCurrentReq(null);
    };

    return (
        <div className="min-h-screen bg-background text-foreground">
            <Navbar />
            <div className="container mx-auto px-4 pt-24 pb-8 flex flex-col h-screen">
                <div className="flex justify-between items-center mb-6">
                    <h1 className="text-3xl font-bold neon-text">Intercepting Proxy</h1>
                    <div className="flex gap-4">
                        <NeonButton 
                            onClick={toggleInterception} 
                            variant={isIntercepting ? 'primary' : 'outline'}
                        >
                            {isIntercepting ? 'Interception is ON' : 'Interception is OFF'}
                        </NeonButton>
                    </div>
                </div>

                <div className="grid grid-cols-3 gap-6 flex-1 min-h-0">
                    {/* Left Column: Intercepted Queue & History */}
                    <div className="col-span-1 bg-slate-900/50 rounded-xl border border-white/10 p-4 flex flex-col h-full overflow-hidden">
                        <h2 className="text-lg font-semibold mb-4 text-cyan-400">Queue ({interceptedReqs.length})</h2>
                        <div className="flex-1 overflow-y-auto mb-4 space-y-2">
                            {interceptedReqs.map(req => (
                                <div 
                                    key={req.id}
                                    onClick={() => {
                                        setCurrentReq(req);
                                        setEditedHeaders(JSON.stringify(req.headers, null, 2));
                                        setEditedBody(req.body || '');
                                    }}
                                    className={`p-3 rounded-lg cursor-pointer border ${currentReq?.id === req.id ? 'border-cyan-500 bg-cyan-500/10' : 'border-white/10 hover:bg-white/5'}`}
                                >
                                    <div className="flex justify-between items-center">
                                        <span className={`text-xs font-bold px-2 py-1 rounded ${req.method === 'GET' ? 'bg-blue-500/20 text-blue-400' : 'bg-green-500/20 text-green-400'}`}>
                                            {req.method}
                                        </span>
                                    </div>
                                    <div className="text-sm truncate mt-2 text-slate-300">{req.url}</div>
                                </div>
                            ))}
                            {interceptedReqs.length === 0 && (
                                <div className="text-center text-slate-500 mt-8">No requests intercepted</div>
                            )}
                        </div>

                        <h2 className="text-lg font-semibold mb-4 text-slate-400">History</h2>
                        <div className="flex-1 overflow-y-auto space-y-2 opacity-70">
                            {history.slice(0, 10).map(req => (
                                <div key={req.id} className="p-2 rounded bg-slate-800/50 border border-white/5 text-xs truncate">
                                    <span className="text-slate-400 mr-2">{req.method}</span>
                                    {req.url}
                                </div>
                            ))}
                        </div>
                    </div>

                    {/* Right Column: Request Editor */}
                    <div className="col-span-2 bg-slate-900/50 rounded-xl border border-white/10 p-4 flex flex-col h-full overflow-hidden">
                        {currentReq ? (
                            <>
                                <div className="flex justify-between items-center mb-4 pb-4 border-b border-white/10">
                                    <div className="text-lg truncate max-w-xl text-cyan-300">
                                        {currentReq.method} {currentReq.url}
                                    </div>
                                    <div className="flex gap-2">
                                        <button onClick={forwardRequest} className="flex items-center gap-2 px-4 py-2 bg-green-500/20 text-green-400 hover:bg-green-500/30 rounded border border-green-500/50 transition-colors">
                                            <FastForward size={16} /> Forward
                                        </button>
                                        <button onClick={dropRequest} className="flex items-center gap-2 px-4 py-2 bg-red-500/20 text-red-400 hover:bg-red-500/30 rounded border border-red-500/50 transition-colors">
                                            <Trash2 size={16} /> Drop
                                        </button>
                                    </div>
                                </div>

                                <div className="flex flex-col gap-4 flex-1 overflow-hidden">
                                    <div className="flex-1 flex flex-col min-h-0">
                                        <label className="text-sm text-slate-400 mb-2">Headers (JSON)</label>
                                        <textarea 
                                            value={editedHeaders}
                                            onChange={(e) => setEditedHeaders(e.target.value)}
                                            className="flex-1 bg-black/50 border border-white/10 rounded-lg p-4 font-mono text-sm text-slate-300 focus:outline-none focus:border-cyan-500/50 resize-none"
                                        />
                                    </div>
                                    <div className="flex-1 flex flex-col min-h-0">
                                        <label className="text-sm text-slate-400 mb-2">Body</label>
                                        <textarea 
                                            value={editedBody}
                                            onChange={(e) => setEditedBody(e.target.value)}
                                            className="flex-1 bg-black/50 border border-white/10 rounded-lg p-4 font-mono text-sm text-slate-300 focus:outline-none focus:border-cyan-500/50 resize-none"
                                            placeholder="Request body..."
                                        />
                                    </div>
                                </div>
                            </>
                        ) : (
                            <div className="flex-1 flex flex-col items-center justify-center text-slate-500">
                                <Play size={48} className="mb-4 opacity-20" />
                                <p>Turn Interception ON and route your browser through localhost:8080</p>
                            </div>
                        )}
                    </div>
                </div>
            </div>
        </div>
    );
}
