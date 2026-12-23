#!/usr/bin/env python3
"""Add idempotent in-content TravelChinaPass cross-links to the old site."""

from __future__ import annotations

import argparse
import html
import re
import sys
import urllib.request
import xml.etree.ElementTree as ET
from pathlib import Path


SITE_BASE = "https://www.travelchinapass.com"
SITEMAP_URL = f"{SITE_BASE}/sitemap.xml"
SITEMAP_LOC_TAG = "{http://www.sitemaps.org/schemas/sitemap/0.9}loc"
LOCALES = ("en", "de", "es", "fr", "ja", "ko", "ru", "zh-CN")
LOCALE_DIRS = (
    (".", "en"),
    ("de", "de"),
    ("es", "es"),
    ("fr", "fr"),
    ("ja", "ja"),
    ("ko", "ko"),
    ("ru", "ru"),
    ("zh-CN", "zh-CN"),
    ("en", "en"),
)

CITY_PAGES = {
    "beijing",
    "shanghai",
    "xian",
    "guilin",
    "chengdu",
    "hangzhou",
    "suzhou",
    "guangzhou",
    "shenzhen",
    "chongqing",
    "zhangjiajie",
    "jiuzhaigou",
    "huangshan",
    "dali",
    "lijiang",
    "kunming",
    "xiamen",
    "nanjing",
    "yangtze",
    "greatwall",
}

CUISINE_PAGES = {
    "dim-sum": "cuisines/cantonese",
    "guoqiao-mixian": "cuisines/cantonese",
    "dumplings": "cuisines/jiangsu",
    "xiaolongbao": "cuisines/jiangsu",
    "hotpot": "cuisines/sichuan",
    "mapo-tofu": "cuisines/sichuan",
    "peking-duck": "cuisines/shandong",
}

CULTURE_PAGES = {
    "calligraphy": "culture/calligraphy",
    "tea": "culture/tea-ceremony",
    "opera": "culture/chinese-opera",
    "martialarts": "culture/tai-chi",
    "festivals": "culture/traditional-festivals",
    "gardens": "culture/gardens",
    "clothing": "culture/hanfu",
    "pottery": "culture/pottery",
    "silk": "culture/silk",
}

FALLBACK_CULTURE_PAGES = {
    "music",
    "architecture",
    "painting",
    "paper",
    "iching",
    "nanjiang",
}

SPECIAL_PAGES = {"index", "visa", "transport", "food", "language", "medicine"}

PAGE_TARGETS = {
    "index": "destinations",
    "visa": "visa",
    "transport": "transport",
    "food": "cuisines",
    "language": "phrasebook",
    "medicine": "medical-cards",
    **{page: f"destinations/{page}" for page in CITY_PAGES},
    **CUISINE_PAGES,
    **CULTURE_PAGES,
    **{page: "culture" for page in FALLBACK_CULTURE_PAGES},
}

assert len(PAGE_TARGETS) == 48
assert set(PAGE_TARGETS) == CITY_PAGES | set(CUISINE_PAGES) | set(CULTURE_PAGES) | FALLBACK_CULTURE_PAGES | SPECIAL_PAGES

HEADINGS = {
    "en": "Further reading",
    "de": "Weiterführende Informationen",
    "es": "Lecturas adicionales",
    "fr": "Pour aller plus loin",
    "ja": "関連情報",
    "ko": "더 읽어보기",
    "ru": "Дополнительные материалы",
    "zh-CN": "延伸阅读",
}

CITY_TEMPLATES = {
    "en": "{city} travel guide — top attractions, transport and practical tips",
    "de": "{city}: Reiseführer mit Sehenswürdigkeiten, Verkehr und praktischen Tipps",
    "es": "{city}: guía de viaje con atracciones, transporte y consejos prácticos",
    "fr": "{city} : guide de voyage, sites incontournables, transports et conseils pratiques",
    "ja": "{city}旅行ガイド：見どころ、交通、実用的なヒント",
    "ko": "{city} 여행 가이드: 주요 명소, 교통, 실용 팁",
    "ru": "Гид по {city}: главные достопримечательности, транспорт и полезные советы",
    "zh-CN": "{city}旅游指南：热门景点、交通与实用贴士",
}

