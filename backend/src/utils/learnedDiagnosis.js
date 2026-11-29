const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const PlantImage = require('../models/PlantImage');
const ApprovedDatasetSample = require('../models/ApprovedDatasetSample');
const DiseaseFeedback = require('../models/DiseaseFeedback');

const ML_BASE_URL = process.env.ML_SERVICE_URL || 'http://127.0.0.1:8001';
const DATASET_DIR = path.join(__dirname, '../../data/approved_dataset');

function normalizeSlug(raw, fallback = 'unknown') {
  const cleaned = String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return cleaned || fallback;
}

function computeSha256(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

async function saveUploadedPlantImage({ buffer, mimeType, originalName, requestId, userId, source = 'chatbot' }) {
  if (!buffer || !Buffer.isBuffer(buffer) || mongoose.connection.readyState !== 1) return null;
  // Cap stored binary to 4MB to keep MongoDB healthy
  if (buffer.length > 4 * 1024 * 1024) return null;
  const imageSha256 = computeSha256(buffer);
  try {
    await PlantImage.findOneAndUpdate(
      { imageSha256 },
      {
        $setOnInsert: {
          imageSha256,
          mimeType: mimeType || 'image/jpeg',
          originalName: originalName || 'plant_leaf.jpg',
          sizeBytes: buffer.length,
          imageData: buffer,
          source,
        },
        $set: {
          ...(requestId ? { requestId } : {}),
          ...(userId ? { user: userId } : {}),
        },
      },
      { upsert: true, new: true }
    );
    return imageSha256;
  } catch (err) {
    console.warn('PlantImage store skipped:', err.message);
    return imageSha256;
  }
}

function writeSampleToLocalDataset(sample, imageBuffer) {
  try {
    const splitDir = path.join(DATASET_DIR, sample.split, sample.cropSlug, sample.diseaseSlug);
    fs.mkdirSync(splitDir, { recursive: true });
    if (imageBuffer && Buffer.isBuffer(imageBuffer)) {
      const ext = (sample.imageMimeType || '').includes('png') ? 'png' : 'jpg';
      const imgFile = path.join(splitDir, `${sample.imageSha256}.${ext}`);
      fs.writeFileSync(imgFile, imageBuffer);
    }
    const manifestPath = path.join(DATASET_DIR, 'manifest.jsonl');
    const row = {
      sample_id: sample.sampleId,
      split: sample.split,
      crop_slug: sample.cropSlug,
      disease_slug: sample.diseaseSlug,
      crop_label: sample.cropLabel,
      disease_label: sample.diseaseLabel,
      class_label: sample.classLabel,
      relative_path: sample.relativePath,
      image_sha256: sample.imageSha256,
      has_image: sample.hasImage,
      reviewed_at: sample.reviewedAt,
    };
    fs.appendFileSync(manifestPath, `${JSON.stringify(row)}\n`, 'utf8');
  } catch (err) {
    console.warn('Local dataset write skipped:', err.message);
  }
}

async function pushSampleToMlService(sample, imageBuffer) {
  try {
    const form = new FormData();
    form.append('sample_id', sample.sampleId);
    form.append('crop_slug', sample.cropSlug);
    form.append('disease_slug', sample.diseaseSlug);
    form.append('crop_label', sample.cropLabel || sample.cropSlug);
    form.append('disease_label', sample.diseaseLabel || sample.diseaseSlug);
    form.append('image_sha256', sample.imageSha256);
    form.append('split', sample.split || 'train');
    if (imageBuffer && Buffer.isBuffer(imageBuffer)) {
      const blob = new Blob([imageBuffer], { type: sample.imageMimeType || 'image/jpeg' });
      form.append('image', blob, `${sample.imageSha256}.jpg`);
    }
    const resp = await fetch(`${ML_BASE_URL}/api/v1/learning/approved-sample`, {
      method: 'POST',
      body: form,
      signal: AbortSignal.timeout(10000),
    });
    if (!resp.ok) {
      return { ok: false, status: resp.status };
    }
    const data = await resp.json();
    return { ok: true, data };
  } catch (err) {
    console.warn('ML service sync warning:', err.message);
    return { ok: false, error: err.message };
  }
}

async function commitApprovedFeedbackToDataset({ feedback, cropSlug, diseaseSlug, reviewedBy }) {
  if (mongoose.connection.readyState !== 1 || !feedback) return null;

  const rawCrop = String(cropSlug || feedback.suggestedCrop || feedback.predictedCrop || 'plant').trim();
  const rawDisease = String(diseaseSlug || feedback.suggestedDisease || feedback.predictedDisease || 'verified_condition').trim();
  const normCrop = normalizeSlug(rawCrop, 'plant');
  const normDisease = normalizeSlug(rawDisease, 'verified_condition');
  const classLabel = `${normCrop}__${normDisease}`;

  // Look up the uploaded photo by imageSha256 or requestId
  let plantImg = null;
  if (feedback.imageSha256) {
    plantImg = await PlantImage.findOne({ imageSha256: feedback.imageSha256 }).lean();
  }
  if (!plantImg && feedback.requestId) {
    plantImg = await PlantImage.findOne({ requestId: feedback.requestId }).lean();
  }

  const sha = feedback.imageSha256 || plantImg?.imageSha256 || computeSha256(Buffer.from(String(feedback._id)));
  const ext = (plantImg?.mimeType || '').includes('png') ? 'png' : 'jpg';
  const totalCount = await ApprovedDatasetSample.countDocuments();
  const split = (totalCount + 1) % 5 === 0 ? 'val' : 'train';
  const relativePath = `approved_dataset/${split}/${normCrop}/${normDisease}/${sha}.${ext}`;
  const sampleId = `DS-${sha.slice(0, 12)}`;

  const imageBuffer = plantImg?.imageData ? Buffer.from(plantImg.imageData.buffer || plantImg.imageData) : null;

  const sampleDoc = await ApprovedDatasetSample.findOneAndUpdate(
    { imageSha256: sha },
    {
      $set: {
        sampleId,
        feedbackId: feedback._id,
        requestId: feedback.requestId || null,
        imageSha256: sha,
        cropSlug: normCrop,
        diseaseSlug: normDisease,
        cropLabel: rawCrop,
        diseaseLabel: rawDisease,
        classLabel,
        split,
        format: 'plantguard-imagefolder-v1',
        relativePath,
        imageMimeType: plantImg?.mimeType || 'image/jpeg',
        imageData: imageBuffer,
        hasImage: Boolean(imageBuffer),
        predictedCrop: feedback.predictedCrop || null,
        predictedDisease: feedback.predictedDisease || null,
        farmerNote: feedback.feedbackText || '',
        reviewedBy: reviewedBy || null,
        reviewedAt: new Date(),
      },
    },
    { upsert: true, new: true }
  );

  writeSampleToLocalDataset(sampleDoc, imageBuffer);

  const mlSync = await pushSampleToMlService(sampleDoc, imageBuffer);
  if (mlSync.ok) {
    await ApprovedDatasetSample.updateOne(
      { _id: sampleDoc._id },
      { $set: { syncedToMl: true, dhash: mlSync.data?.dhash || null } }
    );
  }

  return {
    sampleId: sampleDoc.sampleId,
    relativePath: sampleDoc.relativePath,
    hasImage: sampleDoc.hasImage,
    syncedToMl: mlSync.ok,
    split: sampleDoc.split,
    cropLabel: sampleDoc.cropLabel,
    diseaseLabel: sampleDoc.diseaseLabel,
  };
}

async function findLearnedMatchBySha256(imageSha256) {
  if (!imageSha256 || mongoose.connection.readyState !== 1) return null;
  const sample = await ApprovedDatasetSample.findOne({ imageSha256 })
    .select('-imageData')
    .sort({ updatedAt: -1 })
    .lean();
  if (sample) {
    return {
      source: 'approved_dataset',
      cropSlug: sample.cropSlug,
      cropLabel: sample.cropLabel || sample.cropSlug,
      diseaseSlug: sample.diseaseSlug,
      diseaseLabel: sample.diseaseLabel || sample.diseaseSlug,
      imageSha256: sample.imageSha256,
    };
  }

  const fb = await DiseaseFeedback.findOne({
    imageSha256,
    reviewStatus: { $in: ['verified_correct', 'verified_correction'] },
  })
    .sort({ updatedAt: -1 })
    .lean();
  if (fb) {
    const crop = fb.verifiedLabel?.cropSlug || fb.suggestedCrop || fb.predictedCrop || 'plant';
    const disease = fb.verifiedLabel?.diseaseSlug || fb.suggestedDisease || fb.predictedDisease || 'verified_condition';
    return {
      source: 'verified_feedback',
      cropSlug: normalizeSlug(crop, 'plant'),
      cropLabel: crop,
      diseaseSlug: normalizeSlug(disease, 'verified_condition'),
      diseaseLabel: disease,
      imageSha256: fb.imageSha256,
    };
  }
  return null;
}

module.exports = {
  normalizeSlug,
  computeSha256,
  saveUploadedPlantImage,
  commitApprovedFeedbackToDataset,
  findLearnedMatchBySha256,
  pushSampleToMlService,
};
