const fs = require('fs-extra');
const path = require('path');
const cheerio = require('cheerio');
// Import the new external translations (contains index.html data + global nav)
const { translations: globalTranslations, cityDetails } = require('../js/translations.js');

const langs = ['en', 'zh-CN', 'ja', 'ko', 'ru', 'fr', 'de', 'es'];
const pages = [
 'index.html',
 'beijing.html',
 'shanghai.html',
 'xian.html',
 'guilin.html',
 'zhangjiajie.html',
 'jiuzhaigou.html',
 'yangtze.html',
 'chengdu.html',
 'hangzhou.html',
 'xiamen.html',
 'suzhou.html',
 'iching.html',
 'food.html',
 'peking-duck.html',
 'dim-sum.html',
 'hotpot.html',
 'dumplings.html',
 'visa.html',
 'greatwall.html',
 'architecture.html',
 'calligraphy.html',
 'chongqing.html',
 'clothing.html',
 'dali.html',
 'festivals.html',
 'gardens.html',
 'guangzhou.html',
 'guoqiao-mixian.html',
 'huangshan.html',
 'kunming.html',
 'language.html',
 'lijiang.html',
 'mapo-tofu.html',
 'martialarts.html',
 'medicine.html',
 'music.html',
 'nanjing.html',
 'opera.html',
 'painting.html',
 'paper.html',
 'pottery.html',
 'shenzhen.html',
 'silk.html',
 'tea.html',
 'transport.html',
 'xiaolongbao.html',
 'googlef501e2ee1025d72e.html',
 'nanjiang.html'
];

// Sitemap configuration
const sitemapPriorities = {
    'index.html': '1.0',
    'default': '0.8'
};
const sitemapFreq = {
    'index.html': 'daily',
    'default': 'weekly'
};

const rootDir = path.resolve(__dirname, '..');
const baseUrl = 'https://travelchinaguide.dpdns.org'; // Custom domain

const cityPageOverrides = {
    huangshan: {
        imgQuery: 'yellow mountain,huangshan,china',
        localImg: '/images/hero-huangshan.webp',
        nameKey: 'cityHuangshan',
        descKey: 'descHuangshan',
        longDescKey: 'longDescHuangshan'
    },
    nanjing: {
        imgQuery: 'nanjing,china',
        localImg: '/images/hero-beijing.webp',
        nameKey: 'cityNanjing',
        descKey: 'descNanjing',
        longDescKey: 'longDescNanjing',
        defaultDescription: 'Historic Nanjing travel guide with Ming heritage, Confucius Temple, city walls, museums, itinerary ideas, transport, and practical tips.'
    },
    nanjiang: {
        imgQuery: 'nanjiang grand canyon,guizhou,china',
        localImg: '/images/hero-guilin.webp',
        nameKey: 'cityNanjiang',
        descKey: 'descNanjiang',
        longDescKey: 'longDescNanjiang',
        defaultDescription: 'Nanjiang travel guide with canyon scenery, outdoor routes, local culture, itinerary planning, transport options, and practical China travel tips.'
    }
};

const allCityDetails = { ...cityDetails, ...cityPageOverrides };
const cityPageSlugs = new Set(Object.keys(allCityDetails).filter(slug => pages.includes(`${slug}.html`)));

function getTodayStr() {
    return new Date().toISOString().split('T')[0];
}

function toTitleCase(slug) {
    return slug.split('-').map(part => part.charAt(0).toUpperCase() + part.slice(1)).join(' ');
}

function toPascalCase(slug) {
    return slug.split('-').map(part => part.charAt(0).toUpperCase() + part.slice(1)).join('');
}

