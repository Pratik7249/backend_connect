// server/index.js
const express = require('express');
const http = require('http');
const WebSocket = require('ws');
const cors = require('cors');
require('dotenv').config();

const GameManager = require('./services/GameManager');
const DatabaseService = require('./services/DatabaseService');
const MatchmakingService = require('./services/MatchmakingService');

const app = express();
const server = http.createServer(app);

// Serve JSON API only (no client build). WebSocket server listens on '/ws'
const wss = new WebSocket.Server({ server, path: '/ws' });

// Middleware
app.use(cors({
  origin: process.env.CORS_ORIGIN ? process.env.CORS_ORIGIN.split(',') : '*'
}));
app.use(express.json());

// Initialize services
const dbService = new DatabaseService();
const matchmakingService = new MatchmakingService();
const gameManager = new GameManager(dbService, null); // Kafka not used

// Connect matchmaking service with game manager
matchmakingService.setGameCreationCallback((player1, player2, isBotGame) => {
  gameManager.createGame(player1, player2, isBotGame);
});

// WebSocket connection handling
wss.on('connection', (ws, req) => {
  console.log('New WebSocket connection from', req.socket.remoteAddress);

  ws.on('message', async (message) => {
    try {
      const data = JSON.parse(message.toString());
      await handleWebSocketMessage(ws, data);
    } catch (error) {
      console.error('Error handling WebSocket message:', error);
      try { ws.send(JSON.stringify({ type: 'error', message: 'Invalid message format' })); } catch(e){}
    }
  });

  ws.on('close', () => {
    console.log('WebSocket connection closed');
    matchmakingService.removePlayer(ws);
    gameManager.handlePlayerDisconnect(ws);
  });

  ws.on('error', (err) => {
    console.error('WebSocket error:', err);
  });
});

async function handleWebSocketMessage(ws, data) {
  switch (data.type) {
    case 'join_game':
      await matchmakingService.addPlayer(ws, data.username);
      break;
    case 'make_move':
      await gameManager.handleMove(ws, data.column);
      break;
    case 'reconnect':
      await gameManager.handleReconnect(ws, data.gameId);
      break;
    default:
      try { ws.send(JSON.stringify({ type: 'error', message: 'Unknown message type' })); } catch(e){}
  }
}

// API Routes
app.get('/api/leaderboard', async (req, res) => {
  try {
    const leaderboard = await dbService.getLeaderboard();
    res.json(leaderboard);
  } catch (error) {
    console.error('GET /api/leaderboard error:', error);
    res.status(500).json({ error: 'Failed to fetch leaderboard' });
  }
});

app.get('/api/stats', async (req, res) => {
  try {
    const stats = await dbService.getGameStats();
    res.json(stats);
  } catch (error) {
    console.error('GET /api/stats error:', error);
    res.status(500).json({ error: 'Failed to fetch stats' });
  }
});

const PORT = process.env.PORT || 3001;

async function startServer() {
  try {
    await dbService.initialize();
    server.listen(PORT, () => {
      console.log(`Server running on port ${PORT}`);
      console.log(`WebSocket server ready at path /ws`);
    });
  } catch (error) {
    console.error('Failed to start server:', error);
    process.exit(1);
  }
}

startServer();
