class BotService {
  constructor() {
    this.boardWidth = 7;
    this.boardHeight = 6;
  }

  getBestMove(board, botPlayer) {
    // First priority: Check if bot can win in one move
    const winningMove = this.findWinningMove(board, botPlayer);
    if (winningMove !== null) {
      return winningMove;
    }

    // Second priority: Block opponent from winning
    const opponentPlayer = 1 - botPlayer;
    const blockingMove = this.findWinningMove(board, opponentPlayer);
    if (blockingMove !== null) {
      return blockingMove;
    }

    // Third priority: Play in the center columns (generally better positions)
    const centerMove = this.findCenterMove(board);
    if (centerMove !== null) {
      return centerMove;
    }

    // Last resort: Play in any available column
    return this.findAnyAvailableMove(board);
  }

  findWinningMove(board, player) {
    for (let col = 0; col < this.boardWidth; col++) {
      if (this.isValidMove(board, col)) {
        const row = this.getLowestEmptyRow(board, col);
        if (row !== -1) {
          // Temporarily make the move
          board[row][col] = player;
          
          // Check if this move wins
          if (this.checkWin(board, col, row)) {
            // Undo the move
            board[row][col] = null;
            return col;
          }
          
          // Undo the move
          board[row][col] = null;
        }
      }
    }
    return null;
  }

  findCenterMove(board) {
    // Prefer center columns (3, 2, 4, 1, 5, 0, 6)
    const centerPriority = [3, 2, 4, 1, 5, 0, 6];
    
    for (const col of centerPriority) {
      if (this.isValidMove(board, col)) {
        return col;
      }
    }
    
    return null;
  }

  findAnyAvailableMove(board) {
    for (let col = 0; col < this.boardWidth; col++) {
      if (this.isValidMove(board, col)) {
        return col;
      }
    }
    return null;
  }

  isValidMove(board, col) {
    return col >= 0 && col < this.boardWidth && board[0][col] === null;
  }

  getLowestEmptyRow(board, col) {
    for (let row = this.boardHeight - 1; row >= 0; row--) {
      if (board[row][col] === null) {
        return row;
      }
    }
    return -1;
  }

  checkWin(board, col, row) {
    const player = board[row][col];
    
    // Check horizontal
    let count = 1;
    for (let c = col - 1; c >= 0 && board[row][c] === player; c--) count++;
    for (let c = col + 1; c < this.boardWidth && board[row][c] === player; c++) count++;
    if (count >= 4) return true;

    // Check vertical
    count = 1;
    for (let r = row - 1; r >= 0 && board[r][col] === player; r--) count++;
    for (let r = row + 1; r < this.boardHeight && board[r][col] === player; r++) count++;
    if (count >= 4) return true;

    // Check diagonal (top-left to bottom-right)
    count = 1;
    for (let i = 1; row - i >= 0 && col - i >= 0 && board[row - i][col - i] === player; i++) count++;
    for (let i = 1; row + i < this.boardHeight && col + i < this.boardWidth && board[row + i][col + i] === player; i++) count++;
    if (count >= 4) return true;

    // Check diagonal (top-right to bottom-left)
    count = 1;
    for (let i = 1; row - i >= 0 && col + i < this.boardWidth && board[row - i][col + i] === player; i++) count++;
    for (let i = 1; row + i < this.boardHeight && col - i >= 0 && board[row + i][col - i] === player; i++) count++;
    if (count >= 4) return true;

    return false;
  }
}

module.exports = BotService;
