import api from './api';

const chatbotService = {
  sendMessage: async (message, sessionId = null, context = {}) => {
    const response = await api.post('/chatbot/message', { message, sessionId, context });
    return response.data;
  },

  // Send message with an image attachment (multipart/form-data)
  sendMessageWithImage: async (message, imageFile, sessionId = null, context = {}, cropHint = '') => {
    const formData = new FormData();
    formData.append('message', message || '');
    formData.append('image', imageFile);
    if (sessionId) formData.append('sessionId', sessionId);
    if (cropHint) formData.append('cropHint', cropHint);
    if (context) formData.append('context', JSON.stringify(context));

    const response = await api.post('/chatbot/message-with-image', formData, {
      headers: { 'Content-Type': undefined },
    });
    return response.data;
  },

  submitFeedback: async (sessionId, payload) => {
    const response = await api.post(`/chatbot/session/${encodeURIComponent(sessionId)}/feedback`, payload);
    return response.data;
  },

  transcribeAudio: async (audioBlob, lang = 'en-IN') => {
    const formData = new FormData();
    const ext = (audioBlob.type || '').includes('mp4') ? 'm4a' : (audioBlob.type || '').includes('ogg') ? 'ogg' : 'webm';
    formData.append('audio', audioBlob, `voice.${ext}`);
    formData.append('lang', lang);

    const response = await api.post('/chatbot/transcribe', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return response.data;
  },

  getChatHistory: async (limit = 50) => {
    const response = await api.get(`/chatbot/history?limit=${limit}`);
    return response.data;
  },

  clearChatHistory: async () => {
    const response = await api.delete('/chatbot/history');
    return response.data;
  },

  getFAQs: async () => {
    const response = await api.get('/chatbot/faqs');
    return response.data;
  },

  getSuggestions: async (context) => {
    const response = await api.get(`/chatbot/suggestions?context=${encodeURIComponent(context)}`);
    return response.data;
  },
};

export default chatbotService;