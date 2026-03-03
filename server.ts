import express from "express";
import { createServer as createViteServer } from "vite";
import path from "path";
import cors from "cors";
import jwt from "jsonwebtoken";
import bcrypt from "bcryptjs";
import Database from "better-sqlite3";
import multer from "multer";
import fs from "fs";

const db = new Database("pet_adoption.db");

// Initialize Database
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT UNIQUE NOT NULL,
    password TEXT NOT NULL,
    role TEXT DEFAULT 'user',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS pets (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    owner_id INTEGER NOT NULL,
    name TEXT NOT NULL,
    type TEXT NOT NULL,
    breed TEXT,
    age INTEGER,
    gender TEXT,
    vaccination_status TEXT,
    description TEXT,
    location TEXT,
    image_url TEXT,
    status TEXT DEFAULT 'available',
    approved INTEGER DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (owner_id) REFERENCES users(id)
  );

  CREATE TABLE IF NOT EXISTS adoption_requests (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    pet_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    message TEXT,
    status TEXT DEFAULT 'pending',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (pet_id) REFERENCES pets(id),
    FOREIGN KEY (user_id) REFERENCES users(id)
  );
`);

const app = express();
const PORT = 3000;
const JWT_SECRET = process.env.JWT_SECRET || "super-secret-key";

app.use(cors());
app.use(express.json());

// Auth Middleware
const authenticateToken = (req: any, res: any, next: any) => {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];

  if (!token) return res.sendStatus(401);

  jwt.verify(token, JWT_SECRET, (err: any, user: any) => {
    if (err) return res.sendStatus(403);
    req.user = user;
    next();
  });
};

// --- API Routes ---

// Auth
app.post("/api/auth/register", async (req, res) => {
  const { name, email, password, role } = req.body;
  try {
    const hashedPassword = await bcrypt.hash(password, 10);
    const stmt = db.prepare("INSERT INTO users (name, email, password, role) VALUES (?, ?, ?, ?)");
    const info = stmt.run(name, email, hashedPassword, role || 'user');
    res.status(201).json({ id: info.lastInsertRowid });
  } catch (error) {
    res.status(400).json({ error: "Email already exists" });
  }
});

app.post("/api/auth/login", async (req, res) => {
  const { email, password } = req.body;
  const user: any = db.prepare("SELECT * FROM users WHERE email = ?").get(email);
  if (!user) return res.status(400).json({ error: "User not found" });

  const validPassword = await bcrypt.compare(password, user.password);
  if (!validPassword) return res.status(400).json({ error: "Invalid password" });

  const token = jwt.sign({ id: user.id, email: user.email, role: user.role }, JWT_SECRET);
  res.json({ token, user: { id: user.id, name: user.name, email: user.email, role: user.role } });
});

// Pets
app.get("/api/pets", (req, res) => {
  const { type, breed, location, status } = req.query;
  let query = "SELECT * FROM pets WHERE approved = 1";
  const params: any[] = [];

  if (type) { query += " AND type = ?"; params.push(type); }
  if (breed) { query += " AND breed = ?"; params.push(breed); }
  if (location) { query += " AND location = ?"; params.push(location); }
  if (status) { query += " AND status = ?"; params.push(status); }

  const pets = db.prepare(query).all(...params);
  res.json(pets);
});

app.get("/api/pets/:id", (req, res) => {
  const pet = db.prepare("SELECT * FROM pets WHERE id = ?").get(req.params.id);
  if (!pet) return res.status(404).json({ error: "Pet not found" });
  res.json(pet);
});

app.post("/api/pets", authenticateToken, (req: any, res) => {
  const { name, type, breed, age, gender, vaccination_status, description, location, image_url } = req.body;
  const stmt = db.prepare(`
    INSERT INTO pets (owner_id, name, type, breed, age, gender, vaccination_status, description, location, image_url, approved)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  // Auto-approve if admin, otherwise pending
  const approved = req.user.role === 'admin' ? 1 : 0;
  const info = stmt.run(req.user.id, name, type, breed, age, gender, vaccination_status, description, location, image_url, approved);
  res.status(201).json({ id: info.lastInsertRowid });
});

