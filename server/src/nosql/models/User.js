// MongoDB User Schema Model (NoSQL Mongoose)
import mongoose from 'mongoose';

const userSchema = new mongoose.Schema({
  name: { type: String, required: true },
  email: { type: String, required: true },
  createdAt: { type: Date, default: Date.now }
});

// Explicit indexes for fast unique email lookup and chronological sorting
userSchema.index({ email: 1 }, { name: 'idx_users_email_unique', unique: true });
userSchema.index({ createdAt: -1 }, { name: 'idx_users_created_desc' });

export default mongoose.models.User || mongoose.model('User', userSchema);
