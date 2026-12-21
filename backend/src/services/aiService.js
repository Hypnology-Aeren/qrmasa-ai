const config = require('../config/env');

const ALLERGEN_KEYWORDS = [
  { canonical: 'Laktoz', patterns: ['laktoz', 'süt alerji', 'süt ürün', 'peynir alerji', 'laktozsuz'] },
  { canonical: 'Gluten', patterns: ['gluten', 'çölyak', 'glutensiz', 'buğday'] },
  { canonical: 'Kuruyemiş', patterns: ['fıstık', 'kuruyemiş', 'ceviz', 'fındık', 'badem', 'antep fıstı'] },
  { canonical: 'Yumurta', patterns: ['yumurta alerji', 'yumurtasız'] },
  { canonical: 'Soya', patterns: ['soya'] },
  { canonical: 'Susam', patterns: ['susam'] },
  { canonical: 'Sarımsak', patterns: ['sarımsak istemiyorum', 'sarımsaksız', 'sarımsak sevmem', 'sarımsak alerji'] },
];

const DISLIKE_PATTERNS = [
  { ingredient: 'Soğan', triggers: ['soğan istemiyorum', 'soğansız', 'soğan olmasın', 'soğan sevmem', 'soğan sevmiyorum'] },
  { ingredient: 'Sarımsak', triggers: ['sarımsak istemiyorum', 'sarımsaksız', 'sarımsak olmasın', 'sarımsak sevmem'] },
  { ingredient: 'Mantar', triggers: ['mantar istemiyorum', 'mantarsız', 'mantar olmasın', 'mantar sevmem'] },
  { ingredient: 'Turşu', triggers: ['turşu istemiyorum', 'turşusuz', 'turşu olmasın'] },
  { ingredient: 'Domates', triggers: ['domates istemiyorum', 'domatessiz', 'domates olmasın'] },
  { ingredient: 'Mısır', triggers: ['mısır istemiyorum', 'mısırsız', 'mısır olmasın'] },
  { ingredient: 'Jalapeno', triggers: ['jalapeno olmasın', 'biber olmasın'] },
];

function normalizeTr(str) {
  return String(str || '')
    .toLocaleLowerCase('tr-TR')
    .trim();
}