// Adoption Requests
app.post("/api/adoption-requests", authenticateToken, (req: any, res) => {
  const { pet_id, message } = req.body;
  const stmt = db.prepare("INSERT INTO adoption_requests (pet_id, user_id, message) VALUES (?, ?, ?)");
  const info = stmt.run(pet_id, req.user.id, message);
  res.status(201).json({ id: info.lastInsertRowid });
});

app.get("/api/my-requests", authenticateToken, (req: any, res) => {
  const requests = db.prepare(`
    SELECT ar.*, p.name as pet_name, p.image_url 
    FROM adoption_requests ar
    JOIN pets p ON ar.pet_id = p.id
    WHERE ar.user_id = ?
  `).all(req.user.id);
  res.json(requests);
});

app.get("/api/received-requests", authenticateToken, (req: any, res) => {
  const requests = db.prepare(`
    SELECT ar.*, p.name as pet_name, u.name as requester_name, u.email as requester_email
    FROM adoption_requests ar
    JOIN pets p ON ar.pet_id = p.id
    JOIN users u ON ar.user_id = u.id
    WHERE p.owner_id = ?
  `).all(req.user.id);
  res.json(requests);
});

app.patch("/api/adoption-requests/:id", authenticateToken, (req: any, res) => {
  const { status } = req.body;
  const stmt = db.prepare("UPDATE adoption_requests SET status = ? WHERE id = ?");
  stmt.run(status, req.params.id);
  res.json({ success: true });
});

// Admin Routes
app.get("/api/admin/pending-pets", authenticateToken, (req: any, res) => {
  if (req.user.role !== 'admin') return res.sendStatus(403);
  const pets = db.prepare("SELECT * FROM pets WHERE approved = 0").all();
  res.json(pets);
});

app.patch("/api/admin/pets/:id/approve", authenticateToken, (req: any, res) => {
  if (req.user.role !== 'admin') return res.sendStatus(403);
  db.prepare("UPDATE pets SET approved = 1 WHERE id = ?").run(req.params.id);
  res.json({ success: true });
});

// Seed Database if empty
const seed = async () => {
  const userCount = db.prepare("SELECT COUNT(*) as count FROM users").get() as any;
  if (userCount.count === 0) {
    const hashedPassword = await bcrypt.hash("admin123", 10);
    db.prepare("INSERT INTO users (name, email, password, role) VALUES (?, ?, ?, ?)").run(
      "Admin User", "admin@pawadopt.com", hashedPassword, "admin"
    );
    
    const userPassword = await bcrypt.hash("user123", 10);
    db.prepare("INSERT INTO users (name, email, password, role) VALUES (?, ?, ?, ?)").run(
      "Demo User", "user@pawadopt.com", userPassword, "user"
    );

    // Seed some pets
    const pets = [
      ["Buddy", "dog", "Golden Retriever", 2, "male", "Up to date", "Very friendly and energetic dog.", "San Francisco, CA", "https://picsum.photos/seed/buddy/800/600"],
      ["Luna", "cat", "Siamese", 1, "female", "Up to date", "Quiet and affectionate companion.", "New York, NY", "https://picsum.photos/seed/luna/800/600"],
      ["Charlie", "dog", "Beagle", 4, "male", "Up to date", "Loves long walks and sniffing everything.", "Austin, TX", "https://picsum.photos/seed/charlie/800/600"],
      ["Milo", "cat", "Maine Coon", 3, "male", "Up to date", "A gentle giant with a big heart.", "Seattle, WA", "https://picsum.photos/seed/milo/800/600"]
    ];

    const petStmt = db.prepare(`
      INSERT INTO pets (owner_id, name, type, breed, age, gender, vaccination_status, description, location, image_url, approved)
      VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
    `);
    
    pets.forEach(pet => petStmt.run(...pet));
  }
};
seed();

// --- Vite Integration ---
async function startServer() {
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(path.resolve(__dirname, "dist")));
    app.get("*", (req, res) => {
      res.sendFile(path.resolve(__dirname, "dist", "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
