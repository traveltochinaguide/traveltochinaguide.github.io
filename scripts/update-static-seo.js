const fs = require('fs');
const path = require('path');

const rootDir = path.resolve(__dirname, '..');
const genericTitle = 'China Tour - Culture, Scenery & Cuisine';
const genericTitleMarkup = 'China Tour - Culture, Scenery &amp; Cuisine';
const genericDescription = 'Explore China with city guides (Beijing, Shanghai), Guilin scenery, Great Wall tours, authentic cuisine, and practical travel tips.';
const languages = new Set(['en', 'zh-CN', 'ja', 'ko', 'ru', 'fr', 'de', 'es']);

const escapeHtml = (value) => value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const pageName = (filePath, html) => {
    const heading = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)?.[1]
        ?.replace(/<[^>]+>/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    if (heading && heading !== 'China Tour') return heading;

    return path.basename(filePath, '.html')
        .split('-')
        .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
        .join(' ');
};

const localizedMeta = (name, lang) => {
    const titles = {
        en: `${name} Travel Guide | China Tour`,
        'zh-CN': `${name}旅游指南｜中国旅游`,
        ja: `${name}旅行ガイド｜中国旅行`,
        ko: `${name} 여행 가이드 | 중국 여행`,
        ru: `Путеводитель по ${name} | Путешествие по Китаю`,
        fr: `Guide de voyage ${name} | Voyage en Chine`,
        de: `${name} Reiseführer | China Reise`,
        es: `Guía de viaje de ${name} | Viajar por China`
    };
    const descriptions = {
        en: `Plan your ${name} trip with top attractions, practical travel tips, itinerary ideas, and local culture in China.`,
        'zh-CN': `了解${name}的热门景点、行程建议、交通信息和实用旅行贴士，规划您的中国之旅。`,
        ja: `${name}の見どころ、モデルコース、交通情報、実用的な旅行のヒントを紹介します。`,
        ko: `${name}의 주요 명소, 일정, 교통 정보와 중국 여행 실용 팁을 확인하세요.`,
        ru: `Главные достопримечательности ${name}, маршруты, транспорт и практические советы для поездки по Китаю.`,
        fr: `Découvrez les sites incontournables de ${name}, les itinéraires, les transports et les conseils pour voyager en Chine.`,
        de: `Entdecken Sie die Sehenswürdigkeiten, Routen, Verkehrsmittel und Reisetipps für ${name} in China.`,
        es: `Descubre los lugares imprescindibles, itinerarios, transporte y consejos para viajar a ${name} en China.`
    };
    return { title: titles[lang] || titles.en, description: descriptions[lang] || descriptions.en };
};

const replaceAttribute = (tag, attribute, value) => {
    const escaped = escapeHtml(value);
    const pattern = new RegExp(`(${attribute}\\s*=\\s*)(["']).*?\\2`, 'i');
    return tag.replace(pattern, `$1"${escaped}"`).replace(/\sdata-lang-key=(?:"[^"]*"|'[^']*')/gi, '');
};

let updated = 0;
const htmlFiles = [];
for (const entry of fs.readdirSync(rootDir, { withFileTypes: true })) {
    const entryPath = path.join(rootDir, entry.name);
    if (entry.isDirectory() && languages.has(entry.name)) {
        for (const file of fs.readdirSync(entryPath)) {
            if (file.endsWith('.html')) htmlFiles.push(path.join(entryPath, file));
        }
    } else if (entry.isFile() && entry.name.endsWith('.html')) {
        htmlFiles.push(entryPath);
    }
}

const titleCounts = new Map();
const descriptionCounts = new Map();
for (const filePath of htmlFiles) {
    const html = fs.readFileSync(filePath, 'utf8');
    const title = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1];
    const description = html.match(/<meta\b[^>]*\bname=["']description["'][^>]*\bcontent=["']([^"']*)["'][^>]*>/i)?.[1];
    if (title) titleCounts.set(title, (titleCounts.get(title) || 0) + 1);
    if (description) descriptionCounts.set(description, (descriptionCounts.get(description) || 0) + 1);
}

for (const filePath of htmlFiles) {
    const relativePath = path.relative(rootDir, filePath);
    if (relativePath === 'index.html' || relativePath.endsWith('/index.html') || relativePath.includes('google')) continue;

    const lang = relativePath.includes(path.sep) ? relativePath.split(path.sep)[0] : 'en';
    let html = fs.readFileSync(filePath, 'utf8');
    const currentTitle = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || '';
    const currentDescription = html.match(/<meta\b[^>]*\bname=["']description["'][^>]*\bcontent="([^"]*)"[^>]*>/i)?.[1] || '';
    const updateTitle = currentTitle.includes(genericTitleMarkup) || titleCounts.get(currentTitle) > 1;
    const updateDescription = currentDescription.includes(genericDescription) || descriptionCounts.get(currentDescription) > 1;
    const repairSocialDescription = html.includes("China.'");
    if (!updateTitle && !updateDescription && !repairSocialDescription) continue;

    const meta = localizedMeta(pageName(filePath, html), lang);
    html = html.replace(/<title([^>]*)>[\s\S]*?<\/title>/i, (full, attributes) => {
        if (!updateTitle) return full;
        return `<title${attributes.replace(/\sdata-lang-key=(?:"[^"]*"|'[^']*')/gi, '')}>${escapeHtml(meta.title)}</title>`;
    });
    html = html.replace(/<meta\b([^>]*\b(?:name|property)=["'](?:description|og:description|twitter:description)["'][^>]*)>/gi, (full) => {
        if (updateDescription) return replaceAttribute(full, 'content', meta.description);
        if (/China\.'/.test(full)) return replaceAttribute(full, 'content', /China\.'/.test(currentDescription) ? meta.description : currentDescription);
        return full;
    });
    html = html.replace(/<meta\b([^>]*\bproperty=["'](?:og:title|twitter:title)["'][^>]*)>/gi, (full) => {
        if (!updateTitle) return full;
        return replaceAttribute(full, 'content', meta.title);
    });

    fs.writeFileSync(filePath, html);
    updated += 1;
}

console.log(`Updated static SEO metadata in ${updated} pages.`);
