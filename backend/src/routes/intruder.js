import express from 'express';
import { executeIntruder } from '../engines/intruderEngine.js';
import { v4 as uuidv4 } from 'uuid';

const router = express.Router();

router.post('/start', async (req, res) => {
    try {
        const { url, method, headers, body, positions, payloads, attackType } = req.body;
        
        if (!url || !positions || !payloads) {
            return res.status(400).json({ error: 'Missing required parameters' });
        }

        const scanId = uuidv4();

        // Start async (fire and forget)
        executeIntruder({
            url, method, headers, body, positions, payloads, attackType, scanId
        }).catch(err => console.error("Intruder failed", err));

        res.json({ success: true, scanId });
    } catch (error) {
        res.status(500).json({ success: false, error: error.message });
    }
});

export default router;