CITY_NAMES = {
    "beijing": {"en": "Beijing", "de": "Peking", "es": "Pekín", "fr": "Pékin", "ja": "北京", "ko": "베이징", "ru": "Пекину", "zh-CN": "北京"},
    "shanghai": {"en": "Shanghai", "de": "Shanghai", "es": "Shanghái", "fr": "Shanghai", "ja": "上海", "ko": "상하이", "ru": "Шанхаю", "zh-CN": "上海"},
    "xian": {"en": "Xi'an", "de": "Xi'an", "es": "Xi'an", "fr": "Xi'an", "ja": "西安", "ko": "시안", "ru": "Сианю", "zh-CN": "西安"},
    "guilin": {"en": "Guilin", "de": "Guilin", "es": "Guilin", "fr": "Guilin", "ja": "桂林", "ko": "구이린", "ru": "Гуйлиню", "zh-CN": "桂林"},
    "chengdu": {"en": "Chengdu", "de": "Chengdu", "es": "Chengdu", "fr": "Chengdu", "ja": "成都", "ko": "청두", "ru": "Чэнду", "zh-CN": "成都"},
    "hangzhou": {"en": "Hangzhou", "de": "Hangzhou", "es": "Hangzhou", "fr": "Hangzhou", "ja": "杭州", "ko": "항저우", "ru": "Ханчжоу", "zh-CN": "杭州"},
    "suzhou": {"en": "Suzhou", "de": "Suzhou", "es": "Suzhou", "fr": "Suzhou", "ja": "蘇州", "ko": "쑤저우", "ru": "Сучжоу", "zh-CN": "苏州"},
    "guangzhou": {"en": "Guangzhou", "de": "Guangzhou", "es": "Cantón", "fr": "Guangzhou", "ja": "広州", "ko": "광저우", "ru": "Гуанчжоу", "zh-CN": "广州"},
    "shenzhen": {"en": "Shenzhen", "de": "Shenzhen", "es": "Shenzhen", "fr": "Shenzhen", "ja": "深圳", "ko": "선전", "ru": "Шэньчжэню", "zh-CN": "深圳"},
    "chongqing": {"en": "Chongqing", "de": "Chongqing", "es": "Chongqing", "fr": "Chongqing", "ja": "重慶", "ko": "충칭", "ru": "Чунцину", "zh-CN": "重庆"},
    "zhangjiajie": {"en": "Zhangjiajie", "de": "Zhangjiajie", "es": "Zhangjiajie", "fr": "Zhangjiajie", "ja": "張家界", "ko": "장자제", "ru": "Чжанцзяцзе", "zh-CN": "张家界"},
    "jiuzhaigou": {"en": "Jiuzhaigou", "de": "Jiuzhaigou", "es": "Jiuzhaigou", "fr": "Jiuzhaigou", "ja": "九寨溝", "ko": "주자이거우", "ru": "Цзючжайгоу", "zh-CN": "九寨沟"},
    "huangshan": {"en": "Huangshan", "de": "Huangshan", "es": "Huangshan", "fr": "Huangshan", "ja": "黄山", "ko": "황산", "ru": "Хуаншаню", "zh-CN": "黄山"},
    "dali": {"en": "Dali", "de": "Dali", "es": "Dali", "fr": "Dali", "ja": "大理", "ko": "다리", "ru": "Дали", "zh-CN": "大理"},
    "lijiang": {"en": "Lijiang", "de": "Lijiang", "es": "Lijiang", "fr": "Lijiang", "ja": "麗江", "ko": "리장", "ru": "Лицзяну", "zh-CN": "丽江"},
    "kunming": {"en": "Kunming", "de": "Kunming", "es": "Kunming", "fr": "Kunming", "ja": "昆明", "ko": "쿤밍", "ru": "Куньмину", "zh-CN": "昆明"},
    "xiamen": {"en": "Xiamen", "de": "Xiamen", "es": "Xiamen", "fr": "Xiamen", "ja": "厦門", "ko": "샤먼", "ru": "Сямыню", "zh-CN": "厦门"},
    "nanjing": {"en": "Nanjing", "de": "Nanjing", "es": "Nankín", "fr": "Nankin", "ja": "南京", "ko": "난징", "ru": "Нанкину", "zh-CN": "南京"},
    "yangtze": {"en": "Yangtze", "de": "Jangtsekiang", "es": "Yangtsé", "fr": "Yangtsé", "ja": "長江", "ko": "양쯔강", "ru": "реке Янцзы", "zh-CN": "长江"},
    "greatwall": {"en": "Great Wall", "de": "Chinesische Mauer", "es": "Gran Muralla", "fr": "Grande Muraille", "ja": "万里の長城", "ko": "만리장성", "ru": "Великой Китайской стене", "zh-CN": "长城"},
}