function stripHtml(value) {
    return String(value || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

function escapeAttr(value) {
    return String(value || '')
        .replace(/&/g, '&amp;')
        .replace(/"/g, '&quot;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
}

function truncateDescription(value, maxLength = 160) {
    const text = stripHtml(value);
    if (text.length <= maxLength) return text;
    return text.slice(0, maxLength - 1).replace(/\s+\S*$/, '') + '…';
}

function expandCityDescription(description, cityName, lang) {
    const cleanDescription = stripHtml(description);
    const suffixes = {
        'en': `Plan ${cityName} attractions, itineraries, transport, food, and practical travel tips for your China trip.`,
        'zh-CN': `规划${cityName}景点、行程、交通、美食和中国旅行实用建议。`,
        'ja': `${cityName}の観光名所、モデルコース、交通、グルメ、中国旅行の実用情報を計画しましょう。`,
        'ko': `${cityName} 명소, 일정, 교통, 음식과 중국 여행 실용 팁을 확인하세요.`,
        'ru': `Планируйте достопримечательности ${cityName}, маршруты, транспорт, еду и практические советы для поездки по Китаю.`,
        'fr': `Planifiez les sites, itinéraires, transports, spécialités et conseils pratiques pour visiter ${cityName} en Chine.`,
        'de': `Planen Sie Sehenswürdigkeiten, Routen, Verkehr, Essen und praktische Tipps für ${cityName} in China.`,
        'es': `Planifica atracciones, itinerarios, transporte, comida y consejos prácticos para visitar ${cityName} en China.`
    };
    const minLength = ['zh-CN', 'ja', 'ko'].includes(lang) ? 40 : 70;
    if (cleanDescription.length >= minLength) return cleanDescription;
    const suffix = suffixes[lang] || suffixes.en;
    return cleanDescription ? `${cleanDescription} ${suffix}` : suffix;
}

function getPageUrl(lang, pageName) {
    return lang === 'en' ? `${baseUrl}/${pageName}` : `${baseUrl}/${lang}/${pageName}`;
}

function removeJsonLdByType($page, types) {
    const typeSet = new Set(types);
    $page('script[type="application/ld+json"]').each((i, el) => {
        const raw = $page(el).html() || '';
        try {
            const data = JSON.parse(raw);
            const rawType = Array.isArray(data['@type']) ? data['@type'] : [data['@type']];
            if (rawType.some(type => typeSet.has(type))) {
                $page(el).remove();
            }
        } catch (e) {
            if ([...typeSet].some(type => raw.includes(`"@type": "${type}"`) || raw.includes(`"@type":"${type}"`))) {
                $page(el).remove();
            }
        }
    });
}

function appendJsonLd($page, data) {
    $page('head').append(`\n  <script type="application/ld+json">\n  ${JSON.stringify(data, null, 4)}\n  </script>\n`);
}

(async () => {
    console.log('Starting multi-language static generation with SEO optimizations...');

    // Store sitemap entries: { loc, lastmod, changefreq, priority }
    const sitemapEntries = [];

    for (const pageName of pages) {
        const filePath = path.join(rootDir, pageName);
        if (!await fs.pathExists(filePath)) {
            console.warn(`File not found: ${filePath}`);
            continue;
        }

        console.log(`Processing ${pageName}...`);
        const html = await fs.readFile(filePath, 'utf-8');

        // --- 1. PRE-PROCESS HTML (WebP Replacement) ---

        let localTranslations = {};

        // Extract inline translations if present (for legacy pages)
        const $temp = cheerio.load(html);
        if (pageName !== 'index.html') {
            const scriptContent = $temp('script').filter((i, el) => {
                const content = $temp(el).html();
                return content && content.includes('const translations =');
            }).html();

            if (scriptContent) {
                try {
                    const match = scriptContent.match(/const translations\s*=\s*(\{[\s\S]*?\});/);
                    if (match && match[1]) {
                        const getTrans = new Function(`return ${match[1]}`);
                        localTranslations = getTrans();
                    }
                } catch (e) {
                    console.error(`Failed to parse inline translations for ${pageName}`, e);
                }
            }
        }

        // Generate files for each lang
        for (const lang of langs) {
            const globalForLang = globalTranslations[lang] || globalTranslations['en'] || {};
            const localForLang = (lang === 'en' && localTranslations['en']) ? localTranslations['en'] : (localTranslations[lang] || localTranslations['en'] || {});

            // Merge global + local + cityDetails for this lang (for the modal)
            const t = { ...globalForLang, ...localForLang };

            // Prepare the minimal data object to be injected.
            // Use the shared cityDetails map so newly added city pages keep modal and SEO data in sync.
            const clientData = {
                translations: {
                    [lang]: t
                },
                cityDetails: allCityDetails
            };

            const langDir = path.join(rootDir, lang);
            await fs.ensureDir(langDir);

            const destPath = path.join(langDir, pageName);
            const $page = cheerio.load(html);

            // Calculate correct URL for this page/lang combination
            const pageUrl = getPageUrl(lang, pageName);

            // --- A. HTML Structure Updates ---
            $page('html').attr('lang', lang);

            // SEO: Canonical
            let $canonical = $page('link[rel="canonical"]');
            if ($canonical.length === 0) {
                $page('head').append(`<link rel="canonical" href="${pageUrl}">`);
            } else {
                $canonical.attr('href', pageUrl);
            }

            // SEO: OpenGraph & Twitter URL — use language-specific URL
            $page('meta[property="og:url"], meta[property="twitter:url"]').each((i, el) => {
                $page(el).attr('content', pageUrl);
            });

 

            // --- B. CSS/JS Cleanup ---
 // Remove the massive external translations.js
 $page('script[src="/js/translations.js"]').remove();
 // Remove inline translations script (both `const translations =` and `window.translations =`)
 $page('script').each((i, el) => {
 const scriptContent = $page(el).html();
 if (scriptContent && (scriptContent.includes('const translations =') || scriptContent.includes('window.translations =') || scriptContent.includes('window.cityDetails ='))) {
 $page(el).remove();
 }
 });

 // Inject Minimal Data
 const dataScript = `<script>
 window.translations = ${JSON.stringify(clientData.translations)};
 window.cityDetails = ${JSON.stringify(clientData.cityDetails)};
 window.currentLang = '${lang}';
 </script>`;
 $page('body').append(dataScript);

 // Inject language switcher + persist-lang scripts (replaces old city.js)
 if (!$page('script[src="/js/lang-switcher.js"]').length) {
 $page('body').append('<script src="/js/lang-switcher.js" defer></script>');
 }
 if (!$page('script[src="/js/persist-lang.js"]').length) {
 $page('body').append('<script src="/js/persist-lang.js" defer></script>');
 }


            const pageNameBase = pageName.replace(/\.html$/, '');
            const pageCityData = allCityDetails[pageNameBase];
            const isCityPage = cityPageSlugs.has(pageNameBase);
            const cityNameKey = pageCityData && pageCityData.nameKey;
            const cityDescKey = pageCityData && pageCityData.descKey;
            const cityLongDescKey = pageCityData && pageCityData.longDescKey;
            const cityName = cityNameKey && t[cityNameKey] ? t[cityNameKey] : toTitleCase(pageNameBase);
            const cityShortDesc = cityDescKey && t[cityDescKey] ? t[cityDescKey] : '';
            const cityLongDesc = cityLongDescKey && t[cityLongDescKey] ? t[cityLongDescKey] : '';
            const cityPascal = toPascalCase(pageNameBase);

            // --- C. Content Localization (Server-Side Rendering) ---
            if (t) {
                $page('[data-lang-key]').each((i, el) => {
                    const key = $page(el).attr('data-lang-key');
                    if (t[key]) {
                        if (el.tagName === 'meta') {
                            $page(el).attr('content', t[key]);
} else if (el.tagName === 'input' || el.tagName === 'textarea') {
                            $page(el).attr('placeholder', t[key]);
                        } else if (el.tagName === 'img') {
                            // Translate img alt text (accessibility — localized alt for all languages)
                            $page(el).attr('alt', t[key]);
                        } else if ($page(el).attr('aria-label') !== undefined) {
                            // Translate aria-label (e.g. icon-only buttons like carousel prev/next)
                            $page(el).attr('aria-label', t[key]);
                        } else {
 if (typeof t[key] === 'string' && /<[a-z][\s\S]*>/i.test(t[key])) {
 $page(el).html(t[key]);
 } else if ($page(el).attr('aria-haspopup')) {
 // Dropdown toggle button: rebuild with text + chevron SVG preserved
 const chevronSvg = '<svg class="w-3 h-3 mt-0.5" fill="none" stroke="currentColor" viewBox="0 0 20 20"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5.23 7.21a.75.75 0 011.06.02L10 10.94l3.71-3.71a.75.75 0 111.06 1.06l-4.24 4.24a.75.75 0 01-1.06 0L5.21 8.29a.75.75 0 01.02-1.08z"/></svg>';
 $page(el).html(t[key] + '\n' + chevronSvg);
 } else {
 $page(el).text(t[key]);
 }
 }
                    }
                });

                // Special handling for specific IDs
                if (t.metaTitle) {
                    if ($page('#page-title').length) $page('#page-title').text(t.metaTitle);
                    else $page('title').text(t.metaTitle);
                }
                if (t.metaDescription) {
                    if ($page('#meta-desc').length) $page('#meta-desc').attr('content', t.metaDescription);
                }
                // Translate #city-name using cityDetails mapping (city page)
                if (cityNameKey && t[cityNameKey]) {
                    $page('#city-name').text(t[cityNameKey]);
                }
// Translate #city-sub from descKey (city description), NOT metaDesc (SEO description)
                if (pageCityData && pageCityData.descKey && t[pageCityData.descKey]) {
                    $page('#city-sub').text(t[pageCityData.descKey]);
                }
                // Translate #city-content body text
                // Priority: contentHtml (food pages) > longDescKey (city pages)
                if (pageCityData && pageCityData.longDescKey && t[pageCityData.longDescKey]) {
                    $page('#city-content').html(t[pageCityData.longDescKey]);
                } else if (t.contentHtml) {
                    $page('#city-content').html(t.contentHtml);
                }
                if (t.backText && $page('.back-link').length) {
                    $page('.back-link').text(t.backText);
                }
            }

            // --- C0. City Inner-Page SEO ---
            if (isCityPage) {
                const explicitMetaDesc =
                    t[`metaDesc${cityPascal}`] ||
                    t[`metaDescription${cityPascal}`] ||
                    cityShortDesc ||
                    cityLongDesc ||
                    (pageCityData && pageCityData.defaultDescription) ||
                    $page('#meta-desc').attr('content');
                const seoDescription = truncateDescription(
                    expandCityDescription(
                        explicitMetaDesc || `${cityName} travel guide with attractions, itinerary ideas, transport tips, and local culture.`,
                        cityName,
                        lang
                    )
                );
                const seoTitle =
                    t[`pageTitle${cityPascal}`] ||
                    t[`title${cityPascal}`] ||
                    `${cityName} Travel Guide | China Tour`;
                const imagePath = (pageCityData && pageCityData.localImg) || `/images/hero-${pageNameBase}.webp`;
                const absoluteImage = imagePath.startsWith('http') ? imagePath : `${baseUrl}${imagePath}`;

                if ($page('#page-title').length) $page('#page-title').text(seoTitle);
                else $page('title').text(seoTitle);

                const keywordText = `${cityName} travel guide, ${cityName} attractions, ${cityName} itinerary, ${cityName} China, China travel`;

                $page('meta[name="description"], #meta-desc').remove();
                if ($page('title').length) {
                    $page('title').after(`\n  <meta name="description" id="meta-desc" content="${escapeAttr(seoDescription)}">`);
                } else {
                    $page('head').prepend(`<meta name="description" id="meta-desc" content="${escapeAttr(seoDescription)}">`);
                }

                $page('meta[name="keywords"]').remove();
                $page('#meta-desc').after(`\n  <meta name="keywords" content="${escapeAttr(keywordText)}">`);

                const setMeta = (selector, attr, value, html) => {
                    let $meta = $page(selector);
                    if (!$meta.length && html) {
                        $page('head').append(html);
                        $meta = $page(selector);
                    }
                    if ($meta.length) $meta.attr(attr, value);
                };

                setMeta('meta[property="og:type"]', 'content', 'article', '<meta property="og:type" content="article">');
                setMeta('meta[property="og:title"]', 'content', seoTitle, '<meta property="og:title">');
                setMeta('meta[property="og:description"]', 'content', seoDescription, '<meta property="og:description">');
                setMeta('meta[property="og:image"]', 'content', absoluteImage, '<meta property="og:image">');
                setMeta('meta[property="twitter:card"]', 'content', 'summary_large_image', '<meta property="twitter:card">');
                setMeta('meta[property="twitter:title"], meta[name="twitter:title"]', 'content', seoTitle, '<meta property="twitter:title">');
                setMeta('meta[property="twitter:description"], meta[name="twitter:description"]', 'content', seoDescription, '<meta property="twitter:description">');
                setMeta('meta[property="twitter:image"], meta[name="twitter:image"]', 'content', absoluteImage, '<meta property="twitter:image">');

                if ($page('#city-image').length) {
                    $page('#city-image').attr('alt', `${cityName} travel guide`);
                }
            }

            // --- C1. WebSite JSON-LD Localization (index.html only) ---
            // The WebSite schema in index.html has hardcoded EN name/description.
            // Update them from the already-localized translations.
            if (pageName === 'index.html') {
                $page('script[type="application/ld+json"]').each((i, el) => {
                    const raw = $page(el).html();
                    if (!raw) return;
                    try {
                        const data = JSON.parse(raw);
                        if (data['@type'] === 'WebSite') {
                            if (t.siteTitle) data.name = t.siteTitle;
                            if (t.metaDescription) data.description = t.metaDescription;
                            $page(el).html('\n        ' + JSON.stringify(data, null, 4) + '\n    ');
                        }
                    } catch (e) {
                        // Not JSON or parse error — leave unchanged
                    }
                });
            }

            // --- C1b. Visa Page SEO ---
            if (pageName === 'visa.html') {
                const visaTitle = t.visaPageTitle || 'China Visa Requirements 2026: Visa-Free Entry, Transit & Tourist Visa Guide';
                const visaDescription = truncateDescription(t.metaDescVisa || 'China visa guide for 2026: visa-free entry, transit rules, tourist visa types, documents, application steps, and official sources.');
                const visaKeywords = t.metaKeywordsVisa || 'China visa requirements 2026, China visa-free entry, 240-hour transit China, China tourist visa, China entry requirements';
                const visaImage = `${baseUrl}/images/hero-great-wall.webp`;

                if ($page('title').length) $page('title').text(visaTitle);
                else $page('head').prepend(`<title>${escapeAttr(visaTitle)}</title>`);

                $page('meta[name="description"], #meta-desc').remove();
                $page('title').after(`\n  <meta name="description" id="meta-desc" content="${escapeAttr(visaDescription)}">`);
                $page('meta[name="keywords"]').remove();
                $page('#meta-desc').after(`\n  <meta name="keywords" data-lang-key="metaKeywordsVisa" content="${escapeAttr(visaKeywords)}">`);

                const setVisaMeta = (selector, attr, value, html) => {
                    let $meta = $page(selector);
                    if (!$meta.length && html) {
                        $page('head').append(html);
                        $meta = $page(selector);
                    }
                    if ($meta.length) $meta.attr(attr, value);
                };

                setVisaMeta('meta[property="og:type"]', 'content', 'article', '<meta property="og:type" content="article">');
                setVisaMeta('meta[property="og:title"]', 'content', visaTitle, '<meta property="og:title">');
                setVisaMeta('meta[property="og:description"]', 'content', visaDescription, '<meta property="og:description">');
                setVisaMeta('meta[property="og:image"]', 'content', visaImage, '<meta property="og:image">');
                setVisaMeta('meta[property="twitter:card"]', 'content', 'summary_large_image', '<meta property="twitter:card">');
                setVisaMeta('meta[property="twitter:title"], meta[name="twitter:title"]', 'content', visaTitle, '<meta property="twitter:title">');
                setVisaMeta('meta[property="twitter:description"], meta[name="twitter:description"]', 'content', visaDescription, '<meta property="twitter:description">');
                setVisaMeta('meta[property="twitter:image"], meta[name="twitter:image"]', 'content', visaImage, '<meta property="twitter:image">');

                removeJsonLdByType($page, ['Article', 'BreadcrumbList']);
                appendJsonLd($page, {
                    '@context': 'https://schema.org',
                    '@type': 'BreadcrumbList',
                    itemListElement: [
                        {
                            '@type': 'ListItem',
                            position: 1,
                            name: t.navHome || 'Home',
                            item: getPageUrl(lang, 'index.html')
                        },
                        {
                            '@type': 'ListItem',
                            position: 2,
                            name: t.visaHeroTitle || 'China Visa & Entry Requirements',
                            item: pageUrl
                        }
                    ]
                });
                appendJsonLd($page, {
                    '@context': 'https://schema.org',
                    '@type': 'Article',
                    '@id': `${pageUrl}#article`,
                    headline: visaTitle,
                    description: visaDescription,
                    image: visaImage,
                    mainEntityOfPage: pageUrl,
                    articleSection: 'China Visa and Entry Requirements',
                    author: {
                        '@type': 'Organization',
                        name: 'China Tour Guide'
                    },
                    publisher: {
                        '@type': 'Organization',
                        name: 'China Tour Guide'
                    },
                    inLanguage: lang,
                    dateModified: getTodayStr(),
                    articleBody: stripHtml($page('main').html())
                });
            }

            // --- C2. JSON-LD Schema — Upgrade Article → Recipe (Food Pages) ---
            const foodPageJsonLdMap = {
                'peking-duck': { titleKey: 'titlePekingDuck', descKey: 'metaDescPekingDuck',
                  ingredientsKey: 'recipeIngredientPekingDuck', instructionsKey: 'recipeInstructionsPekingDuck',
                  contentKey: 'contentPekingDuck' },
                'dim-sum':     { titleKey: 'titleDimSum',     descKey: 'metaDescDimSum',
                  ingredientsKey: 'recipeIngredientDimSum',     instructionsKey: 'recipeInstructionsDimSum',
                  contentKey: 'contentDimSum' },
                'hotpot':      { titleKey: 'titleHotpot',      descKey: 'metaDescHotpot',
                  ingredientsKey: 'recipeIngredientHotpot',    instructionsKey: 'recipeInstructionsHotpot',
                  contentKey: 'contentHotpot' },
                'dumplings':   { titleKey: 'titleDumplings',   descKey: 'metaDescDumplings',
                  ingredientsKey: 'recipeIngredientDumplings', instructionsKey: 'recipeInstructionsDumplings',
                  contentKey: 'contentDumplings' }
            };
            const foodPageData = foodPageJsonLdMap[pageNameBase];
            if (foodPageData && t[foodPageData.titleKey] && t[foodPageData.descKey]) {
                $page('script[type="application/ld+json"]').each((i, el) => {
                    const raw = $page(el).html();
                    if (!raw) return;
                    try {
                        const data = JSON.parse(raw);
                        if (data['@type'] === 'Article' || data['@type'] === 'Recipe') {
                            // Upgrade to Recipe schema
                            data['@type'] = 'Recipe';
                            data.name = t[foodPageData.titleKey];
                            data.headline = t[foodPageData.titleKey];
                            data.description = t[foodPageData.descKey];
                            // Add recipeIngredient if present
                            if (t[foodPageData.ingredientsKey]) {
                                data.recipeIngredient = t[foodPageData.ingredientsKey].split(',').map(s => s.trim());
                            }
                            // Add recipeInstructions if present (array of strings or already-structured)
                            if (t[foodPageData.instructionsKey]) {
                                const rawSteps = t[foodPageData.instructionsKey];
                                let steps = typeof rawSteps === 'string' ? JSON.parse(rawSteps) : rawSteps;
                                data.recipeInstructions = steps.map((step, idx) => ({
                                    '@type': 'HowToStep',
                                    'name': String(idx + 1),
                                    'text': step
                                }));
                            }
                            // Add articleBody for full content
                            if (t[foodPageData.contentKey]) {
                                data.articleBody = t[foodPageData.contentKey].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
                            }
                            $page(el).html('\n        ' + JSON.stringify(data, null, 4) + '\n    ');
                        }
                    } catch (e) {
                        // Not JSON or parse error — leave unchanged
                    }
                });
            }

// --- C3. BreadcrumbList JSON-LD Schema ---
            // pageNameBase already declared above (line ~228) for food pages

            // Determine breadcrumb items based on page type
            let breadcrumbItems = null;

            if (isCityPage) {
                // City pages: Home → Popular Cities → [City]
                breadcrumbItems = [
                    { name: t.navHome || 'Home', path: 'index.html' },
                    { name: t.navCities || 'Popular Cities', path: 'index.html' },
                    { name: cityName, path: pageName }
                ];
            } else if (['iching'].includes(pageNameBase)) {
                // Culture page: Home → Culture → I Ching
                const ichingNameKey = 'cityIching';
                const ichingName = t[ichingNameKey] || 'I Ching';
                breadcrumbItems = [
                    { name: t.navHome || 'Home', path: 'index.html' },
                    { name: t.navCulture || 'Culture', path: 'iching.html' },
                    { name: ichingName, path: pageName }
                ];
            } else if (['peking-duck','dim-sum','dumplings','hotpot'].includes(pageNameBase)) {
                // Food detail pages: Home → Cuisine → [Dish]
                const foodTitleMap = {
                    'peking-duck': 'titlePekingDuck', 'dim-sum': 'titleDimSum',
                    'dumplings': 'titleDumplings', 'hotpot': 'titleHotpot'
                };
                const foodNameKey = foodTitleMap[pageNameBase];
                const foodName = t[foodNameKey] || pageNameBase;
                breadcrumbItems = [
                    { name: t.navHome || 'Home', path: 'index.html' },
                    { name: t.navFood || 'Cuisine', path: 'food.html' },
                    { name: foodName, path: pageName }
                ];
            } else if (pageName === 'food.html') {
                // Food listing page: Home → Cuisine
                breadcrumbItems = [
                    { name: t.navHome || 'Home', path: 'index.html' },
                    { name: t.navFood || 'Cuisine', path: 'food.html' }
                ];
            }

            if (breadcrumbItems) {
                const breadcrumbSchema = {
                    '@context': 'https://schema.org',
                    '@type': 'BreadcrumbList',
                    'itemListElement': breadcrumbItems.map((item, idx) => {
                        const itemUrl = getPageUrl(lang, item.path);
                        return {
                            '@type': 'ListItem',
                            'position': idx + 1,
                            'name': item.name,
                            'item': itemUrl
                        };
                    })
                };
                const breadcrumbScript = `\n  <script type="application/ld+json">\n  ${JSON.stringify(breadcrumbSchema, null, 4)}\n  </script>\n`;
                // Remove any existing BreadcrumbList JSON-LD scripts first (make idempotent — running multiple times won't duplicate)
                $page('head').find('script[type="application/ld+json"]').each((i, el) => {
                    try {
                        const data = JSON.parse($page(el).html());
                        if (data['@type'] === 'BreadcrumbList') {
                            $page(el).remove();
                        }
                    } catch (e) { /* not JSON, leave it */ }
                });
                $page('head').append(breadcrumbScript);
            }

            if (isCityPage) {
                const seoTitle = ($page('title').text() || `${cityName} Travel Guide | China Tour`).trim();
                const seoDescription = ($page('#meta-desc').attr('content') || cityShortDesc || stripHtml(cityLongDesc)).trim();
                const imagePath = (pageCityData && pageCityData.localImg) || `/images/hero-${pageNameBase}.webp`;
                const absoluteImage = imagePath.startsWith('http') ? imagePath : `${baseUrl}${imagePath}`;
                const articleBody = stripHtml($page('#city-content').html() || cityLongDesc);

                removeJsonLdByType($page, ['TouristDestination', 'Place', 'Article']);
                appendJsonLd($page, {
                    '@context': 'https://schema.org',
                    '@type': 'TouristDestination',
                    '@id': `${pageUrl}#destination`,
                    name: cityName,
                    description: seoDescription,
                    url: pageUrl,
                    image: absoluteImage,
                    containedInPlace: {
                        '@type': 'Country',
                        name: 'China'
                    },
                    touristType: [
                        'Leisure travelers',
                        'Culture travelers',
                        'Independent travelers'
                    ]
                });
                appendJsonLd($page, {
                    '@context': 'https://schema.org',
                    '@type': 'Article',
                    '@id': `${pageUrl}#article`,
                    headline: seoTitle,
                    description: seoDescription,
                    image: absoluteImage,
                    mainEntityOfPage: pageUrl,
                    articleSection: 'China Travel Guide',
                    about: {
                        '@id': `${pageUrl}#destination`
                    },
                    author: {
                        '@type': 'Organization',
                        name: 'China Tour Guide'
                    },
                    publisher: {
                        '@type': 'Organization',
                        name: 'China Tour Guide'
                    },
                    inLanguage: lang,
                    articleBody
                });
            }

            // --- C4. FAQPage JSON-LD Schema (visa.html only) ---
            if (pageName === 'visa.html' && t.visaFreeCountriesTitle) {
                const faqItems = [];

                // Q1: Visa-free entry
                if (t.visaFreeCountriesTitle && t.visaFreeCountriesDesc) {
                    const q1Parts = [t.visaFreeCountriesDesc || ''];
                    if (t.visaEurope) q1Parts.push(`${t.visaEurope}`);
                    if (t.visaAsia) q1Parts.push(`${t.visaAsia}`);
                    if (t.visaAmericas) q1Parts.push(`${t.visaAmericas}`);
                    if (t.visaOceania) q1Parts.push(`${t.visaOceania}`);
                    if (t.visaOther) q1Parts.push(`${t.visaOther}`);
                    faqItems.push({
                        '@type': 'Question',
                        'name': t.visaFreeCountriesTitle,
                        'acceptedAnswer': {
                            '@type': 'Answer',
                            'text': q1Parts.filter(Boolean).join(' ')
                        }
                    });
                }

                // Q2: Common visa types
                if (t.visaTypesTitle) {
                    const q2Parts = [];
                    if (t.visaTypeL && t.visaTypeLDesc) q2Parts.push(`${t.visaTypeL}: ${t.visaTypeLDesc}`);
                    if (t.visaTypeM && t.visaTypeMDesc) q2Parts.push(`${t.visaTypeM}: ${t.visaTypeMDesc}`);
                    if (t.visaTypeF && t.visaTypeFDesc) q2Parts.push(`${t.visaTypeF}: ${t.visaTypeFDesc}`);
                    if (t.visaTypeQ2 && t.visaTypeQ2Desc) q2Parts.push(`${t.visaTypeQ2}: ${t.visaTypeQ2Desc}`);
                    if (q2Parts.length > 0) {
                        faqItems.push({
                            '@type': 'Question',
                            'name': t.visaTypesTitle,
                            'acceptedAnswer': { '@type': 'Answer', 'text': q2Parts.join(' ') }
                        });
                    }
                }

                // Q3: Document requirements
                if (t.visaReqTitle) {
                    const q3Parts = [];
                    if (t.visaReqPassport) q3Parts.push(t.visaReqPassport);
                    if (t.visaReqPhoto) q3Parts.push(t.visaReqPhoto);
                    if (t.visaReqForm) q3Parts.push(t.visaReqForm);
                    if (t.visaReqItinerary) q3Parts.push(t.visaReqItinerary);
                    if (t.visaReqProof) q3Parts.push(t.visaReqProof);
                    if (t.visaReqFee) q3Parts.push(t.visaReqFee);
                    if (q3Parts.length > 0) {
                        faqItems.push({
                            '@type': 'Question',
                            'name': t.visaReqTitle,
                            'acceptedAnswer': { '@type': 'Answer', 'text': q3Parts.join('. ') }
                        });
                    }
                }

                // Q4: How to apply
                if (t.visaApplyTitle) {
                    const q4Parts = [];
                    if (t.visaApplyStep1Title && t.visaApplyStep1Desc) q4Parts.push(`${t.visaApplyStep1Title}: ${t.visaApplyStep1Desc}`);
                    if (t.visaApplyStep2Title && t.visaApplyStep2Desc) q4Parts.push(`${t.visaApplyStep2Title}: ${t.visaApplyStep2Desc}`);
                    if (t.visaApplyStep3Title && t.visaApplyStep3Desc) q4Parts.push(`${t.visaApplyStep3Title}: ${t.visaApplyStep3Desc}`);
                    if (t.visaApplyStep4Title && t.visaApplyStep4Desc) q4Parts.push(`${t.visaApplyStep4Title}: ${t.visaApplyStep4Desc}`);
                    if (t.visaApplyStep5Title && t.visaApplyStep5Desc) q4Parts.push(`${t.visaApplyStep5Title}: ${t.visaApplyStep5Desc}`);
                    if (q4Parts.length > 0) {
                        faqItems.push({
                            '@type': 'Question',
                            'name': t.visaApplyTitle,
                            'acceptedAnswer': { '@type': 'Answer', 'text': q4Parts.join(' ') }
                        });
                    }
                }

                // Q5: Essential travel tips
                if (t.visaTipsTitle) {
                    const q5Parts = [];
                    if (t.visaTip1Title && t.visaTip1Desc) q5Parts.push(`${t.visaTip1Title}: ${t.visaTip1Desc}`);
                    if (t.visaTip2Title && t.visaTip2Desc) q5Parts.push(`${t.visaTip2Title}: ${t.visaTip2Desc}`);
                    if (t.visaTip3Title && t.visaTip3Desc) q5Parts.push(`${t.visaTip3Title}: ${t.visaTip3Desc}`);
                    if (t.visaTip4Title && t.visaTip4Desc) q5Parts.push(`${t.visaTip4Title}: ${t.visaTip4Desc}`);
                    if (q5Parts.length > 0) {
                        faqItems.push({
                            '@type': 'Question',
                            'name': t.visaTipsTitle,
                            'acceptedAnswer': { '@type': 'Answer', 'text': q5Parts.join(' ') }
                        });
                    }
                }

                if (faqItems.length > 0) {
                    const faqSchema = {
                        '@context': 'https://schema.org',
                        '@type': 'FAQPage',
                        'mainEntity': faqItems
                    };
                    const faqScript = `\n  <script type="application/ld+json">\n  ${JSON.stringify(faqSchema, null, 4)}\n  </script>\n`;
                    // Remove any existing FAQPage JSON-LD scripts first (make idempotent)
                    $page('head').find('script[type="application/ld+json"]').each((i, el) => {
                        try {
                            const data = JSON.parse($page(el).html());
                            if (data['@type'] === 'FAQPage') {
                                $page(el).remove();
                            }
                        } catch (e) { /* not JSON, leave it */ }
                    });
                    $page('head').append(faqScript);
                }
            }

            // --- D. Link Localization ---
// Rewrite local links: href="beijing.html" -> href="/beijing.html" (en) or href="/zh-CN/beijing.html"
 $page('a[href]').each((i, el) => {
 const href = $page(el).attr('href');
 if (href && !href.startsWith('http') && !href.startsWith('#') && !href.startsWith('mailto:')) {
 // Normalize: remove leading ./ or single /
 let cleanHref = href.replace(/^\.\//, '').replace(/^\//, '');

 if (cleanHref.includes('#')) {
  // Handle anchor links: food.html#hotpot
  const parts = cleanHref.split('#');
  cleanHref = parts[0];
  const hash = parts[1];

  if (pages.includes(cleanHref)) {
   const prefix = lang === 'en' ? '' : `/${lang}`;
   $page(el).attr('href', `${prefix}/${cleanHref}#${hash}`);
  }
 } else {
  if (pages.includes(cleanHref)) {
   const prefix = lang === 'en' ? '' : `/${lang}`;
   $page(el).attr('href', `${prefix}/${cleanHref}`);
  }
 }
 }
 });

            // --- E. Image Optimization (WebP) ---
            $page('img[src$=".jpg"], img[src$=".png"]').each((i, el) => {
                const src = $page(el).attr('src');
                if (src && !src.startsWith('http') && !src.startsWith('data:')) {
                    // Check if webp exists (we assume it does if the optimizer ran)
                    const webpSrc = src.replace(/\.(jpg|png)$/i, '.webp');
                    $page(el).attr('src', webpSrc);
                }
            });

            // --- E5. Remove decoding="sync" from LCP images ---
            // decoding="sync" blocks rendering while the image is decoded (10-50ms on mobile).
            // For the LCP hero image (loading="eager"), we want non-blocking decode (default: async).
            $page('img[loading="eager"]').removeAttr('decoding');
            // Add fetchpriority="high" to above-the-fold hero images (the LCP elements)
            // 1. Explicitly eager-loaded images (e.g. index.html carousel)
            $page('img[loading="eager"]').attr('fetchpriority', 'high');
            // 2. City-page hero images (id="city-image") — these are above the fold
            $page('img#city-image').attr('fetchpriority', 'high');


            // --- E3. Preload type hints ---
            // Add explicit type="image/webp" to WebP preloads so browsers don't need to content-sniff
            $page('link[rel="preload"][href$=".webp"]').attr('type', 'image/webp');


            // --- E4. Mobile Browser Chrome: theme-color + color-scheme + iOS PWA + viewport-fit ---
            // Sets browser chrome color on mobile devices (improves UX/brand feel)
            // Remove any existing ones first (in case of re-runs)
            $page('meta[name="theme-color"]').remove();
            $page('meta[name="color-scheme"]').remove();
            $page('meta[name="apple-mobile-web-app-capable"]').remove();
            $page('meta[name="apple-mobile-web-app-status-bar-style"]').remove();

            // Update viewport to include viewport-fit=cover (notch/Dynamic Island support on iPhone)
            const $viewport = $page('meta[name="viewport"]');
            if ($viewport.length) {
                const currentContent = $viewport.attr('content') || 'width=device-width, initial-scale=1.0';
                $viewport.attr('content', currentContent.includes('viewport-fit') ? currentContent : currentContent + ', viewport-fit=cover');
            }

            // Insert after viewport meta tag for correct ordering
            if (t.themeColor) {
                $page('meta[name="viewport"]').after(
                    `\n    <meta name="theme-color" content="${t.themeColor}">`
                );
            }
            if (t.colorScheme) {
                $page('meta[name="viewport"]').after(
                    `\n    <meta name="color-scheme" content="${t.colorScheme}">`
                );
            }
            // iOS Add-to-Home-Screen: enables standalone mode without Safari chrome
            // Insert in reverse order so they end up as: apple-mobile-web-app-capable first, then status-bar-style
            $page('meta[name="viewport"]').after(
                `\n    <meta name="apple-mobile-web-app-status-bar-style" content="default">`
            );
            $page('meta[name="viewport"]').after(
                `\n    <meta name="apple-mobile-web-app-capable" content="yes">`
            );

            // --- E5. Web App Manifest (PWA installability on Android/Chrome) ---
            $page('meta[name="viewport"]').after(
                `\n    <link rel="manifest" href="/manifest.json">`
            );


            // --- F. SEO: hreflang ---
            $page('link[rel="alternate"][hreflang]').remove();
            const hreflangs = [];
            hreflangs.push({ lang: 'x-default', url: `${baseUrl}/${pageName}` });
            hreflangs.push({ lang: 'en', url: `${baseUrl}/${pageName}` });

            for (const l of langs) {
                if (l === 'en') continue;
                hreflangs.push({ lang: l, url: `${baseUrl}/${l}/${pageName}` });
            }

            hreflangs.forEach(h => {
                $page('head').append(`<link rel="alternate" href="${h.url}" hreflang="${h.lang}">\n  `);
            });

            // --- Z. Source Template Cleanup ---
            // Remove <!-- hreflang alternates --> placeholder comments and trailing blank lines
            // from the generated HTML (these confuse readers and add noise to output).
            // Also collapse multiple consecutive 4-space blank lines in <head> to just one
            // (Section E4 inserts meta tags with leading \n, producing excess blank lines).
            let finalHtml = $page.html().replace(
                /<!-- hreflang alternates -->\s*/g,
                ''
            );
            // Collapse 2+ consecutive 4-space blank lines (\n    \n    \n...) to a single \n    \n
            // Pattern breakdown: \n    ((\n    ){2,}) = \n + 4sp + one \n, then 2+ more (\n + 4sp) pairs
            finalHtml = finalHtml.replace(/\n    ((\n    ){2,})/g, '\n    \n');
            // Collapse 3+ plain consecutive newlines anywhere to 2 (extra body/section spacing)
            finalHtml = finalHtml.replace(/\n{3,}/g, '\n\n');

            // Write File
            await fs.writeFile(destPath, finalHtml, 'utf-8');
            if (lang === 'en' && (isCityPage || pageName === 'visa.html')) {
                await fs.writeFile(path.join(rootDir, pageName), finalHtml, 'utf-8');
            }

            // Add to Sitemap Entries
            sitemapEntries.push({
                loc: pageUrl,
                lastmod: getTodayStr(),
                changefreq: sitemapFreq[pageName] || sitemapFreq['default'],
                priority: sitemapPriorities[pageName] || (isCityPage ? '0.9' : sitemapPriorities['default'])
            });
        }
        // console.log(`Processed ${pageName}`);
    }

    // Generate Sitemap.xml
    console.log('Generating sitemap.xml...');
    const sitemapContent = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${sitemapEntries.map(entry => `  <url>
    <loc>${entry.loc}</loc>
    <lastmod>${entry.lastmod}</lastmod>
    <changefreq>${entry.changefreq}</changefreq>
    <priority>${entry.priority}</priority>
  </url>`).join('\n')}
</urlset>`;

    await fs.writeFile(path.join(rootDir, 'sitemap.xml'), sitemapContent, 'utf-8');
    console.log('sitemap.xml updated.');
    console.log('Done.');
})();
