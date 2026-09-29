// backend/src/middleware/auth.js
import jwt from "jsonwebtoken";
import prisma from "../config/prisma.js";

const JWT_SECRET = process.env.JWT_SECRET || "change-me-in-prod";

export const authenticateToken = (req, res, next) => {
    const authHeader = req.headers["authorization"];
    const token = authHeader && authHeader.split(" ")[1];

    if (!token) {
        return res.status(401).json({ message: "Access token required" });
    }

    jwt.verify(token, JWT_SECRET, async (err, decodedUser) => {
        if (err) {
            return res.status(403).json({ message: "Invalid or expired token" });
        }
        
        try {
            // Verify user actually exists in the database
            const user = await prisma.user.findUnique({
                where: { id: decodedUser.id }
            });
            
            if (!user) {
                return res.status(401).json({ message: "User account no longer exists" });
            }
            
            req.user = user;
            next();
        } catch (dbError) {
            console.error("Auth middleware DB error:", dbError);
            return res.status(500).json({ message: "Server error during authentication" });
        }
    });
};

export const requireRole = (roles) => {
    return (req, res, next) => {
        if (!req.user || !roles.includes(req.user.role)) {
            return res.status(403).json({ message: "Forbidden: Insufficient privileges" });
        }
        next();
    };
};

export const requireOrg = (req, res, next) => {
    if (!req.user || !req.user.orgId) {
        return res.status(403).json({ message: "Forbidden: User does not belong to an organization" });
    }
    next();
};
