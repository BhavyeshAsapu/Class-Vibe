import mongoose from 'mongoose';
import bcrypt from 'bcrypt';
import dotenv from 'dotenv';
import path from 'path';

// Load environment variables
dotenv.config({ path: path.join(__dirname, '../../.env') });

const MONGODB_URI = process.env.MONGODB_URI;
const ADMIN_EMAIL = process.env.INITIAL_ADMIN_EMAIL || 'superadmin@classvibe.app';
const ADMIN_PASSWORD = process.env.INITIAL_ADMIN_PASSWORD || 'SuperAdmin@123!';

async function clearUserData() {
  if (!MONGODB_URI) {
    console.error('❌ MONGODB_URI is not set in environment.');
    process.exit(1);
  }

  console.log('🔄 Connecting to MongoDB...');
  await mongoose.connect(MONGODB_URI);
  console.log('✅ Connected to MongoDB.');

  const db = mongoose.connection;

  // 1. Delete student users
  const deleteStudentsResult = await db.collection('users').deleteMany({ role: 'STUDENT' });
  console.log(`🗑️  Deleted ${deleteStudentsResult.deletedCount} student users.`);

  // 2. Delete all sessions
  const deleteSessionsResult = await db.collection('sessions').deleteMany({});
  console.log(`🗑️  Deleted ${deleteSessionsResult.deletedCount} active sessions.`);

  // 3. Delete student timetables
  const deleteTimetablesResult = await db.collection('studenttimetables').deleteMany({});
  console.log(`🗑️  Deleted ${deleteTimetablesResult.deletedCount} student timetables.`);

  // 4. Delete direct chats & messages
  const deleteDirectChatsResult = await db.collection('directchats').deleteMany({});
  const deleteDirectMsgsResult = await db.collection('directchatmessages').deleteMany({});
  console.log(`🗑️  Deleted ${deleteDirectChatsResult.deletedCount} direct chats and ${deleteDirectMsgsResult.deletedCount} direct messages.`);

  // 5. Delete class groups & group messages
  const deleteClassGroupsResult = await db.collection('classgroups').deleteMany({});
  const deleteClassGroupMsgsResult = await db.collection('classgroupmessages').deleteMany({});
  const deleteClassGroupReadsResult = await db.collection('classgroupreads').deleteMany({});
  console.log(`🗑️  Deleted ${deleteClassGroupsResult.deletedCount} class groups, ${deleteClassGroupMsgsResult.deletedCount} group messages, and ${deleteClassGroupReadsResult.deletedCount} read records.`);

  // 6. Delete academic help requests
  const deleteHelpRequestsResult = await db.collection('academichelprequests').deleteMany({});
  console.log(`🗑️  Deleted ${deleteHelpRequestsResult.deletedCount} academic help requests.`);

  // 7. Delete notifications
  const deleteNotifsResult = await db.collection('notifications').deleteMany({});
  const deleteAdminNotifsResult = await db.collection('adminnotificationlogs').deleteMany({});
  console.log(`🗑️  Deleted ${deleteNotifsResult.deletedCount} notifications and ${deleteAdminNotifsResult.deletedCount} admin notification logs.`);

  // 8. Ensure Super Admin account exists and is active with verified email
  let admin = await db.collection('users').findOne({ email: ADMIN_EMAIL.toLowerCase() });
  const hashedPassword = await bcrypt.hash(ADMIN_PASSWORD, 12);

  if (!admin) {
    const newAdmin = {
      fullName: 'ClassVibe Super Admin',
      email: ADMIN_EMAIL.toLowerCase(),
      password: hashedPassword,
      role: 'ADMIN',
      accountStatus: 'ACTIVE',
      emailVerified: true,
      hasSpaceAccess: true,
      mustChangePassword: false,
      failedLoginAttempts: 0,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    await db.collection('users').insertOne(newAdmin);
    console.log(`👑 Created fresh Super Admin account: ${ADMIN_EMAIL}`);
  } else {
    await db.collection('users').updateOne(
      { _id: admin._id },
      {
        $set: {
          password: hashedPassword,
          accountStatus: 'ACTIVE',
          emailVerified: true,
          hasSpaceAccess: true,
          mustChangePassword: false,
          failedLoginAttempts: 0,
        },
        $unset: {
          lockedUntil: '',
        },
      }
    );
    console.log(`👑 Updated and unlocked Super Admin account: ${ADMIN_EMAIL}`);
  }

  // 9. Clean up uploads directory if present
  try {
    const fs = await import('fs');
    const uploadsDir = path.join(process.cwd(), 'uploads', 'avatars');
    if (fs.existsSync(uploadsDir)) {
      const files = fs.readdirSync(uploadsDir);
      for (const file of files) {
        if (file !== '.gitkeep') {
          fs.unlinkSync(path.join(uploadsDir, file));
        }
      }
      console.log(`🧹 Cleaned up ${files.length} uploaded avatar files.`);
    }
  } catch (err) {
    console.warn('Note: Could not clean uploads folder:', err);
  }

  await mongoose.disconnect();
  console.log('\n✨ All user data successfully cleared! Ready for fresh user creation and testing.');
}

clearUserData()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('❌ Error clearing user data:', err);
    process.exit(1);
  });
