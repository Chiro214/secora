'use client';

import React, { createContext, useContext, useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';

interface AuthContextType {
    isAuthenticated: boolean;
    token: string | null;
    login: (token: string, redirectPath?: string) => void;
    logout: () => void;
    checkAuth: () => boolean;
}

const AuthContext = createContext<AuthContextType>({
    isAuthenticated: false,
    token: null,
    login: () => { },
    logout: () => { },
    checkAuth: () => false,
});

export const AuthProvider = ({ children }: { children: React.ReactNode }) => {
    const [isAuthenticated, setIsAuthenticated] = useState(false);
    const [token, setToken] = useState<string | null>(null);
    const router = useRouter();

    useEffect(() => {
        // Init auth state from local storage and sync cookie
        const storedToken = localStorage.getItem('token');
        if (storedToken) {
            setToken(storedToken);
            setIsAuthenticated(true);
            // Ensure cookie is in sync for edge middleware
            document.cookie = `secora_token=${storedToken}; path=/; max-age=604800; SameSite=Lax`;
        }
    }, []);

    const login = (newToken: string, redirectPath?: string) => {
        localStorage.setItem('token', newToken);
        document.cookie = `secora_token=${newToken}; path=/; max-age=604800; SameSite=Lax`;
        setToken(newToken);
        setIsAuthenticated(true);
        router.push(redirectPath || '/dashboard');
    };

    const logout = () => {
        localStorage.removeItem('token');
        document.cookie = 'secora_token=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT; SameSite=Lax';
        document.cookie = 'token=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT; SameSite=Lax';
        setToken(null);
        setIsAuthenticated(false);
        router.push('/login');
    };

    const checkAuth = () => {
        const storedToken = localStorage.getItem('token');
        if (!storedToken) {
            router.push('/login');
            return false;
        }
        return true;
    };

    return (
        <AuthContext.Provider value={{ isAuthenticated, token, login, logout, checkAuth }}>
            {children}
        </AuthContext.Provider>
    );
};

export const useAuth = () => useContext(AuthContext);
