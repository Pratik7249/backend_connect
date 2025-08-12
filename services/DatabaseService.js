// const { Pool } = require('pg'); // Temporarily disabled

class DatabaseService {
  constructor() {
    // In-memory storage for development
    this.games = new Map();
    this.players = new Map();
    this.gameStats = {
      totalGames: 0,
      humanGames: 0,
      botGames: 0,
      totalMoves: 0
    };
  }

  async initialize() {
    try {
      console.log('Using in-memory database for development');
      return true;
    } catch (error) {
      console.error('Database initialization failed:', error);
      throw error;
    }
  }

  async createTables() {
    // No-op for in-memory storage
    console.log('In-memory database ready');
  }

  async saveGame(game) {
    try {
      this.games.set(game.id, game);
      this.gameStats.totalGames++;
      this.gameStats.totalMoves += game.moves.length;
      
      if (game.isBotGame) {
        this.gameStats.botGames++;
      } else {
        this.gameStats.humanGames++;
      }
      
      // Update player stats
      this.updatePlayerStatsInMemory(game);
      
      console.log('Game saved to memory');
      return true;
    } catch (error) {
      console.error('Error saving game:', error);
      throw error;
    }
  }

  updatePlayerStatsInMemory(game) {
    const player1 = this.players.get(game.player1_username) || {
      username: game.player1_username,
      gamesPlayed: 0,
      gamesWon: 0,
      gamesLost: 0,
      gamesDrawn: 0,
      totalMoves: 0
    };
    
    const player2 = this.players.get(game.player2_username) || {
      username: game.player2_username,
      gamesPlayed: 0,
      gamesWon: 0,
      gamesLost: 0,
      gamesDrawn: 0,
      totalMoves: 0
    };

    // Update games played
    player1.gamesPlayed++;
    player2.gamesPlayed++;
    
    // Update moves
    player1.totalMoves += game.moves.filter((_, index) => index % 2 === 0).length;
    player2.totalMoves += game.moves.filter((_, index) => index % 2 === 1).length;
    
    // Update win/loss/draw
    if (game.winner === game.player1_username) {
      player1.gamesWon++;
      player2.gamesLost++;
    } else if (game.winner === game.player2_username) {
      player2.gamesWon++;
      player1.gamesLost++;
    } else if (game.status === 'draw') {
      player1.gamesDrawn++;
      player2.gamesDrawn++;
    }
    
    this.players.set(game.player1_username, player1);
    this.players.set(game.player2_username, player2);
  }

  async getLeaderboard(limit = 10) {
    try {
      const sortedPlayers = Array.from(this.players.values())
        .sort((a, b) => b.gamesWon - a.gamesWon)
        .slice(0, limit);
      
      return sortedPlayers.map(player => ({
        username: player.username,
        games_played: player.gamesPlayed,
        games_won: player.gamesWon,
        games_lost: player.gamesLost,
        games_drawn: player.gamesDrawn,
        win_rate: player.gamesPlayed > 0 ? (player.gamesWon / player.gamesPlayed * 100).toFixed(1) : '0.0'
      }));
    } catch (error) {
      console.error('Error getting leaderboard:', error);
      return [];
    }
  }

  async getGameStats() {
    try {
      return {
        total_games: this.gameStats.totalGames,
        human_games: this.gameStats.humanGames,
        bot_games: this.gameStats.botGames,
        total_moves: this.gameStats.totalMoves,
        avg_game_duration_ms: 0 // Not tracking duration in memory for now
      };
    } catch (error) {
      console.error('Error getting game stats:', error);
      return {
        total_games: 0,
        human_games: 0,
        bot_games: 0,
        total_moves: 0,
        avg_game_duration_ms: 0
      };
    }
  }

  async getPlayerStats(username) {
    try {
      const player = this.players.get(username);
      if (player) {
        return {
          username: player.username,
          games_played: player.gamesPlayed,
          games_won: player.gamesWon,
          games_lost: player.gamesLost,
          games_drawn: player.gamesDrawn,
          total_moves: player.totalMoves,
          avg_game_duration_ms: 0 // Not tracking duration in memory for now
        };
      }
      return null;
    } catch (error) {
      console.error('Error fetching player stats:', error);
      return null;
    }
  }

  async getRecentGames(limit = 10) {
    try {
      const recentGames = Array.from(this.games.values())
        .sort((a, b) => b.end_time - a.end_time)
        .slice(0, limit);
      
      return recentGames.map(game => ({
        id: game.id,
        player1_username: game.player1_username,
        player2_username: game.player2_username,
        winner: game.winner,
        status: game.status,
        end_time: game.end_time,
        duration_ms: game.end_time - game.startTime
      }));
    } catch (error) {
      console.error('Error fetching recent games:', error);
      return [];
    }
  }

  async close() {
    // No-op for in-memory storage
    console.log('In-memory database closed');
  }
}

module.exports = DatabaseService;
