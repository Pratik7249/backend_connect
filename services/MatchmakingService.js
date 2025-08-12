const { v4: uuidv4 } = require('uuid');

class MatchmakingService {
  constructor() {
    this.waitingPlayers = new Map(); // username -> { ws, timestamp, timeout }
    this.matchmakingTimeouts = new Map(); // username -> timeout
  }

  async addPlayer(ws, username) {
    // Remove any existing waiting entry for this username
    this.removePlayer(ws);

    // Check if there's already a waiting player
    const waitingPlayer = this.findWaitingPlayer(username);
    
    if (waitingPlayer) {
      // Match found! Create a game
      this.removeWaitingPlayer(waitingPlayer.username);
      this.createHumanGame(waitingPlayer, { ws, username });
    } else {
      // Add to waiting queue
      this.addToWaitingQueue(ws, username);
    }
  }

  findWaitingPlayer(excludeUsername) {
    for (const [username, playerData] of this.waitingPlayers) {
      if (username !== excludeUsername && playerData.ws.readyState === 1) { // 1 = OPEN
        return { username, ...playerData };
      }
    }
    return null;
  }

  addToWaitingQueue(ws, username) {
    // Set matchmaking timeout
    const timeout = setTimeout(() => {
      this.startBotGame(ws, username);
    }, process.env.MATCHMAKING_TIMEOUT || 10000);

    this.waitingPlayers.set(username, {
      ws,
      timestamp: Date.now(),
      timeout
    });

    this.matchmakingTimeouts.set(username, timeout);

    // Notify player they're in queue
    ws.send(JSON.stringify({
      type: 'matchmaking',
      message: 'Looking for opponent...',
      timestamp: Date.now()
    }));

    console.log(`Player ${username} added to matchmaking queue`);
  }

  removeWaitingPlayer(username) {
    const playerData = this.waitingPlayers.get(username);
    if (playerData) {
      clearTimeout(playerData.timeout);
      this.waitingPlayers.delete(username);
      this.matchmakingTimeouts.delete(username);
    }
  }

  removePlayer(ws) {
    // Find and remove from waiting queue
    for (const [username, playerData] of this.waitingPlayers) {
      if (playerData.ws === ws) {
        this.removeWaitingPlayer(username);
        break;
      }
    }

    // Clear any matchmaking timeout
    for (const [username, timeout] of this.matchmakingTimeouts) {
      if (this.waitingPlayers.get(username)?.ws === ws) {
        clearTimeout(timeout);
        this.matchmakingTimeouts.delete(username);
        break;
      }
    }
  }

  startBotGame(ws, username) {
    // Remove from waiting queue
    this.removeWaitingPlayer(username);

    // Create bot opponent
    const botPlayer = {
      ws: null, // Bot doesn't have a WebSocket
      username: 'Bot',
      isBot: true
    };

    const humanPlayer = {
      ws,
      username,
      isBot: false
    };

    // Notify player they're playing against bot
    ws.send(JSON.stringify({
      type: 'matchmaking',
      message: 'No opponent found. Starting game against Bot!',
      timestamp: Date.now()
    }));

    // Create game (this will be handled by GameManager)
    // We need to emit an event or call a callback to create the game
    if (this.onGameCreated) {
      this.onGameCreated(humanPlayer, botPlayer, true);
    }

    console.log(`Started bot game for ${username}`);
  }

  createHumanGame(player1, player2) {
    // Clear timeouts
    this.removeWaitingPlayer(player1.username);
    this.removeWaitingPlayer(player2.username);

    // Notify both players
    player1.ws.send(JSON.stringify({
      type: 'matchmaking',
      message: `Game starting with ${player2.username}!`,
      timestamp: Date.now()
    }));

    player2.ws.send(JSON.stringify({
      type: 'matchmaking',
      message: `Game starting with ${player1.username}!`,
      timestamp: Date.now()
    }));

    // Create game (this will be handled by GameManager)
    if (this.onGameCreated) {
      this.onGameCreated(player1, player2, false);
    }

    console.log(`Created human game between ${player1.username} and ${player2.username}`);
  }

  getWaitingPlayerCount() {
    return this.waitingPlayers.size;
  }

  getWaitingPlayers() {
    return Array.from(this.waitingPlayers.keys());
  }

  // Method to set callback for game creation
  setGameCreationCallback(callback) {
    this.onGameCreated = callback;
  }

  // Cleanup method
  cleanup() {
    // Clear all timeouts
    for (const timeout of this.matchmakingTimeouts.values()) {
      clearTimeout(timeout);
    }
    
    this.waitingPlayers.clear();
    this.matchmakingTimeouts.clear();
  }
}

module.exports = MatchmakingService;
