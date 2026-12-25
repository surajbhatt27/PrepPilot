import express from 'express'
import cors from 'cors'
import cookieParser from 'cookie-parser'
import dotenv from 'dotenv'
import { profileRouter } from './routes/profile';
import { roadmapRouter } from './routes/roadmap';
import { getAuthBaseUrl } from './lib/auth';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 3001

/**
 * Allowed browser origins. Accepts a JSON array or a comma separated list,
 * with or without quotes around each entry.
 */
function parseAllowedOrigins(raw: string | undefined): string[] {
    const value = raw?.trim();

    if (!value) {
        return ["http://localhost:5173"];
    }

    if (value.startsWith("[")) {
        try {
            const parsed = JSON.parse(value);
            if (Array.isArray(parsed)) {
                return parsed.map(String).filter(Boolean);
            }
        } catch {
            // Not valid JSON - fall through to the comma separated parser.
        }
    }

    return value
        .split(",")
        .map((origin) => origin.trim().replace(/^["']|["']$/g, ""))
        .filter(Boolean);
}

const allowedOrigins = parseAllowedOrigins(process.env.CORS_ORIGINS || process.env.CORS);

app.use(
    cors({
        origin: allowedOrigins,
        credentials: true,
    }),
);

app.use(cookieParser());
app.use(express.json({ limit: '100kb' }));

//Api Routes
app.get("/api/health", (_req: express.Request, res: express.Response) => {
    res.json({ status: "ok" });
});
app.use("/api/profile", profileRouter)
app.use("/api/roadmap", roadmapRouter)

// Unknown paths get a JSON 404 instead of Express's default HTML page.
app.use((_req: express.Request, res: express.Response) => {
    res.status(404).json({ error: "Not found" });
});

// Fail fast if the session verification dependency is not configured.
try {
    getAuthBaseUrl();
} catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
}

// Express needs the 4-argument shape to treat this as an error handler.
// eslint-disable-next-line @typescript-eslint/no-unused-vars
app.use((error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    console.error("Unhandled error:", error);
    res.status(500).json({ error: "Internal server error" });
});

app.listen(PORT, () => {
    console.log(`Server is running on port ${PORT}`)
})
