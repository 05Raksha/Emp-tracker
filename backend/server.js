const express = require('express');
const path = require('path');
const Database = require('better-sqlite3');
const http = require('http');
const cors = require('cors');
const bodyParser = require('body-parser');

const app = express();
app.use(cors());
app.use(bodyParser.json());
app.use(express.static(path.join(__dirname, 'public')));

const server = http.createServer(app);
const io = require('socket.io')(server, { cors: { origin: '*' } });

const dbFile = path.join(__dirname, 'db', 'emptrack.sqlite3');
const db = new Database(dbFile);

db.exec(`
CREATE TABLE IF NOT EXISTS employees (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  department TEXT,
  role TEXT,
  joiningDate TEXT,
  performance TEXT,
  rating REAL,
  lat REAL,
  lng REAL,
  lastSeen TEXT
);
`);

const count = db.prepare('SELECT COUNT(*) as c FROM employees').get().c;
if (count === 0) {
  const insert = db.prepare('INSERT INTO employees (name,department,role,joiningDate,performance,rating,lat,lng,lastSeen) VALUES (?,?,?,?,?,?,?,?,?)');
  const seed = [
    ["Aarav Patel","Engineering","Frontend Developer","2022-04-12","Excellent",4.8,28.6139,77.2090,new Date().toISOString()],
    ["Neha Sharma","HR","HR Manager","2021-10-03","Good",4.1,28.7041,77.1025,new Date().toISOString()],
    ["Karan Singh","Marketing","Brand Strategist","2023-01-18","Average",3.4,28.5355,77.3910,new Date().toISOString()],
    ["Priya Kapoor","Engineering","Backend Developer","2020-06-25","Excellent",4.9,28.4595,77.0266,new Date().toISOString()],
    ["Rohit Verma","Sales","Sales Executive","2022-09-05","Good",4.2,28.7041,77.1651,new Date().toISOString()],
    ["Sana Khan","Design","UI/UX Designer","2021-12-14","Excellent",4.7,28.6467,77.2195,new Date().toISOString()]
  ];
  const insertMany = db.transaction((rows) => { for (const r of rows) insert.run(...r); });
  insertMany(seed);
  console.log('Seeded DB.');
}

// REST APIs
app.get('/api/employees', (req, res) => {
  const rows = db.prepare('SELECT * FROM employees ORDER BY id DESC').all();
  res.json(rows);
});

app.get('/api/employees/:id', (req, res) => {
  const row = db.prepare('SELECT * FROM employees WHERE id=?').get(req.params.id);
  if (!row) return res.status(404).json({ error: 'Not found' });
  res.json(row);
});

app.post('/api/employees', (req, res) => {
  const { name, department, role, joiningDate, performance, rating, lat, lng } = req.body;
  if(!name || !department) return res.status(400).json({ error: 'Name and department required' });
  const info = db.prepare('INSERT INTO employees (name,department,role,joiningDate,performance,rating,lat,lng,lastSeen) VALUES (?,?,?,?,?,?,?,?,?)')
    .run(name, department, role||'', joiningDate||'', performance||'Good', rating||4.0, lat||28.6139, lng||77.2090, new Date().toISOString());
  const emp = db.prepare('SELECT * FROM employees WHERE id=?').get(info.lastInsertRowid);
  io.emit('employee_added', emp);
  res.status(201).json(emp);
});

app.put('/api/employees/:id', (req, res) => {
  const id = req.params.id;
  const { name, department, role, performance, rating } = req.body;
  db.prepare('UPDATE employees SET name=?,department=?,role=?,performance=?,rating=? WHERE id=?')
    .run(name, department, role, performance, rating, id);
  const emp = db.prepare('SELECT * FROM employees WHERE id=?').get(id);
  io.emit('employee_updated', emp);
  res.json(emp);
});

app.post('/api/employees/:id/location', (req, res) => {
  const id = req.params.id;
  const { lat, lng } = req.body;
  db.prepare('UPDATE employees SET lat=?,lng=?,lastSeen=? WHERE id=?').run(lat, lng, new Date().toISOString(), id);
  const emp = db.prepare('SELECT * FROM employees WHERE id=?').get(id);
  io.emit('location_update', emp);
  res.json({ ok: true, emp });
});

app.delete('/api/employees/:id', (req, res) => {
  const id = req.params.id;
  db.prepare('DELETE FROM employees WHERE id=?').run(id);
  io.emit('employee_deleted', { id: Number(id) });
  res.json({ ok: true });
});

// serve frontend static if placed in backend/public
app.get('/', (req, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));

// simulate movement
setInterval(() => {
  const emps = db.prepare('SELECT * FROM employees').all();
  for (const e of emps) {
    const dlat = (Math.random() - 0.5) * 0.01;
    const dlng = (Math.random() - 0.5) * 0.01;
    const newLat = e.lat + dlat;
    const newLng = e.lng + dlng;
    db.prepare('UPDATE employees SET lat=?,lng=?,lastSeen=? WHERE id=?').run(newLat, newLng, new Date().toISOString(), e.id);
    const updated = db.prepare('SELECT * FROM employees WHERE id=?').get(e.id);
    io.emit('location_update', updated);
  }
}, 8000);

io.on('connection', (socket) => {
  console.log('socket connected', socket.id);
  socket.on('disconnect', () => console.log('socket disconnected', socket.id));
});

const PORT = process.env.PORT || 4000;
server.listen(PORT, () => console.log('Server listening on', PORT));