CUISINE_NAMES = {
    "dim-sum": {"en": "Cantonese dim sum", "de": "Kantonesisches Dim Sum", "es": "Dim sum cantonés", "fr": "Dim sum cantonais", "ja": "広東式点心", "ko": "광둥식 딤섬", "ru": "Кантонский димсам", "zh-CN": "广式点心"},
    "guoqiao-mixian": {"en": "Crossing-the-Bridge noodles", "de": "Über-die-Brücke-Nudeln", "es": "Fideos guoqiao mixian", "fr": "Nouilles guoqiao mixian", "ja": "過橋米線", "ko": "궈차오미셴", "ru": "Лапша гоцяо мисянь", "zh-CN": "过桥米线"},
    "dumplings": {"en": "Chinese dumplings", "de": "Chinesische Teigtaschen", "es": "Empanadillas chinas", "fr": "Dumplings chinois", "ja": "中国の餃子", "ko": "중국식 만두", "ru": "Китайские пельмени", "zh-CN": "中国饺子"},
    "xiaolongbao": {"en": "Xiaolongbao soup dumplings", "de": "Xiaolongbao-Suppenteigtaschen", "es": "Xiaolongbao", "fr": "Xiaolongbao", "ja": "小籠包", "ko": "샤오롱바오", "ru": "Сяолунбао", "zh-CN": "小笼包"},
    "hotpot": {"en": "Chinese hotpot", "de": "Chinesisches Hotpot", "es": "Hot pot chino", "fr": "Fondue chinoise (hot pot)", "ja": "中国の火鍋", "ko": "중국 훠궈", "ru": "Китайский хотпот", "zh-CN": "中国火锅"},
    "mapo-tofu": {"en": "Mapo tofu", "de": "Mapo Tofu", "es": "Mapo tofu", "fr": "Mapo tofu", "ja": "麻婆豆腐", "ko": "마파두부", "ru": "Мапо тофу", "zh-CN": "麻婆豆腐"},
    "peking-duck": {"en": "Peking duck", "de": "Pekingente", "es": "Pato pekinés", "fr": "Canard laqué de Pékin", "ja": "北京ダック", "ko": "베이징 카오야", "ru": "Утка по-пекински", "zh-CN": "北京烤鸭"},
}

CUISINE_TEMPLATES = {
    "en": "{topic}: regional flavors, ingredients and how to try it",
    "de": "{topic}: regionale Aromen, Zutaten und Tipps zum Probieren",
    "es": "{topic}: sabores regionales, ingredientes y claves de degustación",
    "fr": "{topic} : saveurs régionales, ingrédients et conseils de dégustation",
    "ja": "{topic}：地域の味わい、食材、食べ方のヒント",
    "ko": "{topic}: 지역의 맛, 재료, 맛보는 팁",
    "ru": "{topic}: региональные вкусы, ингредиенты и советы по дегустации",
    "zh-CN": "{topic}：地方风味、主要食材与品尝指南",
}

