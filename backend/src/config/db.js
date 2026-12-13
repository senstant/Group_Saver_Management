const mongoose = require('mongoose');
const env = require('./env');

if (!global._mongooseCache) {
  global._mongooseCache = { conn: null, promise: null };
}

const connectDB = async () => {
  if (!env.MONGODB_URI) {
    throw new Error('MONGODB_URI is not configured in environment variables.');
  }

  if (global._mongooseCache.conn && mongoose.connection.readyState === 1) {
    return global._mongooseCache.conn;
  }

  if (!global._mongooseCache.promise) {
    mongoose.set('strictQuery', true);
    global._mongooseCache.promise = mongoose
      .connect(env.MONGODB_URI, {
        maxPoolSize: 10,
        serverSelectionTimeoutMS: 10000,
        socketTimeoutMS: 45000,
      })
      .then((conn) => {
        console.log(`MongoDB connected: ${conn.connection.host}/${conn.connection.name}`);
        return conn;
      })
      .catch((err) => {
        global._mongooseCache.promise = null;
        throw err;
      });
  }

  global._mongooseCache.conn = await global._mongooseCache.promise;
  return global._mongooseCache.conn;
};

module.exports = connectDB;
