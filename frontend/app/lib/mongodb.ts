import { MongoClient } from "mongodb";

declare global {
  // eslint-disable-next-line no-var
  var _mongoClientPromise: Promise<MongoClient> | undefined;
}

/**
 * Lazily connect to MongoDB. Connecting on first use (instead of at import time)
 * lets `next build` run without database credentials (e.g. on Vercel build machines).
 * The promise is cached globally so hot reloads and requests share one pool.
 */
export function getMongoClient(): Promise<MongoClient> {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    return Promise.reject(new Error("MONGODB_URI is not configured"));
  }
  if (!global._mongoClientPromise) {
    global._mongoClientPromise = new MongoClient(uri).connect().catch((err) => {
      global._mongoClientPromise = undefined; // allow a retry on the next request
      throw err;
    });
  }
  return global._mongoClientPromise;
}

export async function usersCollection() {
  const client = await getMongoClient();
  return client.db(process.env.MONGODB_DB || "nanoscan").collection("users");
}