CULTURE_NAMES = {
    "calligraphy": {"en": "Chinese calligraphy", "de": "Chinesische Kalligrafie", "es": "Caligrafía china", "fr": "Calligraphie chinoise", "ja": "中国書道", "ko": "중국 서예", "ru": "Китайская каллиграфия", "zh-CN": "中国书法"},
    "tea": {"en": "Chinese tea ceremony", "de": "Chinesische Teezeremonie", "es": "Ceremonia del té china", "fr": "Cérémonie du thé chinoise", "ja": "中国の茶道", "ko": "중국 차 문화", "ru": "Китайская чайная церемония", "zh-CN": "中国茶道"},
    "opera": {"en": "Chinese opera", "de": "Chinesische Oper", "es": "Ópera china", "fr": "Opéra chinois", "ja": "中国の伝統演劇", "ko": "중국 전통 오페라", "ru": "Китайская опера", "zh-CN": "中国戏曲"},
    "martialarts": {"en": "Tai chi and Chinese martial arts", "de": "Tai Chi und chinesische Kampfkunst", "es": "Taichí y artes marciales chinas", "fr": "Tai-chi et arts martiaux chinois", "ja": "太極拳と中国武術", "ko": "태극권과 중국 무술", "ru": "Тайцзи и китайские боевые искусства", "zh-CN": "太极拳与中国武术"},
    "festivals": {"en": "Traditional Chinese festivals", "de": "Traditionelle chinesische Feste", "es": "Festivales tradicionales chinos", "fr": "Fêtes traditionnelles chinoises", "ja": "中国の伝統的な祭り", "ko": "중국의 전통 명절", "ru": "Традиционные китайские праздники", "zh-CN": "中国传统节日"},
    "gardens": {"en": "Classical Chinese gardens", "de": "Klassische chinesische Gärten", "es": "Jardines clásicos chinos", "fr": "Jardins classiques chinois", "ja": "中国の古典庭園", "ko": "중국 고전 정원", "ru": "Классические китайские сады", "zh-CN": "中国古典园林"},
    "clothing": {"en": "Hanfu and traditional Chinese dress", "de": "Hanfu und traditionelle chinesische Kleidung", "es": "Hanfu y vestimenta tradicional china", "fr": "Hanfu et vêtements traditionnels chinois", "ja": "漢服と中国の伝統衣装", "ko": "한푸와 중국 전통 의상", "ru": "Ханьфу и традиционная китайская одежда", "zh-CN": "汉服与中国传统服饰"},
    "pottery": {"en": "Chinese pottery and ceramics", "de": "Chinesische Keramik und Porzellan", "es": "Cerámica y porcelana china", "fr": "Céramique et porcelaine chinoises", "ja": "中国の陶磁器", "ko": "중국 도자기", "ru": "Китайская керамика и фарфор", "zh-CN": "中国陶瓷"},
    "silk": {"en": "Chinese silk traditions", "de": "Chinesische Seidentraditionen", "es": "Tradiciones de la seda china", "fr": "Traditions de la soie chinoise", "ja": "中国の絹の伝統", "ko": "중국 비단 전통", "ru": "Традиции китайского шёлка", "zh-CN": "中国丝绸文化"},
}

CULTURE_TEMPLATES = {
    "en": "{topic}: history, traditions and visitor essentials",
    "de": "{topic}: Geschichte, Traditionen und praktische Hinweise",
    "es": "{topic}: historia, tradiciones y datos prácticos para visitantes",
    "fr": "{topic} : histoire, traditions et conseils pratiques",
    "ja": "{topic}：歴史、伝統、見学のポイント",
    "ko": "{topic}: 역사, 전통, 여행자를 위한 기본 정보",
    "ru": "{topic}: история, традиции и практические советы",
    "zh-CN": "{topic}：历史、传统与参观要点",
}

