const request = require('supertest');
const app = require('../index');
const db = require('../db');

// ক্লাউড ডাটাবেসের (Neon) জন্য টাইমআউট ৩০ সেকেন্ড সেট করা হলো
jest.setTimeout(30000);

afterAll(async () => {
  await db.pool.end();
});

describe('CSE 417 Bug Tracking System SRS Verification', () => {
  let pmToken, devToken, projectId, bugId;

  test('T-1: Register and login users', async () => {
    const pm = await request(app).post('/api/auth/register').send({
      name: 'Fariha PM',
      email: `pm_${Date.now()}@test.com`,
      password: 'Password123!',
    });
    expect(pm.statusCode).toBe(201);
    pmToken = pm.body.token;

    const dev = await request(app).post('/api/auth/register').send({
      name: 'Rahim Dev',
      email: `dev_${Date.now()}@test.com`,
      password: 'Password123!',
    });
    expect(dev.statusCode).toBe(201);
    devToken = dev.body.token;

    const proj = await request(app)
      .post('/api/auth/projects')
      .set('Authorization', `Bearer ${pmToken}`)
      .send({ name: 'CSE 417 Bug Tracker' });
    expect(proj.statusCode).toBe(201);
    projectId = proj.body.id;
  });

  test('T-2, T-3 & T-4: Submit bug in Bangla and reject missing title', async () => {
    // T-3: Reject empty title
    const invalid = await request(app)
      .post(`/api/projects/${projectId}/bugs`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({ description: 'Missing title test' });
    expect(invalid.statusCode).toBe(400);

    // T-2 & T-4: Valid Bangla bug report
    const valid = await request(app)
      .post(`/api/projects/${projectId}/bugs`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({
        title: 'লগইন বাটন কাজ করছে না',
        description: 'পাসওয়ার্ড দিয়ে সাবমিট করলে পেজ লোড হয় না',
        severity: 'Critical',
        priority: 'High',
      });
    expect(valid.statusCode).toBe(201);
    bugId = valid.body.id;
  });
});