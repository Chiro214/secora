import axios from 'axios';

export class AdaptiveQueue {
    constructor(options = {}) {
        this.concurrency = options.concurrency || 20;
        this.maxRetries = options.maxRetries || 3;
        this.queue = [];
        this.activeCount = 0;
        this.circuitBreaker = {
            failures: 0,
            threshold: options.circuitThreshold || 10,
            isOpen: false,
            openUntil: null
        };
    }

    add(requestConfig) {
        return new Promise((resolve, reject) => {
            this.queue.push({
                config: requestConfig,
                resolve,
                reject,
                retries: 0
            });
            this._process();
        });
    }

    async _process() {
        if (this.activeCount >= this.concurrency || this.queue.length === 0) {
            return;
        }

        if (this.circuitBreaker.isOpen) {
            if (Date.now() > this.circuitBreaker.openUntil) {
                this.circuitBreaker.isOpen = false;
                this.circuitBreaker.failures = 0;
            } else {
                return; // Wait until circuit is closed
            }
        }

        const task = this.queue.shift();
        this.activeCount++;

        try {
            const response = await this._executeRequest(task.config);
            this.circuitBreaker.failures = 0; // Reset on success
            task.resolve(response);
        } catch (error) {
            const status = error.response ? error.response.status : null;

            if (status === 429 || status === 502 || status === 503) {
                // Server overload / rate limiting
                this.circuitBreaker.failures++;
                
                if (this.circuitBreaker.failures >= this.circuitBreaker.threshold) {
                    this.circuitBreaker.isOpen = true;
                    this.circuitBreaker.openUntil = Date.now() + 60000; // open for 60s
                    console.warn('Circuit breaker opened due to high failure rate.');
                }

                if (task.retries < this.maxRetries) {
                    task.retries++;
                    
                    let delayMs = Math.pow(2, task.retries) * 1000; // Exponential backoff

                    // Parse Retry-After
                    const retryAfter = error.response?.headers?.['retry-after'];
                    if (retryAfter) {
                        const parsed = parseInt(retryAfter, 10);
                        if (!isNaN(parsed)) {
                            delayMs = parsed * 1000;
                        } else {
                            const date = new Date(retryAfter);
                            if (!isNaN(date.getTime())) {
                                delayMs = Math.max(0, date.getTime() - Date.now());
                            }
                        }
                    }

                    console.warn(`Rate limit hit (Status ${status}). Re-queuing in ${delayMs}ms...`);
                    
                    setTimeout(() => {
                        this.queue.unshift(task);
                        this._process();
                    }, delayMs);
                    
                } else {
                    task.reject(new Error('Max retries exceeded'));
                }
            } else {
                // Standard error
                task.reject(error);
            }
        } finally {
            this.activeCount--;
            this._process();
        }
    }

    async _executeRequest(config) {
        return await axios(config);
    }
}
