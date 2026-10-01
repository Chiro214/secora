import axios from 'axios';

export class SessionManager {
    constructor() {
        this.contexts = {
            USER_A: { token: null, refreshContext: null, lastRefreshed: null },
            USER_B: { token: null, refreshContext: null, lastRefreshed: null },
            UNAUTHENTICATED: { token: null, refreshContext: null, lastRefreshed: null }
        };
        this.refreshIntervals = {};
    }

    async registerContext(role, authConfig, refreshConfig) {
        if (!['USER_A', 'USER_B'].includes(role)) {
            throw new Error('Invalid role specified for session registration.');
        }
        
        this.contexts[role].refreshContext = refreshConfig;
        await this._authenticate(role, authConfig);

        if (refreshConfig && refreshConfig.intervalMs) {
            this._startAutoRefresh(role, refreshConfig);
        }
    }

    getToken(role) {
        if (role === 'UNAUTHENTICATED') return null;
        return this.contexts[role].token;
    }

    async _authenticate(role, authConfig) {
        try {
            const res = await axios(authConfig.request);
            const token = authConfig.extractToken(res.data);
            this.contexts[role].token = token;
            this.contexts[role].lastRefreshed = Date.now();
            console.log(`Successfully authenticated role: ${role}`);
        } catch (err) {
            console.error(`Failed to authenticate role ${role}: ${err.message}`);
            throw err;
        }
    }

    _startAutoRefresh(role, refreshConfig) {
        if (this.refreshIntervals[role]) {
            clearInterval(this.refreshIntervals[role]);
        }
        
        this.refreshIntervals[role] = setInterval(async () => {
            console.log(`Auto-refreshing session for role: ${role}`);
            try {
                // If there's a specific refresh request
                if (refreshConfig.refreshRequest) {
                    const res = await axios(refreshConfig.refreshRequest);
                    const token = refreshConfig.extractToken(res.data);
                    this.contexts[role].token = token;
                    this.contexts[role].lastRefreshed = Date.now();
                } else {
                    // Fall back to original auth config if provided via closure/reference in a full implementation
                }
            } catch (err) {
                console.error(`Failed to refresh session for role ${role}: ${err.message}`);
            }
        }, refreshConfig.intervalMs);
    }

    cleanup() {
        Object.values(this.refreshIntervals).forEach(interval => clearInterval(interval));
    }
}
