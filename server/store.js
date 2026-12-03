// WA Transport — storage layer.
// MongoDB (separate WA Transport database) when MONGODB_URI is set, otherwise
// an in-memory store. Both backends expose the same async methods, so the
// routes never care which one is active. Nothing fake is ever stored: rides
// exist only when a real customer books one.

const { DEFAULT_FARES } = require('./fares');

class MemoryStore {
  constructor() {
    this.fares = { ...DEFAULT_FARES };
    this.rides = new Map(); // id -> ride
    this.messages = new Map(); // rideId -> [{...}]
    this.otps = new Map(); // email -> { codeHash, expiresAt, attempts }
    this.sessions = new Map(); // token -> { email, role, expiresAt }
    this.counters = new Map(); // dayKey -> n (ride id sequence)
    this.driverApplications = new Map(); // id -> application (pending/approved/rejected)
  }

  async getFares() { return { ...this.fares }; }
  async setFares(fares) { this.fares = { ...fares }; return this.fares; }

  async nextRideSeq() {
    const key = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const n = (this.counters.get(key) || 0) + 1;
    this.counters.set(key, n);
    return { key, n };
  }

  async createRide(ride) { this.rides.set(ride.id, ride); return ride; }
  async getRide(id) { return this.rides.get(id) || null; }
  async updateRide(id, patch) {
    const ride = this.rides.get(id);
    if (!ride) return null;
    Object.assign(ride, patch, { updatedAt: new Date().toISOString() });
    return ride;
  }
  async listAvailable() {
    return [...this.rides.values()]
      .filter((r) => r.status === 'requested')
      .sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
  }
  async listMine(email) {
    return [...this.rides.values()]
      .filter((r) => r.riderEmail === email || r.driverEmail === email)
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  }

  async addMessage(rideId, msg) {
    const list = this.messages.get(rideId) || [];
    list.push(msg);
    this.messages.set(rideId, list);
    return msg;
  }
  async listMessages(rideId) { return [...(this.messages.get(rideId) || [])]; }

  async saveOtp(email, otp) { this.otps.set(email, otp); }
  async getOtp(email) { return this.otps.get(email) || null; }
  async deleteOtp(email) { this.otps.delete(email); }

  async saveSession(token, session) { this.sessions.set(token, session); }
  async getSession(token) { return this.sessions.get(token) || null; }
  async deleteSession(token) { this.sessions.delete(token); }

  // --- driver applications (approval-first onboarding) ---
  async nextDriverSeq() {
    const key = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const n = (this.counters.get(`driver-${key}`) || 0) + 1;
    this.counters.set(`driver-${key}`, n);
    return { key, n };
  }
  async createDriverApplication(app) { this.driverApplications.set(app.id, app); return app; }
  async getDriverApplication(id) { return this.driverApplications.get(id) || null; }
  async listDriverApplications(status) {
    const all = [...this.driverApplications.values()]
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    return status ? all.filter((a) => a.status === status) : all;
  }
  async getLatestDriverApplication(email) {
    const list = [...this.driverApplications.values()]
      .filter((a) => a.email === email)
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    return list[0] || null;
  }
  async getApprovedDriverApplication(email) {
    const list = [...this.driverApplications.values()]
      .filter((a) => a.email === email && a.status === 'approved')
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    return list[0] || null;
  }
  async updateDriverApplication(id, patch) {
    const app = this.driverApplications.get(id);
    if (!app) return null;
    Object.assign(app, patch, { updatedAt: new Date().toISOString() });
    return app;
  }
}

class MongoStore {
  constructor(db) {
    this.db = db;
    this.faresCol = db.collection('fares');
    this.ridesCol = db.collection('rides');
    this.messagesCol = db.collection('messages');
    this.otpsCol = db.collection('otps');
    this.sessionsCol = db.collection('sessions');
    this.countersCol = db.collection('counters');
    this.driverApplicationsCol = db.collection('driver_applications');
  }

  async getFares() {
    const doc = await this.faresCol.findOne({ _id: 'current' });
    return doc ? doc.rates : { ...DEFAULT_FARES };
  }
  async setFares(fares) {
    await this.faresCol.updateOne({ _id: 'current' }, { $set: { rates: fares, updatedAt: new Date() } }, { upsert: true });
    return fares;
  }

  async nextRideSeq() {
    const key = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const doc = await this.countersCol.findOneAndUpdate(
      { _id: `ride-${key}` },
      { $inc: { seq: 1 } },
      { upsert: true, returnDocument: 'after' },
    );
    return { key, n: doc.seq };
  }

