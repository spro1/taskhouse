// Last resort when nobody can sign in as an admin and there is no mail: whoever runs the server sets a temporary
// password from the command line (scripts/reset-password.sh). Same effect as Admin → People → temporary password.
import { randomBytes } from 'node:crypto'
import { openDb } from './db.ts'
import { hashPassword } from './auth.ts'

const email = process.argv[2]?.toLowerCase()
if (!email || !process.env.DATABASE_URL) {
  console.error('usage: node server/reset-password.ts <email>   (DATABASE_URL must be set)')
  process.exit(1)
}
const db = await openDb(process.env.DATABASE_URL)
// Easy to read out loud: no 0/O, 1/l/I.
const abc = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const password = [...randomBytes(12)].map((x) => abc[x % abc.length]).join('')
const id = (await db.query('UPDATE users SET password_hash = $2, must_change_password = true WHERE email = $1 AND disabled_at IS NULL RETURNING id',
  [email, hashPassword(password)])).rows[0]?.id
if (id) {
  await db.query('DELETE FROM sessions WHERE user_id = $1', [id])
  await db.query(`INSERT INTO audit_log (actor_id, action, target, ok, detail) VALUES (NULL, 'user.temp_password', $1, true, '{"via":"cli"}')`, [String(id)])
  console.log(`Temporary password for ${email}: ${password}\nSign in with it; you will be asked to choose a new one.`)
} else console.error(`No active account with the email ${email}.`)
await db.end()
process.exit(id ? 0 : 1)
