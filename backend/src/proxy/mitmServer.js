import Proxy from 'http-mitm-proxy';
import { getIO } from '../websocket/scanEvents.js';
import { v4 as uuidv4 } from 'uuid';
import { logger } from '../utils/logger.js';

let proxy;
let isInterceptionEnabled = false;
let pendingRequests = new Map();

export function startProxy(port = 8081) {
    if (proxy) return;
    
    proxy = Proxy();
    
    proxy.onError(function(ctx, err, errorKind) {
        logger.error(`Proxy Error [${errorKind}]:`, err);
    });

    proxy.onRequest(function(ctx, callback) {
        const io = getIO();
        
        // Assemble full URL
        const protocol = ctx.isSSL ? 'https' : 'http';
        const host = ctx.clientToProxyRequest.headers.host;
        const url = `${protocol}://${host}${ctx.clientToProxyRequest.url}`;
        
        const reqId = uuidv4();
        
        let bodyChunks = [];
        ctx.onRequestData(function(ctx, chunk, callback) {
            bodyChunks.push(chunk);
            return callback(null, chunk);
        });

        ctx.onRequestEnd(function(ctx, endCallback) {
            const bodyStr = Buffer.concat(bodyChunks).toString('utf8');
            
            const reqData = {
                id: reqId,
                method: ctx.clientToProxyRequest.method,
                url: url,
                headers: ctx.clientToProxyRequest.headers,
                body: bodyStr
            };

            // Send to frontend history
            io.emit('proxy:history', reqData);

            if (isInterceptionEnabled) {
                // Pause request, wait for user intervention
                pendingRequests.set(reqId, { ctx, callback: endCallback });
                io.emit('proxy:intercepted', reqData);
                logger.info(`[Proxy] Intercepted request ${reqId} to ${url}`);
            } else {
                // Let it through
                return endCallback();
            }
        });
    });

    proxy.listen({ port }, () => {
        logger.info(`🛡️ SECORA Intercepting Proxy listening on port ${port}`);
    });
}

export function stopProxy() {
    if (proxy) {
        proxy.close();
        proxy = null;
        logger.info('Proxy stopped.');
    }
}

export function setInterception(enabled) {
    isInterceptionEnabled = enabled;
    logger.info(`[Proxy] Interception is now ${enabled ? 'ON' : 'OFF'}`);
}

export function forwardRequest(reqId, modifiedData) {
    const pending = pendingRequests.get(reqId);
    if (!pending) return false;

    const { ctx, callback } = pending;
    
    if (modifiedData) {
        if (modifiedData.method) ctx.proxyToServerRequestOptions.method = modifiedData.method;
        if (modifiedData.headers) ctx.proxyToServerRequestOptions.headers = modifiedData.headers;
        // Modifying body mid-flight in http-mitm-proxy requires overriding the buffer.
        // For simplicity in Phase 1, we just apply headers/method.
    }

    pendingRequests.delete(reqId);
    callback();
    return true;
}

export function dropRequest(reqId) {
    const pending = pendingRequests.get(reqId);
    if (!pending) return false;

    const { ctx } = pending;
    pendingRequests.delete(reqId);
    
    // Close the connection
    ctx.clientToProxyRequest.socket.destroy();
    return true;
}
