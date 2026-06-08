import express from 'express';
import { startProxy, stopProxy, setInterception, forwardRequest, dropRequest } from '../proxy/mitmServer.js';

const router = express.Router();

router.post('/start', (req, res) => {
    startProxy(8081);
    res.json({ success: true, message: 'Proxy started on port 8081' });
});

router.post('/stop', (req, res) => {
    stopProxy();
    res.json({ success: true, message: 'Proxy stopped' });
});

router.post('/interception', (req, res) => {
    const { enabled } = req.body;
    setInterception(enabled);
    res.json({ success: true, enabled });
});

router.post('/forward', (req, res) => {
    const { reqId, modifiedData } = req.body;
    const success = forwardRequest(reqId, modifiedData);
    if (success) {
        res.json({ success: true, message: 'Request forwarded' });
    } else {
        res.status(404).json({ success: false, message: 'Request not found or already handled' });
    }
});

router.post('/drop', (req, res) => {
    const { reqId } = req.body;
    const success = dropRequest(reqId);
    if (success) {
        res.json({ success: true, message: 'Request dropped' });
    } else {
        res.status(404).json({ success: false, message: 'Request not found or already handled' });
    }
});

export default router;
