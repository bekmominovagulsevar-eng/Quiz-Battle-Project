import express from "express";
import http from "node:http";
import cors from "cors";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { Server } from "socket.io";
import crypto from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readDb, writeDb } from "./db.js";

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: "*" } });
const PORT = process.env.PORT || 3000;
const JWT_SECRET = process.env.JWT_SECRET || "quiz-battle-demo-secret-change-this";
const here = path.dirname(fileURLToPath(import.meta.url));

app.use(cors());
app.use(express.json({ limit: "1mb" }));
app.use(express.static(path.join(here, "..", "public")));

const games = new Map();
const safeUser = u => ({ id: u.id, name: u.name, email: u.email, role: u.role });
function auth(req, res, next) {
  const token = (req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  try { req.user = jwt.verify(token, JWT_SECRET); next(); }
  catch { res.status(401).json({ error: "Tizimga qayta kiring." }); }
}
function teacher(req, res, next) {
  if (req.user.role !== "teacher") return res.status(403).json({ error: "Bu amal faqat o‘qituvchi uchun." });
  next();
}
function cleanQuiz(input) {
  const title = String(input.title || "").trim().slice(0, 90);
  const questions = Array.isArray(input.questions) ? input.questions.slice(0, 50).map(q => ({
    text: String(q.text || "").trim().slice(0, 300),
    options: Array.isArray(q.options) ? q.options.slice(0, 4).map(x => String(x || "").trim().slice(0, 120)) : [],
    correct: Number(q.correct),
    seconds: Math.max(5, Math.min(120, Number(q.seconds) || 20))
  })) : [];
  if (!title || !questions.length || questions.some(q => !q.text || q.options.length !== 4 || q.options.some(x => !x) || !Number.isInteger(q.correct) || q.correct < 0 || q.correct > 3))
    throw new Error("Test nomi va kamida bitta to‘liq savol kiriting. Har savolda 4 ta javob va bitta to‘g‘ri javob bo‘lsin.");
  return { title, questions };
}

app.post("/api/register", async (req, res) => {
  const name = String(req.body.name || "").trim().slice(0, 50);
  const email = String(req.body.email || "").trim().toLowerCase();
  const password = String(req.body.password || "");
  const role = req.body.role;
  if (!name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length < 6 || !["teacher", "student"].includes(role))
    return res.status(400).json({ error: "Ma’lumotlarni tekshiring. Parol kamida 6 belgidan iborat bo‘lsin." });
  const db = readDb();
  if (db.users.some(u => u.email === email)) return res.status(409).json({ error: "Bu email avval ro‘yxatdan o‘tgan." });
  const user = { id: crypto.randomUUID(), name, email, password: await bcrypt.hash(password, 10), role, createdAt: new Date().toISOString() };
  db.users.push(user); writeDb(db);
  const token = jwt.sign({ id: user.id, name, email, role }, JWT_SECRET, { expiresIn: "7d" });
  res.json({ token, user: safeUser(user) });
});
app.post("/api/login", async (req, res) => {
  const email = String(req.body.email || "").trim().toLowerCase();
  const db = readDb(); const user = db.users.find(u => u.email === email);
  if (!user || !(await bcrypt.compare(String(req.body.password || ""), user.password)))
    return res.status(401).json({ error: "Email yoki parol noto‘g‘ri." });
  const token = jwt.sign({ id: user.id, name: user.name, email, role: user.role }, JWT_SECRET, { expiresIn: "7d" });
  res.json({ token, user: safeUser(user) });
});
app.get("/api/me", auth, (req, res) => res.json({ user: req.user }));
app.get("/api/quizzes", auth, (req, res) => {
  const db = readDb();
  const list = req.user.role === "teacher" ? db.quizzes.filter(q => q.ownerId === req.user.id) : db.quizzes;
  res.json({ quizzes: list.map(({ id, title, questions, createdAt, ownerName }) => ({ id, title, count: questions.length, createdAt, ownerName })) });
});
app.post("/api/quizzes", auth, teacher, (req, res) => {
  try {
    const clean = cleanQuiz(req.body);
    const db = readDb();
    const quiz = { id: crypto.randomUUID(), ...clean, ownerId: req.user.id, ownerName: req.user.name, createdAt: new Date().toISOString() };
    db.quizzes.push(quiz); writeDb(db); res.json({ quiz: { id: quiz.id, title: quiz.title, count: quiz.questions.length } });
  } catch (e) { res.status(400).json({ error: e.message }); }
});
app.delete("/api/quizzes/:id", auth, teacher, (req, res) => {
  const db = readDb(); const before = db.quizzes.length;
  db.quizzes = db.quizzes.filter(q => !(q.id === req.params.id && q.ownerId === req.user.id));
  if (db.quizzes.length === before) return res.status(404).json({ error: "Test topilmadi." });
  writeDb(db); res.json({ ok: true });
});
app.get("/api/history", auth, (req, res) => {
  const db = readDb();
  const rows = (db.history || []).filter(x => req.user.role === "teacher" ? x.ownerId === req.user.id : x.players.some(p => p.userId === req.user.id));
  res.json({ history: rows.slice(-30).reverse() });
});

function publicQuestion(q) { return { text: q.text, options: q.options, seconds: q.seconds }; }
function rank(players) { return [...players.values()].sort((a,b) => b.score-a.score || b.correct-a.correct).map((p,i) => ({ name:p.name, score:p.score, correct:p.correct, rank:i+1 })); }
function emitState(game) {
  io.to(game.pin).emit("game-state", {
    status: game.status, pin: game.pin, title: game.quiz.title,
    players: [...game.players.values()].map(p => ({ name:p.name, score:p.score })),
    questionIndex: game.index, total: game.quiz.questions.length,
    leaderboard: rank(game.players)
  });
}
function finish(game) {
  if (game.timer) clearTimeout(game.timer);
  game.status = "finished";
  const db = readDb(); db.history ||= [];
  db.history.push({ id: crypto.randomUUID(), pin: game.pin, title: game.quiz.title, ownerId: game.ownerId, ownerName: game.ownerName, finishedAt: new Date().toISOString(), players: rank(game.players).map(p => ({ ...p, userId: [...game.players.values()].find(x => x.name === p.name)?.userId || null })) });
  db.history = db.history.slice(-300); writeDb(db);
  io.to(game.pin).emit("game-finished", { leaderboard: rank(game.players), title: game.quiz.title });
  emitState(game);
}
function nextQuestion(game) {
  if (game.timer) clearTimeout(game.timer);
  game.index++;
  if (game.index >= game.quiz.questions.length) return finish(game);
  game.status = "question"; game.answers = new Set();
  const q = game.quiz.questions[game.index];
  game.questionEnds = Date.now() + q.seconds * 1000;
  io.to(game.pin).emit("question", { index: game.index, total: game.quiz.questions.length, question: publicQuestion(q), endsAt: game.questionEnds });
  emitState(game);
  game.timer = setTimeout(() => showAnswer(game), q.seconds * 1000);
}
function showAnswer(game) {
  if (game.status !== "question") return;
  if (game.timer) clearTimeout(game.timer);
  game.status = "reveal";
  const q = game.quiz.questions[game.index];
  io.to(game.pin).emit("answer-reveal", { correct: q.correct, leaderboard: rank(game.players), questionIndex: game.index });
  emitState(game);
  game.timer = setTimeout(() => nextQuestion(game), 4500);
}

io.use((socket, next) => {
  try {
    const token = socket.handshake.auth?.token;
    socket.user = jwt.verify(token, JWT_SECRET);
    next();
  } catch { next(new Error("AUTH_REQUIRED")); }
});
io.on("connection", socket => {
  socket.on("host-create", ({ quizId }, cb = () => {}) => {
    if (socket.user.role !== "teacher") return cb({ error: "Faqat o‘qituvchi o‘yin boshlashi mumkin." });
    const db = readDb(); const quiz = db.quizzes.find(q => q.id === quizId && q.ownerId === socket.user.id);
    if (!quiz) return cb({ error: "Test topilmadi." });
    let pin; do { pin = String(Math.floor(100000 + Math.random() * 900000)); } while (games.has(pin));
    const game = { pin, quiz, ownerId: socket.user.id, ownerName: socket.user.name, hostSocket: socket.id, players: new Map(), status: "lobby", index: -1, answers: new Set(), timer: null };
    games.set(pin, game); socket.join(pin); socket.data.hostPin = pin;
    cb({ pin }); emitState(game);
  });
  socket.on("join-game", ({ pin, nickname }, cb = () => {}) => {
    pin = String(pin || "").trim(); nickname = String(nickname || "").trim().slice(0, 24);
    const game = games.get(pin);
    if (!game || game.status !== "lobby") return cb({ error: "PIN-kod noto‘g‘ri yoki o‘yin boshlangan." });
    if (!nickname) return cb({ error: "Taxallus kiriting." });
    if ([...game.players.values()].some(p => p.userId === socket.user.id)) return cb({ error: "Siz bu o‘yinga allaqachon qo‘shilgansiz." });
    const player = { userId: socket.user.id, socketId: socket.id, name: nickname, score: 0, correct: 0, answered: false };
    game.players.set(socket.id, player); socket.join(pin); socket.data.playerPin = pin;
    cb({ ok: true, pin, nickname }); emitState(game);
  });
  socket.on("host-start", ({ pin }, cb = () => {}) => {
    const game = games.get(String(pin));
    if (!game || game.hostSocket !== socket.id || game.status !== "lobby") return cb({ error: "O‘yinni boshlash mumkin emas." });
    if (!game.players.size) return cb({ error: "Avval kamida bitta talaba qo‘shilsin." });
    game.status = "starting"; io.to(game.pin).emit("game-starting");
    cb({ ok: true }); setTimeout(() => nextQuestion(game), 1800);
  });
  socket.on("submit-answer", ({ answer }, cb = () => {}) => {
    const pin = socket.data.playerPin; const game = games.get(pin);
    const player = game && game.players.get(socket.id);
    if (!player || game.status !== "question" || player.answered) return cb({ error: "Javob qabul qilinmadi." });
    const q = game.quiz.questions[game.index];
    if (Date.now() > game.questionEnds) return cb({ error: "Vaqt tugadi." });
    player.answered = true; game.answers.add(socket.id);
    const correct = Number(answer) === q.correct;
    let points = 0;
    if (correct) {
      player.correct++;
      const remaining = Math.max(0, game.questionEnds - Date.now());
      points = 500 + Math.round(500 * remaining / (q.seconds * 1000));
      player.score += points;
    }
    cb({ ok: true, correct, points });
    io.to(game.pin).emit("answer-progress", { answered: game.answers.size, total: game.players.size });
    if (game.answers.size === game.players.size) showAnswer(game);
  });
  socket.on("disconnect", () => {
    const pin = socket.data.playerPin; const game = games.get(pin);
    if (game) { game.players.delete(socket.id); emitState(game); if (game.status === "question" && game.answers.size >= game.players.size && game.players.size) showAnswer(game); }
  });
});

server.listen(PORT, "0.0.0.0", () => console.log(`Quiz Battle: http://localhost:${PORT}`));