FALLBACK_CULTURE_ANCHORS = {
    "music": {
        "en": "Traditional Chinese music: instruments, regional traditions and performance styles",
        "de": "Traditionelle chinesische Musik: Instrumente, regionale Traditionen und Aufführungsstile",
        "es": "Música tradicional china: instrumentos, tradiciones regionales y estilos de interpretación",
        "fr": "Musique traditionnelle chinoise : instruments, traditions régionales et styles d'interprétation",
        "ja": "中国の伝統音楽：楽器、地域の伝統、演奏様式",
        "ko": "중국 전통 음악: 악기, 지역 전통, 연주 양식",
        "ru": "Традиционная китайская музыка: инструменты, региональные традиции и исполнительские стили",
        "zh-CN": "中国传统音乐：乐器、地域传统与演奏风格",
    },
    "architecture": {
        "en": "Chinese architecture: temples, courtyards and urban planning traditions",
        "de": "Chinesische Architektur: Tempel, Höfe und städtebauliche Traditionen",
        "es": "Arquitectura china: templos, patios y tradiciones de planificación urbana",
        "fr": "Architecture chinoise : temples, cours et traditions d'urbanisme",
        "ja": "中国建築：寺院、中庭、都市計画の伝統",
        "ko": "중국 건축: 사찰, 안뜰, 도시 계획 전통",
        "ru": "Китайская архитектура: храмы, дворы и традиции градостроительства",
        "zh-CN": "中国建筑：寺庙、院落与城市规划传统",
    },
    "painting": {
        "en": "Chinese painting: brush techniques, ink traditions and major themes",
        "de": "Chinesische Malerei: Pinseltechniken, Tuschetraditionen und Hauptthemen",
        "es": "Pintura china: técnicas de pincel, tradiciones de tinta y temas principales",
        "fr": "Peinture chinoise : techniques du pinceau, traditions de l'encre et thèmes majeurs",
        "ja": "中国画：筆法、墨の伝統、主な画題",
        "ko": "중국 회화: 붓 기법, 수묵 전통, 주요 주제",
        "ru": "Китайская живопись: техника кисти, традиции туши и основные сюжеты",
        "zh-CN": "中国绘画：笔墨技法、水墨传统与主要题材",
    },
    "paper": {
        "en": "Paper in China: invention, spread and craft traditions",
        "de": "Papier in China: Erfindung, Verbreitung und Handwerkstraditionen",
        "es": "El papel en China: invención, difusión y tradiciones artesanales",
        "fr": "Le papier en Chine : invention, diffusion et traditions artisanales",
        "ja": "中国の紙：発明、普及、職人技の伝統",
        "ko": "중국의 종이: 발명, 전파, 공예 전통",
        "ru": "Бумага в Китае: изобретение, распространение и ремесленные традиции",
        "zh-CN": "中国的纸：发明、传播与工艺传统",
    },
    "iching": {
        "en": "The I Ching: hexagrams, interpretation and cultural influence",
        "de": "Das I Ging: Hexagramme, Deutung und kultureller Einfluss",
        "es": "El I Ching: hexagramas, interpretación e influencia cultural",
        "fr": "Le Yi Jing : hexagrammes, interprétation et influence culturelle",
        "ja": "易経：六十四卦、解釈、文化的影響",
        "ko": "역경: 육십사괘, 해석, 문화적 영향",
        "ru": "И цзин: гексаграммы, толкование и культурное влияние",
        "zh-CN": "《易经》：六十四卦、解读与文化影响",
    },
    "nanjiang": {
        "en": "Nanjiang Grand Canyon: scenery, geology and travel highlights",
        "de": "Nanjiang Grand Canyon: Landschaft, Geologie und Reisehighlights",
        "es": "Gran Cañón de Nanjiang: paisajes, geología y puntos destacados para viajeros",
        "fr": "Grand Canyon de Nanjiang : paysages, géologie et points forts du voyage",
        "ja": "南江大峡谷：景観、地質、旅の見どころ",
        "ko": "난장 대협곡: 풍경, 지질, 여행 하이라이트",
        "ru": "Большой каньон Наньцзян: пейзажи, геология и главные впечатления",
        "zh-CN": "南江大峡谷：自然风光、地质景观与旅行亮点",
    },
}

