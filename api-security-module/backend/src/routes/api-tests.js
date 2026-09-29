import express from 'express';
import ApiSecurityScanner from '../engine/scanner.js';
// We're mimicking the SECORA main backend auth middleware pattern for standalone testing
// In production integration, this would use SECORA's actual authenticateToken middleware
import { authenticateToken } from '../middleware/auth.js';

const router = express.Router();

// Match SECORA's existing route pattern
// TODO: RESTORE authenticateToken before production integration!
// router.post('/scan', authenticateToken, async (req, res) => {
router.post('/scan', async (req, res) => {
    try {
        const { targetUrl, testConfig = {}, assetId, endpointId } = req.body;
        
        if (!targetUrl) {
            return res.status(400).json({ error: 'targetUrl is required' });
        }

        const scanner = new ApiSecurityScanner(targetUrl, testConfig, assetId, endpointId);
        const report = await scanner.runTests();
        
        // Return exactly matching SECORA report JSON schema
        res.status(200).json(report);
    } catch (error) {
        console.error('Scan error:', error);
        res.status(500).json({ error: 'An error occurred during the scan' });
    }
});

export default router;
