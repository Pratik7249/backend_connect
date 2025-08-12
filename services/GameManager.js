const BotService = require('./BotService');
const { v4: uuidv4 } = require('uuid');

class GameManager {
  constructor(dbService) {
    this.dbService = dbService;
    this.activeGames = new Map(); // gameId -> game
    this.playerGameMap = new Map(); // ws -> gameId
    this.gameTimeouts = new Map(); // gameId -> timeout
    this.botService = new BotService(); // Single instance
  }

  createGame(player1, player2, isBotGame = false) {
    const gameId = uuidv4();
    const game = {
      id: gameId,
      board: this.createEmptyBoard(),
      players: [player1, player2],
      currentPlayer: 0,
      status: 'playing',
      winner: null,
      moves: [],
      startTime: Date.now(),
      isBotGame,
      lastMoveTime: Date.now()
    };

    this.activeGames.set(gameId, game);
    this.playerGameMap.set(player1.ws, gameId);
    this.playerGameMap.set(player2.ws, gameId);

    this.broadcastGameState(gameId);
    this.setReconnectionTimeout(gameId);

    return game;
  }

  createEmptyBoard() {
    const board = [];
    for (let row = 0; row < 6; row++) {
      board[row] = [];
      for (let col = 0; col < 7; col++) {
        board[row][col] = null;
      }
    }
    return board;
  }

  async handleMove(ws, column) {
    const gameId = this.playerGameMap.get(ws);
    if (!gameId) {
      this.sendError(ws, 'Not in a game');
      return;
    }

    const game = this.activeGames.get(gameId);
    if (!game || game.status !== 'playing') {
      this.sendError(ws, 'Game not active');
      return;
    }

    const playerIndex = game.players.findIndex(p => p.ws === ws);
    if (playerIndex === -1 || playerIndex !== game.currentPlayer) {
      this.sendError(ws, 'Not your turn');
      return;
    }

    const moveResult = this.makeMove(game, column, playerIndex);
    if (!moveResult.success) {
      this.sendError(ws, moveResult.message);
      return;
    }

    game.moves.push({
      column,
      player: playerIndex,
      timestamp: Date.now()
    });

    if (this.checkWin(game.board, column, moveResult.row)) {
      game.status = 'won';
      game.winner = playerIndex;
      await this.endGame(gameId);
    } else if (this.isBoardFull(game.board)) {
      game.status = 'draw';
      await this.endGame(gameId);
    } else {
      game.currentPlayer = 1 - game.currentPlayer;
      if (game.isBotGame && game.currentPlayer === 1) {
        setTimeout(() => this.makeBotMove(gameId), 1000);
      }
    }

    game.lastMoveTime = Date.now();
    this.broadcastGameState(gameId);
  }

  makeMove(game, column, playerIndex) {
    if (column < 0 || column >= 7) {
      return { success: false, message: 'Invalid column' };
    }

    let row = 5;
    while (row >= 0 && game.board[row][column] !== null) {
      row--;
    }

    if (row < 0) {
      return { success: false, message: 'Column is full' };
    }

    game.board[row][column] = playerIndex;
    return { success: true, row };
  }

  checkWin(board, column, row) {
    const player = board[row][column];

    let count = 1;
    for (let c = column - 1; c >= 0 && board[row][c] === player; c--) count++;
    for (let c = column + 1; c < 7 && board[row][c] === player; c++) count++;
    if (count >= 4) return true;

    count = 1;
    for (let r = row - 1; r >= 0 && board[r][column] === player; r--) count++;
    for (let r = row + 1; r < 6 && board[r][column] === player; r++) count++;
    if (count >= 4) return true;

    count = 1;
    for (let i = 1; row - i >= 0 && column - i >= 0 && board[row - i][column - i] === player; i++) count++;
    for (let i = 1; row + i < 6 && column + i < 7 && board[row + i][column + i] === player; i++) count++;
    if (count >= 4) return true;

    count = 1;
    for (let i = 1; row - i >= 0 && column + i < 7 && board[row - i][column + i] === player; i++) count++;
    for (let i = 1; row + i < 6 && column - i >= 0 && board[row + i][column - i] === player; i++) count++;
    if (count >= 4) return true;

    return false;
  }

  isBoardFull(board) {
    return board[0].every(cell => cell !== null);
  }

