const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');

const app = express();
app.use(cors());

const server = http.createServer(app);
const io = new Server(server, {
    cors: {
        origin: "*", // Mengizinkan koneksi dari GitHub Pages
        methods: ["GET", "POST"]
    }
});

// Peta Ular & Tangga (Asal -> Tujuan)
const snakesAndLadders = {
    // Tangga (naik)
    4: 14, 9: 31, 20: 38, 28: 84, 40: 59, 51: 67, 63: 81, 71: 91,
    // Ular (turun)
    17: 7, 54: 34, 62: 19, 64: 60, 87: 24, 93: 73, 95: 75, 99: 78
};

const colors = ['#e74c3c', '#3498db', '#2ecc71', '#f1c40f'];
const rooms = {};

app.get('/', (req, res) => {
    res.send('Server Ular Tangga Multiplayer Aktif!');
});

io.on('connection', (socket) => {
    console.log('Pemain terhubung:', socket.id);

    socket.on('joinRoom', ({ roomId, playerName }) => {
        socket.join(roomId);

        if (!rooms[roomId]) {
            rooms[roomId] = {
                players: [],
                turnIndex: 0,
                started: false,
                winner: null
            };
        }

        const room = rooms[roomId];
        
        // Cek jika pemain sudah ada atau room penuh (maks 4)
        const existingPlayer = room.players.find(p => p.id === socket.id);
        if (!existingPlayer && room.players.length < 4 && !room.started) {
            room.players.push({
                id: socket.id,
                name: playerName || `Pemain ${room.players.length + 1}`,
                position: 1,
                color: colors[room.players.length]
            });
        }

        io.to(roomId).emit('updateRoom', room);
    });

    socket.on('startGame', (roomId) => {
        if (rooms[roomId] && rooms[roomId].players.length >= 2) {
            rooms[roomId].started = true;
            rooms[roomId].winner = null;
            rooms[roomId].turnIndex = 0;
            rooms[roomId].players.forEach(p => p.position = 1);
            io.to(roomId).emit('gameStarted', rooms[roomId]);
        }
    });

    socket.on('rollDice', (roomId) => {
        const room = rooms[roomId];
        if (!room || !room.started || room.winner) return;

        const currentPlayer = room.players[room.turnIndex];
        if (currentPlayer.id !== socket.id) return;

        const dice = Math.floor(Math.random() * 6) + 1;
        let newPos = currentPlayer.position + dice;
        let eventMsg = `${currentPlayer.name} melempar dadu: ${dice}.`;

        // Aturan pantul jika lebih dari 100
        if (newPos > 100) {
            newPos = 100 - (newPos - 100);
            eventMsg += ` Kelebihan! Mundur ke ${newPos}.`;
        } else {
            eventMsg += ` Maju ke ${newPos}.`;
        }

        // Cek Ular atau Tangga
        if (snakesAndLadders[newPos]) {
            const dest = snakesAndLadders[newPos];
            if (dest > newPos) {
                eventMsg += ` Naik tangga ke ${dest}!`;
            } else {
                eventMsg += ` Digigit ular! Turun ke ${dest}.`;
            }
            newPos = dest;
        }

        currentPlayer.position = newPos;

        // Cek Menang
        if (newPos === 100) {
            room.winner = currentPlayer.name;
            room.started = false;
            eventMsg = `${currentPlayer.name} MENANG mencapai kotak 100!`;
        } else if (dice !== 6) {
            // Ganti giliran jika dadu bukan 6
            room.turnIndex = (room.turnIndex + 1) % room.players.length;
        } else {
            eventMsg += ` Dapat angka 6! Lempar lagi.`;
        }

        io.to(roomId).emit('diceRolled', {
            dice,
            room,
            message: eventMsg
        });
    });

    socket.on('disconnect', () => {
        for (const roomId in rooms) {
            const room = rooms[roomId];
            const index = room.players.findIndex(p => p.id === socket.id);
            if (index !== -1) {
                room.players.splice(index, 1);
                if (room.players.length === 0) {
                    delete rooms[roomId];
                } else {
                    if (room.turnIndex >= room.players.length) room.turnIndex = 0;
                    io.to(roomId).emit('updateRoom', room);
                }
            }
        }
    });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
    console.log(`Server berjalan di port ${PORT}`);
});
