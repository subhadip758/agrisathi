"""
Canonical label standardization across PlantDoc, PlantVillage, AgML Rice/Eggplant/Mango, and Imagenette2-320.
Never merges datasets blindly: every raw folder name maps explicitly to verified taxonomy or OOD/non-plant.
"""
from typing import Optional, Tuple


# Returns: (is_plant, is_supported_crop, crop_slug, health_status, disease_slug)
PLANTVILLAGE_MAP: dict[str, Tuple[bool, bool, str, str, str]] = {
    "Tomato___healthy": (True, True, "tomato", "HEALTHY", "tomato__healthy"),
    "Tomato___Early_blight": (True, True, "tomato", "DISEASED", "tomato__early_blight"),
    "Tomato___Late_blight": (True, True, "tomato", "DISEASED", "tomato__late_blight"),
    "Tomato___Bacterial_spot": (True, True, "tomato", "DISEASED", "tomato__bacterial_spot"),
    "Tomato___Septoria_leaf_spot": (True, True, "tomato", "DISEASED", "tomato__septoria_leaf_spot"),
    "Tomato___Leaf_Mold": (True, True, "tomato", "DISEASED", "tomato__leaf_mold"),
    "Tomato___Tomato_Yellow_Leaf_Curl_Virus": (True, True, "tomato", "DISEASED", "tomato__yellow_leaf_curl_virus"),
    "Tomato___Tomato_mosaic_virus": (True, True, "tomato", "DISEASED", "tomato__mosaic_virus"),
    "Tomato___Target_Spot": (True, True, "tomato", "DISEASED", "tomato__target_spot"),
    "Tomato___Spider_mites Two-spotted_spider_mite": (True, True, "tomato", "DISEASED", "tomato__spider_mites"),

    "Potato___healthy": (True, True, "potato", "HEALTHY", "potato__healthy"),
    "Potato___Early_blight": (True, True, "potato", "DISEASED", "potato__early_blight"),
    "Potato___Late_blight": (True, True, "potato", "DISEASED", "potato__late_blight"),

    "Pepper,_bell___healthy": (True, True, "chilli_pepper", "HEALTHY", "chilli_pepper__healthy"),
    "Pepper,_bell___Bacterial_spot": (True, True, "chilli_pepper", "DISEASED", "chilli_pepper__bacterial_spot"),

    "Corn_(maize)___healthy": (True, True, "maize", "HEALTHY", "maize__healthy"),
    "Corn_(maize)___Northern_Leaf_Blight": (True, True, "maize", "DISEASED", "maize__northern_leaf_blight"),
    "Corn_(maize)___Common_rust_": (True, True, "maize", "DISEASED", "maize__common_rust"),
    "Corn_(maize)___Cercospora_leaf_spot Gray_leaf_spot": (True, True, "maize", "DISEASED", "maize__gray_leaf_spot"),
    "Corn___healthy": (True, True, "maize", "HEALTHY", "maize__healthy"),
    "Corn___Northern_Leaf_Blight": (True, True, "maize", "DISEASED", "maize__northern_leaf_blight"),
    "Corn___Common_rust": (True, True, "maize", "DISEASED", "maize__common_rust"),
    "Corn___Cercospora_leaf_spot Gray_leaf_spot": (True, True, "maize", "DISEASED", "maize__gray_leaf_spot"),

    "Apple___healthy": (True, True, "apple", "HEALTHY", "apple__healthy"),
    "Apple___Apple_scab": (True, True, "apple", "DISEASED", "apple__scab"),
    "Apple___Black_rot": (True, True, "apple", "DISEASED", "apple__black_rot"),
    "Apple___Cedar_apple_rust": (True, True, "apple", "DISEASED", "apple__cedar_apple_rust"),

    "Grape___healthy": (True, True, "grape", "HEALTHY", "grape__healthy"),
    "Grape___Black_rot": (True, True, "grape", "DISEASED", "grape__black_rot"),
    "Grape___Esca_(Black_Measles)": (True, True, "grape", "DISEASED", "grape__esca"),
    "Grape___Leaf_blight_(Isariopsis_Leaf_Spot)": (True, True, "grape", "DISEASED", "grape__leaf_blight"),

    # Unsupported crops in PlantVillage -> preserved for OOD Unsupported Crop evaluation
    "Blueberry___healthy": (True, False, "unsupported_blueberry", "HEALTHY", "unsupported"),
    "Cherry_(including_sour)___healthy": (True, False, "unsupported_cherry", "HEALTHY", "unsupported"),
    "Cherry_(including_sour)___Powdery_mildew": (True, False, "unsupported_cherry", "DISEASED", "unsupported"),
    "Cherry___healthy": (True, False, "unsupported_cherry", "HEALTHY", "unsupported"),
    "Cherry___Powdery_mildew": (True, False, "unsupported_cherry", "DISEASED", "unsupported"),
    "Orange___Haunglongbing_(Citrus_greening)": (True, False, "unsupported_orange", "DISEASED", "unsupported"),
    "Peach___healthy": (True, False, "unsupported_peach", "HEALTHY", "unsupported"),
    "Peach___Bacterial_spot": (True, False, "unsupported_peach", "DISEASED", "unsupported"),
    "Raspberry___healthy": (True, False, "unsupported_raspberry", "HEALTHY", "unsupported"),
    "Soybean___healthy": (True, False, "unsupported_soybean", "HEALTHY", "unsupported"),
    "Squash___Powdery_mildew": (True, False, "unsupported_squash", "DISEASED", "unsupported"),
    "Strawberry___healthy": (True, False, "unsupported_strawberry", "HEALTHY", "unsupported"),
    "Strawberry___Leaf_scorch": (True, False, "unsupported_strawberry", "DISEASED", "unsupported"),
}