function parseUserIntent(message, explicitAllergies = [], explicitDislikes = []) {
  const text = normalizeTr(message);

  const detectedAllergies = new Set(explicitAllergies.map((a) => String(a).trim()).filter(Boolean));
  const detectedDislikes = new Set(explicitDislikes.map((d) => String(d).trim()).filter(Boolean));

  for (const item of ALLERGEN_KEYWORDS) {
    if (item.patterns.some((p) => text.includes(p))) {
      detectedAllergies.add(item.canonical);
    }
  }

  for (const item of DISLIKE_PATTERNS) {
    if (item.triggers.some((t) => text.includes(t))) {
      detectedDislikes.add(item.ingredient);
    }
  }

  // "X olmasın" veya "X istemiyorum" genel yakalayıcı
  const withoutMatch = text.match(/([a-zçğıöşü]+)\s+(olmasın|istemiyorum|sevmiyorum|çıkar)/i);
  if (withoutMatch && withoutMatch[1].length >= 3) {
    const word = withoutMatch[1];
    if (!['çok', 'acı', 'fazla', 'pahalı'].includes(word)) {
      detectedDislikes.add(word);
    }
  }

  // Acı tercihi
  let maxSpice = null;
  let minSpice = null;
  if (
    text.includes('çok acı olmayan') ||
    text.includes('acı olmayan') ||
    text.includes('acısız') ||
    text.includes('acı olmasın') ||
    text.includes('acı sevmiyorum') ||
    text.includes('az acı')
  ) {
    maxSpice = 1;
  } else if (text.includes('acılı') || text.includes('çok acı') || text.includes('acı olsun')) {
    minSpice = 2;
  }

  // Doyuruculuk / Kalori tercihi
  let desiredSatiety = null;
  if (text.includes('doyurucu') || text.includes('çok açım') || text.includes('büyük') || text.includes('protein')) {
    desiredSatiety = 'FILLING';
  } else if (text.includes('hafif') || text.includes('diyet') || text.includes('az kalorili') || text.includes('fit')) {
    desiredSatiety = 'LIGHT';
  }

  // Kategori / Tür anahtar kelimeleri
  const wantedKeywords = [];
  const keywordGroups = [
    { tag: 'tavuklu', words: ['tavuk', 'tavuklu', 'piliç'] },
    { tag: 'etli', words: ['etli', 'dana', 'bonfile', 'köfte', 'kırmızı et'] },
    { tag: 'burger', words: ['burger', 'hamburger'] },
    { tag: 'wrap', words: ['wrap', 'dürüm'] },
    { tag: 'makarna', words: ['makarna', 'penne'] },
    { tag: 'pizza', words: ['pizza'] },
    { tag: 'vegan', words: ['vegan'] },
    { tag: 'vejetaryen', words: ['vejetaryen', 'etsiz'] },
    { tag: 'tatlı', words: ['tatlı', 'cheesecake', 'magnolia', 'çikolata'] },
    { tag: 'kahve', words: ['kahve', 'latte', 'espresso', 'filtre', 'v60'] },
    { tag: 'soğuk içecek', words: ['soğuk içecek', 'limonata', 'ferah', 'serin'] },
    { tag: 'salata', words: ['salata', 'kinoa'] },
  ];

  for (const grp of keywordGroups) {
    if (grp.words.some((w) => text.includes(w))) {
      wantedKeywords.push(grp.tag);
    }
  }

  // Bütçe sınırı (örn: "300 tl altı", "250 lira civarı")
  let maxBudget = null;
  const priceMatch = text.match(/(\d{2,4})\s*(tl|lira|₺)\s*(altı|geçmesin|kadar|civarı)?/);
  if (priceMatch) {
    maxBudget = Number(priceMatch[1]);
  }

  const asksPopular =
    text.includes('popüler') ||
    text.includes('en çok satan') ||
    text.includes('en çok tercih') ||
    text.includes('favori') ||
    text.includes('meşhur');

  return {
    allergies: Array.from(detectedAllergies),
    dislikes: Array.from(detectedDislikes),
    maxSpice,
    minSpice,
    desiredSatiety,
    wantedKeywords,
    maxBudget,
    asksPopular,
  };
}

