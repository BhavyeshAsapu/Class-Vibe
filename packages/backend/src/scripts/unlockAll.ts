import mongoose from 'mongoose';
import dotenv from 'dotenv';
dotenv.config();

async function run() {
  await mongoose.connect(process.env.MONGODB_URI!);
  const result = await mongoose.connection.collection('users').updateMany(
    { $or: [{ lockedUntil: { $exists: true } }, { failedLoginAttempts: { $gt: 0 } }] },
    { $unset: { lockedUntil: '' }, $set: { failedLoginAttempts: 0 } }
  );
  console.log(`Unlocked ${result.modifiedCount} accounts`);
  await mongoose.disconnect();
}
run().catch(console.error);
