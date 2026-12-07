const request = require('supertest');
const app = require('../index');
const db = require('../db');

afterAll(async () => {
  await db.pool.end();
});

describe('CSE 417 Bug Tracking System SRS Verification', () => {
  let pmToken, devToken, projectId, bugId;

  test('T-1: Register and login users', async () => {
    const pm = await request(app).post('/api/auth/register').send({
      name: 'Fariha PM', email: `pm_${Date.now()}@test.com`, password: 'Password123!'
    });
    expect(pm.statusCode).toBe(201);
    pmToken = pm.body.token;

    const dev = await request(app).post('/api/auth/register').send({
      name: 'Maria Dev', email: `dev_${Date.now()}@test.com`, password: 'Password123!'
    });
    devToken = dev.body.token;
  });

  test('T-2, T-3 & T-4: Submit bug in Bangla and reject missing title', async () => {
    const proj = await request(app)
      .post('/api/auth/projects')
      .set('Authorization', `Bearer ${pmToken}`)
      .send({ name: 'CSE 417 Project' });
    projectId = proj.body.id;

    // T-3: Missing title must fail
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
        description: 'সঠিক পাসওয়ার্ড দিলেও এরর দেখাচ্ছে',
        steps_to_reproduce: '১. ইমেইল দিন ২. লগইন চাপুন',
        module: 'Auth',
        severity: 'Critical'
      });
    expect(valid.statusCode).toBe(201);
    expect(valid.body.project_bug_number).toBe(1);
    bugId = valid.body.id;
  });
});