function evaluateMenuForIntent(products, intent) {
  const available = products.filter((p) => p.is_available);
  const candidates = [];

  for (const product of available) {
    const prodAllergens = (product.allergens || []).map((a) => normalizeTr(a));
    const ingredients = product.ingredients || [];

    // 1. Alerji kontrolü: Üründe çıkarılamayan alerjen varsa kesin ele
    let blockedByAllergy = false;
    const removableAdjustments = [];

    for (const allergy of intent.allergies) {
      const normAllergy = normalizeTr(allergy);
      const hasAllergenTag = prodAllergens.some((a) => a.includes(normAllergy) || normAllergy.includes(a));
      const matchingIngs = ingredients.filter((ing) => normalizeTr(ing.name).includes(normAllergy));

      if (hasAllergenTag) {
        // Eğer alerjen sadece tek bir çıkarılabilir sostan geliyorsa kontrol et; aksi halde güvenlik için tamamen ele
        if (
          matchingIngs.length > 0 &&
          matchingIngs.every((ing) => ing.removable) &&
          normAllergy === 'sarımsak'
        ) {
          matchingIngs.forEach((ing) => removableAdjustments.push(ing.name));
        } else {
          blockedByAllergy = true;
          break;
        }
      }
    }
    if (blockedByAllergy) continue;

    // 2. İstenmeyen malzeme kontrolü: Çıkarılamıyorsa ele, çıkarılabiliyorsa öneri notuna ekle
    let blockedByDislike = false;
    for (const dislike of intent.dislikes) {
      const normDislike = normalizeTr(dislike);
      const matchingIngs = ingredients.filter((ing) => normalizeTr(ing.name).includes(normDislike));
      if (matchingIngs.length > 0) {
        const nonRemovable = matchingIngs.some((ing) => !ing.removable);
        if (nonRemovable) {
          blockedByDislike = true;
          break;
        }
        matchingIngs.forEach((ing) => {
          if (!removableAdjustments.includes(ing.name)) {
            removableAdjustments.push(ing.name);
          }
        });
      }
    }
    if (blockedByDislike) continue;

    // 3. Acı seviyesi filtresi
    if (intent.maxSpice !== null && Number(product.spice_level) > intent.maxSpice) {
      continue;
    }
    if (intent.minSpice !== null && Number(product.spice_level) < intent.minSpice) {
      continue;
    }

    // 4. Bütçe filtresi
    if (intent.maxBudget !== null && Number(product.price) > intent.maxBudget) {
      continue;
    }

    // 5. Uygunluk Puanlama
    let score = 0;
    const reasons = [];
    const prodText = normalizeTr(
      `${product.name} ${product.description} ${(product.dietary_tags || []).join(' ')} ${product.category_name || ''}`
    );

    if (intent.wantedKeywords.length > 0) {
      let matchedKw = 0;
      for (const kw of intent.wantedKeywords) {
        if (prodText.includes(normalizeTr(kw))) {
          matchedKw++;
          score += 35;
        }
      }
      if (matchedKw === 0) {
        // Spesifik tür istendiyse ve hiç eşleşmiyorsa puan düşür
        score -= 25;
      } else {
        reasons.push(`İstediğiniz "${intent.wantedKeywords.join(', ')}" tercihine tam uyuyor`);
      }
    }

    if (intent.desiredSatiety) {
      if (product.satiety_level === intent.desiredSatiety) {
        score += 25;
        reasons.push(
          intent.desiredSatiety === 'FILLING'
            ? `Doyurucu porsiyon (${product.calories} kcal)`
            : `Hafif ve dengeli (${product.calories} kcal)`
        );
      } else {
        score -= 10;
      }
    }

    if (intent.maxSpice !== null && Number(product.spice_level) <= intent.maxSpice) {
      score += 15;
      reasons.push(Number(product.spice_level) === 0 ? 'Tamamen acısız' : 'Çok hafif baharatlı (acı değil)');
    }

    if (intent.asksPopular || (intent.wantedKeywords.length === 0 && !intent.desiredSatiety)) {
      if (product.is_popular) score += 20;
      score += Math.min(25, Math.floor(Number(product.order_count || 0) / 10));
      if (product.is_popular) {
        reasons.push(`İşletmenin en popüler ürünlerinden (${product.order_count}+ sipariş)`);
      }
    } else if (product.is_popular) {
      score += 8;
    }

    if (removableAdjustments.length > 0) {
      reasons.push(`${removableAdjustments.join(', ')} çıkarılarak hazırlanabilir`);
    }

    candidates.push({
      product,
      score,
      reasons,
      suggestedRemovedIngredients: removableAdjustments,
    });
  }

  candidates.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return Number(b.product.order_count || 0) - Number(a.product.order_count || 0);
  });

  // Eğer spesifik anahtar kelime arandıysa negatif skorluları filtrele
  const positive = candidates.filter((c) => c.score >= 0);
  const topList = (positive.length > 0 ? positive : candidates).slice(0, 3);
  return topList;
}

