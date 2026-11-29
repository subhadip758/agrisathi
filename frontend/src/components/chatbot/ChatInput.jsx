import React, { useState, useRef, useEffect } from 'react';
import { useLanguage } from '../../context/LanguageContext';
import chatbotService from '../../services/chatbotService';

const PLANT_CATEGORY_OPTIONS = [
  { slug: '', en: 'Auto-detect plant', hi: 'पौधा स्वतः पहचानें', bn: 'স্বয়ংক্রিয়ভাবে উদ্ভিদ চিনুন' },
  { slug: 'tomato', en: 'Tomato', hi: 'टमाटर', bn: 'টমেটো' },
  { slug: 'potato', en: 'Potato', hi: 'आलू', bn: 'আলু' },
  { slug: 'rice', en: 'Rice / Paddy', hi: 'धान / चावल', bn: 'ধান' },
  { slug: 'chilli_pepper', en: 'Chilli / Pepper', hi: 'मिर्च', bn: 'লঙ্কা' },
  { slug: 'brinjal', en: 'Brinjal / Eggplant', hi: 'बैंगन', bn: 'বেগুন' },
  { slug: 'mango', en: 'Mango', hi: 'आम', bn: 'আম' },
  { slug: 'maize', en: 'Maize / Corn', hi: 'मक्का', bn: 'ভুট্টা' },
  { slug: 'apple', en: 'Apple', hi: 'सेब', bn: 'আপেল' },
  { slug: 'grape', en: 'Grape', hi: 'अंगूर', bn: 'আঙুর' },
];

