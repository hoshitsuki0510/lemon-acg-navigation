import 'dotenv/config';
import { apiError } from './http.js';
import express from 'express';
import cors from 'cors';
import path from 'path';
import os from 'os';
import { fileURLToPath } from 'url';
import authRoutes from './routes/auth.js';
import siteRoutes from './routes/sites.js';
import topicRoutes from './routes/topics.js';
import userRoutes from './routes/users.js';

if (!process.env.JWT_SECRET?.trim()) throw new Error('必须配置 JWT_SECRET');

const app = express();
app.use(cors());
app.use(express.json());

app.get('/api/health', (_req, res) => res.json({ ok: true }));
app.use('/api/auth', authRoutes);
app.use('/api/sites', siteRoutes);
app.use('/api/topics', topicRoutes);
app.use('/api/users', userRoutes);

// 静态托管前端
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const frontendDir = path.resolve(__dirname, '../../frontend');
app.use('/', express.static(frontendDir));
app.use('/api', apiError);

const port = Number(process.env.PORT || 5173);
const host = process.env.HOST || '0.0.0.0';

function getLanIPs() {
  const interfaces = os.networkInterfaces();
  const ips = [];
  for (const iface of Object.values(interfaces)) {
    if (!iface) continue;
    for (const info of iface) {
      if (info.family === 'IPv4' && !info.internal) {
        ips.push(info.address);
      }
    }
  }
  return ips;
}

app.listen(port, host, () => {
  // eslint-disable-next-line no-console
  console.log(`Server running at http://localhost:${port}`);
  const lanIPs = getLanIPs();
  if (lanIPs.length) {
    lanIPs.forEach((ip) => console.log(`LAN access: http://${ip}:${port}`));
  }
});