function buildLocalTurkishReply(message, intent, topMatches, venueName) {
  if (topMatches.length === 0) {
    const filterSummary = [
      intent.allergies.length ? `alerjileriniz (${intent.allergies.join(', ')})` : null,
      intent.dislikes.length ? `istemediğiniz malzemeler (${intent.dislikes.join(', ')})` : null,
      intent.maxBudget ? `${intent.maxBudget} ₺ bütçe sınırı` : null,
    ]
      .filter(Boolean)
      .join(' ve ');

    return `Belirttiğiniz kriterlere${filterSummary ? ` (${filterSummary})` : ''} aynı anda uyan menüde uygun bir ürün bulamadım. İsterseniz kriterleri biraz esnetebilir veya alerjensiz hafif alternatiflerimizi sorabilirsiniz.`;
  }

  const introParts = [];
  if (intent.asksPopular) {
    introParts.push(`${venueName} menüsünde misafirlerimizin en çok tercih ettiği popüler lezzetleri sizin için seçtim:`);
  } else {
    const activeFilters = [];
    if (intent.maxSpice !== null) activeFilters.push('acı olmayan');
    if (intent.wantedKeywords.length) activeFilters.push(intent.wantedKeywords.join(', '));
    if (intent.desiredSatiety === 'FILLING') activeFilters.push('doyurucu');
    if (intent.desiredSatiety === 'LIGHT') activeFilters.push('hafif');
    if (intent.allergies.length) activeFilters.push(`${intent.allergies.join(', ')} içermeyen`);

    if (activeFilters.length > 0) {
      introParts.push(
        `İsteğinize göre menümüzü inceledim ve ${activeFilters.join(', ')} kriterlerinize en uygun ürünleri belirledim:`
      );
    } else {
      introParts.push(`${venueName} menüsünden damak tadınıza hitap edebilecek önerilerim:`);
    }
  }

  const bullets = topMatches.map((item, idx) => {
    const p = item.product;
    const reasonText = item.reasons.length > 0 ? `: ${item.reasons.join(', ')}.` : '.';
    const customHint =
      item.suggestedRemovedIngredients.length > 0
        ? ` (Sipariş verirken ${item.suggestedRemovedIngredients.join(', ')} malzemesini tek dokunuşla çıkarabilirsiniz.)`
        : '';
    return `${idx + 1}. ${p.name} (${Number(p.price).toFixed(0)} ₺)${reasonText}${customHint}`;
  });

  return `${introParts.join(' ')}\n\n${bullets.join('\n')}\n\nAşağıdaki kartlardan ürün detaylarını inceleyebilir veya malzemelerini özelleştirerek sepetinize ekleyebilirsiniz.`;
}

async function callExternalLlm({ message, venueName, products, allergies, dislikes, fallbackMatches }) {
  const compactMenu = products
    .filter((p) => p.is_available && Number(p.stock) > 0)
    .map((p) => ({
      id: p.id,
      name: p.name,
      category: p.category_name,
      price: Number(p.price),
      spiceLevel: p.spice_level,
      satiety: p.satiety_level,
      isPopular: p.is_popular,
      orderCount: p.order_count,
      allergens: p.allergens,
      dietaryTags: p.dietary_tags,
      ingredients: (p.ingredients || []).map((i) => `${i.name}${i.removable ? ' (çıkarılabilir)' : ''}`),
    }));

  const systemInstruction = `Sen "${venueName}" isimli kafe ve restoranın menü asistanısın.
Görevin yalnızca verilen menü içerisindeki stokta bulunan ürünlerden kullanıcıya Türkçe, samimi ve doğru öneriler sunmak.
Kurallar:
1. Kullanıcının alerjileri (${JSON.stringify(allergies)}) varsa, bu alerjeni içeren ürünleri KESİNLİKLE önerme.
2. Kullanıcının istemediği malzemeler (${JSON.stringify(dislikes)}) üründe "çıkarılabilir" ise bunu belirt ve suggestedRemovedIngredients dizisine ekle; çıkarılamıyorsa o ürünü önerme.
3. reply ve reason alanlarında emoji veya Markdown biçimlendirmesi (**, *) kullanma; yalnızca düz Türkçe metin yaz.
4. Yanıtını SADECE geçerli bir JSON objesi olarak döndür:
{
  "reply": "Kullanıcıya Türkçe açıklama metni",
  "recommendations": [
    { "productId": 1, "reason": "Kısa öneri sebebi", "suggestedRemovedIngredients": [] }
  ]
}`;

  if (config.geminiApiKey) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${config.geminiModel}:generateContent?key=${config.geminiApiKey}`;
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemInstruction }] },
        contents: [
          {
            role: 'user',
            parts: [
              {
                text: `Mevcut Menü JSON:\n${JSON.stringify(compactMenu)}\n\nKullanıcı Mesajı: ${message}`,
              },
            ],
          },
        ],
        generationConfig: {
          temperature: 0.3,
          responseMimeType: 'application/json',
        },
      }),
    });

    if (response.ok) {
      const data = await response.json();
      const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (rawText) {
        return JSON.parse(rawText);
      }
    }
  }

  if (config.openaiApiKey) {
    const response = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${config.openaiApiKey}`,
      },
      body: JSON.stringify({
        model: config.openaiModel,
        temperature: 0.3,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: systemInstruction },
          {
            role: 'user',
            content: `Mevcut Menü JSON:\n${JSON.stringify(compactMenu)}\n\nKullanıcı Mesajı: ${message}`,
          },
        ],
      }),
    });

    if (response.ok) {
      const data = await response.json();
      const rawText = data?.choices?.[0]?.message?.content;
      if (rawText) {
        return JSON.parse(rawText);
      }
    }
  }

  return null;
}

