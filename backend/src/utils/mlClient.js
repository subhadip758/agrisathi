function normalizeBaseUrl(url) {
  return String(url || 'http://localhost:8000').replace(/\/$/, '');
}

function isHfSpaceUrl(baseUrl) {
  return /\.hf\.space$/i.test(normalizeBaseUrl(baseUrl)) || normalizeBaseUrl(baseUrl).includes('.hf.space');
}

async function callGradioApi(baseUrl, apiName, dataArray = [], timeoutMs = 45000) {
  const base = normalizeBaseUrl(baseUrl);
  const initResp = await fetch(`${base}/gradio_api/call/${apiName}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ data: dataArray }),
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!initResp.ok) {
    const errTxt = await initResp.text().catch(() => '');
    throw new Error(`Gradio call ${apiName} failed (${initResp.status}): ${errTxt.slice(0, 200)}`);
  }
  const { event_id: eventId } = await initResp.json();
  if (!eventId) {
    throw new Error(`Gradio call ${apiName} did not return event_id`);
  }

  const sseResp = await fetch(`${base}/gradio_api/call/${apiName}/${eventId}`, {
    method: 'GET',
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!sseResp.ok) {
    throw new Error(`Gradio stream ${apiName} failed (${sseResp.status})`);
  }
  const sseText = await sseResp.text();
  const lines = sseText.split(/\r?\n/);
  let currentEvent = '';
  for (const line of lines) {
    if (line.startsWith('event:')) {
      currentEvent = line.slice(6).trim();
    } else if (line.startsWith('data:')) {
      const payload = line.slice(5).trim();
      if (currentEvent === 'error') {
        throw new Error(`ML inference error: ${payload}`);
      }
      if (currentEvent === 'complete') {
        const arr = JSON.parse(payload);
        const first = Array.isArray(arr) ? arr[0] : arr;
        return typeof first === 'string' ? JSON.parse(first) : first;
      }
    }
  }
  throw new Error(`Gradio stream ${apiName} ended without complete event`);
}

async function mlHealth(baseUrl) {
  if (isHfSpaceUrl(baseUrl)) {
    return callGradioApi(baseUrl, 'health', [], 25000);
  }
  const resp = await fetch(`${normalizeBaseUrl(baseUrl)}/health`, { signal: AbortSignal.timeout(15000) });
  const data = await resp.json();
  if (!resp.ok) throw new Error(data.detail || 'ML health failed');
  return data;
}

async function mlKbCrops(baseUrl, lang = 'en') {
  if (isHfSpaceUrl(baseUrl)) {
    return callGradioApi(baseUrl, 'kb_crops', [lang || 'en'], 25000);
  }
  const resp = await fetch(`${normalizeBaseUrl(baseUrl)}/api/v1/kb/crops?lang=${encodeURIComponent(lang || 'en')}`);
  return resp.json();
}

async function mlKbDiseases(baseUrl, cropSlug, lang = 'en', state = '') {
  if (isHfSpaceUrl(baseUrl)) {
    return callGradioApi(baseUrl, 'kb_diseases', [cropSlug || '', lang || 'en', state || ''], 25000);
  }
  const qs = new URLSearchParams({ lang: lang || 'en', ...(state ? { state } : {}) }).toString();
  const resp = await fetch(`${normalizeBaseUrl(baseUrl)}/api/v1/kb/diseases/${encodeURIComponent(cropSlug)}?${qs}`);
  return resp.json();
}

async function mlDiagnoseSingle(baseUrl, { file, lang = 'en', contextJson = '' }) {
  if (isHfSpaceUrl(baseUrl)) {
    const b64 = file.buffer.toString('base64');
    return callGradioApi(baseUrl, 'diagnose', [b64, lang || 'en', contextJson || ''], 45000);
  }
  const form = new FormData();
  form.append('image', new Blob([file.buffer], { type: file.mimetype || 'image/jpeg' }), file.originalname || 'plant.jpg');
  form.append('lang', lang || 'en');
  if (contextJson) form.append('context_json', contextJson);
  const resp = await fetch(`${normalizeBaseUrl(baseUrl)}/api/v1/diagnose`, {
    method: 'POST',
    body: form,
    signal: AbortSignal.timeout(30000),
  });
  const data = await resp.json();
  if (!resp.ok) {
    const err = new Error(data.detail || data.message || 'ML service error');
    err.status = resp.status;
    throw err;
  }
  return data;
}

async function mlDiagnoseMultiView(baseUrl, { closeup, wholePlant, leafUnderside, lang = 'en', contextJson = '' }) {
  if (isHfSpaceUrl(baseUrl)) {
    const c64 = closeup.buffer.toString('base64');
    const w64 = wholePlant?.buffer ? wholePlant.buffer.toString('base64') : '';
    const u64 = leafUnderside?.buffer ? leafUnderside.buffer.toString('base64') : '';
    return callGradioApi(baseUrl, 'diagnose_multi_view', [c64, w64, u64, lang || 'en', contextJson || ''], 45000);
  }
  const form = new FormData();
  form.append('closeup_leaf', new Blob([closeup.buffer], { type: closeup.mimetype || 'image/jpeg' }), closeup.originalname || 'closeup.jpg');
  if (wholePlant?.buffer) form.append('whole_plant', new Blob([wholePlant.buffer], { type: wholePlant.mimetype || 'image/jpeg' }), wholePlant.originalname || 'whole.jpg');
  if (leafUnderside?.buffer) form.append('leaf_underside', new Blob([leafUnderside.buffer], { type: leafUnderside.mimetype || 'image/jpeg' }), leafUnderside.originalname || 'underside.jpg');
  form.append('lang', lang || 'en');
  if (contextJson) form.append('context_json', contextJson);
  const resp = await fetch(`${normalizeBaseUrl(baseUrl)}/api/v1/diagnose/multi-view`, {
    method: 'POST',
    body: form,
    signal: AbortSignal.timeout(30000),
  });
  const data = await resp.json();
  if (!resp.ok) {
    const err = new Error(data.detail || data.message || 'ML service error');
    err.status = resp.status;
    throw err;
  }
  return data;
}

async function mlCompareFollowup(baseUrl, { baseline, followup, daysElapsed = '', treatmentApplied = '', lang = 'en' }) {
  if (isHfSpaceUrl(baseUrl)) {
    return callGradioApi(
      baseUrl,
      'followup_compare',
      [baseline.buffer.toString('base64'), followup.buffer.toString('base64'), String(daysElapsed || ''), String(treatmentApplied || ''), lang || 'en'],
      45000
    );
  }
  const form = new FormData();
  form.append('baseline_image', new Blob([baseline.buffer], { type: baseline.mimetype || 'image/jpeg' }), 'baseline.jpg');
  form.append('followup_image', new Blob([followup.buffer], { type: followup.mimetype || 'image/jpeg' }), 'followup.jpg');
  if (daysElapsed) form.append('days_elapsed', String(daysElapsed));
  if (treatmentApplied) form.append('treatment_applied', String(treatmentApplied));
  form.append('lang', lang || 'en');
  const resp = await fetch(`${normalizeBaseUrl(baseUrl)}/api/v1/followup/compare`, {
    method: 'POST',
    body: form,
    signal: AbortSignal.timeout(30000),
  });
  const data = await resp.json();
  if (!resp.ok) throw new Error(data.detail || 'Followup compare failed');
  return data;
}

async function mlPushApprovedSample(baseUrl, { sampleId, cropSlug, diseaseSlug, cropLabel, diseaseLabel, imageSha256, split = 'train', imageBuffer, imageMimeType }) {
  if (isHfSpaceUrl(baseUrl)) {
    const b64 = imageBuffer && Buffer.isBuffer(imageBuffer) ? imageBuffer.toString('base64') : '';
    return callGradioApi(
      baseUrl,
      'approved_sample',
      [sampleId, cropSlug, diseaseSlug, cropLabel || cropSlug, diseaseLabel || diseaseSlug, imageSha256, split || 'train', b64],
      25000
    );
  }
  const form = new FormData();
  form.append('sample_id', sampleId);
  form.append('crop_slug', cropSlug);
  form.append('disease_slug', diseaseSlug);
  form.append('crop_label', cropLabel || cropSlug);
  form.append('disease_label', diseaseLabel || diseaseSlug);
  form.append('image_sha256', imageSha256);
  form.append('split', split || 'train');
  if (imageBuffer && Buffer.isBuffer(imageBuffer)) {
    form.append('image', new Blob([imageBuffer], { type: imageMimeType || 'image/jpeg' }), `${imageSha256}.jpg`);
  }
  const resp = await fetch(`${normalizeBaseUrl(baseUrl)}/api/v1/learning/approved-sample`, {
    method: 'POST',
    body: form,
    signal: AbortSignal.timeout(10000),
  });
  return resp.json();
}

module.exports = {
  isHfSpaceUrl,
  mlHealth,
  mlKbCrops,
  mlKbDiseases,
  mlDiagnoseSingle,
  mlDiagnoseMultiView,
  mlCompareFollowup,
  mlPushApprovedSample,
};
