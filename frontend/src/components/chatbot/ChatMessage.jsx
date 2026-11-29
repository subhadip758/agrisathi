import React, { useState, useEffect, useRef } from 'react';
import { ThumbsUp, ThumbsDown, CheckCircle2, Send } from 'lucide-react';
import { speakText, stopSpeech } from '../../services/ttsService';
import chatbotService from '../../services/chatbotService';
import { useLanguage } from '../../context/LanguageContext';
import { toast } from 'react-toastify';

const cleanTextForTTS = (raw) => {
  if (!raw) return '';
  let text = String(raw);
  // Remove Source tags from spoken voice
  text = text.replace(/\[Source:[^\]]+\]/gi, '');
  // Remove URLs
  text = text.replace(/https?:\/\/\S+/gi, '');
  // Remove markdown headers, bold, italics, bullets
  text = text.replace(/[#*_~`]/g, '');
  text = text.replace(/^[\s•\-\d+.]+/gm, '');
  return text.trim();
};

const renderFormattedText = (text) => {
  const lines = String(text || '').split('\n');
  return lines.map((line, lineIdx) => {
    const parts = line.split(/(\*\*[^*]+\*\*|\*[^*]+\*|_[^_]+_)/g);
    return (
      <React.Fragment key={lineIdx}>
        {parts.map((part, idx) => {
          if (part.startsWith('**') && part.endsWith('**')) {
            return <strong key={idx}>{part.slice(2, -2)}</strong>;
          }
          if ((part.startsWith('*') && part.endsWith('*')) || (part.startsWith('_') && part.endsWith('_'))) {
            return <em key={idx}>{part.slice(1, -1)}</em>;
          }
          return <React.Fragment key={idx}>{part}</React.Fragment>;
        })}
        {lineIdx < lines.length - 1 && <br />}
      </React.Fragment>
    );
  });
};

const ChatMessage = ({ message, sessionId, onSelectCrop, onFeedbackSubmitted }) => {
  const { language } = useLanguage();
  const isUser = message.role === 'user';
  const [speaking, setSpeaking] = useState(false);
  const [submittedFeedback, setSubmittedFeedback] = useState(message.feedback || null);
  const [showDislikeForm, setShowDislikeForm] = useState(false);
  const [feedbackText, setFeedbackText] = useState('');
  const [suggestedDisease, setSuggestedDisease] = useState('');
  const [submittingFeedback, setSubmittingFeedback] = useState(false);
  const audioRef = useRef(null);

  useEffect(() => {
    if (message.feedback) {
      setSubmittedFeedback(message.feedback);
    }
  }, [message.feedback]);

  const effectiveSessionId = sessionId || message.sessionId || `CHAT-LOCAL-${String(message.id || '0')}`;

  const handleLike = async () => {
    if (submittedFeedback || submittingFeedback) return;
    setSubmittingFeedback(true);
    try {
      await chatbotService.submitFeedback(effectiveSessionId, {
        messageId: String(message.id),
        rating: 'like',
        diseaseDetection: message.diseaseDetection || null,
        botResponse: message.content || '',
      });
      const fb = { rating: 'like', helpful: true };
      setSubmittedFeedback(fb);
      setShowDislikeForm(false);
      if (onFeedbackSubmitted) onFeedbackSubmitted(message.id, fb);
      toast.success(
        language === 'bn'
          ? 'ধন্যবাদ! আপনার ইতিবাচক মতামত সংরক্ষণ করা হয়েছে।'
          : language === 'hi'
          ? 'धन्यवाद! आपकी सकारात्मक प्रतिक्रिया सहेजी गई।'
          : 'Thank you! Positive feedback recorded.'
      );
    } catch (err) {
      if (err.response?.status === 409) {
        setSubmittedFeedback({ rating: 'like', helpful: true });
      } else {
        toast.error(err.response?.data?.message || 'Failed to submit feedback');
      }
    } finally {
      setSubmittingFeedback(false);
    }
  };

  const handleDislikeSubmit = async (e) => {
    e.preventDefault();
    if (submittedFeedback || submittingFeedback) return;
    if (!feedbackText.trim()) {
      toast.error(
        language === 'bn'
          ? 'অনুগ্রহ করে কী ভুল ছিল বা কী উন্নতি প্রয়োজন তা লিখুন।'
          : language === 'hi'
          ? 'कृपया बताएं कि क्या गलत था या क्या सुधार आवश्यक है।'
          : 'Please explain what was incorrect or needs improvement.'
      );
      return;
    }
    setSubmittingFeedback(true);
    try {
      await chatbotService.submitFeedback(effectiveSessionId, {
        messageId: String(message.id),
        rating: 'dislike',
        feedbackText: feedbackText.trim(),
        suggestedDisease: suggestedDisease.trim(),
        diseaseDetection: message.diseaseDetection || null,
        botResponse: message.content || '',
      });
      const fb = { rating: 'dislike', helpful: false, comment: feedbackText.trim() };
      setSubmittedFeedback(fb);
      setShowDislikeForm(false);
      if (onFeedbackSubmitted) onFeedbackSubmitted(message.id, fb);
      toast.info(
        language === 'bn'
          ? 'ধন্যবাদ! আপনার মতামত মডেল উন্নয়নের জন্য সংরক্ষণ করা হয়েছে।'
          : language === 'hi'
          ? 'धन्यवाद! मॉडल सुधार के लिए आपकी प्रतिक्रिया सहेजी गई है।'
          : 'Thank you! Feedback saved for review & model improvement.'
      );
    } catch (err) {
      if (err.response?.status === 409) {
        setSubmittedFeedback({ rating: 'dislike', helpful: false });
        setShowDislikeForm(false);
      } else {
        toast.error(err.response?.data?.message || 'Failed to submit feedback');
      }
    } finally {
      setSubmittingFeedback(false);
    }
  };

  useEffect(() => {
    return () => {
      stopSpeech();
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
    };
  }, []);

  const formatTime = (timestamp) => {
    const date = new Date(timestamp);
    const locale = language === 'bn' ? 'bn-IN' : language === 'hi' ? 'hi-IN' : 'en-IN';
    return date.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' });
  };

  const getTargetLangCode = (text, detectedLang) => {
    if (detectedLang === 'bengali' || /[\u0980-\u09FF]/.test(text)) return 'bn';
    if (detectedLang === 'hindi' || /[\u0900-\u097F]/.test(text)) return 'hi';
    return 'en';
  };

  // 🔊 Speak response using enterprise backend TTS service (bn-IN, hi-IN, en-IN)
  const handleSpeak = async () => {
    if (speaking) {
      stopSpeech();
      setSpeaking(false);
      return;
    }

    const rawText = String(message.content || '').trim();
    if (!rawText) return;

    const textToSpeak = cleanTextForTTS(rawText);
    const langCode = getTargetLangCode(rawText, message.detectedLanguage);

    try {
      setSpeaking(true);
      await speakText({ text: textToSpeak, language: langCode });
    } catch (err) {
      console.warn('Backend TTS failed, trying browser Web Speech fallback:', err.message);
      // Fallback to Web Speech API
      if (window.speechSynthesis) {
        window.speechSynthesis.cancel();
        const u = new SpeechSynthesisUtterance(textToSpeak);
        u.lang = langCode === 'bn' ? 'bn-IN' : langCode === 'hi' ? 'hi-IN' : 'en-IN';
        u.onend = () => setSpeaking(false);
        u.onerror = () => setSpeaking(false);
        window.speechSynthesis.speak(u);
      } else {
        setSpeaking(false);
      }
    } finally {
      setSpeaking(false);
    }
  };

  return (
    <div
      className={`flex ${isUser ? 'justify-end' : 'justify-start'} items-end gap-2`}
      style={{ animation: 'slideUp 0.3s ease forwards', opacity: 0 }}
    >
      <style>{`
        @keyframes slideUp {
          from { transform: translateY(10px); opacity: 0; }
          to { transform: translateY(0); opacity: 1; }
        }
        @import url('https://fonts.googleapis.com/css2?family=DM+Sans:wght@300;400;500&display=swap');
        .speak-btn {
          background: none;
          border: none;
          cursor: pointer;
          padding: 4px 6px;
          border-radius: 8px;
          opacity: 0.7;
          transition: opacity 0.2s ease, background 0.2s ease;
          display: flex;
          align-items: center;
          margin-top: 2px;
        }
        .message-wrapper:hover .speak-btn { opacity: 1; }
        .speak-btn:hover { background: rgba(74,124,89,0.15); }
        .speak-btn.active { opacity: 1; background: rgba(74,124,89,0.2); }
        @keyframes speakPulse {
          0%, 100% { transform: scale(1); }
          50% { transform: scale(1.2); }
        }
        .speak-btn.active svg { animation: speakPulse 0.8s infinite; }
        .image-preview-msg {
          max-width: 200px;
          max-height: 160px;
          border-radius: 12px;
          margin-bottom: 6px;
          object-fit: cover;
          border: 1px solid rgba(74,124,89,0.2);
        }
      `}</style>

      {/* Bot Avatar */}
      {!isUser && (
        <div
          style={{
            width: 36, height: 36, borderRadius: '50%',
            background: 'linear-gradient(135deg, #4a7c59, #2d5a3d)',
            display: 'flex', items: 'center', justify: 'center',
            flexShrink: 0, boxShadow: '0 2px 8px rgba(74,124,89,0.35)', fontSize: 16,
          }}
        >
          🌿
        </div>
      )}

      {/* Bubble */}
      <div
        className="message-wrapper"
        style={{ display: 'flex', flexDirection: 'column', alignItems: isUser ? 'flex-end' : 'flex-start', maxWidth: '72%' }}
      >
        <div
          style={{
            padding: '10px 16px',
            borderRadius: isUser ? '20px 20px 4px 20px' : '20px 20px 20px 4px',
            background: isUser
              ? 'linear-gradient(135deg, #4a7c59, #355e42)'
              : 'rgba(255,255,255,0.92)',
            color: isUser ? '#fff' : '#2c3e2d',
            boxShadow: isUser ? '0 4px 14px rgba(74,124,89,0.3)' : '0 2px 10px rgba(0,0,0,0.06)',
            backdropFilter: 'blur(6px)',
            border: isUser ? 'none' : '1px solid rgba(74,124,89,0.12)',
            fontFamily: "'DM Sans', sans-serif",
            fontSize: 14, lineHeight: 1.6, fontWeight: 400, letterSpacing: '0.01em',
          }}
        >
          {message.imageUrl && (
            <img src={message.imageUrl} alt="Uploaded" className="image-preview-msg" />
          )}
          <div style={{ margin: 0, wordBreak: 'break-word' }}>
            {renderFormattedText(message.content)}
          </div>

          {/* Interactive Plant Selection Chips when ML asks farmer to confirm crop */}
          {!isUser && message.needsCropSelection && Array.isArray(message.availableCrops) && message.availableCrops.length > 0 && onSelectCrop && (
            <div style={{ marginTop: 10, display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {message.availableCrops.map((crop) => {
                const slug = crop.crop_slug || crop;
                const label = crop.name?.[language] || crop.name?.en || slug;
                return (
                  <button
                    key={slug}
                    type="button"
                    onClick={() => onSelectCrop(slug)}
                    style={{
                      fontSize: 11.5,
                      fontWeight: 600,
                      padding: '4px 10px',
                      borderRadius: 99,
                      border: '1px solid #4a7c59',
                      background: '#f0fdf4',
                      color: '#166534',
                      cursor: 'pointer',
                    }}
                  >
                    🌱 {label}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Timestamp + Speak + Like/Dislike Feedback row */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, paddingInline: 4, marginTop: 4, flexWrap: 'wrap' }}>
          <span style={{ fontSize: 11, color: '#9aaa9b', fontFamily: "'DM Sans', sans-serif", fontWeight: 300 }}>
            {formatTime(message.timestamp)}
          </span>

          {!isUser && (
            <>
              <button
                onClick={handleSpeak}
                className={`speak-btn${speaking ? ' active' : ''}`}
                title={speaking ? 'Stop speaking' : 'Listen to response aloud'}
              >
                {speaking ? (
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="#4a7c59">
                    <rect x="6" y="6" width="12" height="12" rx="2" />
                  </svg>
                ) : (
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#4a7c59" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                    <path d="M15.54 8.46a5 5 0 010 7.07" />
                    <path d="M19.07 4.93a10 10 0 010 14.14" />
                  </svg>
                )}
              </button>

              {(
                submittedFeedback ? (
                  <span
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 4,
                      fontSize: 11,
                      fontWeight: 600,
                      color: submittedFeedback.rating === 'like' ? '#15803d' : '#b45309',
                      background: submittedFeedback.rating === 'like' ? '#dcfce7' : '#fef3c7',
                      padding: '2px 8px',
                      borderRadius: 99,
                    }}
                  >
                    <CheckCircle2 size={12} />
                    {submittedFeedback.rating === 'like'
                      ? (language === 'bn' ? 'পছন্দ করেছেন' : language === 'hi' ? 'पसंद किया गया' : 'Liked')
                      : (language === 'bn' ? 'মতামত সংরক্ষিত' : language === 'hi' ? 'प्रतिक्रिया सहेजी गई' : 'Feedback saved')}
                  </span>
                ) : (
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    <button
                      type="button"
                      disabled={submittingFeedback}
                      onClick={handleLike}
                      title={language === 'bn' ? 'সঠিক ও সহায়ক' : language === 'hi' ? 'सही और उपयोगी' : 'Like (Accurate / Helpful)'}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 3,
                        fontSize: 11,
                        padding: '2px 7px',
                        borderRadius: 99,
                        border: '1px solid #d1e7d5',
                        background: '#f8fbf8',
                        color: '#2d5a3d',
                        cursor: 'pointer',
                      }}
                    >
                      <ThumbsUp size={12} />
                      <span>{language === 'bn' ? 'সঠিক' : language === 'hi' ? 'सही' : 'Like'}</span>
                    </button>
                    <button
                      type="button"
                      disabled={submittingFeedback}
                      onClick={() => setShowDislikeForm((v) => !v)}
                      title={language === 'bn' ? 'ভুল বা অসহায়ক' : language === 'hi' ? 'गलत या अनुपयोगी' : 'Dislike (Incorrect / Needs Improvement)'}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 3,
                        fontSize: 11,
                        padding: '2px 7px',
                        borderRadius: 99,
                        border: '1px solid #f3d2d2',
                        background: showDislikeForm ? '#fee2e2' : '#fff8f8',
                        color: '#b91c1c',
                        cursor: 'pointer',
                      }}
                    >
                      <ThumbsDown size={12} />
                      <span>{language === 'bn' ? 'ভুল' : language === 'hi' ? 'गलत' : 'Dislike'}</span>
                    </button>
                  </div>
                )
              )}
            </>
          )}
        </div>

        {/* Inline Dislike Feedback Form */}
        {!isUser && showDislikeForm && !submittedFeedback && (
          <form
            onSubmit={handleDislikeSubmit}
            style={{
              marginTop: 6,
              padding: 10,
              borderRadius: 12,
              background: '#fff7ed',
              border: '1px solid #fed7aa',
              width: '100%',
              display: 'flex',
              flexDirection: 'column',
              gap: 6,
            }}
          >
            <label style={{ fontSize: 11.5, fontWeight: 600, color: '#9a3412' }}>
              {language === 'bn'
                ? 'কী ভুল ছিল বা কীভাবে উন্নতি করা যায়?'
                : language === 'hi'
                ? 'क्या गलत था या क्या सुधार होना चाहिए?'
                : 'What was incorrect or needs improvement?'}
            </label>
            <textarea
              rows={2}
              required
              value={feedbackText}
              onChange={(e) => setFeedbackText(e.target.value)}
              placeholder={
                language === 'bn'
                  ? 'আপনার ভাষায় সমস্যাটি লিখুন...'
                  : language === 'hi'
                  ? 'अपने शब्दों में समस्या लिखें...'
                  : 'Explain the issue in your own words...'
              }
              style={{
                width: '100%',
                fontSize: 12,
                padding: '6px 8px',
                borderRadius: 8,
                border: '1px solid #fdba74',
                background: '#fff',
                color: '#1f2937',
              }}
            />
            {message.diseaseDetection && (
              <input
                type="text"
                value={suggestedDisease}
                onChange={(e) => setSuggestedDisease(e.target.value)}
                placeholder={
                  language === 'bn'
                    ? 'সঠিক রোগ/ফসল (যদি জানা থাকে, ঐচ্ছিক)'
                    : language === 'hi'
                    ? 'सही रोग/फसल (यदि ज्ञात हो, वैकल्पिक)'
                    : 'Correct plant / disease (if known, optional)'
                }
                style={{
                  width: '100%',
                  fontSize: 11.5,
                  padding: '5px 8px',
                  borderRadius: 8,
                  border: '1px solid #fdba74',
                  background: '#fff',
                  color: '#1f2937',
                }}
              />
            )}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6 }}>
              <button
                type="button"
                onClick={() => setShowDislikeForm(false)}
                style={{
                  fontSize: 11,
                  padding: '4px 10px',
                  borderRadius: 8,
                  border: '1px solid #d1d5db',
                  background: '#fff',
                  color: '#374151',
                  cursor: 'pointer',
                }}
              >
                {language === 'bn' ? 'বাতিল' : language === 'hi' ? 'रद्द करें' : 'Cancel'}
              </button>
              <button
                type="submit"
                disabled={submittingFeedback}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4,
                  fontSize: 11,
                  fontWeight: 600,
                  padding: '4px 10px',
                  borderRadius: 8,
                  border: 'none',
                  background: '#c2410c',
                  color: '#fff',
                  cursor: 'pointer',
                }}
              >
                <Send size={11} />
                {language === 'bn' ? 'পাঠান' : language === 'hi' ? 'सबमिट करें' : 'Submit Feedback'}
              </button>
            </div>
          </form>
        )}
      </div>

      {/* User Avatar */}
      {isUser && (
        <div
          style={{
            width: 36, height: 36, borderRadius: '50%',
            background: 'linear-gradient(135deg, #c8a96e, #a07c45)',
            display: 'flex', items: 'center', justify: 'center',
            flexShrink: 0, boxShadow: '0 2px 8px rgba(160,124,69,0.35)', fontSize: 16,
          }}
        >
          👤
        </div>
      )}
    </div>
  );
};

export default ChatMessage;