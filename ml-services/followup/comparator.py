from typing import Any, Dict, Optional
import cv2
import numpy as np


def _foliage_metrics(image_bytes: bytes) -> Optional[Dict[str, float]]:
    arr = np.frombuffer(image_bytes, dtype=np.uint8)
    bgr = cv2.imdecode(arr, cv2.IMREAD_COLOR)
    if bgr is None:
        return None

    bgr_resized = cv2.resize(bgr, (256, 256), interpolation=cv2.INTER_AREA)
    hsv = cv2.cvtColor(bgr_resized, cv2.COLOR_BGR2HSV)
    h, s, v = cv2.split(hsv)

    # Healthy green foliage proxy: hue [35..85] deg in OpenCV (70..170 deg standard)
    healthy_green = (h >= 35) & (h <= 85) & (s >= 35) & (v >= 30)
    # Chlorotic yellow + necrotic brown proxy: hue [8..34] deg
    stress_lesion = (h >= 8) & (h < 35) & (s >= 35) & (v >= 25)
    # Dark necrotic spots inside leaf region (saturated/low-v excluding pure background)
    total_foliage = healthy_green | stress_lesion

    foliage_px = int(np.count_nonzero(total_foliage))
    total_px = float(bgr_resized.shape[0] * bgr_resized.shape[1])

    green_ratio_of_frame = float(np.count_nonzero(healthy_green)) / total_px
    stress_ratio_of_foliage = (
        float(np.count_nonzero(stress_lesion)) / float(foliage_px)
        if foliage_px > 500
        else 0.0
    )
    mean_v = float(np.mean(v))

    return {
        "green_ratio_frame": round(green_ratio_of_frame, 4),
        "stress_ratio_foliage": round(stress_ratio_of_foliage, 4),
        "mean_brightness": round(mean_v, 2),
        "foliage_pixel_count": float(foliage_px),
    }