SPECIAL_ANCHORS = {
    "index": {
        "en": ["China destinations guide — cities, landscapes and trip planning ideas"],
        "de": ["Chinas Reiseziele im Überblick – Städte, Landschaften und Reiseideen"],
        "es": ["Guía de destinos de China: ciudades, paisajes e ideas para planificar el viaje"],
        "fr": ["Guide des destinations en Chine : villes, paysages et idées d'itinéraire"],
        "ja": ["中国の旅行先ガイド：都市、自然景観、旅の計画のヒント"],
        "ko": ["중국 여행지 가이드: 도시, 자연 풍경, 여행 계획 아이디어"],
        "ru": ["Гид по направлениям Китая: города, природа и идеи для поездки"],
        "zh-CN": ["中国旅游目的地指南：热门城市、自然风光与行程灵感"],
    },
    "visa": {
        "en": ["China visa guide: visa-free entry and how to apply"],
        "de": ["China-Visum-Guide: visumfreie Einreise und Antragstellung"],
        "es": ["Guía de visados para China: entrada sin visado y cómo solicitar uno"],
        "fr": ["Guide du visa pour la Chine : entrée sans visa et démarches de demande"],
        "ja": ["中国ビザガイド：ビザなし入国と申請方法"],
        "ko": ["중국 비자 가이드: 무비자 입국과 신청 방법"],
        "ru": ["Гид по визе в Китай: безвизовый въезд и порядок оформления"],
        "zh-CN": ["中国签证指南：免签入境与签证申请流程"],
    },
    "transport": {
        "en": ["China transport guide — high-speed rail, flights and city transit", "High-speed rail guide for travelling between Chinese cities"],
        "de": ["China-Verkehrsguide – Hochgeschwindigkeitszüge, Flüge und Nahverkehr", "Hochgeschwindigkeitszug-Guide für Reisen zwischen chinesischen Städten"],
        "es": ["Guía de transporte en China: trenes de alta velocidad, vuelos y transporte urbano", "Guía de trenes de alta velocidad para viajar entre ciudades chinas"],
        "fr": ["Guide des transports en Chine : trains à grande vitesse, vols et transports urbains", "Guide des trains à grande vitesse pour voyager entre les villes chinoises"],
        "ja": ["中国交通ガイド：高速鉄道、航空便、都市交通", "中国の都市間を結ぶ高速鉄道ガイド"],
        "ko": ["중국 교통 가이드: 고속철도, 항공편, 도시 대중교통", "중국 도시 간 이동을 위한 고속철도 가이드"],
        "ru": ["Гид по транспорту Китая: высокоскоростные поезда, авиаперелёты и городской транспорт", "Гид по высокоскоростным поездам между городами Китая"],
        "zh-CN": ["中国交通指南：高铁、航班与城市公共交通", "中国城市间高铁出行指南"],
    },
    "food": {
        "en": ["Chinese cuisine guide — regional flavors and signature dishes"],
        "de": ["Chinesische Küche im Überblick – regionale Geschmacksrichtungen und Spezialitäten"],
        "es": ["Guía de la cocina china: sabores regionales y platos emblemáticos"],
        "fr": ["Guide de la cuisine chinoise : saveurs régionales et plats emblématiques"],
        "ja": ["中国料理ガイド：地域ごとの味わいと名物料理"],
        "ko": ["중국 요리 가이드: 지역별 맛과 대표 음식"],
        "ru": ["Гид по китайской кухне: региональные вкусы и фирменные блюда"],
        "zh-CN": ["中国美食指南：地方风味与代表性菜肴"],
    },
    "language": {
        "en": ["Mandarin phrasebook for travellers: essential everyday phrases"],
        "de": ["Mandarin-Sprachführer für Reisende: wichtige Alltagsphrasen"],
        "es": ["Guía de frases en mandarín para viajeros: expresiones esenciales"],
        "fr": ["Guide de conversation en mandarin pour voyageurs : phrases essentielles"],
        "ja": ["旅行者のための北京語フレーズ集：基本表現"],
        "ko": ["여행자를 위한 중국어 회화 안내: 필수 표현"],
        "ru": ["Разговорник на путунхуа для путешественников: основные фразы"],
        "zh-CN": ["普通话旅行短句指南：实用日常表达"],
    },
    "medicine": {
        "en": ["China medical cards: key phrases for describing symptoms and getting care"],
        "de": ["Medizinische Karten für China: wichtige Sätze zur Beschreibung von Symptomen"],
        "es": ["Tarjetas médicas para China: frases clave para describir síntomas y pedir ayuda"],
        "fr": ["Fiches médicales pour la Chine : phrases clés pour décrire ses symptômes"],
        "ja": ["中国での医療カード：症状を伝えるための基本フレーズ"],
        "ko": ["중국 의료 카드: 증상을 설명하기 위한 핵심 표현"],
        "ru": ["Медицинские карточки для Китая: фразы для описания симптомов"],
        "zh-CN": ["中国就医医疗卡：描述症状与求助的实用表达"],
    },
}

START_MARKER = "<!-- tcp-crosslink:start -->"
END_MARKER = "<!-- tcp-crosslink:end -->"
BLOCK_ATTR = 'data-tcp-crosslink="in-content"'


def load_sitemap_urls(sitemap_file: Path | None) -> set[str]:
    if sitemap_file:
        data = sitemap_file.read_bytes()
    else:
        with urllib.request.urlopen(SITEMAP_URL, timeout=30) as response:
            data = response.read()
    root = ET.fromstring(data)
    return {
        elem.text.strip()
        for elem in root.iter()
        if elem.tag == SITEMAP_LOC_TAG and elem.text and elem.text.strip()
    }


def anchor_texts(page: str, locale: str) -> list[str]:
    if page in SPECIAL_PAGES:
        return SPECIAL_ANCHORS[page][locale]
    if page in CITY_PAGES:
        return [CITY_TEMPLATES[locale].format(city=CITY_NAMES[page][locale])]
    if page in CUISINE_PAGES:
        return [CUISINE_TEMPLATES[locale].format(topic=CUISINE_NAMES[page][locale])]
    if page in CULTURE_PAGES:
        return [CULTURE_TEMPLATES[locale].format(topic=CULTURE_NAMES[page][locale])]
    if page in FALLBACK_CULTURE_PAGES:
        return [FALLBACK_CULTURE_ANCHORS[page][locale]]
    raise KeyError(page)


def locale_url(locale: str, suffix: str) -> str:
    return f"{SITE_BASE}/{locale}/{suffix.lstrip('/')}"


