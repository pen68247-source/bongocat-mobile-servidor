const express = require("express");
const http = require("http");
const path = require("path");
const { Server } = require("socket.io");

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: "*", methods: ["GET", "POST"] },
  maxHttpBufferSize: 10e6
});

app.use(express.json({ limit: "2mb" }));
app.use(express.static(path.join(__dirname, "public")));

// Configurações em memória por sala (código de 6 letras)
const roomConfigs = new Map();

function cleanCode(raw) {
  return String(raw || "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, 12);
}

app.get("/", (_req, res) => {
  res.json({
    app: "BongoCat Mobile Servidor",
    status: "online",
    usage: "/overlay/SEUCODIGO"
  });
});

app.get("/health", (_req, res) => {
  res.status(200).send("OK");
});

app.get("/galeria", (_req, res) => {
  res.sendFile(path.join(__dirname, "public", "galeria.html"));
});

app.get("/overlay/:code", (_req, res) => {
  res.sendFile(path.join(__dirname, "public", "overlay.html"));
});

// Endpoint HTTP leve para o BongoKeyService (Android) enviar teclas em segundo plano
// mesmo quando o app está minimizado ou dentro do PRISM Live Studio!
app.post("/api/event", (req, res) => {
  const { room, type, key, button } = req.body || {};
  const clean = cleanCode(room);
  if (!clean) return res.status(400).json({ ok: false, error: "room_missing" });

  if (type === "key_down" && key) {
    io.to(clean).emit("key_down", { key: String(key) });
  } else if (type === "key_up") {
    io.to(clean).emit("key_up", { key: String(key || "") });
  } else if (type === "mouse_down" && button) {
    io.to(clean).emit("mouse_down", { button: String(button) });
  } else if (type === "mouse_up") {
    io.to(clean).emit("mouse_up", { button: String(button || "") });
  }
  res.json({ ok: true });
});

io.on("connection", (socket) => {
  let joinedRoom = null;

  socket.on("join_room", (code) => {
    const room = cleanCode(code);
    if (!room) return;
    if (joinedRoom) socket.leave(joinedRoom);
    joinedRoom = room;
    socket.join(room);

    const cfg = roomConfigs.get(room);
    if (cfg) {
      socket.emit("config_update", cfg);
    }
  });

  socket.on("config_update", (payload) => {
    const room = cleanCode(payload && payload.room ? payload.room : joinedRoom);
    if (!room) return;
    const prev = roomConfigs.get(room) || {};
    const next = {
      color: typeof payload.color === "string" ? payload.color : (prev.color || "#0ea5e9"),
      customBg: payload.customBg === undefined ? prev.customBg : payload.customBg,
      customSkin: payload.customSkin === undefined ? prev.customSkin : payload.customSkin,
      customKb: payload.customKb === undefined ? prev.customKb : payload.customKb,
      customMouse: payload.customMouse === undefined ? prev.customMouse : payload.customMouse,
      acc: payload.acc === undefined ? prev.acc : payload.acc
    };
    roomConfigs.set(room, next);
    io.to(room).emit("config_update", next);
  });

  socket.on("key_down", (payload) => {
    const room = cleanCode(payload && payload.room ? payload.room : joinedRoom);
    if (!room || !payload || !payload.key) return;
    io.to(room).emit("key_down", { key: String(payload.key) });
  });

  socket.on("key_up", (payload) => {
    const room = cleanCode(payload && payload.room ? payload.room : joinedRoom);
    if (!room) return;
    io.to(room).emit("key_up", { key: payload && payload.key ? String(payload.key) : "" });
  });

  socket.on("mouse_down", (payload) => {
    const room = cleanCode(payload && payload.room ? payload.room : joinedRoom);
    if (!room || !payload || !payload.button) return;
    io.to(room).emit("mouse_down", { button: String(payload.button) });
  });

  socket.on("mouse_up", (payload) => {
    const room = cleanCode(payload && payload.room ? payload.room : joinedRoom);
    if (!room) return;
    io.to(room).emit("mouse_up", { button: payload && payload.button ? String(payload.button) : "" });
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, "0.0.0.0", () => {
  console.log(`BongoCat Mobile servidor rodando na porta ${PORT}`);
});