  async createRide(ride) { await this.ridesCol.insertOne({ ...ride, _id: ride.id }); return ride; }
  async getRide(id) {
    const doc = await this.ridesCol.findOne({ _id: id });
    if (!doc) return null;
    delete doc._id;
    return doc;
  }
  async updateRide(id, patch) {
    const res = await this.ridesCol.findOneAndUpdate(
      { _id: id },
      { $set: { ...patch, updatedAt: new Date().toISOString() } },
      { returnDocument: 'after' },
    );
    if (!res) return null;
    delete res._id;
    return res;
  }
  async listAvailable() {
    const docs = await this.ridesCol.find({ status: 'requested' }).sort({ createdAt: 1 }).toArray();
    return docs.map((d) => { delete d._id; return d; });
  }
  async listMine(email) {
    const docs = await this.ridesCol
      .find({ $or: [{ riderEmail: email }, { driverEmail: email }] })
      .sort({ createdAt: -1 }).toArray();
    return docs.map((d) => { delete d._id; return d; });
  }

  async addMessage(rideId, msg) { await this.messagesCol.insertOne({ ...msg, rideId }); return msg; }
  async listMessages(rideId) {
    return this.messagesCol.find({ rideId }).sort({ createdAt: 1 }).toArray()
      .then((docs) => docs.map((d) => { delete d._id; delete d.rideId; return d; }));
  }

  async saveOtp(email, otp) {
    await this.otpsCol.updateOne({ _id: email }, { $set: otp }, { upsert: true });
  }
  async getOtp(email) { return this.otpsCol.findOne({ _id: email }); }
  async deleteOtp(email) { await this.otpsCol.deleteOne({ _id: email }); }

  async saveSession(token, session) {
    await this.sessionsCol.updateOne({ _id: token }, { $set: session }, { upsert: true });
  }
  async getSession(token) { return this.sessionsCol.findOne({ _id: token }); }
  async deleteSession(token) { await this.sessionsCol.deleteOne({ _id: token }); }

  // --- driver applications (approval-first onboarding) ---
  async nextDriverSeq() {
    const key = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const doc = await this.countersCol.findOneAndUpdate(
      { _id: `driver-${key}` },
      { $inc: { seq: 1 } },
      { upsert: true, returnDocument: 'after' },
    );
    return { key, n: doc.seq };
  }
  async createDriverApplication(app) {
    await this.driverApplicationsCol.insertOne({ ...app, _id: app.id });
    return app;
  }
  async getDriverApplication(id) {
    const doc = await this.driverApplicationsCol.findOne({ _id: id });
    if (!doc) return null;
    delete doc._id;
    return doc;
  }
  async listDriverApplications(status) {
    const query = status ? { status } : {};
    const docs = await this.driverApplicationsCol.find(query).sort({ createdAt: -1 }).toArray();
    return docs.map((d) => { delete d._id; return d; });
  }
  async getLatestDriverApplication(email) {
    const docs = await this.driverApplicationsCol.find({ email }).sort({ createdAt: -1 }).limit(1).toArray();
    if (!docs[0]) return null;
    delete docs[0]._id;
    return docs[0];
  }
  async getApprovedDriverApplication(email) {
    const doc = await this.driverApplicationsCol.findOne({ email, status: 'approved' }, { sort: { createdAt: -1 } });
    if (!doc) return null;
    delete doc._id;
    return doc;
  }
  async updateDriverApplication(id, patch) {
    const res = await this.driverApplicationsCol.findOneAndUpdate(
      { _id: id },
      { $set: { ...patch, updatedAt: new Date().toISOString() } },
      { returnDocument: 'after' },
    );
    if (!res) return null;
    delete res._id;
    return res;
  }
}

async function createStore() {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    console.log('[wa-transport] MONGODB_URI not set — using in-memory storage (rides reset on restart). Set MONGODB_URI in Render for permanent storage.');
    return { store: new MemoryStore(), kind: 'memory' };
  }
  const { MongoClient } = require('mongodb');
  const dbName = process.env.MONGODB_DB || 'wa-transport';
  // Fail fast (10s) instead of hanging ~30s when MongoDB is unreachable or
  // the credentials are wrong, so the exact error lands in the Render logs
  // and the service falls back to memory with a clear reason.
  const client = new MongoClient(uri, { serverSelectionTimeoutMS: 10000 });
  await client.connect();
  const db = client.db(dbName);
  // TTL cleanup for expired OTPs/sessions (best effort; harmless if it fails).
  await db.collection('otps').createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }).catch(() => {});
  await db.collection('sessions').createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }).catch(() => {});
  console.log(`[wa-transport] Connected to MongoDB database "${dbName}"`);
  return { store: new MongoStore(db), kind: 'mongodb' };
}

module.exports = { createStore };
