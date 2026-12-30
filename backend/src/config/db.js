import mongoose from 'mongoose';

let cachedPromise = null;

export async function connectDB() {
  if (mongoose.connection.readyState === 1) {
    return mongoose.connection;
  }
  if (!cachedPromise) {
    const uri = process.env.MONGODB_URI;
    if (!uri) {
      throw new Error('MONGODB_URI environment variable is required');
    }
    cachedPromise = mongoose.connect(uri, {
      dbName: process.env.MONGODB_DB_NAME || 'campusdrive',
    }).then((m) => {
      console.log('Connected to MongoDB Atlas');
      return m.connection;
    }).catch((err) => {
      cachedPromise = null;
      throw err;
    });
  }
  return cachedPromise;
}
