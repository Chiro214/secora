'use client';

import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Navbar } from '@/components/layout/Navbar';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { NeonButton } from '@/components/ui/NeonButton';
import { CyberGrid } from '@/components/3d/CyberGrid';
import { Mail, CheckCircle, AlertCircle } from 'lucide-react';

export default function ForgotPasswordPage() {
    const [isLoading, setIsLoading] = useState(false);
    const [showSuccess, setShowSuccess] = useState(false);
    const [error, setError] = useState('');
    const [email, setEmail] = useState('');

    const handleReset = async (e: React.FormEvent) => {
        e.preventDefault();
        setIsLoading(true);
        setError('');

        try {
            const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || 'https://secora.onrender.com';
            const response = await fetch(`${API_BASE_URL}/api/auth/forgot-password`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ email }),
            });

            if (response.ok) {
                setShowSuccess(true);
            } else {
                const data = await response.json();
                setError(data.message || 'Failed to process request');
            }
        } catch (err) {
            setError('Connection failed. Please try again.');
        } finally {
            setIsLoading(false);
        }
    };

    return (
        <div className="min-h-screen text-foreground flex flex-col relative overflow-hidden">
            <CyberGrid />
            <Navbar />

            <AnimatePresence>
                {showSuccess && (
                    <motion.div
                        className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-xl"
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                    >
                        <motion.div
                            className="text-center bg-slate-900/90 p-8 rounded-2xl border border-cyan-500/30 max-w-md w-full mx-4"
                            initial={{ scale: 0.9, y: 20 }}
                            animate={{ scale: 1, y: 0 }}
                            transition={{ type: 'spring', duration: 0.8 }}
                        >
                            <motion.div
                                className="w-20 h-20 mx-auto mb-6 rounded-full bg-gradient-to-br from-green-400 to-cyan-400 flex items-center justify-center"
                                animate={{
                                    boxShadow: [
                                        '0 0 20px rgba(0,255,157,0.5)',
                                        '0 0 40px rgba(0,255,157,0.8)',
                                        '0 0 20px rgba(0,255,157,0.5)',
                                    ],
                                }}
                                transition={{ duration: 2, repeat: Infinity }}
                            >
                                <CheckCircle className="w-10 h-10 text-white" />
                            </motion.div>
                            <h2 className="text-2xl font-bold text-green-400 mb-2">Request Received</h2>
                            <p className="text-cyan-400/80 mb-6 text-sm">
                                If an account exists with that email, we have sent a password reset link. Please check your inbox.
                            </p>
                            <NeonButton onClick={() => window.location.href = '/login'} className="w-full">
                                Return to Login
                            </NeonButton>
                        </motion.div>
                    </motion.div>
                )}
            </AnimatePresence>

            <div className="flex-1 flex items-center justify-center px-4 relative z-10">
                <motion.div
                    className="w-full max-w-md"
                    initial={{ opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.6 }}
                >
                    <Card className="bg-white/5 border-cyan-400/30 backdrop-blur-xl">
                        <CardHeader className="text-center pb-4">
                            <CardTitle className="text-3xl font-bold" style={{
                                textShadow: '0 0 20px rgba(0,255,255,0.5)',
                            }}>
                                Password Reset
                            </CardTitle>
                            <p className="text-sm text-cyan-400/70 mt-2">Enter your email to receive a reset link</p>
                        </CardHeader>
                        <CardContent>
                            <form onSubmit={handleReset} className="space-y-6">
                                {error && (
                                    <motion.div
                                        className="p-3 rounded-lg bg-red-500/20 border border-red-500/50 flex items-center gap-2"
                                        initial={{ opacity: 0, x: -20 }}
                                        animate={{ opacity: 1, x: 0 }}
                                    >
                                        <AlertCircle className="w-4 h-4 text-red-400" />
                                        <span className="text-sm text-red-400">{error}</span>
                                    </motion.div>
                                )}

                                <div className="space-y-2">
                                    <label className="text-sm font-medium text-cyan-400">Email Address</label>
                                    <div className="relative">
                                        <Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-cyan-400/50" />
                                        <Input
                                            type="email"
                                            placeholder="name@example.com"
                                            className="pl-10 bg-white/5 border-cyan-400/30 focus:border-cyan-400 text-white"
                                            value={email}
                                            onChange={(e) => setEmail(e.target.value)}
                                            required
                                        />
                                    </div>
                                </div>

                                <NeonButton type="submit" className="w-full" disabled={isLoading}>
                                    {isLoading ? 'Processing...' : 'Send Reset Link'}
                                </NeonButton>
                                
                                <div className="text-center mt-4">
                                    <a href="/login" className="text-sm text-cyan-400 hover:text-cyan-300 transition-colors">
                                        Back to Login
                                    </a>
                                </div>
                            </form>
                        </CardContent>
                    </Card>
                </motion.div>
            </div>
        </div>
    );
}