  async makeBotMove(gameId) {
    const game = this.activeGames.get(gameId);
    if (!game || game.status !== 'playing' || game.currentPlayer !== 1) return;

    const column = this.botService.getBestMove(game.board, 1);
    if (column !== null) {
      const moveResult = this.makeMove(game, column, 1);
      if (moveResult.success) {
        game.moves.push({
          column,
          player: 1,
          timestamp: Date.now()
        });

        if (this.checkWin(game.board, column, moveResult.row)) {
          game.status = 'won';
          game.winner = 1;
          await this.endGame(gameId);
        } else if (this.isBoardFull(game.board)) {
          game.status = 'draw';
          await this.endGame(gameId);
        } else {
          game.currentPlayer = 0;
        }

        game.lastMoveTime = Date.now();
        this.broadcastGameState(gameId);
      }
    }
  }

  async endGame(gameId) {
  const game = this.activeGames.get(gameId);
  if (!game) return;

  if (this.gameTimeouts.has(gameId)) {
    clearTimeout(this.gameTimeouts.get(gameId));
    this.gameTimeouts.delete(gameId);
  }

  await this.dbService.saveGame(game);

  // ✅ Send game state to players
  this.broadcastGameState(gameId);

  // ✅ NEW: Broadcast updated leaderboard to everyone
  this.broadcastLeaderboard();

  setTimeout(() => {
    this.cleanupGame(gameId);
  }, 5000);
}

async broadcastLeaderboard() {
  const leaderboard = await this.dbService.getLeaderboard(); // Your DB should return sorted player stats

  // Send to all connected clients (not just game players)
  this.playerGameMap.forEach((_, ws) => {
    if (ws && ws.readyState === 1) {
      ws.send(JSON.stringify({
        type: 'leaderboard_update',
        leaderboard
      }));
    }
  });
}


  cleanupGame(gameId) {
    const game = this.activeGames.get(gameId);
    if (!game) return;

    game.players.forEach(player => {
      this.playerGameMap.delete(player.ws);
    });

    this.activeGames.delete(gameId);
  }

  setReconnectionTimeout(gameId) {
    const timeout = setTimeout(() => {
      const game = this.activeGames.get(gameId);
      if (game && game.status === 'playing') {
        const disconnectedPlayer = game.players.find(
          p => !p.ws || p.ws.readyState !== 1
        );

        if (disconnectedPlayer) {
          game.status = 'won';
          game.winner = 1 - game.players.indexOf(disconnectedPlayer);
          this.endGame(gameId);
        }
      }
    }, process.env.RECONNECTION_TIMEOUT || 30000);

    this.gameTimeouts.set(gameId, timeout);
  }

  handlePlayerDisconnect(ws) {
    const gameId = this.playerGameMap.get(ws);
    if (gameId) {
      this.playerGameMap.delete(ws);
    }
  }

  async handleReconnect(ws, gameId) {
    const game = this.activeGames.get(gameId);
    if (!game) {
      this.sendError(ws, 'Game not found');
      return;
    }

    const playerIndex = game.players.findIndex(p => p.username === ws.username);
    if (playerIndex === -1) {
      this.sendError(ws, 'Player not found in game');
      return;
    }

    game.players[playerIndex].ws = ws;
    this.playerGameMap.set(ws, gameId);

    ws.send(JSON.stringify({
      type: 'game_state',
      game: this.getGameStateForPlayer(game, playerIndex)
    }));
  }

  broadcastGameState(gameId) {
    const game = this.activeGames.get(gameId);
    if (!game) return;

    game.players.forEach((player, index) => {
      if (player.ws && player.ws.readyState === 1) {
        player.ws.send(JSON.stringify({
          type: 'game_state',
          game: this.getGameStateForPlayer(game, index)
        }));
      }
    });
  }

  getGameStateForPlayer(game, playerIndex) {
    return {
      id: game.id,
      board: game.board,
      currentPlayer: game.currentPlayer,
      status: game.status,
      winner: game.winner,
      moves: game.moves,
      isYourTurn: game.currentPlayer === playerIndex && game.status === 'playing',
      playerIndex: playerIndex,
      opponent: game.players[1 - playerIndex].username
    };
  }

  sendError(ws, message) {
    ws.send(JSON.stringify({ type: 'error', message }));
  }

  getActiveGameCount() {
    return this.activeGames.size;
  }
}

// export default GameManager;
module.exports = GameManager;
