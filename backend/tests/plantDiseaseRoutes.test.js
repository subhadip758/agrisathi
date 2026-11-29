const controller = require('../src/controllers/plantDiseaseController');

function mockRes() {
  const res = { statusCode: 200, body: null };
  res.status = (code) => { res.statusCode = code; return res; };
  res.json = (data) => { res.body = data; return res; };
  return res;
}

describe('PlantGuard AI Backend Controller Tests', () => {
  test('Rejects single diagnose request without image file', async () => {
    const req = { file: null, body: {} };
    const res = mockRes();
    await controller.diagnoseSingle(req, res, jest.fn());
    expect(res.statusCode).toBe(400);
    expect(res.body.message).toMatch(/Image file is required/i);
  });

  test('Rejects multi-view diagnose request without closeup_leaf file', async () => {
    const req = { files: {}, body: {} };
    const res = mockRes();
    await controller.diagnoseMultiView(req, res);
    expect(res.statusCode).toBe(400);
    expect(res.body.message).toMatch(/closeup_leaf image is required/i);
  });

  test('Rejects follow-up compare request when images are missing', async () => {
    const req = { files: {}, body: {} };
    const res = mockRes();
    await controller.compareFollowup(req, res);
    expect(res.statusCode).toBe(400);
    expect(res.body.message).toMatch(/baseline_image and followup_image are required/i);
  });

  test('Returns diagnostic history array from getHistory', () => {
    const req = {};
    const res = mockRes();
    controller.getHistory(req, res);
    expect(res.statusCode).toBe(200);
    expect(Array.isArray(res.body.history)).toBe(true);
  });
});
