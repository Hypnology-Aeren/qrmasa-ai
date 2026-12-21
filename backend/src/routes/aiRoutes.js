const express = require('express');
const db = require('../db');
const { optionalAuth } = require('../middleware/auth');
const { formatProduct } = require('./venueRoutes');
const { generateMenuRecommendation } = require('../services/aiService');

const router = express.Router();

router.post('/chat', optionalAuth, async (req, res) => {
  try {
    const {
      venueId = 1,
      message,
      allergies = [],
      dislikedIngredients = [],
    } = req.body || {};

    if (!message || !String(message).trim()) {
      return res.status(400).json({ error: 'Lütfen yapay zeka asistanına bir mesaj yazınız.' });
    }

    const venueRes = await db.query('SELECT id, name FROM venues WHERE id = $1', [Number(venueId)]);
    const venue = venueRes.rows[0] || { id: 1, name: 'Anadolu Bistro & Roastery' };

    const productsRes = await db.query(
      `SELECT p.*, c.name AS category_name
       FROM products p
       JOIN categories c ON c.id = p.category_id
       WHERE p.venue_id = $1 AND c.is_active = TRUE
       ORDER BY p.is_popular DESC, p.order_count DESC`,
      [venue.id]
    );

    const mergedAllergies = Array.from(
      new Set([...(req.user?.allergies || []), ...(Array.isArray(allergies) ? allergies : [])])
    );
    const mergedDislikes = Array.from(
      new Set([
        ...(req.user?.disliked_ingredients || []),
        ...(Array.isArray(dislikedIngredients) ? dislikedIngredients : []),
      ])
    );

    const aiResult = await generateMenuRecommendation({
      message: String(message).trim(),
      venueName: venue.name,
      products: productsRes.rows,
      allergies: mergedAllergies,
      dislikedIngredients: mergedDislikes,
    });

    const formattedRecommendations = aiResult.recommendations.map((rec) => ({
      product: formatProduct(rec.product),
      reason: rec.reason,
      suggestedRemovedIngredients: rec.suggestedRemovedIngredients || [],
    }));

    await db.query(
      `INSERT INTO ai_chat_logs (venue_id, user_id, user_message, ai_response, recommended_product_ids)
       VALUES ($1, $2, $3, $4, $5::jsonb)`,
      [
        venue.id,
        req.user ? req.user.id : null,
        String(message).trim(),
        aiResult.reply,
        JSON.stringify(formattedRecommendations.map((r) => r.product.id)),
      ]
    );

    return res.json({
      provider: aiResult.provider,
      reply: aiResult.reply,
      detectedFilters: aiResult.detectedFilters,
      recommendations: formattedRecommendations,
    });
  } catch (err) {
    console.error('[AI Chat Error]', err);
    return res.status(500).json({
      error: 'Yapay zeka öneri servisinde geçici bir hata oluştu.',
    });
  }
});

module.exports = router;
