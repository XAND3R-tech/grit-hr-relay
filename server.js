import express from "express";
import cors from "cors";
import http from "http";
import { WebSocketServer } from "ws";

const app = express();

// ====== CONFIG ======
const PORT = process.env.PORT || 3000;
// Set this in Render as an environment variable
const INGEST_TOKEN = process.env.INGEST_TOKEN || ""; // e.g. "GRIT_SECRET_2026"
// Optional: allow only your domains (you can tighten later)
const CORS_ORIGIN = process.env.CORS_ORIGIN || "*";

// ====== MIDDLEWARE ======
app.use(cors({ origin: CORS_ORIGIN }));
app.use(express.json({ limit: "100kb" }));

// Basic health check
app.get("/", (req, res) => res.json({ ok: true, service: "grit-hr-relay" }));

// ====== HTTP SERVER + WS SERVER ======
const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: "/ws" });

// Keep track of connected screens
const clients = new Set();

wss.on("connection", (ws) => {
  clients.add(ws);

  ws.on("close", () => {
    clients.delete(ws);
  });

  ws.on("error", () => {
    clients.delete(ws);
  });
});

// Helper: broadcast to all screens
function broadcast(obj) {
  const data = JSON.stringify(obj);
  for (const ws of clients) {
    if (ws.readyState === ws.OPEN) ws.send(data);
  }
}

// ====== INGEST ENDPOINT (Join phones POST here) ======
app.post("/ingest", (req, res) => {
  // Token check
  if (INGEST_TOKEN) {
    const token = req.header("x-grit-token");
    if (!token || token !== INGEST_TOKEN) {
      return res.status(401).json({ ok: false, error: "unauthorized" });
    }
  }

  const { member_id, bpm, ts } = req.body || {};

  // Validate contract (v2 input contract)
  if (typeof member_id !== "string" || member_id.trim().length < 1) {
    return res.status(400).json({ ok: false, error: "member_id required" });
  }
  const bpmNum = Number(bpm);
  const tsNum = Number(ts);

  if (!Number.isFinite(bpmNum) || bpmNum < 30 || bpmNum > 240) {
    return res.status(400).json({ ok: false, error: "bpm invalid" });
  }
  if (!Number.isFinite(tsNum) || tsNum < 1000000000) {
    return res.status(400).json({ ok: false, error: "ts invalid" });
  }

  const payload = {
    type: "hr",
    member_id: member_id.trim(),
    bpm: Math.round(bpmNum),
    ts: tsNum
  };

  broadcast(payload);
  return res.json({ ok: true });
});

server.listen(PORT, () => {
  console.log(`GRIT HR relay listening on ${PORT}`);
});