const ChatInput = ({ onSendMessage, disabled = false }) => {
  const { language } = useLanguage();
  const [message, setMessage] = useState('');
  const [focused, setFocused] = useState(false);
  const [selectedImage, setSelectedImage] = useState(null);
  const [imagePreview, setImagePreview] = useState(null);
  const [selectedCropHint, setSelectedCropHint] = useState('');
  const [isListening, setIsListening] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [interimText, setInterimText] = useState('');
  const [voiceError, setVoiceError] = useState('');

  const canUseMediaRecorder =
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices && navigator.mediaDevices.getUserMedia) &&
    typeof window !== 'undefined' &&
    typeof window.MediaRecorder !== 'undefined';

  const hasWebSpeech =
    typeof window !== 'undefined' &&
    Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);

  const voiceSupported = canUseMediaRecorder || hasWebSpeech;

  const getDefaultVoiceLang = (lang) => {
    if (lang === 'bn') return 'bn-IN';
    if (lang === 'hi') return 'hi-IN';
    return 'en-IN';
  };

  const [voiceLang, setVoiceLang] = useState(() => getDefaultVoiceLang(language));

  useEffect(() => {
    setVoiceLang(getDefaultVoiceLang(language));
  }, [language]);

  const fileInputRef = useRef(null);
  const mediaRecorderRef = useRef(null);
  const mediaStreamRef = useRef(null);
  const audioChunksRef = useRef([]);
  const stopTimeoutRef = useRef(null);
  const recognitionRef = useRef(null);
  const onSendMessageRef = useRef(onSendMessage);

  useEffect(() => { onSendMessageRef.current = onSendMessage; }, [onSendMessage]);

  useEffect(() => {
    return () => {
      if (imagePreview) URL.revokeObjectURL(imagePreview);
    };
  }, [imagePreview]);

  // Clean up mic stream on unmount
  useEffect(() => {
    return () => {
      if (stopTimeoutRef.current) clearTimeout(stopTimeoutRef.current);
      if (mediaStreamRef.current) {
        mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  const showVoiceErr = (msg) => {
    setVoiceError(msg);
    setTimeout(() => setVoiceError(''), 5500);
  };

  const stopMediaRecorder = () => {
    if (stopTimeoutRef.current) {
      clearTimeout(stopTimeoutRef.current);
      stopTimeoutRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try {
        mediaRecorderRef.current.stop();
      } catch (_) {}
    }
    setIsListening(false);
  };

  const startMediaRecorder = async () => {
    setMessage('');
    setInterimText('');
    setVoiceError('');
    audioChunksRef.current = [];

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;

      const preferredTypes = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'];
      const mimeType = preferredTypes.find((t) => window.MediaRecorder.isTypeSupported(t)) || '';
      const recorder = mimeType ? new window.MediaRecorder(stream, { mimeType }) : new window.MediaRecorder(stream);

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          audioChunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        mediaStreamRef.current = null;
        setIsListening(false);

        const chunks = audioChunksRef.current;
        if (!chunks.length) return;
        const blob = new Blob(chunks, { type: recorder.mimeType || 'audio/webm' });
        if (blob.size < 400) {
          showVoiceErr(
            language === 'bn'
              ? '🔇 কোনো কথা শোনা যায়নি। অনুগ্রহ করে মাইক্রোফোনে স্পষ্ট বলুন।'
              : language === 'hi'
              ? '🔇 कोई आवाज़ नहीं मिली। कृपया माइक में स्पष्ट बोलें।'
              : '🔇 No speech captured. Please speak clearly into your mic.'
          );
          return;
        }

        setIsTranscribing(true);
        try {
          const res = await chatbotService.transcribeAudio(blob, voiceLang);
          const transcript = (res?.data?.transcript || res?.transcript || '').trim();
          if (transcript) {
            onSendMessageRef.current(transcript, null, { isVoice: true, voiceLang });
          } else {
            showVoiceErr(
              language === 'bn'
                ? '🔇 কথা স্পষ্ট বোঝা যায়নি। আবার চেষ্টা করুন।'
                : language === 'hi'
                ? '🔇 आवाज़ स्पष्ट नहीं थी। कृपया पुनः प्रयास करें।'
                : '🔇 Could not detect clear speech. Please try again.'
            );
          }
        } catch (err) {
          showVoiceErr(
            language === 'bn'
              ? '⚠️ ভয়েস প্রক্রিয়াকরণ ব্যর্থ হয়েছে। অনুগ্রহ করে আবার চেষ্টা করুন।'
              : language === 'hi'
              ? '⚠️ वॉइस प्रोसेसिंग विफल रही। कृपया पुनः प्रयास करें।'
              : '⚠️ Voice transcription failed. Please try again.'
          );
        } finally {
          setIsTranscribing(false);
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start(250);
      setIsListening(true);

      // Safety auto-stop after 18s
      stopTimeoutRef.current = setTimeout(() => {
        stopMediaRecorder();
      }, 18000);
    } catch (err) {
      setIsListening(false);
      if (err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError') {
        showVoiceErr(
          language === 'bn'
            ? '🚫 মাইক্রোফোন অনুমতি দেওয়া হয়নি। ব্রাউজারে মাইক্রোফোন Allow করুন।'
            : language === 'hi'
            ? '🚫 माइक्रोफ़ोन की अनुमति नहीं मिली। ब्राउज़र में माइक Allow करें।'
            : '🚫 Microphone permission denied. Please allow mic access in your browser.'
        );
      } else if (err?.name === 'NotFoundError') {
        showVoiceErr(
          language === 'bn'
            ? '🎤 কোনো মাইক্রোফোন পাওয়া যায়নি।'
            : language === 'hi'
            ? '🎤 कोई माइक्रोफ़ोन नहीं मिला।'
            : '🎤 Microphone device not detected.'
        );
      } else {
        showVoiceErr(
          language === 'bn'
            ? '🎤 ভয়েস রেকর্ডিং শুরু করা যায়নি।'
            : language === 'hi'
            ? '🎤 वॉइस रिकॉर्डिंग शुरू नहीं हो सकी।'
            : `🎤 Unable to start microphone recording (${err?.message || 'unknown'}).`
        );
      }
    }
  };

  // Legacy Web Speech API setup only if MediaRecorder is unavailable
  useEffect(() => {
    if (canUseMediaRecorder) return;
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) return;

    const recognition = new SpeechRecognition();
    recognition.continuous = false;
    recognition.interimResults = true;
    recognition.lang = voiceLang;
    recognition.maxAlternatives = 1;

    recognition.onstart = () => {
      setVoiceError('');
      setInterimText('');
    };

    recognition.onresult = (event) => {
      let interim = '';
      let final = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const transcript = event.results[i][0].transcript;
        if (event.results[i].isFinal) final += transcript;
        else interim += transcript;
      }
      if (interim) setInterimText(interim);
      if (final && final.trim()) {
        setInterimText('');
        setMessage('');
        setIsListening(false);
        onSendMessageRef.current(final.trim(), null, { isVoice: true, voiceLang });
      }
    };

    recognition.onerror = (event) => {
      setIsListening(false);
      setInterimText('');
      showVoiceErr(`Voice error: ${event.error}`);
    };

    recognition.onend = () => {
      setIsListening(false);
      setInterimText('');
    };

    recognitionRef.current = recognition;
  }, [canUseMediaRecorder, voiceLang]);

  const handleSubmit = (e) => {
    e.preventDefault();
    if ((!message.trim() && !selectedImage) || disabled || isTranscribing) return;
    onSendMessage(message, selectedImage, { cropHint: selectedCropHint });
    setMessage('');
    setSelectedImage(null);
    setImagePreview(null);
    setSelectedCropHint('');
  };

  const handleKeyPress = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit(e);
    }
  };

  const handleImageSelect = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    if (imagePreview) URL.revokeObjectURL(imagePreview);
    setSelectedImage(file);
    setImagePreview(URL.createObjectURL(file));
    e.target.value = '';
  };

  const removeImage = () => {
    if (imagePreview) URL.revokeObjectURL(imagePreview);
    setSelectedImage(null);
    setImagePreview(null);
    setSelectedCropHint('');
  };

  const handleVoiceToggle = () => {
    if (!voiceSupported) {
      showVoiceErr('🚫 Voice recording is not supported in this browser.');
      return;
    }

    if (canUseMediaRecorder) {
      if (isListening) {
        stopMediaRecorder();
      } else {
        startMediaRecorder();
      }
      return;
    }

    if (!recognitionRef.current) return;
    if (isListening) {
      recognitionRef.current.stop();
      setIsListening(false);
      return;
    }
    setMessage('');
    setInterimText('');
    setVoiceError('');
    try {
      recognitionRef.current.lang = voiceLang;
      recognitionRef.current.start();
      setIsListening(true);
    } catch (err) {
      console.error('Mic start error:', err);
    }
  };

  const listeningPlaceholder =
    language === 'bn'
      ? `🎤 শুনছি (${voiceLang === 'bn-IN' ? 'বাংলা' : voiceLang === 'hi-IN' ? 'हिन्दी' : 'English'}) — পাঠাতে মাইকে আবার ট্যাপ করুন...`
      : language === 'hi'
      ? `🎤 सुन रहे हैं (${voiceLang === 'bn-IN' ? 'বাংলা' : voiceLang === 'hi-IN' ? 'हिन्दी' : 'English'}) — भेजने के लिए माइक दोबारा दबाएं...`
      : `🎤 Listening (${voiceLang}) — tap mic again to send...`;

  const transcribingPlaceholder =
    language === 'bn'
      ? '⏳ আপনার কথা বোঝা হচ্ছে...'
      : language === 'hi'
      ? '⏳ आपकी आवाज़ समझी जा रही है...'
      : '⏳ Processing voice message...';

  const displayValue = isListening ? interimText : message;

  const inputPlaceholder = isTranscribing
    ? transcribingPlaceholder
    : isListening
    ? listeningPlaceholder
    : selectedImage
    ? 'Describe what to do with this image...'
    : language === 'bn'
    ? 'ফসল, আবহাওয়া, মাটি বা রোগ নিয়ে জিজ্ঞাসা করুন...'
    : language === 'hi'
    ? 'फसल, मौसम, मिट्टी या रोग के बारे में पूछें...'
    : 'Ask about crops, weather, soil, irrigation...';

  const canSend = !disabled && !isTranscribing && (message.trim() || selectedImage);

  return (
    <div>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=DM+Sans:wght@300;400;500;600&display=swap');
        .chat-input-field::placeholder { color: #b0bdb1; }
        .chat-input-field:focus { outline: none; }
        .send-btn:hover:not(:disabled) { transform: scale(1.08); background: linear-gradient(135deg, #3d6b4a, #2a4e33) !important; }
        .send-btn:disabled { opacity: 0.45; cursor: not-allowed; }
        .send-btn { transition: transform 0.18s ease, background 0.2s ease; }
        .icon-btn {
          width: 36px; height: 36px; border-radius: 50%; border: none;
          display: flex; align-items: center; justify-content: center;
          cursor: pointer; transition: all 0.18s ease; flex-shrink: 0;
          background: rgba(74,124,89,0.08);
        }
        .icon-btn:hover:not(:disabled) { background: rgba(74,124,89,0.18); transform: scale(1.05); }
        .icon-btn:disabled { opacity: 0.4; cursor: not-allowed; }
        .icon-btn.listening { background: rgba(220,53,69,0.12); }
        .icon-btn.listening:hover { background: rgba(220,53,69,0.22); }
        @keyframes micPulse {
          0%   { box-shadow: 0 0 0 0 rgba(220,53,69,0.5); }
          70%  { box-shadow: 0 0 0 8px rgba(220,53,69,0); }
          100% { box-shadow: 0 0 0 0 rgba(220,53,69,0); }
        }
        .icon-btn.listening { animation: micPulse 1.2s infinite; }
        .lang-pill-wrap { display: flex; gap: 4px; margin-bottom: 6px; align-items: center; }
        .lang-pill {
          font-family: 'DM Sans', sans-serif; font-size: 10px; font-weight: 600;
          padding: 2px 7px; border-radius: 99px; border: 1px solid #dce8dc;
          background: #f4f7f4; color: #4a7c59; cursor: pointer; transition: all 0.15s;
        }
        .lang-pill.active { background: #4a7c59; color: #fff; border-color: #4a7c59; }
        .image-preview-wrap { position: relative; display: inline-block; margin-bottom: 8px; }
        .image-preview-thumb {
          width: 56px; height: 56px; border-radius: 10px;
          object-fit: cover; border: 2px solid #4a7c59; display: block;
        }
        .remove-img-btn {
          position: absolute; top: -6px; right: -6px;
          width: 18px; height: 18px; border-radius: 50%;
          background: #dc3545; border: none; cursor: pointer;
          display: flex; align-items: center; justify-content: center;
          color: white; font-size: 10px; line-height: 1;
        }
        .voice-error {
          font-family: 'DM Sans', sans-serif; font-size: 11.5px; color: #c0392b;
          background: rgba(220,53,69,0.07); border: 1px solid rgba(220,53,69,0.18);
          border-radius: 8px; padding: 6px 10px; margin-top: 6px; line-height: 1.5;
        }
      `}</style>

      {/* Voice language selector pills */}
      <div className="lang-pill-wrap">
        <span style={{ fontSize: 10, color: '#8a9e8b', fontWeight: 600 }}>VOICE LANG:</span>
        <button type="button" className={`lang-pill ${voiceLang === 'bn-IN' ? 'active' : ''}`} onClick={() => setVoiceLang('bn-IN')}>বাংলা</button>
        <button type="button" className={`lang-pill ${voiceLang === 'hi-IN' ? 'active' : ''}`} onClick={() => setVoiceLang('hi-IN')}>हिन्दी</button>
        <button type="button" className={`lang-pill ${voiceLang === 'en-IN' ? 'active' : ''}`} onClick={() => setVoiceLang('en-IN')}>EN</button>
      </div>

      {/* Image preview + Plant category confirmation */}
      {imagePreview && (
        <div style={{ paddingBottom: 6, display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <div className="image-preview-wrap" style={{ marginBottom: 0 }}>
            <img src={imagePreview} alt="Preview" className="image-preview-thumb" />
            <button type="button" className="remove-img-btn" onClick={removeImage} title="Remove image">✕</button>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
            <label style={{ fontSize: 10.5, fontWeight: 600, color: '#2d5a3d' }}>
              {language === 'bn'
                ? '🌱 উদ্ভিদ / ফসলের ধরন নিশ্চিত করুন:'
                : language === 'hi'
                ? '🌱 पौधे / फसल का प्रकार चुनें:'
                : '🌱 Confirm plant category:'}
            </label>
            <select
              value={selectedCropHint}
              onChange={(e) => setSelectedCropHint(e.target.value)}
              style={{
                fontSize: 12,
                padding: '4px 8px',
                borderRadius: 8,
                border: '1px solid #b8d0ba',
                background: '#f7fbf7',
                color: '#2c3e2d',
                fontWeight: 500,
              }}
            >
              {PLANT_CATEGORY_OPTIONS.map((opt) => (
                <option key={opt.slug || 'auto'} value={opt.slug}>
                  {opt[language] || opt.en}
                </option>
              ))}
            </select>
          </div>
        </div>
      )}

      <form onSubmit={handleSubmit} style={{ display: 'flex', alignItems: 'center', gap: 7 }}>

        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          style={{ display: 'none' }}
          onChange={handleImageSelect}
        />

        {/* 📷 Gallery button */}
        <button
          type="button"
          className="icon-btn"
          onClick={() => fileInputRef.current?.click()}
          disabled={disabled || isTranscribing}
          title="Attach image from gallery"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#4a7c59" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <rect x="3" y="3" width="18" height="18" rx="3" />
            <circle cx="8.5" cy="8.5" r="1.5" />
            <path d="M21 15l-5-5L5 21" />
          </svg>
        </button>

        {/* 🎤 Voice-to-Voice button */}
        <button
          type="button"
          className={`icon-btn${isListening ? ' listening' : ''}`}
          onClick={handleVoiceToggle}
          disabled={disabled || isTranscribing}
          title={
            !voiceSupported ? 'Voice recording not supported in this browser'
            : isListening   ? 'Tap again to send voice message'
                            : `Speak in ${voiceLang === 'bn-IN' ? 'Bengali' : voiceLang === 'hi-IN' ? 'Hindi' : 'English'}`
          }
        >
          {isListening ? (
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#dc3545" strokeWidth="2.5" strokeLinecap="round">
              <line x1="3"  y1="10" x2="3"  y2="14" />
              <line x1="7"  y1="6"  x2="7"  y2="18" />
              <line x1="11" y1="3"  x2="11" y2="21" />
              <line x1="15" y1="6"  x2="15" y2="18" />
              <line x1="19" y1="10" x2="19" y2="14" />
            </svg>
          ) : (
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke={voiceSupported ? '#4a7c59' : '#bbb'} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 1a3 3 0 00-3 3v8a3 3 0 006 0V4a3 3 0 00-3-3z" />
              <path d="M19 10v2a7 7 0 01-14 0v-2" />
              <line x1="12" y1="19" x2="12" y2="23" />
              <line x1="8"  y1="23" x2="16" y2="23" />
            </svg>
          )}
        </button>

        {/* Text / voice input */}
        <div
          style={{
            flex: 1, display: 'flex', alignItems: 'center',
            background: focused ? '#fff' : 'rgba(248,250,248,1)',
            border: isListening ? '1.5px solid #dc3545'
              : focused ? '1.5px solid #4a7c59' : '1.5px solid #dce8dc',
            borderRadius: 50, padding: '6px 16px',
            transition: 'all 0.2s ease',
            boxShadow: isListening ? '0 0 0 3px rgba(220,53,69,0.1)'
              : focused ? '0 0 0 3px rgba(74,124,89,0.1)' : '0 1px 4px rgba(0,0,0,0.04)',
          }}
        >
          <span style={{ fontSize: 14, marginRight: 7, opacity: 0.6 }}>
            {isListening ? '🎤' : isTranscribing ? '⏳' : '🌱'}
          </span>
          <input
            type="text"
            value={displayValue}
            onChange={(e) => { if (!isListening) setMessage(e.target.value); }}
            onKeyPress={handleKeyPress}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            placeholder={inputPlaceholder}
            disabled={disabled || isTranscribing}
            className="chat-input-field"
            style={{
              flex: 1, border: 'none', background: 'transparent',
              fontFamily: "'DM Sans', sans-serif",
              fontSize: 13.5,
              color: isListening ? '#c0392b' : '#2c3e2d',
              fontWeight: 400,
              fontStyle: isListening || isTranscribing ? 'italic' : 'normal',
            }}
          />
        </div>

        {/* Send button */}
        <button
          type="submit"
          disabled={!canSend}
          className="send-btn"
          style={{
            width: 40, height: 40, borderRadius: '50%',
            background: canSend ? 'linear-gradient(135deg, #4a7c59, #2d5a3d)' : '#ccd8cc',
            border: 'none',
            cursor: canSend ? 'pointer' : 'not-allowed',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            boxShadow: canSend ? '0 4px 12px rgba(74,124,89,0.35)' : 'none',
            flexShrink: 0,
          }}
        >
          <svg width="16" height="16" fill="none" stroke="#fff" strokeWidth="2.2" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8" />
          </svg>
        </button>
      </form>

      {/* Voice error banner */}
      {voiceError && <div className="voice-error">{voiceError}</div>}
    </div>
  );
};

export default ChatInput;
