import api from './api';

const plantDiseaseService = {
  diagnoseSingle: async (imageFile, lang = 'en', contextObj = null) => {
    const formData = new FormData();
    formData.append('image', imageFile);
    formData.append('lang', lang);
    if (contextObj) {
      formData.append('context_json', JSON.stringify(contextObj));
    }
    const res = await api.post('/plant-disease/diagnose', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return res.data;
  },

  diagnoseMultiView: async ({ closeupLeaf, wholePlant, leafUnderside, lang = 'en', contextObj = null }) => {
    const formData = new FormData();
    formData.append('closeup_leaf', closeupLeaf);
    if (wholePlant) formData.append('whole_plant', wholePlant);
    if (leafUnderside) formData.append('leaf_underside', leafUnderside);
    formData.append('lang', lang);
    if (contextObj) {
      formData.append('context_json', JSON.stringify(contextObj));
    }
    const res = await api.post('/plant-disease/diagnose-multi-view', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return res.data;
  },

  compareFollowup: async ({ baselineImage, followupImage, daysElapsed, treatmentApplied, lang = 'en' }) => {
    const formData = new FormData();
    formData.append('baseline_image', baselineImage);
    formData.append('followup_image', followupImage);
    if (daysElapsed) formData.append('days_elapsed', String(daysElapsed));
    if (treatmentApplied) formData.append('treatment_applied', treatmentApplied);
    formData.append('lang', lang);
    const res = await api.post('/plant-disease/followup/compare', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return res.data;
  },

  getSupportedCrops: async (lang = 'en') => {
    const res = await api.get('/plant-disease/kb/crops', { params: { lang } });
    return res.data;
  },

  getDatasets: async () => {
    const res = await api.get('/plant-disease/kb/datasets');
    return res.data;
  },

  getModels: async () => {
    const res = await api.get('/plant-disease/kb/models');
    return res.data;
  },

  getBenchmarkSummary: async (limit = 50) => {
    const res = await api.get('/plant-disease/comparison/benchmark', { params: { limit } });
    return res.data;
  },

  importExternalComparison: async (items) => {
    const res = await api.post('/plant-disease/comparison/import', items);
    return res.data;
  },

  evaluateBenchmarkModel: async () => {
    const res = await api.post('/plant-disease/comparison/evaluate-model', {});
    return res.data;
  },
};

export default plantDiseaseService;
