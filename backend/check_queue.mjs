import { Queue } from 'bullmq';
import Redis from 'ioredis';

const redis = new Redis('redis://redis:6379');
const queue = new Queue('scans', { connection: redis });

async function checkQueue() {
    const waiting = await queue.getWaitingCount();
    const active = await queue.getActiveCount();
    const failed = await queue.getFailedCount();
    console.log(`Waiting: ${waiting}`);
    console.log(`Active: ${active}`);
    console.log(`Failed: ${failed}`);
    process.exit(0);
}

checkQueue();