PLANTDOC_MAP: dict[str, Tuple[bool, bool, str, str, str]] = {
    "Tomato leaf": (True, True, "tomato", "HEALTHY", "tomato__healthy"),
    "Tomato Early blight leaf": (True, True, "tomato", "DISEASED", "tomato__early_blight"),
    "Tomato leaf late blight": (True, True, "tomato", "DISEASED", "tomato__late_blight"),
    "Tomato leaf bacterial spot": (True, True, "tomato", "DISEASED", "tomato__bacterial_spot"),
    "Tomato Septoria leaf spot": (True, True, "tomato", "DISEASED", "tomato__septoria_leaf_spot"),
    "Tomato mold leaf": (True, True, "tomato", "DISEASED", "tomato__leaf_mold"),
    "Tomato leaf yellow virus": (True, True, "tomato", "DISEASED", "tomato__yellow_leaf_curl_virus"),
    "Tomato leaf mosaic virus": (True, True, "tomato", "DISEASED", "tomato__mosaic_virus"),
    "Tomato two spotted spider mites leaf": (True, True, "tomato", "DISEASED", "tomato__spider_mites"),

    "Potato leaf": (True, True, "potato", "HEALTHY", "potato__healthy"),
    "Potato leaf early blight": (True, True, "potato", "DISEASED", "potato__early_blight"),
    "Potato leaf late blight": (True, True, "potato", "DISEASED", "potato__late_blight"),

    "Bell_pepper leaf": (True, True, "chilli_pepper", "HEALTHY", "chilli_pepper__healthy"),
    "Bell_pepper leaf spot": (True, True, "chilli_pepper", "DISEASED", "chilli_pepper__bacterial_spot"),

    "Corn leaf blight": (True, True, "maize", "DISEASED", "maize__northern_leaf_blight"),
    "Corn rust leaf": (True, True, "maize", "DISEASED", "maize__common_rust"),
    "Corn Gray leaf spot": (True, True, "maize", "DISEASED", "maize__gray_leaf_spot"),

    "Apple leaf": (True, True, "apple", "HEALTHY", "apple__healthy"),
    "Apple Scab Leaf": (True, True, "apple", "DISEASED", "apple__scab"),
    "Apple rust leaf": (True, True, "apple", "DISEASED", "apple__cedar_apple_rust"),

    "grape leaf": (True, True, "grape", "HEALTHY", "grape__healthy"),
    "grape leaf black rot": (True, True, "grape", "DISEASED", "grape__black_rot"),

    # Unsupported crops in PlantDoc -> real field OOD test cases
    "Blueberry leaf": (True, False, "unsupported_blueberry", "HEALTHY", "unsupported"),
    "Cherry leaf": (True, False, "unsupported_cherry", "HEALTHY", "unsupported"),
    "Peach leaf": (True, False, "unsupported_peach", "HEALTHY", "unsupported"),
    "Raspberry leaf": (True, False, "unsupported_raspberry", "HEALTHY", "unsupported"),
    "Soyabean leaf": (True, False, "unsupported_soybean", "HEALTHY", "unsupported"),
    "Squash Powdery mildew leaf": (True, False, "unsupported_squash", "DISEASED", "unsupported"),
    "Strawberry leaf": (True, False, "unsupported_strawberry", "HEALTHY", "unsupported"),
}


