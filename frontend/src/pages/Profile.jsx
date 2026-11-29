import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useLanguage } from '../context/LanguageContext';
import { useAuth, syncUserProfileToLocal } from '../context/AuthContext';
import { User, Edit3, Save, X, Sprout, MapPin, Loader2, AlertCircle } from 'lucide-react';
import { toast } from 'react-toastify';
import { saveFarmerSectionInput } from '../utils/farmerContextStore';
import { INDIAN_LAND_UNITS, convertToAcres } from '../utils/landUnitConverter';
import { getApiBaseUrl } from '../utils/serverConfig';
import { dataBridgeService } from '../services/dataBridgeService';

const API_BASE = getApiBaseUrl();

const getAuthHeaders = () => {
  const token = localStorage.getItem('token');
  return {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
};

const parseLocationParts = (addr = '') => {
  const parts = String(addr)
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const city = parts[0] || '';
  const district = (parts.length >= 2 ? parts[1] : city).replace(/^District\s+/i, '').trim();
  const state = parts.length >= 3 ? parts[parts.length - 1] : '';
  return { city, district, state };
};

const tr = (lang, bnText, hiText, enText) => {
  if (lang === 'bn') return bnText;
  if (lang === 'hi') return hiText;
  return enText;
};

const CROP_OPTIONS = [
  { id: 'Rice', en: 'Rice / Paddy', hi: 'धान / चावल', bn: 'ধান' },
  { id: 'Wheat', en: 'Wheat', hi: 'गेहूँ', bn: 'গম' },
  { id: 'Potato', en: 'Potato', hi: 'आलू', bn: 'আলু' },
  { id: 'Tomato', en: 'Tomato', hi: 'टमाटर', bn: 'টমেটো' },
  { id: 'Maize', en: 'Maize / Corn', hi: 'मक्का', bn: 'ভুট্টা' },
  { id: 'Chilli', en: 'Chilli / Pepper', hi: 'मिर्च', bn: 'লঙ্কা' },
  { id: 'Brinjal', en: 'Brinjal / Eggplant', hi: 'बैंगन', bn: 'বেগুন' },
  { id: 'Mustard', en: 'Mustard', hi: 'सरसों', bn: 'সরিষা' },
  { id: 'Jute', en: 'Jute', hi: 'जूट / पटसन', bn: 'পাট' },
  { id: 'Sugarcane', en: 'Sugarcane', hi: 'गन्ना', bn: 'আখ' },
  { id: 'Pulses', en: 'Pulses / Lentils', hi: 'दालें', bn: 'ডাল' },
  { id: 'Mango', en: 'Mango', hi: 'आम', bn: 'আম' },
  { id: 'Vegetables', en: 'Seasonal Vegetables', hi: 'मौसमी सब्ज़ियाँ', bn: 'মৌসুমী সবজি' },
];

const SOIL_OPTIONS = [
  { id: 'Loamy Alluvial', en: 'Loamy Alluvial', hi: 'दोमट / जलोढ़ मिट्टी', bn: 'দোআঁশ / পলি মাটি' },
  { id: 'Clay Soil', en: 'Clay Soil', hi: 'चिकनी मिट्टी', bn: 'এঁটেল মাটি' },
  { id: 'Sandy Soil', en: 'Sandy Soil', hi: 'रेतीली मिट्टी', bn: 'বেলে মাটি' },
  { id: 'Silty Soil', en: 'Silty Soil', hi: 'गाद / सिल्टी मिट्टी', bn: 'পলিযুক্ত মাটি' },
  { id: 'Red & Laterite Soil', en: 'Red & Laterite Soil', hi: 'लाल और लैटेराइट मिट्टी', bn: 'লাল ও ল্যাটেরাইট মাটি' },
  { id: 'Black Cotton Soil', en: 'Black Cotton Soil', hi: 'काली कपास मिट्टी', bn: 'কালো এঁটেল মাটি' },
  { id: 'Peaty Organic Soil', en: 'Peaty / Organic Soil', hi: 'पीट / जैविक मिट्टी', bn: 'জৈব / পিট মাটি' },
];

const IRRIGATION_OPTIONS = [
  { id: 'Borewell / Tube Well', en: 'Borewell / Tube Well', hi: 'बोरवेल / नलकूप', bn: 'বোরওয়েল / নলকূপ' },
  { id: 'Drip Irrigation', en: 'Drip Irrigation', hi: 'ड्रिप / टपक सिंचाई', bn: 'ড্রিপ / বিন্দু সেচ' },
  { id: 'Sprinkler Irrigation', en: 'Sprinkler Irrigation', hi: 'स्प्रिंकलर / फव्वारा सिंचाई', bn: 'স্প্রিংকলার সেচ' },
  { id: 'Canal Irrigation', en: 'Canal Irrigation', hi: 'नहर सिंचाई', bn: 'খাল সেচ' },
  { id: 'Pond / Rainwater Harvesting', en: 'Pond / Rainwater Harvesting', hi: 'तालाब / वर्षा जल संचयन', bn: 'পুকুর / বৃষ্টির জল সংরক্ষণ' },
  { id: 'River / Lift Irrigation', en: 'River / Lift Irrigation', hi: 'नदी / लिफ्ट सिंचाई', bn: 'নদী / লিফট সেচ' },
  { id: 'Rainfed', en: 'Rainfed (Monsoon)', hi: 'वर्षा आधारित', bn: 'বর্ষানির্ভর' },
];

function parseMultiValues(raw) {
  if (Array.isArray(raw)) return raw.map((s) => String(s).trim()).filter(Boolean);
  return String(raw || '').split(',').map((s) => s.trim()).filter(Boolean);
}

function isOptionSelected(selectedList, opt) {
  const lowerSet = new Set(selectedList.map((s) => s.toLowerCase()));
  return (
    lowerSet.has(opt.id.toLowerCase()) ||
    lowerSet.has(opt.en.toLowerCase()) ||
    lowerSet.has(opt.hi.toLowerCase()) ||
    lowerSet.has(opt.bn.toLowerCase())
  );
}

function MultiSelectField({ options, value, onChange, disabled, language }) {
  const selectedList = parseMultiValues(value);

  const toggleOption = (opt) => {
    if (disabled) return;
    const exists = isOptionSelected(selectedList, opt);
    let next;
    if (exists) {
      const targets = new Set([opt.id, opt.en, opt.hi, opt.bn].map((x) => x.toLowerCase()));
      next = selectedList.filter((item) => !targets.has(item.toLowerCase()));
    } else {
      next = [...selectedList, opt.id];
    }
    onChange(next.join(', '));
  };

  return (
    <div className="flex flex-wrap gap-1.5 pt-1">
      {options.map((opt) => {
        const active = isOptionSelected(selectedList, opt);
        const label = opt[language] || opt.en;
        return (
          <button
            key={opt.id}
            type="button"
            disabled={disabled}
            onClick={() => toggleOption(opt)}
            className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition flex items-center gap-1 ${
              active
                ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                : 'bg-gray-50 text-gray-700 border-gray-300 hover:bg-emerald-50 hover:border-emerald-400'
            } ${disabled ? 'opacity-80 cursor-default' : 'cursor-pointer'}`}
          >
            {active && <span>✓</span>}
            <span>{label}</span>
          </button>
        );
      })}
    </div>
  );
}

const mapUserToProfileData = (u) => {
  const fd = u?.farmDetails || {};
  const loc = fd.location || {};
  const userAddr = u?.address || loc.address || '';
  const parsedAddr = parseLocationParts(userAddr);
  const city = loc.city || parsedAddr.city || '';
  const district = loc.district || parsedAddr.district || '';
  const state = loc.state || parsedAddr.state || '';
  const locJoined = [city, district, state].filter(Boolean).join(', ');
  const rawLandSize = fd.landSize || fd.farmSize?.value || '';
  const rawDisplaySize = fd.displayLandSize || rawLandSize || '';

  return {
    userId: u?._id || u?.id || '',
    name: u?.name || '',
    email: u?.email || '',
    phone: u?.phone || u?.phoneNumber || '',
    address: userAddr || locJoined,
    farmName: fd.farmName || u?.farmName || '',
    landSize: rawLandSize ? String(rawLandSize) : '',
    displayLandSize: rawDisplaySize ? String(rawDisplaySize) : '',
    landUnit: fd.landUnit || fd.farmSize?.unit || 'acres',
    cropTypes: Array.isArray(fd.cropTypes)
      ? fd.cropTypes.join(', ')
      : fd.cropTypes || '',
    farmLocation: locJoined || userAddr,
    soilType: fd.soilType || '',
    irrigationType: fd.irrigationType || '',
  };
};

const isProfileComplete = (data) => {
  if (!data) return false;
  return Boolean(
    String(data.name || '').trim() &&
      String(data.email || '').trim() &&
      /^[0-9]{10,15}$/.test(String(data.phone || '').replace(/\D/g, '')) &&
      String(data.address || '').trim() &&
      String(data.farmName || '').trim() &&
      Number(data.landSize) > 0 &&
      String(data.cropTypes || '').trim() &&
      String(data.soilType || '').trim() &&
      String(data.irrigationType || '').trim()
  );
};

const Profile = () => {
  const { language } = useLanguage();
  const { user, setUserData } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  const isOnboardingQuery = new URLSearchParams(location.search).get('onboarding') === '1';
  const requiresCompletion = isOnboardingQuery || user?.profileCompleted === false;

  const [isEditing, setIsEditing] = useState(requiresCompletion);
  const [saving, setSaving] = useState(false);
  const [fetchingAddress, setFetchingAddress] = useState(false);
  const autoFetchTriedRef = useRef(false);

  const [profileData, setProfileData] = useState(() => {
    if (user) return mapUserToProfileData(user);
    const saved = localStorage.getItem('agrisathi_profile');
    if (saved) {
      try {
        return JSON.parse(saved);
      } catch (_) {}
    }
    return mapUserToProfileData({});
  });

  const autoFetchAddress = useCallback(
    async ({ silent = false } = {}) => {
      setFetchingAddress(true);
      try {
        const coords = await new Promise((resolve, reject) => {
          if (!navigator.geolocation) {
            reject(new Error('Geolocation not supported'));
            return;
          }
          navigator.geolocation.getCurrentPosition(
            (pos) => resolve({ lat: pos.coords.latitude, lon: pos.coords.longitude }),
            (err) => reject(err),
            { timeout: 8000, enableHighAccuracy: false }
          );
        });

        let formattedAddress = '';
        try {
          const geoRes = await fetch(
            `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${coords.lat}&lon=${coords.lon}&accept-language=${language || 'en'}`
          );
          if (geoRes.ok) {
            const geoData = await geoRes.json();
            const a = geoData.address || {};
            const parts = [
              a.village || a.town || a.city || a.suburb || a.county,
              a.state_district || a.district,
              a.state,
              a.postcode,
              a.country,
            ].filter(Boolean);
            formattedAddress = parts.length > 0 ? parts.join(', ') : (geoData.display_name || '');
          }
        } catch (_) {}

        if (!formattedAddress) {
          const weatherFallback = await dataBridgeService.getAutoLocationAndWeather();
          if (weatherFallback?.city || weatherFallback?.district || weatherFallback?.state) {
            formattedAddress = [
              weatherFallback.city,
              weatherFallback.district,
              weatherFallback.state,
            ]
              .filter(Boolean)
              .join(', ');
          }
        }

        if (formattedAddress) {
          const { city, district, state } = parseLocationParts(formattedAddress);
          const locJoined = [city, district, state].filter(Boolean).join(', ');
          setProfileData((prev) => ({
            ...prev,
            address: formattedAddress,
            farmLocation: locJoined || formattedAddress,
          }));
          if (!silent) {
            toast.success(
              tr(
                language,
                'আপনার ঠিকানা স্বয়ংক্রিয়ভাবে পাওয়া গেছে!',
                'आपका पता स्वचालित रूप से प्राप्त हो गया है!',
                'Address auto-fetched successfully!'
              )
            );
          }
        } else if (!silent) {
          toast.info(
            tr(
              language,
              'ঠিকানা স্বয়ংক্রিয়ভাবে পাওয়া যায়নি, অনুগ্রহ করে হাতে লিখুন।',
              'पता स्वतः प्राप्त नहीं हो सका, कृपया मैन्युअल रूप से दर्ज करें।',
              'Could not auto-detect full address. Please enter it manually.'
            )
          );
        }
      } catch (_) {
        if (!silent) {
          toast.info(
            tr(
              language,
              'লোকেশন অনুমতি পাওয়া যায়নি। অনুগ্রহ করে ঠিকানা লিখুন।',
              'लोकेशन अनुमति नहीं मिली। कृपया अपना पता दर्ज करें।',
              'Location permission denied or unavailable. Please enter your address.'
            )
          );
        }
      } finally {
        setFetchingAddress(false);
      }
    },
    [language]
  );

  // Sync user details from backend /auth/me on mount
  useEffect(() => {
    let cancelled = false;
    const fetchUserProfile = async () => {
      try {
        const res = await fetch(`${API_BASE}/auth/me`, { headers: getAuthHeaders() });
        const data = await res.json();
        const u = data.user || data.data?.user;
        if (!cancelled && u) {
          const mapped = mapUserToProfileData(u);
          setProfileData(mapped);
          syncUserProfileToLocal(u);

          const needsEdit = isOnboardingQuery || u.profileCompleted === false || !isProfileComplete(mapped);
          if (needsEdit) {
            setIsEditing(true);
          }
          if (!mapped.address && !autoFetchTriedRef.current) {
            autoFetchTriedRef.current = true;
            autoFetchAddress({ silent: true });
          }
          return;
        }
      } catch (_) {}

      if (!cancelled && user) {
        const mapped = mapUserToProfileData(user);
        setProfileData(mapped);
        if (isOnboardingQuery || user.profileCompleted === false || !isProfileComplete(mapped)) {
          setIsEditing(true);
        }
        if (!mapped.address && !autoFetchTriedRef.current) {
          autoFetchTriedRef.current = true;
          autoFetchAddress({ silent: true });
        }
      }
    };
    fetchUserProfile();
    return () => {
      cancelled = true;
    };
  }, [isOnboardingQuery]);

  const handleSaveProfile = async (e) => {
    e.preventDefault();

    const cleanName = String(profileData.name || '').trim();
    const cleanEmail = String(profileData.email || '').trim();
    const cleanPhone = String(profileData.phone || '').replace(/\D/g, '');
    const cleanAddress = String(profileData.address || '').trim();
    const cleanFarmName = String(profileData.farmName || '').trim();
    const unitId = profileData.landUnit || 'acres';
    const rawQty = profileData.displayLandSize ?? profileData.landSize ?? '';
    const acresVal = convertToAcres(rawQty, unitId) || Number(rawQty) || 0;
    const cleanCrops = String(profileData.cropTypes || '').trim();
    const cleanSoil = String(profileData.soilType || '').trim();
    const cleanIrrigation = String(profileData.irrigationType || '').trim();

    if (
      !cleanName ||
      !cleanEmail ||
      !/^[0-9]{10,15}$/.test(cleanPhone) ||
      !cleanAddress ||
      !cleanFarmName ||
      !rawQty ||
      acresVal <= 0 ||
      !cleanCrops ||
      !cleanSoil ||
      !cleanIrrigation
    ) {
      toast.error(
        tr(
          language,
          'সব তথ্য পূরণ করা বাধ্যতামূলক (সঠিক নাম, ইমেইল, ১০-১৫ সংখ্যার ফোন, ঠিকানা, খামারের নাম, জমির পরিমাণ, ফসল, মাটির ধরন এবং সেচ ব্যবস্থা)।',
          'सभी विवरण भरना अनिवार्य है (सही नाम, ईमेल, 10-15 अंकों का फ़ोन, पता, खेत का नाम, भूमि का आकार, फ़सल, मिट्टी और सिंचाई प्रणाली)।',
          'All details are mandatory (valid name, email, 10-15 digit phone, address, farm name, land size > 0, crop types, soil type, and irrigation system).'
        )
      );
      return;
    }

    setSaving(true);
    const { city, district, state } = parseLocationParts(cleanAddress);
    const computedLocation = [city, district, state].filter(Boolean).join(', ') || cleanAddress;

    const finalProfile = {
      ...profileData,
      name: cleanName,
      email: cleanEmail,
      phone: cleanPhone,
      address: cleanAddress,
      farmName: cleanFarmName,
      landUnit: unitId,
      displayLandSize: String(rawQty),
      landSize: String(acresVal),
      cropTypes: cleanCrops,
      soilType: cleanSoil,
      irrigationType: cleanIrrigation,
      farmLocation: computedLocation,
      profileCompleted: true,
    };

    try {
      const res = await fetch(`${API_BASE}/auth/profile`, {
        method: 'PUT',
        headers: getAuthHeaders(),
        body: JSON.stringify({
          name: cleanName,
          email: cleanEmail,
          phone: cleanPhone,
          address: cleanAddress,
          farmDetails: {
            farmName: cleanFarmName,
            landSize: String(acresVal),
            displayLandSize: String(rawQty),
            landUnit: unitId,
            cropTypes: cleanCrops,
            soilType: cleanSoil,
            irrigationType: cleanIrrigation,
            location: { address: cleanAddress, city, district, state },
          },
        }),
      });

      const data = await res.json().catch(() => ({}));

      if (res.ok && (data.success || data.status === 'success')) {
        const updatedUser = data.user || data.data?.user;
        if (updatedUser && setUserData) {
          setUserData(updatedUser);
          setProfileData(mapUserToProfileData(updatedUser));
        } else {
          localStorage.setItem('agrisathi_profile', JSON.stringify(finalProfile));
          saveFarmerSectionInput('profile', finalProfile);
          window.dispatchEvent(new Event('profileUpdated'));
          window.dispatchEvent(new Event('storage'));
          setProfileData(finalProfile);
        }
        setIsEditing(false);
        toast.success(
          tr(
            language,
            'প্রোফাইল তথ্য সফলভাবে সংরক্ষণ করা হয়েছে!',
            'प्रोफ़ाइल जानकारी सफलतापूर्वक सहेजी गई!',
            'Profile updated successfully!'
          )
        );
        if (isOnboardingQuery) {
          navigate('/profile', { replace: true });
        }
      } else {
        toast.error(
          data.message ||
            data.error ||
            tr(
              language,
              'প্রোফাইল সংরক্ষণ করা যায়নি। অনুগ্রহ করে আবার চেষ্টা করুন।',
              'प्रोफ़ाइल सहेजी नहीं जा सकी। कृपया पुनः प्रयास करें।',
              'Failed to save profile. Please try again.'
            )
        );
      }
    } catch (_) {
      toast.error(
        tr(
          language,
          'সার্ভারের সাথে সংযোগ ব্যর্থ হয়েছে। অনুগ্রহ করে আবার চেষ্টা করুন।',
          'सर्वर से कनेक्शन विफल रहा। कृपया पुनः प्रयास करें।',
          'Network error while saving profile. Please try again.'
        )
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      {/* Onboarding Mandatory Notice */}
      {(requiresCompletion || !isProfileComplete(profileData)) && (
        <div className="bg-amber-50 border border-amber-300 text-amber-900 rounded-2xl p-4 flex items-start gap-3 shadow-sm">
          <AlertCircle className="w-5 h-5 text-amber-600 flex-shrink-0 mt-0.5" />
          <div className="text-xs md:text-sm">
            <p className="font-bold">
              {tr(
                language,
                'প্রোফাইল সম্পূর্ণ করুন (সব তথ্য বাধ্যতামূলক)',
                'अपनी प्रोफ़ाइल पूरी करें (सभी विवरण अनिवार्य हैं)',
                'Complete Your Farmer Profile (All Details Mandatory)'
              )}
            </p>
            <p className="text-amber-800 mt-0.5">
              {tr(
                language,
                'এগ্রিসাথীর সব সুবিধা ব্যবহার করতে অনুগ্রহ করে নিচের সব ব্যক্তিগত ও খামারের তথ্য পূরণ করে সংরক্ষণ করুন। আপনার ঠিকানা স্বয়ংক্রিয়ভাবে নেওয়া হচ্ছে।',
                'एग्रीसाथी की सभी सुविधाओं का उपयोग करने के लिए कृपया नीचे दिए गए सभी व्यक्तिगत और खेत के विवरण भरें और सहेजें। आपका पता स्वतः प्राप्त किया जा रहा है।',
                'Please fill in and save all personal and farm details below to continue. Your address is auto-fetched via GPS.'
              )}
            </p>
          </div>
        </div>
      )}

      {/* High-Contrast Header Banner */}
      <div className="bg-gradient-to-r from-emerald-800 via-green-700 to-teal-800 rounded-2xl p-6 text-white shadow-xl flex flex-col md:flex-row items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="w-16 h-16 rounded-2xl bg-white/10 backdrop-blur flex items-center justify-center border border-white/20 font-bold text-2xl text-emerald-200">
            {profileData.name ? profileData.name[0].toUpperCase() : 'F'}
          </div>
          <div>
            <h1 className="text-2xl md:text-3xl font-bold tracking-tight">
              {profileData.name || tr(language, 'এগ্রিসাথী কৃষক', 'एग्रीसाथी किसान', 'AgriSathi Farmer')}
            </h1>
            <p className="text-emerald-100 text-xs md:text-sm mt-0.5">
              📍 {profileData.farmLocation || profileData.address || tr(language, 'ঠিকানা যোগ করা হয়নি', 'पता नहीं जोड़ा गया', 'Address not set yet')} • 👨‍🌾{' '}
              {tr(language, 'যাচাইকৃত এগ্রিসাথী সদস্য', 'सत्यापित एग्रीसाथी सदस्य', 'Verified AgriSathi Member')}
            </p>
          </div>
        </div>

        {!requiresCompletion && (
          <button
            type="button"
            onClick={() => setIsEditing(!isEditing)}
            className="bg-white text-emerald-800 hover:bg-emerald-50 px-5 py-2.5 rounded-xl font-bold shadow transition flex items-center gap-2 text-xs"
          >
            {isEditing ? <X className="w-4 h-4 text-red-600" /> : <Edit3 className="w-4 h-4 text-emerald-700" />}
            {isEditing
              ? tr(language, 'সম্পাদনা বাতিল', 'संपादन रद्द करें', 'Cancel Editing')
              : tr(language, 'প্রোফাইল সম্পাদনা করুন', 'प्रोफ़ाइल संपादित करें', 'Edit Profile')}
          </button>
        )}
      </div>

      {/* Main Profile Form Card */}
      <form onSubmit={handleSaveProfile} className="space-y-6">
        {/* Section 1: Personal Details */}
        <div className="bg-white rounded-2xl p-6 shadow-sm border border-gray-200 space-y-4">
          <div className="flex items-center gap-2 border-b pb-3 text-gray-900 font-bold text-base">
            <User className="w-5 h-5 text-emerald-600" />
            <span>{tr(language, 'ব্যক্তিগত তথ্য', 'व्यक्तिगत जानकारी', 'Personal Information')}</span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div>
              <label className="font-bold text-gray-700 block mb-1">
                {tr(language, 'সম্পূর্ণ নাম', 'पूरा नाम', 'Full Name')} <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                required
                disabled={!isEditing}
                placeholder={tr(language, 'আপনার সম্পূর্ণ নাম লিখুন', 'अपना पूरा नाम दर्ज करें', 'Enter your full name')}
                value={profileData.name}
                onChange={(e) => setProfileData({ ...profileData, name: e.target.value })}
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm font-semibold text-gray-900 disabled:bg-gray-50 focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            <div>
              <label className="font-bold text-gray-700 block mb-1">
                {tr(language, 'ইমেইল ঠিকানা', 'ईमेल पता', 'Email Address')} <span className="text-red-500">*</span>
              </label>
              <input
                type="email"
                required
                disabled={!isEditing}
                placeholder={tr(language, 'আপনার ইমেইল লিখুন', 'अपना ईमेल दर्ज करें', 'Enter your email address')}
                value={profileData.email}
                onChange={(e) => setProfileData({ ...profileData, email: e.target.value })}
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm font-semibold text-gray-900 disabled:bg-gray-50 focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            <div>
              <label className="font-bold text-gray-700 block mb-1">
                {tr(language, 'ফোন নম্বর', 'फ़ोन नंबर', 'Phone Number')} <span className="text-red-500">*</span>
              </label>
              <input
                type="tel"
                required
                disabled={!isEditing}
                placeholder={tr(language, '১০ সংখ্যার মোবাইল নম্বর', '10 अंकों का मोबाइल नंबर', '10-digit mobile number')}
                value={profileData.phone}
                onChange={(e) => setProfileData({ ...profileData, phone: e.target.value })}
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm font-semibold text-gray-900 disabled:bg-gray-50 focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="font-bold text-gray-700">
                  {tr(language, 'ঠিকানা', 'पता', 'Address')} <span className="text-red-500">*</span>
                </label>
                {isEditing && (
                  <button
                    type="button"
                    disabled={fetchingAddress}
                    onClick={() => autoFetchAddress({ silent: false })}
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 hover:text-emerald-800 disabled:opacity-60"
                  >
                    {fetchingAddress ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <MapPin className="w-3.5 h-3.5" />
                    )}
                    {fetchingAddress
                      ? tr(language, 'লোকেশন খোঁজা হচ্ছে...', 'स्थान खोजा जा रहा है...', 'Fetching...')
                      : tr(language, 'স্বয়ংক্রিয় ঠিকানা নিন', 'स्वतः पता प्राप्त करें', 'Auto-Fetch Address')}
                  </button>
                )}
              </div>
              <input
                type="text"
                required
                disabled={!isEditing}
                placeholder={tr(
                  language,
                  'গ্রাম/শহর, জেলা, রাজ্য',
                  'गाँव/शहर, जिला, राज्य',
                  'Village/City, District, State'
                )}
                value={profileData.address}
                onChange={(e) => setProfileData({ ...profileData, address: e.target.value })}
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm font-semibold text-gray-900 disabled:bg-gray-50 focus:ring-2 focus:ring-emerald-500"
              />
            </div>
          </div>
        </div>

        {/* Section 2: Farm Details */}
        <div className="bg-white rounded-2xl p-6 shadow-sm border border-gray-200 space-y-4">
          <div className="flex items-center gap-2 border-b pb-3 text-gray-900 font-bold text-base">
            <Sprout className="w-5 h-5 text-emerald-600" />
            <span>{tr(language, 'খামার ও চাষের বিবরণ', 'खेत और कृषि विवरण', 'Farm & Cultivation Details')}</span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div>
              <label className="font-bold text-gray-700 block mb-1">
                {tr(language, 'খামারের নাম', 'खेत का नाम', 'Farm Name')} <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                required
                disabled={!isEditing}
                placeholder={tr(language, 'যেমন: সবুজ বাংলা খামার', 'जैसे: हरित कृषि फार्म', 'e.g., Green Valley Farm')}
                value={profileData.farmName}
                onChange={(e) => setProfileData({ ...profileData, farmName: e.target.value })}
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm font-semibold text-gray-900 disabled:bg-gray-50 focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            <div>
              <label className="font-bold text-gray-700 block mb-1">
                {tr(language, 'জমির পরিমাণ ও একক', 'भूमि का आकार और इकाई', 'Land Size & Regional Unit')}{' '}
                <span className="text-red-500">*</span>
              </label>
              <div className="flex gap-2">
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  disabled={!isEditing}
                  placeholder="1.0"
                  value={profileData.displayLandSize ?? profileData.landSize}
                  onChange={(e) => {
                    const qty = e.target.value;
                    const acres = convertToAcres(qty, profileData.landUnit || 'acres');
                    setProfileData({
                      ...profileData,
                      displayLandSize: qty,
                      landSize: acres ? String(acres) : qty,
                    });
                  }}
                  className="w-1/2 border border-gray-300 rounded-lg px-3 py-2 text-sm font-semibold text-gray-900 disabled:bg-gray-50 focus:ring-2 focus:ring-emerald-500"
                />
                <select
                  disabled={!isEditing}
                  value={profileData.landUnit || 'acres'}
                  onChange={(e) => {
                    const nextUnit = e.target.value;
                    const qty = profileData.displayLandSize ?? profileData.landSize ?? '1';
                    const acres = convertToAcres(qty, nextUnit);
                    setProfileData({
                      ...profileData,
                      landUnit: nextUnit,
                      landSize: acres ? String(acres) : qty,
                    });
                  }}
                  className="w-1/2 border border-gray-300 rounded-lg px-2 py-2 text-xs font-semibold text-gray-900 disabled:bg-gray-50 focus:ring-2 focus:ring-emerald-500"
                >
                  {INDIAN_LAND_UNITS.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.label[language] || u.label.en}
                    </option>
                  ))}
                </select>
              </div>
              <p className="text-[11px] text-emerald-700 mt-1 font-medium">
                {tr(language, 'সমতুল্য:', 'समतुल्य:', 'Normalized:')} {profileData.landSize || 0}{' '}
                {tr(language, 'একর', 'एकड़', 'Acres')}
              </p>
            </div>

            <div className="md:col-span-2">
              <label className="font-bold text-gray-700 block mb-1">
                {tr(language, 'ফসলের ধরন (একাধিক নির্বাচন করুন)', 'फ़सलों के प्रकार (एक या अधिक चुनें)', 'Crop Types Cultivated (Select one or more)')}{' '}
                <span className="text-red-500">*</span>
              </label>
              <MultiSelectField
                options={CROP_OPTIONS}
                value={profileData.cropTypes}
                onChange={(val) => setProfileData({ ...profileData, cropTypes: val })}
                disabled={!isEditing}
                language={language}
              />
            </div>

            <div className="md:col-span-2">
              <label className="font-bold text-gray-700 block mb-1">
                {tr(language, 'মাটির ধরন (একাধিক নির্বাচন করুন)', 'मिट्टी का प्रकार (एक या अधिक चुनें)', 'Soil Type (Select one or more)')}{' '}
                <span className="text-red-500">*</span>
              </label>
              <MultiSelectField
                options={SOIL_OPTIONS}
                value={profileData.soilType}
                onChange={(val) => setProfileData({ ...profileData, soilType: val })}
                disabled={!isEditing}
                language={language}
              />
            </div>

            <div className="md:col-span-2">
              <label className="font-bold text-gray-700 block mb-1">
                {tr(language, 'সেচ ব্যবস্থা (একাধিক নির্বাচন করুন)', 'सिंचाई प्रणाली (एक या अधिक चुनें)', 'Irrigation Infrastructure (Select one or more)')}{' '}
                <span className="text-red-500">*</span>
              </label>
              <MultiSelectField
                options={IRRIGATION_OPTIONS}
                value={profileData.irrigationType}
                onChange={(val) => setProfileData({ ...profileData, irrigationType: val })}
                disabled={!isEditing}
                language={language}
              />
            </div>
          </div>
        </div>

        {isEditing && (
          <div className="flex justify-end gap-3 pt-2">
            {!requiresCompletion && (
              <button
                type="button"
                onClick={() => setIsEditing(false)}
                className="px-5 py-2.5 border border-gray-300 rounded-xl text-xs font-bold text-gray-700 hover:bg-gray-50"
              >
                {tr(language, 'বাতিল', 'रद्द करें', 'Cancel')}
              </button>
            )}
            <button
              type="submit"
              disabled={saving}
              className="px-6 py-2.5 bg-emerald-600 text-white rounded-xl text-xs font-bold shadow hover:bg-emerald-700 flex items-center gap-2 disabled:opacity-60"
            >
              <Save className="w-4 h-4" />
              {saving
                ? tr(language, 'সংরক্ষণ করা হচ্ছে...', 'सहेजा जा रहा है...', 'Saving...')
                : tr(language, 'প্রোফাইল তথ্য সংরক্ষণ করুন', 'प्रोफ़ाइल विवरण सहेजें', 'Save Profile Details')}
            </button>
          </div>
        )}
      </form>
    </div>
  );
};

export default Profile;
