import jwt from 'jsonwebtoken';

const JWT_SECRET = process.env.JWT_SECRET || 'isolated-module-secret-do-not-use-in-prod';

// Mocking SECORA's authenticateToken middleware for standalone running
export const authenticateToken = (req, res, next) => {
    const authHeader = req.headers["authorization"];
    const token = authHeader && authHeader.split(" ")[1];

    // For standalone testing without real auth, we'll just bypass or accept a dummy token.
    // However, to match the pattern perfectly, we enforce the header format.
    if (!token) {
        // For ease of standalone testing, we might mock `req.user` if no token is provided,
        // or require it strictly. Let's require it strictly to match.
        return res.status(401).json({ message: "Access token required" });
    }

    jwt.verify(token, JWT_SECRET, (err, decodedUser) => {
        if (err) {
            return res.status(403).json({ message: "Invalid or expired token" });
        }
        
        req.user = decodedUser;
        next();
    });
};
