const express = require('express');
const http = require('http');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);

// Initialize Socket.io with permissive CORS to allow connections from local Web and Android clients
const io = new Server(server, {
  cors: {
    origin: '*',
    methods: ['GET', 'POST']
  }
});

// Support parsing JSON bodies
app.use(express.json());

// Support parsing raw binary bodies for file analysis uploads
app.use('/api/analyze', express.raw({ type: '*/*', limit: '1mb' }));

app.get('/health', (req, res) => {
  res.json({ status: 'ok', service: 'aircode-signaling' });
});

// Proxy relay to Python magic-byte analysis microservice (D-03)
app.post('/api/analyze', async (req, res) => {
  try {
    const response = await fetch('http://localhost:8000/analyze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/octet-stream' },
      body: req.body
    });
    const result = await response.json();
    res.json(result);
  } catch (err) {
    console.error('Relay error to /analyze:', err.message);
    res.status(502).json({ error: 'Python microservice unreachable' });
  }
});

// Proxy relay to Python Reed-Solomon logs microservice (D-03)
app.post('/api/parity', async (req, res) => {
  try {
    const response = await fetch('http://localhost:8000/parity', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(req.body)
    });
    const result = await response.json();
    res.json(result);
  } catch (err) {
    console.error('Relay error to /parity:', err.message);
    res.status(502).json({ error: 'Python microservice unreachable' });
  }
});

io.on('connection', (socket) => {
  console.log(`Client connected: ${socket.id}`);

  // Join Room based on Session UUID (D-03)
  socket.on('join-room', ({ room }) => {
    socket.join(room);
    console.log(`Socket [${socket.id}] joined room: [${room}]`);
  });

  // Relay ack bitmap list of missing chunks (D-04)
  socket.on('bitmap-update', (data) => {
    const { room, missing, total } = data;
    console.log(`Room [${room}] update: ${missing.length} / ${total} chunks missing.`);
    // Broadcast to everyone else in the room (e.g. from receiver to sender)
    socket.to(room).emit('bitmap-update', data);
  });

  // Relay transfer completed signal (D-05)
  socket.on('transfer-completed', (data) => {
    const { room } = data;
    console.log(`Room [${room}] transfer completed.`);
    socket.to(room).emit('transfer-completed');
  });

  socket.on('disconnect', () => {
    console.log(`Client disconnected: ${socket.id}`);
  });
});

const PORT = process.env.PORT || 5000;
server.listen(PORT, () => {
  console.log(`AirCode signaling server listening on port ${PORT}`);
});