RICE_MAP: dict[str, Tuple[bool, bool, str, str, str]] = {
    "Bacterialblight": (True, True, "rice", "DISEASED", "rice__bacterial_leaf_blight"),
    "Blast": (True, True, "rice", "DISEASED", "rice__blast"),
    "Brownspot": (True, True, "rice", "DISEASED", "rice__brown_spot"),
    "Tungro": (True, True, "rice", "DISEASED", "rice__tungro"),
    "Healthy": (True, True, "rice", "HEALTHY", "rice__healthy"),
}


EGGPLANT_MAP: dict[str, Tuple[bool, bool, str, str, str]] = {
    "Fresh Eggplant Leaf": (True, True, "brinjal", "HEALTHY", "brinjal__healthy"),
    "Cercospora Leaf Spot": (True, True, "brinjal", "DISEASED", "brinjal__diseased"),
    "Leaf Wilt": (True, True, "brinjal", "DISEASED", "brinjal__diseased"),
    "Phytophthora Blight": (True, True, "brinjal", "DISEASED", "brinjal__diseased"),
    "Powdery Mildew": (True, True, "brinjal", "DISEASED", "brinjal__diseased"),
    "Tobacco Mosaic Virus": (True, True, "brinjal", "DISEASED", "brinjal__diseased"),
    "Aphids": (True, True, "brinjal", "DISEASED", "brinjal__diseased"),
    "Flea Beetles": (True, True, "brinjal", "DISEASED", "brinjal__diseased"),
}


MANGO_MAP: dict[str, Tuple[bool, bool, str, str, str]] = {
    "Healthy": (True, True, "mango", "HEALTHY", "mango__healthy"),
    "Anthracnose": (True, True, "mango", "DISEASED", "mango__anthracnose"),
    "Bacterial Canker": (True, True, "mango", "DISEASED", "mango__bacterial_canker"),
    "Cutting Weevil": (True, True, "mango", "DISEASED", "mango__cutting_weevil"),
    "Die Back": (True, True, "mango", "DISEASED", "mango__die_back"),
    "Gall Midge": (True, True, "mango", "DISEASED", "mango__gall_midge"),
    "Powdery Mildew": (True, True, "mango", "DISEASED", "mango__powdery_mildew"),
    "Sooty Mould": (True, True, "mango", "DISEASED", "mango__sooty_mould"),
}


def resolve_label(source_name: str, folder_name: str) -> Optional[Tuple[bool, bool, str, str, str]]:
    if source_name == "plantvillage":
        return PLANTVILLAGE_MAP.get(folder_name)
    if source_name == "plantdoc":
        return PLANTDOC_MAP.get(folder_name)
    if source_name in {"rice_india", "rice_healthy_bd"}:
        return RICE_MAP.get(folder_name)
    if source_name == "eggplant":
        return EGGPLANT_MAP.get(folder_name)
    if source_name == "mangoleafbd":
        return MANGO_MAP.get(folder_name)
    if source_name == "imagenette2":
        return (False, False, "non_plant", "NON_PLANT", "non_plant")
    return None
