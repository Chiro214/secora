import axios from 'axios';
import { logger } from '../utils/logger.js';
import { getIO } from '../websocket/scanEvents.js';

export async function executeIntruder(config) {
    const { url, method, headers, body, positions, payloads, attackType, scanId } = config;
    const results = [];
    const io = getIO();
    
    logger.info(`Starting Intruder attack on ${url} (${attackType})`);

    // Helper to inject payloads into a string
    const inject = (template, values) => {
        let result = template;
        for (let i = 0; i < positions.length; i++) {
            result = result.replace(`§${positions[i]}§`, values[i]);
        }
        return result;
    };

    // Generate request combinations based on attack type
    const requests = [];
    if (attackType === 'Sniper') {
        // Sniper: Iterate each position one by one with all payloads
        // Simplified for phase 1: Just replace all positions with the same payload
        for (const payload of payloads[0]) {
            requests.push([payload]); // If multiple positions, uses same payload
        }
    } else if (attackType === 'ClusterBomb') {
        // Combinations
        const cartesian = (...a) => a.reduce((a, b) => a.flatMap(d => b.map(e => [d, e].flat())));
        const combos = cartesian(...payloads);
        for (const combo of combos) {
            requests.push(Array.isArray(combo) ? combo : [combo]);
        }
    }

    const total = requests.length;
    let completed = 0;

    // Execute concurrently with a pool
    const CONCURRENCY = 10;
    
    const executeBatch = async (batch) => {
        const promises = batch.map(async (payloadSet, idx) => {
            const reqUrl = inject(url, payloadSet);
            const reqBody = body ? inject(body, payloadSet) : undefined;
            const reqHeaders = {};
            for (const [k, v] of Object.entries(headers || {})) {
                reqHeaders[k] = inject(v, payloadSet);
            }

            const startTime = Date.now();
            let status = 0;
            let length = 0;
            let responseData = '';

            try {
                const res = await axios({
                    method,
                    url: reqUrl,
                    headers: reqHeaders,
                    data: reqBody,
                    validateStatus: () => true, // Don't throw on 4xx/5xx
                    timeout: 5000
                });
                status = res.status;
                responseData = typeof res.data === 'string' ? res.data : JSON.stringify(res.data);
                length = Buffer.byteLength(responseData, 'utf8');
            } catch (err) {
                status = 0;
                responseData = err.message;
            }

            const duration = Date.now() - startTime;

            const resultObj = {
                id: completed + idx,
                payloads: payloadSet,
                status,
                length,
                duration,
                response: responseData
            };
            
            results.push(resultObj);
            
            // Emit progress
            if (io && scanId) {
                io.emit('intruder:result', { scanId, result: resultObj });
            }
        });
        await Promise.all(promises);
        completed += batch.length;
    };

    // Run batches
    for (let i = 0; i < requests.length; i += CONCURRENCY) {
        const batch = requests.slice(i, i + CONCURRENCY);
        await executeBatch(batch);
    }

    logger.info(`Intruder attack completed: ${total} requests`);
    return results;
}