def resolve_primary_url(page: str, locale: str, sitemap_urls: set[str]) -> tuple[str, bool]:
    suffix = PAGE_TARGETS[page]
    candidate = locale_url(locale, suffix)
    if candidate in sitemap_urls:
        return candidate, False
    if page in CUISINE_PAGES:
        fallback = locale_url(locale, "cuisines")
        if fallback in sitemap_urls:
            return fallback, True
    if page in CULTURE_PAGES:
        fallback = locale_url(locale, "culture")
        if fallback in sitemap_urls:
            return fallback, True
    raise ValueError(f"Target not found in sitemap and no valid fallback: {candidate}")


def build_links(page: str, locale: str, sitemap_urls: set[str]) -> tuple[list[tuple[str, str]], list[str]]:
    primary_url, primary_fallback = resolve_primary_url(page, locale, sitemap_urls)
    texts = anchor_texts(page, locale)
    links = [(primary_url, texts[0])]
    fallbacks = [f"{page} {locale}: {PAGE_TARGETS[page]} -> {primary_url.removeprefix(SITE_BASE + '/')}"] if primary_fallback else []
    if page == "transport":
        secondary_url = locale_url(locale, "hsr-guide")
        if secondary_url in sitemap_urls:
            links.append((secondary_url, texts[1]))
        else:
            fallbacks.append(f"transport {locale}: omitted missing secondary hsr-guide")
    elif len(texts) != 1:
        raise ValueError(f"Unexpected anchor count for {page} {locale}: {len(texts)}")
    return links, fallbacks


def build_block(page: str, locale: str, sitemap_urls: set[str]) -> tuple[str, list[str]]:
    links, fallbacks = build_links(page, locale, sitemap_urls)
    heading = html.escape(HEADINGS[locale], quote=False)
    link_lines = []
    for href, text in links:
        link_lines.append(
            '        <p class="mt-2 text-gray-700"><a href="'
            + html.escape(href, quote=True)
            + '" class="font-medium text-blue-700 hover:underline">'
            + html.escape(text, quote=False)
            + "</a></p>"
        )
    block = "\n".join(
        [
            f"  {START_MARKER}",
            f'  <section {BLOCK_ATTR} class="py-8" aria-labelledby="tcp-crosslink-heading">',
            '    <div class="container mx-auto max-w-6xl px-6">',
            '      <div class="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">',
            f'        <h2 id="tcp-crosslink-heading" class="text-xl font-bold text-gray-900">{heading}</h2>',
            *link_lines,
            "      </div>",
            "    </div>",
            "  </section>",
            f"  {END_MARKER}",
        ]
    )
    return block, fallbacks


def inject_before_main_end(text: str, block: str) -> str:
    close_tag = "</main>"
    if text.count(close_tag) != 1:
        raise ValueError(f"expected exactly one {close_tag}, found {text.count(close_tag)}")
    index = text.index(close_tag)
    footer_index = text.find("<footer")
    if footer_index == -1 or index > footer_index:
        raise ValueError("footer missing or appears before </main>")
    related_matches = list(re.finditer(r"(?m)^[ \t]*<section\b[^>]*\bdata-seo-related\b", text))
    if len(related_matches) == 1 and related_matches[0].start() < index:
        insertion_index = related_matches[0].start()
        prefix = text[:insertion_index].rstrip()
        return prefix + "\n" + block + "\n\n" + text[insertion_index:]
    line_start = text.rfind("\n", 0, index) + 1
    line_prefix = text[line_start:index]
    indent = line_prefix[: len(line_prefix) - len(line_prefix.lstrip())]
    prefix = text[:index].rstrip()
    return prefix + "\n" + block + "\n" + indent + close_tag + text[index + len(close_tag) :]