async function generateMenuRecommendation({
  message,
  venueName,
  products,
  allergies = [],
  dislikedIngredients = [],
}) {
  const intent = parseUserIntent(message, allergies, dislikedIngredients);
  const localMatches = evaluateMenuForIntent(products, intent);

  // Eğer harici AI API anahtarı tanımlanmışsa gerçek LLM çağrısı dene, hata olursa hibrit motora dön
  if (config.geminiApiKey || config.openaiApiKey) {
    try {
      const llmResult = await callExternalLlm({
        message,
        venueName,
        products,
        allergies: intent.allergies,
        dislikes: intent.dislikes,
        fallbackMatches: localMatches,
      });

      if (llmResult && llmResult.reply) {
        const productById = new Map(products.map((p) => [Number(p.id), p]));
        const hydrated = (llmResult.recommendations || [])
          .map((rec) => {
            const prod = productById.get(Number(rec.productId));
            if (!prod || !prod.is_available || Number(prod.stock) <= 0) return null;
            return {
              product: prod,
              reason: rec.reason || 'Menümüzden size özel öneri',
              suggestedRemovedIngredients: Array.isArray(rec.suggestedRemovedIngredients)
                ? rec.suggestedRemovedIngredients
                : [],
            };
          })
          .filter(Boolean);

        return {
          provider: config.geminiApiKey ? 'GOOGLE_GEMINI' : 'OPENAI',
          reply: llmResult.reply,
          detectedFilters: {
            allergies: intent.allergies,
            dislikes: intent.dislikes,
            maxSpice: intent.maxSpice,
            desiredSatiety: intent.desiredSatiety,
          },
          recommendations: hydrated,
        };
      }
    } catch (err) {
      console.warn('[AI] Harici LLM çağrısı başarısız oldu, yerel Türkçe NLP motoru kullanılıyor:', err.message);
    }
  }

  const reply = buildLocalTurkishReply(message, intent, localMatches, venueName);
  return {
    provider: 'QRMASA_HYBRID_AI',
    reply,
    detectedFilters: {
      allergies: intent.allergies,
      dislikes: intent.dislikes,
      maxSpice: intent.maxSpice,
      desiredSatiety: intent.desiredSatiety,
    },
    recommendations: localMatches.map((m) => ({
      product: m.product,
      reason: m.reasons.join(', ') || 'Tercihlerinize uygun menü önerisi',
      suggestedRemovedIngredients: m.suggestedRemovedIngredients,
    })),
  };
}

module.exports = {
  generateMenuRecommendation,
  parseUserIntent,
};