def compare_followup_images(
    baseline_bytes: bytes,
    followup_bytes: bytes,
    days_elapsed: Optional[int] = None,
    treatment_applied: Optional[str] = None,
    lang: str = "en",
) -> Dict[str, Any]:
    """
    Compares baseline vs. post-treatment follow-up plant photographs using objective
    color-space foliage indices. Never claims automatic pathogen cure from appearance alone.
    """
    m_base = _foliage_metrics(baseline_bytes)
    m_follow = _foliage_metrics(followup_bytes)

    if m_base is None or m_follow is None:
        return {
            "status": "INVALID_IMAGE",
            "message": "One or both uploaded images could not be decoded.",
        }

    brightness_diff = abs(m_follow["mean_brightness"] - m_base["mean_brightness"])
    green_delta = round(m_follow["green_ratio_frame"] - m_base["green_ratio_frame"], 4)
    stress_delta = round(m_follow["stress_ratio_foliage"] - m_base["stress_ratio_foliage"], 4)

    lang = lang if lang in {"en", "hi", "bn"} else "en"
    summary_i18n = {
        "INCONCLUSIVE_FRAMING": {
            "en": "Insufficient foliage area detected in one or both photographs for reliable visual comparison.",
            "hi": "विश्वसनीय तुलना के लिए एक या दोनों तस्वीरों में पर्याप्त पत्तियाँ दिखाई नहीं दे रही हैं।",
            "bn": "নির্ভরযোগ্য তুলনার জন্য এক বা উভয় ছবিতে পর্যাপ্ত পাতার অংশ শনাক্ত হয়নি।",
        },
        "INCONCLUSIVE_LIGHTING": {
            "en": f"Lighting changed substantially between baseline ({m_base['mean_brightness']}) and follow-up ({m_follow['mean_brightness']}). Retake under similar daylight conditions for reliable visual comparison.",
            "hi": f"प्रारंभिक ({m_base['mean_brightness']}) और फॉलो-अप ({m_follow['mean_brightness']}) तस्वीर के बीच रोशनी में बड़ा अंतर है। सही तुलना के लिए समान दिन की रोशनी में दोबारा फोटो लें।",
            "bn": f"আগের ({m_base['mean_brightness']}) এবং পরের ({m_follow['mean_brightness']}) ছবির আলোর তারতম্য অনেক বেশি। সঠিক তুলনার জন্য একই রকম দিনের আলোয় ছবি তুলুন।",
        },
        "APPEARS_IMPROVED": {
            "en": "Visual green foliage share increased and yellow/necrotic stress-hue ratio decreased compared to baseline.",
            "hi": "प्रारंभिक तस्वीर की तुलना में हरी पत्तियों का हिस्सा बढ़ा है और पीले/सूखे धब्बों का अनुपात कम हुआ है।",
            "bn": "আগের ছবির তুলনায় সবুজ পাতার অংশ বেড়েছে এবং হলুদ/ক্ষতিগ্রস্ত দাগের অনুপাত কমেছে।",
        },
        "APPEARS_WORSE": {
            "en": "Yellow/necrotic stress-hue ratio increased or healthy green foliage decreased; symptoms appear to have progressed.",
            "hi": "पीले/सूखे धब्बों का अनुपात बढ़ा है या हरी पत्तियां कम हुई हैं; लक्षण बढ़ते हुए दिख रहे हैं।",
            "bn": "হলুদ/ক্ষতিগ্রস্ত দাগের অনুপাত বেড়েছে বা সবুজ অংশ কমেছে; রোগের লক্ষণ বেড়েছে বলে মনে হচ্ছে।",
        },
        "UNCHANGED": {
            "en": "Visual foliage indices show minimal change compared to the baseline photograph.",
            "hi": "प्रारंभिक तस्वीर की तुलना में पत्तियों की दृश्य स्थिति में बहुत कम बदलाव दिख रहा है।",
            "bn": "আগের ছবির তুলনায় পাতার দৃশ্যমান সূচকে তেমন কোনো পরিবর্তন দেখা যায়নি।",
        },
    }

    if m_base["foliage_pixel_count"] < 500 or m_follow["foliage_pixel_count"] < 500:
        outcome = "INCONCLUSIVE_FRAMING"
    elif brightness_diff > 65.0:
        outcome = "INCONCLUSIVE_LIGHTING"
    elif stress_delta <= -0.05 and green_delta >= 0.03:
        outcome = "APPEARS_IMPROVED"
    elif stress_delta >= 0.05 or green_delta <= -0.05:
        outcome = "APPEARS_WORSE"
    else:
        outcome = "UNCHANGED"
    summary = summary_i18n[outcome][lang]

    caution_by_lang = {
        "en": "Important: Visual improvement in a photograph does NOT prove pathogen eradication or confirm that a treatment worked. Inspect new upper leaves, stems, and leaf undersides, and consult a local KVK expert if lesions persist.",
        "hi": "महत्वपूर्ण: तस्वीर में दिखने वाला दृश्य सुधार यह प्रमाणित नहीं करता कि रोग पूरी तरह समाप्त हो गया है। नई पत्तियों और निचली सतह की जांच जारी रखें और लक्षण बने रहने पर कृषि विज्ञान केंद्र (KVK) से संपर्क करें।",
        "bn": "গুরুত্বপূর্ণ: ছবিতে দৃশ্যমান উন্নতি মানেই রোগ সম্পূর্ণ নির্মূল হয়েছে তা নয়। নতুন কচি পাতা ও পাতার নিচের পিঠ পরীক্ষা করুন এবং সমস্যা থাকলে KVK বিশেষজ্ঞের পরামর্শ নিন।",
    }

    return {
        "outcome": outcome,
        "summary": summary,
        "caution": caution_by_lang.get(lang, caution_by_lang["en"]),
        "days_elapsed": days_elapsed,
        "treatment_applied": treatment_applied,
        "baseline_metrics": m_base,
        "followup_metrics": m_follow,
        "deltas": {
            "green_ratio_delta": green_delta,
            "stress_ratio_delta": stress_delta,
            "brightness_delta": round(m_follow["mean_brightness"] - m_base["mean_brightness"], 2),
        },
    }
