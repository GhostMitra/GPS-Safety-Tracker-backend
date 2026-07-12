import express from "express";
import cors from "cors";
import ingestRoutes from "./routes/ingest";
import deviceRoutes from "./routes/devices";
import { router as streamRoutes } from "./routes/stream";

const app = express();
app.use(cors());
app.use(express.json());

app.use("/api", ingestRoutes);
app.use("/api/devices", deviceRoutes);
app.use("/api/devices", streamRoutes);

const PORT = process.env.PORT || 8000;
app.listen(PORT, () => console.log(`Safeguard API listening on ${PORT}`));
