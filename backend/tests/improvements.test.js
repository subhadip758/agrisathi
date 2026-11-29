const request = require('supertest');
const app = require('../src/server');

describe('AgriSathi Security, Auth, Admin & Feedback APIs', () => {
  it('rejects weak password on /api/v1/auth/register', async () => {
    const res = await request(app)
      .post('/api/v1/auth/register')
      .send({ name: 'Test Farmer', email: 'farmer@example.com', password: 'weak' });
    expect(res.statusCode).toBe(400);
    expect(res.body.success).toBe(false);
  });

  it('rejects invalid OTP format on /api/v1/auth/verify-registration-otp', async () => {
    const res = await request(app)
      .post('/api/v1/auth/verify-registration-otp')
      .send({ email: 'farmer@example.com', otp: '12' });
    expect(res.statusCode).toBe(400);
    expect(res.body.success).toBe(false);
  });

  it('blocks unauthenticated access to /api/v1/admin/stats with 401', async () => {
    const res = await request(app).get('/api/v1/admin/stats');
    expect(res.statusCode).toBe(401);
    expect(res.body.success).toBe(false);
  });

  it('blocks unauthenticated access to /api/v1/admin/users with 401', async () => {
    const res = await request(app).get('/api/v1/admin/users');
    expect(res.statusCode).toBe(401);
  });

  it('returns public platform config on /api/v1/admin/public-config', async () => {
    const res = await request(app).get('/api/v1/admin/public-config');
    expect(res.statusCode).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.config).toHaveProperty('features');
    expect(res.body.config).toHaveProperty('announcement');
    expect(res.body.config).toHaveProperty('maintenanceMode');
  });

  it('enforces mandatory profile fields on PUT /api/v1/auth/profile', async () => {
    const res = await request(app)
      .put('/api/v1/auth/profile')
      .send({ name: 'Farmer Only' });
    expect(res.statusCode).toBe(400);
    expect(res.body.success).toBe(false);
  });

  it('rejects invalid rating on POST /api/v1/feedback/dashboard', async () => {
    const res = await request(app)
      .post('/api/v1/feedback/dashboard')
      .send({ rating: 9, message: 'Bad rating' });
    expect(res.statusCode).toBe(400);
    expect(res.body.success).toBe(false);
  });
});