def audit(repo: Path, sitemap_urls: set[str]) -> dict[str, int | bool | list[str]]:
    errors: list[str] = []
    hrefs: set[str] = set()
    link_count = 0
    covered = 0
    expected_total = len(LOCALE_DIRS) * len(PAGE_TARGETS)
    block_pattern = re.compile(
        re.escape(START_MARKER) + r"(.*?)" + re.escape(END_MARKER),
        re.DOTALL,
    )
    href_pattern = re.compile(r'href="([^"]+)"')

    for directory, _locale in LOCALE_DIRS:
        base = repo if directory == "." else repo / directory
        for page in sorted(PAGE_TARGETS):
            path = base / f"{page}.html"
            if not path.exists():
                errors.append(f"missing page: {path.relative_to(repo)}")
                continue
            text = path.read_text(encoding="utf-8")
            if text.count(BLOCK_ATTR) != 1 or text.count(START_MARKER) != 1 or text.count(END_MARKER) != 1:
                errors.append(f"expected exactly one cross-link block: {path.relative_to(repo)}")
                continue
            covered += 1
            match = block_pattern.search(text)
            if not match:
                errors.append(f"cross-link markers do not wrap a block: {path.relative_to(repo)}")
                continue
            page_hrefs = href_pattern.findall(match.group(1))
            if not page_hrefs:
                errors.append(f"no href inside cross-link block: {path.relative_to(repo)}")
            link_count += len(page_hrefs)
            for href in page_hrefs:
                hrefs.add(href)
                if href not in sitemap_urls:
                    errors.append(f"href not in sitemap: {href} ({path.relative_to(repo)})")

    return {
        "expected_pages": expected_total,
        "covered_pages": covered,
        "links": link_count,
        "unique_targets": len(hrefs),
        "all_targets_in_sitemap": not any(e.startswith("href not in sitemap") for e in errors),
        "errors": errors,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--repo", type=Path, default=Path(__file__).resolve().parent.parent)
    parser.add_argument("--sitemap-file", type=Path, help="Use a local sitemap XML instead of fetching the live sitemap")
    parser.add_argument("--verify-only", action="store_true", help="Audit existing cross-links without writing files")
    parser.add_argument("--dry-run", action="store_true", help="Validate and report changes without writing files")
    args = parser.parse_args()

    repo = args.repo.resolve()
    sitemap_urls = load_sitemap_urls(args.sitemap_file)

    if args.verify_only:
        result = audit(repo, sitemap_urls)
        print(f"sitemap_urls={len(sitemap_urls)}")
        print(f"expected_pages={result['expected_pages']} covered_pages={result['covered_pages']}")
        print(f"links={result['links']} unique_targets={result['unique_targets']}")
        print(f"all_targets_in_sitemap={result['all_targets_in_sitemap']}")
        if result["errors"]:
            for error in result["errors"]:
                print(f"ERROR: {error}")
            return 1
        print("status=OK")
        return 0

    changed: list[str] = []
    already: list[str] = []
    skipped: list[str] = []
    fallbacks: list[str] = []
    planned_blocks: dict[Path, tuple[str, str]] = {}

    for directory, locale in LOCALE_DIRS:
        base = repo if directory == "." else repo / directory
        for page in sorted(PAGE_TARGETS):
            path = base / f"{page}.html"
            rel = str(path.relative_to(repo))
            if not path.exists():
                skipped.append(f"{rel}: file not found")
                continue
            with path.open("r", encoding="utf-8", newline="") as handle:
                text = handle.read()
            if BLOCK_ATTR in text or START_MARKER in text or END_MARKER in text:
                already.append(rel)
                continue
            try:
                block, page_fallbacks = build_block(page, locale, sitemap_urls)
                new_text = inject_before_main_end(text, block)
            except Exception as exc:
                skipped.append(f"{rel}: {exc}")
                continue
            planned_blocks[path] = (text, new_text)
            changed.append(rel)
            fallbacks.extend(page_fallbacks)

    if not args.dry_run:
        for path, (_old_text, new_text) in planned_blocks.items():
            with path.open("w", encoding="utf-8", newline="") as handle:
                handle.write(new_text)

    verification = audit(repo, sitemap_urls) if not args.dry_run else None

    print(f"sitemap_urls={len(sitemap_urls)}")
    print(f"planned_changes={len(changed)} already_injected={len(already)} skipped={len(skipped)}")
    print(f"dry_run={args.dry_run}")
    if fallbacks:
        print("fallbacks:")
        for item in fallbacks:
            print(f"  {item}")
    if skipped:
        print("skipped:")
        for item in skipped:
            print(f"  {item}")
    if verification is not None:
        print(f"expected_pages={verification['expected_pages']} covered_pages={verification['covered_pages']}")
        print(f"links={verification['links']} unique_targets={verification['unique_targets']}")
        print(f"all_targets_in_sitemap={verification['all_targets_in_sitemap']}")
        if verification["errors"]:
            for error in verification["errors"]:
                print(f"ERROR: {error}")
            return 1
        print("status=OK")
    return 0


if __name__ == "__main__":
    sys.exit(main())
